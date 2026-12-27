"""Isolated collaboration coordinator prototype; NOT a production execution route.

The owner, authoritative host reader and final handoff must live in the same
process. No daemon, mailbox, child process, model call or public IPC is started
here. A future adapter must not interpret a returned value as permission to send
later: only ``Handoff.deliver`` under this coordinator's lock may cross the
independently executable platform boundary.

``Authority.snapshot`` must be a complete, consistent snapshot of trusted host
event cursors. ``Authority.resolve`` must read the current main turn from host
records, never from model-supplied host/project/thread/turn claims. Missing or
unverifiable sources fail closed. These interfaces are intentionally injected;
this module does not establish that existing host readers meet that contract.

The tests use a fake synchronous supplier. Real adapters, native App ownership,
peer authentication, old connector migration and delivery cancellation remain
release gates. A Python helper merely noticing its parent's death would not
satisfy the same-process requirement or eliminate the check/send race.
"""
from dataclasses import asdict, dataclass, replace
import fcntl
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import stat
import threading
from typing import Mapping, Optional, Protocol
import uuid


PLATFORMS = frozenset(('codex', 'gemini', 'cindy', 'deepseek'))
PENDING = frozenset(('RECEIVED', 'WAIT_CONFIRM', 'PREPARING', 'READY'))


class Denied(RuntimeError):
    """No execution took place; callers must not retry automatically."""


@dataclass(frozen=True)
class Turn:
    source: str
    project: str
    host: str
    thread: str
    turn: str
    sequence: int
    role: str = 'main'

    @property
    def key(self):
        # The reader's sequence is deliberately not part of the logical turn ID.
        return json.dumps([self.source, self.project, self.host, self.thread,
                           self.turn], separators=(',', ':'))


@dataclass(frozen=True)
class Snapshot:
    # Keys identify a specific authoritative event stream, not a model host name.
    cursors: Mapping[str, int]


class Authority(Protocol):
    def snapshot(self) -> Snapshot: ...
    def resolve(self, handle: str) -> Optional[Turn]: ...


@dataclass(frozen=True)
class RuntimePolicy:
    project: str
    revision: int
    enabled: bool = False
    participants: frozenset = frozenset()
    directions: frozenset = frozenset()
    confirm: bool = False
    max_questions: int = 3

    def allows(self, host, target):
        return (type(self.enabled) is bool and self.enabled
                and type(self.revision) is int and self.revision > 0
                and type(self.confirm) is bool
                and type(self.max_questions) is int and 1 <= self.max_questions <= 3
                and isinstance(self.participants, frozenset)
                and self.participants <= PLATFORMS
                and isinstance(self.directions, frozenset)
                and all(isinstance(edge, tuple) and len(edge) == 2
                        and edge[0] != edge[1] and set(edge) <= self.participants
                        for edge in self.directions)
                and host != target and host in self.participants
                and target in self.participants and (host, target) in self.directions)


@dataclass(frozen=True)
class Request:
    id: str
    epoch: str
    handle: str
    turn_key: str
    project: str
    host: str
    target: str
    revision: int
    number: int
    fingerprint: str
    state: str
    receipt: str = ''


class Handoff(Protocol):
    def deliver(self, request: Request, public_payload: str) -> str:
        """Synchronously hand off once; return a receipt, not a pending future.

        Preparation belongs before READY. This call may only perform the final
        bounded handoff in this process; it must not queue an executable mailbox
        or delegate a later send to another process. An exception means UNKNOWN,
        not proof that no delivery occurred. It must not call back into Runtime.
        """
        ...


class Runtime:
    """Single-owner state machine. No constructor/start operation sends anything."""

    def __init__(self, directory: Path, authority: Authority, handoff: Handoff):
        self._mutex = threading.RLock()
        self.authority, self.handoff = authority, handoff
        self.state = 'STARTING'
        self.epoch = uuid.uuid4().hex
        self._policies = {}
        self._baselines = {}
        self._revoked = set()
        self._records = {}
        self._db = None
        self._owner = None
        directory = Path(directory).absolute()
        directory.mkdir(mode=0o700, parents=True, exist_ok=True)
        info = directory.lstat()
        if (directory.resolve() != directory or not stat.S_ISDIR(info.st_mode)
                or info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o700):
            raise Denied('Coordinator directory must be private, owned and not linked.')
        try:
            self._owner = self._private_file(directory/'owner.lock')
            try:
                fcntl.flock(self._owner, fcntl.LOCK_EX | fcntl.LOCK_NB)
            except BlockingIOError as error:
                raise Denied('Another coordinator owns this directory.') from error
            descriptor = self._private_file(directory/'journal.sqlite3')
            os.close(descriptor)
            self._db = sqlite3.connect(str(directory/'journal.sqlite3'), check_same_thread=False)
            self._db.execute('PRAGMA synchronous=FULL')
            version = self._db.execute('PRAGMA user_version').fetchone()[0]
            if version not in (0, 1):
                raise Denied('Unknown journal schema.')
            self._db.execute('CREATE TABLE IF NOT EXISTS requests (id TEXT PRIMARY KEY, data TEXT NOT NULL)')
            self._db.execute('PRAGMA user_version=1')
            self._db.commit()
            for _, data in self._db.execute('SELECT id, data FROM requests'):
                record = Request(**json.loads(data))
                self._records[record.id] = record
            # Recovery never submits; intent without receipt is uncertain.
            for record in list(self._records.values()):
                if record.state == 'SUBMITTING':
                    self._save(replace(record, state='UNKNOWN'))
                elif record.state in PENDING:
                    self._save(replace(record, state='CANCELLED'))
                if record.state not in ('SENT', 'REPLIED'):
                    self._revoked.add(record.turn_key)
        except BaseException:
            self.close()
            raise

    @staticmethod
    def _private_file(path):
        descriptor = os.open(path, os.O_RDWR | os.O_CREAT | os.O_NOFOLLOW, 0o600)
        info = os.fstat(descriptor)
        if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
                or info.st_uid != os.getuid() or stat.S_IMODE(info.st_mode) != 0o600):
            os.close(descriptor)
            raise Denied('Coordinator files must be private regular files.')
        return descriptor

    def _save(self, record):
        data = json.dumps(asdict(record), ensure_ascii=False, sort_keys=True)
        with self._db:
            self._db.execute('INSERT OR REPLACE INTO requests VALUES (?, ?)', (record.id, data))
        self._records[record.id] = record
        return record

    def _snapshot(self):
        snapshot = self.authority.snapshot()
        if (not isinstance(snapshot, Snapshot) or not snapshot.cursors
                or any(not isinstance(key, str) or not key or type(value) is not int or value < 0
                       for key, value in snapshot.cursors.items())):
            raise Denied('Trusted host baseline is unavailable.')
        return dict(snapshot.cursors)

    def start(self, policies):
        with self._mutex:
            if self.state != 'STARTING' or self._db is None:
                raise Denied('Coordinator cannot start.')
            baseline = self._snapshot()
            items = list(policies)
            if any(not isinstance(policy, RuntimePolicy) for policy in items):
                raise Denied('Invalid project policy.')
            if len({policy.project for policy in items}) != len(items):
                raise Denied('Duplicate project policy.')
            self._policies = {policy.project: policy for policy in items}
            self._baselines = {policy.project: dict(baseline) for policy in items}
            self.state = 'RUNNING'

    def _running(self):
        if self.state != 'RUNNING' or self._db is None:
            raise Denied('App collaboration is not running.')

    def update_policy(self, policy):
        """Trusted UI path only; never exposed as an AI tool. Refresh baseline."""
        with self._mutex:
            self._running()
            if not isinstance(policy, RuntimePolicy):
                raise Denied('Invalid project policy.')
            old = self._policies.get(policy.project)
            if type(policy.revision) is not int or (old and policy.revision <= old.revision):
                raise Denied('Policy revisions must advance.')
            # Revoke BEFORE obtaining a potentially unavailable baseline.
            self._cancel(policy.project)
            self._policies.pop(policy.project, None)
            self._baselines.pop(policy.project, None)
            baseline = self._snapshot()
            self._policies[policy.project] = policy
            self._baselines[policy.project] = baseline

    def suspend(self):
        """Trusted wake/sleep/unresponsiveness hook; old confirmations are revoked."""
        with self._mutex:
            self._running()
            self.state = 'STARTING'
            self._cancel()
            self._baselines = {}
            self.epoch = uuid.uuid4().hex

    def _turn(self, handle, target):
        self._running()
        turn = self.authority.resolve(handle)
        if not isinstance(turn, Turn) or turn.role != 'main' or turn.host not in PLATFORMS:
            raise Denied('A verified current main turn is required.')
        policy = self._policies.get(turn.project)
        if policy is None or not policy.allows(turn.host, target):
            raise Denied('This project direction is not authorized.')
        cursor = self._baselines.get(turn.project, {}).get(turn.source)
        if (cursor is None or type(turn.sequence) is not int or turn.sequence <= cursor
                or turn.key in self._revoked):
            raise Denied('This turn predates the current collaboration eligibility.')
        return turn, policy

    @staticmethod
    def _fingerprint(target, payload):
        return hashlib.sha256((target+'\0'+payload).encode()).hexdigest()

    def begin(self, handle, request_id, target, public_payload):
        with self._mutex:
            turn, policy = self._turn(handle, target)
            if (not isinstance(request_id, str) or not 1 <= len(request_id) <= 128
                    or not isinstance(public_payload, str) or not 1 <= len(public_payload) <= 12000):
                raise Denied('Invalid request.')
            fingerprint = self._fingerprint(target, public_payload)
            existing = self._records.get(request_id)
            if existing:
                if (existing.epoch != self.epoch or existing.turn_key != turn.key
                        or existing.fingerprint != fingerprint or existing.revision != policy.revision):
                    raise Denied('Request ID cannot be rebound.')
                return existing
            questions = [record for record in self._records.values() if record.turn_key == turn.key]
            if questions and any(record.state != 'REPLIED' for record in questions):
                raise Denied('Previous logical question is not complete; do not resend.')
            if len(questions) >= policy.max_questions:
                raise Denied('This turn has reached its question limit.')
            return self._save(Request(request_id, self.epoch, handle, turn.key, turn.project,
                                      turn.host, target, policy.revision, len(questions)+1,
                                      fingerprint, 'WAIT_CONFIRM' if policy.confirm else 'PREPARING'))

    def _current(self, request_id):
        record = self._records.get(request_id)
        if record is None:
            raise Denied('Unknown request.')
        turn, policy = self._turn(record.handle, record.target)
        if (record.epoch != self.epoch or record.turn_key != turn.key
                or record.revision != policy.revision):
            if record.state in PENDING:
                self._save(replace(record, state='CANCELLED'))
            self._revoked.add(record.turn_key)
            raise Denied('Request eligibility has changed.')
        return record

    def confirm(self, request_id, accepted):
        """Trusted native user-answer path only, not a model-supplied boolean."""
        with self._mutex:
            record = self._current(request_id)
            if record.state != 'WAIT_CONFIRM' or type(accepted) is not bool:
                raise Denied('No current confirmation is pending.')
            if not accepted:
                self._revoked.add(record.turn_key)
            return self._save(replace(record, state='PREPARING' if accepted else 'CANCELLED'))

    def ready(self, request_id):
        """Preparation callback has no execution right; revalidate at final handoff."""
        with self._mutex:
            record = self._current(request_id)
            if record.state != 'PREPARING':
                raise Denied('Request is not preparing.')
            return self._save(replace(record, state='READY'))

    def submit(self, request_id, public_payload):
        with self._mutex:
            record = self._current(request_id)
            if record.state in ('SENT', 'REPLIED'):
                return record  # Duplicate transport request never calls the supplier.
            if (record.state != 'READY' or not isinstance(public_payload, str)
                    or record.fingerprint != self._fingerprint(record.target, public_payload)):
                raise Denied('Request is not ready for this payload.')
            # This lock serializes final delivery with stop/policy changes. Intent
            # is durable first. If the process dies anywhere after this point,
            # recovery is UNKNOWN even when the supplier saw zero deliveries.
            record = self._save(replace(record, state='SUBMITTING'))
            try:
                receipt = self.handoff.deliver(record, public_payload)
                if not isinstance(receipt, str) or not receipt or len(receipt) > 512:
                    raise ValueError('Missing handoff receipt.')
                return self._save(replace(record, state='SENT', receipt=receipt))
            except BaseException:
                self._revoked.add(record.turn_key)
                self._save(replace(record, state='UNKNOWN'))
                raise

    def replied(self, request_id, receipt):
        """An authenticated late reply updates history only, never creates work."""
        with self._mutex:
            if self._db is None:
                raise Denied('Coordinator history is closed.')
            record = self._records.get(request_id)
            if record is None or record.state != 'SENT' or record.receipt != receipt:
                raise Denied('Receipt does not match a sent request.')
            return self._save(replace(record, state='REPLIED'))

    def record(self, request_id):
        with self._mutex:
            return self._records.get(request_id)

    def _cancel(self, project=None):
        for record in list(self._records.values()):
            if project is None or record.project == project:
                self._revoked.add(record.turn_key)
                if record.state in PENDING:
                    self._save(replace(record, state='CANCELLED'))

    def stop(self):
        with self._mutex:
            if self.state == 'STOPPED':
                return
            self.state = 'STOPPING'
            if self._db is not None:
                self._cancel()
            self.state = 'STOPPED'

    def close(self):
        with self._mutex:
            self.stop()
            if self._db is not None:
                self._db.close()
                self._db = None
            if self._owner is not None:
                os.close(self._owner)
                self._owner = None

    def __enter__(self):
        return self

    def __exit__(self, *unused):
        self.close()
