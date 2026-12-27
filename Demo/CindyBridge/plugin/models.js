// The private directory and worker are scoped to one Cindy account. Only display
// fields and ephemeral keys cross the picker bridge, never a raw provider route.
function createModels({ read, write, now, validID }) {
  const engines = { 'claude-code': 'cc', codex: 'codex', pi: 'pi', acp: 'acp' };
  const titles = { cc: 'Claude Code', codex: 'Codex', pi: 'Pi', acp: 'ACP' };
  const fail = code => { throw Object.assign(new Error('unavailable'), { code }); };
  const safe = (s, max = 256) => typeof s === 'string' && s.trim() && s.length <= max
    && !/[\x00-\x1f\x7f]/.test(s);
  const display = (s, fallback) => safe(s) ? s.trim() : fallback;
  const key = () => Array.from(crypto.getRandomValues(new Uint8Array(16)),
    value => value.toString(16).padStart(2, '0')).join('');
  const deviceOK = id => typeof id === 'string' && id !== 'local' && /^[A-Za-z0-9_.:-]{1,128}$/.test(id);
  const same = (a,b) => !!a && !!b && ['agentKind','providerId','model','agentDeviceId']
    .every(field => (a[field] ?? '') === (b[field] ?? ''));
  const prefFile = 'model-preference.json';
  let active, status = 'checking', options = [], partial = false;
  let lastCheck = 0, working = false, previous, supportsNative = false;

  // Copy exactly the SDK's route fields. Never let a browser request supply one.
  function routeOf(r) {
    if (!r || !Object.hasOwn(titles,r.agentKind) || !safe(r.model) || !safe(r.providerId,128)
        || (r.agentDeviceId !== undefined && !deviceOK(r.agentDeviceId))
        || (r.modelGroup !== undefined && !safe(r.modelGroup,128))
        || (r.effort !== '' && !safe(r.effort,32))
        || ![true,false,'ultrafast'].includes(r.fastMode)
        || (r.agentKind === 'acp' && (!r.providerId.startsWith('acp-plugin:') || r.fastMode))) fail('SELECTION');
    return { agentKind:r.agentKind, providerId:r.providerId, model:r.model, effort:r.effort,
      fastMode:r.fastMode, ...(r.agentDeviceId ? {agentDeviceId:r.agentDeviceId} : {}),
      ...(r.modelGroup ? {modelGroup:r.modelGroup} : {}) };
  }

  async function catalogue(device) {
    const suffix = device ? '?agent_device_id=' + encodeURIComponent(device) : '';
    let timer;
    const timeout = new Promise((_,reject) => {
      timer = setTimeout(() => reject(new Error('catalogue timeout')), 8000);
    });
    const data = await Promise.race([fetch('/agent-models'+suffix).then(r=>r.json()),timeout])
      .finally(() => clearTimeout(timer));
    if (!data?.ok || !Array.isArray(data.models) || (device && data.agentDeviceId !== device))
      fail(device ? 'ROUTE_UNAVAILABLE' : 'CATALOGUE');
    return data;
  }
  async function directory() {
    const caps = await cindy.tasks.capabilities();
    if (caps.hiddenTasks !== true || typeof cindy.tasks.setHidden !== 'function'
        || !['create','send','getRun','readMessages','cancel','setHidden'].every(op => caps.operations?.includes(op)))
      fail('CAPABILITY');
    supportsNative = typeof cindy.pickModel === 'function';
    const local = await catalogue();
    const remote = caps.remoteRoutes === true && local.supportsRemoteRoutes === true;
    const raw = remote ? (local.locations || []).filter(l => deviceOK(l?.agentDeviceId)) : [];
    const locations = raw.map(l => {
      const namesakes = raw.filter(other => other.name === l.name &&
        other.agentDeviceId.startsWith('share:') === l.agentDeviceId.startsWith('share:'));
      const ordinal = namesakes.length > 1 ? ' ('+(namesakes.indexOf(l)+1)+')' : '';
      return {...l, displayName:display(l.name,'未命名来源').slice(0,230)+ordinal};
    });
    return { local, remote, locations };
  }
  function rows(models, location) {
    const items = [];
    for (const m of models) {
      if (!m || !Object.hasOwn(engines,m.agent) || !safe(m.id) || !safe(m.providerId,128)) continue;
      const agentKind = engines[m.agent], device = location?.agentDeviceId;
      const efforts = [...new Set((Array.isArray(m.efforts) ? m.efforts : []).filter(e => safe(e,32)))];
      const defaultEffort = safe(m.defaultEffort,32) ? m.defaultEffort : '';
      const source = !device ? '本机' : (device.startsWith('share:') ? '分享 · ' : '设备 · ')
        + location.displayName;
      const route = routeOf({agentKind,providerId:m.providerId,model:m.id,effort:defaultEffort,
        fastMode:false,...(device ? {agentDeviceId:device} : {})});
      const info = { key:key(), name:display(m.name,m.id), id:m.id, source,
        provider:display(m.providerName,'默认供应商'), agent:display(m.harnessName,titles[agentKind]),
        visible:m.visible !== false, defaultEffort,
        efforts:efforts.map(id => ({id,name:display(m.effortDisplayNames?.[id],id)})) };
      items.push({info,route});
    }
    return items;
  }
  async function all() {
    const {local,locations} = await directory();
    const localRows = rows(local.models);
    const results = await Promise.allSettled(locations.map(async location => {
      const remote = await catalogue(location.agentDeviceId);
      return rows(remote.models,location);
    }));
    partial = results.some(r => r.status === 'rejected');
    options = localRows.concat(...results.filter(r => r.status === 'fulfilled').map(r => r.value));
    if (active) status = active.route.modelGroup || options.some(item => same(item.route,active.route))
      ? 'ready' : 'ROUTE_UNAVAILABLE';
    lastCheck = now();
  }

  // Refresh only the selected location when checking or sending an invitation.
  async function resolve(route) {
    const {local,remote,locations} = await directory();
    if (route.agentDeviceId && !remote) fail('CAPABILITY');
    // Cindy alone resolves merged providers and smart groups. The picker's
    // current candidate may be different when the task is created.
    if (route.modelGroup) return;
    const location = locations.find(l => l.agentDeviceId === route.agentDeviceId);
    if (route.agentDeviceId && !location) fail('ROUTE_UNAVAILABLE');
    const data = location ? await catalogue(route.agentDeviceId) : local;
    const match = rows(data.models,location).find(item => same(item.route,route));
    if (!match) fail('MODEL');
    const info = match.info;
    if (route.effort && info.efforts.length && route.effort !== info.defaultEffort
        && !info.efforts.some(e => e.id === route.effort)) fail('MODEL');
    return info;
  }

  function selection(route,info) {
    return {version:1,selection:key(),route:routeOf(route),label:info?.name || route.model,
      source:route.modelGroup ? 'Cindy 智能路由' :
        [info?.source,info?.provider,info?.agent].filter(Boolean).join(' · ').slice(0,256)};
  }
  async function save(pref) {
    await write(prefFile,pref);
    active = pref;
    status = 'ready';
    lastCheck = now();
  }

  // Upgrade 1.2's unique, explicit Opus share once. A new account starts
  // unconfigured. A damaged preference is never silently replaced.
  async function boot() {
    try {
      const pref = await read(prefFile);
      if (pref !== undefined) {
        if (pref?.version !== 1 || !validID(pref.selection)) fail('SELECTION');
        active = {...pref,route:routeOf(pref.route)};
        await resolve(active.route);
        status = 'ready';
      } else {
        const prior = await read('heartbeat.json');
        if (prior?.mode !== 'opus' || !prior.unified) fail('SELECTION');
        const {locations} = await directory();
        const shares = locations.filter(l => l.agentDeviceId.startsWith('share:')
          && /^claude-ug\s*·\s*chengfei$/i.test(l.name?.trim()));
        if (shares.length !== 1) fail('SHARE');
        const remote = await catalogue(shares[0].agentDeviceId);
        const list = rows(remote.models,shares[0]).filter(item => item.route.agentKind === 'cc');
        let matches = list.filter(item => item.route.model === 'claude-opus-5-5');
        if (!matches.length) matches = list.filter(item => item.route.model === 'anthropic/claude-opus-5-5');
        if (matches.length !== 1) fail('MODEL');
        const {route,info} = matches[0];
        if (info.efforts.some(e=>e.id === 'medium')) route.effort='medium';
        await save(selection(route,info));
      }
    } catch (error) { status = codeOf(error); }
    lastCheck = now();
  }
  function codeOf(error) {
    return ['MODEL','SHARE','SELECTION','CAPABILITY','ROUTE_UNAVAILABLE','PERMISSION_DENIED',
      'CANCELLED','BUSY','EXPIRED','STORAGE'].includes(error?.code) ? error.code : 'CATALOGUE';
  }
  function diagnostics() {
    return { unified:true,mode:'models',route:status,...(active ? {
      selection:active.selection,model:active.route.model,label:display(active.label,active.route.model),
      source:display(active.source,'Cindy'),effort:active.route.effort } : {}) };
  }
  function report(id,saved) {
    const choice = options.find(item => same(item.route,active?.route));
    return {id,saved,partial,native:supportsNative,models:options.map(item => item.info),
      activeKey:active && !active.route.modelGroup && !active.route.fastMode ? choice?.info.key || '' : '',
      activeEffort:active?.route.effort || ''};
  }
  async function handle(req) {
    const stillCurrent = async () => {
      if (now() >= req.expires || (await read('model-request.json'))?.id !== req.id) fail('EXPIRED');
    };
    if (req.op === 'list') {
      await all();
      return report(req.id,false);
    }
    let route;
    if (req.op === 'choose') {
      const matched = options.find(item => item.info.key === req.key);
      if (!matched || (req.effort !== '' && req.effort !== matched.info.defaultEffort
          && !matched.info.efforts.some(e => e.id === req.effort))) fail('SELECTION');
      route = {...matched.route,effort:req.effort || matched.info.defaultEffort};
    } else if (req.op === 'pick') {
      const caps = await cindy.tasks.capabilities();
      if (typeof cindy.pickModel !== 'function') fail('CAPABILITY');
      await stillCurrent();
      const picked = await cindy.pickModel({allowRemote:caps.remoteRoutes === true,
        ...(active ? {initial:active.route} : {})});
      if (!picked?.ok) fail(picked?.errorCode || 'CANCELLED');
      route = routeOf(picked.route);
    } else fail('SELECTION');
    const info = await resolve(route);
    await stillCurrent();
    await save(selection(route,info));
    return report(req.id,true);
  }

  const initialized = boot();
  async function poll() {
    if (working) return;
    working = true;
    try {
      await initialized;
      const req = await read('model-request.json');
      if (req && validID(req.id) && req.id !== previous && Number.isFinite(req.expires)
          && req.expires > now() && req.expires <= now()+300) {
        previous = req.id;
        if ((await read('model-claim.json'))?.id === req.id) return;
        await write('model-claim.json',{id:req.id});
        let result;
        try { result = await handle(req); }
        catch (err) { result = {id:req.id,error:codeOf(err),native:supportsNative}; }
        if (now() < req.expires && (await read('model-request.json'))?.id === req.id)
          await write('model-response.json',result);
        return true;
      } else if (active && now()-lastCheck > 60) {
        try { await resolve(active.route); status = 'ready'; }
        catch (err) { status = codeOf(err); }
        lastCheck = now();
        return true;
      }
    } catch (_) { /* No host errors or private provider data in logs. */ }
    finally { working = false; }
  }

  async function forJob(job) {
    await initialized;
    if (!validID(job.selection) || !validID(job.meeting) || typeof job.followup !== 'boolean') fail('SELECTION');
    if (job.followup) {
      const data = await read('meeting-routes.json');
      const pin = data?.items?.find(p => p.meeting === job.meeting && p.selection === job.selection);
      if (!pin || pin.route?.modelGroup) fail('SELECTION');
      const route = routeOf(pin.route);
      await resolve(route);
      return {...pin,route};
    }
    if (!active || job.selection !== active.selection) fail('SELECTION');
    const pref = active;
    await resolve(pref.route);
    return pref;
  }

  async function pin(job,accepted,label) {
    if (job.followup) return;
    const route = routeOf(accepted);
    if (route.modelGroup) fail('MISMATCH');
    const data = await read('meeting-routes.json') ?? {items:[]};
    const items = data.items.filter(p => p.at > now()-86400 && p.meeting !== job.meeting);
    items.push({meeting:job.meeting,selection:job.selection,route,label,at:now()});
    await write('meeting-routes.json',{items:items.slice(-256)});
  }
  return {poll,initialized,diagnostics,forJob,pin,same,routeOf};
}
