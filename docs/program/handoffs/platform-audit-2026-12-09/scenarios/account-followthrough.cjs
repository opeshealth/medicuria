const { chromium, base, coverage, path, folder, fs, read, write, now, login,
  screenAt, serviceEvent, counts, errorName } = require('./browser-common.cjs');

const input = name => read(path.join(folder, name));
const previous = new Set();
for (const r of input('workflow-round-accounts.json').rows) {
  if (r.atTask && r.clicked) previous.add(r.card);
}
for (const r of input('account-workflows.json').rows) {
  if (r.tasks.some(t => t.atTask && t.interaction?.control)) previous.add(r.card);
}
for (const r of input('read-controls.json').rows) {
  if (r.atTask && r.readAction) previous.add(r.card);
}
const registered = new Map(screenAt);
for (const p of input('../evidence/programme-ui.json').pages) registered.set(p.route, p.id);
const assignments = input('accounts.json');
const filename = 'account-followthrough.json';
const results = fs.existsSync(path.join(folder, filename)) ? input(filename) :
  { origin: base, started: now(), earlierActionCards: [...previous].sort(), rows: [] };
const readLabel = /^(refresh|retry|reload|show filters|hide filters|clear filters|apply filters|refresh list|view history|show history|show details|view details|next page|previous page|search|search records|load more|view results|show all)$/i;

async function eligibleActions(area, currentId, ownTasks) {
  const options = [];
  if (currentId==='patient-portal-home' || currentId==='M18-S01') {
    const record = area.locator('#pp-menu').getByRole('button',{name:/^(my health record|mon dossier de santé)$/i}).filter({visible:true});
    if (await record.count() && await record.first().isEnabled()) {
      options.push({locator:record.first(),type:'open own health record',destination:'M18-S02'});
    }
  }
  const buttons = area.getByRole('button', { name: readLabel }).filter({visible:true});
  for (const b of await buttons.all()) {
    if (await b.isEnabled()) options.push({ locator:b, type:'read control', name:await b.getAttribute('aria-label') || (await b.innerText()).trim() });
  }
  for (const b of await area.getByRole('tab', { selected:false }).filter({visible:true}).all()) {
    if (await b.isEnabled()) options.push({locator:b, type:'worklist tab'});
  }
  for (const b of await area.locator('details:not([open]) > summary').filter({visible:true}).all()) {
    options.push({locator:b, type:'expand task details'});
  }
  if (/^(SUR|FIN|X)-/.test(currentId)) {
    for (const b of await area.locator('button[aria-haspopup=dialog][aria-expanded=false]').filter({visible:true}).all()) {
      if (await b.isEnabled()) options.push({locator:b,type:'inspect offered programme form'});
    }
  }
  const links = area.locator('a[href]').filter({visible:true});
  const paths = await links.evaluateAll(es => es.map(e=>[new URL(e.href).origin,new URL(e.href).pathname]));
  for (const [i, [origin, route]] of paths.entries()) {
    const id = registered.get(route);
    if (origin===base && id && id!==currentId && ownTasks.has(id)) {
      options.push({locator:links.nth(i), type:'linked assigned task', destination:id});
    }
  }
  return options;
}

async function visit(page, id, route, ownTasks) {
  const events = [];
  const listener = r => { const e=serviceEvent(r); if(e?.method==='GET') events.push(e); };
  page.on('response', listener);
  const result = {id, started:now()};
  try {
    const item=page.locator('a[href]').filter({visible:true});
    if (new URL(page.url()).pathname!==route) {
      const addresses=await item.evaluateAll(es=>es.map(e=>new URL(e.href).origin+new URL(e.href).pathname));
      const link=addresses.indexOf(new URL(route,base).href);
      if (link<0) { result.outcome='Task entry no longer offered'; return result; }
      await item.nth(link).click();
      await page.waitForURL(u=>u.pathname===route, {waitUntil:'domcontentloaded',timeout:8000});
    }
    result.atTask=true;
    await page.waitForLoadState('networkidle',{timeout:2200}).catch(()=>{});
    await page.waitForTimeout(300);
    result.onOpen=counts(events.splice(0));
    let work=page.locator('[data-real-screen-id="'+id+'"],section[data-screen-id="'+id+'"]').filter({visible:true}).first();
    result.area=await work.count()?'registered task':'main content';
    if (result.area==='main content') work=page.locator('main').filter({visible:true}).last();
    if (!await work.count()) { result.outcome='Work area missing'; return result; }
    result.inventory = await work.evaluate(el=>{
      const visible=e=>e.getClientRects().length>0;
      const buttons=[...el.querySelectorAll('button')].filter(visible);
      return {rows:[...el.querySelectorAll('tbody tr')].filter(visible).length,
        buttons:buttons.length, enabledButtons:buttons.filter(e=>!e.disabled && e.getAttribute('aria-disabled')!=='true').length,
        alerts:[...el.querySelectorAll('[role=alert]')].filter(visible).length};
    });
    const opts=await eligibleActions(work,id,ownTasks);
    if (!opts.length) { result.outcome='No eligible read or linked task control was offered'; return result; }
    const action=opts[0];
    result.type=action.type;
    if (action.name) result.label=action.name;
    if (action.destination) result.expectedDestination=action.destination;
    const handle=await action.locator.elementHandle();
    await action.locator.click(); result.clicked=true;
    if (action.type==='worklist tab') result.selected=await handle.getAttribute('aria-selected').catch(()=>null);
    if (action.type==='expand task details') result.expanded=await handle.evaluate(el=>el.parentElement.open).catch(()=>null);
    await page.waitForLoadState('networkidle',{timeout:2000}).catch(()=>{});
    await page.waitForTimeout(350);
    result.reached=registered.get(new URL(page.url()).pathname)||null;
    if (action.type==='open own health record') {
      const panel=page.locator('[data-module=M18][data-screen=S02]').filter({visible:true});
      if (await panel.count()) {
        result.reached='M18-S02';
        result.recordStates=await panel.locator('[data-state]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('data-state')).filter(s=>['signin','forbidden','unavailable','external','error','ready','loading'].includes(s)));
      }
    }
    if (action.type==='inspect offered programme form') result.dialogOpened=!!await page.getByRole('dialog').filter({visible:true}).count();
    result.afterAction=counts(events);
    result.outcome=result.expectedDestination && result.expectedDestination===result.reached ? 'Opened the offered assigned task' :
      result.dialogOpened ? 'Inspected the offered form without submitting it' : 'Read control activated';
  } catch(e) { result.error=errorName(e); }
  finally { page.off('response',listener); result.finished=now(); }
  return result;
}

async function run(b, card) {
  const row={card:card.id,started:now(),tasks:[]};
  const ctx=await b.newContext({viewport:{width:1440,height:950}});
  try {
    const page=await ctx.newPage(); page.setDefaultTimeout(7000);
    await login(page,card); row.signedIn=true;
    await page.waitForLoadState('networkidle',{timeout:2500}).catch(()=>{});
    const account=assignments.find(x=>x.card===card.id);
    const receipts=new Set(account.tasks.filter(t=>t.atTask).map(t=>t.screen));
    for(const t of account.programmeTasks || []) if(t.atTask) receipts.add(t.id);
    const home=page.url();
    const targets=await page.locator('a[href]').evaluateAll(es=>[...new Set(es.filter(e=>e.getClientRects().length).map(e=>e.href))]);
    const choices=targets.map(h=>new URL(h)).filter(u=>u.origin===base && registered.has(u.pathname))
      .map(u=>[registered.get(u.pathname),u.pathname]).filter(([id])=>!id.startsWith('G-'));
    if (card.id==='patient' && !choices.length) choices.push(['patient-portal-home',new URL(home).pathname]);
    row.offeredTasks=[...new Set(choices.map(([id])=>id))];
    const ownTasks=new Set([...receipts,...row.offeredTasks]);
    for(const [id,route] of choices) {
      if(row.tasks.length) {
        await page.goto(home,{waitUntil:'domcontentloaded',timeout:15000});
        await page.waitForLoadState('networkidle',{timeout:2200}).catch(()=>{});
      }
      const t=await visit(page,id,route,ownTasks); row.tasks.push(t);
      if (t.clicked) break;
    }
  } catch(e) { row.error=errorName(e); }
  finally {
    await ctx.close(); row.finished=now();
    const i=results.rows.findIndex(r=>r.card===card.id);
    if(i<0) results.rows.push(row);
    else { (results.earlierAttempts ||= []).push(results.rows[i]); results.rows[i]=row; }
    write(filename,results);
  }
}

(async()=>{
  const b=await chromium.launch({channel:'chrome'});
  try {
    for (const c of coverage.demoCards) {
      const old=results.rows.find(r=>r.card===c.id);
      const retry=process.argv.includes('--retry-incomplete') && old && !old.tasks.some(t=>t.clicked) &&
        (!old.tasks.length || old.error || old.tasks.some(t=>t.error || t.outcome==='Task entry no longer offered'));
      const extra=process.argv.includes('--own-record-and-forms') && old && !old.tasks.some(t=>t.clicked) &&
        (c.id==='patient' || c.id.startsWith('programmes-'));
      if (!previous.has(c.id) && (!old || retry || extra)) await run(b,c);
    }
  } finally { await b.close(); results.finished=now(); write(filename,results); }
})().catch(e=>{console.error(errorName(e)); process.exitCode=1;});
