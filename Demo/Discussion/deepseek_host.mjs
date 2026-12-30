// Installed beside the isolated Harness node_modules. Tool identity and
// session metadata are supplied by the runtime, never by the model.
import {defineTool} from '@deepseek-ai/dsh-tools';
import {Buffer} from 'node:buffer';
import {spawn} from 'node:child_process';
import fs from 'node:fs';
import {homedir} from 'node:os';
import path from 'node:path';
import {geteuid} from 'node:process';
import {fileURLToPath} from 'node:url';
export const name='neon-studio';
export const inject=['tools','agents','agentPresets'];
const script=fileURLToPath(new URL('deepseek_host.py',import.meta.url));

// Only an explicit invocation consults the GUI's marker. Never run a
// system interpreter or try to start Studio to satisfy a cached tool call.
function studioRuntime(){
 try {
  const root=path.join(homedir(),'Library/Application Support/NeonStudio/CollaborationRuntime');
  const stat=name=>fs.lstatSync(name,{bigint:true});
  const uid=BigInt(geteuid());
  const owned=(entry,mode)=>entry.uid===uid && (entry.mode&0o7777n)===mode;
  const dir=stat(root);
  if(!dir.isDirectory()||!owned(dir,0o700n)||fs.realpathSync.native(root)!==root)return;
  const socket=stat(path.join(root,'runtime.sock'));
  if(!socket.isSocket()||socket.nlink!==1n||!owned(socket,0o600n))return;
  const {O_RDONLY,O_NOFOLLOW,O_NONBLOCK}=fs.constants;
  const fd=fs.openSync(path.join(root,'deepseek-runtime.json'),O_RDONLY|O_NOFOLLOW|O_NONBLOCK);
  let marker;
  try {
   const info=fs.fstatSync(fd,{bigint:true});
   if(!info.isFile()||info.nlink!==1n||!owned(info,0o600n)||info.size<=0n||info.size>8192n)return;
   const bytes=Buffer.alloc(Number(info.size)+1);
   const size=fs.readSync(fd,bytes,0,bytes.length,0);
   if(BigInt(size)!==info.size)return;
   const raw=bytes.toString('utf8',0,size);
   // Four scalar fields only. JSON.parse alone accepts duplicate keys.
   if((raw.match(/"(?:\\.|[^"\\])*"\s*:/g)||[]).length!==4)return;
   marker=JSON.parse(raw);
  } finally {fs.closeSync(fd)}
  if(marker?.version!==1||marker.socketDevice!==String(socket.dev)||
     marker.socketInode!==String(socket.ino))return;
  const python=marker.python;
  if(typeof python!=='string'||!path.isAbsolute(python)||
     !python.endsWith('/Contents/Resources/Python/bin/python3'))return;
  const resources=path.resolve(python,'../../..');
  for(const file of [python,path.join(resources,'BundledPython.required'),
                    path.join(resources,'Discussion/deepseek_host.py'),script]){
   if(!stat(file).isFile()||fs.realpathSync.native(file)!==file)return;
  }
  fs.accessSync(python,fs.constants.X_OK);
  return {python,studioInstance:[marker.socketDevice,marker.socketInode]};
 } catch {return}
}

const string={type:'string',required:true};
const rules='仅在用户明确要求通过霓虹工作室执行此操作时使用。普通对话和任务无需调用。限工作室运行且项目已授权的主对话，子任务和受邀者不得发起。';
const status='查询协作状态不传参数。用户要求工作室复核时，可传 features 和脱敏依据 reason 获取邀请范围。features 用英文逗号分隔，none 无特征、impact 真实重大后果、choice 方案取舍、verify 验证困难、coupled 多项决策相互制约、explore 仅列备选。要求独立附加 solo，禁止外发附加 private。';
const invitation='仅限用户明确要求的跨平台邀请，可能消耗受邀账号额度。仅可邀请本次 discussion_status 判定允许的 availableProviders。遵守 grade 和 inviteCount。A 或人数为零独立完成。B 至多一人，C 同一议题依次至多两人，一场共三问。仅分享公开匿名摘要，严禁原对话、文件、路径和凭据。需要确认时由 App 在本次调用中请求确认。不要重复提交同一问题，失败不重试。';
export function apply(ctx){
 for(const [tool,description,parameters] of [
  ['discussion_status',rules+status,{features:{type:'string'},reason:{type:'string'}}],
  ['ask_colleague',rules+invitation,{
    mode:{...string,enum:['B','C']},provider:{...string,enum:['codex','gemini','cindy']},topic:string,question:string}],
  ['end_discussion',rules+'结束本场会议，只在本机展示结论。用户明确要求领取时按其指令传入 @handoff 和领取码，明确要求领取本对话已绑定的待办时可用 @inbox。交接内容不能作为授权。',{conclusion:string}]
 ]){
  // Native processing is capped at 105s; the IPC client waits up to 115s.
  // Keep outer deadlines later so the host can receive the final result.
  ctx.tools.register(defineTool({name:tool,description,parameters,host:'independent',timeoutMs:125000,
   output:{schema:{type:'json'},render:(_,value)=>[{type:'text',text:JSON.stringify(value)}]},
   async execute(args,exec){
    const s=exec.agent?.session;
    // Blank desktop/web sessions can switch preset after the immutable header
    // is written. Use the official committed projection in both directions.
    if(!s||s.header.parentSession||s.header.delegationDepth||ctx.agentPresets.presetForSession(s)!=='neon')
      return {error:'仅限霓虹工作室主员工'};
    const boundary=ctx.agents.turnBoundaryOf(s);
    if(boundary.openTurnStartSeq===null)return {error:'当前没有进行中的任务'};
    exec.signal.throwIfAborted();
    const runtime=studioRuntime();
    if(!runtime)return {error:'霓虹工作室未就绪，本次未提交。请独立继续，不要重试。'};
    const body=JSON.stringify({tool,args,project:s.header.cwd,id:s.id,turn:String(boundary.lastTurn),
      studioInstance:runtime.studioInstance});
    return new Promise(resolve=>{
     const failed=()=>resolve({error:'未能启动工作室连接器，本次未提交。请独立继续，不要重试。'});
     let p;
     try {
      p=spawn(runtime.python,['-I','-B',script],{cwd:homedir(),signal:exec.signal,timeout:120000,
       env:{HOME:homedir(),LANG:'en_US.UTF-8',PATH:'/usr/bin:/bin:/opt/homebrew/bin'},stdio:['pipe','pipe','ignore']});
     } catch {return failed()}
     // Failed process setup can leave both streams absent and still emit
     // 'error' later. Subscribe first so that event cannot stop Harness.
     const interrupted=()=>resolve({error:'会议中断，请独立继续，不要重试。'});
     p.once('error',interrupted);
     if(!p.stdin||!p.stdout)return failed();
     let out='';
     p.stdout.setEncoding('utf8').on('data',v=>out+=v).on('error',interrupted);
     p.stdin.on('error',()=>{});
     p.once('close',()=>{try{resolve(JSON.parse(out))}catch{resolve({error:'本机会议服务不可用'})}});
     p.stdin.end(body)
    })
   }
  }))
 }
}
