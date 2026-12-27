"""Offline checks. No real agy invocation, account access, or network."""

import json
import os
from pathlib import Path
import shlex
import sys
import tempfile
import unittest
from unittest.mock import patch

import gemini


class GeminiTests(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory(prefix="fake-agy-")
        self.addCleanup(root.cleanup)
        self.root = Path(root.name)
        self.cli = self.root / "agy"
        for p in [patch.object(gemini, "_executable", return_value=str(self.cli)),
                  patch.dict(os.environ, HOME=str(self.root), NEON_GEMINI_MODEL="",
                             GEMINI_API_KEY="private", CODEX_THREAD_ID="thread")]:
            p.start()
            self.addCleanup(p.stop)
        gemini._profile().mkdir(parents=True)
        (gemini._profile() / "login-verified").touch()

    def program(self, source):
        self.cli_source = self.root / "fake agy 🐈.py"
        self.cli_source.write_text(source, encoding="utf-8")
        self.cli.write_text("#!/bin/sh\nexec " + shlex.quote(sys.executable) + " " +
                            shlex.quote(str(self.cli_source)) + ' "$@"\n', encoding="utf-8")
        self.cli.chmod(0o700)

    def test_retired_helper_does_not_inspect_account_or_launch(self):
        with patch.object(gemini.subprocess, 'run') as launch, patch.object(gemini, '_verified_executable') as account:
            for prompt in ('公开问题', '', None, '请看 @/tmp/meeting'):
                receipt = {}
                with self.assertRaisesRegex(RuntimeError, '旧 Gemini 邀请入口已停用'):
                    gemini.ask(prompt, receipt=receipt)
                self.assertEqual(receipt, {})
            launch.assert_not_called()
            account.assert_not_called()

    def test_model_menu_and_explicit_choice(self):
        self.program(r'''
import json, os, sys
from pathlib import Path
assert Path.home().resolve() == Path(__file__).resolve().parent / "Library/Application Support/NeonStudio/GeminiProfile"
assert os.environ.get("AGY_CLI_FORCE_FILE_TOKEN_STORAGE") == "1"
assert "GEMINI_API_KEY" not in os.environ and "CODEX_THREAD_ID" not in os.environ
if sys.argv[1:] == ["models"]:
    assert sys.stdin.read() == ""
    print("gemini-4-carbon-high   private title")
    print("gemini-4-carbon-high")
    print("unsupported-provider\ngemini-pro-orchestrator\n--model\ngemini-4-evil/path")
    print("gemini-4-hydrogen-medium")
    sys.exit(0)
assert "--model" in sys.argv and len(sys.stdin.readlines()) == 1
print(json.dumps({"event":"result","result":{"status":"SUCCESS","response":sys.argv[sys.argv.index("--model")+1]}}))
''')
        high, medium = "gemini-4-carbon-high", "gemini-4-hydrogen-medium"
        self.assertEqual(gemini.models(), {"models": [high, medium], "default": medium})
        os.environ["NEON_GEMINI_MODEL"] = high
        self.assertEqual(gemini.models()["default"], high)
        for selection, expected in [(None, high), (medium, medium), (high, high)]:
            self.assertEqual(gemini._choose_model([high, medium], selection), expected)

    def test_stale_or_invalid_selection_never_submits(self):
        self.program(r'''
import sys
from pathlib import Path
if sys.argv[1:] == ["models"]:
    print("gemini-4-carbon-high")
    sys.exit(0)
(Path.home() / "submitted").touch()
''')
        chosen = gemini.models()["default"]
        self.cli_source.write_text(self.cli_source.read_text().replace(chosen, "gemini-4-hydrogen-medium"))
        receipt = {}
        for invalid in [chosen, "", "--agent", "gemini-4-hydrogen-medium\n", 1, ["gemini-4-hydrogen-medium"]]:
            with self.subTest(invalid=invalid), self.assertRaisesRegex(RuntimeError, "型号"):
                gemini._choose_model(gemini.models()["models"], invalid)
        self.assertFalse((gemini._profile() / "submitted").exists())
        self.assertEqual(receipt, {})

    def test_menu_login_and_failure_isolation(self):
        self.program('import sys; print("private"); sys.exit(1)')
        with self.assertRaisesRegex(RuntimeError, "登录") as failure:
            gemini.models()
        self.assertNotIn("private", str(failure.exception))
        (gemini._profile() / "login-verified").unlink()
        with patch.object(gemini.subprocess, "run") as call:
            with self.assertRaisesRegex(RuntimeError, "登录"):
                gemini.models()
            call.assert_not_called()

    def test_missing_unavailable_timeout(self):
        with patch.object(gemini, "_executable", return_value=None):
            self.assertFalse(gemini.available())
            with self.assertRaisesRegex(RuntimeError, "未找到"):
                gemini.models()
        self.program('print("other-model")')
        with self.assertRaisesRegex(RuntimeError, "登录"):
            gemini.models()
        import subprocess
        with patch.object(gemini.subprocess, 'run', side_effect=subprocess.TimeoutExpired('models', 15)):
            with self.assertRaisesRegex(RuntimeError, "超时"):
                gemini.models()

    def test_explicit_login_only(self):
        (gemini._profile() / "login-verified").unlink()
        self.assertFalse(gemini.available())
        with self.assertRaisesRegex(RuntimeError, "登录"):
            gemini.models()
        self.program(r'''
import json, os, sys
from pathlib import Path
assert os.environ.get("AGY_CLI_FORCE_FILE_TOKEN_STORAGE") == "1"
if sys.argv[1:] == ["models"]:
    if (Path.home() / "fake-login").is_file():
        print("gemini-3.8-flash-medium")
    sys.exit(0)
assert len(sys.argv)==3 and sys.argv[1]=="--settings"
assert json.loads(sys.argv[2])["toolPermission"]=="strict"
(Path.home() / "fake-login").touch()
''')
        with patch("builtins.print"):
            gemini._login()
        self.assertTrue(gemini.available())
        self.assertTrue((gemini._profile() / "fake-login").is_file())

    def test_reject_nonfinal_or_tool_text(self):
        ok = b'{"event":"result","result":{"status":"SUCCESS","response":"private"}}\n'
        for data in (b"", b"private", b"[]", ok + ok, ok + b"private",
                     b'{"event":"step_update","step_update":{"step_type":"tool"}}\n' + ok,
                     b'{"event":"step_update","step_update":{"text_delta":"private"}}',
                     b'{"event":"result","result":{"status":"ERROR","response":"private"}}',
                     b'{"event":"result","result":{"status":"SUCCESS","response":" "}}'):
            with self.subTest(data=data), self.assertRaises(RuntimeError) as failure:
                gemini._answer(data)
            self.assertNotIn("private", str(failure.exception))


if __name__ == "__main__":
    unittest.main()
