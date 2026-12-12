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
 const only=sql('clinical_synthetic_test',"SELECT count(*) FROM medicuria_longitudinal_cases_quarantine");ready.equal(only,'1');
 const [pid,eid]=sql('clinical_synthetic_test',"SELECT patient_id||'|'||encounter_id FROM medicuria_longitudinal_cases_quarantine").split('|');ready.equal(pid,subject);
 const b=await chromium.launch({channel:'chrome',args:['--no-proxy-server','--host-resolver-rules=MAP web-synthetic.test 127.0.0.1, MAP oidc-synthetic.test 127.0.0.1:20444']});
 try{await exercise(b,'M06 doctor reopens the captured observation in the recorded values table',async p=>{
  await signIn(p,'clinician');await open(p,'M06-S01','en');active.phase='select the same assigned visit';await verifiedContext(p,'obs',{patient:pid,encounter:eid});
  const section=p.locator('[data-real-screen-id="M06-S01"]'),list=section.locator('#ob-list-code');
  active.phase='select recorded measurement';await list.waitFor();const options=list.locator('option[value]:not([value=""])');active.authorizedPresets=await options.count();const code=await options.first().getAttribute('value');ready.ok(code);
  const wait=p.waitForResponse(r=>new URL(r.url()).pathname.endsWith('/observations')&&new URL(r.url()).searchParams.get('code')===code);wait.catch(()=>{});
  await list.selectOption(code);const res=await wait;active.listStatus=res.status();ready.equal(res.status(),200);const j=await res.json();const items=j.data?.items||j.data?.observations||j.items||[];
  active.listShape=Object.keys(j.data||{}).filter(k=>['items','observations','entries','rows','next','cellId','revision','encounterId','patientId','limit','code','nextAfterId'].includes(k));
  active.sameContext=j.patientId===pid&&j.encounterId===eid;active.matchingRows=items.length;
  const item=items.find(v=>String(v.value)==='72')|| (items.length===1?items[0]:null);ready.ok(item);
  const oid=item.id||item.observationId;ready.ok(/^[a-f0-9-]{36}$/.test(oid));
  const row=section.locator('[data-observation-id="'+oid+'"]');await row.waitFor();const cells=await row.locator('td').allTextContents();
  active.visibleValue=cells[1]?.trim()==='72';active.unitShown=!!cells[2]?.trim()&&cells[2].trim()!=='—';
  active.timeShown=!!cells[3]?.trim()&&cells[3].trim()!=='—';active.workflowStatus=String(item.status||'').toUpperCase().match(/^(RECORDED|PENDING|UNVERIFIED|CAPTURED|DRAFT|VERIFIED)$/)?.[0]||null;
  active.statusVisible=!!cells[4]?.trim()&&cells[4].trim()!=='—';active.visibleReceipt=true;ready.ok(active.sameContext&&active.visibleValue&&active.unitShown&&active.timeShown&&active.statusVisible);
 });}finally{await b.close();privateReceipt.finished=new Date().toISOString();persist();}
})().catch(()=>process.exitCode=2);
