# -*- coding: utf-8 -*-
"""Temporary profiles only. The archived JavaScript is data and never executed."""
import os
from pathlib import Path
import stat
import tempfile
import unittest
from unittest.mock import patch

import preset_cleanup as cleanup
import setup_project


# Keep this archived 1.8.14 fixture independent of the current implementation.
LEGACY_ENTRY = r'''"""Bridge the opt-in Harness preset to the project-scoped invitation gate."""
import json
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parent))
import discuss
import setup_project


def handle(request):
    project = Path(request['project']).resolve(strict=True)
    setup_project.require_registered(project)
    name = request['tool']
    value = discuss.run(name, request['args'], request['id'], project,
                        host='deepseek', turn=request['turn'])
    return value if name == 'end_discussion' else json.loads(value)


if __name__ == '__main__':
    try:
        print(json.dumps(handle(json.load(sys.stdin)), ensure_ascii=False))
    except RuntimeError as error:
        print(json.dumps(dict(error=str(error)), ensure_ascii=False))
'''


# ca7367d, kept independent of the current runtime, installer and Git history.
ORIGINAL = r"""// Installed beside the isolated Harness node_modules. Tool identity and
// session metadata are supplied by the runtime, never by the model.
import {defineTool} from '@deepseek-ai/dsh-tools';
import {spawn} from 'node:child_process';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
export const name='neon-studio';
export const inject=['tools','agents'];
const script=fileURLToPath(new URL('deepseek_host.py',import.meta.url));
const string={type:'string',required:true};
const rules='仅限工作室运行且项目已明确授权的主员工。每轮先用 discussion_status 报 features 和脱敏依据 reason，简单任务也要报。features 用英文逗号分隔，none 无特征、impact 真实重大后果、choice 方案取舍、verify 验证困难、coupled 多项决策相互制约、explore 仅列备选。要求独立附加 solo，禁止外发附加 private。遵守 grade 和 inviteCount。仅分享公开匿名摘要，严禁原对话、文件、路径和凭据。每轮一场共三问。需要确认时由 App 在本次调用中请求确认；不要重复提交同一问题；失败不重试。最后说明取舍。';
export function apply(ctx){
 for(const [tool,description,parameters] of [
  ['discussion_status','查询霓虹工作室同事的连接状态。'+rules,{features:{type:'string'},reason:{type:'string'}}],
  ['ask_colleague','向受邀服务发送公开议题和发言，可能消耗额度。'+rules,{
    mode:{...string,enum:['B','C']},provider:{...string,enum:['codex','gemini','cindy']},topic:string,question:string}],
  ['end_discussion','结束本场会议，只在本机展示结论。',{conclusion:string}]
 ]){
  ctx.tools.register(defineTool({name:tool,description,parameters,host:'independent',timeoutMs:108000,
   output:{schema:{type:'json'},render:(_,value)=>[{type:'text',text:JSON.stringify(value)}]},
   async execute(args,exec){
    const s=exec.agent?.session;
    if(!s||s.header.parentSession||s.header.delegationDepth||s.header.agentPreset!=='neon')
      return {error:'仅限霓虹工作室主员工'};
    const boundary=ctx.agents.turnBoundaryOf(s);
    if(boundary.openTurnStartSeq===null)return {error:'当前没有进行中的任务'};
    exec.signal.throwIfAborted();
    return new Promise(resolve=>{
     const p=spawn('/usr/bin/python3',['-I','-B',script],{cwd:homedir(),signal:exec.signal,timeout:103000,
      env:{HOME:homedir(),LANG:'en_US.UTF-8',PATH:'/usr/bin:/bin:/opt/homebrew/bin'},stdio:['pipe','pipe','ignore']});
     let out='';
     p.stdout.setEncoding('utf8').on('data',v=>out+=v);
     p.stdin.on('error',()=>{});
     p.once('error',()=>resolve({error:'会议中断'}));
     p.once('close',()=>{try{resolve(JSON.parse(out))}catch{resolve({error:'本机会议服务不可用'})}});
     p.stdin.end(JSON.stringify({tool,args,project:s.header.cwd,id:s.id,turn:String(boundary.lastTurn)}))
    })
   }
  }))
 }
}
"""


def originals():
    first = ORIGINAL.replace(next(line for line in ORIGINAL.splitlines() if line.startswith('const rules=')),
                             "const rules='仅限已启用项目的主员工。每轮先用 discussion_status 报 features 和脱敏依据 reason，简单任务也要报。features 用英文逗号分隔，none 无特征、impact 真实重大后果、choice 方案取舍、verify 验证困难、coupled 多项决策相互制约、explore 仅列备选。要求独立附加 solo，禁止外发附加 private。遵守 grade 和 inviteCount。仅分享公开匿名摘要，严禁原对话、文件、路径和凭据。每轮一场共三问。失败不重试，最后说明取舍。';")
    latest = ORIGINAL.replace("'tools','agents'", "'tools','agents','agentPresets'").replace(
        '  ctx.tools.register(',
        '  // Native processing is capped at 105s; the IPC client waits up to 115s.\n'
        '  // Keep outer deadlines later so the host can receive the final result.\n'
        '  ctx.tools.register(').replace('108000', '125000').replace('103000', '120000').replace(
        '    if(!s||',
        '    // Blank desktop/web sessions can switch preset after the immutable header\n'
        '    // is written. Use the official committed projection in both directions.\n'
        '    if(!s||').replace('s.header.agentPreset!', 'ctx.agentPresets.presetForSession(s)!')
    return first, ORIGINAL, latest


class PresetCleanupTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.home = Path(temp.name).resolve()
        self.path = self.home / '.local/share/neon-dsh/studio/deepseek_host.mjs'

    def test_missing_preset_does_not_create_any_files(self):
        self.assertTrue(cleanup.clean_preset(self.home))
        self.assertEqual(list(self.home.iterdir()), [])

    def helpers(self):
        self.path.parent.mkdir(parents=True)
        for name in cleanup.CONNECTOR:
            if name != cleanup.DESCRIPTOR:
                (self.path.parent/name).write_bytes((cleanup.SOURCE/name).read_bytes())

    def test_three_recognized_descriptors_receive_all_explicit_rules(self):
        self.assertEqual({setup_project.digest(text) for text in originals()}, cleanup.ORIGINALS)
        self.helpers()
        settings = self.path.parent.parent / 'neon.patch.yml'
        settings.write_bytes(b'custom settings\r\n')
        for text in originals():
            with self.subTest(digest=setup_project.digest(text)):
                self.path.write_bytes(text.encode())
                self.path.chmod(0o640)
                self.assertTrue(cleanup.clean_preset(self.home))
                result = self.path.read_bytes().decode()
                self.assertEqual(result, (cleanup.SOURCE/cleanup.DESCRIPTOR).read_text())
                self.assertIn("['end_discussion',rules+",result)
                self.assertIn('@inbox',result)
                self.assertNotIn('领取', next(line for line in result.splitlines() if line.startswith('const status=')))
                self.assertNotIn('每轮', result)
                self.assertNotIn('简单任务也要报', result)
                self.assertIn('仅在用户明确要求通过霓虹工作室执行此操作时使用', result)
                self.assertEqual(stat.S_IMODE(self.path.stat().st_mode), 0o640)
                self.assertEqual(settings.read_bytes(), b'custom settings\r\n')
                with patch.object(setup_project, 'replace_rule') as replace:
                    self.assertTrue(cleanup.clean_preset(self.home))
                    replace.assert_not_called()

    def test_customized_or_unknown_content_is_preserved(self):
        self.helpers()
        current = Path(__file__).with_name('deepseek_host.mjs').read_bytes()
        for data, ok in [(current, True), (b'custom', True), (b'\xff', False),
                         ((ORIGINAL+'// custom\n').encode(), False),
                         (ORIGINAL.replace('\n','\r\n').encode(), False),
                         (ORIGINAL.replace('每轮先用','优先用').encode(), False)]:
            with self.subTest(length=len(data)):
                self.path.write_bytes(data)
                with patch.object(setup_project, 'replace_rule') as replace:
                    self.assertIs(cleanup.clean_preset(self.home), ok)
                    replace.assert_not_called()
                self.assertEqual(self.path.read_bytes(), data)

    def test_incomplete_or_custom_helpers_disable_only_known_old_entry_points(self):
        self.helpers()
        self.path.write_text(ORIGINAL)
        entry=self.path.with_name(cleanup.ENTRY)
        legacy=LEGACY_ENTRY
        self.assertIn(setup_project.digest(legacy),cleanup.EARLIER[entry.name])
        entry.write_text(legacy)
        custom=self.path.with_name('discuss.py')
        custom.write_text('custom helper')
        self.assertFalse(cleanup.clean_preset(self.home))
        self.assertEqual(custom.read_text(),'custom helper')
        self.assertEqual(entry.read_text(),cleanup.DISABLED[entry.name])
        self.assertEqual(self.path.read_text(),cleanup.DISABLED[self.path.name])
        self.assertFalse(cleanup.clean_preset(self.home))
        custom.unlink()
        self.assertFalse(cleanup.clean_preset(self.home))
        self.assertFalse(custom.exists())
        cleanup.update(self.path.parent,installing=True)
        self.assertTrue(cleanup.clean_preset(self.home))
        for name in cleanup.INSTALL:
            self.assertEqual((self.path.parent/name).read_bytes(),(cleanup.SOURCE/name).read_bytes())

    def test_old_descriptor_with_no_helpers_becomes_inert_without_installation(self):
        self.path.parent.mkdir(parents=True)
        self.path.write_text(ORIGINAL)
        self.assertFalse(cleanup.clean_preset(self.home))
        self.assertEqual(self.path.read_text(),cleanup.DISABLED[self.path.name])
        self.assertEqual(list(self.path.parent.iterdir()), [self.path])

    def test_missing_direct_or_inbox_dependency_does_not_look_upgraded(self):
        self.helpers()
        for name in ('gemini.py','codex_guest.py','project_registry.py','handoffs.py'):
            with self.subTest(name=name):
                self.path.write_text(ORIGINAL)
                self.path.with_name(name).unlink()
                self.assertFalse(cleanup.clean_preset(self.home))
                self.assertFalse(self.path.with_name(name).exists())
                self.assertEqual(self.path.read_text(),cleanup.DISABLED[cleanup.DESCRIPTOR])
                cleanup.update(self.path.parent,installing=True)
                self.assertTrue(cleanup.clean_preset(self.home))
                self.assertEqual(self.path.with_name(name).read_bytes(),(cleanup.SOURCE/name).read_bytes())

    def test_known_release_files_and_v2_previews_can_be_repaired(self):
        # Independent archive hashes. The main tree and the public installer
        # shipped different setup modules under the same preset name.
        for filename, checksums in {
            'setup_project.py': (
                'e41944dce54cc7c3c851cc591582a683943f398ca244833e7ccb2067470d1368',
                'fde898305d50f13fbf7849ac9a38f3220d770f65345e82222ca747a4d301fce7',
                '2653709ea418207650715043ca28602b0f61972034afe82f976e3650b8a6db50'),
            'discuss.py': (
                'a5b44e041a6689107cb9816c0015d6aaa808ea4e40c6b862339e2d9f0d1036ee',
                'ff0684ddd06632468514b99d635cb9ebc20df1331fba2921f0b76326fbf4c2ca')
        }.items():
            for checksum in checksums:
                with self.subTest(name=filename,digest=checksum):
                    self.assertIn(checksum,cleanup.EARLIER[filename])

    def test_full_upgrade_replaces_known_python_clients_before_the_descriptor(self):
        self.helpers()
        self.path.write_text(ORIGINAL)
        fixtures={name:'historical '+name for name in cleanup.CONNECTOR if name != cleanup.DESCRIPTOR}
        for name,text in fixtures.items():
            self.path.with_name(name).write_text(text)
        changes=[]
        replace=setup_project.replace_rule
        def track(path,old,new):
            changes.append(path.name)
            replace(path,old,new)
        with patch.dict(cleanup.EARLIER,{k:{setup_project.digest(v)} for k,v in fixtures.items()}), \
                patch.object(setup_project,'replace_rule',side_effect=track):
            self.assertTrue(cleanup.clean_preset(self.home))
        self.assertEqual((changes[0],changes[-1]),(cleanup.ENTRY,cleanup.DESCRIPTOR))
        for name in cleanup.CONNECTOR:
            self.assertEqual(self.path.with_name(name).read_bytes(),(cleanup.SOURCE/name).read_bytes())

    def test_linked_files_directories_and_nonwritable_copies_remain_untouched(self):
        self.path.parent.mkdir(parents=True)
        target = self.home / self.path.name
        target.write_text(ORIGINAL)
        self.path.symlink_to(target)
        self.assertFalse(cleanup.clean_preset(self.home))
        self.assertTrue(self.path.is_symlink())
        self.path.unlink()
        os.link(target, self.path)
        self.assertFalse(cleanup.clean_preset(self.home))
        self.assertTrue(self.path.samefile(target))
        self.path.unlink()
        self.path.parent.rmdir()
        self.path.parent.symlink_to(self.home)
        self.assertFalse(cleanup.clean_preset(self.home))
        self.assertEqual(target.read_text(), ORIGINAL)
        self.path.parent.unlink()
        self.path.parent.mkdir()
        target.rename(self.path)
        self.path.chmod(0o400)
        self.assertFalse(cleanup.clean_preset(self.home))
        self.assertEqual(self.path.read_text(), ORIGINAL)

    def test_concurrent_edit_is_not_overwritten(self):
        self.helpers()
        self.path.write_text(ORIGINAL)
        replace = setup_project.replace_rule

        def change_first(path, old, new):
            path.write_text('edited while checking')
            replace(path, old, new)

        with patch.object(setup_project, 'replace_rule', side_effect=change_first):
            self.assertFalse(cleanup.clean_preset(self.home))
        self.assertEqual(self.path.read_text(), 'edited while checking')


if __name__ == '__main__':
    unittest.main()
