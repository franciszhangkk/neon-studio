'use strict';
const assert=require('node:assert/strict');
const {fixture,flush}=require('./HandoffSummaryTests.js');
const project='0123456789abcdef01234567';
const permissions=f=>f.sent.filter(m=>m.action==='setManualProjectAccess');
const work=f=>f.sent.filter(m=>/^start(Codex|Cindy|DeepSeek|Antigravity)$/.test(m.action)||m.action==='handoff'&&m.value==='put');
const setAccess=(f,allowed)=>{
 f.live.projectAccess=[{studio:project,active:allowed}];f.handoff.sync(true)
};

async function grantAndRevokePreserveDraft(){
 const f=fixture({project});
 // An enabled automatic meeting policy must not grant manual actions.
 f.live.projectAccess=[];
 await f.start();
 f.edit('fileNote','继续核对这份交付');f.edit('fileText','用户手写且尚未发送的资料');
 f.handoff.act('pickRecipient','new:cindy');
 assert.match(f.html('fileManualAccess'),/未允许/);
 assert.match(f.html('fileManualAccess'),/允许此项目手动交接与派工/);
 assert.match(f.html('fileHint'),/开启自动邀请不会授予此许可/);
 assert.doesNotMatch(f.html('fileActions'),/data-do="handoffPut"/);
 assert.equal(f.controls.get('#fileActions').launch,null);
 assert.equal(f.button('handoffSummarize').disabled,true);
 f.handoff.act('handoffAllowManual',project);
 assert.deepEqual(JSON.parse(permissions(f)[0].value),{studio:project,allowed:true});
 assert.equal(work(f).length,0);
 assert.match(f.html('fileManualAccess'),/未允许/,'Grant awaits native confirmation and a fresh feed');
 assert.equal(f.value('fileNote'),'继续核对这份交付');
 assert.equal(f.value('fileText'),'用户手写且尚未发送的资料');
 // Native cancellation (unchanged feed) does not discard the draft or grant.
 f.handoff.sync(true);
 assert.equal(f.controls.get('#fileActions').launch,null);
 assert.equal(f.value('fileText'),'用户手写且尚未发送的资料');
 setAccess(f,true);
 assert.match(f.html('fileManualAccess'),/已允许/);
 assert.match(f.html('fileManualAccess'),/撤销本项目许可/);
 assert.equal(f.controls.get('#fileActions').launch.disabled,false);
 assert.equal(work(f).length,0,'Grant must never submit the prepared task');
 assert.equal(f.button('handoffSummarize').disabled,false);
 f.live.discussionStatus.collaboration.busy=true;f.handoff.sync(true);
 assert.equal(f.controls.get('#fileActions').launch.disabled,true);
 assert.equal(f.button('handoffSummarize').disabled,true);
 f.handoff.act('handoffPut');f.handoff.act('handoffSummarize');
 assert.equal(work(f).length,0,'Permission confirmation excludes work submission');
 f.live.discussionStatus.collaboration.busy=false;f.handoff.sync(true);
 f.handoff.act('handoffRevokeManual',project);
 assert.deepEqual(JSON.parse(permissions(f).at(-1).value),{studio:project,allowed:false});
 setAccess(f,false);
 assert.equal(f.controls.get('#fileActions').launch,null);
 assert.doesNotMatch(f.html('fileActions'),/data-do="handoffPut"/);
 assert.equal(f.button('handoffSummarize').disabled,true);
 assert.equal(f.value('fileNote'),'继续核对这份交付');
 assert.equal(f.value('fileText'),'用户手写且尚未发送的资料');
 f.handoff.act('handoffPut');
 assert.equal(work(f).length,0,'Revocation blocks direct handoff submission');
 setAccess(f,true);
 assert.equal(work(f).length,0);
 // Only the explicit launch click may ask native to confirm one task.
 f.controls.get('#fileActions').launch.click();
 assert.equal(work(f).length,1);assert.equal(work(f)[0].action,'startCindy');
 assert.match(work(f)[0].text,/继续核对这份交付/);
 assert.match(work(f)[0].text,/用户手写且尚未发送的资料/);
 assert.equal(f.button('handoffRevokeManual',project).disabled,true);
}

async function pickupRequiresAnExplicitAction(){
 for(const recipient of ['receiver','new:codex']){
   const f=fixture({project}),ticket='a'.repeat(32);
   const slip={hidden:true,replaceChildren(){this.innerHTML=''}},lookup=f.context.$;
   f.context.$=key=>key==='#handoffSlip'?slip:lookup(key);
   await f.start();
   f.handoff.act('pickRecipient',recipient);
   assert.match(f.html('fileHint'),/领取指令/);
   f.handoff.act('handoffPut');
   f.reply(f.messages('put').at(-1),{ok:true,ticket});await flush();
   assert.equal(slip.hidden,false);
   assert.match(slip.innerHTML,/复制领取指令/);
   assert.equal(f.messages('ticket').length,0);
   assert.equal(f.messages('claim').length,0);
   f.handoff.act('handoffTicket',ticket);
   assert.equal(f.messages('ticket')[0].ticket,ticket);
   assert.equal(f.messages('claim').length,0);
 }
}

async function archiveStatusAndGuards(){
 const f=fixture({project});f.live.projectAccess=[];
 f.handoff.act('filesRoom',project);await flush();
 assert.match(f.html('fileManualAccess'),/允许此项目手动交接与派工/);
 f.handoff.act('handoffAllowManual','a'.repeat(24));
 assert.equal(permissions(f).length,0,'A stale control cannot grant a different project');
 f.live.discussionStatus.collaboration.busy=true;f.handoff.sync(true);
 assert.equal(f.button('handoffAllowManual',project).disabled,true);
 f.handoff.act('handoffAllowManual',project);assert.equal(permissions(f).length,0);
 f.live.discussionStatus.collaboration.busy=false;f.handoff.sync(true);
 f.handoff.act('handoffAllowManual',project);assert.equal(permissions(f).length,1);
 setAccess(f,true);
 assert.match(f.html('fileManualAccess'),/撤销本项目许可/,'Archive permission must refresh without reopening');
 f.handoff.act('handoffAllowManual',project);assert.equal(permissions(f).length,1,'Duplicate grant is ignored');
 f.handoff.act('handoffRevokeManual',project);assert.equal(permissions(f).length,2);
 setAccess(f,false);
 assert.match(f.html('fileManualAccess'),/未允许/);
 assert.equal(work(f).length,0);
 const oldPost=f.context.bridge.postMessage;
 f.context.bridge.postMessage=()=>{throw Error('disconnected')};
 f.handoff.act('handoffAllowManual',project);
 assert.match(f.toasts.at(-1),/手动许可未更改/);assert.match(f.html('fileManualAccess'),/未允许/);
 f.context.bridge.postMessage=oldPost;
 // A project can be managed before its first completed delivery.
 f.live.book.parcels=[];f.handoff.act('filesRoom',project);
 assert.match(f.html('fileManualAccess'),/允许此项目手动交接与派工/);
 f.handoff.act('filesRoom','');assert.equal(f.html('fileManualAccess'),'');
 f.handoff.act('handoffAllowManual',project);assert.equal(permissions(f).length,2);
 const demo=fixture({project,simulation:true});await demo.start();
 assert.equal(demo.html('fileManualAccess'),'');
 demo.handoff.act('handoffAllowManual',project);demo.handoff.act('handoffRevokeManual',project);
 assert.equal(demo.sent.length,0,'Demonstrations must never change real permissions');
}

(async()=>{
 await grantAndRevokePreserveDraft();await archiveStatusAndGuards();await pickupRequiresAnExplicitAction();
 console.log('PASS manual project access UI · explicit native grant/revoke, preserved drafts, fresh archive status, no automatic dispatch and simulation isolation')
})().catch(error=>{console.error(error);process.exitCode=1});
