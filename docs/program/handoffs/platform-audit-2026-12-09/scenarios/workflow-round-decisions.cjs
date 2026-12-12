const ready=require('node:assert/strict');
let marker,observation,submitted=false;
const cleanStatus=(raw)=>typeof raw==='string'&&/^[a-zA-Z_]{2,45}$/.test(raw)?raw:null;
async function jsonRead(p,url){
 const a=await p.evaluate(async u=>{const r=await fetch(u,{cache:'no-store'});const j=await r.json().catch(()=>({}));return {http:r.status,payload:j};},url);
 active.reads.push({status:a.http,code:cleanStatus(a.payload.code)});ready.equal(a.http,200);return a.payload;
}
(async()=>{
 const out=sql('clinical_synthetic_test',"SELECT patient_id||'|'||encounter_id FROM medicuria_longitudinal_cases_quarantine");
 const [pid,eid]=out.split('|');ready.equal(pid,subject);ready.ok(/^[a-f0-9-]{36}$/.test(eid));
 const stem='/api/clinical/longitudinal/'+pid+'/'+eid;
 const b=await chromium.launch({channel:'chrome',args:['--no-proxy-server','--host-resolver-rules=MAP web-synthetic.test 127.0.0.1, MAP oidc-synthetic.test 127.0.0.1:20444']});
 async function init(p,persona,screen,key){
  active.steps=[];active.reads=[];await signIn(p,persona);await open(p,screen,'en');active.phase=key;
  const sm=await jsonRead(p,stem+'/summary');ready.equal(sm.patientId,pid);ready.equal(sm.encounterId,eid);active.sameVisit=true;ready.equal(sm.data.stage,'ACTIVE');return sm.data;
 }
 async function command(p,route,op,inputs,revision){
  const r=await csrfPost(p,stem+'/'+route,{commandId:crypto.randomUUID(),expectedRevision:revision,operation:op,inputs});
  const j=JSON.parse(r.text||'{}');active.steps.push({operation:op,status:r.status,code:cleanStatus(j.code||j.error),expectedRevision:revision});ready.equal(r.status,200);return j;
 }
 try{
 await exercise(b,'M04 doctor requests admission',async p=>{const sm=await init(p,'clinician','M04-S03','submit admission request');await command(p,'adt-commands','encounter.request_admission',{reason:'Synthetic workflow audit'},sm.revision);const next=(await jsonRead(p,stem+'/summary')).data;active.persisted=next.admissionRequested===true&&next.admissionApproved===false;active.revision=next.revision;ready.ok(active.persisted);submitted=true;});
 await exercise(b,'M04 independent admission approver decides',async p=>{const sm=await init(p,'admissionapprover','M04-S03','approve previously submitted admission');ready.ok(sm.admissionRequested&&!sm.admissionApproved);await command(p,'adt-commands','encounter.approve_admission',{},sm.revision);const next=(await jsonRead(p,stem+'/summary')).data;active.persisted=next.admissionApproved===true;active.revision=next.revision;ready.ok(active.persisted);},submitted);
 await exercise(b,'M05 signed-in doctor saves draft through owner',async p=>{const sm=await init(p,'clinician','M05-S02','draft and save text');marker=crypto.randomUUID();await command(p,'commands','note.create_draft',{noteId:marker},sm.revision);const after=(await jsonRead(p,stem+'/summary')).data;const content='Synthetic audit note text';await command(p,'commands','note.write_draft',{noteId:marker,body:content},after.revision);const n=await jsonRead(p,stem+'/notes/'+marker);active.saved=JSON.stringify(n.data).includes(content);active.draft=n.data?.status==='DRAFT';active.sameNote=n.data?.id===marker&&n.patientId===pid&&n.encounterId===eid;ready.ok(active.saved&&active.draft&&active.sameNote);});
 await exercise(b,'M06 signed-in doctor records measurement through owner',async p=>{const sm=await init(p,'clinician','M06-S01','record and read measurement');observation=crypto.randomUUID();const code='SYNTHETIC-E2E';await command(p,'observation-commands','observation.capture_text',{observationId:observation,code,unit:'synthetic',value:'synthetic-value',measuredAt:new Date(Date.now()-60000).toISOString()},sm.revision);const n=await jsonRead(p,stem+'/observations?code='+code);active.match=JSON.stringify(n.data).includes(observation)&&n.patientId===pid&&n.encounterId===eid;ready.ok(active.match);});
 await exercise(b,'M04 worklist filter coverage on an assigned visit',async p=>{
  await signIn(p,'clinician');await open(p,'M04-S01','en');await p.locator('[data-worklist-encounter="'+eid+'"]').first().waitFor();const work=p.locator('[data-real-screen-id="M04-S01"]');
  const measure=()=>work.evaluate(n=>{const visible=e=>!!e.getClientRects().length;const text=e=>[e.innerText,e.getAttribute('aria-label'),e.getAttribute('title'),e.getAttribute('placeholder'),e.labels?.[0]?.innerText].filter(Boolean).join(' ');const es=[...n.querySelectorAll('input,select,button,a[href],summary,[role=combobox],[role=tab]')].filter(visible);return {date:es.some(e=>e.type==='date'||/filter.*date|date range|from date|start date/i.test(text(e))),provider:es.some(e=>/assigned provider|filter.*(doctor|clinician|provider)/i.test(text(e))),visitType:es.some(e=>/visit type|encounter type/i.test(text(e))),moreFilters:es.some(e=>/filter|advanced search/i.test(text(e))),selects:es.filter(e=>['SELECT','INPUT','SUMMARY'].includes(e.tagName)).length,tabs:es.filter(e=>e.getAttribute('role')==='tab').length,rows:n.querySelectorAll('[data-worklist-encounter]').length};});
  active.first=await measure();await p.waitForTimeout(900);active.second=await measure();active.assignedRow=true;
 });
 }finally{await b.close();privateReceipt.finished=new Date().toISOString();persist();}
})().catch(()=>process.exitCode=2);
