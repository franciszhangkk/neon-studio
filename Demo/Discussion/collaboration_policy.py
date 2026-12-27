"""Explicit project collaboration consent, separate from monitoring and dispatch.

This is a local native-UI storage API, not an AI tool. A valid policy is only
one prerequisite for an invitation: the runtime must independently verify the
App instance, current main turn and final handoff. Reading a policy never
creates files, installs connectors, edits project rules or enables a platform.
"""
import argparse
import contextlib
import fcntl
import hashlib
import json
import os
from pathlib import Path
import stat
import sys
import unicodedata
import uuid


ROOT = Path.home() / 'Library/Application Support/NeonStudio/CollaborationPolicies'
VERSION = 1
HOSTS = ('codex', 'gemini', 'cindy', 'deepseek')
CONDITIONS = ('choice', 'verify', 'coupled', 'explore')
MAX_BYTES = 65536
MAX_REVISION = 2 ** 53 - 1  # Also represented exactly in native/web JSON.
FIELDS = frozenset(('version', 'project', 'id', 'revision', 'enabled',
                    'participants', 'invitations', 'conditions', 'confirm'))


class PolicyError(ValueError):
    pass


class RevisionConflict(PolicyError):
    pass


def canonical_project(project):
    path = Path(project).resolve(strict=True)
    if (not path.is_dir() or path in (Path('/'), Path.home().resolve())
            or any(ord(c) < 32 for c in str(path))):
        raise PolicyError('请选择单独的项目文件夹。')
    return path


def project_id(project):
    path = canonical_project(project)
    return hashlib.sha256(unicodedata.normalize('NFC', str(path)).encode()).hexdigest()


def _unique(pairs):
    data = dict(pairs)
    if len(data) != len(pairs):
        raise PolicyError('协作设置包含重复字段。')
    return data


def _members(value, choices):
    return (type(value) is list and all(type(x) is str and x in choices for x in value)
            and len(value) == len(set(value)))


def validate(data, project):
    """Reject partial, future and malformed policies; never fill permission gaps."""
    project = canonical_project(project)
    if (type(data) is not dict or set(data) != FIELDS
            or type(data['version']) is not int or data['version'] != VERSION
            or data['project'] != str(project) or data['id'] != project_id(project)
            or type(data['revision']) is not int or not 1 <= data['revision'] <= MAX_REVISION
            or type(data['enabled']) is not bool or type(data['confirm']) is not bool
            or not _members(data['participants'], HOSTS)
            or not _members(data['conditions'], CONDITIONS)
            or type(data['invitations']) is not dict):
        raise PolicyError('项目协作设置不完整或版本不兼容，已禁止邀请。')
    participants, invitations = data['participants'], data['invitations']
    if (set(invitations) != set(participants)
            or any(not _members(group, participants) or host in group
                   for host, group in invitations.items())
            or (data['enabled'] and (len(participants) < 2 or not any(invitations.values())))):
        raise PolicyError('请明确选择参与平台和允许的邀请方向。')
    return data


def _private_file(meta):
    if (not stat.S_ISREG(meta.st_mode) or meta.st_uid != os.getuid()
            or meta.st_nlink != 1 or stat.S_IMODE(meta.st_mode) & 0o077):
        raise PolicyError('协作设置必须是当前用户的私有普通文件。')


@contextlib.contextmanager
def _directory(create=False):
    if not ROOT.is_absolute() or ROOT.resolve() != ROOT:
        raise PolicyError('协作设置目录不可用。')
    if create:
        ROOT.mkdir(mode=0o700, parents=True, exist_ok=True)
    try:
        fd = os.open(ROOT, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    except FileNotFoundError:
        if not create:
            yield None
            return
        raise
    try:
        meta = os.fstat(fd)
        if (meta.st_uid != os.getuid() or stat.S_IMODE(meta.st_mode) & 0o077
                or ROOT.resolve() != ROOT):
            raise PolicyError('协作设置目录必须仅供当前用户访问。')
        yield fd
    finally:
        os.close(fd)


def _read(fd, project):
    if fd is None:
        return None
    name = project_id(project) + '.json'
    try:
        source = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=fd)
    except FileNotFoundError:
        return None
    with os.fdopen(source, 'rb') as stream:
        meta = os.fstat(stream.fileno())
        _private_file(meta)
        if meta.st_size > MAX_BYTES:
            raise PolicyError('协作设置过大，已禁止邀请。')
        raw = stream.read(MAX_BYTES + 1)
        if len(raw) > MAX_BYTES:
            raise PolicyError('协作设置过大，已禁止邀请。')
    return validate(json.loads(raw, object_pairs_hook=_unique), project)


def read_status(project):
    """Read-only diagnostic for native UI; every non-valid state denies consent."""
    try:
        project = canonical_project(project)
        with _directory() as fd:
            policy = _read(fd, project)
        status = ('enabled' if policy['enabled'] else 'disabled') if policy else 'missing'
        return dict(status=status, policy=policy)
    except (ValueError, TypeError, RuntimeError):
        return dict(status='invalid', policy=None)
    except OSError:
        return dict(status='unavailable', policy=None)


def load(project):
    """Return a complete policy, or None on every unavailable/invalid state."""
    return read_status(project)['policy']


def allows(project, host, provider=None):
    policy = load(project)
    if not policy or not policy['enabled'] or type(host) is not str or host not in HOSTS:
        return False
    targets = policy['invitations'].get(host, [])
    return bool(targets) if provider is None else type(provider) is str and provider in targets


def require_allowed(project, host, provider=None):
    """Read once so the caller can bind the exact revision to its runtime check."""
    policy = load(project)
    targets = policy['invitations'].get(host, []) if policy and type(host) is str else []
    if (not policy or not policy['enabled'] or not targets
            or (provider is not None and (type(provider) is not str or provider not in targets))):
        raise PermissionError('此项目尚未授权该平台发起此项 AI 协作。')
    return policy


def _write(fd, name, data):
    temp = '.policy-' + uuid.uuid4().hex + '.tmp'
    out = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=fd)
    try:
        with os.fdopen(out, 'wb') as stream:
            stream.write(json.dumps(data, ensure_ascii=False, separators=(',', ':')).encode())
            stream.flush()
            os.fsync(stream.fileno())
        os.replace(temp, name, src_dir_fd=fd, dst_dir_fd=fd)
        os.fsync(fd)
    finally:
        try:
            os.unlink(temp, dir_fd=fd)
        except FileNotFoundError:
            pass


def configure(project, *, enabled, participants, invitations, conditions, confirm, expected_revision):
    """Explicit native-UI mutation with optimistic concurrency; not AI authority.

    expected_revision=0 means no prior policy. Corrupt files are not silently
    repaired or treated as a fresh grant. A caller must display and resolve a
    storage error instead of replacing an unrecognized permission record.
    """
    project = canonical_project(project)
    if type(expected_revision) is not int or not 0 <= expected_revision < MAX_REVISION:
        raise PolicyError('无效的协作设置版本。')
    data = dict(version=VERSION, project=str(project), id=project_id(project),
                revision=expected_revision + 1, enabled=enabled, participants=participants,
                invitations=invitations, conditions=conditions, confirm=confirm)
    # Validate before any filesystem mutation. Copy nested values so a caller
    # cannot change the payload between validation and serialization.
    data = validate(json.loads(json.dumps(data, ensure_ascii=False)), project)
    with _directory(create=True) as fd:
        lock = os.open('policy.lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW | os.O_NONBLOCK,
                       0o600, dir_fd=fd)
        try:
            _private_file(os.fstat(lock))
            # A stalled settings writer must not hold the native UI/helper
            # indefinitely. The caller can refresh after this explicit failure;
            # reads remain lock-free and keep the previous complete policy.
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            previous = _read(fd, project)
            revision = previous['revision'] if previous else 0
            if revision != expected_revision:
                raise RevisionConflict('项目协作设置刚刚改变，请刷新后再操作。')
            _write(fd, data['id'] + '.json', data)
        finally:
            os.close(lock)
    return data


def main():
    parser = argparse.ArgumentParser(description='本机项目 AI 协作设置（仅供工作室界面调用）')
    parser.add_argument('action', choices=('get', 'set'))
    parser.add_argument('project')
    args = parser.parse_args()
    try:
        if args.action == 'get':
            result = read_status(args.project)
            print(json.dumps(dict(**result, error=''), ensure_ascii=False))
            return 0
        else:
            raw = sys.stdin.buffer.read(MAX_BYTES + 1)
            if len(raw) > MAX_BYTES:
                raise PolicyError('协作设置过大。')
            config = json.loads(raw, object_pairs_hook=_unique)
            if type(config) is not dict or set(config) != {
                    'enabled', 'participants', 'invitations', 'conditions', 'confirm', 'expected_revision'}:
                raise PolicyError('协作设置参数不完整。')
            policy = configure(args.project, **config)
        print(json.dumps(dict(policy=policy, error=''), ensure_ascii=False))
        return 0
    except (OSError, ValueError, TypeError, RuntimeError):
        print(json.dumps(dict(policy=None, error='无法更新项目协作设置，请刷新并检查访问权限。'), ensure_ascii=False))
        return 1


if __name__ == '__main__':
    sys.exit(main())
