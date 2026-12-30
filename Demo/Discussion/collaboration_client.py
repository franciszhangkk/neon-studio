"""Single-shot private IPC to the owning App. No executable queue or fallback."""
import ctypes
import fcntl
import json
import os
from pathlib import Path
import socket
import stat
import struct
import sys
import time
import uuid

ROOT = Path.home() / 'Library/Application Support/NeonStudio/CollaborationRuntime'
PROTOCOL = 1
MAX_PACKET = 131072
TIMEOUT = 115
HANDSHAKE_TIMEOUT = 1
UNAVAILABLE = '工作室协作服务不可用或本次连接已失效。本次未重试，请独立继续并查看工作室状态。'


def _uuid(value):
    return isinstance(value, str) and str(uuid.UUID(value)) == value.lower()


def _unique(pairs):
    result = dict(pairs)
    if len(result) != len(pairs):
        raise ValueError('duplicate fields')
    return result


def _peer_uid(sock):
    if hasattr(sock, 'getpeereid'):
        return sock.getpeereid()[0]
    if sys.platform == 'darwin':
        uid, gid = ctypes.c_uint(), ctypes.c_uint()
        libc = ctypes.CDLL(None, use_errno=True)
        call = libc.getpeereid
        call.argtypes = [ctypes.c_int, ctypes.POINTER(ctypes.c_uint), ctypes.POINTER(ctypes.c_uint)]
        call.restype = ctypes.c_int
        if call(sock.fileno(), ctypes.byref(uid), ctypes.byref(gid)) != 0:
            raise OSError(ctypes.get_errno(), 'peer credentials')
        return uid.value
    if hasattr(socket, 'SO_PEERCRED'):
        return struct.unpack('3i', sock.getsockopt(socket.SOL_SOCKET, socket.SO_PEERCRED, 12))[1]
    raise OSError('peer credentials unavailable')


def _validate_path():
    if not ROOT.is_absolute() or ROOT.resolve(strict=True) != ROOT:
        raise ValueError('unsafe runtime directory')
    info = ROOT.lstat()
    if (not stat.S_ISDIR(info.st_mode) or info.st_uid != os.geteuid()
            or stat.S_IMODE(info.st_mode) != 0o700):
        raise ValueError('unsafe runtime directory')
    path = ROOT / 'runtime.sock'
    info = path.lstat()
    if (not stat.S_ISSOCK(info.st_mode) or info.st_uid != os.geteuid()
            or stat.S_IMODE(info.st_mode) != 0o600 or path.resolve() != path):
        raise ValueError('unsafe runtime socket')
    return path, (info.st_dev, info.st_ino)


def active_instance():
    """Cheap liveness hint, never permission. No task reads, probe IPC or startup.

    StudioLocalSocket holds this exclusive lock for the listener's lifetime.
    A crash may leave the socket path, but the kernel releases the lock.
    """
    try:
        _, identity = _validate_path()
        fd = os.open(ROOT / 'owner.lock', os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        try:
            info = os.fstat(fd)
            if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.geteuid()
                    or info.st_nlink != 1 or stat.S_IMODE(info.st_mode) != 0o600 or info.st_size):
                return None
            try:
                fcntl.flock(fd, fcntl.LOCK_SH | fcntl.LOCK_NB)
            except BlockingIOError:
                return identity
        finally:
            os.close(fd)
    except (OSError, RuntimeError, ValueError):
        pass
    return None


def _connect(sock, path):
    if len(os.fsencode(path)) < 104:
        sock.connect(str(path))
        return
    # The stdio connector is single-threaded. Darwin's sockaddr_un cannot
    # contain every valid home-directory path; restore cwd immediately.
    old = os.open('.', os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.chdir(path.parent)
        sock.connect(path.name)
    finally:
        os.fchdir(old)
        os.close(old)


def _read(sock, deadline):
    data = bytearray()
    while len(data) <= MAX_PACKET:
        left = deadline - time.monotonic()
        if left <= 0:
            raise TimeoutError()
        sock.settimeout(left)
        chunk = sock.recv(1)
        if not chunk:
            raise ConnectionError()
        if chunk == b'\n':
            return json.loads(data, object_pairs_hook=_unique)
        data.extend(chunk)
    raise ValueError('oversized reply')


def request(name, args, *, project, host, thread=None, turn=None):
    """Every call gets one connection and one epoch. Failure never resends."""
    request_id = str(uuid.uuid4())
    deadline = time.monotonic() + TIMEOUT
    try:
        path, identity = _validate_path()
        with socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as sock:
            # Only a submitted request may wait for a human or a model.
            handshake_deadline = min(deadline, time.monotonic() + HANDSHAKE_TIMEOUT)
            sock.settimeout(HANDSHAKE_TIMEOUT)
            _connect(sock, path)
            if _peer_uid(sock) != os.geteuid() or _validate_path()[1] != identity:
                raise ValueError('runtime replaced')
            hello = _read(sock, handshake_deadline)
            if (not isinstance(hello, dict) or set(hello) != {'protocol', 'epoch'}
                    or type(hello['protocol']) is not int or hello['protocol'] != PROTOCOL
                    or not _uuid(hello['epoch'])):
                raise ValueError('invalid handshake')
            epoch = hello['epoch']
            packet = dict(protocol=PROTOCOL, epoch=epoch, requestId=request_id,
                          name=name, args=args, host=host, project=str(Path(project).resolve(strict=True)),
                          thread=thread, turn=turn)
            data = json.dumps(packet, ensure_ascii=False, allow_nan=False).encode() + b'\n'
            if len(data) > MAX_PACKET:
                raise ValueError('oversized request')
            sock.settimeout(TIMEOUT)
            sock.sendall(data)
            response = _read(sock, deadline)
            if (not isinstance(response, dict) or type(response.get('protocol')) is not int
                    or response['protocol'] != PROTOCOL or response.get('epoch') != epoch
                    or response.get('requestId') != request_id or type(response.get('ok')) is not bool):
                raise ValueError('response does not match this connection')
            if response['ok']:
                if not isinstance(response.get('text'), str):
                    raise ValueError('invalid response text')
                return response['text']
            message = response.get('error')
            if not isinstance(message, str) or not message or len(message) > 2000:
                raise ValueError('invalid response error')
            raise RuntimeError(message)
    except RuntimeError:
        raise
    except (OSError, ValueError, TypeError, KeyError):
        raise RuntimeError(UNAVAILABLE) from None
