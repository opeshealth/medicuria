const fs=require('node:fs'),cp=require('node:child_process'),assert=require('node:assert/strict');
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH);
const WEB='https://web-synthetic.test:13443',expected=process.env.EXPECTED_BUILD;
const output=process.env.ACCOUNTANT_OUT;
const build=()=>cp.execFileSync('docker',['exec','former-product-local-web-1','cat','/app/apps/web/.next/BUILD_ID'],{encoding:'utf8',timeout:60000}).trim();
const report={schema:'former-product.operations-record-accountant/1',source:process.env.EXPECTED_SOURCE,startedUTC:new Date().toISOString(),strictTLS:true,scope:'Normal existing accountant card; read-only billing task traversal. No record selected or form edited.',blockedDomainMutations:0,domainPosts:0,cases:[]};
const save=()=>fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
(async()=>{let browser;try{
 report.buildBefore=build();assert.equal(report.buildBefore,expected);
 browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_PATH});report.browser=browser.version();
 for(const language of ['en','fr']){
  const context=await browser.newContext({viewport:{width:language==='fr'?320:1440,height:1000},locale:language==='fr'?'fr-CA':'en-CA'});
  const row={language,width:language==='fr'?320:1440,reads:[],tasks:[],pageErrors:[]};report.cases.push(row);save();
  try{
   await context.route('**/*',route=>{const request=route.request(),url=new URL(request.url());
    if(['GET','HEAD','OPTIONS'].includes(request.method()))return route.continue();
    if(request.method()==='POST'&&(url.hostname==='oidc-synthetic.test'||url.origin===WEB&&url.pathname==='/api/operations/auth/demo-start'))return route.continue();
    report.blockedDomainMutations++;return route.abort('blockedbyclient');
   });
   const page=await context.newPage();page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(45000);
   page.on('pageerror',error=>row.pageErrors.push(error.name));
   const readsPending=new Set();
   page.on('response',response=>{
    const request=response.request(),url=new URL(response.url());
    if(url.origin!==WEB||request.method()!=='GET'||!url.pathname.startsWith('/api/m19/'))return;
    const read={path:url.pathname.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi,':id'),status:response.status()};row.reads.push(read);
    if(response.status()>=400){const promise=response.json().then(body=>{const code=body?.error??body?.code;if(typeof code==='string'&&/^[a-zA-Z0-9_.:-]{1,100}$/.test(code))read.refusalCode=code;}).catch(()=>{});readsPending.add(promise);promise.finally(()=>readsPending.delete(promise));}
   });
   await page.goto(WEB+'/login?lang='+language,{waitUntil:'domcontentloaded'});
   const card=page.locator('button[data-demo-role="accountant"]');
   if(!await card.isVisible())await page.locator('details').filter({has:card}).locator('summary').click();
   await card.click();
   await page.waitForFunction(()=>location.hostname==='web-synthetic.test'&&location.pathname.startsWith('/workforce')||location.hostname==='oidc-synthetic.test'&&document.querySelector('button[data-persona="billing"]'));
   if(new URL(page.url()).hostname==='oidc-synthetic.test'){
    const persona=page.locator('button[data-persona="billing"]');if(!await persona.isVisible())await page.locator('details').filter({has:persona}).locator('summary').click();await persona.click();
   }
   await page.waitForURL(url=>url.origin===WEB&&url.pathname==='/workforce/revenue/billing');
   row.landingPath=new URL(page.url()).pathname;
   await page.locator('#m19-tab-S01').waitFor();
   await page.waitForFunction(()=>Object.keys(document.querySelector('#m19-tab-S01')||{}).some(key=>key.startsWith('__reactProps$')));
   for(const id of ['S01','S02','S03','S04','S05','S06','S07','setup']){
    const readStart=id==='S01'?0:row.reads.length;
    const tab=page.locator('#m19-tab-'+id);const label=await tab.innerText();await tab.click();
    await page.waitForFunction(id=>document.querySelector('#m19-tab-'+id)?.getAttribute('aria-selected')==='true',id);
    let settled=true;await page.waitForLoadState('networkidle',{timeout:15000}).catch(()=>settled=false);
    row.tasks.push({id:id==='setup'?'setup':'M19-'+id,canonical:id!=='setup',label,reads:row.reads.slice(readStart),selected:await tab.getAttribute('aria-selected')==='true',documentLanguage:await page.locator('html').getAttribute('lang'),settled,overflow:await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),path:new URL(page.url()).pathname});save();
   }
   await Promise.allSettled([...readsPending]);
   row.worklistStatus=row.reads.filter(read=>read.path==='/api/m19/proxy/accounts').map(read=>({status:read.status,...(read.refusalCode?{refusalCode:read.refusalCode}:{})}));
   row.limit='HTML/task navigation does not establish authorization. Actual API statuses retained; no transactions attempted.';
  }catch(error){row.errorCategory=error.name;}finally{await context.close();save();}
 }
 report.buildAfter=build();report.stableBuild=report.buildBefore===expected&&report.buildAfter===expected;
 report.finishedUTC=new Date().toISOString();save();
}finally{await browser?.close();}})().catch(error=>{report.fatalCategory=error.name;save();process.exitCode=1;});
