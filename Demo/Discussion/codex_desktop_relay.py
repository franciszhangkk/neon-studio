#!/usr/bin/python3 -I
"""Experimental Desktop CLI transport adapter; never changes approval policy.

The launcher execs the installed official CLI, preserving its PID and Desktop
parent. A child carries JSONL messages over the public Unix WebSocket transport.
Only connection metadata is published; no messages, arguments, environment,
credentials, or native parent bindings are written to the registry.
Only direct launches by the verified desktop frontends use the relay; internal
services and unknown parents retain the official CLI's original transport.

CODEX_CLI_PATH is an installed Desktop implementation detail, not a documented
stable desktop API. An override also omits Desktop's automatic Sites Git
credential setup and CODEX_APP_RUNTIME_GIT_PATH; this adapter does not imitate
the bundled-runtime identity or recreate those credentials.
"""
import contextlib
import hashlib
import json
import os
from pathlib import Path
import re
import select
import signal
import stat
import subprocess
import sys
import time
import uuid

APP = Path('/Applications/ChatGPT.app')
CLI = APP / 'Contents/Resources/codex-cli/bin/codex'
NODE = APP / 'Contents/Resources/cua_node/bin/node'
WS_LIBRARY = APP / 'Contents/Resources/cua_node/lib/node_modules/playwright-core/lib/utilsBundle.js'
TRANSPORT = Path(__file__).resolve().with_name('codex_desktop_transport.cjs')
REGISTRY = Path.home() / 'Library/Application Support/NeonStudio/CodexApprovalRelays'
SOCKET_ROOT = Path('/private/tmp') / ('neon-codex-relay-' + str(os.getuid()))
DAEMON_SOCKET_ROOT = Path('/private/tmp') / ('codex-daemon-' + str(os.getuid()))
MAX_QUEUE = 256 * 1024
START_TIMEOUT = 30


def official_desktop_executable(executable):
    """Recognize only installed desktop frontends, never internal services."""
    if not isinstance(executable, str):
        return False
    spot = APP / 'Contents/Resources/Spot.app/Contents/MacOS/Spot'
    dot = spot.with_name('ChatGPT Dot')
    if executable in (str(spot), str(dot)):
        # This exact installed alias is allowed; arbitrary aliases are not.
        return (spot.parent.resolve() == spot.parent and spot.is_symlink()
                and os.readlink(spot) == 'ChatGPT Dot' and not dot.is_symlink()
                and dot.resolve() == dot and dot.is_file() and os.access(dot, os.X_OK))
    allowed = executable == str(APP / 'Contents/MacOS/ChatGPT') or re.fullmatch(
        r'/Applications/ChatGPT\.app/Contents/Frameworks/Codex Framework\.framework/Versions/'
        r'[0-9]+(?:\.[0-9]+)*/Helpers/Codex \(Aperitif\)\.app/Contents/MacOS/Codex \(Aperitif\)',
        executable) is not None
    if not allowed:
        return False
    path = Path(executable)
    return path.resolve() == path and path.is_file() and os.access(path, os.X_OK)


def official_desktop_parent(parent_pid):
    """Read only UID/executable, and fail closed to unchanged CLI behavior."""
    if type(parent_pid) is not int or parent_pid <= 1 or os.getppid() != parent_pid:
        return False
    try:
        parent = subprocess.check_output(
            ['/bin/ps', '-p', str(parent_pid), '-o', 'uid=', '-o', 'comm='],
            text=True, stderr=subprocess.DEVNULL, timeout=3).strip().split(None, 1)
        return (len(parent) == 2 and parent[0] == str(os.getuid())
                and official_desktop_executable(parent[1]) and os.getppid() == parent_pid)
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError):
        return False


def websocket_command(socket_path):
    """Command for a JSONL client using the installed library and public UDS."""
    if (not NODE.is_file() or not os.access(NODE, os.X_OK)
            or not WS_LIBRARY.is_file() or not TRANSPORT.is_file()):
        raise RuntimeError('Installed WebSocket runtime is unavailable')
    return [str(NODE), str(TRANSPORT), str(WS_LIBRARY), str(socket_path)]


def relay_arguments(args, socket_path):
    """Return altered transport args only for known ordinary stdio launches."""
    values = {'-c': 1, '--config': 1, '--enable': 1, '--disable': 1}
    index = 0
    while index < len(args) and args[index] != 'app-server':
        flag = args[index].split('=', 1)[0]
        if flag not in values:
            return None
        index += 1 if '=' in args[index] else 2
    if index >= len(args):
        return None
    values.update({'--listen': 1, '--log-dir': 1, '--startup-client-info': 1,
                   '--cloud-skills-snapshot': 1, '--code-mode-host': 1,
                   '--mcp-launch-cwd': 3, '--plugin-mcp-launch-cwd': 3})
    flags = {'--analytics-default-enabled', '--strict-config', '--stdio'}
    result = list(args[:index + 1])
    index += 1
    while index < len(args):
        raw = args[index]
        flag = raw.split('=', 1)[0]
        if flag in flags and '=' not in raw:
            if flag != '--stdio':
                result.append(raw)
            index += 1
            continue
        if flag not in values:
            # Includes daemon, proxy, schema generation, startup OAuth, help,
            # unknown future flags, and authenticated remote transports.
            return None
        count = values[flag]
        if '=' in raw:
            if count != 1:
                return None
            value = raw.split('=', 1)[1]
            consumed = 1
        else:
            if index + count >= len(args):
                return None
            value = args[index + 1]
            consumed = count + 1
        if flag == '--listen':
            if value != 'stdio://':
                return None
        else:
            result.extend(args[index:index + consumed])
        index += consumed
    return result + ['--listen', 'unix://' + str(socket_path)]


def private_directory(path):
    """Reject symlinks and existing insecure registry/socket directories."""
    path = Path(path)
    if path.resolve() != path:
        raise ValueError('Relay directory must not contain symlinks')
    path.mkdir(mode=0o700, parents=True, exist_ok=True)
    return require_private_directory(path)


def require_private_directory(path):
    path = Path(path)
    if path.resolve() != path:
        raise ValueError('Relay directory must not contain symlinks')
    info = path.lstat()
    if (not stat.S_ISDIR(info.st_mode) or info.st_uid != os.getuid()
            or stat.S_IMODE(info.st_mode) != 0o700):
        raise ValueError('Relay directory must be owned by this user with mode 0700')
    return path


def validate_control_socket(path, relay_id):
    """Return the verified socket target for this exact relay registration.

    The official macOS CLI publishes a single symlink to a short socket name:
    /private/tmp/codex-daemon-UID/sha256(absolute advertised socket path).
    No arbitrary symlink, writable directory, or other daemon is accepted.
    This helper performs no mutations and is shared by the approval observer.
    """
    if not isinstance(relay_id, str) or re.fullmatch('[0-9a-f]{32}', relay_id) is None:
        raise ValueError('Invalid relay identity')
    path = Path(path)
    if path != SOCKET_ROOT / relay_id / 'control.sock':
        raise ValueError('Control socket is outside this relay')
    require_private_directory(SOCKET_ROOT)
    require_private_directory(path.parent)
    info = path.lstat()
    if not stat.S_ISLNK(info.st_mode) or info.st_uid != os.getuid():
        raise ValueError('Control socket must be the official link owned by this user')
    require_private_directory(DAEMON_SOCKET_ROOT)
    target = DAEMON_SOCKET_ROOT / hashlib.sha256(os.fsencode(path)).hexdigest()
    if os.readlink(path) != str(target):
        raise ValueError('Unexpected official control socket target')
    info = target.lstat()
    if (not stat.S_ISSOCK(info.st_mode) or info.st_uid != os.getuid()
            or stat.S_IMODE(info.st_mode) != 0o600):
        raise ValueError('Control socket must be private and owned by this user')
    return target


def file_identity(path):
    try:
        info = Path(path).lstat()
        return info.st_dev, info.st_ino
    except FileNotFoundError:
        return None


def unlink_owned(path, identity):
    if identity is not None and file_identity(path) == identity:
        with contextlib.suppress(FileNotFoundError):
            Path(path).unlink()


def publish(manifest, payload):
    data = (json.dumps(payload, separators=(',', ':')) + '\n').encode()
    fd = os.open(manifest, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        while data:
            data = data[os.write(fd, data):]
        os.fsync(fd)
    finally:
        os.close(fd)
    return file_identity(manifest)


class InitializeTracker:
    """Inspect only bounded initialize framing; all bytes pass unchanged."""
    def __init__(self):
        self.buffers = [bytearray(), bytearray()]
        self.discarding = [False, False]
        self.request_id = None
        self.ready = False

    def feed(self, direction, chunk):
        if self.ready:
            return
        buffer = self.buffers[direction]
        for part in chunk.splitlines(keepends=True):
            complete = part.endswith(b'\n')
            if not self.discarding[direction]:
                buffer.extend(part)
                if len(buffer) > 65536:
                    buffer.clear()
                    self.discarding[direction] = True
            if not complete:
                continue
            if not self.discarding[direction]:
                try:
                    frame = json.loads(buffer)
                except (ValueError, UnicodeDecodeError):
                    frame = None
                if isinstance(frame, dict):
                    if direction == 0 and frame.get('method') == 'initialize' and type(frame.get('id')) in (str, int):
                        self.request_id = frame['id']
                    elif (direction == 1 and self.request_id is not None
                          and type(frame.get('id')) is type(self.request_id)
                          and frame.get('id') == self.request_id and isinstance(frame.get('result'), dict)
                          and 'error' not in frame):
                        self.ready = True
            buffer.clear()
            self.discarding[direction] = False


def supervise(server_pid, parent_pid, relay_id, directory, manifest):
    socket_path = directory / 'control.sock'
    proxy = None
    socket_id = manifest_id = None
    original_umask = os.umask(0o077)
    def stop(_signum, _frame):
        raise SystemExit(0)
    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    try:
        until = time.monotonic() + START_TIMEOUT
        while time.monotonic() < until:
            if os.getppid() != server_pid:
                return
            if socket_path.exists():
                validate_control_socket(socket_path, relay_id)
                socket_id = file_identity(socket_path)
                break
            time.sleep(0.02)
        if socket_id is None:
            raise TimeoutError('Official app-server did not open its control socket')
        proxy = subprocess.Popen(websocket_command(validate_control_socket(socket_path, relay_id)),
                                 stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=2,
                                 env=os.environ.copy(), bufsize=0)
        input_fd, output_fd = proxy.stdin.fileno(), proxy.stdout.fileno()
        for fd in (0, 1, input_fd, output_fd):
            os.set_blocking(fd, False)
        outgoing, incoming = bytearray(), bytearray()
        output_closed = False
        tracker = InitializeTracker()
        until = time.monotonic() + START_TIMEOUT
        while True:
            parent_alive = os.getppid() == server_pid
            if output_closed and not incoming:
                break
            readers = ([0] if parent_alive and len(outgoing) < MAX_QUEUE else []) + (
                [output_fd] if not output_closed and len(incoming) < MAX_QUEUE else [])
            writers = ([input_fd] if parent_alive and outgoing else []) + ([1] if incoming else [])
            readable, writable, _ = select.select(readers, writers, [], 0.2)
            for fd in readable:
                try:
                    chunk = os.read(fd, 65536)
                except BlockingIOError:
                    continue
                if not chunk:
                    if fd == 0:
                        return
                    output_closed = True
                    continue
                direction = 0 if fd == 0 else 1
                tracker.feed(direction, chunk)
                (outgoing if direction == 0 else incoming).extend(chunk)
            for fd in writable:
                buffer = outgoing if fd == input_fd else incoming
                try:
                    count = os.write(fd, buffer)
                except BlockingIOError:
                    continue
                del buffer[:count]
            if tracker.ready and manifest_id is None and not incoming:
                if file_identity(socket_path) != socket_id or os.getppid() != server_pid:
                    raise ConnectionError('Relay changed before initialization')
                validate_control_socket(socket_path, relay_id)
                manifest_id = publish(manifest, {'schemaVersion': 1, 'relayId': relay_id,
                    'serverPid': server_pid, 'parentPid': parent_pid, 'cliPath': str(CLI),
                    'socketPath': str(socket_path), 'createdAt': time.time()})
            if not tracker.ready and time.monotonic() >= until:
                raise TimeoutError('Desktop did not initialize the official relay connection')
    except (OSError, ValueError, TimeoutError, ConnectionError) as error:
        # Never include exception details: some contain incoming frame data.
        with contextlib.suppress(OSError):
            os.write(2, ('Neon approval relay stopped (' + type(error).__name__ +
                         ', errno=' + str(getattr(error, 'errno', None)) +
                         '); no approval decisions were submitted.\n').encode())
    finally:
        if proxy is not None:
            with contextlib.suppress(OSError):
                proxy.terminate()
            try:
                proxy.wait(timeout=3)
            except subprocess.TimeoutExpired:
                proxy.kill()
                proxy.wait()
            proxy.stdin.close()
            proxy.stdout.close()
        # getppid cannot refer to a recycled process: it changes when our actual
        # parent exits. Only the official server exec'd by this launch is stopped.
        if os.getppid() == server_pid:
            with contextlib.suppress(ProcessLookupError):
                os.kill(server_pid, signal.SIGTERM)
        unlink_owned(manifest, manifest_id)
        unlink_owned(socket_path, socket_id)
        with contextlib.suppress(OSError):
            directory.rmdir()
        os.umask(original_umask)


def start_relay(args):
    relay_id = uuid.uuid4().hex
    # Internal services can inherit CODEX_CLI_PATH too. Only direct desktop
    # frontend launches change transport; all others retain stdin/stdout intact.
    candidate = SOCKET_ROOT / relay_id / 'control.sock'
    altered = relay_arguments(args, candidate)
    parent_pid = os.getppid()
    if altered is None or not official_desktop_parent(parent_pid):
        os.execve(str(CLI), [str(CLI)] + args, os.environ.copy())
    private_directory(REGISTRY)
    private_directory(SOCKET_ROOT)
    directory = SOCKET_ROOT / relay_id
    directory.mkdir(mode=0o700)
    if len(os.fsencode(candidate)) >= 104:
        directory.rmdir()
        raise ValueError('Relay socket path is too long')
    server_pid = os.getpid()
    child = os.fork()
    if child == 0:
        supervise(server_pid, parent_pid, relay_id, directory, REGISTRY / (relay_id + '.json'))
        os._exit(0)
    # The transport child alone owns Desktop JSONL. The Unix server receives
    # no stdin and must not interleave logs with the transport's stdout.
    null = os.open(os.devnull, os.O_RDONLY)
    os.dup2(null, 0)
    os.close(null)
    os.dup2(2, 1)
    os.execve(str(CLI), [str(CLI)] + altered, os.environ.copy())


def desktop_running():
    result = subprocess.run(['/usr/bin/pgrep', '-x', 'ChatGPT'],
                            stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    if result.returncode not in (0, 1):
        raise RuntimeError('Cannot determine whether ChatGPT is running')
    return result.returncode == 0


def launch_desktop():
    if desktop_running():
        print('请先保存并结束正在运行的任务，再完全退出 Codex / ChatGPT。此启动器不会关闭或重启应用。', file=sys.stderr)
        return 1
    script = Path(__file__).resolve()
    if not CLI.is_file() or not os.access(CLI, os.X_OK) or not os.access(script, os.X_OK):
        raise RuntimeError('Official runtime or executable relay is unavailable')
    # Scoped to this launch. No launchctl settings, app package, user config,
    # hook trust, approval policies, or persistent permissions are changed.
    subprocess.run(['/usr/bin/open', '-a', str(APP), '--env', 'CODEX_CLI_PATH=' + str(script),
                    '--env', 'CODEX_APP_SERVER_FORCE_CLI=1'], check=True)
    print('已请求以实验审批连接启动 Codex；请在工作室检查连接状态。普通方式重新打开即可恢复原启动方式。')
    return 0


def main():
    if sys.argv[1:] == ['--studio-launch-desktop']:
        return launch_desktop()
    if not CLI.is_file() or not os.access(CLI, os.X_OK):
        raise RuntimeError('Installed official Codex CLI is unavailable')
    start_relay(sys.argv[1:])
    return 0


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (OSError, ValueError, RuntimeError):
        print('无法启动实验审批连接；未修改 Codex 设置。请检查官方应用与启动器安装。', file=sys.stderr)
        sys.exit(1)
