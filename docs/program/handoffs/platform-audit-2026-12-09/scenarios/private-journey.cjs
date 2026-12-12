const {fs,path,chromium,folder,coverage,screens,write,now,errorName}=require('./browser-common.cjs');
const crypto=require('node:crypto');
const origin='https://web-synthetic.test:20443';
const resolve='--host-resolver-rules=MAP web-synthetic.test 127.0.0.1, MAP oidc-synthetic.test 127.0.0.1:20444';
const outFile='private-journey.json';
const history=fs.existsSync(path.join(folder,outFile))?JSON.parse(fs.readFileSync(path.join(folder,outFile))).runs:[];
const run={started:now(),origin,rows:[]};history.push(run);
const save=()=>write(outFile,{origin,runs:history});
let subject,encounter;
let fixture='Synthetic Audit '+Array.from(crypto.randomBytes(9),v=>String.fromCharCode(65+v%26)).join('');
const dob='1980-04-18';
const route=s=>origin+screens.get(s).navigationHrefToVerify;
async function signin(p,id){
  const card=coverage.demoCards.find(c=>c.id===id);
  for(let attempt=0;attempt<2;attempt++){
    try{
      await p.goto(origin+'/login',{waitUntil:'domcontentloaded'});await p.waitForLoadState('networkidle',{timeout:7000}).catch(()=>{});
      const search=p.locator('input[type=search]').first(),btn=p.locator('[data-demo-role="'+id+'"]');
      await search.fill(id);
      try{await btn.waitFor({state:'visible',timeout:4000});}catch{await search.fill('');await search.pressSequentially(id,{delay:20});}
      await btn.click({timeout:15000});
      await p.waitForURL(u=>u.origin===origin&&u.pathname===new URL(card.home,origin).pathname,{timeout:32000});return;
    }catch(error){if(attempt===1)throw error;}
  }
}
async function step(b,key,card,screen,fn){
  const row={key,card,screen,started:now(),observed:{}};run.rows.push(row);save();
  const ctx=await b.newContext({ignoreHTTPSErrors:true,viewport:{width:1440,height:1000}});
  await ctx.route('**/*',async r=>{
    const u=new URL(r.request().url());if(u.protocol==='https:'&&u.origin!==origin&&u.origin!=='https://oidc-synthetic.test')return r.abort();
    return r.continue();
  });
  const p=await ctx.newPage();p.setDefaultTimeout(11000);p.setDefaultNavigationTimeout(24000);
  const activity={};p.on('response',reply=>{const u=new URL(reply.url());if(u.origin!==origin||!u.pathname.startsWith('/api/')||u.pathname.includes('/auth/'))return;
    const parts=u.pathname.split('/').filter(Boolean),service=/^[a-z]{2,20}$/.test(parts[1]||'')?parts[1]:'other';
    const cmd=['search','register','provision','identity-choices','capabilities'].includes(parts.at(-1))?parts.at(-1):'other';
    const k=[reply.request().method(),service,cmd,reply.status()].join(' ');activity[k]=(activity[k]||0)+1;});
  try{row.stage='sign in';await signin(p,card);row.observed.home=true;
    row.stage='open task';await p.goto(route(screen),{waitUntil:'domcontentloaded'});row.observed.atTask=new URL(p.url()).pathname===new URL(route(screen)).pathname;
    await p.waitForLoadState('networkidle',{timeout:9000}).catch(()=>{});
    row.stage='exercise control';await fn(p,row.observed,row);row.completed=true;
  }catch(e){row.blocker=errorName(e);}
  finally{row.serviceReplies=activity;row.finished=now();await ctx.close();save();}
}
async function enterPatient(p,o,row,allowCreate){
  row.stage='name and duplicate review';const f=p.locator('[data-m01-registration]');
  const nameInput=f.locator('#rg-name');await nameInput.fill('');await nameInput.pressSequentially(fixture,{delay:12});await f.locator('#rg-dob').fill(dob);
  const groups=await f.locator('fieldset>legend').allTextContents();
  o.identityFirst=await f.locator('fieldset').first().locator('#rg-name').count()===1;
  o.contactGroup=groups.some(x=>/contact/i.test(x));o.duplicateGroup=groups.some(x=>/duplicate/i.test(x));
  const finder=f.getByRole('button',{name:/check for an existing record|check.*duplicate|search.*duplicate/i});
  o.hasDuplicateControl=await finder.count()>0;
  const search=p.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/registry/proxy/search'));search.catch(()=>{});
  row.stage='press duplicate check';await finder.click();row.stage='await duplicate result';const lookup=await search;o.duplicateReviewStatus=lookup.status();
  if(lookup.status()!==200)return;
  const data=await lookup.json();o.candidates=(data.items||data.data?.items||[]).length;
  if(o.candidates){o.matchedOwnRecord=(data.items||data.data?.items||[]).some(x=>x.patientId===subject);return;}
  if(!allowCreate)return;
  const submit=f.getByRole('button',{name:'Register patient',exact:true});o.blockedBeforeAcknowledgement=await submit.isDisabled();
  await f.locator('#rg-cleared').check();row.stage='registration decision';
  const post=p.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/registry/proxy/register')&&r.request().method()==='POST');post.catch(()=>{});
  await submit.click();const response=await post;o.registrationStatus=response.status();
  if(response.status()===201){
    const d=await response.json();const id=d.patientId||d.data?.patientId;
    o.validReceipt=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i.test(id||'');
    if(allowCreate&&o.validReceipt)subject=id;
    o.confirmation=await f.getByText(/Patient registered/i).first().waitFor({timeout:5500}).then(()=>true).catch(()=>false);
  }
}
async function readOwn(p,o,row){
  if(!subject){row.blocker='no registered patient from this run';return;}
  const field=p.locator('#m01-q');await field.fill(subject);
  const pred=r=>new URL(r.url()).pathname.endsWith('/registry/proxy/read/'+subject);
  const task=p.waitForResponse(pred);task.catch(()=>{});await field.press('Enter');
  const read=await task;o.status=read.status();if(read.status()!==200)return;
  const open=p.getByRole('link',{name:'Open record: '+fixture,exact:true}).filter({visible:true}).first();
  await open.waitFor();
  o.identityStatusColumn=await p.getByRole('columnheader',{name:'Identity',exact:true}).count()>0;
  o.registrationAlternative=await p.getByRole('link').evaluateAll((ls,dest)=>ls.some(l=>new URL(l.href).pathname===dest&&l.getClientRects().length),new URL(route('M01-S02')).pathname);
  const reloaded=p.waitForResponse(pred);reloaded.catch(()=>{});await open.click();
  await p.waitForURL(u=>u.pathname===new URL(route('M01-S03')).pathname);const profile=await reloaded;
  const data=await profile.json(),d=data.data||data;o.correctIdentity=d.patientId===subject&&d.legalName===fixture;
  o.visible=await p.getByText(fixture,{exact:true}).first().isVisible();
}
async function newVisit(p,o,row,assigned=false){
  if(!subject&&!assigned){row.blocker='no registered patient from this run';return;}
  await p.locator('[data-open-new-visit]').click();
  const field=p.locator('#wl-patient');
  if(assigned){
    const choices=field.locator('option[value]:not([value=""])');await choices.first().waitFor({state:'attached',timeout:10000});
    o.selectablePatients=await choices.count();
    const patient=await choices.first().getAttribute('value');await field.selectOption(patient);o.selectedPublishedChoice=true;
  }else await field.selectOption(subject,{timeout:6500});
  const posted=p.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/provision')&&r.request().method()==='POST');posted.catch(()=>{});
  await p.getByRole('button',{name:/^(Open the visit|Create encounter)$/}).click();
  const resp=await posted;o.status=resp.status();if(resp.status()!==200)return;
  encounter=await p.locator('[data-provisioned-encounter]').getAttribute('data-provisioned-encounter');
  o.listed=!!encounter&&await p.locator('[data-worklist-encounter="'+encounter+'"]').waitFor({timeout:7000}).then(()=>true).catch(()=>false);
}
async function requisition(p,o,row){
  const title=fixture+' supply request';const input=p.locator('input[name=title]').first();await input.fill(title);
  const f=input.locator('xpath=ancestor::form[1]');const post=p.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.startsWith('/api/operations/'));post.catch(()=>{});
  await f.locator('button[type=submit]').first().click();const r=await post;o.status=r.status();
  if(![200,201].includes(r.status()))return;
  await p.reload();o.visibleAfterReload=await p.getByText(title,{exact:false}).first().waitFor({timeout:5500}).then(()=>true).catch(()=>false);
}
async function intake(p,o,row){
  const f=p.locator('section[data-screen-id="M03-S02"]');
  const save=f.getByRole('button',{name:'Register emergency arrival',exact:true});await save.waitFor();
  const owner=p.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/triage/emergency-intake')&&r.request().method()==='POST');owner.catch(()=>{});
  row.stage='submit provisional arrival';await save.click();const res=await owner;o.status=res.status();
  if(res.status()!==200)return;
  const d=await res.json(),uuid=/^[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12}$/i;
  o.provisionalIdentity=uuid.test(d.patientId||'')&&uuid.test(d.caseId||'');o.version=Number.isInteger(d.revision);
  const next=f.getByRole('link',{name:'Start triage assessment',exact:true});await next.waitFor();
  const target=new URL(await next.getAttribute('href'),origin);
  o.assessmentBound=target.searchParams.get('patient')===d.patientId&&target.searchParams.get('case')===d.caseId;
  o.chartAvailable=await f.getByRole('link',{name:'Patient chart',exact:true}).isVisible();
  row.stage='open the matching assessment';await next.click();await p.waitForURL(u=>u.pathname===target.pathname);
  o.assessmentOpened=new URL(p.url()).searchParams.get('case')===d.caseId;
}
async function wardRead(p,o){
  const state=p.locator('[data-worklist-status]');await state.waitFor({state:'attached'});
  await p.waitForFunction(()=>{const s=document.querySelector('[data-worklist-status]');return s&&s.dataset.worklistStatus!=='loading';});
  o.worklistState=await state.getAttribute('data-worklist-status');
  o.rowCount=await p.locator('[data-worklist-encounter]').count();o.refusalVisible=await state.getByRole('alert').count()>0;
}
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true,args:['--no-proxy-server',resolve]});try{
  if(process.argv.includes('--ward')){
    await step(b,'open visit from published patient picker','ward-clerk','M04-S01',(p,o,r)=>newVisit(p,o,r,true));
    return;
  }
  await step(b,'create audit patient','receptionist','M01-S02',(p,o,r)=>enterPatient(p,o,r,true));
  await step(b,'look up the same patient','receptionist','M01-S01',readOwn);
  await step(b,'duplicate candidate without a second creation','receptionist','M01-S02',async(p,o,r)=>{if(!subject){r.blocker='no registered patient from this run';return;}await enterPatient(p,o,r,false);});
  await step(b,'new scoped visit','ward-clerk','M04-S01',newVisit);
  await step(b,'draft requisition','procurement','M21-S02',requisition);
  await step(b,'register provisional emergency arrival','triage-nurse','M03-S02',intake);
  await step(b,'ward manager worklist decision','ward-manager','M04-S01',wardRead);
}finally{await b.close();run.finished=now();save();}})().catch(e=>{console.error(errorName(e));process.exitCode=1;});
