"""The actual plugin loop cannot execute legacy requests, even across restart."""
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE.parent))
import discuss


class CindyRoundTrip(unittest.TestCase):
    def test_retired_mailbox_and_helper_never_send(self):
        with tempfile.TemporaryDirectory() as temp:
            home = Path(temp).resolve()
            owners = home / 'owners'
            mailbox = owners / ('0' * 20) / 'ghost-fs' / '_ns__local__studio-discussion'
            mailbox.mkdir(parents=True)
            store = home / 'store'
            store.mkdir()
            request = mailbox / 'request.json'
            pending = dict(id='a'*32, expires=time.time()+90, prompt='公开问题')
            discuss.write(request, pending)
            with patch.multiple(discuss, CINDY=owners, STORE=store):
                for _ in range(2):
                    (mailbox/'heartbeat.json').unlink(missing_ok=True)
                    with subprocess.Popen(['node', str(HERE/'mock_host.js')], cwd=mailbox) as host:
                        try:
                            deadline = time.monotonic()+5
                            while not discuss.cindy_connection()[0] and time.monotonic()<deadline:
                                self.assertIsNone(host.poll())
                                time.sleep(.02)
                            self.assertEqual(discuss.cindy_connection()[0], mailbox)
                            self.assertTrue(discuss.read(mailbox/'heartbeat.json')['guestNativeRequired'])
                            with self.assertRaisesRegex(RuntimeError, '旧 Cindy 邀请入口已停用'):
                                discuss.cindy_ask('公开提问', timeout=.01)
                            time.sleep(.15)
                            self.assertIsNone(host.poll())
                            self.assertEqual(discuss.read(request), pending)
                            self.assertFalse((mailbox/'response.json').exists())
                            self.assertFalse((mailbox/'claimed.json').exists())
                        finally:
                            host.terminate()


if __name__ == '__main__':
    unittest.main()
