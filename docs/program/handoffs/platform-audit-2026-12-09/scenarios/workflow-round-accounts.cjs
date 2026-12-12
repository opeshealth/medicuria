const {fs,path,chromium,folder,coverage,read,write,base,now,screens,screenAt,login,errorName}=require('./browser-common.cjs');
const recovery=process.argv.includes('--verify-restart');
const file=recovery?'workflow-round-restart-account.json':'workflow-round-accounts.json',out=fs.existsSync(path.join(folder,file))?read(path.join(folder,file)):{origin:base,started:now(),rows:[]};
const cards=recovery?coverage.demoCards.filter(c=>c.id==='doctor'):coverage.demoCards;
const roster=read(path.join(folder,'accounts.json'));
const prim=read(path.join(folder,'primary-controls.json')).rows;
const allowedRead=/^(refresh( (list|queue|status|worklist|board|occupancy|results|data))?|reload( list)?|show (history|worklist|queue|filters)|view (queue|history|details)|apply filters|clear filters|next page|search( patients|records|worklist)?|retry)$/i;
const state=async work=>work.evaluate(el=>{
 const visible=e=>!!e.getClientRects().length;
 const flags=['forbidden','denied','unauthorized','unavailable','error','failed','empty','loading','ready','success','loaded','idle','none','partial','stale'];
 const states=new Set();
 for(const e of [el,...el.querySelectorAll('*')])if(visible(e))for(const a of e.attributes)if(/^data-[\w-]*(status|state)$/.test(a.name)&&flags.includes(a.value.toLowerCase()))states.add(a.value.toLowerCase());
 return {states:[...states],tables:el.querySelectorAll('table').length,rows:[...el.querySelectorAll('tbody tr')].filter(visible).length,alerts:[...el.querySelectorAll('[role=alert]')].filter(visible).length};
});
async function one(b,card){
 const rec=roster.find(r=>r.card===card.id);const row={card:card.id,profile:rec.profile,started:now()};const c=await b.newContext({viewport:{width:1440,height:950}});
 const p=await c.newPage();p.setDefaultTimeout(6500);p.setDefaultNavigationTimeout(20000);
 try{
 await login(p,card);row.home=true;row.phase='select published task';
 const own=prim.filter(x=>x.card===card.id&&x.screen.startsWith('M')).map(x=>x.screen);
 const past=rec.tasks.filter(t=>t.atTask&&t.screen.startsWith('M')).map(t=>t.screen);
 const priority=recovery?['M04-S01']: [...new Set([...own,...past])];
 const links=p.locator('a[href]').filter({visible:true});
 const paths=await links.evaluateAll(els=>els.map(e=>new URL(e.href).pathname));
 let id=priority.find(id=>paths.includes(new URL(screens.get(id).navigationHrefToVerify,base).pathname));
 if(recovery&&!id)id=priority[0];
 if(!id)id=paths.map(x=>screenAt.get(x)).find(x=>x?.startsWith('M'));
 if(!id)id=priority[0];
 const programme=!id&&(rec.programmeTasks||[]).find(t=>t.homeLink&&t.atTask&&paths.includes(t.registeredTask));
 if(programme){id=programme.id;row.programmeExtension=true;}
 if(!id){row.result='No registered domain task available from the published home';return;}
 row.screen=id;const to=new URL(programme?programme.registeredTask:screens.get(id).navigationHrefToVerify,base);const index=paths.indexOf(to.pathname);
 if(index>=0){row.entry='visible home link';try{await links.nth(index).click({timeout:5500});await p.waitForURL(u=>u.pathname===to.pathname,{timeout:4500,waitUntil:'commit'});}catch{row.entry='visible home link opened at its published address';await p.goto(to.href,{waitUntil:'domcontentloaded'});}}
 else {row.entry='previously reached registered task for this card';await p.goto(to.href,{waitUntil:'domcontentloaded'});}
 row.atTask=new URL(p.url()).pathname===to.pathname;await p.waitForLoadState('networkidle',{timeout:4000}).catch(()=>{});await p.waitForTimeout(450);
 let work=p.locator('[data-real-screen-id="'+id+'"],section[data-screen-id="'+id+'"]').filter({visible:true}).first();
 if(!await work.count())work=p.locator('main').filter({visible:true}).last();
 if(!row.atTask||!await work.count()){row.result='Expected work area unavailable';return;}
 row.before=await state(work);
 if(row.before.states.includes('loading')){await p.waitForTimeout(1400);row.before=await state(work);}
 const detail=work.locator('tbody a[href]').filter({visible:true});
 const hrefs=await detail.evaluateAll(es=>es.map(e=>new URL(e.href).pathname));
 const at=hrefs.findIndex(x=>screenAt.has(x)&&x!==to.pathname&&screenAt.get(x).startsWith('M'));
 const rowButtons=work.locator('tbody').getByRole('button',{name:/^(view|open|details|select|review record|view details)(\s|$)/i}).filter({visible:true});
 const tabs=work.getByRole('tab',{selected:false}).filter({visible:true});
 const buttons=work.getByRole('button',{name:allowedRead}).filter({visible:true});
 let action=null,selected=null;
 if(at>=0){action=detail.nth(at);row.action='Open the offered record detail';row.destinationExpected=screenAt.get(hrefs[at]);}
 else if(await rowButtons.count()){action=rowButtons.first();row.action='Open the offered worklist row';}
 else if(await tabs.count()){action=tabs.first();row.action='Select an alternate worklist tab';}
 else if(await buttons.count()){action=buttons.first();const label=(await action.getAttribute('aria-label')||await action.innerText()).trim();row.action=allowedRead.test(label)?label:'Use offered read control';}
 if(!action||!await action.isEnabled()){row.result=row.before.states.includes('forbidden')||row.before.states.includes('denied')?'Task explicitly refused by application':row.before.states.includes('unavailable')?'Task explicitly unavailable':'Work area reached without an enabled record, tab or named read action';return;}
 if(row.action.toLowerCase().includes('alternate'))selected=await action.elementHandle();
 const replies=[];const listen=res=>{const u=new URL(res.url());if(u.origin===base&&u.pathname.startsWith('/api/')&&!u.pathname.includes('/auth/')&&res.request().method()==='GET')replies.push({service:u.pathname.split('/')[2].replace(/[^a-z0-9-]/g,''),status:res.status()});};p.on('response',listen);
 row.phase='exercise offered control';await action.click();row.clicked=true;await p.waitForTimeout(550);p.off('response',listen);row.reads=replies;
 row.destination=screenAt.get(new URL(p.url()).pathname)||null;
 row.result='Visible read control activated';
 if(selected){row.tabSelected=await selected.getAttribute('aria-selected').catch(()=>null);if(row.tabSelected==='true')row.result='Alternate worklist selected';}
 if(row.destinationExpected&&row.destination===row.destinationExpected)row.result='Opened offered record detail';
 const target=p.locator('main').filter({visible:true}).last();if(await target.count())row.after=await state(target);
 }catch(e){row.error=errorName(e);}
 finally{
  row.finished=now();const old=out.rows.find(x=>x.card===card.id);if(old)(out.previousAttempts||=[]).push(old);out.rows=out.rows.filter(r=>r.card!==card.id);out.rows.push(row);write(file,out);
  try{if(!recovery&&row.home)await require('./workflow-round-control-size.cjs').sampleAccount(p,card.id);}finally{await c.close();}
 }
}
(async()=>{const b=await chromium.launch({channel:'chrome'});const remaining=cards.filter(c=>!out.rows.some(r=>r.card===c.id&&r.home&&r.atTask&&!r.error));let i=0;try{async function worker(){while(i<remaining.length)await one(b,remaining[i++]);}await worker();}finally{await b.close();out.finished=now();write(file,out);}})().catch(e=>{console.error(errorName(e));process.exitCode=1;});
