"""Native validation with synthetic project policy, no executors."""
import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch
import uuid
import collaboration_context as context
import collaboration_policy as policy
import setup_project

class ContextTests(unittest.TestCase):
    def setUp(self):
        directory=tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.home=Path(directory.name).resolve()
        self.project=self.home/'project';self.project.mkdir()
        self.cooperation=self.home/'Cooperation';self.cooperation.mkdir(mode=0o700)
        for update in (patch.object(setup_project,'ROOT',self.cooperation),patch.object(policy,'ROOT',self.home/'Policies')):
            update.start();self.addCleanup(update.stop)
        self.manifest=self.cooperation/(setup_project.project_id(self.project)+'.json')
        self.manifest.write_text(json.dumps(dict(project=str(self.project),connectorVersion=setup_project.CONNECTOR_VERSION,
            installed=True,enabled=False,registration='e'*32)))
        self.configure()
        self.packet=dict(protocol=1,epoch=str(uuid.uuid4()),requestId=str(uuid.uuid4()),
            name='discussion_status',args=dict(features='choice',reason='公开方案比较'),
            host='codex',project=str(self.project),thread=str(uuid.uuid4()),turn=str(uuid.uuid4()))

    def configure(self,**updates):
        config=dict(enabled=True,participants=list(policy.HOSTS),
            invitations={host:[target for target in policy.HOSTS if target!=host] for host in policy.HOSTS},
            conditions=list(policy.CONDITIONS),confirm=True,expected_revision=0)
        config.update(updates);policy.configure(self.project,**config)

    def check(self,**updates):
        return context.check(dict(copy.deepcopy(self.packet),**updates))

    def reject(self,**updates):
        with self.assertRaises((ValueError,RuntimeError,PermissionError)):self.check(**updates)

    def test_valid_assessment_all_directions_and_read_only(self):
        before={str(path):path.read_bytes() for path in self.home.rglob('*') if path.is_file()}
        self.assertEqual(self.check()['grade'],'B')
        self.assertEqual(self.check(args=dict(features='impact,coupled',reason='公开依据'))['grade'],'C')
        self.assertTrue(self.check(args=dict(features='none,private',reason='本轮独立'))['independent'])
        for host in policy.HOSTS:
            for target in policy.HOSTS:
                if host!=target:
                    result=self.check(host=host,name='ask_colleague',args=dict(mode='B',provider=target,
                        topic=' 公开议题 ',question=' 公开问题 '))
                    self.assertEqual(result['topic'],'公开议题');self.assertEqual(result['question'],'公开问题')
        self.assertEqual(before,{str(path):path.read_bytes() for path in self.home.rglob('*') if path.is_file()})

    def test_empty_status_is_not_turn_authorization(self):
        self.assertEqual(set(self.check(args={},thread=None,turn=None)),{'policy'})
        self.assertEqual(set(self.check(args={})),{'policy'})
        self.reject(args={},thread=None);self.reject(thread=None,turn=None)

    def test_strict_envelope_and_identity(self):
        for field,value in [('protocol',True),('protocol',2),('epoch','bad'),('requestId','bad'),
                ('host','other'),('host',[]),('project','relative'),('project',1),
                ('name','unknown'),('name',[]),('args',[]),('thread','../other'),('turn',5),('turn','x'*129)]:
            with self.subTest(field=field,value=value):self.reject(**{field:value})
        self.reject(unexpected=True)
        for field in context.PACKET:
            packet=dict(self.packet);del packet[field]
            with self.assertRaises(ValueError):context.check(packet)
        for value in (None,[],True,'text'):
            with self.assertRaises(ValueError):context.check(value)

    def test_features_have_one_unambiguous_meaning(self):
        for features in ('','none,choice','choice,choice','choice,solo,private','solo','private',
                         'none,none','unknown','choice,','x'*97,[],None):
            with self.subTest(features=features):self.reject(args=dict(features=features,reason='依据'))
        for reason in ('','x'*121,None,'password=private123','/Users/example/private'):
            with self.subTest(reason=reason):self.reject(args=dict(features='choice',reason=reason))
        self.reject(args=dict(features='choice',reason='依据',grade='A'))

    def test_invitation_and_conclusion_arguments(self):
        args=dict(mode='B',provider='gemini',topic='公开议题',question='公开问题')
        for field,value in [('mode','A'),('mode',[]),('provider','codex'),('provider','other'),
                ('provider',[]),('topic',''),('topic','x'*81),('question','x'*1601),('question','password=private123')]:
            with self.subTest(field=field):self.reject(name='ask_colleague',args=dict(args,**{field:value}))
        self.reject(name='ask_colleague',args=dict(args,retry=True))
        self.assertEqual(self.check(name='end_discussion',args=dict(conclusion=' 保留结论 '))['conclusion'],'保留结论')
        for conclusion in ('','x'*801,'@handoff '+'a'*32,'@grade choice|依据','@inbox',' @inbox bad ',None):
            self.reject(name='end_discussion',args=dict(conclusion=conclusion))

    def test_policy_revocation_or_legacy_registration_cannot_authorize(self):
        self.configure(enabled=False,expected_revision=1);self.reject()
        self.configure(expected_revision=2)
        self.manifest.write_text(json.dumps(dict(project=str(self.project),enabled=True)));self.reject()

    def test_parked_or_conflicted_registration_cannot_reach_ipc(self):
        valid=json.loads(self.manifest.read_text())
        for extra in (dict(parkedConnector={}),dict(connectorError='edited')):
            self.manifest.write_text(json.dumps(dict(valid,**extra)))
            self.reject()
            self.reject(name='end_discussion',args=dict(conclusion='保存'))

    def test_answer_validation_is_exact_and_does_not_read_project_policy(self):
        with patch.object(policy,'require_allowed',side_effect=AssertionError('not project authority')):
            self.assertEqual(context.check(dict(name='validate_answer',text=' 公开答复 ')),dict(text='公开答复'))
            for value in (dict(name='validate_answer',text='公开答复',project=str(self.project)),
                          dict(name='validate_answer',text='password=private123'),
                          dict(name='validate_answer',text='x'*2401)):
                with self.assertRaises((ValueError,RuntimeError)):context.check(value)

    def test_json_duplicates_nonfinite_size_and_cli_failure_redaction(self):
        for raw in (b'',b'[]',b'{',b'x'*32769,
                    b'{"name":"validate_answer","text":"one","text":"two"}',
                    b'{"name":"validate_answer","text":NaN}'):
            with self.subTest(raw=raw[:80]),self.assertRaises((ValueError,RuntimeError)):context.decode(raw)
        result=subprocess.run([sys.executable,'-I','-B',context.__file__],
            input='{"name":"validate_answer","text":"password=private123"}',text=True,capture_output=True,timeout=5)
        self.assertEqual(result.returncode,1)
        self.assertEqual(json.loads(result.stdout),dict(ok=False,error=context.ERROR));self.assertEqual(result.stderr,'')

if __name__=='__main__':unittest.main()
