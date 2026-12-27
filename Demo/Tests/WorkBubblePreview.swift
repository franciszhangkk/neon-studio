import AppKit
import WebKit

// Run from the project root. Only the bundled offline replays are loaded.
@main @MainActor
private struct WorkBubblePreview {
    static let root = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)

    static func main() {
        let app = NSApplication.shared
        app.setActivationPolicy(.prohibited)
        Task { @MainActor in
            var failed = false
            for (w, h) in [(1320, 866), (650, 460)] {
                do {
                    try await run(w, h)
                    print("PASS \(w)×\(h) desk labels, approval, delivery, meeting and handoff")
                } catch {
                    failed = true
                    print("FAIL \(w)×\(h)", error, (error as NSError).userInfo)
                }
            }
            exit(failed ? 1 : 0)
        }
        app.run()
    }

    static func run(_ width: Int, _ height: Int) async throws {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addUserScript(WKUserScript(source: """
            (() => {
              const frames=new Map(), match=window.matchMedia.bind(window);
              let id=0, now=0;
              Object.defineProperty(document,'hidden',{get:()=>false});
              window.matchMedia=q=>match(q.includes('prefers-reduced-motion')?'not all':q);
              window.requestAnimationFrame=fn=>{frames.set(++id,fn);return id};
              window.cancelAnimationFrame=k=>frames.delete(k);
              window.tickOffice=()=>{
                for(let i=0;i<3;i++){
                  const batch=[...frames.values()]; frames.clear(); now+=100;
                  for(const fn of batch)fn(now);
                }
                for(const a of document.getAnimations()){a.pause();a.currentTime=0}
              };
            })();
            """, injectionTime:.atDocumentStart, forMainFrameOnly:true))
        let web = WKWebView(frame:NSRect(x:0,y:0,width:width,height:height),configuration:config)
        let dir = root.appendingPathComponent("Demo/Web")
        var page = URLComponents(url:dir.appendingPathComponent("index.html"),resolvingAgainstBaseURL:false)!
        page.fragment = "brief"
        web.loadFileURL(page.url!,allowingReadAccessTo:dir)
        for _ in 0..<200 {
            try await Task.sleep(nanoseconds:50_000_000)
            if !web.isLoading { break }
        }
        guard !web.isLoading else { throw URLError(.timedOut) }
        _ = try await web.callAsyncJavaScript("""
            if(bridge || !sim?.briefDemo || plan.rooms.length!==3 || !await window.crewReady)
              throw Error('Expected offline #brief with three projects');
            await document.fonts.ready;
            act('original'); tickOffice();
            """,arguments:[:],contentWorld:.page)
        let regular = width == 1320
        try await snapshot(web,regular ? "office" : "small")
        if regular {
            _ = try await web.evaluateJavaScript("scene.showRoom('film');tickOffice()")
            try await snapshot(web,"close")
            _ = try await web.callAsyncJavaScript("""
                const tag=document.querySelector('.label[data-key="story/one"]');
                const rect=tag.getBoundingClientRect(),map=document.querySelector('#map');
                map.dispatchEvent(new PointerEvent('pointermove',{clientX:rect.left+rect.width/2,clientY:rect.bottom+65}));
                tickOffice();
                if(!tag.classList.contains('tracking')||!/写对白.*读文件.*查资料/s.test(tag.dataset.history))
                  throw Error("Missing activity history");
                // tickOffice freezes all CSS effects for screenshots, including
                // the delayed reveal on the name tag's pseudo element.
                for(const a of document.getAnimations())if(a.transitionProperty)a.finish();
                """, arguments:[:],contentWorld:.page)
            try await Task.sleep(nanoseconds:600_000_000)
            _ = try await web.evaluateJavaScript("""
              if(getComputedStyle(document.querySelector('.label.tracking'),'::before').opacity!=='1')
                throw Error('Activity trail invisible');
              """)
            try await snapshot(web,"history")
            _ = try await web.evaluateJavaScript("document.querySelector('#map').dispatchEvent(new PointerEvent('pointerleave'))")
            _ = try await web.evaluateJavaScript("act('original');tickOffice()")
        }
        _ = try await web.callAsyncJavaScript("""
            const q=s=>document.querySelector(s);
            const label=id=>q('.label[data-key="'+id+'/one"]');
            const visible=el=>!!el?.getClientRects().length;
            function layout(){
              const desks=[...document.querySelectorAll('#overlay .label:not(.boss)')].filter(visible);
              for(const [i,el] of desks.entries()){
                const r=el.getBoundingClientRect();
                for(const other of desks.slice(0,i)){
                  const s=other.getBoundingClientRect();
                  if(Math.min(r.right,s.right)>Math.max(r.left,s.left)+0.5 &&
                     Math.min(r.bottom,s.bottom)>Math.max(r.top,s.top)+0.5)
                    throw Error('Overlapping labels: '+el.textContent+' / '+other.textContent);
                }
                if(el.matches('.alert.working,.alert:has(.workText),.alert[data-history],.alert[data-say]'))
                  throw Error('Work text obscures '+el.textContent);
                if(regular && !el.matches('.alert') && (!el.matches('.working[data-do=person]') ||
                   !visible(el.querySelector('.workText')) || !el.querySelector('.workText').textContent.trim()))
                  throw Error('No working label on '+el.dataset.key);
              }
            }
            function work(id,word){
              const el=label(id);
              if(!regular&&!visible(el))return;
              const text=el?.querySelector('.workText');
              if(!visible(el)||!el.matches('.working[data-do=person]:not(.alert)')||
                 !word.test(el.dataset.say)||!el.getAttribute('aria-label')?.includes(el.dataset.say)||
                 regular&&(!visible(text)||text.textContent!==el.dataset.say))
                throw Error('Expected '+word+' on '+id+', saw '+el?.outerHTML);
            }
            function open(id,delivery){
              const el=label(id), action=delivery?'delivery':'person';
              if(!visible(el)||!el.matches('.alert[data-do='+action+']'))throw Error('Missing '+action+' label for '+id);
              const r=el.getBoundingClientRect();
              if(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)?.closest('button')!==el)
                throw Error('Unreachable label '+id);
              el.click();
              if(selected!==el.dataset.key)throw Error('Wrong employee opened');
              const btn=q('#panel [data-do='+(delivery?'archive':'next')+']');
              if(!visible(btn)||btn.disabled)throw Error('Missing '+action+' control');
              btn.click(); tickOffice(); layout();
            }
            if(innerWidth!==width || innerHeight!==height)throw Error('Wrong viewport');
            layout();work('story',/对白/);work('script',/我在给大家换新气泡啦/);work('ref',/图/);
            work('shot',/分镜/);work('check',/测工位/);work('notes',/竞品/);
            const worker=sim.rows.find(p=>p.id==='script');
            worker.step='运行测试';render();tickOffice();layout();work('script',/试新气泡/);
            act('taskSpeech','no');tickOffice();work('script',/跑测试/);
            act('taskSpeech','yes');tickOffice();work('script',/试新气泡/);
            if(regular){
              label('story').click();
              if(panel!=='person'||selected!=='story/one')throw Error('Work label lost its employee');
              act('close');tickOffice();
            }
            open('p',false); work('p',/读|看资料/); open('art',true);
            const story=sim.rows.find(p=>p.id==='story');
            function change(state,step,waitingKind=''){
              Object.assign(story,{state,step,waitingKind,at:story.at+1});
              story.log.push({at:story.at,step});
              render();tickOffice();layout();
            }
            change('working','运行测试');work('story',/测试/);
            change('waiting','等待你的审批','approval');open('story',false);
            work('story',/读|看资料/);
            const item={...story,key:story.id+'/'+story.turn,read:false,at:story.at+1,state:'done'};
            sim.book.parcels.unshift(item);
            change('done','本轮已完成');open('story',true);
            if(!item.read||deliveries.length)throw Error('Delivery not archived');
            """,arguments:["width":width,"height":height,"regular":regular],contentWorld:.page)
        _ = try await web.callAsyncJavaScript("""
            startDiscussionDemo('gemini');clearTimeout(replayTimer);act('close');tickOffice();
            const board=()=>document.querySelector('.plate[data-do="conference"] .meetingBrief');
            if(board()?.dataset.kind!=='question'||!board().textContent.includes('打扰吗'))throw Error('Missing host question');
            nextSpeech();clearTimeout(replayTimer);tickOffice();
            const b=board();
            if(b?.dataset.kind!=='opinion'||!b.dataset.authored||!b.textContent.includes('Gemini · 观点')||
               !b.textContent.includes('先让员工举手，点开后再显示审批。')||b.textContent.includes('正文突然变窄')||
               !document.querySelector('#line').textContent.includes('审批提醒'))
                throw Error('Missing reply or topic');
            const r=b.getBoundingClientRect();
            const line=b.querySelector('span');
            if(line.scrollHeight>line.clientHeight+1||line.scrollWidth>line.clientWidth+1)throw Error('Clipped guest position');
            if(r.left<0||r.right>innerWidth||r.top<0||r.bottom>innerHeight||
               !document.elementFromPoint(r.left+r.width/2,r.top+5)?.closest('.hasBrief'))
                throw Error('Unreachable briefing '+JSON.stringify(r));
            """,arguments:[:],contentWorld:.page)
        try await snapshot(web,regular ? "meeting" : "meeting-small")
        _ = try await web.callAsyncJavaScript("""
            const board=()=>document.querySelector('.plate .meetingBrief');
            board().click();tickOffice();
            if(!document.querySelector('.discussion .messages')||discussionKey!=='lead/lead')throw Error('Wrong discussion');
            const text=document.querySelector('.discussion .messages').textContent;
            if(!text.includes('观点：先让员工举手')||!text.includes('正文突然变窄'))throw Error('Lost full guest reply');
            const last=sim.rows[0].discussion.messages.at(-1),original=last.text;
            const max='还没验证旧设备的兼容性和运行速度之前，先不要推广';
            if(Array.from(max).length!==24)throw Error('Bad fixture');
            last.text='观点：'+max+'\\n理由是旧设备需要实测。';render();tickOffice();
            const full=board().querySelector('span');
            if(!board().dataset.authored||!full.textContent.endsWith('先不要推广')||
               full.scrollHeight>full.clientHeight+1||full.scrollWidth>full.clientWidth+1)throw Error('Truncated condition');
            last.text=original;
            nextSpeech();clearTimeout(replayTimer);tickOffice();
            if(board()?.dataset.kind!=='question'||!board().textContent.includes('好几个人'))throw Error('Stale opinion');
            act('taskSpeech','no');tickOffice();
            if(board()||document.querySelector('#line').textContent.includes('审批提醒怎样'))throw Error('Hide briefs');
            act('taskSpeech','yes');tickOffice();
            for(let i=0;i<2;i++){nextSpeech();clearTimeout(replayTimer);tickOffice()}
            if(!document.querySelector('.discussion .meetingResult')?.textContent.includes('决定采用举手'))
                throw Error('Host conclusion missing');
            """,arguments:[:],contentWorld:.page)
        try await handoff(web, regular)
    }

    static func handoff(_ web:WKWebView, _ regular:Bool) async throws {
        func run(_ source:String) async throws {
            _ = try await web.callAsyncJavaScript(source, arguments:[:],contentWorld:.page)
        }
        let suffix=regular ? "" : "-small"
        try await run("""
            act('handoffDemo');
            for(let i=0;i<21;i++)tickOffice();
            await Promise.resolve();
            if(panel!=='handoff'||document.querySelectorAll('.fileReceipt').length!==4)throw Error('Empty archive');
            const search=document.querySelector('#fileSearch');
            search.value='员工原画.png';
            search.dispatchEvent(new Event('input',{bubbles:true}));render();
            if(document.querySelector('#fileSearch')!==search||document.querySelectorAll('.fileReceipt').length!==1)
                throw Error('Archive search lost focus or filename');
            search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));
            """)
        try await snapshot(web,"archive"+suffix)
        try await run("""
            const star=document.querySelectorAll('.fileStar')[1];star.click();
            const input=document.querySelector('#fileLabel');
            input.value='镜头一 <归档>';render();
            if(document.querySelector('#fileLabel')!==input)throw Error('Lost title');
            document.querySelector('[data-do=fileSaveLabel]').click();await Promise.resolve();
            if(document.querySelector('.fileRead strong').textContent!=='镜头一 <归档>')throw Error('Not pinned');
            document.querySelector('.fileStar').click();document.querySelector('[data-do=fileUnpin]').click();
            await Promise.resolve();
            if(document.querySelector('.fileRead').dataset.key!=='art/one')throw Error('Not unpinned');
            document.querySelector('.fileReceipt .filePass').click();await Promise.resolve();await Promise.resolve();
            const q=s=>document.querySelector(s);
            if(!q('#fileText')?.value.includes('机械耳机')||!q('#fileTo')?.textContent.includes('请选择接手人'))
                throw Error('Draft must wait for an explicit recipient');
            if(!q('[data-do=handoffPut]').disabled||q('.launchCodex'))
                throw Error('Unselected recipient offered delivery or immediate start');
            window.handoffSummaryFixture={text:q('#fileText').value,note:q('#fileNote').value};
            const source=sim.rows.find(row=>row.id==='art'),state=source.state;
            for(const blocked of ['working','waiting']){
                source.state=blocked;studioHandoff.sync(true);
                if(!q('[data-do=handoffSummarize]')?.disabled)throw Error('Busy source offered summary generation');
                studioHandoff.act('handoffSummarize');
                if(q('#fileSummaryText')||q('#fileText').value!==window.handoffSummaryFixture.text)
                    throw Error('Busy source generated or applied a summary');
            }
            source.state=state;studioHandoff.sync(true);
            window.handoffSummaryFixture.text+=String.fromCharCode(10)+'新增材料：客户要求小窗优先，保留蓝色组。';
            q('#fileText').value=window.handoffSummaryFixture.text;
            q('#fileText').dispatchEvent(new Event('input',{bubbles:true}));
            if(q('[data-do=handoffSummarize]').disabled)throw Error('Idle source could not summarize');
            q('[data-do=handoffSummarize]').click();
            if(!q('#fileSummaryText')?.value.includes('任务目标与验收标准')
                ||!q('#fileSummaryText').value.includes('注意事项')
                ||!q('#fileSummaryText').value.includes('客户要求小窗优先'))throw Error('Summary omitted additional material');
            if(q('#fileText').value!==window.handoffSummaryFixture.text||q('#fileNote').value!==window.handoffSummaryFixture.note
                ||!q('#fileTo').textContent.includes('请选择接手人')||!q('[data-do=handoffPut]').disabled||q('.launchCodex'))
                throw Error('Summary implicitly changed the draft, recipient or delivery state');
            if(q('#panel').scrollWidth>q('#panel').clientWidth+2)throw Error('Summary overflows the panel');
            q('#toast').hidden=true;
            q('[data-do=handoffSummaryUse]').scrollIntoView({block:'end',behavior:'instant'});
            """)
        try await snapshot(web,"summary"+suffix)
        try await run("""
            const q=s=>document.querySelector(s),original=window.handoffSummaryFixture,newline=String.fromCharCode(10);
            const change=value=>{const input=q('#fileText');input.value=value;input.dispatchEvent(new Event('input',{bubbles:true}))};
            const edited=original.text+newline+'核对摘要时补充的新约束。';
            change(edited);
            if(!q('#fileSummaryText'))throw Error('Draft editing dismissed summary before review');
            if(!q('[data-do=handoffSummaryUse]').disabled||!q('#fileSummary').textContent.includes('未包含最新改动'))
                throw Error('Stale summary could overwrite new materials');
            studioHandoff.act('handoffSummaryUse');
            if(q('#fileText').value!==edited)throw Error('Stale summary replaced new materials');
            q('[data-do=handoffSummaryAppend]').click();
            if(!q('#fileText').value.startsWith(edited+newline+newline)||!q('#fileText').value.includes('任务目标与验收标准'))
                throw Error('Explicit append lost current draft edits');
            q('[data-do=handoffSummarize]').click();
            if(q('#fileText').value===original.text)throw Error('Regeneration silently replaced appended draft');
            q('[data-do=handoffSummaryUse]').click();
            if(!q('#fileText').value.startsWith('〔交接摘要')||!q('#fileText').value.includes('客户要求小窗优先')
                ||!q('#fileText').value.includes('核对摘要时补充的新约束')
                ||!q('#fileText').value.includes('注意事项'))throw Error('Explicit summary replacement failed');
            if(!q('#fileTo').textContent.includes('请选择接手人')||!q('[data-do=handoffPut]').disabled)
                throw Error('Applying summary implicitly selected a recipient');
            change(original.text);
            q('[data-do=handoffSummarize]').click();
            q('[data-do=handoffSummaryDismiss]').click();
            if(q('#fileSummaryText')||q('#fileText').value!==original.text)throw Error('Dismiss did not preserve original materials');
            delete window.handoffSummaryFixture;
            q('#fileTo').click();await Promise.resolve();
            const list=[...document.querySelectorAll('[data-do=pickRecipient]')];
            if(list.length!==7||list.some(o=>o.dataset.key==='art'))throw Error('Recipient scope');
            if(!q('#fileList').textContent.includes('跨平台对话'))throw Error('Recipient groups');
            """)
        try await snapshot(web,"recipients"+suffix)
        try await run("""
            const q=s=>document.querySelector(s);
            q('[data-do=recipientHistory][data-key="script"]').click();
            await Promise.resolve();
            if(!q('.employeeHeader').textContent.includes('新同事入职演出')
               ||!q('.filePast').textContent.includes('镜头草案')
               ||document.querySelectorAll('.filePast').length!==2)throw Error('Missing employee history');
            """)
        try await snapshot(web,"profile"+suffix)
        try await run("""
            const q=s=>document.querySelector(s);
            q('[data-do=fileBack]').click();
            q('[data-do=pickRecipient][data-key="script"]').click();
            q('[data-do=fileMulti]').click();await Promise.resolve();
            q('[data-doc="doc/script/old"]').click();await Promise.resolve();await Promise.resolve();
            q('[data-do=filePreview][data-key="doc/script/old"]').click();
            if(!q('.fileExcerpt.full')?.textContent.includes('挥手'))throw Error('Missing original wording');
            const search=q('#fileSearch');
            search.value='夜景';search.dispatchEvent(new Event('input',{bubbles:true}));
            if(document.querySelectorAll('.filePick').length!==1)throw Error('Material search');
            q('[data-doc="doc/p/small"]').click();await Promise.resolve();await Promise.resolve();
            search.value='';search.dispatchEvent(new Event('input',{bubbles:true}));
            if(document.querySelectorAll('.filePick input:checked').length!==2)throw Error('Lost selections');
            """)
        try await snapshot(web,"materials"+suffix)
        try await run("""
            const q=s=>document.querySelector(s);
            q('[data-do=fileCollect]').click();
            if(!q('#fileText').value.includes('挥手')||!q('#fileText').value.includes('夜景'))throw Error('Missing sources');
            const change=(id,v)=>{
              const el=q(id);el.value=v;el.dispatchEvent(new Event('input',{bubbles:true}))
            };
            change('#fileText','交'.repeat(5000));
            if(!q('[data-do=handoffPut]').disabled)throw Error('Oversize draft');
            change('#fileText','三组员工的原画已整理好，每组五人。蓝色组搭配机械耳机，绿色组戴猫耳，红色组抱着黑猫。');
            q('#fileTo').click();q('[data-do=pickRecipient][data-key="p"]').click();
            const note=q('#fileNote');note.focus();render();tickOffice();
            if(q('#fileNote')!==note||!q('#fileText').value.startsWith('三组'))throw Error('Lost edits');
            note.blur();portraits();
            const el=q('#panel');
            if(el.scrollWidth>el.clientWidth+2)throw Error('Overflow in form');
            """)
        try await snapshot(web,"draft"+suffix)
        try await run("""
            document.querySelector('[data-do=handoffPut]').click();await Promise.resolve();
            if(!scene.handoffActive()||panel||sim.fileReceipts[0].target!=='p')throw Error('No cross-platform walk');
            for(let i=0;i<6;i++)tickOffice()
            """)
        try await snapshot(web,"walk"+suffix)
        try await run("for(let i=0;i<3;i++)tickOffice()")
        try await snapshot(web,"pass"+suffix)
        try await run("""
            const q=s=>document.querySelector(s);
            for(let i=0;i<18;i++)tickOffice();
            if(scene.handoffActive()||sim.book.parcels[0].read)throw Error('Changed live state');
            q('#handoffSlip [data-do=filesRoom]').click();await Promise.resolve();
            if(!q('.fileRecord').textContent.includes('待领取'))throw Error('Missing receipt');
            q('[data-do=handoffClaim]').click();await Promise.resolve();await Promise.resolve();
            if(!q('.fileRecord').textContent.includes('已领取')||q('[data-do=handoffCancel]'))throw Error('Claim');
            q('.fileRead').click();q('[data-do=handoffStart]').click();await Promise.resolve();await Promise.resolve();
            if(!q('#fileTo').textContent.includes('请选择接手人')||!q('[data-do=handoffPut]').disabled)
                throw Error('New handoff reused a previous recipient');
            q('#fileTo').click();q('[data-do=pickRecipient][data-key="script"]').click();
            q('[data-do=handoffPut]').click();await Promise.resolve();
            if(sim.fileReceipts[0].target!=='script')throw Error('Same agent');
            for(let i=0;i<25;i++)tickOffice();
            act('filesRoom','play');await Promise.resolve();
            q('[data-do=handoffCancel]').click();await Promise.resolve();await Promise.resolve();
            if(!q('.fileRecord').textContent.includes('已撤回'))throw Error('Cancel');
            act('person','script/one');q('[data-do=workProfile]').click();await Promise.resolve();
            q('[data-do=fileFetch]').click();await Promise.resolve();
            if(q('[data-doc="doc/script/old"]'))throw Error('Employee own document offered for self-handoff');
            q('[data-doc="doc/art/one"]').click();await Promise.resolve();await Promise.resolve();
            q('[data-do=fileCollect]').click();await Promise.resolve();
            if(!q('#fileTo').textContent.includes('新同事入职演出')||!q('#fileText').value.includes('机械耳机'))
                throw Error('Fetch to current employee');
            act('person','script/one');q('[data-do=handoffStart]').click();
            if(q('#fileText').value)throw Error('Read in-progress text');
            if(!q('#fileTo').textContent.includes('请选择接手人')||!q('[data-do=handoffPut]').disabled||q('.launchCodex'))
                throw Error('Working employee handoff chose its own recipient');
            q('#fileTo').click();q('[data-do=fileNew]').click();
            if(q('.newThreads').hidden)throw Error('New thread selector');
            q('[data-do=pickRecipient][data-key="new:deepseek"]').click();
            q('[data-do=handoffPut]').click();await Promise.resolve();
            if(sim.fileReceipts[0].target!==''||sim.fileReceipts[0].source!=='deepseek')throw Error('New recipient');
            """)
        try await run("""
            const q=s=>document.querySelector(s);
            for(let i=0;i<25;i++)tickOffice();
            q('#toast').hidden=true;
            act('filesRoom','play');await Promise.resolve();
            q('[data-do=fileMulti]').click();await Promise.resolve();
            q('[data-doc="doc/script/old"]').click();q('[data-doc="doc/script/first"]').click();
            await Promise.resolve();await Promise.resolve();
            q('[data-do=fileCollect]').click();await Promise.resolve();
            if(!q('#fileText').value.includes('挥手')||!q('#fileText').value.includes('门口转一圈'))
                throw Error('Two turns of one conversation');
            if(!q('#fileTo').textContent.includes('请选择接手人')||!q('[data-do=handoffPut]').disabled||q('.launchCodex'))
                throw Error('Multiple materials silently chose a recipient');
            q('#fileTo').click();q('[data-do=pickRecipient][data-key="art"]').click();
            if(!q('.launchCodex')||q('.launchCodex').disabled)throw Error('Idle Codex target');
            const note=q('#fileNote');
            note.value='';note.dispatchEvent(new Event('input',{bubbles:true}));
            if(q('.launchCodex')||q('[data-do=handoffPut]').disabled)throw Error('Sharing should not start a turn');
            note.value='对照这两版，列出改动。';note.dispatchEvent(new Event('input',{bubbles:true}));
            if(q('.launchCodex').textContent!=='模拟开工')throw Error('Simulation guard');
            """)
        try await snapshot(web,"dispatch"+suffix)
        try await run("""
            const q=s=>document.querySelector(s), count=sim.fileReceipts.length;
            q('.launchCodex').click();
            if(!scene.handoffActive()||panel||sim.fileReceipts.length!==count)throw Error('Idle start created mailbox ticket');
            for(let i=0;i<25;i++)tickOffice();
            act('person','script/one');q('[data-do=handoffStart]').click();
            q('#fileTo').click();q('[data-do=fileNew]').click();
            q('[data-do=pickRecipient][data-key="new:codex"]').click();
            if(!q('#fileTo').textContent.includes('新对话 · Codex'))throw Error('Wrong platform on new turn');
            q('.launchCodex').click();
            if(!scene.handoffActive()||panel||sim.fileReceipts.length!==count)throw Error('New start created mailbox ticket');
            for(let i=0;i<25;i++)tickOffice();
            sim.book.parcels.push({id:'script',studio:'play',source:'codex',key:'script/lost',turn:'lost',read:true,at:5});
            act('filesRoom','play');await Promise.resolve();
            q('[data-do=fileMulti]').click();await Promise.resolve();
            q('[data-doc="doc/script/lost"]').click();await Promise.resolve();await Promise.resolve();
            if(!q('.fileExcerpt.full')?.textContent.includes('不可用')||!q('[data-do=fileCollect]').disabled)
                throw Error('Missing material was silently substituted');
            """)
    }

    static func snapshot(_ web:WKWebView, _ name:String) async throws {
        let config = WKSnapshotConfiguration()
        config.afterScreenUpdates = true
        config.snapshotWidth = NSNumber(value:web.bounds.width / (web.window?.backingScaleFactor ?? NSScreen.main?.backingScaleFactor ?? 1))
        let image = try await web.takeSnapshot(configuration:config)
        guard let tiff=image.tiffRepresentation,
              let png=NSBitmapImageRep(data:tiff)?.representation(using:.png,properties:[:])
        else { throw CocoaError(.fileWriteUnknown) }
        try png.write(to:root.appendingPathComponent(".build/bubbles-\(name).png"),options:.atomic)
    }
}
