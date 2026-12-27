"""Explicit connector installation and legacy revocation, using disposable profiles."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

try:
    import tomllib
except ImportError:  # The standalone client also supports system Python 3.9.
    tomllib=None

import collaboration_policy as policy
import project_registry as projects
import setup_project as setup


class SetupTests(unittest.TestCase):
    def setUp(self):
        temp=tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home=Path(temp.name).resolve()
        self.project=self.home/'项目 A "演示"'
        self.project.mkdir()
        for module,name in ((setup,'Cooperation'),(policy,'CollaborationPolicies'),(projects,'Projects')):
            guard=patch.object(module,'ROOT',self.home/'private'/name)
            guard.start();self.addCleanup(guard.stop)
        self.key=setup.project_id(self.project)
        self.md=self.project/'AGENTS.md'
        self.toml=self.project/'.codex/config.toml'
        self.mcp=self.project/'.agents/mcp_config.json'
        self.record=setup.manifest(self.key)

    def install(self):
        setup.configure('install',str(self.project))

    def uninstall(self):
        setup.configure('uninstall',self.key)

    def files(self):
        return {p.relative_to(self.project):p.read_bytes() for p in self.project.rglob('*') if p.is_file()}

    def legacy(self):
        registration='a'*32
        changes=setup.edits(self.project,registration)
        prior=setup.contents(self.md)
        addition=('\n\n' if prior else '')+'<!-- neon-studio:cooperation -->\n旧自动邀请规则\n<!-- /neon-studio:cooperation -->\n'
        changes['AGENTS.md']=dict(insert=addition,existed=prior is not None,before=setup.digest(prior or ''),
                                after=setup.digest((prior or '')+addition),output=(prior or '')+addition)
        setup.ROOT.mkdir(parents=True)
        setup.apply(self.project,changes,self.record,
                    dict(changes=changes,enabled=True,registration=registration,project=str(self.project)))
        return registration

    def policy(self,enabled=True,revision=0):
        return setup.set_policy(self.key,dict(enabled=enabled,participants=list(policy.HOSTS),
            invitations={host:[peer for peer in policy.HOSTS if peer!=host] for host in policy.HOSTS},
            conditions=['choice','verify','coupled'],confirm=False,expected_revision=revision))

    def test_new_install_is_only_connector_and_never_auto_grants(self):
        self.md.write_bytes('用户规则\r\n'.encode())
        override=self.project/'AGENTS.override.md';override.write_text('优先规则')
        self.install()
        before=self.files()
        self.install();self.assertEqual(before,self.files())
        self.assertEqual(self.md.read_bytes(),'用户规则\r\n'.encode())
        self.assertEqual(override.read_text(),'优先规则')
        token=json.loads(self.record.read_text())['registration']
        setup.require_registered(self.project,token)
        with self.assertRaises(RuntimeError):setup.require_enabled(self.project,token)
        with self.assertRaises(RuntimeError):projects.require_manual(self.project)
        self.assertFalse(policy.allows(self.project,'codex'))
        row=setup.registry()[0]
        self.assertTrue(row['connectorInstalled']);self.assertFalse(row['active'])
        self.assertEqual(row['policyStatus'],'missing')
        self.uninstall()
        self.assertEqual(self.files(),{Path('AGENTS.md'):'用户规则\r\n'.encode(),Path('AGENTS.override.md'):'优先规则'.encode()})
        with self.assertRaises(RuntimeError):setup.require_registered(self.project,token)
        self.install()
        with self.assertRaises(RuntimeError):setup.require_registered(self.project,token)

    def test_manual_access_native_contract_grants_revokes_and_rejects_stale_confirmation(self):
        before=self.files()
        first=setup.set_manual(str(self.project),dict(manualAllowed=True,expectedRevision=0,expectedProjectID=self.key))
        self.assertEqual(first,dict(id=self.key,revision=1,manualAllowed=True))
        projects.require_manual(self.project)
        with self.assertRaises(ValueError):
            setup.set_manual(str(self.project),dict(manualAllowed=False,expectedRevision=0,expectedProjectID=self.key))
        projects.require_manual(self.project)
        revoked=setup.set_manual(str(self.project),dict(manualAllowed=False,expectedRevision=1,expectedProjectID=self.key))
        self.assertEqual(revoked,dict(id=self.key,revision=2,manualAllowed=False))
        with self.assertRaises(RuntimeError):projects.require_manual(self.project)
        self.assertEqual(self.files(),before)
        self.assertFalse(setup.ROOT.exists())
        self.assertFalse(policy.ROOT.exists())

    def test_manual_access_input_is_strict_and_does_not_replace_invalid_record(self):
        for data in (None,[],{},dict(manualAllowed=True,expectedRevision=0),
                     dict(manualAllowed=1,expectedRevision=0,expectedProjectID=self.key),
                     dict(manualAllowed=True,expectedRevision=False,expectedProjectID=self.key),
                     dict(manualAllowed=True,expectedRevision=-1,expectedProjectID=self.key),
                     dict(manualAllowed=True,expectedRevision=0,expectedProjectID=True),
                     dict(manualAllowed=True,expectedRevision=0,expectedProjectID='wrong'),
                     dict(manualAllowed=True,expectedRevision=0,expectedProjectID=self.key,enabled=True)):
            with self.subTest(data=data):
                with self.assertRaises(ValueError):setup.set_manual(str(self.project),data)
        self.assertFalse(projects.ROOT.exists())
        setup.set_manual(str(self.project),dict(manualAllowed=True,expectedRevision=0,expectedProjectID=self.key))
        file=projects.ROOT/(self.key+'.json')
        file.write_text('{')
        with self.assertRaises(ValueError):
            setup.set_manual(str(self.project),dict(manualAllowed=True,expectedRevision=0,expectedProjectID=self.key))
        self.assertEqual(file.read_text(),'{')

    def test_manual_access_changes_leave_auto_invitation_policy_unchanged(self):
        self.install();self.policy()
        before=self.files()
        saved=policy.load(self.project)
        setup.set_manual(str(self.project),dict(manualAllowed=True,expectedRevision=0,expectedProjectID=self.key))
        setup.set_manual(str(self.project),dict(manualAllowed=False,expectedRevision=1,expectedProjectID=self.key))
        with self.assertRaises(RuntimeError):projects.require_manual(self.project)
        self.assertEqual(policy.load(self.project),saved)
        self.assertEqual(self.files(),before)

    def test_manual_cli_uses_isolated_home_and_reports_actual_state(self):
        env=dict(os.environ,HOME=str(self.home))
        def invoke(action,body=None):
            if isinstance(body,dict):body=json.dumps(body)
            result=subprocess.run([sys.executable,'-I','-B',setup.__file__,action,str(self.project)],
                                  input=body,text=True,stdout=subprocess.PIPE,stderr=subprocess.PIPE,env=env)
            return result.returncode,json.loads(result.stdout)
        status,body=invoke('manual-status')
        self.assertEqual((status,body),(0,dict(manual=dict(id=self.key,revision=0,manualAllowed=False),error='')))
        self.assertFalse((self.home/'Library').exists())
        status,body=invoke('manual',dict(manualAllowed=True,expectedRevision=0,expectedProjectID=self.key))
        self.assertEqual(status,0);self.assertEqual(body['manual']['revision'],1)
        self.assertTrue(body['manual']['manualAllowed'])
        for payload in ('{"manualAllowed":true,"manualAllowed":false,"expectedRevision":1,"expectedProjectID":"'+self.key+'"}',
                        dict(manualAllowed=False,expectedRevision=0,expectedProjectID=self.key),
                        dict(manualAllowed=False,expectedRevision=True,expectedProjectID=self.key),
                        dict(manualAllowed=False,expectedRevision=1), ' '*4097):
            status,body=invoke('manual',payload)
            self.assertEqual(status,1);self.assertTrue(body['error']);self.assertIsNone(body['manual'])
        status,body=invoke('manual-status')
        self.assertEqual(status,0);self.assertTrue(body['manual']['manualAllowed'])
        status,body=invoke('manual',dict(manualAllowed=False,expectedRevision=1,expectedProjectID=self.key))
        self.assertEqual(status,0);self.assertEqual(body['manual']['revision'],2)
        self.assertFalse(body['manual']['manualAllowed'])
        status,body=invoke('manual-status')
        self.assertEqual(status,0);self.assertFalse(body['manual']['manualAllowed'])
        self.assertEqual(self.files(),{})

    def test_manual_confirmation_binds_identity_when_project_symlink_is_retargeted(self):
        other=self.home/'另一个项目';other.mkdir()
        alias=self.home/'selected-project';alias.symlink_to(self.project,target_is_directory=True)
        initial=projects.manual_status(alias)
        self.assertEqual(initial['id'],self.key)
        self.assertEqual(initial['revision'],0)
        alias.unlink();alias.symlink_to(other,target_is_directory=True)
        with self.assertRaisesRegex(ValueError,'项目文件夹已变化'):
            setup.set_manual(str(alias),dict(manualAllowed=True,expectedRevision=initial['revision'],
                                             expectedProjectID=initial['id']))
        for project in (self.project,other):
            self.assertFalse(projects.manual_status(project)['manualAllowed'])
        self.assertEqual(list(projects.ROOT.glob('*.json')),[])
        self.assertEqual(list(self.project.iterdir()),[])
        self.assertEqual(list(other.iterdir()),[])

    def test_policy_is_explicit_project_scoped_and_does_not_edit_host(self):
        self.install();before=self.files()
        self.policy()
        self.assertTrue(policy.allows(self.project,'cindy','gemini'))
        self.assertTrue(policy.allows(self.project,'deepseek','codex'))
        self.assertEqual(before,self.files())
        self.assertTrue(setup.registry()[0]['active'])
        self.policy(False,1)
        self.assertFalse(setup.registry()[0]['active'])
        with self.assertRaises(ValueError):self.policy(True,1)
        with self.assertRaises(RuntimeError):projects.require_manual(self.project)
        setup.configure('register',str(self.project))
        projects.require_manual(self.project)
        self.policy(True,2);self.policy(False,3)
        projects.require_manual(self.project)
        self.assertEqual(before,self.files())

    def test_policy_requires_current_connector(self):
        with self.assertRaises((ValueError,KeyError,OSError)):self.policy()
        self.install();self.uninstall()
        with self.assertRaises(RuntimeError):self.policy()

    def test_install_by_opaque_id_does_not_need_an_active_monitored_task(self):
        self.install();self.uninstall()
        setup.configure('install',self.key)
        setup.require_registered(self.project)
        before=self.files()
        with self.assertRaises((ValueError,KeyError)):setup.configure('install','b'*64)
        self.assertEqual(before,self.files())

    def test_invalid_connector_identity_is_not_reported_ready_or_reused(self):
        self.install()
        meta=json.loads(self.record.read_text());meta['registration']='damaged'
        self.record.write_text(json.dumps(meta))
        self.assertFalse(setup.registry()[0]['connectorInstalled'])
        with self.assertRaises(RuntimeError):setup.require_registered(self.project)
        self.install();setup.require_registered(self.project)
        self.assertNotEqual(json.loads(self.record.read_text())['registration'],'damaged')

    def test_uninstall_and_registration_rotation_revoke_saved_consent(self):
        self.install();original=self.policy()
        self.install()  # A true no-op does not alter an existing explicit grant.
        self.assertEqual(policy.load(self.project),original)
        self.uninstall()
        revoked=policy.load(self.project)
        self.assertFalse(revoked['enabled']);self.assertEqual(revoked['revision'],2)
        self.assertEqual(revoked['participants'],original['participants'])
        self.install();self.assertFalse(policy.allows(self.project,'codex'))
        self.policy(True,2)
        token=json.loads(self.record.read_text())['registration']
        self.toml.write_text(self.toml.read_text()+'[other]\nflag=true\n')
        self.install()
        self.assertNotEqual(json.loads(self.record.read_text())['registration'],token)
        self.assertFalse(policy.allows(self.project,'codex'))
        self.assertEqual(policy.load(self.project)['revision'],4)
        self.assertIn('[other]',self.toml.read_text())

    def test_corrupt_policy_is_retained_but_connector_is_revoked(self):
        self.install();self.policy();before=self.files()
        saved=policy.ROOT/(self.key+'.json');saved.write_text('{broken')
        with self.assertRaises(ValueError):self.uninstall()
        self.assertEqual(saved.read_text(),'{broken');self.assertEqual(self.files(),before)
        with self.assertRaises(RuntimeError):setup.require_registered(self.project)

    def test_legacy_revoked_rules_removed_manual_grant_preserved(self):
        self.md.write_text('原有规则')
        old=self.legacy()
        setup.require_enabled(self.project,old)
        self.install()
        self.assertEqual(self.md.read_text(),'原有规则')
        with self.assertRaises(RuntimeError):setup.require_enabled(self.project,old)
        with self.assertRaises(RuntimeError):setup.require_registered(self.project,old)
        setup.require_registered(self.project)
        projects.require_manual(self.project)
        self.assertFalse(policy.allows(self.project,'codex'))
        paused=json.loads((setup.ROOT.parent/'Discussions/paused').read_text())
        self.assertTrue(paused['paused'])

    def test_existing_manual_revoke_is_not_overwritten(self):
        self.legacy()
        projects.configure(self.project,manual_allowed=False,expected_revision=0)
        self.install()
        with self.assertRaises(RuntimeError):projects.require_manual(self.project)

    def test_user_edited_legacy_rules_are_retained_and_old_permission_stays_revoked(self):
        token=self.legacy()
        self.md.write_text(self.md.read_text().replace('旧自动邀请规则','用户改过的内容'))
        before=self.files()
        with self.assertRaises(ValueError):self.install()
        self.assertEqual(before,self.files())
        with self.assertRaises(RuntimeError):setup.require_enabled(self.project,token)
        with self.assertRaises(RuntimeError):setup.require_registered(self.project)
        self.assertTrue(setup.registry()[0]['migrationError'])
        projects.require_manual(self.project)

    def test_preserve_other_config_and_do_not_store_secrets(self):
        self.toml.parent.mkdir()
        self.mcp.parent.mkdir()
        self.toml.write_text('model = "old"\n[mcp_servers.other]\ncommand = "ab"\n')
        for body in ['', ' ', ' {} ', '{"mcpServers":{ }}', '{"other":1}',
                     '{"mcpServers":{"first":{"env":{"API_KEY":"synthetic-private"}}}}']:
            with self.subTest(body=body):
                self.mcp.write_text(body);original=self.files()
                self.install()
                self.assertNotIn('synthetic-private',self.record.read_text())
                self.uninstall();self.assertEqual(original,self.files())

    def test_register_current_interpreter_with_quoted_path_and_reverse_exactly(self):
        self.toml.parent.mkdir();self.mcp.parent.mkdir()
        self.toml.write_text('model = "keep"\n')
        self.mcp.write_text('{"mcpServers":{"other":{"command":"keep"}}}\n')
        original=self.files()
        interpreter=str(self.home/'内置 Python 🐈 "quoted" \\ directory'/'bin/python3')
        with patch.object(setup.sys,'executable',interpreter):
            self.install()
        line=next(line for line in self.toml.read_text().splitlines() if line.startswith('command = '))
        self.assertEqual(json.loads(line[len('command = '):]),interpreter)
        if tomllib is not None:
            self.assertEqual(tomllib.loads(self.toml.read_text())['mcp_servers']['neon_studio']['command'],interpreter)
        self.assertEqual(json.loads(self.mcp.read_text())['mcpServers']['neon_studio']['command'],interpreter)
        self.uninstall();self.assertEqual(original,self.files())

    def test_invalid_interpreter_never_generates_connector_files(self):
        original=self.files()
        for interpreter in ('', 'python3', '/invalid\x00python3', None):
            with self.subTest(interpreter=interpreter),patch.object(setup.sys,'executable',interpreter):
                with self.assertRaises(ValueError):setup.edits(self.project,'a'*32)
                self.assertEqual(original,self.files())

    def test_system_python_legacy_connector_is_still_recognized(self):
        self.toml.parent.mkdir()
        args=['-I','-B',str(self.project/'Demo/Discussion/discuss.py'),'--project',str(self.project),'serve']
        self.toml.write_text('[mcp_servers.neon_studio]\ncommand = "/usr/bin/python3"\nargs = '+
                             json.dumps(args,ensure_ascii=False)+'\ntool_timeout_sec = 110\n')
        interpreter=str(self.home/'Neon Studio.app/Contents/Resources/Python/bin/python3')
        with patch.object(setup.sys,'executable',interpreter):
            self.install()
        self.assertIn(json.dumps(interpreter,ensure_ascii=False),self.toml.read_text())
        setup.require_registered(self.project)
        self.uninstall()
        self.assertFalse(self.toml.exists())

    def test_explicit_reinstall_updates_runtime_and_script_without_other_config_changes(self):
        self.toml.parent.mkdir();self.mcp.parent.mkdir()
        self.toml.write_text('model = "keep"\n[mcp_servers.other]\ncommand = "keep-other"\n')
        self.mcp.write_text('{"mcpServers":{"other":{"command":"keep-other"}},"layout":"keep"}\n')
        self.md.write_text('用户保留规则\n')
        original=self.files()
        with patch.object(setup.sys,'executable','/usr/bin/python3'):
            self.install()
        old_files=self.files()
        old_registration=json.loads(self.record.read_text())['registration']
        self.policy()
        bundled=str(self.home/'霓虹 🐈.app/Contents/Resources/Python/bin/python3')
        relocated=self.home/'霓虹 🐈.app/Contents/Resources/Discussion'
        with patch.object(setup.sys,'executable',bundled),patch.object(setup,'HERE',relocated):
            # Reading or validating the old connector does not migrate it.
            setup.registry();setup.require_registered(self.project,old_registration)
            self.assertEqual(old_files,self.files())
            self.install()
            current_files=self.files()
            meta=json.loads(self.record.read_text())
            self.assertNotEqual(meta['registration'],old_registration)
            mcp=json.loads(self.mcp.read_text())['mcpServers']['neon_studio']
            self.assertEqual(mcp['command'],bundled)
            self.assertEqual(mcp['args'][2],str(relocated/'discuss.py'))
            if tomllib is not None:
                codex=tomllib.loads(self.toml.read_text())['mcp_servers']['neon_studio']
                self.assertEqual(codex['command'],bundled)
                self.assertEqual(codex['args'][2],str(relocated/'discuss.py'))
            self.assertFalse(policy.allows(self.project,'codex'))
            # Repeating the same explicit installation is once again a no-op.
            self.install()
            self.assertEqual(current_files,self.files())
            self.assertEqual(meta,json.loads(self.record.read_text()))
        self.uninstall()
        self.assertEqual(original,self.files())

    def test_explicit_reinstall_refreshes_script_even_when_interpreter_is_unchanged(self):
        self.install()
        previous=json.loads(self.record.read_text())['registration']
        relocated=self.home/'moved plugin/Discussion'
        with patch.object(setup,'HERE',relocated):
            self.install()
        mcp=json.loads(self.mcp.read_text())['mcpServers']['neon_studio']
        self.assertEqual(mcp['args'][2],str(relocated/'discuss.py'))
        self.assertNotEqual(json.loads(self.record.read_text())['registration'],previous)

    def test_explicit_reinstall_refreshes_interpreter_even_when_script_is_unchanged(self):
        with patch.object(setup.sys,'executable','/usr/bin/python3'):
            self.install()
        previous=json.loads(self.record.read_text())['registration']
        bundled=str(self.home/'Neon Studio.app/Contents/Resources/Python/bin/python3')
        with patch.object(setup.sys,'executable',bundled):
            self.install()
        mcp=json.loads(self.mcp.read_text())['mcpServers']['neon_studio']
        self.assertEqual(mcp['command'],bundled)
        self.assertEqual(mcp['args'][2],str(setup.HERE/'discuss.py'))
        self.assertNotEqual(json.loads(self.record.read_text())['registration'],previous)

    def test_retain_concurrent_config_edits_on_uninstall(self):
        self.install()
        obj=json.loads(self.mcp.read_text());obj['mcpServers']['another']={'args':[]}
        self.mcp.write_text(json.dumps(obj));self.toml.write_text(self.toml.read_text()+'[extra]\nflag = true\n')
        self.uninstall()
        self.assertEqual(self.toml.read_text(),'[extra]\nflag = true\n')
        self.assertEqual(json.loads(self.mcp.read_text()),{'mcpServers':{'another':{'args':[]}}})

    def test_conflicting_or_broken_config_no_project_mutation(self):
        self.mcp.parent.mkdir()
        for body in ['{','[]','{"x":1,"x":2}','{"mcpServers":{"neon_studio":{}}}']:
            self.mcp.write_text(body);before=self.files()
            with self.assertRaises(ValueError):self.install()
            self.assertEqual(before,self.files())
        self.mcp.unlink();self.toml.parent.symlink_to(self.home)
        with self.assertRaises(ValueError):self.install()
        self.assertFalse((self.home/'config.toml').exists())

    def test_roll_back_keeps_old_invitation_revoked(self):
        token=self.legacy();before=self.files();save=setup.save
        def reject(path,value):
            if path==self.mcp and value and '"--registration"' in value and token not in value:
                raise OSError('synthetic interruption')
            save(path,value)
        with patch.object(setup,'save',reject),self.assertRaises(OSError):self.install()
        self.assertEqual(before,self.files())
        with self.assertRaises(RuntimeError):setup.require_enabled(self.project,token)
        projects.require_manual(self.project)

    def test_legacy_actions_cannot_install_new_rules_or_restore_old_enabled(self):
        setup.configure('enable',str(self.project))
        self.assertFalse(self.md.exists())
        self.assertFalse(json.loads(self.record.read_text())['enabled'])
        setup.configure('disable',self.key)
        self.assertEqual(self.files(),{})

    def test_direct_migration_retries_manual_preservation_after_failure(self):
        token=self.legacy();before=self.files()
        with patch.object(setup,'preserve_manual',side_effect=OSError('synthetic failure')):
            with self.assertRaises(OSError):self.install()
        with self.assertRaises(RuntimeError):setup.require_enabled(self.project,token)
        self.assertEqual(before,self.files())
        self.install()
        projects.require_manual(self.project)
        setup.require_registered(self.project)

    def test_startup_retirement_never_edits_project_or_inherits_collaboration_consent(self):
        token=self.legacy();before=self.files()
        setup.configure('retire-legacy',None)
        self.assertEqual(before,self.files())
        with self.assertRaises(RuntimeError):setup.require_enabled(self.project,token)
        with self.assertRaises(RuntimeError):setup.require_registered(self.project,token)
        projects.require_manual(self.project)
        self.assertFalse(policy.allows(self.project,'codex'))
        row=setup.registry()[0]
        self.assertTrue(row['legacy']);self.assertFalse(row['active'])
        self.assertTrue(row['migrationError'])
        setup.configure('retire-legacy',None)
        self.assertEqual(before,self.files())
        self.install();setup.require_registered(self.project)

    def test_startup_retirement_reports_failure_without_reenabling_old_executor(self):
        token=self.legacy()
        with patch.object(setup,'preserve_manual',side_effect=OSError('synthetic failure')):
            with self.assertRaises(ValueError):setup.configure('retire-legacy',None)
        with self.assertRaises(RuntimeError):setup.require_enabled(self.project,token)
        self.assertTrue(json.loads((setup.ROOT.parent/'Discussions/paused').read_text())['paused'])
        setup.configure('retire-legacy',None)
        projects.require_manual(self.project)


if __name__=='__main__':
    unittest.main()
