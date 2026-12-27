import AppKit
import WebKit

/// Drive the lounge replay from a blank in-memory feed and a controlled frame clock.
@MainActor func leisureSmoke(_ web: WKWebView) async throws {
    let output = URL(fileURLWithPath: FileManager.default.currentDirectoryPath)
        .appendingPathComponent(".build")
    func check(_ script: String) async throws {
        _ = try await web.evaluateJavaScript("(() => {\n" + script + "\n})()")
    }
    let hideToast = "clearTimeout(toastTimer); document.querySelector('#toast').hidden = true;"
    func advance(_ milliseconds: Int, story: String? = nil, fish: String? = nil) async throws {
        guard let story else {
            try await check("window.stepReplay(\(milliseconds));")
            return
        }
        // Check the action actually painted on the map, independent of the
        // panel's selection state. Restore the renderer even on failure.
        try await check("""
            const fish = '\(fish ?? "")';
            const renderer = fish ? KoiGarden : CatLounge;
            const paint = renderer.draw;
            let frame;
            renderer.draw = function(ctx, ...args) {
                if (ctx.canvas.id === 'map') frame = args[fish ? 3 : 1];
                return paint.call(this, ctx, ...args);
            };
            try { window.stepReplay(\(milliseconds)); }
            finally { renderer.draw = paint; }
            if (frame?.kind !== '\(story)' || !(Math.abs(frame.u - .42) < .025))
                throw Error('Expected \(story) keyframe, got ' + frame?.kind + ' at ' + frame?.u);
            if (fish && frame.fish !== fish)
                throw Error('Expected selected koi ' + fish + ', got ' + frame.fish);
            """)
    }
    @MainActor func capture(_ name: String, after milliseconds: Int, story: String? = nil, fish: String? = nil) async throws {
        try await advance(milliseconds, story: story, fish: fish)
        try await Task.sleep(nanoseconds: 220_000_000)
        try await check(hideToast)
        let config = WKSnapshotConfiguration()
        config.afterScreenUpdates = true
        config.snapshotWidth = NSNumber(value: web.bounds.width / (web.window?.backingScaleFactor ?? 1))
        let image = try await web.takeSnapshot(configuration: config)
        guard let tiff = image.tiffRepresentation,
              let png = NSBitmapImageRep(data: tiff)?.representation(using: .png, properties: [:])
        else { throw CocoaError(.fileWriteUnknown) }
        try png.write(to: output.appendingPathComponent("leisure-\(name).png"), options: .atomic)
    }

    // Exercise the real script message handler and push response as well as
    // the offline demo. --leisure seeds a disposable ledger without polling.
    func waitForFeed(_ predicate: String) async throws {
        for _ in 0..<80 {
            if try await web.evaluateJavaScript(predicate) as? Bool == true { return }
            try await Task.sleep(nanoseconds: 25_000_000)
        }
        throw NSError(domain: "LeisureSmoke", code: 1, userInfo: [NSLocalizedDescriptionKey: predicate])
    }
    try await waitForFeed("ready && !sim && live.book.credits===150 && !live.book.leisure.cat")
    // Upgrade the bare deck through the native bridge. A rapid second click
    // quotes the same target level, even if the first click hid the button.
    try await check("""
        const d=live.book.decor;
        if (!bridge || d.auto!==true || Object.values(d.levels).some(level=>level!==0) ||
            d.prices.garden.join(',')!=='10,20,40' || live.book.leisure.garden)
            throw Error('Expected a bare deck and automatic breaks on the new ledger');
        """)
    for (level,balance) in [(1,140),(2,120)] {
        try await check("""
            act('floorShop','garden');
            const buy=document.querySelector('#panel [data-do=floorBuy][data-key="garden/\(level)"]');
            if (panel!=='shop' || !buy || buy.disabled) throw Error('Missing roof upgrade \(level)');
            buy.click();buy.click();
            """)
        try await waitForFeed("!sim && !panel && live.book.decor.levels.garden===\(level) && live.book.credits===\(balance)")
    }
    for (key,enabled) in [("no",false),("yes",true)] {
        try await check("""
            act('breakHub');
            const toggle=document.querySelector('#panel [data-do=breakAuto][data-key="\(key)"]');
            if (!toggle || toggle.disabled) throw Error('Missing automatic break control \(key)');
            toggle.click();
            """)
        try await waitForFeed("!sim && live.book.decor.auto===\(enabled)")
        try await check("""
            if (live.book.credits!==120 || live.book.decor.levels.garden!==2 ||
                live.book.leisure.garden || live.book.leisure.cat || live.book.social.rooms.length)
                throw Error('Roof upgrades charged twice, lost progress or unlocked an amenity');
            act('close');
            """)
    }
    print("PASS native roof shop levels, double click, independent amenities and off/on break preference")
    // Wait for a fresh native reply on every replay. Checking the old count
    // immediately after sending would miss an accidental second award.
    _ = try await web.callAsyncJavaScript("""
        const a = 'cast:codex:0', b = 'cast:cindy:3';
        for (const pair of [[a,b], [a,b], [b,a]]) {
            const feed = window.studioFeed;
            let timer;
            try {
                await new Promise((resolve,reject) => {
                    timer = setTimeout(() => reject(Error('No native bond acknowledgement')), 2000);
                    window.studioFeed = payload => { feed(payload); resolve(); };
                    send('bond', JSON.stringify([...pair,'chat']));
                });
            } finally {
                clearTimeout(timer);
                window.studioFeed = feed;
            }
            const {bonds,rooms} = live.book.social;
            if (live.book.credits !== 120 || rooms.length || bonds.length !== 1 ||
                bonds[0].a !== b || bonds[0].b !== a || bonds[0].points !== 1 ||
                bonds[0].today.join(',') !== 'chat')
                throw Error('Native chat should award one point per unordered pair without spending credits');
        }
        return true;
        """, arguments: [:], contentWorld: .page)
    print("PASS native free chat, duplicate and reversed pair acknowledgements")
    try await check("""
        document.querySelector('#zones [data-do=social]').click();
        document.querySelector('#socialDock [data-key=cafe]').click();
        if (live.book.social.rooms.length || !document.querySelector('#socialDock [data-do=buildRoom]'))
            throw Error('Preview must not build the room');
        const purchase = document.querySelector('#socialDock [data-do=buildRoom]');
        purchase.click();purchase.click();
        """)
    try await waitForFeed("live.book.credits===90 && live.book.social.rooms.join(',')==='cafe'")
    try await advance(4500)
    try await waitForFeed("live.book.social.bonds.some(b=>b.points===1 && b.today.includes('cafe'))")
    try await check("""
        if (live.book.credits!==90 || live.book.social.rooms.length!==1 ||
            document.querySelectorAll('#socialDock .duoMeter .lit').length!==1)
            throw Error('Expected one native room purchase and one friendship heart');
        act('original');
        """)
    print("PASS native room preview, double purchase, invitation and visible heart")
    try await check("""
        act('shop');
        document.querySelector('[data-do=shopTab][data-key=leisure]').click();
        document.querySelector('[data-do=leisure][data-key=cat]').click();
        """)
    try await waitForFeed("live.book.credits===60 && live.book.leisure.cat && loungeOpen && !panel")
    try await check("""
        act('catJournal');
        const cards = document.querySelectorAll('#loungeBar .memoryCard');
        if (live.book.leisure.garden || cards.length !== 4 ||
            Array.from(cards).some((card, i) => card.disabled !== (i > 0)))
            throw Error('Only the first memory should be unlocked for a newly adopted cat');
        act('renameCat');
        const name = document.querySelector('#catNameInput');
        if (!name) throw Error('Missing cat name input');
        name.value = '饭团';
        name.dispatchEvent(new Event('input', {bubbles:true}));
        act('saveCatName');
        """)
    try await waitForFeed("live.book.leisure.catName==='饭团' && live.book.credits===60 && !live.book.leisure.garden")
    try await check("""
        act('lounge');
        act('hobbies');
        if (document.querySelectorAll('#loungeBar .hobbyCard[data-key]').length < 4 ||
            live.book.leisure.garden || live.book.credits !== 60)
            throw Error('Employee hobbies should be available without buying the garden');
        act('lounge');
        act('leisureShop');
        document.querySelector('[data-do=leisure][data-key=garden]').click();
        """)
    try await waitForFeed("live.book.credits===0 && live.book.leisure.garden && !panel")
    try await check("""
        act('koiAlbum');
        const fish = document.querySelectorAll('#loungeBar .fishCard');
        if (loungeFocus !== 'koi' || fish.length !== 5 || Array.from(fish).filter(c => !c.disabled).length !== 1)
            throw Error('The new garden should unlock exactly one koi');
        act('lounge');
        document.querySelector('#loungeBar [data-key=sakura]').click();
        """)
    try await waitForFeed("live.book.leisure.style==='sakura' && live.book.leisure.days===0")
    try await check("""
        act('original');
        act('cabinet');
        if (!document.querySelector('#galleryDock .emptyCase')) throw Error('Expected empty cabinet');
        act('galleryDeliver');
        if(live.book.parcels.length)throw Error('Live delivery simulated');
        act('phase','sunset');act('weather','rain');
        if(StudioGallery.sky.phase!==StudioCollection.skyAt(new Date()).phase||StudioGallery.sky.weather!=='clear')
            throw Error('Old overrides should not change local time or unlock rain');
        act('sky');
        if(!document.querySelector('#panel .lifePanel[data-tab=weather]'))throw Error('Expected weather shop');
        act('close');act('original');
        """)
    try await waitForFeed("live.prefs.phase==='auto' && live.prefs.weather==='clear' && live.book.credits===0")
    print("PASS native lounge purchases, cat naming, diary locks and theme change via WKScriptMessageHandler")

    try await check("""
        const feed = window.studioFeed;
        window.studioFeed = () => {};
        const idle={rows:[],book:blank(),names:{},online:Object.keys(platforms),prefs:{cute:true}};
        // Enter a fresh live floor. Earlier snapshots can leave an automatic
        // record playing, and ordinary feed polls preserve that dance.
        act('loungeDemo');feed(idle);act('replay');act('leaders');stepReplay(300);
        if (plan.managers.length || document.querySelectorAll('.leaderRow').length!==idle.online.length)
            throw Error('Missing idle supervisors');
        const roomText=()=>document.querySelector('#panel').innerText;
        if(!['机器人','电子琴','毛线球','泡泡'].every(s=>roomText().includes(s)))
            throw Error('Idle corners missing: '+roomText());
        act('manager','manager:cindy');
        const listen=document.querySelector('[data-do=visitPeer]');
        if(!listen?.offsetWidth || !listen.innerText.includes('Anti'))throw Error('Visit action missing');
        listen.click();stepReplay(2500);feed({...idle});stepReplay(200);
        if(!roomText().includes('听 Anti 弹琴') || !roomText().includes('弹琴给 Cindy 听'))
            throw Error('No piano visit: '+roomText());
        act('manager','manager:cindy');
        document.querySelector('[data-do=leadDance]').click();stepReplay(1520);
        const vinyl=document.querySelector('.vinyl');
        if(panel!=='leaders'||vinyl?.dataset.do!=='stopRecord'||
           !roomText().includes('蜜桃汽水')||!roomText().includes('摇摆舞')||
           document.querySelector('[data-activity="manager:cindy"]').textContent!=='正在领舞')
            throw Error('Cindy missed her first dance: '+roomText());
        const next=document.querySelector('.playSong');
        feed({...idle});stepReplay(400);
        if(!next.isConnected)throw Error('Polling replaced the player');
        next.click();stepReplay(300);
        if(!roomText().includes('深海圆舞曲'))throw Error('Missing second record');
        next.click();stepReplay(300);
        if(!roomText().includes('流星快车'))throw Error('Missing third record');
        vinyl.click();stepReplay(1700);
        if(!roomText().includes('机器人'))throw Error('Stop did not send the group home');
        next.click();stepReplay(1300);
        document.querySelector('.leaderRow [data-do=stroll][data-key="manager:antigravity"]').click();
        if(panel)throw Error('The first outing did not start');
        act('leaders');stepReplay(120);
        const cindyButton=document.querySelector('.leaderRow [data-do=stroll][data-key="manager:cindy"]');
        // With no recent projects, the suite is an extra bay from the arcade.
        stepReplay(8500);
        const anti=document.querySelector('.label.boss[data-key="manager:antigravity"]');
        if (!anti || anti.hidden || !anti.title.includes('街机'))
            throw Error('Arcade visit missing: '+[panel,anti?.title,anti?.hidden]);
        feed({...idle});
        if(!cindyButton?.isConnected || cindyButton.disabled)
            throw Error('Polling replaced or disabled the outing button while Anti was away');
        cindyButton.click();stepReplay(200);
        if(panel || !scene.managerActivity(plan.leaders.find(p=>p.source==='cindy')).includes('吃拉面'))
            throw Error('Cindy could not leave for the free diner');
        feed({...idle,rows:[{id:'a',turn:'t',source:'antigravity',studio:'work',parent:'',at:1,start:1,state:'working',step:'测试',log:[]}]});
        stepReplay(7200);
        if (plan.managers.length!==1 || !anti.title.includes('巡视') || anti.hidden)
            throw Error('Supervisor did not resume patrol');
        act('manager','manager:cindy');
        const again=document.querySelector('#panel [data-do=stroll]');
        if(again?.textContent!=='跟去看看')throw Error('Cindy was recalled with Anti');
        for(let i=0;i<80 && again.textContent==='跟去看看';i++)stepReplay(150);
        if(again.disabled || again.textContent!=='出去逛逛' || !document.querySelector('[data-activity]').textContent.includes('返回'))
            throw Error('Missing action during the return walk');
        again.click();stepReplay(200);
        if(panel || !scene.managerActivity(plan.leaders.find(p=>p.source==='cindy')).includes('街机'))
            throw Error('The detail panel did not redirect Cindy');
        act('loungeDemo');feed(idle);act('replay');act('leaders');stepReplay(300);
        act('manager','manager:cindy');
        document.querySelector('[data-do=invitePeer]').click();stepReplay(11500);
        if(!roomText().includes('和 Anti 吃拉面')||!roomText().includes('和 Cindy 吃拉面'))
            throw Error('Did not arrive at the diner together: '+roomText());
        document.querySelector('.leaderRow [data-do=stroll][data-key="manager:cindy"]').click();
        stepReplay(120);
        if(panel || !scene.managerActivity(plan.leaders.find(p=>p.source==='cindy')).includes('和 Anti'))
            throw Error('Following a pair must not restart the outing');
        act('original');
        feed({rows:[], book:blank(), names:{}, online:[], prefs:{cute:true}});
        if (sim || live.rows.length || live.book.credits || live.book.parcels.length)
            throw Error('Expected a blank live feed');
        """)
    print("PASS supervisor visits, piano, three dances, separate and paired outings, follow and recall")
    let before = try await web.evaluateJavaScript("JSON.stringify(live)") as? String
    try await check("""
        act('shop');
        if (panel !== 'shop') throw Error('Shop did not open');
        act('shopTab','leisure');
        if (panel !== 'shop') throw Error('Shop closed when switching sections');
        """)
    try await capture("shop", after: 350)

    try await check("""
        act('loungeDemo');
        clearTimeout(replayTimer);
        \(hideToast)
        if (sim?.loungeDemo !== true) throw Error('Lounge demo did not start');
        const items = sim.book.leisure;
        if (!items.cat || !items.garden || items.style !== 'wisteria' || items.days !== 15)
            throw Error('Missing cat or fully grown wisteria garden');
        if (items.catDays !== 7 || items.catName !== '年糕')
            throw Error('Incorrect demo cat age or name');
        """)
    try await capture("cat", after: 3400)
    try await check("act('relax','feed');")
    try await capture("feed", after: 4200)

    try await check("act('koiAlbum');")
    for (index, day) in [0,3,7,10,15].enumerated() {
        try await check("""
            act('gardenDay','\(day)');
            const items = sim.book.leisure;
            const fish = document.querySelectorAll('#loungeBar .fishCard');
            if (loungeFocus !== 'koi' || items.style !== 'wisteria' || items.days !== \(day) ||
                fish.length !== 5 || Array.from(fish).filter(card => !card.disabled).length !== \(index + 1))
                throw Error('Incorrect koi unlocks on day \(day)');
            """)
    }
    try await check("act('fish','moon');")
    try await capture("album", after: 2520, story: "koi", fish: "moon")
    try await check("act('koiFeed');")
    try await advance(4200, story: "feed", fish: "moon")
    try await check("""
        act('fish','gold');
        document.querySelector('#loungeBar [data-do=hobbies]').click();
        if (loungeFocus !== 'feed' || loungeGuide.person.hobby !== 'feed')
            throw Error('Album should find a colleague who enjoys feeding fish');
        """)
    try await advance(4200, story: "feed", fish: "gold")

    try await check("""
        act('lounge');
        act('hobbies');
        const cards = Array.from(document.querySelectorAll('#loungeBar .hobbyCard[data-key]'));
        if (new Set(cards.map(card => card.dataset.key)).size < 4 ||
            cards.some(card => !card.textContent.trim() ||
                !['cat','feed','arcade','ramen'].includes(card.dataset.kind)))
            throw Error('Missing employee identities or hobbies');
        """)
    for (kind, image, milliseconds) in [("feed","hobby",4160), ("arcade","hobby-arcade",3300)] {
        try await check("""
            const card = document.querySelector('#loungeBar .hobbyCard[data-key][data-kind=\(kind)]:not(:disabled)');
            if (!card) throw Error('No available employee enjoys \(kind)');
            const key = card.dataset.key;
            card.click();
            const playing = document.querySelector('#loungeBar .hobbyCard.playing');
            if (loungeFocus !== '\(kind)' || playing?.dataset.key !== key)
                throw Error('Selected employee did not start \(kind)');
            """)
        try await capture(image, after: milliseconds)
        try await check("""
            const playing = document.querySelectorAll('#loungeBar .hobbyCard.playing');
            if (loungeFocus !== '\(kind)' || playing.length !== 1 || playing[0].dataset.kind !== '\(kind)')
                throw Error('Lost the selected hobby during \(kind)');
            """)
    }
    try await check("""
        act('lounge');
        if (document.querySelector('#loungeBar .hobbyCard')) throw Error('Still in employee hobbies');
        const balance = sim.book.credits;
        act('gardenDay','3');
        if (sim.book.leisure.days !== 3) throw Error('Garden age did not change');
        act('leisure','sakura');
        const items = sim.book.leisure;
        if (items.style !== 'sakura' || items.days !== 3 || sim.book.credits !== balance)
            throw Error('Style change lost garden progress or cost credits');
        act('relax','arcade');
        """)
    try await capture("arcade", after: 3300)
    try await check("act('relax','ramen');")
    try await capture("ramen", after: 3300)

    try await check("act('catJournal');")
    for (index, milestone) in [(0,"home"), (1,"yarn"), (3,"perch"), (7,"friend")].enumerated() {
        let (day, story) = milestone
        try await check("""
            act('catDay','\(day)');
            const cards = document.querySelectorAll('#loungeBar .memoryCard');
            if (sim.book.leisure.catDays !== \(day) || cards.length !== 4 ||
                Array.from(cards).filter(card => !card.disabled).length !== \(index + 1) ||
                !document.querySelector('#loungeBar .memoryCard[data-key=\(story)]:enabled'))
                throw Error('Incorrect memory unlocks on day \(day)');
            """)
        if day > 0 { try await capture(story, after: 2520, story: story) }
        else { try await advance(2520, story: story) }
    }
    try await check("document.querySelector('#loungeBar .memoryCard[data-key=yarn]').click();")
    try await advance(2520, story: "yarn")
    try await check("""
        const balance = sim.book.credits;
        act('renameCat');
        const name = document.querySelector('#catNameInput');
        name.value = '豆包';
        name.dispatchEvent(new Event('input', {bubbles:true}));
        act('saveCatName');
        if (sim.book.leisure.catName !== '豆包' || sim.book.leisure.catDays !== 7 ||
            sim.book.credits !== balance || live.book.leisure.catName === '豆包')
            throw Error('Demo rename or memory replay changed the wrong state');
        """)

    try await check("""
        act('resetLounge');
        if (!sim?.loungeDemo || panel !== 'shop' || sim.book.credits !== 90 ||
            sim.book.leisure.cat || sim.book.leisure.garden || sim.book.leisure.days !== 0)
            throw Error('Failed to reset the lounge shop and demo balance');
        act('leisure','cat');
        if (!sim.book.leisure.cat || sim.book.leisure.garden || sim.book.credits !== 60)
            throw Error('Incorrect cat purchase');
        act('leisureShop');
        act('leisure','cat');
        if (!sim.book.leisure.cat || sim.book.credits !== 60)
            throw Error('Duplicate cat purchase changed ownership or credits');
        act('leisure','garden');
        if (!sim.book.leisure.garden || !sim.book.leisure.cat || sim.book.credits !== 0)
            throw Error('Incorrect garden purchase');
        act('replay');
        if (sim !== null) throw Error('Lounge replay did not exit');
        """)
    let after = try await web.evaluateJavaScript("JSON.stringify(live)") as? String
    guard let before, before == after else { throw CocoaError(.fileReadCorruptFile) }
    print("PASS lounge shop, cat diary unlocks, memory replay, naming, koi album, selected feeding, employee hobbies, garden growth and style, arcade, ramen, purchases and replay isolation")

    // Keep the gallery on the same isolated feed. Check the project ledger,
    // not just the selected shelf's caption, when a delivery earns a star.
    try await check("""
        act('cabinetDemo');
        \(hideToast)
        const dock = document.querySelector('#galleryDock');
        const slots = () => document.querySelectorAll('#caseSlots button[data-do=exhibit]');
        if (!sim?.galleryDemo || !StudioGallery.open || !dock || dock.hidden || slots().length !== 6)
            throw Error('Expected an open gallery with six exhibits on the first shelf');
        const items = () => StudioCollection.entries(sim.book);
        const old = items(), receipts = sim.book.parcels.length;
        if (old.length !== 8 || old[0].count !== 2 || old[0].level !== 1)
            throw Error('Incorrect gallery demo projects or initial star level');
        act('galleryDeliver');
        const grown = items();
        if (sim.book.parcels.length !== receipts + 1 || grown.length !== old.length ||
            grown[0].studio !== old[0].studio || grown[0].count !== 3 || grown[0].level !== 2 ||
            grown.slice(1).some((item,i) => item.count !== old[i+1].count))
            throw Error('A gallery delivery should upgrade only the first exhibit to two stars');
        const first = dock.textContent;
        act('exhibit','1');
        if (first === dock.textContent) throw Error('Selecting the second exhibit did not change its details');
        act('casePage','1');
        if (slots().length !== 2) throw Error('Expected two exhibits on the second shelf');
        act('casePage','0');
        if (slots().length !== 6) throw Error('Did not return to the first shelf');
        act('exhibit','0');
        if (dock.querySelector('[data-do=phase],[data-do=weather]') || !dock.querySelector('[data-do=sky]'))
            throw Error('Cabinet should offer the weather shop with no legacy overrides');
        """)
    for weather in ["clear","rain","snow"] {
        try await check("""
            // Supply a selected weather fixture from an isolated, unlocked ledger.
            sim.book.life={...sim.book.life,owned:['rain','snow'],weather:'\(weather)'};
            StudioGallery.sync(sim);
            if (!StudioGallery.open || StudioGallery.sky.phase!==StudioCollection.skyAt(new Date()).phase ||
                StudioGallery.sky.weather!=='\(weather)')throw Error('Expected local clock and \(weather) in gallery');
            """)
        try await capture("case-\(weather)", after: 1550)
    }
    try await check("""
        act('original');
        if (StudioGallery.open || !sim?.galleryDemo || StudioGallery.sky.weather !== 'snow')
            throw Error('Returning to the office should preserve selected weather');
        """)
    try await capture("office-snow", after: 1900)
    try await check("""
        act('replay');
        if (sim !== null || StudioGallery.open) throw Error('Gallery replay did not exit');
        """)
    let afterGallery = try await web.evaluateJavaScript("JSON.stringify(live)") as? String
    guard before == afterGallery else { throw CocoaError(.fileReadCorruptFile) }
    print("PASS gallery shelves, project star upgrade, daylight, weather and isolated demo exit")

    try await check("""
        act('socialDemo');
        \(hideToast)
        if (!sim?.socialDemo || sim.book.credits !== 180 ||
            sim.book.social.rooms.length || sim.book.social.bonds.length)
            throw Error('Expected an empty social demo with 180 credits');
        for (let replay=0; replay<2; replay++) {
            act('hangout','chat');
            window.stepReplay(3500);
            const {bonds} = sim.book.social;
            if (bonds.length !== 1 || bonds[0].points !== 1 || sim.book.credits !== 180)
                throw Error('Demo chat or replay gave the wrong reward');
        }
        """)
    let builds = [("cafe",150), ("roof",110), ("games",60), ("spa",0)]
    for (index, build) in builds.enumerated() {
        let (kind, credits) = build
        try await check("""
            act('socialRoom','\(kind)');
            act('buildRoom','\(kind)');
            const rooms = sim.book.social.rooms;
            if (sim.book.credits !== \(credits) || rooms.length !== \(index+1) || !rooms.includes('\(kind)'))
                throw Error('Incorrect room purchase or balance for \(kind)');
            """)
        try await capture("duo-\(kind)", after: 4400)
        try await check("""
            const {bonds} = sim.book.social;
            if (bonds.length !== 1 || bonds[0].points !== \(index+2) || !bonds[0].today.includes('\(kind)'))
                throw Error('The same pair should earn one point for \(kind)');
            """)
    }
    try await check("act('fit');")
    try await capture("expanded-office", after: 500)
    try await check("""
        if (sim.book.social.bonds[0].points !== 5 || sim.book.credits !== 0)
            throw Error('Expected five friendship points after four expansions');
        act('replay');
        if (sim !== null) throw Error('Social demo did not exit');
        """)
    let afterSocial = try await web.evaluateJavaScript("JSON.stringify(live)") as? String
    guard before == afterSocial else { throw CocoaError(.fileReadCorruptFile) }
    print("PASS social replay, room purchases, five friendship points and isolated demo exit")
}
