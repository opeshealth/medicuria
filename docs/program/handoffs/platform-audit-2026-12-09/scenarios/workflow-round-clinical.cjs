const ready=require('node:assert/strict');
async function verifiedContext(p,prefix,target){
 const patientField=p.locator('#'+prefix+'-patient');
 await patientField.selectOption(target.patient,{timeout:20000});
 const picker=p.locator('#'+prefix+'-encounter'), banner=p.locator('[data-patient-context="'+prefix+'"]');
 await banner.waitFor();
 await p.waitForFunction(({prefix,id})=>{const s=document.getElementById(prefix+'-encounter');const b=document.querySelector('[data-patient-context="'+prefix+'"]');return s&&Array.from(s.options).some(o=>o.value===id)||b&&!s&&!Array.from(b.querySelectorAll('legend')).some(l=>l.getClientRects().length);},{prefix,id:target.encounter},{timeout:14000}).catch(()=>{});
 if(await picker.isVisible().catch(()=>false)){await picker.selectOption(target.encounter,{timeout:14000});active.encounterPicked=true;}
 active.patientBanner=true;

}
async function uiCommand(p,b,operation){
 const wait=p.waitForResponse(r=>r.request().method()==='POST'&&r.request().postDataJSON()?.operation===operation,{timeout:18000});wait.catch(()=>{});
 await b.click();const rr=await wait;active.steps.push({operation,status:rr.status()});ready.equal(rr.status(),200);return rr;
}
async function clinicalRead(p,item){
 const res=await p.evaluate(async u=>{const r=await fetch(u,{cache:'no-store'});const mime=r.headers.get('content-type')||'';const text=await r.text();let body={};try{body=JSON.parse(text);}catch{}return {status:r.status,mime:mime.split(';')[0],htmlMissing:/this page could not be found|not found/i.test(text)&&mime.includes('html'),body};},item);
 active.lastRead={resource:item.endsWith('/summary')?'summary':item.includes('/notes/')?'note':'observations',status:res.status,mime:res.mime,htmlMissing:res.htmlMissing};const code=res.body?.code||res.body?.error;if(typeof code==='string'&&/^[a-z_]{2,45}$/.test(code))active.lastRead.code=code;ready.equal(res.status,200);return res.body;
}
(async()=>{
 const only=sql('clinical_synthetic_test',"SELECT count(*) FROM medicuria_longitudinal_cases_quarantine");
 ready.equal(only,'1');
 const [pid,eid]=sql('clinical_synthetic_test',"SELECT patient_id||'|'||encounter_id FROM medicuria_longitudinal_cases_quarantine").split('|');
 ready.equal(pid,subject);const target={patient:pid,encounter:eid},path='/api/clinical/longitudinal/'+pid+'/'+eid;
 const browser=await chromium.launch({channel:'chrome',args:['--no-proxy-server','--host-resolver-rules=MAP web-synthetic.test 127.0.0.1, MAP oidc-synthetic.test 127.0.0.1:20444']});
 let activeVisit=false,note;
 try{
 await exercise(browser,'M04 doctor opens existing visit and records arrival',async p=>{
  await signIn(p,'clinician');await open(p,'M04-S01','en');active.steps=[];active.phase='open offered worklist row';
  const row=p.locator('[data-worklist-encounter="'+eid+'"]');await row.locator('a').first().click();await p.waitForURL(u=>u.pathname===new URL(shared.screens.get('M04-S02').navigationHrefToVerify,WEB).pathname,{waitUntil:'domcontentloaded',timeout:10000}).catch(()=>{});
  active.linkedTask=new URL(p.url()).pathname===new URL(shared.screens.get('M04-S02').navigationHrefToVerify,WEB).pathname;
  const sm=await clinicalRead(p,path+'/summary');active.originalStage=sm.data?.stage;ready.equal(sm.patientId,pid);ready.equal(sm.encounterId,eid);
  active.scopedSummary=true;active.phase='record arrival and start visit';
  const panel=p.locator('[data-real-screen-id="M04-S02"]');
  if(sm.data?.stage==='PLANNED'){
   await uiCommand(p,panel.getByRole('button',{name:'Record arrival',exact:true}),'encounter.checkin');
   await uiCommand(p,panel.getByRole('button',{name:'Start the visit',exact:true}),'encounter.activate');
  }
  const after=await clinicalRead(p,path+'/summary');active.stage=after.data?.stage;activeVisit=active.stage==='ACTIVE';ready.ok(activeVisit);
 });
 if(!activeVisit)await exercise(browser,'M04 doctor completes arrival through signed-in service',async p=>{
  await signIn(p,'clinician');await open(p,'M04-S02','en');active.steps=[];
  for(const operation of ['encounter.checkin','encounter.activate']){
   const sm=await clinicalRead(p,path+'/summary');active.originalStage=sm.data?.stage;const revision=sm.data?.revision;if(sm.data?.stage==='ACTIVE')break;
   if(operation==='encounter.checkin'&&sm.data?.checkedIn)continue;
   const rr=await csrfPost(p,path+'/encounter-commands',{operation,inputs:{},commandId:crypto.randomUUID(),expectedRevision:revision});
   active.steps.push({operation,status:rr.status});if(rr.status!==200&&operation==='encounter.activate')throw Error('HTTP '+rr.status);
  }
  const sm=await clinicalRead(p,path+'/summary');active.stage=sm.data?.stage;activeVisit=active.stage==='ACTIVE';ready.ok(activeVisit);
 });
 await exercise(browser,'M05 doctor saves and reopens a draft',async p=>{
  await signIn(p,'clinician');await open(p,'M05-S02','en');active.steps=[];active.phase='choose patient and visit';
  await verifiedContext(p,'note',target);active.phase='start draft';const form=p.locator('[data-real-screen-id="M05-S02"]');
  const start=form.getByRole('button',{name:/^(Start a new note|Start a draft|Start draft|Create draft|New note)$/i});active.startButton=await start.count();await start.waitFor({timeout:9000});active.startEnabled=await start.isEnabled();const created=await uiCommand(p,start,'note.create_draft');
  note=created.request().postDataJSON().inputs.noteId;
  const text='Synthetic audit progress note';active.phase='save draft';
  const textarea=form.locator('textarea').first();await textarea.fill(text);
  const save=form.getByRole('button',{name:/^(Save all changes|Save text|Save note text)$/i}).filter({visible:true});
  if(await save.count())await uiCommand(p,save.first(),'note.write_draft');
  else {const b=textarea.locator('xpath=ancestor::fieldset[1]').getByRole('button',{name:/save.*text/i});await uiCommand(p,b.first(),'note.write_draft');}
  const d=await clinicalRead(p,path+'/notes/'+note);active.correctPatient=d.patientId===pid;active.correctVisit=d.encounterId===eid;active.draft=d.data?.status==='DRAFT';active.persistedBody=d.data?.body===text||d.data?.text===text;active.templateCount=await form.getByRole('button',{name:/progress note|admission note|discharge/i}).count();active.reviewOffered=await form.getByRole('button',{name:/review|sign/i}).count()>0;
  ready.ok(active.correctPatient&&active.correctVisit&&active.draft&&active.persistedBody);
 },activeVisit);
 await exercise(browser,'M06 doctor records and reads a synthetic measurement',async p=>{
  await signIn(p,'clinician');await open(p,'M06-S01','en');active.steps=[];active.phase='choose patient and visit';await verifiedContext(p,'obs',target);
  const form=p.locator('[data-real-screen-id="M06-S01"]');await form.getByRole('tab',{name:'One observation',exact:true}).click();const shown=form.getByRole('form',{name:'One observation',exact:true});
  active.phase='enter synthetic measurement';const preset=shown.getByLabel('Common measurement',{exact:true});const options=preset.locator('option[value]:not([value=""])');await options.first().waitFor({state:'attached'});active.approvedChoices=await options.count();await preset.selectOption({index:1});
  const fields=shown.locator('input');const value=shown.locator('input').nth(1);await value.fill('72');const when=shown.locator('input[type=datetime-local]');if(await when.count())await when.fill(await p.evaluate(()=>{const d=new Date(Date.now()-60000);return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16);}));
  active.phase='confirm and record measurement';const receipt=p.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname.endsWith('/observation-commands'),{timeout:18000});receipt.catch(()=>{});
  await shown.locator('button[type=submit]').click();const confirm=p.getByRole('dialog').getByRole('button',{name:/^(Record|Confirm)$/i});if(await confirm.waitFor({state:'visible',timeout:2500}).then(()=>true).catch(()=>false))await confirm.click();
  const rr=await receipt;active.steps.push({operation:'observation.capture',status:rr.status()});ready.equal(rr.status(),200);const inputs=rr.request().postDataJSON().inputs;
  const list=await clinicalRead(p,path+'/observations?code='+encodeURIComponent(inputs.code));active.sameObservation=JSON.stringify(list).includes(inputs.observationId);
  await form.locator('[data-observation-id="'+inputs.observationId+'"]').first().waitFor({timeout:6000});active.visibleReceipt=true;ready.ok(active.sameObservation);
 },activeVisit);
 await exercise(browser,'M04 ward manager reads current worklist outcome',async p=>{await signIn(p,'wardmanager');await open(p,'M04-S01','en');const state=p.locator('[data-worklist-status]').first();await state.waitFor({state:'attached'});await p.waitForFunction(()=>{const s=document.querySelector('[data-worklist-status]');return s?.dataset.worklistStatus&&s.dataset.worklistStatus!=='loading';});active.worklistState=await state.getAttribute('data-worklist-status');active.rows=await p.locator('[data-worklist-encounter]').count();active.explicitAlert=await state.getByRole('alert').count()>0;});
 }finally{await browser.close();privateReceipt.finished=new Date().toISOString();persist();}
})().catch(()=>process.exitCode=2);
