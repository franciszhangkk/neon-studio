import AppKit
import WebKit

/// Exercise the real reading panels with an empty native floor and a fixture-only bridge.
@MainActor func markdownSmoke(_ web: WKWebView) async throws {
    func check(_ js: String) async throws {
        _ = try await web.evaluateJavaScript("(() => {\n" + js + "\n})()")
    }
    try await check(#"""
        const feed = window.studioFeed;
        window.studioFeed = () => {};
        const requests = [];
        Object.defineProperty(bridge, 'postMessage', {value: m => requests.push(m)});
        const now = Date.now()/1000;
        const job = (id, source, studio) => ({id, source, studio, parent:'', turn:'work',
            at:now, start:now-90, state:'working', step:'绘制像素场景', log:[]});
        const rows = [job('pixel','codex','city'), job('antigravity:plan','antigravity','city'),
            job('cindy:studio','cindy','film'), job('key','codex','film'), job('moss','codex','garden')];
        const archived = {id:'pixel', source:'codex', studio:'city', turn:'old',
            key:'pixel/old', read:true, at:now-300, assistants:0};
        const floor = {rows, names:{city:'像素城计划', film:'夜航短片', garden:'灵感花园'},
            online:Object.keys(platforms), cindyBridge:true,
            prefs:{quick:true,cute:true,phase:'night',weather:'clear',guideSeen:true,
                onboarding:{version:1,seen:['welcome','connect','delivery','shop','expand','meeting','handoff','rest','tour']}},
            book:{...blank(),credits:60,themes:{city:0,film:1,garden:2},recent:['city','film','garden'],
                parcels:[archived],looks:{pixel:0,'antigravity:plan':2,'cindy:studio':3,key:1,moss:4}}};
        const q = s => document.querySelector('#panel '+s);
        function answer(key, messages) {
            const req = requests.pop();
            if(req?.action!=='dialogue'||req.value!==key) throw Error('Unexpected transcript request');
            window.studioDialogue(req.token, {messages});
        }
        const columns = Array.from({length:24},(_,i)=>'工位'+(i+1));
        const fileNames=['StudioBook.swift','storyCatalog.js','storyCampaign.js','floorShop.js','loungePanel.js','social.js'];
        const fileLinks=fileNames.map(name=>'['+name+'](file:///Users/example/Desktop/mac%20智能桌面/Demo/'+name+'#L12)').join('、');
        const text = ['## 检查宽表格','- **重点** 和 `示例`','',
            '- 已同步更新 '+fileLinks+' 与使用指南。','',
            '|'+columns.join('|')+'|','|'+columns.map(()=>'---').join('|')+'|',
            '|'+columns.map(()=>'已启用').join('|')+'|','',
            '```js','const item = "<b>" + "'+'x'.repeat(220)+'";','```','',
            '<button data-do="archive">不要执行</button>','<script>window.mdExecuted=true</script>',
            '![示例](https://example.invalid/image.jpg)','',
            '长消息，刷新后仍然可以接着读。\n'.repeat(60)].join('\n');
        function validate(container){
            const el=q(container+' .rawText.mdBody');
            if(!el || !['h2','li strong','pre > code','.mdCopy','.mdTable > table'].every(s=>el.querySelector(s)))
                throw Error('Incomplete Markdown in '+container);
            if(el.querySelector('img, script, [data-do=archive]')||window.mdExecuted||
                !el.textContent.includes('<button data-do="archive">'))throw Error('Untrusted markup executed');
            const refs=[...el.querySelectorAll('a.mdFileRef')];
            if(refs.length!==fileNames.length||refs.some((ref,i)=>!ref.textContent.endsWith(fileNames[i])||
                ref.hasAttribute('href')||!ref.title.includes('mac 智能桌面'))||el.textContent.includes('file:///'))
                throw Error('Local file references exposed raw Markdown or navigation');
            const box=el.querySelector('.mdTable');
            box.scrollLeft=45;
            if(box.scrollLeft<1)throw Error('Wide table is not scrollable');
            if([document.querySelector('#panel'),q('.messages'),el].some(n=>n.scrollWidth>n.clientWidth+1))
                throw Error('Overflow in '+container);
        }
        window.StudioOnboarding?.close(false);
        window.StoryCampaign?.close();
        feed(floor);
        act('person','pixel/work');
        answer('pixel/work',[{role:'assistant',text,at:now}]);
        validate('.message');
        q('[data-do=markdownMode]').click();
        if(q('.mdBody')||q('.rawText')?.textContent!==text)throw Error('Original Markdown changed');
        q('[data-do=markdownMode]').click();
        validate('.message');
        q('.messages').scrollTop=50;
        feed({...floor});
        if(Math.abs(q('.messages').scrollTop-50)>1)throw Error('Reader lost position on refresh');
        if(Math.abs(q('.mdTable').scrollLeft-45)>1)throw Error('Table lost position on refresh');
        act('close');
        const discussion={id:'md',provider:'gemini',topic:'检查宽表格',at:now,state:'replied',
            messages:[{speaker:'codex',text:'请检查工位。',at:now-1},{speaker:'gemini',text,at:now}]};
        const guest={...rows[0],id:'guest:md',source:'antigravity',guest:'gemini',parent:'pixel'};
        feed({...floor,rows:[{...rows[0],discussion},guest,...rows.slice(1)]});
        act('discussion','pixel/work');
        validate('.speech:last-child');
        act('close');
        // A meeting, several attachments and older turns used to push both
        // receipt buttons below the panel even when the chat was at its end.
        const parcels=[6,5,4,3,2,1].map(n=>({...archived,id:'report',turn:String(n),
            key:'report/'+n,read:false,at:now+n,discussion:{...discussion,state:'closed'},
            assessment:{grade:'B',reason:'检查虚构布局与阅读位置。'.repeat(60),flags:['verify'],conditions:['verify'],available:1}}));
        const delivered={...floor,book:{...floor.book,parcels}};
        const previews=['图片','视频','文件','图片'].map((kind,i)=>({id:String(i),name:'示例'+i,kind,canPreview:i!==2}));
        feed(delivered);
        act('delivery','report/6');
        window.studioDialogue(reading.token,{name:'会议交付',previews,messages:[{role:'assistant',text,at:now,final:true}]});
        document.querySelector('#toast').hidden=true;
        function visibleAction(action){
            const button=q('[data-do="'+action+'"]'), box=button.getBoundingClientRect();
            const bounds=document.querySelector('#panel').getBoundingClientRect();
            if(!box.height||box.top<bounds.top||box.bottom>bounds.bottom||
               !button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)))
                throw Error('Unreachable receipt control '+action+' '+JSON.stringify({button:box.toJSON(),panel:bounds.toJSON(),hit:document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.outerHTML.slice(0,200)}));
            return button;
        }
        visibleAction('follow');
        visibleAction('archive');
        if(!q('.discussionLink')||q('.messages').clientHeight<70||!q('.resultFiles')||
           !q('.receiptHistory').textContent.includes('共 6 轮'))throw Error('Incomplete delivery');
        const filesButton=()=>visibleAction('toggleFiles');
        const checkFiles=open=>{
            if(filesButton().getAttribute('aria-expanded')!==String(open)||
               filesButton().textContent!=='4 个附件'||!!q('.resultFiles').offsetHeight!==open)
                throw Error('Incorrect attachment visibility');
        };
        checkFiles(false);
        const chat=q('.messages'),height=chat.clientHeight;
        chat.scrollTop=50;
        const helpersButton=()=>visibleAction('toggleHelpers');
        const checkHelpers=open=>{
            if(helpersButton().getAttribute('aria-expanded')!==String(open)||
               !!q('#conversationHelpers').offsetHeight!==open)throw Error('Incorrect helper visibility');
        };
        checkHelpers(false);
        helpersButton().click();checkHelpers(true);
        visibleAction('archive');
        if(q('#conversationHelpers').getBoundingClientRect().bottom>q('.receiptDock').getBoundingClientRect().top||
           chat!==q('.messages')||chat.clientHeight!==height||chat.scrollTop!==50)
            throw Error('Helpers displaced the reading area or actions');
        q('#conversationHelpers').scrollTop=35;
        feed({...delivered});checkHelpers(true);
        if(q('#conversationHelpers').scrollTop!==35||q('.messages').scrollTop!==50||
           document.activeElement!==q('#conversationHelpers'))throw Error('Helpers lost position or focus on refresh');
        document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
        checkHelpers(false);
        if(document.activeElement!==helpersButton())throw Error('Helper Escape lost focus');
        helpersButton().click();checkHelpers(true);
        q('.panelTitle').click();checkHelpers(false);
        helpersButton().click();checkHelpers(true);
        filesButton().click();
        checkHelpers(false);
        checkFiles(true);
        visibleAction('previewFile');
        visibleAction('archive');
        if(q('#receiptFiles').getBoundingClientRect().bottom>q('.receiptDock').getBoundingClientRect().top||
           q('.messages').clientHeight!==height||q('.messages').scrollTop!==50)
            throw Error('Files displaced the reading area or actions');
        q('#receiptFiles').scrollTop=20;
        const fileScroll=q('#receiptFiles').scrollTop;
        feed({...delivered});
        checkFiles(true);
        if(q('#receiptFiles').scrollTop!==fileScroll||Math.abs(q('.messages').scrollTop-50)>1)
            throw Error('Receipt lost position on refresh');
        filesButton().click();
        checkFiles(false);
        helpersButton().click();checkHelpers(true);
        filesButton().click();checkHelpers(false);checkFiles(true);
        helpersButton().click();checkHelpers(true);checkFiles(false);
        helpersButton().click();checkHelpers(false);
        filesButton().click();
        document.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
        checkFiles(false);
        if(document.activeElement!==filesButton()||q('.messages').scrollTop!==50)throw Error('Escape lost reading position');
        filesButton().click();
        q('.panelTitle').click();
        checkFiles(false);
        feed({...delivered});
        checkFiles(false);
        visibleAction('archive');
        filesButton().click();
        helpersButton().click();checkHelpers(true);checkFiles(false);
        q('[data-key="report/5"]').click();
        window.studioDialogue(reading.token,{previews,messages:[]});
        checkFiles(false);
        checkHelpers(false);
        if(q('[data-do=archive]'))throw Error('Older receipt allowed bulk archive');
        visibleAction('delivery').click();
        if(visibleAction('archive').dataset.key!=='report/6')throw Error('Wrong latest receipt');
        act('close');
        feed(floor);
        act('original');
        window.stepReplay(8000);
        act('mail');
        q('[data-do=letter]').click();
        answer('pixel/old',[{role:'assistant',text,at:archived.at,final:true}]);
        if(q('[data-do=toggleFiles]'))throw Error('File toggle without attachments');
        validate('.message.final');
        act('close');
        if(reading||q('.rawText'))throw Error('Transcript retained after close');
        act('letter','pixel/old');
        const sample=['### 3. 验证结果','',
            '- 已同步更新 '+fileLinks+' 与使用指南。',
            '- JS 单测、Swift 账本单测以及 WebKit 界面测试 `StorySmoke` 全部通过。'].join('\n');
        answer('pixel/old',[{role:'user',text:'同步项目更新并说明验证结果。',at:archived.at-20},
            {role:'assistant',text:sample,at:archived.at,final:true}]);
        q('.messages').scrollTop=0;
        document.querySelector('#toast').hidden=true;
        window.stepReplay(500);
        """#)
    try await Task.sleep(nanoseconds: 240_000_000)
    let config = WKSnapshotConfiguration()
    config.afterScreenUpdates = true
    config.snapshotWidth = NSNumber(value:web.bounds.width / (web.window?.backingScaleFactor ?? 1))
    let shot = try await web.takeSnapshot(configuration:config)
    guard let tiff = shot.tiffRepresentation,
          let png = NSBitmapImageRep(data:tiff)?.representation(using:.png, properties:[:])
    else { throw CocoaError(.fileWriteUnknown) }
    let output = URL(fileURLWithPath:FileManager.default.currentDirectoryPath)
        .appendingPathComponent(".build/markdown-preview.png")
    try png.write(to:output)
    print("PASS Markdown transcript, original text, wide tables, refresh, escaped input, meeting and archive")
}
