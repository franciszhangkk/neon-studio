import AppKit
import WebKit

/// Exercise the real WKWebView using the self-contained discussion replay.
/// No model, permission prompt, real messages or task metadata in the preview.
@MainActor func meetingSmoke(_ web: WKWebView) async throws {
    func check(_ script: String) async throws {
        _ = try await web.evaluateJavaScript("(() => {\n" + script + "\n})()")
    }
    // This test app's DiscussionSource uses a disposable support directory.
    try await check("""
        act('invites');
        document.querySelector('[data-do=inviteHost][data-key=gemini]').click();
        document.querySelector('[data-key="gemini/cindy/no"]').click();
        """)
    try await Task.sleep(nanoseconds:250_000_000)
    try await check("""
        if(!document.querySelector('[data-key="gemini/cindy/yes"][aria-checked=false]') ||
           live.discussionStatus.inviteRules.gemini.join(',')!=='codex,deepseek') throw Error('Direction not saved');
        document.querySelector('[data-do=inviteHost][data-key=cindy]').click();
        if(!document.querySelector('[data-key="cindy/gemini/no"][aria-checked=true]'))throw Error('Reverse direction changed');
        act('inviteHost','gemini');
        document.querySelector('[data-key="gemini/cindy/yes"]').click();
        """)
    try await Task.sleep(nanoseconds:250_000_000)
    try await check("""
        if(Object.keys(live.discussionStatus.inviteRules).length)throw Error('Mutual invitations not restored');
        document.querySelector('[data-do=strategy]').click();
        if(!document.querySelector('[data-key="mode/balanced"][aria-pressed=true]'))throw Error('Missing balanced default');
        document.querySelector('[data-key="mode/quiet"]').click();
        """)
    try await Task.sleep(nanoseconds:250_000_000)
    try await check("""
        if(live.discussionStatus.conditions.length)throw Error('Quiet mode not saved');
        document.querySelector('[data-key="verify/yes"]').click();
        document.querySelector('[data-key="confirm/yes"]').click();
        """)
    try await Task.sleep(nanoseconds:250_000_000)
    try await check("""
        if(live.discussionStatus.conditions.join()!=='verify'||!live.discussionStatus.confirm)throw Error('Strategy switches not saved');
        document.querySelector('[data-key="reset/all"]').click();
        """)
    try await Task.sleep(nanoseconds:250_000_000)
    try await check("""
        if(live.discussionStatus.conditions.join()!=='choice,verify,coupled'||live.discussionStatus.confirm)throw Error('Reset failed');
        act('invites');
        act('inviteHost','gemini');
        """)
    try await check("""
        const feed = window.studioFeed;
        window.studioFeed = () => {};
        const intro = {rows:[],book:blank(),names:{},online:['codex'],prefs:{cute:true},
            cindyBridge:true,discussionStatus:{gemini:false,cindy:true,cindyMode:'models',cindyModel:'claude-opus-5-5',cindyLabel:'Opus 5.5',cindyProfile:'demo',cindyRoute:'ready',cindyUnified:true,paused:false,
              collaboration:{projects:[{name:'测试项目',parent:'本机',active:true,id:'id1'}],
                 suggested:[{name:'<项目>',parent:'桌面',studio:'room1'}],busy:false,message:''}}};
        feed(intro);
        act('sources');
        const find = action => document.querySelector('#panel [data-do='+action+']');
        if(!find('geminiLogin')||!find('sourceAdd')||find('discussionPause')||find('enableProject')||find('cindyModels'))
          throw Error('Local connections should only manage local agents');
        act('sourceDetail','cindy');
        if(!find('showCindyPackage'))throw Error('Missing plugin update');
        act('meetings');
        if(!find('meetingGuide')||!find('invites')||!find('meetingModels'))throw Error('Meeting tabs');
        const peers=()=>Array.from(document.querySelectorAll('#panel [data-do=previewHost]'));
        if(peers().length!==4||peers().some(b=>b.getAttribute('aria-pressed')==='true'))throw Error('Expected equal hosts');
        for(const id of ['codex','gemini','cindy','deepseek']){
          peers().find(b=>b.dataset.key===id).click();
          if(!find('meetingGuide').textContent.includes(meetingName(id)))throw Error('Preview host');
          find('meetingGuide').click();
          if(plan.meetings[0].team.length!==2 || sim.rows[0].discussion.host!==id)throw Error('Demo host');
          find('nextGuide').click();
          if(plan.meetings[0].team.length!==3)throw Error('Second invitation');
          find('nextGuide').click();
          if(plan.meetings.length||!find('exitGuide'))throw Error('Demo conclusion');
          find('exitGuide').click();
          if(sim||live.book.credits)throw Error('Demo affected live data');
          if(peers().some(b=>b.getAttribute('aria-pressed')==='true'))throw Error('Preview host persisted')
        }
        find('meetingModels').click();
        if(!find('cindyModels')||find('enableProject'))throw Error('Model settings');
        find('invites').click();
        if(!find('discussionPause')||!document.querySelector('[data-do=disableProject][data-key=id1]') ||
           !document.querySelector('[data-do=enableProject][data-key=room1]') ||
           !document.querySelector('#panel').textContent.includes('重要复杂任务')) throw Error('Collaboration controls');
        const lead={id:'leader',turn:'test',parent:'',source:'codex',state:'working',studio:'demo',step:'讨论',at:11,start:1,log:[]};
        const guest={...lead,id:'guest:test',parent:'leader',source:'cindy',guest:'cindy'};
        const discussion={id:'test',provider:'cindy',state:'asking',topic:'阅读长内容',at:11,
          messages:[{at:10,speaker:'codex',text:'一行内容。'.repeat(180)}]};
        function update() {
          feed({...intro,rows:[{...lead,discussion},guest],book:{...intro.book,themes:{demo:0}}})
        }
        act('close');update();act('meetings');
        let messages=document.querySelector('#panel .discussion .messages');
        if(!messages || messages.scrollHeight<=messages.clientHeight) throw Error('Live rows not seated');
        messages.scrollTop=0;
        discussion.messages.push({at:12,speaker:'cindy',text:'向下滚动到最后一条。'});
        discussion.state='replied';
        update();
        messages=document.querySelector('#panel .discussion .messages');
        const jump=document.querySelector('#panel .newSpeech');
        if(!jump || !jump.textContent.includes('1 条新消息') || messages.scrollTop>1) throw Error('Reader lost position');
        jump.click();
        if(messages.scrollHeight-messages.clientHeight-messages.scrollTop>2)throw Error('Latest message inaccessible');
        act('close');
        feed({rows:[],book:blank(),names:{},online:[],prefs:{cute:true}});
        act('studios');
        document.querySelector('#panel [data-do=discussionDemo]').click();
        clearTimeout(replayTimer);
        if (!sim?.discussionDemo || sim.discussionDemo !== 'gemini' ||
            plan.meetings.length !== 1 || plan.meetings[0].team.length !== 2 ||
            plan.meetings[0].team[1].guest !== 'gemini') throw Error('Missing invited Gemini');
        window.stepReplay(700);
        document.querySelector('#panel [data-do=close]').click();
        document.querySelector('.plate[data-do=conference]').click();
        const panelEl = document.querySelector('#panel');
        const lines = () => panelEl.querySelectorAll('.discussion .speech');
        if (panel !== 'conference' || lines().length !== 1 ||
            !panelEl.textContent.includes('等待 Gemini 回复')) throw Error('Room did not open');
        panelEl.querySelector('[data-do=next]').click();
        if (lines().length !== 2 || !lines()[1].textContent.includes('Gemini') ||
            !panelEl.textContent.includes('已收到回复')) throw Error('Missing live reply');
        panelEl.querySelector('[data-do=next]').click();
        clearTimeout(replayTimer);
        window.stepReplay(450);
        if (lines().length !== 3 || !lines()[2].textContent.includes('Codex') ||
            !lines()[2].textContent.includes('画面外')) throw Error('Missing follow-up');
        const log = panelEl.querySelector('.discussion .messages');
        if (log.scrollHeight - log.scrollTop - log.clientHeight > 2 ||
            panelEl.scrollWidth > panelEl.clientWidth + 1) throw Error('Meeting scroll position');
        if (!document.querySelector('#connection').textContent.includes('模拟') ||
            document.querySelector('#notice').textContent) throw Error('Expected isolated replay');
        """)
    try await Task.sleep(nanoseconds: 220_000_000)
    let config = WKSnapshotConfiguration()
    config.afterScreenUpdates = true
    config.snapshotWidth = NSNumber(value: web.bounds.width / (web.window?.backingScaleFactor ?? 1))
    let shot = try await web.takeSnapshot(configuration: config)
    guard let tiff = shot.tiffRepresentation,
          let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:])
    else { throw CocoaError(.fileWriteUnknown) }

    try await check("""
        const panelEl = document.querySelector('#panel');
        const click = action => panelEl.querySelector('[data-do=' + action + ']').click();
        const lines = () => panelEl.querySelectorAll('.discussion .speech');
        click('next');
        click('next');
        if (plan.meetings.length || lines().length !== 5 ||
            !panelEl.textContent.includes('已散会') || sim.book.credits !== 0)
            throw Error('Lost transcript or paid too early on adjournment');
        click('next');
        if (deliveries.length !== 1 || sim.book.credits !== 10 ||
            !panelEl.textContent.includes('查看结果')) throw Error('Missing main delivery');
        click('delivery');
        if (panel !== 'sample' || !panelEl.textContent.includes('查看会议记录'))
            throw Error('Missing receipt link');
        click('discussion');
        if (lines().length !== 5 || !lines()[4].textContent.includes('底栏计数'))
            throw Error('Incorrect discussion after delivery');
        click('delivery');
        click('archive');
        act('meetings');
        document.querySelector('.plate[data-do=common]').click();
        click('discussion');
        if (lines().length !== 5 || !panelEl.textContent.includes('查看归档'))
            throw Error('Missing history from empty meeting room');
        click('discussionDemo');
        click('next');
        clearTimeout(replayTimer);
        if (sim.discussionDemo !== 'cindy' || lines().length !== 2 ||
            !lines()[1].textContent.includes('Cindy') ||
            plan.meetings[0].team[1].source !== 'cindy') throw Error('Missing invited Cindy');
        panelEl.querySelector('[data-do=discussionDemo][data-key=team]').click();
        click('next');
        click('next');
        if (plan.meetings[0].team.length !== 3 || plan.managers.length !== 1 ||
            !panelEl.textContent.includes('C · Cindy × Gemini × Codex') ||
            !panelEl.textContent.includes('等待 Codex 回复') ||
            panelEl.scrollWidth > panelEl.clientWidth + 1) throw Error('Group meeting seating or width');
        click('next');
        click('next');
        clearTimeout(replayTimer);
        if (lines().length !== 5 || !lines()[3].textContent.includes('Codex') ||
            !lines()[4].textContent.includes('Cindy · 结论')) throw Error('Missing guest or host conclusion');
        act('replay');
        if (sim || live.book.parcels.length || live.book.credits || lines().length)
            throw Error('Discussion replay leaked into live view');
        """)
    let output = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
        .appendingPathComponent(".build/meeting-live.png")
    try png.write(to: output, options: .atomic)
    print("PASS meeting replay, guest seats, live messages, follow-up, adjournment, receipt and history")
}
