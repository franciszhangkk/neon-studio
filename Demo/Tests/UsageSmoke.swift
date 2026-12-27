import AppKit
import WebKit

/// No account or project screenshot is taken by --usage-live.
@MainActor func usageSmoke(_ web: WKWebView,live:Bool) async throws {
    if live {
        let result=try await web.callAsyncJavaScript("""
            document.querySelector('nav [data-do=usage]').click();
            for(let n=0;n<240&&(!usageData||usageBusy);n++)await new Promise(resolve=>setTimeout(resolve,100));
            if(usageBusy||!usageData||document.querySelectorAll('.usageCard').length!==Object.keys(platforms).length)throw Error('Missing live counters');
            const result=Object.values(usageData.platforms);
            if(!result.every(p=>p.days&&p.threads))throw Error('No local days for one or more providers');
            if(result.some(p=>Object.keys(p.threads).some(k=>!Object.hasOwn(live.book.looks,k))))throw Error('Unknown staff');
            const ag=usageData.platforms.antigravity;
            if(ag.quotas.length){
                const card=document.querySelector('[data-do=usageDetail][data-key=antigravity]').closest('.usageCard');
                if(card.querySelectorAll('.usageQuota').length!==ag.quotas.length||
                   card.querySelector('[data-do=sources]')||!card.textContent.includes(ag.balanceNote))
                  throw Error('Missing CLI quota source or stale login hint');
            }
            return [ag.quotas.length,ag.login,ag.balanceNote.includes('会议室'),result.map(p=>Object.keys(p.days).length)];
        """,arguments:[:],contentWorld:.page)
        print("PASS live usage panel [CLI windows, login required, meeting profile, days by provider]",result ?? "")
        return
    }
    _=try await web.evaluateJavaScript("""
        window.stubFeed=window.studioFeed;
        window.studioFeed=()=>{};
        act('replay');clearTimeout(replayTimer);
        const at=Date.now()/1000;
        const work=(id,source,studio)=>({id,turn:'turn',source,studio,parent:'',start:at,at,state:'working',step:'模拟任务',log:[]});
        const rows=[work('a','codex','play'),work('antigravity:b','antigravity','film'),work('cindy:c','cindy','garden')];
        const book={...blank(),credits:50,looks:{a:0,'antigravity:b':1,'cindy:c':2},badges:{a:0,'antigravity:b':1,'cindy:c':2},
            recent:['play','film','garden'],themes:{play:0,film:1,garden:2}};
        stubFeed({rows,book,discussionStatus:{gemini:false,cindy:false,paused:false},names:{play:'像素城计划',film:'夜航短片',garden:'灵感资料库'},online:Object.keys(platforms),cindyBridge:true,prefs:{cute:true,quick:true}});
        act('replay');act('original');
        document.querySelector('#toast').hidden=true;
        const days=['2026-12-11','2026-12-12','2026-12-13','2026-12-14','2026-12-15','2026-12-16','2026-12-17'];
        function source(id,ns,note,quotas,login=false){
           const tally=Object.fromEntries(days.map((d,i)=>[d,ns[i]]).filter(([,n])=>n!=null));
           return {days:tally,threads:{[id]:tally},tokenNote:'本机统计，含缓存读写',quotas,balanceNote:note,login};
        }
        window.exampleReport={days,at,busy:false,platforms:{
          codex:source('a',[1200438,4200200,6729832,11509245,2400332,8510483,6321944],'本机仅提供额度比例，未提供点数余额',
             [{title:'7 天额度',value:'剩余 64%',fraction:.64,asOf:at-63,resetsAt:at+268200}]),
          antigravity:source('antigravity:b',[null,498877,1167789,0,730557,883299,2110485],'连接 Gemini 后可同步模型额度',[],true),
          cindy:source('cindy:c',[530785,null,782167,581012,419922,920478,812516],'Cindy 菜单栏读数，订阅额度另计',
             [{title:'Cindy 钱包',value:'CNY 36.50',asOf:at-216}])}};
        exampleReport.platforms.deepseek=source('deepseek:session-demo',[null,null,1200,0,50,7200,81],'Harness 本机记录',[]);
        exampleReport.platforms.codex.cached={[days[6]]:5710012};
        document.querySelector('nav [data-do=usage]').click();
        usageFeed(exampleReport);window.stepReplay(600);
        const q=s=>document.querySelector(s);
        if(!q('.usagePanel')?.textContent.includes('6,321,944')||!q('.usageCard [data-do=sources]'))throw Error('Missing counters');
        q('.usageCard [data-do=sources]').click();
        if(panel!=='sources'||document.querySelectorAll('[data-do=geminiLogin]').length!==1)throw Error('Login destination');
        act('usage');usageFeed(exampleReport);
        act('usageDay',days[0]);
        if(!q('.usagePanel').textContent.includes('暂无记录')||!q('.usagePanel').textContent.includes('CNY 36.50'))throw Error('Missing != 0 or historical balance');
        act('usageDay',days[3]);
        if(![...document.querySelectorAll('.usageTop strong')].some(e=>e.textContent==='0'))throw Error('zero missing');
        act('usageDay',days[6]);act('usageDetail','codex');
        if(!q('.usageStaff')?.textContent.includes('6,321,944'))throw Error('Employee value');
        if(!q('.usageParts')?.textContent.includes('5,710,012')||!q('.usageParts').textContent.includes('611,932'))throw Error('Cache breakdown');
        act('usageDetail','codex');window.stepReplay(700);
        if(q('.usagePanel').scrollWidth>q('.usagePanel').clientWidth+1)throw Error('Overflow');
        q('.usageToolbar>b').textContent='近 7 天 · 示例数据';
        true
    """)
    try await Task.sleep(nanoseconds:240_000_000)
    let cfg=WKSnapshotConfiguration()
    cfg.snapshotWidth=NSNumber(value:web.bounds.width / (web.window?.backingScaleFactor ?? 1))
    let shot=try await web.takeSnapshot(configuration:cfg)
    let image=NSBitmapImageRep(data:shot.tiffRepresentation!)!.representation(using:.png,properties:[:])!
    try image.write(to:URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent(".build/usage-preview.png"))
    _=try await web.evaluateJavaScript("""
        act('close');act('manager','manager:codex');
        if(!q('.usageLink')?.textContent.includes('6,321,944'))throw Error('Supervisor value');
        act('person','a/turn');act('tab','work');
        if(!q('.usageLink')?.textContent.includes('6,321,944'))throw Error('Person value');
        q('.usageLink').click();
        if(!q('.usageStaff')||usageDetail!=='codex')throw Error('Deep link');
        act('usageRefresh');if(!usageBusy)throw Error('Missing manual refresh');
        usageFeed({...exampleReport,days:[...days.slice(1),'2026-12-18']});
        if(usageDay!=='2026-12-18')throw Error('Midnight rollover');
        act('replay');act('usage');
        if(q('#panel').textContent.includes('CNY')||!q('[data-do=usageLive]'))throw Error('Live data leaked into demo');
        act('usageLive');if(sim||panel!=='usage')throw Error('Return to live');
        true
    """)
    web.pageZoom=web.bounds.width / 650
    try await Task.sleep(nanoseconds:240_000_000)
    _=try await web.evaluateJavaScript("""
        exampleReport.platforms.codex.days[days[6]]=529871352;
        usageFeed(exampleReport);
        if(['.usagePanel','.usageTop','footer'].some(s=>q(s).scrollWidth>q(s).clientWidth+1))throw Error('Overflow at minimum size');
        if(q('nav [data-do=usage]').getBoundingClientRect().right>innerWidth)throw Error('Usage button missing');
        true
    """)
    print("PASS fixture usage, missing vs zero, date switching, employee detail, refresh, date rollover, replay isolation")
}
