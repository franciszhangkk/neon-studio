"""Use disposable projects only. No real agent, app, network or user profile."""
import fcntl
import json
import os
from pathlib import Path
import select
import socket
import subprocess
import sys
import tempfile
import time
import unittest
from unittest.mock import patch

import collaboration_client
import collaboration_policy
import connector_session as sessions
import project_registry
import setup_project as setup


class ConnectorSessionTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory(dir='/private/tmp' if sys.platform=='darwin' else None)
        self.addCleanup(folder.cleanup)
        self.home = Path(folder.name).resolve()
        self.project = self.home/'Example 项目'
        self.project.mkdir()
        self.support = self.home/'Library/Application Support/NeonStudio'
        for module, name in ((setup,'Cooperation'), (collaboration_policy,'CollaborationPolicies'),
                             (project_registry,'Projects'), (collaboration_client,'CollaborationRuntime')):
            guard = patch.object(module,'ROOT',self.support/name)
            guard.start()
            self.addCleanup(guard.stop)
        self.toml = self.project/sessions.TOML
        self.json = self.project/sessions.JSON
        self.key = setup.project_id(self.project)
        self.record = setup.manifest(self.key)
        self.env = dict(HOME=str(self.home),CODEX_HOME=str(self.home/'.codex'),PATH='/usr/bin:/bin')

    def read(self):
        return json.loads(self.record.read_text())

    def scripts(self, action, *args):
        return subprocess.run([sys.executable,'-I','-B',setup.__file__,action,*args],
                              capture_output=True,text=True,check=True,timeout=8,env=self.env)

    def existing(self):
        self.toml.parent.mkdir()
        self.json.parent.mkdir()
        self.toml.write_bytes(b'[mcp_servers.other]\r\ncommand="do not touch"\r\n')
        self.json.write_bytes(b'{ "mcpServers": { "other":{"env":{"TOKEN":"keep"}} }, "x": 1.20 }\r\n')
        self.toml.chmod(0o640)
        self.json.chmod(0o600)
        return self.toml.read_bytes(), self.json.read_bytes()

    def test_park_reopen_uninstall_preserves_ownership_settings_and_other_servers(self):
        before = self.existing()
        setup.configure('install',self.project)
        registration = self.read()['registration']
        setup.configure('register',self.project)
        setup.set_policy(self.key, dict(enabled=True,participants=['codex','gemini'],
            invitations={'codex':['gemini'],'gemini':['codex']},conditions=['choice'],confirm=True,expected_revision=0))
        self.assertNotIn('eager',self.json.read_text())
        policy = collaboration_policy.load(self.project)
        for _ in range(2):
            setup.configure('retire-legacy',None)
            self.assertEqual(before,(self.toml.read_bytes(),self.json.read_bytes()))
            self.assertEqual(self.toml.stat().st_mode & 0o777,0o640)
            self.assertIn('parkedConnector',self.read())
            self.assertNotIn('TOKEN',self.record.read_text())
            sessions.sync(True)
            self.assertEqual(self.read()['registration'],registration)
            self.assertNotIn('parkedConnector',self.read())
            self.assertEqual(self.toml.read_text().count('[mcp_servers.neon_studio]'),1)
            self.assertIn('neon_studio',json.loads(self.json.read_text())['mcpServers'])
            self.assertEqual(collaboration_policy.load(self.project),policy)
            project_registry.require_manual(self.project)
        setup.configure('uninstall',self.key)
        sessions.sync(True)
        self.assertEqual(before,(self.toml.read_bytes(), self.json.read_bytes()))
        self.assertFalse(collaboration_policy.allows(self.project,'codex'))

    def test_old_eager_entry_and_relocated_interpreter(self):
        original=setup.connector_entries
        def legacy(*args):
            conf,server=original(*args)
            server['tools']={key:{'eager':True} for key in ('discussion_status','ask_colleague','end_discussion')}
            return conf,server
        with patch.object(setup,'connector_entries',legacy),patch.object(setup.sys,'executable','/old/python3'):
            setup.configure('install',self.project)
        self.assertIn('eager',self.json.read_text())
        setup.configure('retire-legacy',None)
        self.assertFalse(self.toml.exists() or self.json.exists())
        sessions.sync(True)
        self.assertNotIn('eager',self.json.read_text())
        self.assertEqual(json.loads(self.json.read_text())['mcpServers']['neon_studio']['command'],sys.executable)
        self.assertNotIn('/old/python3',self.toml.read_text())

    def v2_volume(self):
        setup.configure('install',self.project)
        setup.configure('register',self.project)
        setup.set_policy(self.key,dict(enabled=True,participants=['codex','gemini'],
            invitations={'codex':['gemini'],'gemini':['codex']},conditions=['choice'],confirm=True,expected_revision=0))
        old=self.read()
        old.pop('projectIdentity')
        old['connectorVersion']=2
        self.record.write_text(json.dumps(old))
        return old['registration']

    def test_upgrade_rejects_cached_v2_clients_even_if_they_lazy_load_setup(self):
        original=self.existing()
        token=self.v2_volume()
        previous=collaboration_policy.load(self.project)
        setup.configure('retire-legacy',None)
        self.assertEqual((self.toml.read_bytes(),self.json.read_bytes()),original)
        for online in (True,False,True):
            sessions.sync(online)
            current=self.read()
            self.assertEqual(current['connectorVersion'],3)
            self.assertFalse(current['enabled'])
            self.assertNotEqual(token,current['registration'])
            for legacy_token in (token,None):
                with self.assertRaises(RuntimeError):
                    setup.require_registered(self.project,legacy_token)
            with self.assertRaises(RuntimeError):
                setup.require_registered(self.project,token,active=True)
            if online:
                setup.require_registered(self.project,current['registration'],active=True)
                self.assertNotIn(token,self.toml.read_text()+self.json.read_text())
            else:
                with self.assertRaises(RuntimeError):
                    setup.require_registered(self.project,current['registration'],active=True)
            self.assertEqual(previous,collaboration_policy.load(self.project))
            project_registry.require_manual(self.project)

    def test_v2_retires_before_disconnected_volume_returns(self):
        token=self.v2_volume()
        away=self.home/'unmounted'
        self.project.rename(away)
        setup.configure('retire-legacy',None)
        self.assertFalse(self.read()['installed'])
        self.assertNotEqual(self.read()['connectorVersion'],2)
        self.assertTrue(self.read()['upgradingV2'])
        self.assertFalse(self.project.exists())
        self.assertIn(token,(away/sessions.TOML).read_text())
        away.rename(self.project)
        setup.configure('retire-legacy',None)
        self.assertFalse(self.toml.exists() or self.json.exists())
        sessions.sync(True)
        self.assertNotEqual(self.read()['registration'],token)
        setup.require_registered(self.project,self.read()['registration'],active=True)

    def test_v2_with_missing_registration_in_project_never_auto_restores(self):
        self.v2_volume()
        self.toml.unlink()
        for _ in range(2):
            setup.configure('retire-legacy',None)
            sessions.sync(True)
            self.assertFalse(self.read()['installed'])
            self.assertNotIn('parkedConnector',self.read())
            self.assertNotIn('upgradingV2',self.read())
            self.assertFalse(self.toml.exists() or self.json.exists())

    def test_later_user_edits_are_preserved_exactly(self):
        before, _ = self.existing()
        setup.configure('install',self.project)
        with self.toml.open('ab') as f:
            f.write(b'\n[custom]\nx = true\n')
        body=json.loads(self.json.read_text())
        body['mcpServers']['added']={'command':'mine'}
        original=json.dumps(body,ensure_ascii=False,indent=4).replace('1.2','1.200')
        self.json.write_text(original)
        sessions.sync(False)
        self.assertEqual(self.toml.read_bytes(),before+b'\n[custom]\nx = true\n')
        del body['mcpServers']['neon_studio']
        self.assertEqual(json.loads(self.json.read_text()),body)
        self.assertIn('1.200',self.json.read_text())
        self.assertNotIn('TOKEN',self.record.read_text())

    def test_toml_comments_paths_and_longer_names_are_not_our_server(self):
        self.existing()
        setup.configure('install',self.project)
        added=('# Related to neon_studio\n[mcp_servers.neon_studio_stats]\n'
               'command = "/Users/shared/neon_studio/bin/reports"\n')
        formatted=self.toml.read_text().replace('do not touch','custom command')+added
        self.toml.write_text(formatted)
        expected='[mcp_servers.other]\ncommand="custom command"\n'+added
        for _ in range(2):
            sessions.sync(False)
            self.assertEqual(self.toml.read_text(),expected)
            self.assertIn('parkedConnector',self.read())
            sessions.sync(True)
            self.assertIn('[mcp_servers.neon_studio]',self.toml.read_text())
        setup.configure('uninstall',self.key)
        self.assertEqual(self.toml.read_text(),expected)

    def test_formatting_existing_project_keeps_user_layout(self):
        self.existing()
        for newline in ('\n','\r\n'):
            with self.subTest(newline=newline):
                setup.configure('install',self.project)
                prefix='# first\n[mcp_servers.other]\ncommand = "other"\n'
                suffix='[custom]\nkeep = true\n'
                conf=self.toml.read_text().split('# '+setup.MARK)[1]
                block=('# '+setup.MARK+conf).replace(' = ','=').replace('args=[','args=[\n  ')
                block=block.replace(', "',',\n  "').replace('"serve"]','"serve",\n]')
                self.toml.write_bytes((prefix+block+suffix).replace('\n',newline).encode())
                obj=json.loads(self.json.read_text())
                obj['mcpServers']['new']={'command':'自定义'}
                def formatted():
                    return (json.dumps(obj,indent=4)+'\n').replace('\n',newline).encode()
                self.json.write_bytes(formatted())
                del obj['mcpServers'][setup.NAME]
                sessions.sync(False)
                self.assertEqual(self.toml.read_bytes(),(prefix+suffix).replace('\n',newline).encode())
                self.assertEqual(self.json.read_bytes(),formatted())
                self.assertIn('parkedConnector',self.read())
                sessions.sync(True)
                setup.configure('uninstall',self.key)
                self.assertEqual(self.toml.read_bytes(),(prefix+suffix).replace('\n',newline).encode())
                self.assertEqual(self.json.read_bytes(),formatted())

    def test_single_blank_line_before_toml_block_keeps_original_final_newline(self):
        self.existing()
        for newline in ('\n','\r\n'):
            with self.subTest(newline=newline):
                original=('model = "mine"'+newline).encode()
                self.toml.write_bytes(original)
                setup.configure('install',self.project)
                current=self.toml.read_text().replace('\n\n\n','\n\n').replace('\n',newline)
                self.toml.write_bytes(current.encode())
                sessions.sync(False)
                self.assertEqual(self.toml.read_bytes(),original)
                setup.configure('uninstall',self.key)

    def test_formatted_project_with_hash_in_name_keeps_actual_comments(self):
        project=self.home/'中文 #2'
        project.mkdir()
        setup.configure('install',project)
        path=project/sessions.TOML
        reformatted=path.read_text().replace('command = ', 'command=')
        meta=json.loads(setup.manifest(setup.project_id(project)).read_text())
        for variant in (reformatted,reformatted.replace('#2',r'\u00232')):
            annotated=variant.replace('tool_timeout_sec = 115','tool_timeout_sec = 115 # keep me')
            with self.assertRaises(ValueError):
                sessions._remove(project,meta['registration'],sessions.TOML,meta['changes'][sessions.TOML],annotated)
        path.write_text(reformatted)
        sessions.sync(False)
        self.assertFalse(path.exists() or (project/sessions.JSON).exists())
        sessions.sync(True)
        self.assertIn(str(project),path.read_text())

    def test_reformatting_does_not_discard_custom_connector_comments_or_values(self):
        self.existing()
        setup.configure('install',self.project)
        meta=self.read()
        entry=meta['changes'][sessions.TOML]
        for value in ('115 # my comment','115.0','116','115\n# my comment','115\nextra=true'):
            with self.subTest(value=value):
                changed=self.toml.read_text().replace('tool_timeout_sec = 115','tool_timeout_sec='+value)
                with self.assertRaises(ValueError):
                    sessions._remove(self.project,meta['registration'],sessions.TOML,entry,changed)

    def test_append_after_install_when_original_has_no_final_newline(self):
        self.toml.parent.mkdir()
        for newline in ('\n','\r\n'):
            for addition in ('[preferences]\ncolor = "blue"\n', '# 保留这条注释\n'):
                with self.subTest(newline=newline,addition=addition):
                    before='model = "custom"'
                    self.toml.write_text(before)
                    setup.configure('install',self.project)
                    installed=self.toml.read_text()+addition
                    self.toml.write_bytes(installed.replace('\n',newline).encode())
                    expected=(before+'\n'+addition).replace('\n',newline).encode()
                    sessions.sync(False)
                    self.assertEqual(self.toml.read_bytes(),expected)
                    self.assertIn('parkedConnector',self.read())
                    sessions.sync(True)
                    setup.configure('uninstall',self.key)
                    self.assertEqual(self.toml.read_bytes(),expected)

    def test_edited_connector_or_forged_record_never_deletes_user_content(self):
        setup.configure('install',self.project)
        before='user = "my own config"\n'
        self.toml.write_text(before)
        meta=self.read()
        meta['changes'][sessions.TOML]['insert']=before
        self.record.write_text(json.dumps(meta))
        sessions.sync(False)
        self.assertEqual(self.toml.read_text(),before)
        self.assertFalse(self.json.exists())
        self.assertTrue(setup.registry()[0]['migrationError'])
        sessions.sync(True)
        self.assertEqual(self.toml.read_text(),before)
        self.assertFalse(self.json.exists())

    def test_toml_options_after_the_marker_are_not_moved_to_another_server(self):
        self.existing()
        setup.configure('install',self.project)
        for addition in ('enabled = false\n', '[mcp_servers.neon_studio.extra]\nuse=false\n'):
            with self.subTest(addition=addition):
                text = self.toml.read_text() + addition
                entry = self.read()['changes'][sessions.TOML]
                with self.assertRaises(ValueError):
                    sessions._remove(self.project,self.read()['registration'],sessions.TOML,entry,text)

    def test_missing_or_changed_entry_is_not_recreated(self):
        setup.configure('install',self.project)
        self.toml.unlink()
        sessions.sync(False)
        sessions.sync(True)
        self.assertFalse(self.toml.exists() or self.json.exists())
        self.assertIn('connectorError',self.read())
        self.assertFalse(self.read()['installed'])

    def test_read_only_host_does_not_keep_other_registration_alive(self):
        setup.configure('install',self.project)
        original=self.json.read_bytes()
        self.json.chmod(0o400)
        sessions.sync(False)
        self.assertEqual(self.json.read_bytes(),original)
        self.assertFalse(self.toml.exists())
        self.assertFalse(self.read()['installed'])
        self.assertNotIn('parkedConnector',self.read())
        self.json.chmod(0o600)
        setup.configure('retire-legacy',None)
        sessions.sync(True)
        self.assertFalse(self.toml.exists() or self.json.exists())

    def test_concurrent_empty_file_is_not_treated_as_missing(self):
        setup.configure('install',self.project)
        sessions.sync(False)
        edits=setup.edits
        def concurrent_edit(*args):
            planned=edits(*args)
            self.json.touch()
            return planned
        with patch.object(setup,'edits',concurrent_edit):
            sessions.sync(True)
        self.assertEqual(self.json.read_bytes(),b'')
        self.assertFalse(self.toml.exists())
        self.assertNotIn('parkedConnector',self.read())

    def test_replacement_after_exit_never_receives_the_previous_registration(self):
        setup.configure('install',self.project)
        sessions.sync(False)
        self.project.rename(self.home/'moved')
        self.project.mkdir()
        sessions.sync(True)
        self.assertEqual(list(self.project.iterdir()),[])
        self.assertIn('connectorError', self.read())
        self.assertNotIn('parkedConnector', self.read())

    def test_changed_existing_user_server_is_never_overwritten_on_resume(self):
        setup.configure('install',self.project)
        sessions.sync(False)
        body='{"mcpServers":{"neon_studio":{"command":"custom"}}}'
        self.json.write_text(body)
        sessions.sync(True)
        self.assertEqual(self.json.read_text(),body)
        self.assertFalse(self.toml.exists())
        self.assertIn('connectorError',self.read())
        self.assertNotIn('parkedConnector',self.read())
        self.json.write_text('{}')
        sessions.sync(True)
        self.assertEqual(self.json.read_text(),'{}')
        self.assertFalse(self.toml.exists())

    def test_deleted_then_recreated_file_requires_a_fresh_explicit_install(self):
        self.existing()
        setup.configure('install',self.project)
        token=self.read()['registration']
        sessions.sync(False)
        with self.assertRaises(RuntimeError):
            setup.require_registered(self.project,token,active=True)
        self.toml.unlink()
        sessions.sync(True)
        self.assertNotIn('parkedConnector',self.read())
        self.assertFalse(setup.registry()[0]['connectorInstalled'])
        new=b'profile = "user"\r\n'
        self.toml.write_bytes(new)
        for _ in range(2):
            setup.configure('retire-legacy',None)
            sessions.sync(True)
            self.assertEqual(self.toml.read_bytes(),new)
            self.assertNotIn(setup.NAME,self.json.read_text())
        setup.configure('install',self.project)
        self.assertNotEqual(token,self.read()['registration'])
        sessions.sync(False)
        self.assertEqual(self.toml.read_bytes(),new)

    def test_replaced_config_directory_disarms_resume(self):
        setup.configure('install',self.project)
        sessions.sync(False)
        self.toml.parent.rename(self.home/'old')
        self.toml.parent.mkdir()
        self.toml.write_bytes(b'profile="new"\n')
        sessions.sync(True)
        self.assertNotIn('parkedConnector',self.read())
        self.assertEqual(self.toml.read_bytes(),b'profile="new"\n')
        self.assertFalse(self.json.exists())

    def test_deleted_and_recreated_before_next_launch_is_not_reenrolled(self):
        before=self.existing()
        setup.configure('install',self.project)
        sessions.sync(False)
        # Even identical bytes do not establish consent for a replacement.
        self.toml.rename(self.home/'discarded')
        self.toml.write_bytes(before[0])
        for _ in range(2):
            setup.configure('retire-legacy',None)
            sessions.sync(True)
            self.assertNotIn('parkedConnector',self.read())
            self.assertEqual((self.toml.read_bytes(),self.json.read_bytes()),before)

    def test_user_created_config_is_not_silently_enrolled(self):
        setup.configure('install',self.project)
        sessions.sync(False)
        self.json.write_bytes(b'{"mcpServers":{}}\r\n')
        sessions.sync(True)
        self.assertNotIn('parkedConnector',self.read())
        self.assertFalse(self.toml.exists())
        self.assertEqual(self.json.read_bytes(),b'{"mcpServers":{}}\r\n')

    def test_in_place_user_edits_survive_park_and_resume(self):
        before=self.existing()
        setup.configure('install',self.project)
        sessions.sync(False)
        new=before[0]+b'[custom]\r\ncolor = "blue"\r\n'
        self.toml.write_bytes(new)
        sessions.sync(True)
        setup.require_registered(self.project,self.read()['registration'],active=True)
        sessions.sync(False)
        self.assertEqual((self.toml.read_bytes(),self.json.read_bytes()),(new,before[1]))

    def test_config_link_is_a_conflict_not_a_disconnected_drive(self):
        setup.configure('install',self.project)
        sessions.sync(False)
        other=self.home/'other'
        other.write_bytes(b'profile="private"\n')
        self.toml.symlink_to(other)
        sessions.sync(True)
        self.assertNotIn('parkedConnector',self.read())
        self.assertFalse(self.read()['installed'])
        self.assertEqual(other.read_bytes(),b'profile="private"\n')

    def test_unavailable_volume_can_resume_after_return(self):
        setup.configure('install',self.project)
        sessions.sync(False)
        away=self.home/'away'
        self.project.rename(away)
        sessions.sync(True)
        self.assertIn('parkedConnector',self.read())
        self.assertFalse(self.project.exists())
        away.rename(self.project)
        sessions.sync(True)
        setup.require_registered(self.project,self.read()['registration'],active=True)
        self.assertIn(setup.NAME,self.toml.read_text())
        self.assertIn(setup.NAME,self.json.read_text())
        self.assertNotIn('connectorError',self.read())

    def test_saved_policy_is_not_live_until_connector_resumes(self):
        setup.configure('install',self.project)
        settings=dict(enabled=True,participants=['codex','gemini'],
                      invitations={'codex':['gemini'],'gemini':['codex']},
                      conditions=['choice'],confirm=True,expected_revision=0)
        setup.set_policy(self.key,settings)
        sessions.sync(False)
        row=setup.registry()[0]
        self.assertTrue(row['connectorInstalled'] and row['policy']['enabled'])
        self.assertFalse(row['connectorReady'] or row['active'])
        away=self.home/'away'
        self.project.rename(away)
        sessions.sync(True)
        away.rename(self.project)
        row=setup.registry()[0]
        self.assertTrue(row['migrationError'] and row['connectorInstalled'])
        self.assertFalse(row['connectorReady'] or row['active'])
        setup.set_policy(self.key,dict(settings,enabled=False,expected_revision=1))
        with self.assertRaisesRegex(ValueError,'尚未恢复'):
            setup.set_policy(self.key,dict(settings,expected_revision=2))
        sessions.sync(True)
        row=setup.registry()[0]
        self.assertTrue(row['connectorReady'])
        self.assertFalse(row['active'] or row['policy']['enabled'])
        setup.set_policy(self.key,dict(settings,expected_revision=2))
        self.assertTrue(setup.registry()[0]['active'])

    def test_retirement_waits_for_previous_session_then_runs_preset_under_both_locks(self):
        setup.configure('install',self.project)
        with setup.open_lock('session.lock') as previous, setup.open_lock('setup.lock') as writing:
            setup.wait_lock(previous)
            setup.wait_lock(writing)
            with subprocess.Popen([sys.executable,'-I','-B',setup.__file__,'retire-legacy'],
                                  env=self.env,stdout=subprocess.PIPE) as app:
                time.sleep(.3)
                self.assertIsNone(app.poll())
                fcntl.flock(previous,fcntl.LOCK_UN)
                time.sleep(.12)
                self.assertIsNone(app.poll())
                fcntl.flock(writing,fcntl.LOCK_UN)
                self.assertEqual(app.wait(timeout=7),0)
        self.assertFalse(self.toml.exists() or self.json.exists())
        def check(home):
            self.assertEqual(home,self.home)
            for name in ('session.lock','setup.lock'):
                with setup.open_lock(name) as probe, self.assertRaises(ValueError):
                    setup.wait_lock(probe,timeout=.03)
            return True
        with patch('preset_cleanup.clean_preset',side_effect=check) as cleanup:
            setup.configure('retire-legacy',None,preset_home=self.home)
            cleanup.assert_called_once()

    def test_session_install_without_worker_fails_without_writes(self):
        with self.assertRaises(ValueError):
            setup.configure('session-install',self.project)
        for action in ('enable','install'):
            with self.assertRaises(subprocess.CalledProcessError):
                self.scripts(action,self.project)
        self.assertEqual(list(self.project.iterdir()),[])

    def test_deepseek_hint_requires_bundle_follows_wake_and_preserves_unknown_content(self):
        runtime=collaboration_client.ROOT
        runtime.mkdir(mode=0o700,parents=True)
        path=runtime/'deepseek-runtime.json'
        python=self.home/'霓虹.app/Contents/Resources/Python/bin/python3'
        python.parent.mkdir(mode=0o700,parents=True)
        python.touch()
        alias=self.home/'Link.app'
        alias.symlink_to(self.home/'霓虹.app')
        with patch.object(collaboration_client,'active_instance',return_value=(12,2**54+1)) as current:
            with patch.object(sys,'executable','/usr/bin/python3'):
                self.assertIsNone(sessions.runtime_hint())
            with patch.object(sys,'executable',str(python)):
                self.assertIsNone(sessions.runtime_hint())
                self.assertFalse(path.exists())
                (python.parents[2]/'BundledPython.required').touch()
                first=sessions.runtime_hint()
                self.assertEqual(json.loads(first),dict(version=1,python=str(python),
                    socketDevice='12',socketInode=str(2**54+1)))
                self.assertEqual(path.stat().st_mode & 0o777,0o600)
                current.return_value=(12,2**54+2)
                second=sessions.runtime_hint(first)
                sessions.runtime_hint(first,closing=True)
                self.assertEqual(path.read_text(),second)
                self.assertEqual(json.loads(second)['socketInode'],str(2**54+2))
                sessions.runtime_hint(second,closing=True)
                self.assertFalse(path.exists())
                with patch.object(sys,'executable',str(alias/'Contents/Resources/Python/bin/python3')):
                    canonical=sessions.runtime_hint()
                    self.assertEqual(json.loads(canonical)['python'],str(python))
                    sessions.runtime_hint(canonical,closing=True)
                    self.assertFalse(path.exists())
                bool_hint=json.dumps(dict(version=True,python=str(python),socketDevice='1',socketInode='2'))
                path.write_text(bool_hint)
                path.chmod(0o600)
                self.assertIsNone(sessions.runtime_hint())
                self.assertEqual(path.read_text(),bool_hint)
                path.write_text('user content')
                self.assertIsNone(sessions.runtime_hint())
                self.assertEqual(path.read_text(),'user content')

    def test_pipe_eof_detaches_also_after_parent_dies_and_without_gui_shutdown(self):
        self.scripts('retire-legacy')
        root=collaboration_client.ROOT
        root.mkdir(mode=0o700)
        owner=os.open(root/'owner.lock',os.O_RDWR|os.O_CREAT,0o600)
        self.addCleanup(os.close,owner)
        fcntl.flock(owner, fcntl.LOCK_EX)
        with socket.socket(socket.AF_UNIX,socket.SOCK_STREAM) as listener:
            path=root/'runtime.sock'
            listener.bind(str(path))
            path.chmod(0o600)
            listener.listen(1)
            for cycle in range(3):
                with subprocess.Popen([sys.executable,'-I','-B',sessions.__file__],env=self.env,
                                      stdin=subprocess.PIPE,stdout=subprocess.PIPE) as worker:
                    try:
                        self.assertTrue(select.select([worker.stdout],[],[],6)[0])
                        self.assertEqual(worker.stdout.readline(),b'ready\n')
                        self.assertTrue(sessions.session_open())
                        if not cycle:
                            self.scripts('session-install',self.project)
                            with patch('preset_cleanup.clean_preset') as cleanup, self.assertRaises(ValueError):
                                setup.configure('retire-legacy',None,preset_home=self.home)
                            cleanup.assert_not_called()
                            with self.assertRaises(subprocess.CalledProcessError):
                                self.scripts('retire-legacy')
                        self.assertIn('[mcp_servers.neon_studio]',self.toml.read_text())
                        self.assertTrue(self.json.exists())
                        if cycle==1:
                            worker.terminate()
                            self.assertEqual(worker.wait(timeout=6),0)
                    finally:
                        worker.stdin.close()
                        self.assertEqual(worker.wait(timeout=6),0)
                self.assertFalse(self.toml.exists() or self.json.exists())
                self.assertIn('parkedConnector',self.read())


if __name__ == '__main__':
    unittest.main()
