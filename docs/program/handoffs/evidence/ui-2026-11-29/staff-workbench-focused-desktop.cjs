// Read-only installed native-task and normal role-card follow-up. No domain writes.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||'playwright-core');
const root=process.env.former-product_AUDIT_ROOT||path.resolve(__dirname,'../../../../..');
const web='https://web-synthetic.test:13443',expected=process.env.EXPECTED_BUILD;
if(!expected)throw Error('Wait for published build GO and set EXPECTED_BUILD');
const output=process.argv[2]||path.join(__dirname,'staff-workbench-focused-desktop.json');
const report={startedAt:new Date().toISOString(),expectedBuild:expected,strictTLS:true,maximumContexts:1,blockedDomainMutations:0,clinicalWrites:0,cases:[],limits:['Ordinary visible OIDC cards, GET-only workspaces. No credentials, identifiers, record payloads or session material retained.','Original unavailable persona and prior accountant shift refusals remain in staff-entry-workflow-routes-desktop.json and staff-dashboard-shift-followup.json; this run does not erase them.','IT account checks privacy/analytics presentation using its unchanged permissions; no domain access presumed.']};
if(fs.existsSync(output)){const previous=JSON.parse(fs.readFileSync(output));report.previousRuns=[...(previous.previousRuns||[]),{...previous,previousRuns:undefined}];}
const save=()=>fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
const safePath=raw=>new URL(raw).pathname.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi,':id');
const build=()=>cp.execFileSync('docker',['exec','former-product-local-web-1','node','-e',"console.log(require('fs').readFileSync('/app/apps/web/.next/BUILD_ID','utf8').trim())"],{encoding:'utf8',timeout:15000}).trim();
const cases=[
 {kind:'native',module:'M26',card:'dietitian',persona:'dietitian',lang:'fr',target:'/workforce/clinical/M26-S01',nav:'Postes de travail diététiques'},
 {kind:'native',module:'M28',card:'it-admin',persona:'itadmin',lang:'fr',target:'/workforce/clinical/M28-S01',nav:'Postes d’analytique'},
 ...['en','fr'].flatMap(lang=>[
 {kind:'canonical',module:'M32',card:'it-admin',persona:'itadmin',lang,target:'/workforce/clinical/M32-S01',nav:lang==='fr'?'Tâches de confidentialité':'Privacy tasks'},
 {kind:'canonical',module:'M34',card:'auditor',persona:'auditor',lang,target:'/workforce/clinical/M34-S01',nav:lang==='fr'?'Tâches d’audit':'Audit tasks'},
 {kind:'billing',module:'M19',card:'accountant',persona:'billing',lang,target:'/workforce/revenue/billing'}])];
async function disclose(locator) {
  if (!await locator.isVisible()) {
    const details = locator.locator('xpath=ancestor::details[1]');
    if (await details.count()) await details.locator(':scope > summary').click();
  }
}
async function signIn(page, card, persona, language, row) {
  await page.goto(web + '/login?lang=' + language, { waitUntil: 'domcontentloaded' });
  if (card) {
    const button = page.locator('button[data-demo-role="' + card + '"]');
    await disclose(button); await button.click();
  } else await page.locator('a[href="/api/operations/auth/start"]').first().click();
  await page.waitForLoadState('domcontentloaded');
  if (new URL(page.url()).hostname === 'oidc-synthetic.test') {
    row.issuer = { pathname: new URL(page.url()).pathname, requestedPersonaPresent: await page.locator('button[data-persona="' + persona + '"]').count() > 0, personaButtonCount: await page.locator('button[data-persona]').count() };
    if (!row.issuer.requestedPersonaPresent) throw Error('Existing requested issuer persona is unavailable');
  }
  await page.waitForFunction(persona =>
    location.hostname === 'web-synthetic.test' && /^\/(workforce|platform)/.test(location.pathname) ||
    location.hostname === 'oidc-synthetic.test' && document.querySelector('button[data-persona="' + persona + '"]'),
    persona, { timeout: 45000 });
  if (new URL(page.url()).hostname === 'oidc-synthetic.test') {
    const button = page.locator('button[data-persona="' + persona + '"]');
    await disclose(button); await button.click();
  }
  await page.waitForURL(url => url.origin === web && /^\/(workforce|platform)/.test(url.pathname), { timeout: 45000 });
}

(async()=>{let browser;try{
 report.buildStart=build();assert.equal(report.buildStart,expected);
 report.sourceHead=cp.execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});report.browserVersion=browser.version();
 for(const spec of cases.filter(spec=>(!process.env.FOCUS_MODULES||process.env.FOCUS_MODULES.split(",").includes(spec.module))&&(!process.env.FOCUS_LANGUAGES||process.env.FOCUS_LANGUAGES.split(",").includes(spec.lang)))){
  assert.equal(build(),expected);const row={...spec,width:spec.lang==='fr'?320:1440,reads:[],pageErrorCategories:[]};report.cases.push(row);save();
  const context=await browser.newContext({viewport:{width:row.width,height:1000},locale:spec.lang==='fr'?'fr-CA':'en-CA'});
  const watchdog=setTimeout(()=>context.close().catch(()=>{}),90000);
  try{
   await context.route('**/*',route=>{const req=route.request(),url=new URL(req.url());const authPost=req.method()==='POST'&&(url.hostname==='oidc-synthetic.test'||url.origin===web&&url.pathname==='/api/operations/auth/demo-start');if(!['GET','HEAD','OPTIONS'].includes(req.method())&&!authPost){report.blockedDomainMutations++;return route.abort('blockedbyclient');}return route.continue();});
   const page=await context.newPage();page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(20000);const pending=[];
   page.on('pageerror',error=>row.pageErrorCategories.push(error.name));
   page.on('response',response=>{const req=response.request(),url=new URL(response.url());if(req.method()!=='GET'||url.origin!==web||!url.pathname.startsWith('/api/')||url.pathname.includes('/auth/'))return;const read={path:safePath(url),status:response.status()};row.reads.push(read);if(response.status()>=400)pending.push((async()=>{try{const body=await response.json(),code=body?.error??body?.code;if(typeof code==='string'&&/^[a-zA-Z0-9_.:-]{1,100}$/.test(code))read.refusalCode=code;}catch{}})());});
   await signIn(page,spec.card,spec.persona,spec.lang,row);row.cardLandingPath=new URL(page.url()).pathname;
   if(spec.module==='M19'||spec.module==='M34')row.ordinaryCardLandingMatches=row.cardLandingPath===spec.target;
   const expectedReadPrefix={M26:'/api/nutrition/proxy/',M28:'/api/analytics/proxy/',M32:'/api/privacy/proxy/',M34:'/api/audit/proxy/',M19:'/api/m19/proxy/'}[spec.module];
   const taskRead=page.waitForResponse(res=>new URL(res.url()).pathname.startsWith(expectedReadPrefix)&&res.request().method()==='GET',{timeout:12000}).catch(()=>null);
   const response=await page.goto(web+spec.target+'?lang='+spec.lang,{waitUntil:'domcontentloaded'});row.documentStatus=response.status();
   if(spec.kind==='billing'){
    const tabs=page.getByRole('tablist');await tabs.waitFor();
    await page.waitForFunction(()=>Object.keys(document.getElementById('m19-tab-S01')||{}).some(key=>key.startsWith('__reactProps$')));
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    row.tabs=await tabs.getByRole('tab').allTextContents();assert.equal(row.tabs.length,8);assert.ok(row.tabs.every(label=>!/^S0[1-7]\s*[·—]/.test(label)));
    row.tabVisits=[];for(let index=0;index<8;index++){const tab=tabs.getByRole('tab').nth(index);await tab.click();await page.waitForFunction(index=>document.getElementById('m19-tab-'+['S01','S02','S03','S04','S05','S06','S07','setup'][index])?.getAttribute('aria-selected')==='true',index);row.tabVisits.push({index,selected:true});}
    await tabs.getByRole('tab').first().click();
    await page.waitForResponse(res=>new URL(res.url()).pathname.endsWith('/accounts')&&res.request().method()==='GET',{timeout:12000}).catch(()=>{});
   }else{
    const nav=page.getByRole('navigation',{name:spec.nav,exact:true});await nav.waitFor({state:'visible'});row.exactNativeLandmark=await nav.getAttribute('aria-label');
    row.nativeTasks=await nav.locator('a').evaluateAll(items=>items.map(a=>({href:a.getAttribute('href'),label:a.textContent.trim(),current:a.getAttribute('aria-current'),visible:!!a.getClientRects().length,tag:a.tagName})));
    row.nativeCurrent=await nav.locator('[aria-current="page"]').evaluateAll(items=>items.map(el=>({tag:el.tagName,href:el.getAttribute('href'),visible:!!el.getClientRects().length,label:el.textContent.trim()})));
    assert.equal(row.nativeCurrent.length,1);assert.equal(row.nativeCurrent[0].tag,'A');assert.equal(row.nativeCurrent[0].visible,true);
    if(spec.kind==='canonical'){assert.ok(row.nativeTasks.every(task=>task.href.startsWith('/workforce/clinical/'+spec.module+'-')));row.followedTasks=[];for(const task of row.nativeTasks){const read=await page.evaluate(async href=>{const r=await fetch(href,{signal:AbortSignal.timeout(15000)});return{status:r.status,destination:new URL(r.url).pathname};},task.href);row.followedTasks.push(read);assert.equal(read.status,200);assert.equal(read.destination,task.href);}}
   }
   const observedTaskRead=await taskRead;row.taskReadObserved=!!observedTaskRead;
   await Promise.race([Promise.allSettled(pending),new Promise(resolve=>setTimeout(resolve,2500))]);
   row.documentLanguage=await page.locator('html').getAttribute('lang');row.finalPath=new URL(page.url()).pathname;
   row.layout=await page.evaluate(()=>({width:innerWidth,documentWidth:document.documentElement.scrollWidth}));
   if(spec.kind==='billing') {
    row.billingReadback = {accounts:row.reads.filter(read=>read.path.endsWith('/accounts')),currencies:row.reads.filter(read=>read.path.endsWith('/config/currencies'))};
    row.billingReadbackAuthorized = row.billingReadback.accounts.some(read=>read.status===200)&&row.billingReadback.currencies.some(read=>read.status===200);
   }
   row.completed=true;
  }catch(error){row.completed=false;row.errorCategory=error.name;row.safeDiagnostic=String(error.message).split('\n')[0].replace(/https?:[^ ]+/g,'[url]').slice(0,160);}
  finally{clearTimeout(watchdog);await context.close();save();}console.log(JSON.stringify({module:spec.module,lang:spec.lang,completed:row.completed}));
 }
 report.buildEnd=build();assert.equal(report.buildEnd,expected);report.completedAt=new Date().toISOString();report.summary={cases:report.cases.length,completed:report.cases.filter(row=>row.completed).length};save();if(report.cases.some(row=>!row.completed))process.exitCode=1;
}finally{await browser?.close();}})().catch(error=>{report.fatalCategory=error.name;save();console.error(error.name);process.exitCode=1;});
