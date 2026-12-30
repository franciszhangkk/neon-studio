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
        self.manifest.write_text(json.dumps(dict(project=str(self.project), connectorVersion=setup_project.CONNECTOR_VERSION,
            installed=True, enabled=False, registration='d'*32)))
        self.job = dict(tool='discussion_status', args=dict(features='choice',reason='比较公开方案'),
                        project=str(self.project), id='harness-main', turn='5')

    def test_forwards_checked_registration_to_current_app(self):
        with patch.object(collaboration_client, 'active_instance', return_value=(1,2)), \
                patch.object(collaboration_client, 'request', return_value='{"grade":"B"}') as ipc:
            self.assertEqual(deepseek_host.handle(self.job), dict(grade='B'))
            ipc.assert_called_once_with('discussion_status', self.job['args'], project=self.project,
                                        host='deepseek', thread='harness-main', turn='5')
            self.manifest.write_text(json.dumps(dict(project=str(self.project), enabled=True)))
            with self.assertRaises(RuntimeError):
                deepseek_host.handle(self.job)
            self.assertEqual(ipc.call_count, 1)

    def test_offline_has_no_legacy_fallback_or_queue(self):
        before = set(self.home.rglob('*'))
        with patch.object(collaboration_client, 'active_instance', return_value=None), \
                patch.object(collaboration_client, 'request') as ipc, \
                patch.object(deepseek_host.discuss, 'deepseek_call', side_effect=AssertionError('legacy')):
            with self.assertRaisesRegex(RuntimeError, '工作室协作服务不可用'):
                deepseek_host.handle(self.job)
            ipc.assert_not_called()
        self.assertEqual(before, set(self.home.rglob('*')))

    def test_quick_relaunch_does_not_forward_an_earlier_click(self):
        previous = (42, 2**53+1)
        current = (42, 2**53+2)
        job = dict(self.job, studioInstance=list(map(str, previous)))
        with patch.object(collaboration_client, 'request', return_value='{"grade":"A"}') as ipc:
            # Restart during helper launch, or while reading the project.
            for sequence in ((current, current), (previous, current), (previous, None)):
                with self.subTest(sequence=sequence), \
                        patch.object(collaboration_client, 'active_instance', side_effect=sequence):
                    with self.assertRaisesRegex(RuntimeError, '工作室协作服务不可用'):
                        deepseek_host.handle(job)
                    ipc.assert_not_called()
            with patch.object(collaboration_client, 'active_instance', return_value=current):
                fresh = dict(job, studioInstance=list(map(str, current)))
                self.assertEqual(deepseek_host.handle(fresh), dict(grade='A'))
            self.assertEqual(ipc.call_count, 1)

    def test_moved_project_offers_actionable_feedback(self):
        self.project.rename(self.home/'新名称')
        with patch.object(collaboration_client, 'active_instance', return_value=(1,2)), \
                patch.object(collaboration_client, 'request') as ipc:
            with self.assertRaisesRegex(RuntimeError, '项目文件夹'):
                deepseek_host.handle(self.job)
            ipc.assert_not_called()

    def installer(self):
        root = Path(__file__).resolve().parents[2]
        base = self.home/'.local/share/neon-dsh'
        preset = base/'node_modules/@deepseek-ai/dsh-web-app/presets/standard.patch.yml'
        preset.parent.mkdir(parents=True,exist_ok=True)
        preset.write_text('- insert:\n    id: preset-standard\n    config:\n        id: standard\n        order: 1\n')
        env = dict(os.environ, HOME=str(self.home), PYTHONDONTWRITEBYTECODE='1')
        return root, base, env, [sys.executable, '-I', '-B', str(root/'scripts/install-neon-preset.py')]

    def test_installation_preserves_custom_settings_helpers_and_links(self):
        _, base, env, argv = self.installer()
        bundle = base/'studio'
        bundle.mkdir()
        for path in (base/'neon.patch.yml',bundle/'deepseek_host.mjs',bundle/'discuss.py'):
            path.write_text('custom')
            result = subprocess.run(argv,env=env,capture_output=True,timeout=5)
            self.assertNotEqual(result.returncode,0)
            self.assertEqual(path.read_text(),'custom')
            self.assertEqual(list(bundle.iterdir()),[path] if path.parent==bundle else [])
            path.unlink()
        helper=bundle/'collaboration_client.py'
        victim=self.home/'untouched'
        victim.write_text('custom')
        helper.symlink_to(victim)
        result = subprocess.run(argv,env=env,capture_output=True,timeout=5)
        self.assertNotEqual(result.returncode,0)
        self.assertTrue(helper.is_symlink())
        self.assertEqual(victim.read_text(),'custom')
        self.assertFalse((base/'neon.patch.yml').exists())

    def desktop(self):
        root, base, env, argv = self.installer()
        subprocess.run(argv, env=env, check=True, capture_output=True, timeout=5)
        patch = self.home/'.dsh/profiles/desktop/cordis.patch.yml'
        patch.parent.mkdir(parents=True)
        desktop = [*argv[:-1], str(root/'scripts/install-desktop-preset.py')]
        def run(success=True):
            job = subprocess.run(desktop, env=env, capture_output=True, timeout=5)
            self.assertEqual(job.returncode == 0, success, job.stderr)
        return patch, run

    def test_desktop_reinstall_preserves_newlines_bytes_and_user_blocks(self):
        patch, run = self.desktop()
        prefix = b'# own settings  \r\n- id: other\r\n  enabled: false  \r\n\r\n'
        patch.write_bytes(prefix)
        patch.chmod(0o640)
        run()
        saved = patch.read_bytes()
        self.assertTrue(saved.startswith(prefix))
        self.assertEqual(patch.stat().st_mode & 0o777, 0o640)
        self.assertEqual(patch.with_name('cordis.patch.before-neon.yml.bak').read_bytes(),prefix)
        current = '标准工具与由运行中的工作室按项目授权的员工会议'.encode()
        prior = '标准工具与仅在已启用项目可用的员工会议'.encode()
        footer = b'\r\n- id: user-added\r\n  value: keep  '
        self.assertIn(current, saved)
        patch.write_bytes(saved.replace(current, prior) + footer)
        run()
        self.assertEqual(patch.read_bytes(), saved + footer)
        run()
        self.assertEqual(patch.read_bytes(), saved + footer)
        for data in (saved.replace(current, b'my description'), saved + saved,
                     saved.replace(b'# neon-studio:desktop-end', b''),
                     saved.replace(b'# neon-studio:desktop-end', b'# neon-studio:desktop-end custom'),
                     saved + b'- id: preset-neon\n'):
            with self.subTest(size=len(data)):
                patch.write_bytes(data)
                run(False)
                self.assertEqual(patch.read_bytes(),data)

    def test_desktop_preserves_link_targets_and_existing_backup(self):
        patch, run = self.desktop()
        target = self.home/'original'
        original = b'- id: user\n'
        target.write_bytes(original)
        patch.symlink_to(target)
        run(False)
        self.assertTrue(patch.is_symlink())
        patch.unlink()
        os.link(target, patch)
        run(False)
        self.assertEqual(target.read_bytes(),original)
        patch.unlink()
        backup = patch.with_name('cordis.patch.before-neon.yml.bak')
        backup.write_bytes(b'custom')
        patch.write_bytes(original)
        run()
        self.assertEqual(backup.read_bytes(),b'custom')
        self.assertTrue(patch.read_bytes().startswith(original))

    def test_installed_copy_contains_runtime_and_manual_dependencies(self):
        root, base, env, argv = self.installer()
        install = subprocess.run(argv, env=env, capture_output=True, text=True, timeout=5)
        self.assertEqual(install.returncode, 0, install.stderr)
        bundle = base/'studio'
        for name in ('deepseek_host.py','discuss.py','setup_project.py',
                     'collaboration_client.py','collaboration_context.py','collaboration_policy.py',
                     'project_registry.py','handoffs.py','replies.py'):
            self.assertEqual((bundle/name).read_bytes(), (root/'Demo/Discussion'/name).read_bytes())
        descriptor=(bundle/'deepseek_host.mjs').read_text()
        self.assertIn('仅在用户明确要求通过霓虹工作室执行此操作时使用', descriptor)
        self.assertIn('普通对话和任务无需调用', descriptor)
        self.assertNotIn('每轮', descriptor)
        self.assertNotIn('简单任务也要报', descriptor)
        self.assertNotIn('领取',next(line for line in descriptor.splitlines() if line.startswith('const status=')))
        self.assertIn("['end_discussion',rules+", descriptor)
        self.assertIn('@inbox',descriptor)
        self.assertIn('需要确认时由 App 在本次调用中请求确认。不要重复提交同一问题，失败不重试。',descriptor)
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
