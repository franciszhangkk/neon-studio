import AppKit
import WebKit

// Compile with swiftc -module-cache-path .build/Modules -parse-as-library
// Demo/Tests/DuplexSmoke.swift -o .build/duplex-live. Run from the repository root.
// The mock implements only outgoing message recording. No ledger, files from
// providers, real conversations, or app process are needed.
@MainActor final class MockOffice:NSObject,WKScriptMessageHandler {
    var actions=[String]()
    func userContentController(_ controller:WKUserContentController,didReceive message:WKScriptMessage) {
        let body=message.body as? [String:Any]
        let name=body?["action"] as? String ?? "invalid"
        let value=body?["value"] as? String ?? ""
        if name=="collectPhoto" {
            let shot=(try? JSONSerialization.jsonObject(with:Data(value.utf8))) as? [String:Any]
            let valid=shot?["room"] as? String=="garden" && (shot?["manual"] as? Bool)==true && shot?["id"] != nil
            actions.append(valid ? name : "invalid capture")
        } else { actions.append(value.isEmpty ? name : name+" "+value) }
    }
}

@MainActor final class LiveDuplex {
    let office=MockOffice()
    let web:WKWebView
    var stage="load"
    let entry=URL(fileURLWithPath:FileManager.default.currentDirectoryPath).appendingPathComponent("Demo/Web/index.html")

    init() {
        let config=WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.add(office,name:"office")
        config.userContentController.addUserScript(WKUserScript(source:#"""
        (()=>{
            const errors=[];
            window.addEventListener('error',e=>errors.push([e.message||'resource',e.filename||e.target?.src||e.target?.href,e.lineno]),true);
            window.addEventListener('unhandledrejection',e=>errors.push(['promise',String(e.reason)]));
            // Scope and evening activity tests should be reproducible at noon too.
            const NativeDate=Date;
            window.Date=class extends NativeDate {
                constructor(...args){super(...args);if(!args.length)this.setHours(21,30,0,0)}
            };
            const frames=new Map();
            let time=0,frameID=0;
            Object.defineProperty(document,'hidden',{get:()=>false});
            Object.defineProperty(performance,'now',{value:()=>time,configurable:true});
            // Keep a nonzero trip interval when the host has Reduce Motion on.
            const media=window.matchMedia.bind(window);
            window.matchMedia=q=>media(q.includes('prefers-reduced-motion')?'not all':q);
            window.requestAnimationFrame=fn=>{frames.set(++frameID,fn);return frameID};
            window.cancelAnimationFrame=id=>frames.delete(id);
            window.stepReplay=ms=>{
                const count=Math.max(1,Math.ceil(ms/90));
                for(let i=0;i<count;i++){
                    const batch=[...frames.values()];frames.clear();
                    time+=ms/count;
                    for(const fn of batch)fn(time)
                }
            };
            const eq=(value,reason)=>{if(!value)throw Error(reason)};
            function visible(b){
                return !!b&&!b.disabled&&b.getClientRects().length>0&&getComputedStyle(b).visibility!=='hidden'
            }
            function button(kind,key){
                return [...document.querySelectorAll('[data-do="duplex'+kind+'"][data-key="'+key+'"]')].find(visible)
            }
            function tap(kind,key){
                const b=button(kind,key);
                eq(b,'Missing enabled '+kind+'/'+key);
                b.click()
            }
            const id='offline',key=id+'/one';
            let baseline='';
            function feed(state,credits=250,owned=false) {
                const at=Math.floor(Date.now()/1000)-10;
                const who={id,studio:'test',source:'codex'};
                const unread=state==='done';
                const receipt={...who,turn:'one',key,at,assistants:0,read:!unread};
                const row={...who,state,parent:'',turn:unread?'one':'two',start:at-5,at,step:'离线验证',log:[]};
                if(state==='waiting')row.waitingKind='approval';
                const book={...blank(),story:{initialized:true,welcome:true,noticeShown:true},credits,badges:{[id]:1},looks:{[id]:2},recent:['test'],parcels:[receipt],
                    social:{rooms:owned?['cafe']:[],prices:{cafe:30,roof:40,games:50,spa:60},bonds:[]}};
                if(owned)Object.assign(book.leisure,{cat:true,catDays:2,garden:true,days:5});
                const model={project:'测试项目',names:{test:'本机测试'},online:['codex'],prefs:{
                    onboarding:{version:1,seen:['welcome','connect','delivery','shop','expand','meeting','handoff','rest','tour']},
                    cute:true,quick:false,phase:'night',weather:'clear'},
                    rows:state==='archived'?[]:[row],book,pinned:false,issue:'',warning:''};
                window.studioFeed(model);
                baseline=JSON.stringify(live);
                stepReplay(250)
            }
            function unchanged(){
                eq(JSON.stringify(live)===baseline,'Live data changed without a new feed')
            }
            function grounded(){
                eq(!Duplex.guestId,'Unexpected passenger '+Duplex.guestId);
                eq(!button('Staff','up')&&!button('Staff','down'),'Ineligible employee can use the lift');
                eq(!visible(document.getElementById('liftCar')),'Lift animation still present')
            }
            function both(){
                act('close');
                act('duplexView','both');
                stepReplay(800);
                eq(Duplex.mode==='both','Both floors not available')
            }
            window.fixture={eq,id,key,visible,button,tap,feed,unchanged,grounded,both,
                check(){eq(!errors.length,'Web error '+JSON.stringify(errors))},
                report(){
                    return JSON.stringify({errors,room:window.Duplex?.room,mode:window.Duplex?.mode,
                      guest:window.Duplex?.guestId,buttons:[...document.querySelectorAll('button[data-do^="duplex"]')].filter(visible).map(b=>b.dataset.do+'/'+b.dataset.key),
                      panel:document.getElementById('panel')?.querySelector('h2')?.textContent,
                      status:document.getElementById('headline')?.textContent,liveEmployees:window.scene?.duplexRoster?.().map(p=>p.id).filter(Boolean)})
                }}
        })()
        """#,injectionTime:.atDocumentStart,forMainFrameOnly:true))
        web=WKWebView(frame:CGRect(x:0,y:0,width:1100,height:805),configuration:config)
    }
    func fail(_ detail:String)->NSError {
        NSError(domain:"LiveDuplex",code:1,userInfo:[NSLocalizedDescriptionKey:detail])
    }
    func pause(_ ms:Int) async throws {
        try await Task.sleep(nanoseconds:UInt64(ms)*1_000_000)
    }
    func load() async throws {
        guard FileManager.default.fileExists(atPath:entry.path) else {throw fail("Missing "+entry.path)}
        // Match StudioDisplay.install so the test observes the actual city snapshot.
        let roster=try String(contentsOf:entry.deletingLastPathComponent().appendingPathComponent("desktopRoster.js"),encoding:.utf8)
        web.configuration.userContentController.addUserScript(WKUserScript(source:roster,injectionTime:.atDocumentEnd,forMainFrameOnly:true))
        web.loadFileURL(entry,allowingReadAccessTo:entry.deletingLastPathComponent())
        for _ in 0..<100 {
            try await pause(100)
            if office.actions.contains("ready"),
               (try? await web.evaluateJavaScript("!!bridge && sim===null && typeof studioFeed==='function' && !!window.Duplex")) as? Bool == true {
                _=try await web.callAsyncJavaScript("""
                    if(!await window.crewReady)throw Error('Character artwork unavailable');
                    fixture.check();
                    """,arguments:[:],contentWorld:.page)
                return
            }
        }
        throw fail("Missing ready event or Duplex/studioFeed interface")
    }
    func run(_ label:String,_ code:String,allow:[String]=[],require:[String]=[],pauseFor ms:Int=80) async throws {
        stage=label
        let index=office.actions.count
        _=try await web.evaluateJavaScript("""
        (()=>{
          const {eq,id,key,button,tap,feed,unchanged,grounded,both,visible}=fixture;
          \(code)
          fixture.check()
        })()
        """)
        try await pause(ms)
        _=try await web.evaluateJavaScript("fixture.check()")
        let got=Array(office.actions.dropFirst(index))
        guard got.allSatisfy({allow.contains($0) || require.contains($0)}),
              require.allSatisfy({name in got.filter{$0==name}.count==1}) else {
            throw fail("Unexpected bridge messages \(got), required \(require), allowed \(allow)")
        }
        print("PASS",label,got)
    }
    func testPastimes() async throws {
        try await run("wish pin only","""
            feed('working',20);$('#wishButton').click();eq(panel==='pastimes','open');
            $('#panel [data-do=wishPin][data-key=cafe]').click();
            eq($('#panel').textContent.includes('商店选购：30 金币')&&$('#panel').textContent.includes('当前余额 20 金币'),'shop option');
            eq($('#panel').textContent.includes('支线 · 自选目标与发现')&&$('#panel').textContent.includes('故事第一或第二章也会获得'),'story option');
            const names=[...$('#panel').querySelectorAll('.wishVoice strong')].map(el=>el.textContent);
            eq(names.filter(n=>n==='小澈').length===4&&names.filter(n=>n==='小满').length===4,'wish voices');
            unchanged()
            """,require:["playMemory cafe.0.0.0"])
        try await run("demo","""
            $('#zones [data-do=wishDemo]').click();stepReplay(5000);
            const kinds=new Set();
            for(let i=0;i<7;i++){
               for(const p of people.filter(p=>p.state==='working'))kinds.add(WorkFlair.style(p,DeskStatus.action(p)));
               $('#panel [data-do=wishJobs]').click();stepReplay(400)
            }
            eq(kinds.size===7&&!kinds.has(''),'missing desk roles '+[...kinds]);
            eq(sim.playDemo&&panel==='pastimes','demo');unchanged()
            """)
        try await run("goal","""
            act('wishPin','pond');act('wishPin','cafe');stepReplay(1000);
            eq(sim.book.credits===20,'swapping goals spent points');unchanged()
            """)
        try await run("store","""
            act('wishDay');act('wishShop','cafe');stepReplay(300);
            eq(sim.book.credits===30&&panel==='shop','shop');
            eq(visible($('#panel [data-do=floorBuy][data-key="cafe/0"]')),'buy');unchanged()
            """)
        try await run("confirm","""
            $('#panel [data-do=floorBuy]').click();stepReplay(1000);act('pastimes');stepReplay(1000);
            eq(sim.book.credits===0&&$('#panel').textContent.includes('心愿实现'),'celebrate');unchanged()
            """)
        try await run("garden","""
            act('wishClear');act('pastimes','tales');act('wishPage','garden');act('wishEnd','garden');stepReplay(400);
            eq($('#panel').textContent.includes('雏菊书签'),'bookmark');unchanged()
            """)
        try await run("work","""
            act('close');act('duplexView','work');stepReplay(3500)
            """)
        try await run("all floors and isolated return","""
            const b=sim.book;
            b.decor.layout.cat[4]=0;b.decor.layout.spa[5]=0;
            act('pastimes','tales');act('wishPage','cat');
            eq($('#panel').textContent.includes('去摆回彩虹毛线'),'stored');
            b.decor.layout={cat:{1:1,4:1},cafe:{1:1,6:1},spa:{4:1,5:2},games:{2:1,5:1},garden:{}};
            render();
            for(const r of ['cat','cafe','games','spa']){
              act('pastimes','tales');act('wishPage',r);stepReplay(150);act('wishEnd',r);stepReplay(150);
              eq($('#wishScene')&&$('.wishGift'),'ending '+r);
            }
            b.decor.layout={};render();act('pastimes','tales');
            eq($('#panel').textContent.includes('5 / 5'),'memories');
            act('replay');act('pastimes');stepReplay(200);unchanged();
            eq(!sim&&$('#panel').textContent.includes('当前余额 20 金币')&&!$('#wishButton').classList.contains('hasNews'),'isolated return')
            """)
        try await run("confirmed live purchase, no automatic spend","""
            feed('working',30,false);stepReplay(100);
            eq(!$('#wishScene'),'just enough money is not a purchase');unchanged();
            const next=JSON.parse(JSON.stringify(live));
            next.book.social.rooms=['cafe'];next.book.credits=0;
            studioFeed(next);stepReplay(200);eq($('#wishScene'),'missing live letter');
            act('wishClear');eq(!live.book.credits,'clearing spent points')
            """,require:["playMemory .0.0.0"])
        try await run("confirmed furniture discovery and collection","""
            const next=JSON.parse(JSON.stringify(live));
            next.book.decor={...FloorShop.fresh(),layout:{garden:{4:1,6:0}}};
            studioFeed(next);act('pastimes','tales');act('wishPage','garden');
            eq(!$('#wishScene'),'stored item counted');
            const placed=JSON.parse(JSON.stringify(next));
            placed.book.decor.layout.garden[6]=2;
            studioFeed(placed);stepReplay(250);eq($('#wishScene'),'confirmed furniture missing');
            act('wishEnd','garden');studioFeed(next);stepReplay(300);
            eq($('#panel').textContent.includes('雏菊书签'),'lost discovery');
            act('close')
            """,require:["playMemory .0.1.0","playMemory .0.1.1"])
    }
    func test() async throws {
        try await load()
        if CommandLine.arguments.contains("--pastimes") {
            try await testPastimes()
            return
        }
        try await run("live feed, empty facilities","""
            feed('done');both();stepReplay(3500);
            eq(bridge&&ready&&!sim&&data()===live,'Not in live mode');
            eq(!live.book.leisure.cat&&!live.book.leisure.garden&&!live.book.social.rooms.length,'Fixture already owns a room');
            eq(live.book.credits>60,'Need sufficient credits to distinguish a purchase from insufficient funds');
            eq(Duplex.room==='garden','Default terrace missing');
            grounded();unchanged();
            """)
        for floor in ["cat","cafe","games","spa"] {
            try await run("locked "+floor+" opens no paid floor","""
                const room='\(floor)';
                eq(button('Floor',room)?.classList.contains('locked'),'Missing lock on '+room);
                tap('Floor',room);stepReplay(950);
                eq(!sim&&Duplex.room!==room,'Entered locked room '+room);
                const purchase=document.querySelector('#panel [data-do=floorBuy][data-key="'+room+'/0"]');
                eq(visible(purchase),'Missing separate purchase confirmation for '+room);
                act('floorPick',room+'/3');
                eq(document.querySelector('#panel [data-do=floorBuy]').disabled,'Skipped the room and earlier levels');
                act('floorBuy',room+'/3');
                unchanged();
                both();
                eq(Duplex.room==='garden','Returned to an unowned floor');
                grounded();unchanged();
                """)
        }
        try await run("pending delivery blocks direct and visible lift actions","""
            feed('done',160,true);both();stepReplay(3200);
            eq(deliveries.length===1&&deliveries[0].key===key,'Expected one live delivery');
            grounded();
            act('duplexStaff','up');stepReplay(3400);
            grounded();unchanged();
            """)
        try await run("inspect real delivery without archiving","""
            tap('Staff','claim');stepReplay(150);
            eq(panel==='letter'&&selected===key&&reading?.key===key,'Claim did not open the real receipt');
            eq(!live.book.parcels[0].read,'Inspecting a delivery marked it read');
            grounded();unchanged();
            """,require:["dialogue offline/one"])
        try await run("archive only by explicit click, await native acknowledgement","""
            studioDialogue(reading.token,{name:'离线测试',messages:[{role:'assistant',text:'模拟交付正文',final:true,at:live.book.parcels[0].at}]});
            const b=document.querySelector('#panel [data-do="archive"]');
            eq(visible(b)&&b.dataset.key===key,'Explicit archive button missing');
            b.click();stepReplay(900);
            eq(!live.book.parcels[0].read,'Unacknowledged archive changed the live book');
            grounded();unchanged();
            """,require:["archive offline/one"])
        try await run("native archive makes employee eligible after exit","""
            feed('archived',160,true);
            for(let i=0;i<120&&!AfterHours.car;i++)stepReplay(100);
            eq(!panel&&!deliveries.length,'Receipt was not closed on acknowledgement');
            eq(AfterHours.car?.reason==='delivery'&&scene.duplexRoster().some(p=>p.id===id),'Archived employee unavailable');
            unchanged();
            """,allow:["releasePictures"])
        try await run("automatic departure in live mode","""
            stepReplay(530);
            eq(AfterHours.trip?.auto,'Expected automatic trip after archive');
            eq(Duplex.guestId===id&&visible(document.getElementById('liftCar')),'Expected a passenger in transit');
            unchanged();
            """)
        try await run("new task cancels trip before arrival","""
            feed('working',160,true);grounded();
            eq(people.some(p=>p.id===id&&p.turn==='two'&&busy(p)),'New task missing from work floor');
            stepReplay(6200);grounded();
            eq(!scene.duplexRoster().some(p=>p.id===id),'On-duty worker available in lounge');
            unchanged();
            """)
        try await run("arrive, then return to a waiting task","""
            feed('archived',160,true);stepReplay(8200);
            if(!AfterHours.trip)tap('Staff','up');stepReplay(4200);
            eq(Duplex.guestId===id&&button('Staff','down'),'Employee never arrived');
            feed('waiting',160,true);stepReplay(3600);
            grounded();
            eq(people.some(p=>p.id===id&&p.state==='waiting'),'Waiting task not restored');
            unchanged();
            """)
        try await run("start isolated demo while connected","""
            feed('working',160,true);
            tap('Floor','cafe');tap('View','rest');stepReplay(680);
            eq(Duplex.room==='cafe'&&Duplex.mode==='rest','Owned live floor inaccessible');
            const menu=document.getElementById('duplexMenu');menu.open=true;
            menu.querySelector('#demoMenu').open=true;
            const demo=menu.querySelector('[data-do="duplexDemo"]');
            eq(visible(demo),'Demo entry not visible');demo.click();stepReplay(2500);
            eq(sim?.duplexDemo&&data()===sim&&bridge,'Demo did not start over live feed');
            eq(document.getElementById('notice').disabled,'False approval warning before live request');
            eq(!sim.book.social.rooms.length&&!sim.book.leisure.cat&&!sim.book.leisure.garden,'Free facilities on new save');
            eq(!Duplex.guests.length&&!button('Play','guest0'),'Decorative guest appeared');
            const buy=(k,n=0)=>{act('floorShop',k);act('floorBuy',k+'/'+n);stepReplay(500)};
            buy('cat');
            eq(sim.book.credits===0&&sim.book.leisure.cat,'Expected the cat purchase');
            act('floorShop','games');
            act('floorBuy','games/0');
            eq(!sim.book.social.rooms.includes('games'),'Overdraft');
            for(let j=0;j<5;j++)act('floorEarn');
            buy('games');
            eq(sim.book.credits===0&&sim.book.social.rooms.join()==='games','Unexpected new rooms');
            tap('Floor','garden');stepReplay(420);
            const beam=document.getElementById('duplexBeam');
            beam.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown'}));
            eq(beam.getAttribute('aria-valuenow')==='44','Divider did not resize');
            beam.dispatchEvent(new MouseEvent('dblclick'));
            eq(beam.getAttribute('aria-valuenow')==='43','Divider did not reset');
            const worker=document.querySelector('#overlay [data-do=person][data-key="play/play"]');
            eq(visible(worker),'Missing interactive employee');
            worker.click();stepReplay(400);
            tap('Cheer','play/play');
            eq(document.querySelector('.cheerMark')&&panel==='person','Encouragement missing');
            tap('Floor','games');stepReplay(430);
            eq(panel==='person'&&selected==='play/play','Lost selection on floor change');
            tap('View','work');stepReplay(430);
            eq(panel==='person'&&selected==='play/play','Lost selection on zoom');
            tap('View','both');stepReplay(430);
            eq(panel==='person'&&selected==='play/play','Lost selection on restore');
            act('close');stepReplay(300);
            act('socialPreview','games');stepReplay(3100);
            eq(SocialLife.open&&sim.book.social.bonds[0].points===3,'Preview changed friendship');
            document.querySelector('#socialDock [data-do=duplexReturn]').click();stepReplay(440);
            eq(!SocialLife.open&&Duplex.room==='games'&&Duplex.split,'Return from friends failed');
            tap('Floor','garden');stepReplay(450);
            tap('Staff','claim');stepReplay(12200);
            eq(AfterHours.trip?.auto&&AfterHours.trip.friends&&Duplex.guests.length===2&&Duplex.room==='cat','No automatic buddy trip to the preferred room');
            eq(Duplex.guests.every(p=>p.id&&!scene.loungeRoster().some(q=>p.id===q.id)),'Duplicate or fake visitors');
            for(let i=0;i<2;i++){
              tap('Play','guest'+i);
              eq(panel==='breakHub'&&document.querySelector('.restPortrait b').textContent===Duplex.guests[i].name,'Wrong visitor');
              act('close')
            }
            act('breakPair');stepReplay(330);act('breakPair');
            eq(sim.book.social.bonds[0].points===4,'Double reward for the same meeting');
            eq(Duplex.guestId&&Duplex.guestId!==id,'Demo used the live employee');
            tap('Floor','games');stepReplay(1150);
            eq(!button('Play','guest0')&&AfterHours.trip.room==='cat','Changing floor teleported the guests');
            act('breakMove','games');stepReplay(600);
            eq(button('Play','guest0')&&AfterHours.trip.room==='games','Moving guests failed');
            unchanged();
            """,pauseFor:700)
        try await run("demo play stays local and new live data stays separate","""
            eq(Duplex.room==='games','Demo floor unavailable');
            tap('Play','play');stepReplay(1900);
            unchanged();
            const demo=sim,guest=Duplex.guestId,book=JSON.stringify(sim.book);
            feed('waiting',173,true);
            eq(sim===demo&&JSON.stringify(sim.book)===book&&Duplex.room==='games'&&guest&&Duplex.guestId===guest,'Live update changed the demo');
            eq(live.book.credits===173&&visible(document.getElementById('notice')),'Live update missing while in demo');
            unchanged();
            """)
        try await run("exit to latest live snapshot, discard demo trip and unlocks","""
            const exit=document.getElementById('replay');
            eq(visible(exit),'Exit unavailable');exit.click();stepReplay(3800);
            eq(!sim&&data()===live&&bridge,'Live feed not restored');
            eq(document.getElementById('credits').textContent==='173'&&live.book.credits===173,'Displayed stale balance');
            eq(people.some(p=>p.id===id&&p.state==='waiting'),'Live employee not restored');
            eq(Duplex.room==='cafe'&&Duplex.mode==='rest'&&live.book.social.rooms.join(',')==='cafe','Demo floor replaced live view or ownership');
            grounded();unchanged();
            both();tap('Floor','games');stepReplay(1100);
            eq(Duplex.room!=='games','Locked floor became accessible after replay');
            unchanged();
            """)
        try await run("first planter and four shifts choose individual hobbies","""
            act('duplexDemo');stepReplay(2000);
            eq(!button('Play','water'),'Watering appeared on bare deck');
            function add(k,n,price){
                act('floorShop',k);
                for(let left=price-sim.book.credits;left>0;left-=10)act('floorEarn');
                act('floorBuy',k+'/'+n);stepReplay(450)
            }
            add('garden',1,10);
            tap('Play','water');stepReplay(1000);
            eq(sim.book.credits===20,'Watering changed balance');
            add('cat',0,30);add('games',0,50);add('cafe',0,30);add('pond',0,60);
            for(const [who,room] of [['a','cat'],['b','garden'],['c','games'],['d','cafe']]){
                const old=sim.book.credits;
                if(who!=='a'){
                    act('breakHub');tap('Shift',who);act('duplexShift',who);
                    eq(sim.book.credits===old+10,'Repeated shift was not blocked');
                    stepReplay(3200)
                }
                eq(deliveries.length===1&&deliveries[0].id===who&&!AfterHours.trip,'Missing receipt or left before archive');
                tap('Staff','claim');stepReplay(14000);
                eq(AfterHours.trip?.auto&&Duplex.guestId===who&&Duplex.room===room,'Incorrect automatic stop for '+who);
                if(who==='b')eq(AfterHours.trip.activity==='feed','Wrong rooftop hobby');
                tap('Staff','down');stepReplay(3000)
            }
            unchanged();act('replay');stepReplay(900);
            """)
        try await run("rooftop extras cost points, do not depend on a pond and never charge twice","""
            act('duplexDemo');stepReplay(600);
            for(const [k,price] of [['scope',30],['grill',40]]){
                act('floorShop','garden');
                const pick=()=>document.querySelector('#panel [data-do=floorPick][data-key="'+k+'/0"]');
                pick().click();
                eq(!sim.book.leisure[k],'Preview unlocked the prop');
                if(sim.book.credits<price){
                    eq(document.querySelector('#panel [data-do=floorBuy]').disabled,'Unaffordable quote');
                    for(let n=sim.book.credits;n<price;n+=10)act('floorEarn')
                }
                const buy=document.querySelector('#panel [data-do=floorBuy][data-key="'+k+'/0"]');
                eq(visible(buy),'Missing '+k+' quote');
                buy.click();buy.click();stepReplay(500);
                eq(sim.book.leisure[k]&&sim.book.credits===0&&!sim.book.leisure.garden,'Invalid simulated purchase')
            }
            unchanged();act('replay');stepReplay(650);
            """)
        try await run("independent rooms, all seventeen clickable employees, activities, silent return and isolated preview","""
            const menu=document.getElementById('duplexMenu');menu.open=true;
            menu.querySelector('#demoMenu').open=true;
            const entry=menu.querySelector('[data-do=duplexLife]');
            eq(visible(entry),'Demo menu entry missing');entry.click();stepReplay(4100);
            eq(sim.lifeDemo&&AfterHours.trips.length===11&&Duplex.guests.length===17,'Not all five rooms filled');
            eq(new Set(Duplex.guests.map(p=>p.id)).size===17,'Duplicate actor');
            eq(new Set(Duplex.guests.map(p=>p.source+'/'+p.style)).size===17,'Reused demonstration outfit');
            const roof=AfterHours.resting('garden');
            eq(roof.map(t=>t.zone).join()==='pond,patio,bench','Misplaced rooftop groups');
            eq(roof.map(t=>t.actions[0]).join()==='feed,grill,chat','Missing simultaneous activities');
            eq(Duplex.room==='garden','Ambient car changed the camera');
            const initial=AfterHours.at('garden').elapsed;
            const nonSocial=()=>JSON.stringify(sim.book,(k,v)=>k==='bonds'||k==='polaroids'?undefined:v);
            const before=nonSocial();
            for(const [room,action] of [['garden','scope'],['cat','nap'],['cafe','brew'],['games','arcade'],['spa','spa']]){
                tap('Floor',room);stepReplay(540);
                const t=AfterHours.at(room);
                const occupants=AfterHours.resting(room).flatMap(t=>t.guests);
                eq(+button('Floor',room).dataset.people===occupants.length,'Wrong floor count '+room);
                for(const [i,p] of occupants.entries()){
                    const target=button('Play','guest'+i),r=target.getBoundingClientRect();
                    const reach=parseFloat(getComputedStyle(target).getPropertyValue('--reach'));
                    eq(target.contains(document.elementFromPoint(r.x+r.width/2,r.bottom-reach*.56)),'Body blocked for '+p.name);
                    target.click();
                    eq(panel==='breakHub'&&document.querySelector('#panel .restPortrait b')?.textContent===p.name,'Wrong guest card');
                    act('close')
                }
                if(room!=='spa'){
                    tap('Play','guest0');
                    document.querySelector('#panel [data-do=breakActivity][data-key="'+action+'"]').click();
                    stepReplay(1550);
                    eq(!panel&&t.actions[0]===action,'No interaction with '+action)
                }
            }
            act('breakHub');
            const timer=()=>document.querySelector('#panel [data-left]')?.textContent;
            const left=timer();stepReplay(2200);
            eq(left&&timer()!==left,'Remaining time stopped in overview');
            const stops=document.querySelectorAll('#panel .stopRow[data-do=breakVisit]');
            eq(stops.length===11&&AfterHours.at('garden').elapsed>initial+7,'Other rooms paused');
            const grill=roof[1],who=grill.guests[0].id;
            [...stops].find(v=>v.dataset.key===who).click();stepReplay(580);
            eq(Duplex.room==='garden'&&panel==='breakHub','Overview link did not follow the selected guests');
            act('duplexStaff','down');stepReplay(3000);
            eq(AfterHours.trips.length===10&&AfterHours.resting('garden').length===2&&
                AfterHours.present('b')&&AfterHours.present('l')&&!AfterHours.present(who),'Returned the wrong group');
            eq(button('Floor','garden').dataset.people==='4','Rooftop occupancy stale');
            tap('Staff','groups');act('breakTarget','garden');
            document.querySelector('#panel [data-do=breakTogether][data-key="'+who+'"]').click();
            stepReplay(3900);
            eq(AfterHours.resting('garden').length===3&&AfterHours.present(who)&&
                button('Floor','garden').dataset.people==='6','Failed to fill released area');
            eq(before===nonSocial(),'Furniture actions changed unrelated progress');
            unchanged();act('replay');stepReplay(1100);unchanged();
            """)
        try await run("barbecue delivery, koi invitation, return and manual interruption","""
            act('duplexLife');stepReplay(1350);
            const nonSocial=()=>JSON.stringify(sim.book,(k,v)=>k==='bonds'||k==='polaroids'?undefined:v);
            const roof=AfterHours.resting('garden'),original=nonSocial();
            const hearts=(x,y)=>AfterHours.points(x,y),moment=()=>AfterHours.moment('garden');
            eq(hearts('j','m')===2&&hearts('m','b')===4,'Wrong preview setup');
            const left=i=>button('Play','guest'+i).getBoundingClientRect().left;
            const cook=left(2),bench=left(5),timer=roof[1].elapsed;
            const meeting=()=>AfterHours.meeting('garden');
            stepReplay(5000);
            eq(meeting()?.kind==='skewers'&&cook-left(2)>100,'Cook did not carry the plate over');
            eq(button('Play','guest2').dataset.person===meeting().host,'Cook lost identity');
            tap('Play','guest2');
            eq(document.querySelector('#panel .restPortrait b')?.textContent===roof[1].guests[0].name,'Wrong person at handoff');
            act('close');stepReplay(7050);
            eq(moment()?.kind==='plane'&&moment().unlocked&&hearts('m','j')===3,'No three-heart plane');
            eq(hearts('j','l')===1&&!hearts('k','m')&&!hearts('a','l'),'Incorrect barbecue credit');
            eq(!document.getElementById('friendSignal').hidden,'Missing unlock badge');
            // Check arrival at the pond edge in the wide terrace camera.
            // The bench is now much closer to the rim than in the old view.
            const atPond=()=>{
                const c=document.querySelector('#terraceArt');
                const k=Math.min(c.clientWidth/1600,c.clientHeight/418);
                const x=AfterHours.roomLayout('garden').layout.boxes.pond.l-22;
                const target=c.clientWidth/2+(x-418)*k;
                // Use half a name tag as the arrival tolerance at this zoom.
                const tag=button('Play','guest5');
                return left(5)>bench&&Math.abs(parseFloat(tag.style.left)-target)<tag.clientHeight/2
            };
            stepReplay(5950);
            eq(meeting()?.kind==='fish'&&atPond()&&Math.abs(cook-left(2))<3,'No visit to the pond');
            eq(roof[1].elapsed>=timer+17.9,'Rest timer paused during delivery');
            tap('Floor','cat');stepReplay(5900);tap('Floor','garden');stepReplay(650);
            eq(!meeting()&&Math.abs(left(5)-bench)<3&&AfterHours.resting('garden').length===3,'Guests lost their seats offscreen');
            eq(original===nonSocial(),'Event changed unrelated progress');
            eq(moment()?.kind==='photo'&&hearts('m','b')===5&&hearts('b','l')===1,'No five-heart photo after a floor switch');
            stepReplay(1200);eq(!document.getElementById('friendPrint').hidden,'Print missing');
            stepReplay(3550);tap('Play','guest5');
            const command=k=>document.querySelector('#panel [data-do=breakMoment][data-key="'+k+'"]');
            eq(visible(command('plane/j'))&&visible(command('photo/b'))&&!command('photo/j'),'Wrong friend options');
            const save=JSON.stringify(sim.book.social.bonds.filter(e=>[e.a,e.b].includes('employee:m')));
            command('photo/b').click();stepReplay(1500);
            eq(moment()?.kind==='photo'&&!moment().unlocked&&!panel,'Photo replay failed');
            const photos=sim.book.polaroids;
            eq(photos?.length===2&&!photos[0].manual&&photos[1].manual&&photos[0].id!==photos[1].id,'Auto and manual photos not retained');
            const repeat={room:'garden',manual:false};
            Polaroids.capture(repeat,photos[0].b,photos[0].a,photos[0].cute,StudioGallery.sky);
            eq(photos.length===2&&repeat.shot.id===photos[1].id,'Same-day automatic duplicate');
            stepReplay(3600);
            eq(!moment()&&document.getElementById('friendPrint').hidden,'Print not dismissed');
            eq(save===JSON.stringify(sim.book.social.bonds.filter(e=>[e.a,e.b].includes('employee:m'))),'Replay earned hearts');
            act('breakHub');
            const visit=document.querySelector('#panel [data-do=breakMeet][data-key="garden/fish"]');
            eq(visible(visit),'Missing manual invitation');visit.click();stepReplay(3800);
            eq(!panel&&meeting()?.kind==='fish'&&atPond(),'Manual invitation ignored');
            tap('Play','guest5');act('duplexStaff','down');stepReplay(300);
            eq(!meeting(),'Visitors did not stop watching fish when returning');
            stepReplay(2700);
            eq(!meeting()&&AfterHours.resting('garden').length===2&&!AfterHours.present('m')&&
                AfterHours.present('b')&&AfterHours.present('j'),'Sending the visitors down left a stale meeting');
            unchanged();act('replay');stepReplay(1100);unchanged();
            """)
        try await run("old friend beyond twenty employees with reused uniforms","""
            both();
            // Twenty-five different conversations share just five Codex outfits.
            // The oldest employee has the same look as four newer colleagues.
            const d=JSON.parse(JSON.stringify(live)),book=d.book,at=Date.now()/1000;
            d.rows=[];d.prefs.quick=true;
            book.parcels=Array.from({length:25},(_,i)=>{
                const id='worker-'+i;
                book.badges[id]=i+2;book.looks[id]=i%5;
                return {id,studio:'test',source:'codex',turn:'final',key:id+'/final',at:at-i,assistants:0,read:i!==0}
            });
            book.social.bonds=[{a:'employee:worker-0',b:'employee:worker-24',points:3,today:[]}];
            studioFeed(d);stepReplay(3500);
            eq(!AfterHours.waiting&&AfterHours.trips.every(t=>t.reason==='idle'),'Historical receipts treated as fresh deliveries');
            eq(scene.duplexRoster().some(p=>p.id==='worker-24'),'An older friend was dropped from the roster');
            const next=JSON.parse(JSON.stringify(d));
            next.book.parcels[0].read=true;
            studioFeed(next);stepReplay(12000);
            const pair=AfterHours.trips.find(t=>t.guests.some(p=>p.id==='worker-0'));
            eq(pair?.reason==='delivery'&&pair.friends&&pair.phase==='rest','Expected a joint automatic trip');
            eq(pair.guests.map(p=>p.id).join(',')==='worker-0,worker-24','Friend was selected by outfit instead of employee ID');
            next.rows=[{id:'worker-0',source:'codex',studio:'test',turn:'again',state:'working',at,start:at,parent:'',log:[]}];
            studioFeed(next);stepReplay(1200);
            eq(!AfterHours.present('worker-0')&&AfterHours.present('worker-24')&&pair.guests.length===1,'Wrong person recalled');
            eq(live.book.credits===173&&live.book.social.bonds[0].points===3,'Automatic trip changed the ledger');
            """)
        try await run("live automatic award waits for acknowledgement and cannot repeat","""
            const d=JSON.parse(JSON.stringify(live)),book=d.book;
            d.rows=[];book.leisure={};book.decor={auto:false,levels:{}};
            book.social={rooms:[],bonds:[{a:'employee:bond-a',b:'employee:bond-b',points:2,today:[]}]};
            book.parcels=['bond-a','bond-b'].map((id,i)=>{
                book.looks[id]=i;book.badges[id]=i;
                return {id,studio:'test',source:'codex',turn:'one',key:id+'/one',read:true,at:Date.now()/1000-30}
            });
            studioFeed(d);stepReplay(400);
            AfterHours.start('bond-b','garden','bond-a');stepReplay(14600);
            const pair=AfterHours.at('garden');
            eq(pair?.guests.length===2&&pair.points===2&&!AfterHours.moment('garden'),'Unconfirmed points or missed pair');
            act('breakPair');stepReplay(200);
            const ack=JSON.parse(JSON.stringify(d));
            Object.assign(ack.book.social.bonds[0],{points:3,today:['chat']});
            studioFeed(ack);stepReplay(250);
            eq(pair.friends&&pair.points===3&&AfterHours.moment('garden')?.kind==='plane','Confirmed points did not unlock');
            stepReplay(4400);studioFeed(ack);act('breakPair');stepReplay(16100);
            eq(!AfterHours.moment('garden')&&live.book.social.bonds[0].points===3,'Repeated points on sync');
            """,require:[#"bond ["employee:bond-a","employee:bond-b","chat"]"#])
        try await run("cabinet shelf, enlargement, paging, keyboard navigation and rehearsal isolation","""
            const liveBefore=JSON.stringify(live);
            act('photoDemo');stepReplay(850);
            const dock=document.querySelector('#galleryDock'),viewer=document.querySelector('#printViewer');
            const prints=()=>[...document.querySelectorAll('#caseSlots [data-do=viewPhoto]')];
            eq(prints().length===6&&sim.book.polaroids.length===8,'Wrong first shelf');
            const first=prints()[0];
            const r=first.getBoundingClientRect(),target=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
            eq(first.contains(target),'Picture tap target blocked');target.click();
            eq(!viewer.hidden&&visible(viewer.querySelector('canvas'))&&dock.innerText.includes('小满'),'Detail missing');
            const keyPress=key=>document.dispatchEvent(new KeyboardEvent('keydown',{key,bubbles:true,cancelable:true}));
            keyPress('ArrowRight');eq(dock.innerText.includes('小橙'),'Failed to advance print');
            keyPress('ArrowLeft');eq(dock.innerText.includes('小满'),'Failed to go back');
            keyPress('Escape');eq(viewer.hidden&&StudioGallery.open&&prints().length===6,'Did not return to shelf');
            act('photoPage','1');eq(prints().length===2,'Missing second shelf');
            prints()[0].click();act('flipPhoto','-1');act('photoGrid');eq(prints().length===6,'Lost page crossing');
            act('caseTab','trophies');eq(document.querySelectorAll('#caseSlots [data-do=exhibit]').length===6,'Lost trophies');
            act('caseTab','prints');eq(prints().length===6,'Lost photographs');
            eq(JSON.stringify(live)===liveBefore,'Preview touched live mode');
            act('replay');stepReplay(600);eq(JSON.stringify(live)===liveBefore,'Live mode changed on return');
            """)
        try await run("photo is saved from the background and the album survives roster updates","""
            const d=JSON.parse(JSON.stringify(live)),book=d.book;
            d.rows=[];book.leisure={};book.decor={auto:false,levels:{}};
            book.social={rooms:[],bonds:[{a:'employee:print-a',b:'employee:print-b',points:5,today:[]}]};
            book.polaroids=[];
            book.parcels=['print-a','print-b'].map((id,i)=>{
                book.looks[id]=i;book.badges[id]=i;
                return {id,studio:'test',source:'codex',turn:'one',key:id+'/one',read:true,at:Date.now()/1000-30}
            });
            studioFeed(d);stepReplay(450);act('cabinet');act('caseTab','prints');
            eq(!!document.querySelector('#galleryDock .emptyCase'),'Preview polluted the live shelf');
            act('original');AfterHours.start('print-a','garden','print-b');stepReplay(4500);
            act('breakHub','print-a');act('breakMoment','photo/print-b');act('duplexView','work');
            stepReplay(1700);
            const shot=AfterHours.moment('garden')?.shot;
            eq(!!shot&&shot.manual&&shot.room==='garden'&&shot.a.id==='print-a'&&shot.b.id==='print-b','Missing captured pair');
            eq(!live.book.polaroids.length,'Photo persisted before native acknowledgement');
            const copy=JSON.stringify(shot);
            book.polaroids=[JSON.parse(copy)];studioFeed(d);stepReplay(700);
            act('duplexView','both');stepReplay(400);
            const link=document.querySelector('#friendSignal [data-do=viewPhoto]');
            eq(visible(link),'Missing print link after save');link.click();stepReplay(300);
            const viewer=document.querySelector('#printViewer'),dock=document.querySelector('#galleryDock');
            eq(!viewer.hidden&&dock.innerText.includes(shot.a.name),'Wrong photo opened');
            const next=JSON.parse(JSON.stringify(d));next.book.parcels=[];next.book.looks={};
            next.book.polaroids.push({...shot,id:'other',a:{...shot.a,name:'new name'}});
            studioFeed(next);stepReplay(1100);
            eq(!viewer.hidden&&!dock.innerText.includes('new name')&&dock.innerText.includes(shot.a.name),'New arrival stole selection');
            eq(!Duplex.guests.length&&JSON.stringify(next.book.polaroids[0])===copy,'Changed the picture after departure');
            act('original');act('cabinet');act('caseTab','prints');
            eq(document.querySelectorAll('.shelfPrint').length===2,'Saved photos unavailable after re-opening');
            """,require:["collectPhoto"])
        try await run("all single items, order independence, trial placement, storage and exchange","""
            act('original');feed('done');act('duplexLife');stepReplay(500);
            const b=sim.book;
            b.decor=FloorShop.fresh();b.credits=30;
            const hit=(name,key)=>{const node=document.querySelector('#panel button[data-do="'+name+'"]'+
                (key?'[data-key="'+key+'"]':''));
                eq(visible(node),name+' '+key+' unavailable');node.click()};
            act('floorShop','garden');hit('floorFilter','move');hit('floorPick','garden/6');
            hit('floorSlot','7');hit('floorCompare');hit('floorCompare');
            eq(!b.decor.layout&&b.credits===30,'Preview charged');
            hit('floorBuy');act('floorBuy','garden/6');
            eq(b.credits===0&&b.decor.layout.garden[6]===7,'Placement or double purchase');
            hit('floorPick','garden/5');hit('floorSlot','7');act('floorBuy','garden/5');
            eq(b.credits===0&&!b.decor.layout.garden[5],'Insufficient credits');
            hit('floorEarn');hit('floorEarn');hit('floorBuy');
            const roof=b.decor.layout;
            eq(roof.garden[5]===7&&roof.garden[6]===0,'Replacement discarded item');
            hit('floorFilter','built');hit('floorPick','garden/6');hit('floorSlot','1');hit('floorPlace');
            hit('floorSlot','7');hit('floorPlace');
            eq(roof.garden[6]===7&&roof.garden[5]===1&&b.credits===0,'Swap charged or lost item');
            hit('floorStore');eq(roof.garden[6]===0&&b.credits===0,'Storage charged');
            b.decor=FloorShop.fresh();b.credits=3350;
            for(const room of ['garden','cat','cafe','games','spa']){
                const count=room==='garden'?13:11;
                for(let i=count;i>0;i--){
                    act('floorShop',room);hit('floorPick',room+'/'+i);hit('floorBuy');
                    eq(b.decor.layout[room][i]>0,room+'/'+i+' not installed');
                    if(i===3)eq(!b.decor.layout[room][1]&&!b.decor.layout[room][2],'Granted other fixtures')
                }
                eq(Object.keys(b.decor.layout[room]).length===count,'Missing purchases');
                act('duplexReturn',room);stepReplay(250)
            }
            eq(b.credits===0,'Price mismatch');
            unchanged();act('replay');stepReplay(300)
            """,pauseFor:120)
        try await run("move grill during a rooftop visit, then serve at the new bench and return","""
            act('duplexDeck');stepReplay(500);
            const b=sim.book,roof=AfterHours.resting('garden');
            const who=roof.map(t=>t.guests.map(p=>p.id).join()).join('/');
            const left=i=>button('Play','guest'+i).getBoundingClientRect().left;
            eq(roof.map(t=>t.actions[0]).join()==='scope,grill,chat','Missing guests');
            const cash=b.credits,old=JSON.stringify(b);
            const pads=()=>document.querySelectorAll('#panel .deckPoints button');
            eq(pads().length===3&&pads()[2].classList.contains('target'),'Missing deck pads');
            const current=pads()[2],dest=pads()[0];
            // WebKit accepts capture only for a physical mouse. Exercise the
            // drag handlers with a synthetic pointer and a local capture shim.
            current.setPointerCapture=()=>{};current.hasPointerCapture=()=>true;
            const pointer=(name,el)=>{
               const r=el.getBoundingClientRect();
               current.dispatchEvent(new PointerEvent(name,{pointerId:1,button:0,clientX:r.left+r.width/2,
                 clientY:r.top+r.height/2,bubbles:true}))
            };
            pointer('pointerdown',current);pointer('pointermove',dest);
            eq(dest.classList.contains('snap'),'No snap target');pointer('pointerup',dest);
            eq(pads()[0].classList.contains('target'),'Failed to place at west deck');
            act('floorCompare');act('floorCompare');
            eq(old===JSON.stringify(b),'Preview altered inventory');
            const move=document.querySelector('#panel [data-do=floorPlace]');
            move.click();move.click();stepReplay(100);
            eq(!panel&&b.decor.deck.join()==='grill,scope,bench'&&b.credits===cash,'Wrong paid swap');
            const from=left(2),still=left(0);
            stepReplay(1150);
            eq(roof[1].relocation&&roof[2].relocation&&!roof[0].relocation&&from-left(2)>75,'Actor jumped or failed to walk');
            stepReplay(1700);
            const atGrill=left(2);
            eq(!roof[1].relocation&&from-atGrill>160&&Math.abs(left(0)-still)<3&&left(4)>still,'Wrong seats');
            eq(roof.map(t=>t.guests.map(p=>p.id).join()).join('/')===who,'Lost employee');
            stepReplay(7900);
            const event=AfterHours.meeting('garden');
            eq(event?.kind==='skewers'&&event.guest===roof[2].guests[0].id&&left(2)>atGrill+120,'Wrong tray destination');
            stepReplay(5600);
            eq(Math.abs(left(2)-atGrill)<4&&b.credits===cash,'Cook did not return');
            act('duplexDeck');act('floorPick','scope/0');act('floorSlot','3');act('floorPlace','scope/0');
            stepReplay(3000);
            eq(left(0)>left(2)&&left(2)>left(4)&&sim.book.credits===cash,'Telescope did not move');
            tap('Play','guest0');
            eq(document.querySelector('#panel .restPortrait b')?.textContent===AfterHours.at('garden').guests[0].name,'Lost telescope target');
            act('close');act('replay');stepReplay(600);unchanged()
            """)
        try await run("indoor layout preview, independent orders, pet and staff follow all four moves","""
            const select=(name,key)=>document.querySelector('#panel button[data-do="'+name+'"]'+(key?'[data-key="'+key+'"]':''));
            for(const [room,item] of [['cat','tree'],['cafe','brew'],['games','arcade'],['spa','bath']]){
                act('duplexRooms');stepReplay(250);
                if(room!=='cat')select('floorShop',room).click();
                select('floorStation',item).click();stepReplay(150);
                const b=sim.book,old=JSON.stringify(b),cash=b.credits;
                const group=AfterHours.at(room),person=group.guests[0].id;
                const to=room==='cat'?'1':'3';
                select('floorSlot',to).click();stepReplay(100);
                select('floorCompare').click();select('floorCompare').click();
                eq(JSON.stringify(b)===old,'Charged during preview');
                const confirm=select('floorPlace');
                confirm.click();confirm.click();stepReplay(410);
                eq(!panel&&Duplex.room===room&&group.relocation,'No walk on '+room);
                eq(b.decor.interiors[room][+to-1]===item&&b.credits===cash,'Missing position on '+room);
                const left=()=>button('Play','guest0').getBoundingClientRect().left;
                const x=left();stepReplay(930);
                eq(Math.abs(x-left())>65,'Employee did not cross the room '+room);
                if(room==='cat')eq(AfterHours.roomLayout(room).catMove,'Cat did not follow');
                stepReplay(1650);
                eq(!group.relocation&&button('Play','guest0').dataset.person===person,'Lost employee '+room);
                tap('Play','guest0');
                eq(panel==='breakHub'&&document.querySelector('#panel .restPortrait b')?.textContent===group.guests[0].name,'Stale hit target');
                act('close');act('replay');stepReplay(400);unchanged()
            }
            """)
        try await run("native placement awaits acknowledgement, repeated clicks send one exact quote","""
            feed('done');both();act('floorShop','garden');act('floorPick','garden/6');act('floorSlot','3');
            const accept=document.querySelector('#panel button[data-do=floorBuy]');
            accept.click();accept.click();act('floorBuy','garden/6');
            unchanged();
            const next=JSON.parse(JSON.stringify(live));
            next.book.credits-=30;
            next.book.decor={...FloorShop.fresh(),layout:{garden:{6:3}}};
            studioFeed(next);stepReplay(420);
            eq(document.querySelector('#panel [data-do=floorStore]')&&live.book.credits===220,'Not acknowledged');
            act('close')
            """,require:[#"furnish {"room":"garden","item":6,"from":-1,"to":3,"occupant":0,"price":30}"#])
        try await run("deck purchase and revision are one native request, wait for the book before moving","""
            feed('done');both();act('floorShop','garden');act('floorFilter','deck');
            act('floorSlot','1');
            const accept=document.querySelector('#panel button[data-do=floorBuy]');
            accept.click();accept.click();unchanged();
            const next=JSON.parse(JSON.stringify(live));
            next.book.credits-=40;next.book.leisure.grill=true;
            next.book.decor={...FloorShop.fresh(),deck:['grill','scope','bench']};
            studioFeed(next);stepReplay(700);
            eq(!panel&&AfterHours.deck.join()==='grill,scope,bench'&&live.book.credits===210,'Missing placement acknowledgement')
            """,require:[#"arrangeDeck {"item":"grill","before":["bench","scope","grill"],"to":1,"price":40}"#])
        try await run("room movement is free and awaits native confirmation","""
            feed('done',250,true);both();act('floorShop','cafe');act('floorFilter','deck');
            act('floorStation','brew');act('floorSlot','3');
            const confirm=document.querySelector('#panel button[data-do=floorPlace]');
            confirm.click();confirm.click();unchanged();
            eq(panel==='shop'&&AfterHours.roomLayout('cafe').interior[0]==='brew','Unconfirmed order applied');
            const next=JSON.parse(JSON.stringify(live));
            next.book.decor={...FloorShop.fresh(),interiors:{cafe:['pastry','table','brew']}};
            studioFeed(next);stepReplay(750);
            eq(!panel&&AfterHours.roomLayout('cafe').interior[2]==='brew'&&live.book.credits===250,'Missing live layout');
            act('floorShop','cafe');act('floorFilter','deck');act('floorStation','pastry');
            eq(document.querySelector('#panel button[data-do=floorBuy]')?.dataset.key==='cafe/1','Swapping a reserved pad granted a fixture');
            act('close')
            """,require:[#"arrangeRoom {"room":"cafe","item":"brew","before":["brew","table","pastry"],"to":3}"#])
        try await run("life catalogue, full areas, confirmed switches and isolated demo economy","""
            feed('done',250,true);both();
            act('duplexWorld');stepReplay(450);
            const b=sim.book,s=b.life;
            eq(s.roof.length===3&&s.work.length===3&&new Set([...s.roof,...s.work]).size===6,'Missing cats');
            const points=b.credits;
            act('lifeOpen','cats');stepReplay(100);
            eq(document.querySelectorAll('[data-coat]').length===10,'Missing portraits');
            act('lifeBuy','tabby');act('lifeBuy','tabby');
            eq(b.credits===points-180&&b.life.owned.includes('tabby'),'Duplicate cat');
            act('lifeMove','roof/tabby');eq(!b.life.roof.includes('tabby'),'Overfilled roof');
            act('lifeMove','store/orange');act('lifeMove','roof/tux');act('lifeMove','work/tabby');
            eq(b.life.roof.includes('tux')&&!b.life.work.includes('tux')&&b.life.work.includes('tabby'),'Swap failed');
            act('sky');act('lifeSelect','snow');
            eq(StudioGallery.sky.weather==='clear','Locked snow');
            act('lifeBuy','snow');act('lifeSelect','snow');stepReplay(350);
            eq(StudioGallery.sky.weather==='snow'&&StudioGallery.sky.phase==='night','Sky');
            act('lifeTab','backdrop');act('lifeBuy','orbit');act('lifeSelect','orbit');
            act('lifeSelect','city');act('lifeSelect','orbit');stepReplay(180);
            eq(b.life.backdrop==='orbit'&&b.credits===points-390,'Backdrop charged twice');
            eq(window.studioDesktopSnapshot(false).prefs.backdrop==='city','Replay changed the real city');
            act('lifeTab','music');act('lifeBuy','drift');
            eq(b.life.owned.includes('drift')&&!Ambience.playing&&b.credits===points-470,'Music purchase');
            act('lifeTab','cats');act('lifeBuy','lihua');act('lifeBuy','maine');
            act('lifeMove','store/tux');act('lifeMove','store/tabby');
            act('lifeMove','roof/maine');act('lifeMove','work/lihua');stepReplay(300);
            eq(b.life.roof.includes('maine')&&b.life.work.includes('lihua')&&b.credits===points-890,'New cat purchases');
            act('close');act('replay');stepReplay(300);unchanged()
            """)
        try await run("roof rotation, storage and saved positions take priority over new invitations","""
            feed('done',250,true);both();act('duplexWorld');stepReplay(3000);
            eq(AfterHours.meeting('garden')?.kind==='skewers','Missing handoff');
            act('freeOpen','garden');act('freePick','lamp1');act('freeStow');
            act('freePick','grill');
            const c=document.querySelector('.freeViewport canvas'),r=c.getBoundingClientRect();
            const k=Math.min(r.width/1600,r.height/418),x=r.left+(r.width-836*k)/2,y=r.bottom-418*k;
            const move=(type,a,b)=>c.dispatchEvent(new PointerEvent('pointer'+type,{pointerId:17,button:0,
              clientX:x+a*k,clientY:y+b*k,bubbles:true}));
            c.setPointerCapture=()=>{};
            move('down',743,265);move('move',1017,286);move('up',1017,286);
            act('freeTurn');act('freePick','pond');
            move('down',425,282);move('move',454,285);move('up',454,285);act('freeTurn');
            stepReplay(5500);
            eq(!document.querySelector('[data-do=freeSave]').disabled,'Cannot turn pond '+document.querySelector('.freeBottom').textContent);
            act('freeSave');
            const v=sim.book.decor.positions.garden;
            eq(v.grill[0]===1017&&v.grill[2]===1&&v.pond[2]===1&&v.lamp1[2]===4,'Bad save');
            eq(AfterHours.roomWaiting('garden'),'Interrupted the handoff');
            stepReplay(13200);
            const plan=AfterHours.roomLayout('garden').layout;
            eq(!AfterHours.roomWaiting('garden')&&plan.turns.grill===1&&plan.grill.x===1017&&
              plan.turns.pond===1&&!plan.boxes.lamp1,'An invitation delayed the layout');
            act('replay');stepReplay(300);unchanged()
            """)
        try await run("pixel city follows confirmed roof changes without a task update","""
            feed('done',250,true);both();
            const city=()=>window.studioDesktopSnapshot(false).prefs.backdrop;
            const ack=backdrop=>{
              const next=JSON.parse(JSON.stringify(live));
              next.book.life={owned:['orange','sea','mountain','orbit'],roof:['orange'],work:[],weather:'clear',backdrop,music:''};
              window.studioFeed(next);
            };
            ack('sea');act('lifeOpen','backdrop');
            eq(city()==='sea','Loaded backdrop missing');
            act('lifeSelect','mountain');
            eq(city()==='sea','Desktop changed before save');
            ack('mountain');eq(city()==='mountain','Confirmed backdrop missing');
            act('lifeSelect','city');ack('city');
            eq(city()==='city'&&live.book.credits===250,'Failed to restore default');
            act('close')
            """,require:[#"lifeChange {"op":"backdrop","id":"mountain"}"#,#"lifeChange {"op":"backdrop","id":"city"}"#])
        try await run("native sky quote requires acknowledgement and cannot repeat","""
            feed('done',250,true);both();act('sky');
            act('lifeBuy','rain');act('lifeBuy','rain');
            eq(live.book.credits===250&&StudioGallery.sky.weather==='clear','Optimistic charge');
            const ack=JSON.parse(JSON.stringify(live));ack.book.credits=220;
            ack.book.life={owned:['rain','orange'],roof:['orange'],work:[],weather:'clear',backdrop:'city',music:''};
            window.studioFeed(ack);act('lifeSelect','rain');
            eq(StudioGallery.sky.weather==='clear','Changed weather before native ACK');
            const rain=JSON.parse(JSON.stringify(ack));rain.book.life.weather='rain';window.studioFeed(rain);
            eq(StudioGallery.sky.weather==='rain'&&live.book.credits===220,'Native selection lost');act('close')
            """,require:[#"lifeChange {"op":"buy","id":"rain","price":30}"#,#"lifeChange {"op":"weather","id":"rain"}"#])
        try await run("routes start hidden and a blocked path still prevents saving","""
            feed('done',250,true);both();act('duplexFree');stepReplay(300);
            const toggle=()=>document.querySelector('.freeRoute');
            const shown=()=>toggle().getAttribute('aria-pressed');
            eq(shown()==='false','Room routes on by default');
            toggle().click();eq(shown()==='true','Cannot show route');
            toggle().click();eq(shown()==='false','Cannot hide route');
            act('close');
            // Start with a narrow but passable corridor between a lamp and the rail.
            const b=sim.book;
            b.leisure.grill=b.leisure.scope=false;
            b.decor.layout.garden={2:1};
            const stored=Object.keys(RoofDeck.fixtures({2:1},{terrace:true})).filter(RoofDeck.storage);
            b.decor.positions={garden:{...Object.fromEntries(stored.map(id=>[id,[300,300,4]])),
              gate:[820,310],pond:[422,275,1],bench:[20,290],lamp1:[421,154],lamp2:[422,394]}};
            act('freeOpen','garden');act('freePick','lamp2');stepReplay(250);
            const warning=()=>document.querySelector('.freeBottom.invalid p');
            const move=key=>document.querySelector('.freeViewport canvas').dispatchEvent(new KeyboardEvent('keydown',{key}));
            eq(shown()==='false'&&!warning(),'Unexpected route or warning');
            for(let i=0;i<5;i++)move('ArrowDown');
            eq(shown()==='false'&&warning()?.textContent.includes('员工')&&document.querySelector('[data-do=freeSave]').disabled,
              'Blocked path needs a warning even with routes off');
            for(let i=0;i<5;i++)move('ArrowUp');
            eq(!warning()&&shown()==='false','Warning did not clear');
            act('close');act('replay');stepReplay(300);unchanged()
            """)
        try await run("continuous placement rejects a blocked pond, undo, redo, coordinated walkers","""
            feed('done',250,true);both();act('duplexFree');act('freeFloor','garden');stepReplay(600);
            const c=document.querySelector('.freeViewport canvas'),r=c.getBoundingClientRect();
            // Free placement shows both wings of the terrace.
            const k=Math.min(r.width/1600,r.height/418);
            const x=r.left+(r.width-836*k)/2,y=r.bottom-418*k;
            const pointer=(type,a,b)=>c.dispatchEvent(new PointerEvent(type,{pointerId:17,button:0,
              clientX:x+a*k,clientY:y+b*k,bubbles:true}));
            c.setPointerCapture=()=>{};
            const save=()=>document.querySelector('[data-do=freeSave]');
            const old=JSON.stringify(sim.book);
            pointer('pointerdown',743,262);pointer('pointermove',418,234);pointer('pointerup',418,234);
            eq(save().disabled&&document.querySelector('.freeBottom.invalid'),'Accepted a grill in water');
            act('freeUndo');eq(!document.querySelector('.freeBottom.invalid'),'Undo failed');
            pointer('pointerdown',743,262);pointer('pointermove',116,139);pointer('pointerup',116,139);
            eq(!save().disabled,'Cannot move off the preset pads');
            act('freeUndo');eq(save().disabled,'No undo');act('freeRedo');
            eq(old===JSON.stringify(sim.book),'Editing wrote to the book');
            save().click();stepReplay(500);
            const a=sim.book.decor.positions.garden.grill;
            eq(Math.abs(a[0]-116)<2&&Math.abs(a[1]-180)<2&&AfterHours.resting('garden')[1].relocation,'No relocation');
            stepReplay(3000);
            eq(!panel&&AfterHours.roomLayout('garden').layout.grill.x===a[0],'Missed live position');
            act('replay');stepReplay(450);unchanged()
            """)
        try await run("cat lounge passing, shared routes, identity and return to live data","""
            feed('done',250,true);both();
            const resolve=FootTraffic.resolve;
            let swaps=0,lastSide,split=false,catDetour=false,catWasNear=false;
            FootTraffic.resolve=(floor,poses,now)=>{
                const actors=poses.filter(p=>!p.pet),cat=poses.find(p=>p.id==='pet:orange');
                const [a,b]=actors,ay=a?.y,by=b?.y,x=cat?.x,y=cat?.y;
                if(cat?.leg&&actors.some(p=>p.leg&&Math.hypot(p.x-x,p.y-y)<28))catWasNear=true;
                resolve(floor,poses,now);
                if(floor.room!=='cat'||!a||!b)return;
                if(lastSide!=null&&lastSide!==(a.x<b.x))swaps++;
                lastSide=a.x<b.x;
                if(a.leg&&b.leg&&Math.abs(a.x-b.x)<28){
                    eq(Math.abs(a.y-b.y)>44,'Employees collided');
                    if((a.y-ay)*(b.y-by)<-120)split=true
                }
                if(cat?.leg&&a.leg&&Math.hypot(cat.x-x,cat.y-y)>25){
                    eq(floor.pets.open([cat.x,cat.y]),'Kitten clipped a fixture');
                    catDetour=true
                }
            };
            try{
                act('duplexPassing');stepReplay(600);
                eq(Duplex.room==='cat'&&Duplex.mode==='rest','Wrong rehearsal room');
                const pair=AfterHours.at('cat'),who=pair.guests[0].id;
                for(let i=0;i<510;i++)stepReplay(40);
                eq(swaps===3&&split,'Missing passes '+swaps+' '+split);
                eq(catWasNear&&catDetour,'No visible kitten detour');
                eq(button('Play','guest0').dataset.person===who,'Wrong name after crossing');
                tap('Play','guest0');eq(panel==='breakHub','Employee not clickable');
                act('close');act('replay');stepReplay(500);unchanged()
            }finally{FootTraffic.resolve=resolve}
            """)
        try await run("road greetings, voluntary petting, independent companion and arrival","""
            feed('done',250,true);both();act('duplexStroll');stepReplay(500);
            const pair=AfterHours.at('cat'),who=pair.guests[0].id,other=pair.guests[1].id;
            const hearts=AfterHours.points(who,other),speech=document.querySelector('#breakSpeech');
            const events=new Set(),lines=new Set();
            let walkedAhead=false,inspected=false,start,previous;
            for(let i=0;i<340;i++){
                stepReplay(40);
                const e=AfterHours.road('cat');
                if(!e)continue;
                events.add(e);
                if(!speech.hidden)lines.add(speech.textContent);
                if(previous===e)eq(Math.abs(pair.since-start)<.001,'Route clock drifted during pause');
                previous=e;start=pair.since;
                eq(button('Play','guest0').dataset.person===who,'Unclickable during encounter');
                if(e.kind==='pet'){
                    eq(e.a.who===who&&e.b.id==='pet:orange','Wrong cat or employee');
                    if(pair.walkLead?.get(other)>1.9){
                        walkedAhead=true;
                        if(!inspected){
                            tap('Play','guest0');
                            const detail=document.querySelector('#panel').textContent;
                            eq(panel==='breakHub'&&detail.includes('蹲下摸猫')&&detail.includes('喜欢亲近'),'Missing cat affinity');
                            act('close');inspected=true
                        }
                    }
                }
            }
            eq([...events].map(e=>e.kind).join()==='hello,pet','Encounter count or order');
            eq(walkedAhead&&lines.size===4,'Companion froze or missed conversation '+[...lines]);
            eq(pair.actions.join()==='read,yarn'&&pair.since>=pair.transition,'Failed to resume walk');
            eq(!AfterHours.road('cat')&&AfterHours.points(who,other)===hearts,'Stale stop or bonus');
            act('replay');stepReplay(500);unchanged()
            """)
        try await run("indoor turns by button and keyboard, undo, save, and reopen on every floor","""
            feed('done',250,true);both();
            for(const room of ['cat','cafe','games','spa']){
              act('duplexFree');act('freeFloor',room);stepReplay(150);
              const ids=RoomPlan.defaults[room],before=sim.book.credits;
              const button=key=>document.querySelector('[data-do=free'+key+']');
              const turn=()=>button('Turn').click();
              const angle=n=>eq(button('Turn').textContent.includes(' '+n+'°'),room+' orientation '+n);
              const press=key=>document.querySelector('.freeViewport canvas').dispatchEvent(new KeyboardEvent('keydown',{key}));
              act('freePick',ids[0]);angle(0);
              turn();angle(90);press('r');angle(180);turn();angle(270);turn();angle(0);
              eq(button('Save').disabled,room+' full rotation drift');
              press('r');press('ArrowRight');act('freeUndo');angle(90);act('freeRedo');angle(90);
              act('freePick',ids[1]);turn();turn();
              act('freePick',ids[2]);turn();turn();turn();
              act('freePick','p4');turn();stepReplay(200);
              eq(!button('Save').disabled&&button('Routes').getAttribute('aria-pressed')==='false',room+' invalid draft');
              button('Save').click();stepReplay(3150);
              const plan=AfterHours.roomLayout(room).layout;
              eq(!panel&&ids.every((id,i)=>plan.turns[id]===i+1)&&plan.turns.p4===1&&plan[ids[0]]===126,room+' live layout');
              eq(before===sim.book.credits,'Rotation cost points');
              act('freeOpen',room);act('freePick',ids[2]);angle(270);
              act('freeReset');angle(0);act('freeUndo');angle(270);
              act('close');act('replay');stepReplay(150);unchanged()
            }
            """)
        try await run("native indoor orientation waits for the saved book and reopens from the shop","""
            feed('done',250,true);both();act('floorShop','cafe');act('floorFilter','deck');
            act('floorStation','table');document.querySelector('#panel [data-do=freeArrange]').click();
            act('freeTurn');act('freeSave');act('freeSave');unchanged();
            eq(panel==='freeLayout'&&!AfterHours.roomLayout('cafe').layout.turns.table,'Unconfirmed turn');
            const ack=JSON.parse(JSON.stringify(live));
            ack.book.decor={...FloorShop.fresh(),positions:{cafe:{table:[375,212,1]}}};
            studioFeed(ack);stepReplay(500);
            eq(!panel&&AfterHours.roomLayout('cafe').layout.turns.table===1&&live.book.credits===250,'Missing turn');
            act('floorShop','cafe');act('floorFilter','deck');act('floorStation','table');
            document.querySelector('#panel [data-do=freeArrange]').click();
            eq(document.querySelector('[data-do=freeTurn]').textContent.includes('90°'),'Shop lost orientation');
            act('close')
            """,require:[#"placeFreely {"room":"cafe","order":["brew","table","pastry"],"inventory":{},"before":{},"after":{"table":[375,212,1]}}"#])
        try await run("native free draft requires acknowledgement and posts once","""
            feed('done',250,true);both();act('freeOpen','cafe');stepReplay(450);
            act('freePick','brew');
            const canvas=document.querySelector('.freeViewport canvas');
            canvas.dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',shiftKey:true}));
            const confirm=document.querySelector('[data-do=freeSave]');
            confirm.click();confirm.click();unchanged();
            eq(panel==='freeLayout','Closed before ACK');
            const next=JSON.parse(JSON.stringify(live));
            next.book.decor={...FloorShop.fresh(),positions:{cafe:{brew:[125,222]}}};
            studioFeed(next);stepReplay(500);
            eq(!panel&&AfterHours.roomLayout('cafe').layout.dy.brew===10&&live.book.credits===250,'Missing coordinates')
            """,require:[#"placeFreely {"room":"cafe","order":["brew","table","pastry"],"inventory":{},"before":{},"after":{"brew":[125,222]}}"#])
        guard office.actions.filter({$0=="archive offline/one"}).count==1 else {throw fail("Duplicate archive")}
        print("PASS live mock bridge isolation",office.actions)
        try await testPastimes()
    }
    func diagnose(_ error:Error) async {
        print("FAILED",stage,(error as NSError).userInfo)
        print("bridge",office.actions)
        print((try? await web.evaluateJavaScript("window.fixture?.report() || String(location.href)")) ?? "No test document")
    }
}

@main struct LiveCheck {
    @MainActor static func main() {
        let app=NSApplication.shared
        app.setActivationPolicy(.prohibited)
        let test=LiveDuplex()
        Task { @MainActor in
            do {try await test.test();exit(0)}
            catch {await test.diagnose(error);exit(1)}
        }
        app.run()
    }
}
