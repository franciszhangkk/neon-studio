"""App-owned project identity and manual actions, independent of AI invitations.

No provider or project files are written. Until explicit migration, old project
registrations retain exactly their existing manual permission. A new record,
including an invalid one, takes precedence; it can never fall back to a grant.
Only native settings may call configure(). This module is not an MCP tool.
"""
import contextlib
import fcntl
import json
import os
from pathlib import Path
import re
import secrets
import stat
import sys
import unicodedata

import setup_project

ROOT = Path.home() / 'Library/Application Support/NeonStudio/Projects'
VERSION = 1
LIMIT = 16384
MAX_REVISION = 2**53 - 1


def _private(info, directory=False):
    kind = stat.S_ISDIR if directory else stat.S_ISREG
    if (not kind(info.st_mode) or info.st_uid != os.geteuid()
            or stat.S_IMODE(info.st_mode) != (0o700 if directory else 0o600)
            or not directory and info.st_nlink != 1):
        raise ValueError('项目记录目录或文件权限不正确。')


@contextlib.contextmanager
def _directory(create=False):
    # Descriptor-relative access pins the directory throughout each operation.
    if not ROOT.is_absolute() or '..' in ROOT.parts or ROOT == Path('/'):
        raise ValueError('项目记录位置无效。')
    with contextlib.ExitStack() as stack:
        flags = os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW
        directory = os.open('/', flags)
        stack.callback(os.close, directory)
        for part in ROOT.parts[1:]:
            try:
                child = os.open(part, flags, dir_fd=directory)
            except FileNotFoundError:
                if not create:
                    yield None
                    return
                with contextlib.suppress(FileExistsError):
                    os.mkdir(part, 0o700, dir_fd=directory)
                child = os.open(part, flags, dir_fd=directory)
            stack.callback(os.close, child)
            directory = child
        _private(os.fstat(directory), True)
        yield directory


def _project(project):
    path = Path(project).resolve(strict=True)
    if (not path.is_dir() or path in (Path('/'), Path.home().resolve())
            or any(ord(c) < 32 for c in str(path))):
        raise ValueError('请选择单独的项目文件夹。')
    return path


def _validate(value, key):
    if (not isinstance(value, dict)
            or set(value) != {'version', 'id', 'project', 'revision', 'manualAllowed'}
            or type(value['version']) is not int or value['version'] != VERSION
            or type(value['revision']) is not int or not 1 <= value['revision'] <= MAX_REVISION
            or type(value['manualAllowed']) is not bool or value['id'] != key
            or not isinstance(value['project'], str) or not value['project'].startswith('/')):
        raise ValueError('项目记录格式不兼容。')
    path = _project(value['project'])
    if str(path) != value['project'] or setup_project.project_id(path) != key:
        raise ValueError('项目身份已变化。')
    return value


def _read(directory, key):
    if directory is None:
        return None
    try:
        fd = os.open(key + '.json', os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory)
    except FileNotFoundError:
        return None
    with os.fdopen(fd, 'rb') as stream:
        _private(os.fstat(fd))
        raw = stream.read(LIMIT + 1)
    if len(raw) > LIMIT:
        raise ValueError('项目记录过大。')
    return _validate(json.loads(raw, object_pairs_hook=setup_project.unique), key)


def configure(project, *, manual_allowed, expected_revision, expected_project_id=None):
    """Explicit native operation. Observation alone must never grant access."""
    path = _project(project)
    if (type(manual_allowed) is not bool or type(expected_revision) is not int
            or not 0 <= expected_revision < MAX_REVISION
            or expected_project_id is not None and (not isinstance(expected_project_id,str)
                or re.fullmatch('[a-f0-9]{64}',expected_project_id) is None)):
        raise ValueError('项目设置无效。')
    key = setup_project.project_id(path)
    with _directory(create=True) as directory:
        lock = os.open('.lock', os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW | os.O_NONBLOCK, 0o600, dir_fd=directory)
        try:
            _private(os.fstat(lock))
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if expected_project_id is not None and key != expected_project_id:
                raise ValueError('项目文件夹已变化，请重新打开项目并确认许可。')
            old = _read(directory, key)
            if (old['revision'] if old else 0) != expected_revision:
                raise ValueError('项目设置刚刚发生变化，请重新读取。')
            value = dict(version=VERSION, id=key, project=str(path),
                         revision=expected_revision + 1, manualAllowed=manual_allowed)
            name = '.tmp-' + secrets.token_hex(16)
            try:
                fd = os.open(name, os.O_CREAT | os.O_EXCL | os.O_WRONLY | os.O_NOFOLLOW, 0o600, dir_fd=directory)
                with os.fdopen(fd, 'w', encoding='utf-8') as stream:
                    json.dump(value, stream, ensure_ascii=False, allow_nan=False)
                    stream.flush()
                    os.fsync(stream.fileno())
                os.replace(name, key + '.json', src_dir_fd=directory, dst_dir_fd=directory)
                os.fsync(directory)
            finally:
                with contextlib.suppress(FileNotFoundError):
                    os.unlink(name, dir_fd=directory)
            return value
        finally:
            os.close(lock)


def manual_status(project):
    """Read the exact revision before a native grant/revoke confirmation.

    Do not create a record while observing. A malformed current record must
    raise, not become a missing record that an ordinary grant could overwrite.
    """
    path = _project(project)
    key = setup_project.project_id(path)
    with _directory() as directory:
        current = _read(directory, key)
    if current is not None:
        return {name: current[name] for name in ('id', 'revision', 'manualAllowed')}
    allowed = False
    try:
        setup_project.require_enabled(path)
        allowed = True
    except (ValueError, OSError, RuntimeError, KeyError, TypeError):
        pass
    return dict(id=key, revision=0, manualAllowed=allowed)


def require_manual(project, *, legacy_authorized=False):
    """Target/turn/action-specific checks remain the caller's responsibility.

    Only an already verified legacy connector may pass legacy_authorized=True.
    This preserves the old development connector without a Cooperation record;
    a new revoked/invalid record still takes precedence over that capability.
    """
    try:
        path = _project(project)
        with _directory() as directory:
            current = _read(directory, setup_project.project_id(path))
        if current is not None:
            if current['manualAllowed']:
                return
            raise ValueError('项目手动操作未开启。')
        if legacy_authorized is True:
            return
        # Compatibility read only. Never use CollaborationPolicies.enabled.
        setup_project.require_enabled(path)
        return
    except (ValueError, OSError, RuntimeError, KeyError, TypeError):
        raise RuntimeError('此项目尚未允许工作室手动操作，或项目记录不可用。') from None


def _display_paths(project):
    """Keep Foundation's existing room IDs without changing canonical keys."""
    path = _project(project)
    paths = [path]
    # Foundation contracts these macOS system aliases; pathlib resolves them
    # to /private instead. Never accept an arbitrary user-created symlink.
    if sys.platform == 'darwin' and path.parts[1:3] in (
            ('private', 'var'), ('private', 'tmp'), ('private', 'etc')):
        alias = Path('/', *path.parts[2:])
        with contextlib.suppress(OSError):
            if alias.samefile(path):
                paths.append(alias)
    return paths


def _studio_ids(project):
    return {setup_project.digest(unicodedata.normalize('NFC', str(path)))[:24]
            for path in _display_paths(project)}


def _legacy_project(file):
    value = json.loads(setup_project.contents(file) or '{}', object_pairs_hook=setup_project.unique)
    spelling = value['project']
    if not isinstance(spelling, str) or not Path(spelling).is_absolute():
        raise ValueError('项目身份已变化。')
    path = _project(spelling)
    if setup_project.project_id(path) != file.stem or spelling not in {str(p) for p in _display_paths(path)}:
        raise ValueError('项目身份已变化。')
    return path


def project_for(studio):
    if not isinstance(studio, str) or not re.fullmatch('[0-9a-f]{24}', studio):
        raise ValueError('项目标识无效。')
    with _directory() as directory:
        keys = set() if directory is None else {name[:-5] for name in os.listdir(directory)
            if re.fullmatch('[0-9a-f]{64}\\.json', name)}
        if sum(key.startswith(studio) for key in keys) > 1:
            raise ValueError('项目标识不唯一。')
        candidates, current = {}, {}
        for key in sorted(keys):
            try:
                value = _read(directory, key)
                if value is None:
                    raise ValueError('项目记录已变化。')
                path = _project(value['project'])
                current[key] = value
                if studio in _studio_ids(path):
                    candidates[key] = path
            except (ValueError, OSError, KeyError, TypeError):
                # A corrupt unrelated project must not hide healthy projects.
                # For alias IDs a valid legacy identity can locate this key,
                # but the authoritative new record is read again below.
                if key.startswith(studio):
                    raise ValueError('项目记录不可用。') from None
        files = [file for file in setup_project.ROOT.glob('*.json')
                 if re.fullmatch('[0-9a-f]{64}', file.stem) and file.stem not in current]
        if sum(file.stem.startswith(studio) for file in files) > 1:
            raise ValueError('项目标识不唯一。')
        for file in files:
            try:
                path = _legacy_project(file)
                if studio in _studio_ids(path):
                    candidates[file.stem] = path
            except (ValueError, OSError, KeyError, TypeError):
                if file.stem.startswith(studio):
                    raise ValueError('项目记录不可用。') from None
        if len(candidates) != 1:
            raise ValueError('项目未登记或标识不唯一。')
        key, path = next(iter(candidates.items()))
        # Re-read by canonical key even when discovery used a Foundation ID.
        # A damaged/revoked new record must never fall back to the old grant.
        value = _read(directory, key)
        if value is not None:
            if not value['manualAllowed']:
                raise ValueError('项目手动操作未开启。')
            return path
        if key in keys:
            raise ValueError('项目记录已变化。')
        setup_project.require_enabled(path)
        return path
