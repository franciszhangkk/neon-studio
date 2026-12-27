// Installed beside the isolated Harness node_modules. Tool identity and
// session metadata are supplied by the runtime, never by the model.
import {defineTool} from '@deepseek-ai/dsh-tools';
import {spawn} from 'node:child_process';
import {homedir} from 'node:os';
import {fileURLToPath} from 'node:url';
export const name='neon-studio';
export const inject=['tools','agents','agentPresets'];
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
    return new Promise(resolve=>{
     const p=spawn('/usr/bin/python3',['-I','-B',script],{cwd:homedir(),signal:exec.signal,timeout:120000,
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
