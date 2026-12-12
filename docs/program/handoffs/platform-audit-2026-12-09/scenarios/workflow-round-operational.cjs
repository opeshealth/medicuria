const {fs,path,chromium,folder,coverage,read,write,base,now,screens,login,errorName,serviceEvent}=require('./browser-common.cjs');
const file='workflow-round-operational.json';
const out=fs.existsSync(path.join(folder,file))?read(path.join(folder,file)):{origin:base,started:now(),rows:[]};
const cases=[
 ['M28-S01','statistician','Inspect the operational dashboard'],
 ['M29-S01','facility-admin','Inspect a published facility node'],
 ['M33-S01','access-approver','Inspect the scoped workforce directory'],
 ['M34-S01','audit-clerk','Search or open a permitted audit event'],
 ['M35-S01','integration-engineer','Inspect the integration registry'],
 ['M36-S01','device-enrolment','Inspect the device register'],
 ['M37-S01','notification-recipient','Read the personal notification worklist']
];
async function summary(p){
 return p.evaluate(()=>{const visible=e=>Boolean(e.getClientRects().length);const w=Array.from(document.querySelectorAll('main')).filter(visible).at(-1);if(!w)return {};
 const states=['forbidden','denied','ready','empty','unavailable','error','loading','success','partial','stale'];
 const found=new Set();for(const e of [w,...w.querySelectorAll('*')])if(visible(e))for(const a of e.attributes)if(/^data-[\w-]*(status|state)$/.test(a.name)&&states.includes(a.value.toLowerCase()))found.add(a.value.toLowerCase());
 const count=s=>Array.from(w.querySelectorAll(s)).filter(visible).length;
 return {states:[...found],tables:count('table'),rows:count('tbody tr'),treeNodes:count('[role=treeitem]'),selectedNodes:count('[role=treeitem][aria-selected=true]'),dialogs:Array.from(document.querySelectorAll('dialog[open],[role=dialog]')).filter(visible).length,fields:count('input:not([type=hidden]),select'),tabs:count('[role=tab]')};
 });
}
async function run(b,[screen,card,task]){
 const c=await b.newContext({viewport:{width:1440,height:950}});const p=await c.newPage(),row={screen,card,task,started:now(),reads:[]};p.setDefaultTimeout(8000);
 try{
  await login(p,coverage.demoCards.find(x=>x.id===card));row.home=true;
  const url=new URL(screens.get(screen).navigationHrefToVerify,base);
  p.on('response',r=>{if(r.request().method()==='GET'){const e=serviceEvent(r);if(e)row.reads.push({...e,phase:row.phase});}});
  row.phase='open assigned work area';await p.goto(url.href,{waitUntil:'domcontentloaded',timeout:30000});row.atTask=new URL(p.url()).pathname===url.pathname;
  await p.waitForLoadState('networkidle',{timeout:5500}).catch(()=>{});if(!row.atTask)return;
  row.before=await summary(p);
  const w=p.locator('main').filter({visible:true}).last(),named=(role,name)=>w.getByRole(role,{name}).filter({visible:true});
  const choices=[
   ['Open selected facility node',w.locator('[role=treeitem] button:not([aria-label])').filter({visible:true})],
   ['Open the offered record',w.locator('tbody button[aria-haspopup=dialog]').filter({visible:true})],
   ['Inspect record detail',named('button',/^(view details|show details|open details|inspect|open event|view device|open account|view account|inspect breakdown)$/i)],
   ['Refresh the current worklist',named('button',/^(refresh( (list|data|worklist|queue|registry|inbox|results|accounts|events|devices|dashboard))?|reload( (data|list|accounts))?|load (data|devices|events|accounts)|search( (events|accounts|devices))?|apply filters|run search)$/i)],
   ['Choose another worklist view',w.getByRole('tab',{selected:false}).filter({visible:true})],
   ['Show filters',named('button',/^(show filters|show history|filter by period|expand all)$/i)]
  ];
  row.phase='use an offered read control';
  for(const [label,items] of choices){const btn=items.first();if(!await btn.count()||!await btn.isEnabled())continue;
   row.action=label;await btn.click();row.clicked=true;await p.waitForLoadState('networkidle',{timeout:4500}).catch(()=>{});await p.waitForTimeout(400);break;
  }
  row.after=await summary(p);row.result=row.clicked?'Read control exercised':row.after.states.some(x=>['forbidden','denied'].includes(x))?'Application displayed an access refusal':row.after.states.includes('unavailable')?'Application displayed unavailable':'No eligible offered read control was active';
  if(card==='statistician'){
   row.phase='read official aggregate areas under the statistician session';
   const areas=['outpatient','triage','inpatient','mortality','maternity','laboratory','imaging','quality','surgery','blood','finance','pharmacy','appointments','referrals','programmes','specialty'];
   row.aggregateReads=[];
   for(const area of areas){
    const result=await p.evaluate(async area=>{
     const to=new Date().toISOString().slice(0,10),from=to.slice(0,8)+'01';
     const q=new URLSearchParams({from,to,zone:'Africa/Douala'});
     const r=await fetch('/api/statistics/'+area+'?'+q,{signal:AbortSignal.timeout(9000)});
     const body=await r.json().catch(()=>null);
     return {area,status:r.status,matchedArea:body?.area===area,returnedRows:Array.isArray(body?.rows),hasObservations:Array.isArray(body?.rows)&&body.rows.some(x=>x.status==='OBSERVED')};
    },area);
    row.aggregateReads.push(result);
   }
  }
 }catch(e){row.error=errorName(e);}
 finally{await c.close();row.finished=now();if(out.rows.some(r=>r.screen===screen))(out.previous||=[]).push(out.rows.find(r=>r.screen===screen));out.rows=out.rows.filter(r=>r.screen!==screen);out.rows.push(row);write(file,out);}
}
(async()=>{const b=await chromium.launch({channel:'chrome'});try{for(const target of cases)if(!out.rows.some(x=>x.screen===target[0]&&x.atTask&&!x.error))await run(b,target);}finally{await b.close();out.finished=now();write(file,out);}})().catch(e=>{console.error(errorName(e));process.exitCode=1;});
