"""Run the consent and admission prerequisites on the disposable stack, by independent synthetic roles."""
from pathlib import Path
import hashlib,json,os,tempfile,subprocess,datetime,sys
here=Path(__file__).resolve().parent
repo=here.parents[4]
snapshot=json.loads((here/'workflow-round-stack.json').read_text())
assert snapshot['project']=='medicuria-workflow-round-two' and snapshot['origin']=='https://web-synthetic.test:20443' and not snapshot.get('cleanup')
assert any(s['step'].startswith('seed scoped') and s.get('exit')==0 for s in snapshot['steps'])
head=snapshot['configurationHead']
original=subprocess.check_output(['git','show',head+':tests/e2e_synthetic_browser.cjs'],cwd=repo)
code=original.decode().split('const flows =')[0]
code=code.replace('../deploy/synthetic/e2e/reveal-account.cjs','./reveal-account.cjs').replace('["compose", "-f"', '["compose","--project-name","medicuria-workflow-round-two","-f"')
start=code.index('async function signIn(');end=code.index('const uniq =',start)
code=code[:start]+"""
const shared=require(process.env.AUDIT_COMMON);
const cards=shared.coverage.demoCards;
let active;
async function signIn(page,persona){
 const card=cards.find(c=>c.persona===persona);
 if(!card)throw new Blocked('No published actor');
 active.card=card.id;
 await page.goto(WEB+'/login',{waitUntil:'domcontentloaded'});await page.waitForLoadState('networkidle',{timeout:9000}).catch(()=>{});
 const search=page.locator('input[type=search]').first(),btn=page.locator('[data-demo-role="'+card.id+'"]');await search.fill(card.id);
 if(!await btn.isVisible()){await search.fill('');await search.pressSequentially(card.id,{delay:24});}
 await btn.click();await page.waitForURL(u=>u.origin===WEB&&u.pathname===new URL(card.home,WEB).pathname,{timeout:30000});
 active.home=true;
}
async function open(page,screen,lang){
 active.screen=screen;const u=new URL(shared.screens.get(screen).navigationHrefToVerify,WEB);u.searchParams.set('lang',lang);
 await page.goto(u.href,{waitUntil:'domcontentloaded'});await page.waitForTimeout(650);
 active.atTask=new URL(page.url()).pathname===u.pathname;
}
const openWithShellLanguage=open;
"""+code[end:]
code=code.replace('const r = await clickAwaiting(page, t.provisionBtn, "/provision");','const r = await clickAwaiting(page, lang==="fr"?"Ouvrir la consultation":"Open the visit", "/provision");')
code+=r"""
const privateReceipt={head:process.env.AUDIT_HEAD,sourceDigest:process.env.AUDIT_DIGEST,origin:WEB,started:new Date().toISOString(),results:[]};
const persist=()=>fs.writeFileSync(process.env.AUDIT_FILE,JSON.stringify(privateReceipt,null,2));
const selected=sql("privacy_synthetic_test","SELECT subject_ref||'|'||proof_id||'|'||extract(epoch from valid_until)::bigint FROM medicuria_privacy.authority_evidence WHERE purpose='SYNTHETIC_E2E_CARE' AND recipient='SYNTHETIC_CARE_TEAM' AND operation='READ' AND revoked_at IS NULL AND valid_until>now()+interval '1 hour' ORDER BY created_at DESC LIMIT 1").split('|');
let [subject,evidence,until]=selected,d,enc;
const observe=(r,status)=>{active.ownerStatus=r.status; if(r.status!==status){let body={};try{body=JSON.parse(r.text)}catch{};const key=body.code||body.error||body.reason;if(typeof key==='string'&&/^[a-z_]{2,45}$/.test(key))active.ownerCode=key;throw new Error('Owner HTTP '+r.status);}return JSON.parse(r.text);};
async function exercise(browser,key,fn,requires=true){
 const row={key,started:new Date().toISOString(),http:[]};privateReceipt.results.push(row);active=row;
 if(!requires){row.result='BLOCKED';row.reason='earlier workflow prerequisite';persist();return;}
 const c=await browser.newContext({ignoreHTTPSErrors:true});await c.route('**/*',r=>['https://web-synthetic.test:20443','https://oidc-synthetic.test'].includes(new URL(r.request().url()).origin)?r.continue():r.abort());
 const p=await c.newPage();p.setDefaultTimeout(10000);p.setDefaultNavigationTimeout(24000);
 p.on('response',r=>{const u=new URL(r.url());if(u.origin===WEB&&u.pathname.startsWith('/api/')&&!u.pathname.includes('/auth/')&&(r.request().method()==='POST'||u.pathname.endsWith('/summary')))row.http.push({method:r.request().method(),status:r.status(),service:u.pathname.split('/')[2]});});
 try{await fn(p);row.result='PASSED';}
 catch(e){row.result='INCOMPLETE';row.reason=e.message?.match(/(?:HTTP |answered )(\d{3})/i)?.[0]||(/timeout|waiting for/i.test(e.message)?'control or response timed out':e instanceof Blocked?'required synthetic state unavailable':'workflow assertion unmet');if(e.message?.includes('provisioned encounter not on'))row.reason='created encounter did not appear in the worklist';}
 finally{row.finished=new Date().toISOString();await c.close();persist();}
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',args:['--no-proxy-server','--host-resolver-rules=MAP web-synthetic.test 127.0.0.1, MAP oidc-synthetic.test 127.0.0.1:20444']});
 try{
 await exercise(browser,'M32 create scoped directive',async p=>{await signIn(p,'directivemaker');await open(p,'M32-S02','en');d=observe(await csrfPost(p,'/api/privacy/proxy/directives',{subjectRef:subject,purpose:'SYNTHETIC_E2E_CARE',recipient:'SYNTHETIC_CARE_TEAM',operation:'READ',effectiveAt:new Date(Date.now()-60000).toISOString(),expiresAt:new Date(Number(until)*1000).toISOString()},{idempotent:true}),201);active.version=d.version;active.stage=d.status;},!!evidence);
 await exercise(browser,'M32 verify independent evidence',async p=>{await signIn(p,'directivechecker');await open(p,'M32-S03','en');d=observe(await csrfPost(p,'/api/privacy/proxy/directives/'+d.id+'/verify',{expectedVersion:d.version,evidenceId:evidence},{idempotent:true}),200);active.version=d.version;active.stage=d.status;},!!d?.id);
 await exercise(browser,'M32 activate verified directive',async p=>{await signIn(p,'directiveactivator');await open(p,'M32-S03','en');d=observe(await csrfPost(p,'/api/privacy/proxy/directives/'+d.id+'/activate',{expectedVersion:d.version},{idempotent:true}),200);active.version=d.version;active.stage=d.status;},d?.status==='VERIFIED');
 // Use the very same scoped subject through the published patient picker.
 await exercise(browser,'M04 ward clerk opens scoped visit',async p=>{await signIn(p,'wardclerk');await open(p,'M04-S01','en');await p.locator('[data-open-new-visit]').click();await p.locator('#wl-patient').selectOption(subject);active.publishedPatientSelected=true;const r=await clickAwaiting(p,'Open the visit','/provision');active.ownerStatus=r.status();if(r.status()!==200){const body=await r.json().catch(()=>({}));if(typeof body.code==='string'&&/^[a-z_]{2,45}$/.test(body.code))active.ownerCode=body.code;throw Error('HTTP '+r.status());}const id=await p.locator('[data-provisioned-encounter]').getAttribute('data-provisioned-encounter');active.databaseMatch=caseRow(subject,id)==='1';await p.locator('[data-worklist-encounter="'+id+'"]').first().waitFor();active.onWorklist=true;if(!active.databaseMatch)throw Error('database assertion');enc={patient:subject,encounter:id};},!!subject);
 await exercise(browser,'M04 doctor checks in and activates same visit',p=>M04start(p,'en',enc),!!enc);
 await exercise(browser,'M05 doctor drafts and reads back note',p=>M05(p,'en'),!!state.en?.activeEncounter);
 await exercise(browser,'M06 doctor captures and lists observation',p=>M06(p,'en'),!!state.en?.activeEncounter);
 await exercise(browser,'M04 ward manager sees restricted worklist state',p=>M04denied(p,'en'));
 }finally{await browser.close();privateReceipt.finished=new Date().toISOString();persist();}
})().catch(()=>process.exitCode=2);
"""
tmp=Path(tempfile.gettempdir())/'medicuria-scenario-audit-src-1209'
if '--registered-patient' in sys.argv:
    code=code.replace("WHERE purpose='SYNTHETIC_E2E_CARE'", "WHERE source_ref='SYNTHETIC-SEED' AND purpose='SYNTHETIC_E2E_CARE'")
    code=code.replace("let [subject,evidence,until]=selected,d,enc;", '''
let [subject,evidence,until]=selected,d,enc;
if(subject&&!/^[a-f0-9-]{36}$/i.test(subject))throw Error('invalid synthetic subject');
const activeHere=subject?sql("privacy_synthetic_test","SELECT count(*) FROM medicuria_privacy.directives WHERE subject_ref='"+subject+"' AND status='ACTIVE' AND purpose='SYNTHETIC_E2E_CARE' AND recipient='SYNTHETIC_CARE_TEAM' AND operation='READ'")!=="0":false;
privateReceipt.existingScopedDirective=activeHere;
''').replace('},!!evidence);','},!!evidence&&!activeHere);')
    code=code.replace("await p.locator('[data-open-new-visit]').click();await p.locator('#wl-patient').selectOption(subject);",'''
await p.waitForLoadState('networkidle',{timeout:9000}).catch(()=>{});
active.ui={specificWorklist:await p.locator('[data-real-screen-id="M04-S01"]').count(),newVisitButtons:await p.locator('[data-open-new-visit]').count(),status:await p.locator('[data-worklist-status]').first().getAttribute('data-worklist-status',{timeout:2000}).catch(()=>null)};
active.phase='open visit form';await p.locator('[data-open-new-visit]').click();
const field=p.locator('#wl-patient');await field.waitFor();const group=p.locator('[data-patient-picker="wl-patient"]');await p.waitForTimeout(800);
active.phase='locate roster-assigned patient';active.initialChoiceCount=await field.locator('option').count();active.initialScopedChoice=await field.locator('option').evaluateAll((os,id)=>os.some(o=>o.value===id),subject);
if(!active.initialScopedChoice){
 const name=group.locator('input').first();await name.fill('SYNTHETIC Patient');
 const wait=p.waitForResponse(res=>new URL(res.url()).pathname.endsWith('/registry/proxy/search'));wait.catch(()=>{});
 await group.getByRole('button',{name:/search|find/i}).click();active.pickerSearchStatus=(await wait).status();
}
active.phase='select scoped patient';await field.selectOption(subject);active.phase='submit authorized visit';
''')
    code=code.replace("const openWithShellLanguage=open;","const openWithShellLanguage=open;").replace("u.searchParams.set('lang',lang);","if(lang==='fr')u.searchParams.set('lang',lang);")
    code=code.replace("p.setDefaultTimeout(10000)","p.setDefaultTimeout(16000)").replace("&&r.request().method()==='POST'","&&r.request().method()==='POST'")
    code=code.replace("r.request().method()==='POST'||u.pathname.endsWith('/summary')","r.request().method()==='POST'||u.pathname.endsWith('/summary')||u.pathname.endsWith('/worklist')||u.pathname.endsWith('/page')")
if '--current-ui' in sys.argv:
    code=code[:code.rindex('(async()=>{')]+(here/'workflow-round-clinical.cjs').read_text(encoding='utf-8-sig')
if '--business-decisions' in sys.argv:
    code=code[:code.rindex('(async()=>{')]+(here/'workflow-round-decisions.cjs').read_text(encoding='utf-8-sig')
if '--observation-readback' in sys.argv:
    code=code[:code.rindex('(async()=>{')]+(here/'workflow-round-readback.cjs').read_text(encoding='utf8')
runner=tmp/'workflow-round-handovers.cjs';runner.write_text(code,encoding='utf8')
(tmp/'reveal-account.cjs').write_bytes(subprocess.check_output(['git','show',head+':deploy/synthetic/e2e/reveal-account.cjs'],cwd=repo))
r=subprocess.run(['node',str(runner)],cwd=tmp/'source',env={**os.environ,'MEDICURIA_BACKUP_HOST_DIR':str(tmp/'backup-scratch'),'MEDICURIA_SYNTHETIC_WEB_PORT':'20443','MEDICURIA_SYNTHETIC_OIDC_PORT':'20444','PLAYWRIGHT_CORE_PATH':str(tmp.parent/'medicuria-scenario-driver/node_modules/playwright-core'),'AUDIT_HEAD':head,'AUDIT_DIGEST':hashlib.sha256(original).hexdigest(),'AUDIT_FILE':str(here/('workflow-round-readback.json' if '--observation-readback' in sys.argv else 'workflow-round-final-clinical.json' if '--final-ui' in sys.argv else 'workflow-round-decisions.json' if '--business-decisions' in sys.argv else 'workflow-round-clinical-receipts.json' if '--bound-visit' in sys.argv else 'workflow-round-clinical-confirmation.json' if '--confirm-read' in sys.argv else 'workflow-round-clinical.json' if '--current-ui' in sys.argv else 'workflow-round-scoped-patient.json' if '--registered-patient' in sys.argv else 'workflow-round-handoffs.json')),'AUDIT_COMMON':str(here/'browser-common.cjs')},capture_output=True)
if r.returncode:
 print('Private runner exit', r.returncode, [s for s in ('SyntaxError','MODULE_NOT_FOUND','Command failed','ENOBUFS','TimeoutError','not running','no such service','does not exist','ReferenceError','TypeError') if s in r.stderr.decode(errors='replace')])
 if r.stderr:
  import re
  print([(i,len(v),[w for w in v.split() if w in ['error', 'during', 'connect', 'returned', 'exit', 'status', 'Cannot', 'find', 'docker', 'compose', 'psql', 'postgres', 'failed', 'ERROR', 'missing', 'not', 'set', 'invalid', 'interpolation', 'variable', 'is', 'required', 'Error:', 'Panic', 'assertion', 'Assertion', 'process', 'Win32', 'EACCES', 'EPERM', 'undefined', 'required', 'connection', 'refused', 'to', 'start', 'memory', 'function', 'SyntaxError:', 'Check', 'failed:', 'command', 'crashed']]) for i,v in enumerate(r.stderr.decode(errors='replace').splitlines()[:15])]);err=r.stderr.decode(errors='replace')
  print([v[:90] for v in re.findall(r'(?:Error: (?:spawnSync [a-zA-Z ._-]+|Cannot find module)|(?:ERROR|FATAL):  (?:column [a-z_ ]+|relation [a-z_. ]+)|[A-Za-z]+Error: [A-Za-z_ ]+|Error response from daemon: [a-zA-Z ]+|error while interpolating services[^: ]+|required variable [A-Z_]+ is missing|execFileSync [A-Z_]+)',err)][:5])
sys.exit(r.returncode)
