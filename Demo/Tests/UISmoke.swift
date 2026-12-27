import AppKit
import WebKit

// A separate test-only executable exercises the same WebKit bridge with an in-memory ledger.
@MainActor func runSmokeTest(_ web:WKWebView) {
    // The smoke window drives its own replay. Keep physical mouse events from
    // moving the tutorial to another step during the screenshot sequence.
    web.configuration.userContentController.addUserScript(WKUserScript(source:"""
      for (const type of ['click','pointerdown','pointerup','keydown','dblclick','wheel']) {
        window.addEventListener(type,e=>{if(e.isTrusted)e.stopImmediatePropagation()},true)
      }
      // An obscured WKWebView suspends animation frames. Drive the same
      // renderer on a predictable test clock even if another app is in front.
      (()=>{
        const frames=new Map();
        let time=0,id=0;
        Object.defineProperty(document,'hidden',{get:()=>false});
        window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id};
        window.cancelAnimationFrame=k=>frames.delete(k);
        window.stepReplay=ms=>{
          const count=Math.max(1,Math.ceil(ms/125));
          for(let i=0;i<count;i++){
            const batch=[...frames.values()];frames.clear();
            time+=ms/count;
            for(const fn of batch)fn(time)
          }
        }
      })();
      """,injectionTime:.atDocumentStart,forMainFrameOnly:true))
    let out = URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent(".build")
    Task { @MainActor in
        func run(_ js:String) async throws {
            let result = try await web.evaluateJavaScript(js)
            print(js.prefix(31),String(describing:result).prefix(125))
        }
        var replay=false
        func wait(_ ms:UInt64) async throws {
            if replay { _ = try await web.evaluateJavaScript("window.stepReplay(\(ms))") }
            try await Task.sleep(nanoseconds:(replay ? min(ms,350) : ms)*1000000)
        }
        @MainActor func snap(_ name:String) async throws {
            let cfg = WKSnapshotConfiguration()
            cfg.snapshotWidth = NSNumber(value: web.bounds.width / (web.window?.backingScaleFactor ?? 1))
            let shot = try await web.takeSnapshot(configuration:cfg)
            guard let t=shot.tiffRepresentation,let png=NSBitmapImageRep(data:t)?.representation(using:.png,properties:[:]) else { throw CocoaError(.fileWriteUnknown) }
            try png.write(to:out.appendingPathComponent(name + ".png"))
        }
        do {
            try await wait(3600)
            let loaded=try await web.callAsyncJavaScript("return await window.crewReady",arguments:[:],contentWorld:.page)
            guard loaded as? Bool == true else {throw CocoaError(.fileReadCorruptFile)}
            if CommandLine.arguments.contains("--approvals") {
                try await run("""
                    window.StudioOnboarding?.close();
                    window.approvalSmokeMessages=[];
                    const realPost=bridge.postMessage;
                    bridge.postMessage=message=>approvalSmokeMessages.push(message);
                    if(bridge.postMessage===realPost)throw Error('Approval bridge isolation failed');
                    window.approvalSmokeFixture=(source='codex',number=1)=>{
                      const id=source==='codex'?'approval-smoke-codex':'deepseek:approval-smoke';
                      const details='目录：/tmp/approval-preview/'+('long-folder-'.repeat(25))+
                        '\\n操作：printf \\"审批界面演示，未执行\\"\\n文件：<preview>.txt & sample.txt\\n审批范围：仅本次操作\\n结束标记：完整详情已显示';
                      const approval={approvalId:'smoke-'+number,dispatchId:'smoke-dispatch-'+source,
                        threadId:id,turnId:'1',kind:'command',title:source==='codex'?'执行预览命令':'请求工具权限',
                        details,state:'pending',canAllow:true,allowLabel:'允许本次'};
                      const row={id,turn:'1',parent:'',studio:'approval-preview',source,state:'waiting',
                        waitingKind:'approval',at:Date.now()/1000,start:Date.now()/1000,step:'等待你审批',log:[],approvals:[approval]};
                      studioFeed({rows:[row],book:{...blank(),recent:['approval-preview'],themes:{'approval-preview':0}},
                        online:[source],names:{'approval-preview':'审批界面预览'},prefs:{quick:true}});
                      act('person',id+'/1');
                      return {row,approval}
                    };
                    window.approvalSmokeCheck=()=>{
                      const p=document.getElementById('panel'),detail=p.querySelector('.approvalDetails');
                      const buttons=[...p.querySelectorAll('.approvalTools button')],r=p.getBoundingClientRect();
                      if(!detail||buttons.length!==2||p.scrollWidth>p.clientWidth+1||detail.scrollWidth>detail.clientWidth+1||
                        !detail.textContent.endsWith('完整详情已显示')||detail.querySelector('preview')||
                        buttons.some(b=>b.getBoundingClientRect().right>r.right+1))throw Error('Approval layout overflow');
                      if(p.querySelector('[data-do=openRequest]'))throw Error('Owned approval jumps out');
                    };
                    window.approvalSmokeCurrent=approvalSmokeFixture();
                    approvalSmokeCheck();
                    """)
                try await wait(250)
                try await snap("approvals-codex")
                try await run("""
                    const before=approvalSmokeMessages.filter(m=>m.action==='decideApproval').length;
                    const button=document.querySelector('#panel [data-do=allowApproval]');
                    button.click();button.click();
                    const decisions=approvalSmokeMessages.filter(m=>m.action==='decideApproval');
                    if(decisions.length!==before+1||decisions.at(-1).decision!=='allow')throw Error('Approval duplicate or wrong decision');
                    studioApprovalResult(approvalSmokeCurrent.approval.dispatchId,approvalSmokeCurrent.approval.approvalId,'allowed');
                    if(!document.getElementById('panel').textContent.includes('允许决定已提交'))throw Error('Missing approval receipt');
                    window.approvalSmokeCurrent=approvalSmokeFixture('deepseek',2);
                    approvalSmokeCheck();
                    """)
                try await snap("approvals-deepseek")
                web.window?.setContentSize(NSSize(width:980,height:680))
                try await wait(300)
                try await run("approvalSmokeCheck();document.getElementById('panel').scrollTop=0;void 0")
                try await snap("approvals-narrow")
                try await run("""
                    document.querySelector('#panel [data-do=denyApproval]').click();
                    const last=approvalSmokeMessages.filter(m=>m.action==='decideApproval').at(-1);
                    if(last.decision!=='deny'||last.value!=='deepseek:approval-smoke/1')throw Error('Wrong denial route');
                    studioApprovalResult(approvalSmokeCurrent.approval.dispatchId,approvalSmokeCurrent.approval.approvalId,'denied');
                    if(!document.getElementById('panel').textContent.includes('拒绝决定已提交'))throw Error('Missing denial receipt');
                    if(approvalSmokeMessages.some(m=>m.action==='openRequest'||m.action.startsWith('start')))throw Error('Unexpected external action');
                    """)
                print("PASS isolated Codex/DeepSeek approval cards, complete wrapped details, narrow layout, allow/deny and duplicate guard")
                exit(0)
            }
            if CommandLine.arguments.contains("--zones") {
                _ = try await web.callAsyncJavaScript("""
                    const check=(ok,label)=>{if(!ok)throw Error(label)};
                    const waitFor=async fn=>{
                      for(let i=0;i<80;i++){
                        if(fn())return;
                        await new Promise(resolve=>setTimeout(resolve,25))
                      }
                      throw Error('Missing native update '+fn)
                    };
                    const click=selector=>{
                      const button=document.querySelector(selector);
                      check(button&&!button.disabled,selector);
                      button.click()
                    };
                    const room=()=>plan.rooms.find(r=>r.id==='play');
                    check(bridge&&!sim&&live.book.credits===20&&plan.zoneCount===4,'isolated fixture');
                    act('studio','play');
                    click('#panel [data-do=quote]');
                    click('#panel [data-do=confirmDesks]');
                    await waitFor(()=>live.book.desks.play===8&&room().span===2);
                    check(plan.zoneCount===4&&plan.rooms.length===3&&live.book.credits===0,'paid unlock');
                    act('studio','play');
                    click('#panel [data-do=selectDesks]:enabled');
                    await waitFor(()=>room().span===1&&plan.rooms.length===4);
                    check(live.book.deskSelection.play===4&&live.book.desks.play===8,'preserved limit');
                    check(!document.querySelector('#panel [data-do=quote]'),'free restore before next purchase');
                    click('#panel [data-do=selectDesks]:enabled');
                    await waitFor(()=>room().span===2&&plan.rooms.length===3);
                    check(live.book.credits===0&&!live.book.deskSelection.play,'zero-credit restore');
                    act('zoneDemo');
                    click('#panel [data-do=selectDesks]:enabled');
                    check(plan.shared.length===2&&plan.zoneCount===4,'shrink while busy');
                    click('#panel [data-do=selectDesks]:enabled');
                    check(!plan.shared.length,'return to project');
                    act('close');
                    click('#tutorial [data-do=zonePeak]');
                    check(plan.overflow===2&&plan.zoneCount===6,'six active zones');
                    click('#tutorial [data-do=zonePeak]');
                    check(!plan.overflow&&plan.zoneCount===4&&sim.book.credits===20,'release temporary zones');
                    check(live.book.credits===0&&live.book.desks.play===8,'isolated demo');
                    """, arguments:[:],contentWorld:.page)
                print("PASS native purchase, free zone selection at zero credits, shared seats and 4 → 6 → 4")
                exit(0)
            }
            if CommandLine.arguments.contains("--roster") {
                try await run("""
                    window.StudioOnboarding?.close();
                    act('settings');
                    document.querySelector('#panel [data-do=roster]').click();
                    const cards=[...document.querySelectorAll('#panel canvas[data-team]')];
                    const panelEl=document.getElementById('panel');
                    if(cards.length!==4||panelEl.scrollWidth>panelEl.clientWidth+1||panelEl.querySelector('img')||
                       document.elementFromPoint(innerWidth/2,innerHeight/2)?.closest('#panel')!==panelEl)
                      throw Error('Unexpected roster layout');
                    for(const id of Object.keys(platforms)){
                      const card=cards.find(c=>c.dataset.team===id);
                      const labels=[platforms[id].title,platforms[id].role,...breakCast[id].map(([name])=>name)];
                      if(!card||card.width!==1430||card.height!==494||card.clientWidth!==cards[0].clientWidth||
                        !labels.every(name=>card.getAttribute('aria-label').includes(name)))throw Error(id+' roster');
                    }
                    """)
                try await snap("roster-top")
                try await run("document.getElementById('panel').scrollTop=10000;void 0")
                try await snap("roster-bottom")
                // Scale the four live canvases together for a standalone review sheet.
                guard let b=try await web.evaluateJavaScript("""
                    (()=>{
                      const p=document.getElementById('panel'),cards=[...p.querySelectorAll('canvas[data-team]')];
                      const sheet=document.createElement('div');
                      sheet.style.width=Math.floor((p.clientHeight-100)*1430/(4*494+3*20))+'px';
                      sheet.style.margin='0 auto';
                      cards.forEach((c,i)=>{c.style.margin='0';if(i)c.style.marginTop='1.3986%';sheet.appendChild(c)});
                      p.replaceChildren(sheet);
                      const r=sheet.getBoundingClientRect();return [r.x,r.y,r.width,r.height]
                    })()
                    """) as? [NSNumber] else {throw CocoaError(.fileReadCorruptFile)}
                let cfg=WKSnapshotConfiguration()
                cfg.rect=CGRect(x:b[0].doubleValue,y:b[1].doubleValue,width:b[2].doubleValue,height:b[3].doubleValue)
                cfg.snapshotWidth=NSNumber(value:1430/(web.window?.backingScaleFactor ?? 1))
                let shot=try await web.takeSnapshot(configuration:cfg)
                guard let t=shot.tiffRepresentation,let png=NSBitmapImageRep(data:t)?.representation(using:.png,properties:[:]) else {throw CocoaError(.fileReadCorruptFile)}
                try png.write(to:out.appendingPathComponent("team-portraits.png"))
                print("PASS four team portraits, supervisor and employee labels, gallery width")
                exit(0)
            }
            if CommandLine.arguments.contains("--deepseek") {
                guard let b=try await web.evaluateJavaScript("""
                  (()=>{act('roster');const r=document.getElementById('deepseekTeam').getBoundingClientRect();return [r.x,r.y,r.width,r.height]})()
                  """) as? [NSNumber] else {throw CocoaError(.fileReadCorruptFile)}
                let cfg=WKSnapshotConfiguration()
                cfg.rect=CGRect(x:b[0].doubleValue,y:b[1].doubleValue,width:b[2].doubleValue,height:b[3].doubleValue)
                cfg.snapshotWidth=NSNumber(value:1430/(web.window?.backingScaleFactor ?? 1))
                let shot=try await web.takeSnapshot(configuration:cfg)
                guard let t=shot.tiffRepresentation,let png=NSBitmapImageRep(data:t)?.representation(using:.png,properties:[:]) else {throw CocoaError(.fileReadCorruptFile)}
                try png.write(to:out.appendingPathComponent("DeepSeek.png"))
                try await run("startDiscussionDemo('deepseek');nextSpeech();clearTimeout(replayTimer);window.stepReplay(3800);if(plan.meetings[0].team[1].source!=='deepseek')throw Error('DeepSeek seat');")
                try await wait(400)
                try await snap("DeepSeekMeeting")
                exit(0)
            }
            if CommandLine.arguments.contains("--usage") || CommandLine.arguments.contains("--usage-live") {
                try await usageSmoke(web,live:CommandLine.arguments.contains("--usage-live"))
                exit(0)
            }
            if CommandLine.arguments.contains("--one") { try await oneSmoke(web);try await returnBridgeSmoke(web);exit(0) }
            if CommandLine.arguments.contains("--markdown") { try await markdownSmoke(web);exit(0) }
            if CommandLine.arguments.contains("--pictures") { try await pictureSmoke(web);exit(0) }
            if CommandLine.arguments.contains("--videos") { try await videoSmoke(web);exit(0) }
            if CommandLine.arguments.contains("--cindy-models") {
                // Real catalogue, read only. Never create a Cindy task or change a preference.
                let result=try await web.callAsyncJavaScript("""
                    act('meetings');act('meetingModels');
                    document.querySelector('[data-do=cindyModels]').click();
                    for(let n=0;n<320&&cindyRequest;n++)await new Promise(r=>setTimeout(r,100));
                    if(cindyRequest||!cindyPicker.models.length||cindyPicker.error)
                      throw Error('No Cindy catalogue');
                    const p=cindyPicker, q=$('#cindySearch'), el=$('#panel');
                    const current=p.models.find(m=>m.key===p.activeKey);
                    const visible=current||p.models.find(m=>m.visible)||p.models[0];
                    q.value=visible.id;q.dispatchEvent(new Event('input',{bubbles:true}));
                    if(!$('#cindyResults .cmCard')||current&&!$('#cindyResults .cmSelected'))
                       throw Error('Search or current choice missing');
                    if(el.scrollWidth>el.clientWidth+1)throw Error('Model panel overflow');
                    if(p.native&&!document.querySelector('[data-do=cindyPick]'))throw Error('Native picker missing');
                    window.stepReplay(500);
                    return [p.models.length,p.partial,p.native,!!current];
                    """,arguments:[:],contentWorld:.page)
                try await snap("cindy-models")
                print("PASS Cindy catalogue, search and active selection",result ?? "")
                exit(0)
            }
            if CommandLine.arguments.contains("--gemini-models") {
                let result = try await web.callAsyncJavaScript("""
                    async function settle(){
                      for(let n=0;n<250&&geminiPicker.busy;n++)await new Promise(r=>setTimeout(r,100));
                      if(geminiPicker.busy||geminiPicker.error||!geminiPicker.models.length)
                        throw Error('No verified catalogue: '+geminiPicker.error);
                    }
                    function choice(id){
                      return [...document.querySelectorAll('.gmChoice')].find(b=>b.dataset.key===id)
                    }
                    act('meetings');act('meetingModels');
                    document.querySelector('.geminiLink').click();
                    await settle();
                    const g=geminiPicker;
                    if(document.querySelectorAll('.gmChoice').length!==g.models.length+1||
                       !choice('').matches('[aria-pressed=true]'))throw Error('Invalid automatic state');
                    const chosen=g.models.find(m=>m!==g.automatic)||g.automatic;
                    choice(chosen).click();await settle();
                    if(live.discussionStatus.geminiModel!==chosen)throw Error('Selection not delivered');
                    document.querySelector('.gmTools [data-do=meetingModels]').click();
                    document.querySelector('.geminiLink').click();await settle();
                    if(!choice(chosen).matches('[aria-pressed=true]'))throw Error('Saved preference lost');
                    if($('#panel').scrollWidth>$('#panel').clientWidth)throw Error('Picker overflow');
                    choice('').click();await settle();
                    if(live.discussionStatus.geminiModel!==''||!choice('').matches('[aria-pressed=true]'))
                      throw Error('Automatic reset failed');
                    $('#toast').hidden=true;
                    window.stepReplay(500);
                    return [g.models.length,g.automatic];
                    """,arguments:[:],contentWorld:.page)
                try await snap("gemini-models")
                print("PASS Gemini picker, save, reload and reset",result ?? "")
                exit(0)
            }
            if CommandLine.arguments.contains("--leisure") { try await leisureSmoke(web);exit(0) }
            if CommandLine.arguments.contains("--meeting") { try await meetingSmoke(web);exit(0) }
            try await run("document.querySelector('#connection').textContent")
            if CommandLine.arguments.contains("--cindy-bridge") {
                // Validate the actual installation, then disconnect the test window from live
                // updates before driving its renderer with a temporary Cindy database.
                try await run("""
                  act('sources');
                  if(!live.cindyBridge||!live.online.includes('cindy')||
                     !document.querySelector('#panel .source[data-source=cindy] .green')?.textContent.includes('审批提醒已接入')||
                     document.querySelector('[data-do=cindySetup]'))throw Error('No live Cindy heartbeat');
                  act('close');window.testFeed=studioFeed;window.studioFeed=()=>{};true
                """)
                let fixture=try CindyTests.test()
                var book=StudioBook()
                func payload(_ records:[WorkRow]) -> [String:Any] {
                    let rows=StudioFloor.normalize(records,source:"cindy")
                    _=book.prepare(rows,legacy:"test")
                    book.observe(rows)
                    precondition(book.credits==0 && book.parcels.isEmpty)
                    let visible=StudioFloor.visible(rows,since:Date().timeIntervalSince1970,parcels:book.parcels)
                    return ["rows":visible,"book":book.json,"online":["cindy"],"cindyBridge":true,
                            "prefs":["quick":false,"cute":true],"names":[visible.first!["studio"] as! String:"模拟项目"]]
                }
                let waiting=payload(fixture.waiting),resumed=payload(fixture.resumed)
                _=try await web.callAsyncJavaScript("""
                  testFeed({...resumed,cindyBridge:false});
                  if(!document.querySelector('#connection').textContent.includes('审批离线'))throw Error('Offline cue');
                  const draw=window.drawCrew;
                  window.drawCrew=function(...args){
                    if(args[0].canvas.id==='map'&&args[9]==='cindy'&&!args[10])window.employeePose=args[5];
                    return draw(...args)
                  };
                  window.waitFeed=waiting;window.resumeFeed=resumed;
                  testFeed(waiting);act('locate',focus.studio);
                  document.querySelector('#toast').hidden=true;
                """,arguments:["waiting":waiting,"resumed":resumed],contentWorld:.page)
                replay=true
                try await wait(250)
                try await run("""
                  if(window.employeePose!=='wait'||!document.querySelector('.label.alert:not([hidden])')?.textContent.includes('待审批')
                     ||!document.querySelector('#headline').textContent.includes('待审批'))throw Error('No Cindy hand');
                """)
                // Let any previously visible supervisors exit before capturing a fixture-only preview.
                try await wait(13500)
                try await snap("cindy-hand")
                try await run("""
                  act('focus');
                  if(!document.querySelector('#panel [data-do=openRequest]')?.textContent.includes('去 Cindy 审批'))throw Error('Missing approval link');
                  act('close');window.employeePose=null;testFeed(resumeFeed);
                """)
                try await wait(250)
                try await run("""
                  if(!(window.employeePose==='sit'||WorkArt.poses.has(window.employeePose))||document.querySelector('.label.alert:not([hidden])'))throw Error('Hand still raised');
                  const row=waitFeed.rows[0],item={...row,key:row.id+'/'+row.turn,read:false,state:'done'};
                  const book={...waitFeed.book,parcels:[item]};
                  testFeed({...waitFeed,book,rows:[item]});act('letter',item.key);
                  testFeed({...waitFeed,book});
                  if(panel!=='person'||deliveries.length||!document.querySelector('#panel [data-do=openRequest]')?.textContent.includes('审批'))throw Error('Plan review hidden by receipt');
                  act('close');act('replay');testFeed(waitFeed);
                  if(!document.querySelector('#notice').textContent.includes('Cindy 等你审批'))throw Error('Missed during replay');
                  testFeed(resumeFeed);
                  if(document.querySelector('#notice').textContent)throw Error('Replay warning stuck');
                """)
                print("PASS live Cindy heartbeat, fixture approval to WebKit, hand, jump button, resume, replay notice")
                exit(0)
            }
            try await run("if (!ready || !live.rows.length) throw Error('No live rows'); [people.length,people.filter(busy).length]")
            try await run("if(people.filter(busy).some(p=>p.style!==live.book.looks[p.id]))throw Error('live identity missing');")
            try await run("act('person',people.find(p=>!p.parent&&p.source==='codex'&&busy(p)).key); if (panel!=='person') throw Error('No live detail');")
            try await wait(700)
            try await run("if (!reading?.body?.messages.some(m=>m.role==='user'&&m.text.length>0) || !document.querySelector('.mine .rawText')) throw Error('Missing message'); true")
            try await run("act('tab','work'); if(reading)throw Error('stale data');")
            if CommandLine.arguments.contains("--history") {
                try await run("act('delivery',live.book.parcels[0].key)")
                try await wait(800)
                try await run("if(!document.querySelector('.message.final .rawText')||!document.querySelector('.mine .rawText'))throw Error('No original delivery');true")
            }
            try await run("act('close'); if(reading!==null||document.querySelector('.rawText'))throw Error('stale transcript'); act('sources'); if(!live.discussionStatus?.cindyUnified&&!document.querySelector('#panel [data-do=cindySetup]'))throw Error('Cindy setup missing');act('settings');if(document.querySelector('[data-do=stay]')) throw Error('obsolete desk preference');")
            try await wait(350)
            try await run("act('close')")
            try await wait(220)
            try await run("act('person',people.find(p=>!p.parent&&p.source==='codex'&&busy(p)).key)")
            if CommandLine.arguments.contains("--jump") {
                try await run("document.querySelector('[data-do=open]').click()")
                try await wait(1000)
                try await run("if (!document.querySelector('#toast').textContent.includes('已请求')) throw Error('open failed'); 'link handed to macOS'")
                print("Frontmost app after jump",NSWorkspace.shared.frontmostApplication?.bundleIdentifier ?? "unknown")
                NSApp.activate(ignoringOtherApps:true)
            }
            try await run("act('close');act('plus');act('fit');document.querySelector('#replay').click();act('next');")
            replay=true
            try await wait(930)
            try await snap("door")
            try await wait(2740)
            try await snap("aisle")
            try await wait(9450)
            try await run("if(plan.rooms.length!==3||plan.managers.length!==3||people.length!==7||document.querySelectorAll('.label.boss:not([hidden])').length!==plan.leaders.length)throw Error('crew missing'); people.length")
            try await run("if(new Set(people.filter(p=>p.meetingIndex===0).map(p=>p.style)).size!==3)throw Error('discussion identity');window.leadStyle=employee('lead').style;")
            try await snap("team")
            try await run("if(sim.n===1)act('next');if (people[1].state!=='waiting') throw Error('no hand');")
            try await wait(500)
            try await snap("hand")
            try await run("act('fit');window.simGarden=sim.rows.find(p=>p.id==='garden');Object.assign(simGarden,{state:'waiting',waitingKind:'approval',step:'等待你的审批'});render();act('focus');if(panel!=='pending'||document.querySelectorAll('#panel .row').length!==2||!document.querySelector('#panel').textContent.includes('Cindy'))throw Error('Cindy wait missed');act('close')")
            try await wait(420)
            try await run("if(!document.querySelector('.label.alert[data-key=\\\"garden/garden\\\"]')?.textContent.includes('待审批'))throw Error('Cindy label missing');")
            try await snap("cindy-approval")
            try await run("Object.assign(simGarden,{state:'working',step:'整理调研笔记'});delete simGarden.waitingKind;render();act('meetings');")
            try await run("if(plan.meetings.length!==1 || plan.meetings[0].team.length!==3 || plan.meetings[0].index!==0)throw Error('meeting');document.querySelector('.plate[data-do=conference]').click(); if(panel!=='conference'||document.querySelectorAll('#panel .row').length!==3)throw Error('conference panel');")
            try await wait(350)
            try await snap("discussion")
            try await run("document.querySelector('#panel [data-do=locate]').click()")
            try await wait(350)
            try await snap("meeting")
            try await run("act('original');")
            try await run("act('studio','play');act('theme','2');if(plan.rooms[0].style!==2)throw Error('theme');act('theme','0');")
            try await wait(300)
            try await snap("room")
            try await run("act('manager','manager:codex');if(document.querySelectorAll('#panel .row').length!==4)throw Error('missing tasks under supervisor');")
            try await wait(300)
            try await snap("manager")
            try await run("act('close');act('locate','play')")
            try await wait(350)
            try await snap("closeup")
            try await run("act('fit');act('close')")
            try await run("act('settings');act('cute','no')")
            try await wait(350)
            try await run("if(live.prefs.cute!==false)throw Error('style not toggled');act('cute','yes')")
            try await wait(450)
            try await run("if(!live.prefs.cute || document.querySelectorAll('[data-preview]').length!==Object.keys(platforms).length)throw Error('no previews')")
            try await snap("settings")
            try await run("act('roster')")
            try await wait(350)
            try await run("if(document.querySelectorAll('#panel canvas[data-team]').length!==Object.keys(platforms).length)throw Error('roster preview');act('settings')")
            try await run("if(!window.crewReady)throw Error('new sprites missing');act('cast');")
            try await wait(240)
            try await snap("lineup")
            try await run("act('pose','walk');if(castPose!=='walk')throw Error('no animation');")
            try await wait(430)
            try await snap("strides")
            try await run("act('pose','sit');")
            try await wait(500)
            try await snap("typing")
            try await run("act('pose','deliver');")
            try await wait(380)
            try await snap("courier")
            try await run("act('close')")
            try await run("act('person','p/p'); if (panel!=='person') throw Error('click'); document.querySelector('#panel [data-do=next]').click(); if(sim.book.credits!==0)throw Error('extra credits');")
            try await wait(7520)
            try await snap("pass")
            try await wait(2900)
            try await snap("leave")
            try await wait(4500)
            try await run("if(sim.n===3)act('next');if(sim.book.credits!==10||sim.book.parcels.length!==1)throw Error('delivery error')")
            try await run("if(plan.meetings.length)throw Error('meeting still open');")
            try await wait(5600)
            try await run("window.deskNote=document.querySelector('.label.received[data-do=delivery]:not([hidden])');if(!deskNote?.textContent.includes('!')||parseFloat(deskNote.style.top)>document.querySelector('#map').clientHeight*.6)throw Error('not at desk');")
            try await snap("done")
            try await run("if(!deskNote.textContent.includes('小舟'))throw Error('missing delivery label');act('mail');if(document.querySelector('.parcel'))throw Error('premature archive');act('close');deskNote.click();if(!document.querySelector('#panel [data-do=follow]')||!document.querySelector('#panel [data-do=archive]'))throw Error('missing actions');")
            try await wait(300)
            try await snap("receipt")
            try await run("act('close')")
            if CommandLine.arguments.contains("--archive-gif") {
                try await archivePreview(web,out)
            } else {
                try await run("deskNote.click();document.querySelector('#panel [data-do=archive]').click()")
                try await wait(610)
                try await run("if(document.querySelector('#archiveFx').hidden&&!matchMedia('(prefers-reduced-motion: reduce)').matches)throw Error('missing archive flight');")
                try await snap("flight")
                try await wait(1100)
            }
            try await run("if(!document.querySelector('#archiveFx').hidden||!sim.book.parcels[0].read||document.querySelector('.label.received:not([hidden])'))throw Error('unfinished archive');act('mail');if(document.querySelectorAll('.parcel').length!==1)throw Error('archive absent');act('shop')")
            try await wait(300)
            try await snap("shop")
            try await run("document.querySelector('#panel [data-do=buy]').click(); if(!sim.book.lamp||sim.book.credits!==0)throw Error('failed shop')")
            try await wait(600)
            try await snap("lamp")
            try await run("act('studio','garden');act('theme','1');act('studios');act('swap');if(plan.managers.length!==2||plan.rooms[2].id!=='city')throw Error('project change failed');")
            try await wait(450)
            try await run("act('swap');if(plan.managers.length!==3||plan.rooms[2].id!=='garden'||plan.rooms[2].style!==1)throw Error('return failed');act('close')")
            try await run("act('mail');document.querySelector('#panel [data-do=follow]').click();if(sim.n!==7||!sim.book.parcels[0].read||people.find(p=>p.id==='lead').name!=='小舟'||employee('lead').style!==window.leadStyle)throw Error('follow-up not linked')")
            try await wait(450)
            try await run("act('next');if(sim.book.parcels.length!==2||sim.book.credits!==10||sim.book.parcels[0].read)throw Error('missing second receipt');act('delivery','lead/follow');if(!document.querySelector('#panel').textContent.includes('追问结果'))throw Error('wrong result');act('archive','lead/follow');")
            try await run("sim.rows=[];sim.book.themes.garden=2;render();if(plan.rooms.length!==3 || plan.managers.length || plan.meetings.length || plan.rooms.some(r=>r.team.length))throw Error('idle floor retention');")
            try await run("live.prefs.quick=true;render()")
            try await wait(650)
            try await snap("idle")
            try await run("act('meetings');if(plan.commons.slice(0,2).some(f=>!f.conference||f.team.length))throw Error('missing permanent rooms');document.querySelector('.downstairs[data-do=common]').click();if(panel!=='common')throw Error('missing empty room');act('close')")
            try await wait(250)
            try await snap("quiet-meetings")
            try await run("""
                act('original');
                const projects=Array.from({length:6},(_,i)=>({id:'test'+i,turn:'t',parent:'',studio:'test'+i,source:'codex',state:'working',at:0,start:0,step:'示例'}));
                for(let n=3;n<=6;n++){
                    sim.rows=projects.slice(0,n);sim.book.recent=sim.rows.slice(-4).map(p=>p.studio);render();
                    if(plan.rooms.length!==n||plan.managers.length!==1||plan.rooms.some((r,i)=>r.id!=='test'+i))throw Error('lost live studio');
                    if(n>3&&document.querySelector('#pan').hidden)throw Error('unexpected auto-zoom');
                }
                act('fit');
                """)
            try await wait(350)
            try await run("if(document.querySelectorAll('.plate:not(.downstairs)').length!==7||document.querySelectorAll('.plate.downstairs').length!==7||document.querySelector('.plate:last-of-type').getBoundingClientRect().x>innerWidth)throw Error('panorama');")
            try await run("act('replay');act('replay');for(let i=0;i<4;i++)act('next');act('delivery','lead/lead');document.querySelector('#panel [data-do=follow]').click();if(sim.n!==7||sim.book.parcels[0].read||sim.book.credits!==10||deliveries.length||!document.querySelector('#archiveFx').hidden)throw Error('early archive on follow-up');act('next');if(sim.book.credits!==20||sim.book.parcels.length!==2||deliveries.length!==1)throw Error('grouping');act('focus');if(!document.querySelector('#panel').textContent.includes('共 2 轮'))throw Error('archive count');act('archive','lead/follow');act('mail');if(document.querySelectorAll('.parcel').length!==2)throw Error('follow-up archive');")
            try await run("""
                act('studios');document.querySelector('#panel [data-do=expand]').click();
                if(!sim.expanded||people.length!==15||new Set(people.map(p=>p.source+p.style)).size!==15||
                    plan.rooms.length!==5||new Set(plan.rooms.map(r=>r.style)).size!==5||
                    plan.meetings[0].team.length!==3||!document.querySelector('#pan').hidden)throw Error('expansion roster');
                """)
            try await wait(650)
            try await snap("expansion")
            try await run("""
                (() => {
                  const managers=[...document.querySelectorAll('.label.boss:not([hidden])')].map(node=>node.getBoundingClientRect()).sort((a,b)=>a.x-b.x);
                  if(managers.some((m,i)=>i&&m.x<managers[i-1].right))throw Error('manager tags overlap');
                  if(!document.querySelector('#toast').hidden)throw Error('obstructed panorama');
                })()
                """)
            try await run("""
                (() => {
                  act('original');
                  if(document.querySelector('#pan').hidden)throw Error('missing expansion navigation');
                  window.stepReplay(125);
                  // Bringing offscreen buttons into view must never pan the labels independently of the canvas.
                  const tag=document.querySelector('.label[data-key="antigravity-1/antigravity-1"]');
                  const map=document.querySelector('#map').getBoundingClientRect();
                  for(const target of ['.plate.downstairs[data-do=conference]', '.label[data-key="codex-4/codex-4"]']){
                    document.querySelector(target).scrollIntoView({block:'nearest',inline:'nearest'});
                    window.stepReplay(125);
                    const box=tag.getBoundingClientRect();
                    const dx=box.left+box.width/2-map.left-parseFloat(tag.style.left);
                    const dy=box.bottom-map.top-parseFloat(tag.style.top);
                    if(!box.width||Math.abs(dx)>1||Math.abs(dy)>1)throw Error('Nameplate shifted from map: '+dx+', '+dy);
                  }
                  act('east');
                  if(document.querySelector('#pan button:first-child').hidden)throw Error('cannot pan west');
                })()
                """)
            try await wait(600)
            try await snap("east")
            try await run("act('west');act('fit');act('studio','reef');if(document.querySelectorAll('.decor canvas').length!==2)throw Error('decor');act('close')")
            if CommandLine.arguments.contains("--cast-gif") {try await castPreview(web,out)}
            try await run("""
                act('studios');document.querySelector('#panel [data-do=deskDemo]').click();
                if(!sim.deskDemo||sim.book.credits!==20||plan.shared.length!==2||plan.rooms[0].seated.length!==4||
                   plan.shared.some(p=>p.studio!=='play'||p.sharedIndex!==2)||plan.meetings[0].index!==0)throw Error('capacity demo');
                """)
            try await wait(650)
            try await snap("desk-before")
            try await run("act('shared');")
            try await wait(350)
            try await snap("commons")
            try await run("""
                if(!document.querySelector('.plate.downstairs[data-key="common/2"]'))throw Error('shared facility');
                act('common','common/2');if(document.querySelectorAll('#panel .row').length!==2)throw Error('missing overflow');
                document.querySelector('#panel .row').click();if(panel!=='person'||!document.querySelector('#panel').textContent.includes('共享工位'))throw Error('shared profile');
                act('close');act('original');act('studio','play');
                """)
            try await wait(350)
            try await snap("desks")
            try await run("document.querySelector('#panel [data-do=quote]').click();if(sim.book.credits!==20||panel!=='quote')throw Error('early charge')")
            try await wait(300)
            try await snap("desk-quote")
            try await run("act('fit');live.prefs.quick=false;")
            try await wait(280)
            if CommandLine.arguments.contains("--desk-gif") {
                try await deskPreview(web,out)
            } else {
                try await run("act('quote','play');document.querySelector('#panel [data-do=confirmDesks]').click();document.querySelector('#toast').hidden=true")
                try await wait(11000)
            }
            try await run("""
                act('confirmDesks','play/4');
                if(sim.book.credits!==0||plan.rooms[0].capacity!==8||plan.rooms[0].seated.length!==6||
                    plan.rooms.length!==3||plan.rooms[1].index!==2||plan.shared.length||plan.meetings.length!==1)throw Error('desk expansion');
                if(!['lighting','sound'].every(id=>parseFloat(document.querySelector('.label[data-key="'+id+'/'+id+'"]').style.top)<document.querySelector('#map').clientHeight*.5))throw Error('still downstairs');
                """)
            try await snap("desk-after")
            try await run("act('quote','play');if(!document.querySelector('#panel [data-do=confirmDesks]').disabled)throw Error('insufficient balance');act('close');act('original')")
            try await wait(300)
            try await snap("desks-wide")
            try await buildIcon(web, out)
            try await run("act('replay');if(sim!==null||data().book.lamp||data().book.credits!==0)throw Error('live ledger contaminated'); 'PASS'")
            print("PASS real bridge, avatars, replay, hand, handoff, at-desk review, follow-up group, envelope, purchase, isolation")
            exit(0)
        } catch {
            print("FAIL",String(describing:error))
            // No live transcript screenshots on failure.
            exit(1)
        }
    }
}

// Generate the application icon from the same hand-drawn sprite as the office.
@MainActor private func buildIcon(_ web:WKWebView,_ out:URL) async throws {
    let dir = out.appendingPathComponent("Studio.iconset")
    try FileManager.default.createDirectory(at:dir,withIntermediateDirectories:true)
    for n in [16,32,128,256,512] {
        for factor in [1,2] {
            let size = n*factor, suffix = factor == 2 ? "@2x" : ""
            let js = """
            (()=>{
              const c=document.createElement('canvas'); c.width=c.height=\(size);
              const g=c.getContext('2d');g.scale(\(size)/128,\(size)/128);
              g.beginPath();g.roundRect(9,9,110,110,25);g.clip();
              const bg=g.createLinearGradient(0,10,72,118);
              bg.addColorStop(0,'#164e81');bg.addColorStop(.55,'#141d46');bg.addColorStop(1,'#774ca7');
              g.fillStyle=bg;g.fillRect(0,0,128,128);
              g.strokeStyle='#72e9ed';g.lineWidth=6;g.stroke();
              for(let i=0;i<22;i++){g.fillStyle=i%2?'#0cabd9':'#e66aff';g.fillRect(13+(i*43)%98,15+i*31%88,3,3)}
              drawCrew(g,63,186,167,0,'idle',0,1,0,'codex',false,false);
              return c.toDataURL().split(',')[1];
            })()
            """
            let encoded = try await web.evaluateJavaScript(js) as! String
            try Data(base64Encoded:encoded)!.write(to:dir.appendingPathComponent("icon_\(n)x\(n)\(suffix).png"))
        }
    }
}
