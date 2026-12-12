const {fs,path,chromium,folder,base,coverage,screens,screenAt,write,now,login,errorName,serviceEvent,counts}=require('./browser-common.cjs');
const cards=coverage.demoCards;
const previousHomes=JSON.parse(fs.readFileSync(path.join(folder,'../evidence/demo-role-homes.json'),'utf8')).rows;
const before=new Map(previousHomes.map(r=>[r.card,r.registeredScreenLinks]));
const seed=new Map();
for (const line of fs.readFileSync('deploy/synthetic/init/personas.catalog','utf8').split(/\r?\n/)){
  const [mid,persona]=line.split('|'); if(/^M\d\d$/.test(mid))seed.set(persona,[...(seed.get(persona)||[]),mid]);
}
const effects=['Refresh','Refresh list','Reload','Refresh worklist','Refresh queue','Refresh results','Refresh status','Show queue','View worklist','Load queue','Search'];
const tail=process.argv.includes('--tail');
const output=tail?'account-tail.json':'account-tasks.json';
const {ask,measureHome}=require('./account-questions.cjs');
const resume=fs.existsSync(path.join(folder,output))?JSON.parse(fs.readFileSync(path.join(folder,output))):null;
const result=resume||{started:now(),origin:base,rows:[]};
if(result.finished){(result.earlierSweeps||=[]).push({finished:result.finished,complete:result.rows.filter(r=>r.finished).length});delete result.finished;write(output,result);}
const queue=cards.filter(c=>!result.rows.some(r=>r.card===c.id&&r.signIn==='expected-home'&&r.finished&&r.presentationRights));
if(tail)queue.reverse();
async function observe(browser,card){
  const context=await browser.newContext({viewport:{width:1440,height:900}});
  const p=await context.newPage(); p.setDefaultTimeout(6500); p.setDefaultNavigationTimeout(18000);
  const old=result.rows.find(r=>r.card===card.id);
  const reuse=old?.signIn==='expected-home'&&old.finished;
  const record=reuse?{...old,followupStarted:now()}:{card:card.id,persona:card.persona,profile:card.menu,started:now(),tasks:[]};
  let events=null;
  p.on('response',res=>{const e=serviceEvent(res);if(e&&events)events.push(e);});
  try {
    await login(p,card);record.signIn='expected-home';
    record.presentationRights=await ask(p,card);
    if(coverage.demoCards.find(c=>c.menu===card.menu)?.id===card.id)record.homeLayout=await measureHome(p,card);
    if(reuse){record.followupFinished=now();return;}
    await p.waitForTimeout(350);
    const homeLinks=await p.locator('a[href]').evaluateAll(ns=>ns.map(n=>new URL(n.href).pathname));
    const ids=new Set([...homeLinks.map(h=>screenAt.get(h)).filter(Boolean),...(before.get(card.id)||[])]);
    const fromHome=new Set(ids);
    for(const mid of seed.get(card.persona)||[]){
      if(![...ids].some(id=>id.startsWith(mid+'-'))){
        const candidate=coverage.screens.find(s=>s.module===mid&&s.designCandidateRoleIDs.includes(card.menu))||coverage.screens.find(s=>s.module===mid);
        if(candidate)ids.add(candidate.id);
      }
    }
    // Patient and non-clinical homes may use supplementary links outside the canonical navigation map.
    if(!ids.size)for(const s of coverage.screens.filter(s=>s.designCandidateRoleIDs.includes(card.menu)&&s.module!=='SHARED').slice(0,1))ids.add(s.id);
    const safeHomePaths=homeLinks.filter(h=>/^\/(portal\/patient|workforce|platform)(\/|$)/.test(h)&&h!==new URL(card.home,base).pathname&&screenAt.has(h));
    record.homeDestinationCount=new Set(safeHomePaths).size;
    for(const id of ids){
      if(id==='G-S07')continue; // A dedicated case exercises session lock.
      const screen=screens.get(id); if(!screen)continue;
      const row={screen:id,module:screen.module,started:now()};record.tasks.push(row);
      try{
        const target=new URL(screen.navigationHrefToVerify,base);
        const onHome=new URL(p.url()).pathname===new URL(card.home,base).pathname;
        const link=p.locator('a[href]').filter({visible:true});
        const position=onHome?await link.evaluateAll((els,url)=>els.findIndex(e=>new URL(e.href).pathname===url),target.pathname):-1;
        events=[];
        if(position>=0){row.entry='visible home link';await link.nth(position).click({timeout:3000});await p.waitForURL(u=>u.pathname===target.pathname,{timeout:4000});}
        else{row.entry=homeLinks.includes(target.pathname)?'visible home link opened by address':fromHome.has(id)?'registered home link, opened by its address':'registered module task';await p.goto(target.href,{waitUntil:'domcontentloaded'});}
        await p.waitForTimeout(580);
        row.atTask=new URL(p.url()).pathname===target.pathname;row.reads=counts(events);
        const main=p.locator('main').last();row.hasWorkArea=await main.count()>0;
        if(!row.hasWorkArea)continue;
        const eligible=await main.getByRole('button').evaluateAll((ns,labels)=>ns.filter(n=>!n.disabled&&n.getClientRects().length&&labels.includes(n.innerText.trim())).map(n=>n.innerText.trim()),effects);
        if(eligible.length){
          const label=eligible[0];const btn=main.getByRole('button',{name:label,exact:true}).first();
          events=[];await btn.click({timeout:2200});await p.waitForTimeout(500);
          row.interaction={control:label,responses:counts(events)};
        }
        row.controls=await main.evaluate(n=>({enabled:n.querySelectorAll('button:not([disabled])').length,disabled:n.querySelectorAll('button[disabled]').length}));
      }catch(e){row.blocker=errorName(e);}finally{events=null;row.finished=now();}
    }
    record.finished=now();
  }catch(e){record.blocker=errorName(e);}finally{
    await context.close();result.rows=result.rows.filter(x=>x.card!==card.id);result.rows.push(record);write(output,result);
  }
}
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});let next=0;try{
  async function run(){while(next<queue.length){const card=queue[next++];
    if(tail){
      let current;try{current=JSON.parse(fs.readFileSync(path.join(folder,'account-tasks.json'),'utf8'));}catch{}
      if(current?.rows.some(r=>r.card===card.id&&r.signIn==='expected-home'&&r.finished&&r.presentationRights))continue;
    }
    await observe(b,card);
  }}
  await Promise.all([run(),run()]);
}finally{await b.close();result.finished=now();write(output,result);}})().catch(e=>{console.error(errorName(e));process.exitCode=1;});
