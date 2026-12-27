"""All four initiation routes forward to App; pure policy and guest parsing regressions."""
import itertools
import json
import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import uuid
import collaboration_client
import discuss
import codex_guest

PLATFORMS=('codex','gemini','cindy','deepseek')

class CollaborationTests(unittest.TestCase):
    def test_all_twelve_directions_forward_without_provider_execution(self):
        with tempfile.TemporaryDirectory() as temp, \
                patch.object(discuss,'current_turn',return_value='trusted-turn'), \
                patch.object(discuss.gemini,'ask',side_effect=AssertionError('no guest')), \
                patch.object(codex_guest,'ask',side_effect=AssertionError('no guest')), \
                patch.object(discuss,'cindy_ask',side_effect=AssertionError('no guest')), \
                patch.object(discuss,'deepseek_call',side_effect=AssertionError('no guest')), \
                patch.object(collaboration_client,'request',return_value='{"grade":"A","inviteCount":0}') as relay:
            project=Path(temp);thread=str(uuid.uuid4())
            for host in PLATFORMS:
                for target in PLATFORMS:
                    if host==target:continue
                    args=dict(mode='B',provider=target,topic='公开议题',question='公开问题')
                    discuss.run('ask_colleague',args,thread,project,host=host,turn='trusted-turn')
                    self.assertEqual(relay.call_args.kwargs['host'],host)
                    self.assertEqual(relay.call_args.args,('ask_colleague',args))
            self.assertEqual(relay.call_count,12)
            self.assertEqual(list(project.iterdir()),[])

    def test_grade_compatibility_and_conclusion_use_same_runtime(self):
        with tempfile.TemporaryDirectory() as temp, \
                patch.object(collaboration_client,'request',return_value='{}') as relay:
            for host in PLATFORMS:
                with patch.object(discuss,'current_turn',return_value='turn'):
                    thread=str(uuid.uuid4())
                    discuss.run('end_discussion',dict(conclusion='@grade choice|需要比较方案'),
                                thread,Path(temp),host=host,turn='turn')
                    self.assertEqual(relay.call_args.args,('discussion_status',dict(features='choice',reason='需要比较方案')))
                    discuss.run('end_discussion',dict(conclusion='保留结论'),thread,Path(temp),host=host,turn='turn')
                    self.assertEqual(relay.call_args.args[0],'end_discussion')

    def test_every_host_offline_fails_without_local_fallback(self):
        with tempfile.TemporaryDirectory() as temp, \
                patch.object(discuss,'current_turn',return_value='turn'), \
                patch.object(collaboration_client,'request',side_effect=RuntimeError('App offline')) as relay:
            for host in PLATFORMS:
                for name,args in [('discussion_status',{}),('end_discussion',dict(conclusion='结束'))]:
                    with self.assertRaisesRegex(RuntimeError,'App offline'):
                        discuss.run(name,args,str(uuid.uuid4()),Path(temp),host=host,turn='turn')
            self.assertEqual(relay.call_count,8)
            self.assertEqual(list(Path(temp).iterdir()),[])

    def test_pure_grading_still_covers_all_feature_and_policy_subsets(self):
        def subsets(names):
            for n in range(len(names)+1):yield from itertools.combinations(names,n)
        for flags in subsets(discuss.FEATURES):
            for pref in subsets(discuss.CONDITIONS):
                expected='C' if {'impact','coupled'}.issubset(flags) else 'B' if 'impact' in flags or set(pref)&set(flags) else 'A'
                self.assertEqual(discuss.grade(flags,pref),expected)

class CodexGuestTests(unittest.TestCase):
    def test_legacy_deepseek_helper_refuses_before_subprocess(self):
        with patch.object(subprocess, 'run') as launch:
            for action in ('ask','other'):
                with self.assertRaisesRegex(RuntimeError, '旧 DeepSeek 邀请入口已停用'):
                    discuss.deepseek_call(action, '公开问题')
            launch.assert_not_called()

    def test_retired_helper_never_looks_up_or_starts_a_provider(self):
        with patch.object(codex_guest, 'executable') as lookup, patch.object(subprocess, 'run') as launch:
            for prompt in ('公开问题', '', None):
                with self.assertRaisesRegex(RuntimeError, '旧 Codex 邀请入口已停用'):
                    codex_guest.ask(prompt)
            lookup.assert_not_called()
            launch.assert_not_called()


if __name__=='__main__':
    unittest.main()
