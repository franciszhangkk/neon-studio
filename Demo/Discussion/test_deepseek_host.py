"""Harness forwarding and installed-copy dependencies, entirely offline."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import collaboration_client
import deepseek_host
import setup_project


class DeepSeekHostTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name).resolve()
        self.project = self.home/'项目'
        self.project.mkdir()
        self.root = self.home/'Library/Application Support/NeonStudio/Cooperation'
        self.root.mkdir(parents=True)
        override = patch.object(setup_project, 'ROOT', self.root)
        override.start()
        self.addCleanup(override.stop)
        self.manifest = self.root/(setup_project.project_id(self.project)+'.json')
        self.manifest.write_text(json.dumps(dict(project=str(self.project), connectorVersion=2,
            installed=True, enabled=False, registration='d'*32)))
        self.job = dict(tool='discussion_status', args=dict(features='choice',reason='比较公开方案'),
                        project=str(self.project), id='harness-main', turn='5')

    def test_forwards_checked_registration_to_current_app(self):
        with patch.object(collaboration_client, 'request', return_value='{"grade":"B"}') as ipc:
            self.assertEqual(deepseek_host.handle(self.job), dict(grade='B'))
            ipc.assert_called_once_with('discussion_status', self.job['args'], project=self.project,
                                        host='deepseek', thread='harness-main', turn='5')
            self.manifest.write_text(json.dumps(dict(project=str(self.project), enabled=True)))
            with self.assertRaises(RuntimeError):
                deepseek_host.handle(self.job)
            self.assertEqual(ipc.call_count, 1)

    def test_offline_has_no_legacy_fallback_or_queue(self):
        before = set(self.home.rglob('*'))
        with patch.object(collaboration_client, 'request', side_effect=RuntimeError('App offline')) as ipc, \
                patch.object(deepseek_host.discuss, 'deepseek_call', side_effect=AssertionError('legacy')):
            with self.assertRaisesRegex(RuntimeError, 'App offline'):
                deepseek_host.handle(self.job)
            ipc.assert_called_once()
        self.assertEqual(before, set(self.home.rglob('*')))

    def test_installed_copy_contains_runtime_and_manual_dependencies(self):
        root = Path(__file__).resolve().parents[2]
        base = self.home/'.local/share/neon-dsh'
        preset = base/'node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml'
        preset.parent.mkdir(parents=True)
        preset.write_text('- insert:\n    id: preset-standard\n    config:\n        id: standard\n        order: 1\n')
        env = dict(os.environ, HOME=str(self.home), PYTHONDONTWRITEBYTECODE='1')
        install = subprocess.run([sys.executable, '-B', str(root/'scripts/install-neon-preset.py')],
                                 env=env, capture_output=True, text=True, timeout=5)
        self.assertEqual(install.returncode, 0, install.stderr)
        bundle = base/'studio'
        for name in ('collaboration_client.py','collaboration_context.py','collaboration_policy.py',
                     'project_registry.py','handoffs.py','replies.py'):
            self.assertEqual((bundle/name).read_bytes(), (root/'Demo/Discussion'/name).read_bytes())
        descriptor=(bundle/'deepseek_host.mjs').read_text()
        self.assertIn('需要确认时由 App 在本次调用中请求确认；不要重复提交同一问题；失败不重试。',descriptor)
        self.assertNotIn('confirmed=true',descriptor)
        self.assertNotIn('sent=false',descriptor)
        imports = subprocess.run([sys.executable, '-B', '-c',
            'import collaboration_context, project_registry, handoffs, replies'], cwd=bundle,
            env=env, capture_output=True, text=True, timeout=5)
        self.assertEqual(imports.returncode, 0, imports.stderr)
        call = subprocess.run([sys.executable, '-I', '-B', str(bundle/'deepseek_host.py')],
            input=json.dumps(self.job), env=env, capture_output=True, text=True, timeout=5)
        self.assertEqual(call.returncode, 0, call.stderr)
        self.assertEqual(json.loads(call.stdout), dict(error=collaboration_client.UNAVAILABLE))
        self.assertFalse((self.project/'AGENTS.md').exists())
        self.assertFalse((self.root.parent/'Discussions').exists())


if __name__ == '__main__':
    unittest.main()
