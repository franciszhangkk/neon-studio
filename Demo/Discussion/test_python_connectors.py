"""Bundled-runtime entry points, using disposable fake interpreters only."""
import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest
from unittest.mock import patch

try:
    import tomllib
except ImportError:  # The standalone client also supports system Python 3.9.
    tomllib=None

import enable


class ConnectorRuntimeTests(unittest.TestCase):
    def test_legacy_writer_keeps_current_interpreter_as_one_quoted_value(self):
        interpreter='/Applications/霓虹 🐈 "quoted" \\ Studio.app/Contents/Resources/Python/bin/python3'
        with patch.object(enable.sys,'executable',interpreter):
            text=enable.settings(Path('/tmp/项目 A'))
        command=next(line for line in text.splitlines() if line.startswith('command = '))
        self.assertEqual(json.loads(command[len('command = '):]),interpreter)
        if tomllib is not None:
            self.assertEqual(tomllib.loads(text)['mcp_servers']['neon_studio']['command'],interpreter)
        self.assertEqual(text.count('[mcp_servers.neon_studio]'),1)

    def test_legacy_writer_refuses_unknown_or_relative_interpreter(self):
        for interpreter in ('', 'python3', '/invalid\x00python3', None):
            with self.subTest(interpreter=interpreter),patch.object(enable.sys,'executable',interpreter):
                with self.assertRaises(ValueError):enable.settings(Path('/tmp/project'))

    def test_launch_scripts_use_bundled_runtime_and_fail_closed_when_missing(self):
        demo=Path(__file__).resolve().parents[1]
        cases=[(demo/'Discussion/Gemini登录.command',['gemini.py','--login']),
               (demo/'Codex审批连接启动.command',['Discussion/codex_desktop_relay.py','--studio-launch-desktop'])]
        for source,tail in cases:
            with self.subTest(source=source.name),tempfile.TemporaryDirectory(prefix='bundled Python test ') as tmp:
                contents=Path(tmp)/'霓虹 "quoted".app/Contents'
                resources=contents/'Resources';resources.mkdir(parents=True)
                (resources/'BundledPython.required').write_text('required\n')
                script=resources/source.name;shutil.copyfile(source,script)
                executable=resources/'Python/bin/python3'
                executable.parent.mkdir(parents=True)
                executable.write_text('#!/bin/sh\nprintf "%s\\n" "$@"\n')
                executable.chmod(0o755)
                run=subprocess.run(['/bin/zsh',str(script)],capture_output=True,text=True,timeout=5)
                self.assertEqual(run.returncode,0,run.stderr)
                self.assertEqual(run.stdout.splitlines(),['-I','-B']+tail)
                executable.unlink()
                run=subprocess.run(['/bin/zsh',str(script)],capture_output=True,text=True,timeout=5)
                self.assertEqual(run.returncode,1)
                self.assertIn('内置 Python 不完整',run.stderr)
                self.assertEqual(run.stdout,'')
                shutil.rmtree(resources/'Python')
                run=subprocess.run(['/bin/zsh',str(script)],capture_output=True,text=True,timeout=5)
                self.assertEqual(run.returncode,1)
                self.assertIn('内置 Python 不完整',run.stderr)
                self.assertEqual(run.stdout,'')


if __name__=='__main__':
    unittest.main()
