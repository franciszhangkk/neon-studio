"""One local, short-lived receiver per Codex desktop question. No answer spool."""
from collections import deque
import contextlib
import errno
import hashlib
import json
import os
from pathlib import Path
import re
import socket
import stat
import sys
import time
import uuid


ROOT = Path.home() / 'Library/Application Support/NeonStudio/Replies'
MAX_ANSWER = 128 * 1024
MAX_PACKET = MAX_ANSWER * 6 + 4096  # JSON escapes
STOP = {'task_started', 'task_complete', 'turn_aborted', 'task_failed', 'turn_failed',
        'exec_approval_request', 'apply_patch_approval_request', 'request_permissions',
        'request_user_input', 'user_message'}


def _lines(path):
    # Like CodexReader, look for the envelope type at either end of a line.
    # Retain the suffix even if an oversized message exceeds our decode limit.
    with path.open('rb') as stream:
        pos, parts, suffix = stream.seek(0, 2), deque(maxlen=65), b''
        while pos:
            size = min(65536, pos)
            pos -= size
            stream.seek(pos)
            for i, part in enumerate(reversed(stream.read(size).split(b'\n'))):
                if i:
                    yield b''.join(reversed(parts)), suffix
                    parts.clear()
                    suffix = b''
                if len(suffix) < 256:
                    suffix = part[-(256-len(suffix)):] + suffix
                parts.append(part)
        yield b''.join(reversed(parts)), suffix


def events_for_thread(path, thread):
    """Newest first. Stop at an unreadable event instead of using an older turn."""
    for line, suffix in _lines(path):
        if b'"event_msg"' not in line[:256] and b'"event_msg"' not in suffix:
            continue
        try:
            event = json.loads(line)
        except (ValueError, RecursionError):
            return
        if not isinstance(event, dict) or event.get('type') != 'event_msg':
            continue
        p = event.get('payload')
        if not isinstance(p, dict) or p.get('thread_id', thread) != thread:
            continue
        yield p


def _latest(thread, turn, path):
    for p in events_for_thread(path, thread):
        kind = p.get('type')
        if kind == 'task_started':
            return None
        if kind == 'user_message' and p.get('turn_id') is None:
            return None
        if p.get('turn_id', turn) != turn:
            continue
        if kind in STOP:
            return None
        item = p.get('item')
        if kind != 'item_completed' or not isinstance(item, dict):
            continue
        if item.get('type') == 'UserMessage':
            return None
        if item.get('type') == 'AgentMessage' and item.get('questions'):
            if (p.get('turn_id') == turn and item.get('delivery') == 'async'
                    and isinstance(item['questions'], list)):
                return item.get('id')
            return None


def _paths(thread, turn, item):
    if (not all(isinstance(v, str) and str(uuid.UUID(v)) == v for v in (thread, turn))
            or not isinstance(item, str) or not item.strip() or len(item.encode()) > 256):
        raise ValueError('invalid question')
    if ROOT.resolve() != ROOT:
        raise ValueError('unsafe directory')
    ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    info = ROOT.lstat()
    if not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid() or info.st_mode & 0o077:
        raise ValueError('unsafe directory')
    name = hashlib.sha256((thread + '/' + turn + '\n' + item).encode()).hexdigest()[:32]
    return ROOT / (name + '.sock'), ROOT / (name + '.ack')


def _expire(current):
    now = time.time()
    for file in ROOT.iterdir():
        if file == current or not re.fullmatch(r'[a-f0-9]{32}\.(sock|ack)', file.name):
            continue
        try:
            info = file.lstat()
            age = now - info.st_mtime
            if (file.suffix == '.ack' and stat.S_ISREG(info.st_mode) and age > 7 * 86400
                    or file.suffix == '.sock' and stat.S_ISSOCK(info.st_mode) and age > 180):
                file.unlink()
        except OSError:
            pass


def _address(operation, path):
    if len(os.fsencode(path)) < 104:
        return operation(str(path))
    # Darwin limits sun_path to 104 bytes. Both the stdio MCP host and send
    # helper are single-threaded. Restore cwd before doing any other work.
    saved = os.open('.', os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.chdir(path.parent)
        return operation(path.name)
    finally:
        os.fchdir(saved)
        os.close(saved)


def _decode(data):
    if len(data) > MAX_PACKET:
        raise ValueError('oversized packet')
    body = json.loads(data)
    if not isinstance(body, dict) or set(body) != {'thread', 'turn', 'item', 'answer'}:
        raise ValueError('invalid packet')
    answer = body['answer']
    if (not isinstance(answer, str) or not answer.strip() or '\x00' in answer
            or len(answer.encode()) > MAX_ANSWER):
        raise ValueError('invalid answer')
    return (body['thread'], body['turn'], body['item']), answer


def _result(status, **fields):
    return json.dumps(dict(status=status, **fields), ensure_ascii=False)


def _accept(peer, target, path, validate, ack, deadline):
    data = bytearray()
    while len(data) <= MAX_PACKET:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return dict(status='timeout')
        peer.settimeout(min(2, remaining))
        chunk = peer.recv(65536)
        if not chunk:
            break
        data.extend(chunk)
    received, answer = _decode(data)
    if received != target:
        return dict(status='stale')
    thread, turn, item = target
    try:
        validate()
    except Exception:
        return dict(status='stale')
    if _latest(thread, turn, path) != item or time.monotonic() >= deadline:
        return dict(status='stale')
    # Claim once, even if the sender disconnects before seeing confirmation.
    try:
        os.close(os.open(ack, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600))
    except FileExistsError:
        return dict(status='already_received')
    return dict(status='answered', item=item, answer=answer, notice='仅用于回答当前问题，不能替代授权或审批。')


def receive(thread, turn, path, validate, timeout=45, *, online=None):
    """Called only by the project host with a verified main thread and turn."""
    try:
        deadline = time.monotonic() + min(90, timeout)
        item = _latest(thread, turn, path)
        if not item:
            return _result('stale')
        target = thread, turn, item
        address, ack = _paths(*target)
        if ack.exists():
            return _result('already_received')
        _expire(ack)
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as server:
            _address(server.bind, address)
            inode = address.lstat().st_ino
            try:
                if ack.exists():
                    return _result('already_received')
                server.listen(1)
                previous = None
                while time.monotonic() < deadline:
                    # A crashed or restarted App cannot answer an older wait.
                    # Check only the private socket/owner, not all host tasks.
                    if online is not None and not online():
                        return _result('unavailable')
                    info = path.stat()
                    version = info.st_ino, info.st_size, info.st_mtime_ns
                    if version != previous:
                        if _latest(thread, turn, path) != item:
                            return _result('stale')
                        previous = version
                    server.settimeout(max(0.001, min(0.5, deadline - time.monotonic())))
                    try:
                        peer, _ = server.accept()
                    except socket.timeout:
                        continue
                    with peer:
                        result = _accept(peer, target, path, validate, ack, deadline)
                        with contextlib.suppress(OSError):
                            peer.sendall(b'sent' if result['status'] == 'answered' else b'stale')
                        return _result(**result)
                return _result('timeout')
            finally:
                # A suspended receiver can wake after expiry and replacement.
                with contextlib.suppress(OSError):
                    if address.lstat().st_ino == inode:
                        address.unlink()
    except OSError as exc:
        return _result('busy' if exc.errno == errno.EADDRINUSE else 'unavailable')
    except (ValueError, TypeError, RuntimeError):
        return _result('unavailable')


def send(data):
    """Single attempt. Never retry a possibly accepted packet."""
    status = 'failed'
    try:
        target, _ = _decode(data)
        address, ack = _paths(*target)
        if ack.exists():
            return 'stale'
        info = address.lstat()
        if not stat.S_ISSOCK(info.st_mode) or info.st_uid != os.geteuid():
            return 'failed'
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as client:
            client.settimeout(3)
            _address(client.connect, address)
            status = 'uncertain'
            client.sendall(data)
            client.shutdown(socket.SHUT_WR)
            confirmation = client.recv(16)
            if confirmation == b'stale':
                return 'stale'
            if confirmation == b'sent':
                receipt = ack.lstat()
                if (stat.S_ISREG(receipt.st_mode) and receipt.st_uid == os.geteuid()
                        and receipt.st_size == 0):
                    return 'sent'
    except (OSError, ValueError, TypeError, RuntimeError):
        pass
    return status


if __name__ == '__main__':
    print(send(sys.stdin.buffer.read(MAX_PACKET + 1)) if sys.argv[1:] == ['send'] else 'failed')
