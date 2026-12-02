// Read-only installed native-task and normal role-card follow-up. No domain writes.
const fs=require('node:fs'),path=require('node:path'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||'playwright-core');
const root=process.env.former-product_AUDIT_ROOT||path.resolve(__dirname,'../../../../..');
const web='https://web-synthetic.test:13443',expected=process.env.EXPECTED_BUILD;
if(!expected)throw Error('Wait for published build GO and set EXPECTED_BUILD');
const output=process.argv[2]||path.join(__dirname,'workspace-peer-navigation-after.json');
const report={startedAt:new Date().toISOString(),expectedBuild:expected,strictTLS:true,maximumContexts:1,blockedDomainMutations:0,clinicalWrites:0,cases:[],limits:['Ordinary visible OIDC cards, GET-only workspaces. No credentials, identifiers, record payloads or session material retained.','Original unavailable persona and prior accountant shift refusals remain in staff-entry-workflow-routes-desktop.json and staff-dashboard-shift-followup.json; this run does not erase them.','IT account checks privacy/analytics presentation using its unchanged permissions; no domain access presumed.']};
if(fs.existsSync(output)){const previous=JSON.parse(fs.readFileSync(output));report.previousRuns=[...(previous.previousRuns||[]),{...previous,previousRuns:undefined}];}
const save=()=>fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
const safePath=raw=>new URL(raw).pathname.replace(/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/gi,':id');
const build=()=>cp.execFileSync('docker',['exec','former-product-local-web-1','node','-e',"console.log(require('fs').readFileSync('/app/apps/web/.next/BUILD_ID','utf8').trim())"],{encoding:'utf8',timeout:15000}).trim();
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


const catalog=require(path.join(root,'apps/web/lib/app-shell/catalog.json'));
const specs=['en','fr'].flatMap(lang=>[true,false].flatMap(signedIn=>[{module:'M01',target:'/workforce/clinical/M01-S04',card:'receptionist',persona:'registrar',lang,signedIn},{module:'M04',target:'/workforce/clinical/M04-S04',card:'ward-manager',persona:'wardmanager',lang,signedIn}]));
(async()=>{let browser;try{report.buildStart=build();assert.equal(report.buildStart,expected);browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe'});report.browserVersion=browser.version();
for(const spec of specs){const row={...spec,width:spec.lang==='fr'?320:1440};report.cases.push(row);save();const context=await browser.newContext({viewport:{width:row.width,height:1000},locale:spec.lang==='fr'?'fr-CA':'en-CA'});try{
await context.route('**/*',route=>{const req=route.request(),url=new URL(req.url());if(!['GET','HEAD','OPTIONS'].includes(req.method())&&!(req.method()==='POST'&&(url.hostname==='oidc-synthetic.test'||url.origin===web&&url.pathname==='/api/operations/auth/demo-start'))){report.blockedDomainMutations++;return route.abort('blockedbyclient');}return route.continue();});
const page=await context.newPage();page.setDefaultTimeout(15000);if(spec.signedIn)await signIn(page,spec.card,spec.persona,spec.lang,row);const response=await page.goto(web+spec.target+'?lang='+spec.lang,{waitUntil:'domcontentloaded'});row.documentStatus=response.status();
await page.waitForFunction(module=>[...document.querySelectorAll('nav a[data-screen-id]')].filter(a=>a.getAttribute('data-screen-id')?.startsWith(module+'-')).length>1,spec.module);
const routes=catalog.groups.flatMap(g=>g.modules).find(m=>m.id===spec.module).screens.map(s=>s.route);
row.navigators=await page.locator('nav').evaluateAll((navs,routes)=>navs.map(nav=>({label:nav.getAttribute('aria-label'),className:nav.className,visible:!!nav.getClientRects().length,links:[...nav.querySelectorAll('a')].map(a=>({path:new URL(a.href).pathname,label:a.textContent.trim(),visible:!!a.getClientRects().length})).filter(a=>routes.includes(a.path))})).filter(nav=>nav.links.length>=2),routes);
row.registeredTaskCount=routes.length;row.reachableRegisteredTasks=[...new Set(row.navigators.flatMap(nav=>nav.links.filter(a=>a.visible).map(a=>a.path)))].length;
row.duplicateVisiblePaths=routes.filter(route=>row.navigators.filter(nav=>nav.visible&&nav.links.some(a=>a.path===route&&a.visible)).length>1);
row.documentLanguage=await page.locator('html').getAttribute('lang');
row.shellNavigatorCount=row.navigators.filter(nav=>nav.className.includes('taskNav')&&nav.visible).length;
row.nativeNavigators=row.navigators.filter(nav=>!nav.className.includes('taskNav'));
row.expectedOutcome=spec.signedIn?'One complete shell task navigator, no visible duplicate native subset':'No shell task navigator; retained visible local task subset';
row.passed=spec.signedIn?row.shellNavigatorCount===1&&row.reachableRegisteredTasks===routes.length&&row.duplicateVisiblePaths.length===0:row.shellNavigatorCount===0&&row.nativeNavigators.some(nav=>nav.visible&&nav.links.every(link=>link.visible));
row.completed=true;
}catch(error){row.completed=false;row.errorCategory=error.name;}finally{await context.close();save();}console.log(JSON.stringify({module:row.module,lang:row.lang,signedIn:row.signedIn,completed:row.completed,passed:row.passed,duplicateVisiblePaths:row.duplicateVisiblePaths?.length}));}
report.buildEnd=build();assert.equal(report.buildEnd,expected);report.completedAt=new Date().toISOString();report.summary={cases:report.cases.length,completed:report.cases.filter(row=>row.completed).length,passed:report.cases.filter(row=>row.passed).length};save();if(report.cases.some(row=>!row.passed))process.exitCode=1;}finally{await browser?.close();}})().catch(error=>{report.fatalCategory=error.name;save();process.exitCode=1;});
