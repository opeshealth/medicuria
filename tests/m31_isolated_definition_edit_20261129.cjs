// Explicitly prepared, disposable synthetic M31 DRAFT-only persistence probe.
// Uses normal OIDC, profile-owned public CA trust and existing docauthor grants.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH);
const folder=path.resolve(process.env.MEDICURIA_ISOLATED_FORM_DIR||'');
assert.match(path.basename(folder),/^medicuria-m31-edit-[a-f0-9]{10}$/);
assert.equal(process.env.MEDICURIA_ISOLATED_FORM_GO,'OWN-DISPOSABLE-M31-DRAFT-ONLY');
assert.ok(!folder.startsWith(path.resolve(process.cwd())+path.sep),'Private fixture must be outside repository');
assert.equal(require(path.join(process.env.PLAYWRIGHT_CORE_PATH,'package.json')).version,'1.56.1');
const config=JSON.parse(fs.readFileSync(path.join(folder,'compose.json')));
assert.equal(config.name,path.basename(folder));
const origin='https://web-synthetic.test:21443';
const journalPath=path.join(folder,'m31-edit-journal.json');
const journal={project:config.name,stage:'prepared',checks:[],requests:[],receipts:[],clinicalActions:false,published:false,approved:false,mutationOutcome:'NOT_STARTED',executedSha256:crypto.createHash('sha256').update(fs.readFileSync(__filename)).digest('hex')};
function record(stage){journal.stage=stage;fs.writeFileSync(journalPath,JSON.stringify(journal,null,2));console.log(stage);}
function pass(name){journal.checks.push(name);record(name);}
function bounded(promise,label){let timer;return Promise.race([promise,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error(label+' timed out')),30000)})]).finally(()=>clearTimeout(timer));}
function matches(response,method,suffix){return response.request().method()===method&&new URL(response.url()).pathname.endsWith(suffix);}
function observe(page,label){page.on('request',request=>{const pathname=new URL(request.url()).pathname;if(request.method()==='POST'&&pathname.startsWith('/api/operations/proxy/M31/')){assert.ok(pathname.endsWith('/definition')||pathname.endsWith('/items'),'Unexpected M31 mutation');journal.requests.push({page:label,method:'POST',pathname,payload:request.postDataJSON()});journal.mutationOutcome='REQUEST_STARTED_AWAITING_RECEIPT';record('M31 request recorded');}});}
async function openTemplate(page,title){await page.goto(origin+'/workforce/documents/template-editor?lang=en');await page.getByRole('button').filter({hasText:title}).first().click();await page.getByLabel('Label (English)',{exact:true}).waitFor();}
async function storedDefinition(page,id){return page.evaluate(async({id})=>{const response=await fetch('/api/operations/proxy/M31/templates/'+id+'/definition',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});return {status:response.status,body:await response.json()};},{id});}
(async()=>{
 let context,cdp;
 try{
  record('launching isolated host Chrome');
  context=await chromium.launchPersistentContext(path.join(folder,'chrome-profile-m31'),{headless:true,timeout:30000,ignoreHTTPSErrors:false,executablePath:'C:/Program Files/Google/Chrome/Application/chrome.exe',args:['--host-resolver-rules=MAP web-synthetic.test:21443 127.0.0.1:21443, MAP oidc-synthetic.test:443 127.0.0.1:21444']});
  journal.browserVersion=context.browser()?.version()||'unknown';
  const page=await context.newPage();page.setDefaultTimeout(30000);observe(page,'A');
  await page.goto(origin+'/login');pass('normal strict HTTPS login');
  await page.goto(origin+'/api/operations/auth/start');
  const persona=page.locator('button[data-persona="docauthor"]');await persona.waitFor({state:'attached'});
  if(!await persona.isVisible())await page.locator('details summary').click();
  await persona.click();await page.waitForURL(url=>url.pathname.startsWith('/workforce'));pass('existing docauthor normal authorization-code sign-in');
  let item,title;
  const resumePath=path.join(folder,'m31-resume-state.json');
  const resume=fs.existsSync(resumePath)?JSON.parse(fs.readFileSync(resumePath)):null;
  if(resume){
   assert.match(resume.id,/^[0-9a-f-]{36}$/i);assert.match(resume.title,/^SYNTHETIC-NONCLINICAL-OFFICE-TEMPLATE-/);assert.ok(Number.isSafeInteger(resume.version)&&resume.version>=1);
   await page.goto(origin+'/workforce/documents/template-editor?lang=en');
   const items=await page.evaluate(async()=>{const r=await fetch('/api/operations/proxy/M31/items?limit=100',{credentials:'same-origin',cache:'no-store',headers:{Accept:'application/json'}});if(r.status!==200){const body=await r.json().catch(()=>({}));throw Error('Existing draft read denied HTTP'+r.status+' '+String(body.error||'unavailable'));}return r.json();});
   item=items.find(row=>row.id===resume.id);assert.ok(item);assert.equal(item.status,'DRAFT');assert.equal(item.version,resume.version);assert.equal(item.fields.title,resume.title);title=resume.title;
   await openTemplate(page,title);const baseline=await storedDefinition(page,item.id);assert.equal(baseline.status,200);assert.equal(baseline.body.definitionVersion,item.version);
   journal.resumedExistingDraft=true;pass('same previously committed anonymous DRAFT resumed at version'+item.version);
  }else{
   await page.goto(origin+'/workforce/documents/template-editor?lang=en');
   title='SYNTHETIC-NONCLINICAL-OFFICE-TEMPLATE-'+crypto.randomUUID();
   await page.getByLabel('New template title',{exact:true}).fill(title);
   const createResponse=page.waitForResponse(response=>matches(response,'POST','/M31/items'));
   await page.getByRole('button',{name:'Create draft',exact:true}).click();
   const created=await createResponse;assert.equal(created.status(),201);item=await created.json();assert.equal(item.status,'DRAFT');assert.equal(item.version,1);journal.created=item;journal.receipts.push({kind:'CREATE',status:201,version:1});pass('anonymous nonclinical template created DRAFT version1');
  }
  journal.title=title;journal.subject=item;journal.startVersion=item.version;
  const expectedLostVersion=item.version+1,expectedFinalVersion=item.version+2;
  const firstLabel=resume?'Office location retry confirmation':'Office location';
  const firstFrenchLabel=resume?'Emplacement du bureau, nouvelle version':'Emplacement du bureau';
  await page.getByLabel('Title (English)',{exact:true}).fill('Office stationery checklist');
  await page.getByLabel('Title (French)',{exact:true}).fill('Liste des fournitures de bureau');
  await page.getByLabel('Label (English)',{exact:true}).fill(firstLabel);
  await page.getByLabel('Label (French)',{exact:true}).fill(firstFrenchLabel);
  cdp=await context.newCDPSession(page);
  let resolveDrop,rejectDrop;const dropped=new Promise((resolve,reject)=>{resolveDrop=resolve;rejectDrop=reject;});dropped.catch(()=>{});let armed=true;
  cdp.on('Fetch.requestPaused',async event=>{
   try{
    if(armed&&event.request.method==='POST'){
     armed=false;assert.equal(event.responseStatusCode,200);
     const body=await cdp.send('Fetch.getResponseBody',{requestId:event.requestId});
     const acknowledgement=JSON.parse(body.base64Encoded?Buffer.from(body.body,'base64').toString('utf8'):body.body);
     assert.equal(acknowledgement.id,item.id);assert.equal(acknowledgement.status,'DRAFT');assert.equal(acknowledgement.version,expectedLostVersion);
     journal.lostReceipt={status:event.responseStatusCode,acknowledgement,payload:JSON.parse(event.request.postData)};record('actual committed200 receipt captured before deliberate browser delivery failure');
     await cdp.send('Fetch.failRequest',{requestId:event.requestId,errorReason:'Failed'});resolveDrop(acknowledgement);
    }else await cdp.send('Fetch.continueResponse',{requestId:event.requestId});
   }catch(error){journal.interceptionError=error.message;record('response-stage interception failed; no automatic retry');rejectDrop(error);}
  });
  await cdp.send('Fetch.enable',{patterns:[{urlPattern:'*/api/operations/proxy/M31/templates/*/definition',requestStage:'Response'}]});
  await page.getByRole('button',{name:'Save template draft',exact:true}).click();
  await bounded(dropped,'real committed response interception');
  await cdp.send('Fetch.disable');await cdp.detach();cdp=null;
  await page.getByText('The save outcome could not be confirmed. Keep these edits and retry the same save or review the server version.',{exact:true}).waitFor();
  assert.equal(await page.getByLabel('Label (English)',{exact:true}).inputValue(),firstLabel);pass('lost receipt retains unfinished editor');
  const committed=await storedDefinition(page,item.id);assert.equal(committed.status,200);assert.equal(committed.body.definitionVersion,expectedLostVersion);assert.equal(committed.body.definition.sections[0].fields[0].label.en,firstLabel);journal.committedBeforeRetry=committed.body;pass('independent authorized GET proves definition version'+expectedLostVersion+' committed before retry');
  const retryResponse=page.waitForResponse(response=>matches(response,'POST','/definition'));
  await page.getByRole('button',{name:'Save template draft',exact:true}).click();
  const retry=await retryResponse;assert.equal(retry.status(),200);const retried=await retry.json();assert.equal(retried.version,expectedLostVersion);assert.equal(retried.id,item.id);
  const definitionRequests=journal.requests.filter(request=>request.pathname.endsWith('/definition'));
  assert.equal(definitionRequests.length,2);assert.deepEqual(definitionRequests[1].payload,definitionRequests[0].payload);assert.equal(definitionRequests[0].payload.expectedVersion,item.version);journal.sameIdempotencyKeyOnRetry=true;
  await page.getByText('Draft saved. Digests and storage reference were recorded by the server.',{exact:true}).waitFor();pass('ordinary UI retry reuses exact payload and original commandId, returns version'+expectedLostVersion);
  await page.reload();await page.getByRole('button').filter({hasText:title}).first().click();assert.equal(await page.getByLabel('Label (English)',{exact:true}).inputValue(),firstLabel);pass('full reload reads saved version'+expectedLostVersion+' definition');
  const stalePage=await context.newPage();stalePage.setDefaultTimeout(30000);observe(stalePage,'B');await openTemplate(stalePage,title);
  await page.getByLabel('Label (English)',{exact:true}).fill('Office shelf');await page.getByLabel('Label (French)',{exact:true}).fill('Étagère du bureau');
  const updateResponse=page.waitForResponse(response=>matches(response,'POST','/definition'));
  await page.getByRole('button',{name:'Save template draft',exact:true}).click();const update=await updateResponse;assert.equal(update.status(),200);const updated=await update.json();assert.equal(updated.version,expectedFinalVersion);assert.equal(updated.status,'DRAFT');journal.updated=updated;
  await page.getByText('Draft saved. Digests and storage reference were recorded by the server.',{exact:true}).waitFor();pass('existing definition edited and saved DRAFT version'+expectedFinalVersion);
  await stalePage.getByLabel('Label (English)',{exact:true}).fill('Synthetic stale local edit');
  const conflictResponse=stalePage.waitForResponse(response=>matches(response,'POST','/definition'));
  await stalePage.getByRole('button',{name:'Save template draft',exact:true}).click();const conflict=await conflictResponse;assert.equal(conflict.status(),409);const conflictBody=await conflict.json();assert.equal(conflictBody.error,'stale_version');journal.conflict={status:409,error:conflictBody.error};
  await stalePage.getByText('Not completed: stale version',{exact:true}).waitFor();assert.equal(await stalePage.getByLabel('Label (English)',{exact:true}).inputValue(),'Synthetic stale local edit');pass('stale expectedVersion'+expectedLostVersion+' refused409 and local unfinished edit retained');
  const current=await storedDefinition(page,item.id);assert.equal(current.status,200);assert.equal(current.body.definitionVersion,expectedFinalVersion);assert.equal(current.body.definition.sections[0].fields[0].label.en,'Office shelf');journal.finalDefinition=current.body;pass('stale save did not replace committed version'+expectedFinalVersion);
  await stalePage.close({runBeforeUnload:false});
  await page.reload();await page.getByRole('button').filter({hasText:title}).first().click();assert.equal(await page.getByLabel('Label (English)',{exact:true}).inputValue(),'Office shelf');assert.equal(await page.getByLabel('Label (French)',{exact:true}).inputValue(),'Étagère du bureau');pass('final reload retains updated bilingual definition');
  assert.equal(journal.requests.length,resume?4:5);assert.equal(new Set(journal.requests.map(request=>request.payload.commandId)).size,resume?3:4);assert.equal(journal.requests.find(request=>request.page==='B').payload.expectedVersion,expectedLostVersion);journal.result='PASS';journal.mutationOutcome='KNOWN_DRAFT_UPDATES_COMMITTED_STALE_WRITE_REFUSED';journal.finalVersion=expectedFinalVersion;
 }catch(error){journal.result='FAILED';journal.error=error.message.slice(0,1200);process.exitCode=1;}
 finally{
  record('closing private browser; never automatically retry unknown mutation');
  if(cdp)await cdp.send('Fetch.disable').catch(()=>{});
  if(context)await context.close();journal.privateBrowserClosed=true;record('finished');
 }
})().catch(error=>{journal.result='FAILED';journal.error=error.message.slice(0,1200);record('fatal');process.exitCode=1;});
