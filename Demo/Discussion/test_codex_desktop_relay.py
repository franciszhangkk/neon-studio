"""No models or permissions: transport fixtures and installed CLI handshake."""
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import select
import socket
import stat
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import codex_desktop_relay as relay


class RelayTests(unittest.TestCase):
    def test_parent_paths_accept_only_known_desktop_frontends(self):
        with patch.object(Path, 'resolve', lambda path: path), patch.object(Path, 'is_file', return_value=True), \
                patch.object(relay.os, 'access', return_value=True):
            for executable in [str(relay.APP / 'Contents/MacOS/ChatGPT'),
                    str(relay.APP / 'Contents/Frameworks/Codex Framework.framework/Versions/184.2.1/'
                        'Helpers/Codex (Aperitif).app/Contents/MacOS/Codex (Aperitif)')]:
                self.assertTrue(relay.official_desktop_executable(executable))
            for executable in [str(relay.APP / 'Contents/MacOS/SkyComputerUseService'),
                    str(relay.APP / 'Contents/Library/XPCServices/SkyComputerUseService.xpc/'
                        'Contents/MacOS/SkyComputerUseService'),
                    '/tmp/ChatGPT.app/Contents/MacOS/ChatGPT',
                    str(relay.APP / 'Contents/MacOS/../MacOS/ChatGPT'),
                    str(relay.APP / 'Contents/MacOS/ChatGPT Helper'),
                    str(relay.APP / 'Contents/Frameworks/Codex Framework.framework/Versions/Current/'
                        'Helpers/Codex (Aperitif).app/Contents/MacOS/Codex (Aperitif)'), None]:
                self.assertFalse(relay.official_desktop_executable(executable))

    def test_spot_accepts_only_its_fixed_installed_dot_alias(self):
        spot = relay.APP / 'Contents/Resources/Spot.app/Contents/MacOS/Spot'
        dot = spot.with_name('ChatGPT Dot')
        with patch.object(Path, 'resolve', lambda path: path), patch.object(Path, 'is_file', return_value=True), \
                patch.object(Path, 'is_symlink', lambda path: path == spot), \
                patch.object(relay.os, 'access', return_value=True), \
                patch.object(relay.os, 'readlink', return_value='ChatGPT Dot') as readlink:
            self.assertTrue(relay.official_desktop_executable(str(spot)))
            self.assertTrue(relay.official_desktop_executable(str(dot)))
            readlink.return_value = '/tmp/ChatGPT Dot'
            self.assertFalse(relay.official_desktop_executable(str(spot)))
            readlink.return_value = 'ChatGPT Dot'
            with patch.object(Path, 'is_symlink', return_value=True):
                self.assertFalse(relay.official_desktop_executable(str(dot)))
            with patch.object(Path, 'resolve', return_value=Path('/tmp/other')):
                self.assertFalse(relay.official_desktop_executable(str(spot)))

    def test_parent_requires_same_uid_stable_pid_and_successful_read(self):
        with patch.object(relay.os, 'getppid', return_value=321) as getppid, \
                patch.object(relay.subprocess, 'check_output') as read, \
                patch.object(relay, 'official_desktop_executable', return_value=True):
            read.return_value = str(os.getuid()) + ' /Applications/ChatGPT.app/Contents/MacOS/ChatGPT\n'
            self.assertTrue(relay.official_desktop_parent(321))
            self.assertEqual(read.call_args.args[0],
                ['/bin/ps', '-p', '321', '-o', 'uid=', '-o', 'comm='])
            getppid.side_effect = [321, 1]
            self.assertFalse(relay.official_desktop_parent(321))
            getppid.side_effect = None
            for output in ['', 'malformed', str(os.getuid() + 1) + ' /Applications/ChatGPT.app/Contents/MacOS/ChatGPT']:
                read.return_value = output
                self.assertFalse(relay.official_desktop_parent(321))
            for error in [OSError(), subprocess.CalledProcessError(1, 'ps'), subprocess.TimeoutExpired('ps', 3)]:
                read.side_effect = error
                self.assertFalse(relay.official_desktop_parent(321))

    def test_internal_service_start_passes_original_args_and_env_without_relay(self):
        args = ['-c', 'features.code_mode_host=true', 'app-server', '--listen', 'stdio://']
        with patch.object(relay.os, 'getppid', return_value=321), \
                patch.object(relay.subprocess, 'check_output', return_value=str(os.getuid()) +
                    ' /Applications/ChatGPT.app/Contents/MacOS/SkyComputerUseService\n'), \
                patch.object(relay.os, 'execve', side_effect=SystemExit) as execute, \
                patch.object(relay, 'private_directory') as directories, patch.object(relay.os, 'fork') as fork:
            with self.assertRaises(SystemExit):
                relay.start_relay(args)
            execute.assert_called_once_with(str(relay.CLI), [str(relay.CLI)] + args, os.environ.copy())
            directories.assert_not_called()
            fork.assert_not_called()

    def test_only_stdio_server_transport_changes_and_overrides_remain(self):
        args = ['-c', 'features.code_mode_host=true', 'app-server', '--analytics-default-enabled',
                '-c', 'plugins.example.enabled=true', '--listen', 'stdio://',
                '--plugin-mcp-launch-cwd', 'plugin', 'server', '/tmp/example']
        self.assertEqual(relay.relay_arguments(args, '/tmp/control.sock'), args[:6] + args[8:] +
                         ['--listen', 'unix:///tmp/control.sock'])
        self.assertEqual(relay.relay_arguments(['app-server', '--stdio'], '/tmp/x'),
                         ['app-server', '--listen', 'unix:///tmp/x'])
        self.assertEqual(relay.relay_arguments(['app-server', '--listen=stdio://'], '/tmp/x'),
                         ['app-server', '--listen', 'unix:///tmp/x'])

    def test_helper_auth_remote_and_unknown_invocations_are_pass_through(self):
        for args in [['--version'], ['exec', 'app-server'], ['app-server', '--help'],
                     ['app-server', 'proxy', '--sock', '/tmp/x'], ['app-server', 'daemon', 'start'],
                     ['app-server', 'generate-json-schema', '--out', '/tmp/x'],
                     ['app-server', '--startup-oauth'], ['app-server', '--print-startup-config'],
                     ['app-server', '--listen', 'ws://127.0.0.1:4500'], ['app-server', '--listen', 'unix://'],
                     ['app-server', '--unknown-option'], ['-c'], ['app-server', '-c'],
                     ['-c', 'app-server'], ['app-server', '--ws-auth', 'capability-token']]:
            with self.subTest(args=args):
                self.assertIsNone(relay.relay_arguments(args, '/tmp/x'))

    def test_private_directories_reject_symlinks_or_insecure_existing_paths(self):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            private = relay.private_directory(root / 'private')
            self.assertEqual(stat.S_IMODE(private.stat().st_mode), 0o700)
            link = root / 'link'
            link.symlink_to(private)
            with self.assertRaises(ValueError):
                relay.private_directory(link)
            private.chmod(0o755)
            with self.assertRaises(ValueError):
                relay.private_directory(private)

    def test_manifest_exclusive_private_and_cleanup_checks_inode(self):
        with tempfile.TemporaryDirectory() as directory:
            manifest = Path(directory) / 'run.json'
            identity = relay.publish(manifest, {'schemaVersion': 1, 'relayId': 'a' * 32})
            self.assertEqual(stat.S_IMODE(manifest.stat().st_mode), 0o600)
            with self.assertRaises(FileExistsError):
                relay.publish(manifest, {})
            relay.unlink_owned(manifest, (-1, -1))
            self.assertTrue(manifest.exists())
            relay.unlink_owned(manifest, identity)
            self.assertFalse(manifest.exists())

    def test_socket_validation_accepts_only_private_official_single_link(self):
        with tempfile.TemporaryDirectory(prefix='nr-', dir='/private/tmp') as directory:
            root = Path(directory).resolve()
            sockets = relay.private_directory(root / 'relays')
            daemon = relay.private_directory(root / 'daemon')
            relay_id = 'b' * 32
            advertised = relay.private_directory(sockets / relay_id) / 'control.sock'
            target = daemon / hashlib.sha256(os.fsencode(advertised)).hexdigest()
            with socket.socket(socket.AF_UNIX) as listener, patch.object(relay, 'SOCKET_ROOT', sockets), \
                    patch.object(relay, 'DAEMON_SOCKET_ROOT', daemon):
                listener.bind(str(target))
                target.chmod(0o600)
                advertised.symlink_to(target)
                self.assertEqual(relay.validate_control_socket(advertised, relay_id), target)
                for wrong in [advertised.parent / 'other.sock', sockets / ('d' * 32) / 'control.sock']:
                    with self.assertRaises(ValueError):
                        relay.validate_control_socket(wrong, relay_id)
                with self.assertRaises(ValueError):
                    relay.validate_control_socket(advertised, '../escape')
                for path in [sockets, daemon, advertised.parent, target]:
                    original = stat.S_IMODE(path.stat().st_mode)
                    path.chmod(0o777)
                    with self.assertRaises(ValueError):
                        relay.validate_control_socket(advertised, relay_id)
                    path.chmod(original)
                with patch.object(relay.os, 'getuid', return_value=os.getuid() + 1):
                    with self.assertRaises(ValueError):
                        relay.validate_control_socket(advertised, relay_id)
                advertised.unlink()
                advertised.symlink_to(root / 'arbitrary.sock')
                with self.assertRaises(ValueError):
                    relay.validate_control_socket(advertised, relay_id)
                advertised.unlink()
                advertised.symlink_to(target)
                target.unlink()
                target.symlink_to(root / 'nested.sock')
                with self.assertRaises(ValueError):
                    relay.validate_control_socket(advertised, relay_id)

    def test_initialize_tracker_requires_correlated_success(self):
        tracker = relay.InitializeTracker()
        tracker.feed(0, b'{"id":7,"method":"initial')
        tracker.feed(0, b'ize","params":{}}\n')
        for frame in [b'{"id":8,"result":{}}\n', b'{"id":7,"error":{"code":1}}\n',
                      b'{"id":true,"result":{}}\n', b'bad\n']:
            tracker.feed(1, frame)
            self.assertFalse(tracker.ready)
        tracker.feed(1, b'{"id":7,"result":{"userAgent":"test"}}\n')
        self.assertTrue(tracker.ready)
        self.assertFalse(tracker.buffers[0])
        self.assertFalse(tracker.buffers[1])

    def test_initialize_tracker_bounds_unknown_frames(self):
        tracker = relay.InitializeTracker()
        tracker.feed(0, b'x' * 100000)
        self.assertLessEqual(len(tracker.buffers[0]), 65536)
        tracker.feed(0, b'\n{"method":"initialize","id":"a"}\n')
        tracker.feed(1, b'{"id":"a","result":{}}\n')
        self.assertTrue(tracker.ready)

    def test_launch_refuses_running_desktop_without_signals_or_open(self):
        with patch.object(relay, 'desktop_running', return_value=True), patch.object(relay.subprocess, 'run') as run:
            with contextlib.redirect_stderr(io.StringIO()) as error:
                self.assertEqual(relay.launch_desktop(), 1)
            self.assertIn('不会关闭或重启', error.getvalue())
            run.assert_not_called()


@unittest.skipUnless(relay.CLI.is_file() and sys.platform == 'darwin', 'requires installed macOS official CLI')
class OfficialTransportTests(unittest.TestCase):
    def relay_fixture_command(self, args):
        # This test interpreter supplies a synthetic accepted parent. Production
        # has no environment variable/CLI flag that bypasses parent validation.
        source = ('import sys; from unittest.mock import patch; '
                  'sys.path.insert(0, ' + repr(str(Path(relay.__file__).parent)) + '); '
                  'import codex_desktop_relay as relay; '
                  'fixture = patch.object(relay, "official_desktop_parent", return_value=True); '
                  'fixture.start(); relay.start_relay(sys.argv[1:])')
        return [sys.executable, '-I', '-B', '-c', source] + args

    def read_response(self, proc, expected_id, deadline=15):
        stop = time.monotonic() + deadline
        data = bytearray()
        while time.monotonic() < stop:
            ready, _, _ = select.select([proc.stdout], [], [], max(0, stop - time.monotonic()))
            if not ready:
                break
            chunk = os.read(proc.stdout.fileno(), 1)
            if not chunk:
                break
            data.extend(chunk)
            if chunk == b'\n':
                value = json.loads(data)
                data.clear()
                if value.get('id') == expected_id:
                    return value
        self.fail('Official CLI did not return the expected response')

    def initialize(self, proc, number):
        proc.stdin.write((json.dumps({'id': number, 'method': 'initialize', 'params': {
            'clientInfo': {'name': 'neon_relay_test', 'version': '1.0'}}}) + '\n').encode())
        proc.stdin.flush()
        result = self.read_response(proc, number)
        self.assertIn('result', result)
        proc.stdin.write(b'{"method":"initialized","params":{}}\n')
        proc.stdin.flush()
        return result

    def cleanup_process(self, proc):
        if proc.stdin and not proc.stdin.closed:
            proc.stdin.close()
        try:
            proc.wait(timeout=5)
        except subprocess.TimeoutExpired:
            proc.terminate()
            proc.wait(timeout=5)
        if proc.stdout:
            proc.stdout.close()

    def test_official_unix_duplex_preserves_pid_and_cleans_on_eof(self):
        with tempfile.TemporaryDirectory(prefix='neon-relay-test-') as raw, tempfile.TemporaryFile() as diagnostics:
            home = Path(raw).resolve()
            (home / '.codex').mkdir(mode=0o700)
            env = {'HOME': str(home), 'CODEX_HOME': str(home / '.codex'),
                   'PATH': '/usr/bin:/bin:/usr/sbin:/sbin', 'LANG': 'en_US.UTF-8',
                   'RUST_LOG': 'error'}
            worker = subprocess.Popen(self.relay_fixture_command([
                '-c', 'features.code_mode_host=false', 'app-server', '--listen', 'stdio://']),
                env=env, cwd=home, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=diagnostics, bufsize=0)
            self.addCleanup(self.cleanup_process, worker)
            try:
                result = self.initialize(worker, 100)
            except AssertionError:
                diagnostics.seek(0)
                self.fail('Synthetic official runtime diagnostic: ' + diagnostics.read(3000).decode(errors='replace'))
            self.assertIn('userAgent', result['result'])
            registry = home / 'Library/Application Support/NeonStudio/CodexApprovalRelays'
            stop = time.monotonic() + 5
            manifests = []
            while time.monotonic() < stop:
                manifests = list(registry.glob('*.json'))
                if manifests:
                    break
                time.sleep(0.02)
            self.assertEqual(len(manifests), 1)
            entry = json.loads(manifests[0].read_text())
            self.assertEqual(entry['serverPid'], worker.pid)
            self.assertEqual(entry['parentPid'], os.getpid())
            self.assertEqual(set(entry), {'schemaVersion','relayId','serverPid','parentPid','cliPath','socketPath','createdAt'})
            self.assertEqual(entry['cliPath'], str(relay.CLI))
            self.assertEqual(stat.S_IMODE(registry.stat().st_mode), 0o700)
            self.assertEqual(stat.S_IMODE(manifests[0].stat().st_mode), 0o600)
            socket_path = Path(entry['socketPath'])
            self.assertTrue(stat.S_ISSOCK(socket_path.stat().st_mode))
            self.assertEqual(stat.S_IMODE(socket_path.stat().st_mode), 0o600)
            # A second official client reaches the same listener, without a
            # model call, thread creation, user account or permission request.
            second = subprocess.Popen(relay.websocket_command(relay.validate_control_socket(socket_path, entry['relayId'])),
                env=env, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0)
            try:
                self.initialize(second, 200)
                second.stdin.write(b'{"id":201,"method":"thread/loaded/list","params":{}}\n')
                second.stdin.flush()
                self.assertIn('result', self.read_response(second, 201))
            finally:
                self.cleanup_process(second)
            worker.stdin.close()
            worker.wait(timeout=5)
            stop = time.monotonic() + 5
            while time.monotonic() < stop and manifests[0].exists():
                time.sleep(0.02)
            self.assertFalse(manifests[0].exists())
            self.assertFalse(socket_path.exists())

    def test_official_non_server_version_passthrough_creates_no_registry(self):
        with tempfile.TemporaryDirectory() as raw:
            home = Path(raw).resolve()
            result = subprocess.run([sys.executable, '-B', str(Path(relay.__file__)), '--version'],
                env={'HOME': str(home), 'CODEX_HOME': str(home / '.codex'), 'PATH': '/usr/bin:/bin'},
                capture_output=True, timeout=10)
            self.assertEqual(result.returncode, 0)
            self.assertIn(b'codex-cli', result.stdout)
            self.assertFalse((home / 'Library/Application Support/NeonStudio/CodexApprovalRelays').exists())

    def test_official_non_desktop_app_server_keeps_stdio_without_registry(self):
        with tempfile.TemporaryDirectory(prefix='neon-stdio-test-') as raw:
            home = Path(raw).resolve()
            (home / '.codex').mkdir(mode=0o700)
            worker = subprocess.Popen([sys.executable, '-I', '-B', str(Path(relay.__file__)),
                '-c', 'features.code_mode_host=false', 'app-server', '--listen', 'stdio://'],
                env={'HOME': str(home), 'CODEX_HOME': str(home / '.codex'), 'PATH': '/usr/bin:/bin',
                     'RUST_LOG': 'error'}, cwd=home, stdin=subprocess.PIPE,
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0)
            self.addCleanup(self.cleanup_process, worker)
            self.initialize(worker, 250)
            self.assertFalse((home / 'Library/Application Support/NeonStudio/CodexApprovalRelays').exists())
            worker.stdin.close()
            worker.wait(timeout=5)

    def test_official_service_exit_cleans_only_its_own_registration(self):
        with tempfile.TemporaryDirectory(prefix='neon-relay-exit-test-') as raw:
            home = Path(raw).resolve()
            (home / '.codex').mkdir(mode=0o700)
            worker = subprocess.Popen(self.relay_fixture_command([
                '-c', 'features.code_mode_host=false', 'app-server']),
                env={'HOME': str(home), 'CODEX_HOME': str(home / '.codex'), 'PATH': '/usr/bin:/bin',
                     'RUST_LOG': 'error'}, cwd=home, stdin=subprocess.PIPE,
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, bufsize=0)
            self.addCleanup(self.cleanup_process, worker)
            self.initialize(worker, 300)
            registry = home / 'Library/Application Support/NeonStudio/CodexApprovalRelays'
            stop = time.monotonic() + 5
            manifests = []
            while time.monotonic() < stop:
                manifests = list(registry.glob('*.json'))
                if manifests:
                    break
                time.sleep(0.02)
            self.assertEqual(len(manifests), 1)
            manifest = manifests[0]
            socket_path = Path(json.loads(manifest.read_text())['socketPath'])
            other = registry / 'other-run.json'
            relay.publish(other, {'fixture': 'another registration'})
            worker.terminate()
            worker.wait(timeout=5)
            stop = time.monotonic() + 5
            while time.monotonic() < stop and (manifest.exists() or socket_path.is_symlink()):
                time.sleep(0.02)
            self.assertFalse(manifest.exists())
            self.assertFalse(socket_path.is_symlink())
            self.assertFalse(socket_path.parent.exists())
            self.assertEqual(json.loads(other.read_text()), {'fixture': 'another registration'})


if __name__ == '__main__':
    unittest.main()
