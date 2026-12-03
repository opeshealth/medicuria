// Normal trusted synthetic sign-in only. Domain mutations are blocked. Run from repository root.
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const {execFileSync}=require('node:child_process');
const repo=path.resolve(process.env.former-product_REPO||process.cwd());
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||'playwright-core');
const {DEMO_ROLES}=require(path.join(repo,'apps/web/lib/demo-login.mjs'));
const catalog=require(path.join(repo,'apps/web/lib/app-shell/catalog.json'));
const origin=process.env.former-product_REVIEW_ORIGIN||'https://web-synthetic.test:13443';const roles=['doctor','nurse','pharmacist','lab-technician'];
const screens=catalog.groups.flatMap(group=>group.modules.flatMap(module=>module.screens));
const byRoute=new Map(screens.map(screen=>[screen.route,screen]));
const phase=process.argv[2],expectedBuild=process.argv[3];assert.ok(['before','after'].includes(phase));assert.ok(expectedBuild);
const mounted=()=>execFileSync('docker',['exec',process.env.former-product_WEB_CONTAINER||'former-product-local-web-1','cat','/app/apps/web/.next/BUILD_ID'],{timeout:20000}).toString().trim();
const report={schemaVersion:'former-product.workspace-home-review.v1',phase,installedBuild:mounted(),startedUTC:new Date().toISOString(),cases:[],failures:[],unexpectedMutations:[],pageErrors:[],boundary:'Normal synthetic demo sign-in only; layout/curated task labels/icons only. No record values, screenshots, cookies, storage exports or sessions captured.'};
assert.equal(report.installedBuild,expectedBuild);
const output=path.resolve(process.env.former-product_REVIEW_OUTPUT||path.join(require('node:os').tmpdir(),'former-product-home-review-'+phase+'-'+Date.now()+'.json'));const persist=()=>fs.writeFileSync(output,JSON.stringify(report,null,2)+'\n');
async function signIn(page,role,language){
 const account=DEMO_ROLES.find(item=>item.id===role);assert.ok(account);
 await page.goto(origin+'/login?lang='+language,{waitUntil:'domcontentloaded'});
 const card=page.locator('button[data-demo-role="'+role+'"]');
 if(!await card.isVisible())await page.locator('details').filter({has:card}).locator('summary').click();
 await card.click();
 await page.waitForFunction(persona=>location.hostname==='web-synthetic.test'&&location.pathname.startsWith('/workforce')||location.hostname==='oidc-synthetic.test'&&document.querySelector('button[data-persona="'+persona+'"]'),account.persona);
 if(new URL(page.url()).hostname==='oidc-synthetic.test'){
  const choice=page.locator('button[data-persona="'+account.persona+'"]');
  if(!await choice.isVisible())await page.locator('details').filter({has:choice}).locator('summary').click();
  await choice.click();
 }
 await page.waitForURL(url=>url.origin===origin&&url.pathname.startsWith('/workforce'));
}
(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true});report.browser=browser.version();
 try{
  for(const role of roles)for(const language of ['en','fr']){
   const context=await browser.newContext({locale:language==='fr'?'fr-FR':'en-US',viewport:{width:1440,height:900}});let step='sign-in';
   try{
    await context.route('**/*',route=>{
     const request=route.request(),url=new URL(request.url()),method=request.method();
     if(['GET','HEAD','OPTIONS'].includes(method)||method==='POST'&&(url.hostname==='oidc-synthetic.test'&&url.pathname==='/authorize'||url.origin===origin&&url.pathname==='/api/operations/auth/demo-start'))return route.continue();
     report.unexpectedMutations.push({role,method,surface:url.origin===origin?'web':url.hostname==='oidc-synthetic.test'?'issuer':'other'});return route.abort();
    });
    const page=await context.newPage();page.setDefaultTimeout(20000);page.setDefaultNavigationTimeout(60000);page.on('pageerror',error=>report.pageErrors.push({role,type:error.name}));
    await signIn(page,role,language);const landing=new URL(page.url()).pathname;
    const journeys=phase==='after'?['sidebar-home','neutral-root']:['neutral-root'];
    for(const journey of journeys){
    step=journey;let status=200;let homeLink=null;
    if(journey==='sidebar-home'){
     const link=page.locator('#app-sidebar nav > a').first();await link.waitFor();homeLink=await link.getAttribute('href');
     assert.match(homeLink,/^\/workforce\?area=M\d{2}#app-content$/);
     await link.click();await page.waitForURL(url=>url.origin===origin&&url.pathname==='/workforce'&&url.search===new URL(homeLink,origin).search);
    }else{const response=await page.goto(origin+'/workforce',{waitUntil:'domcontentloaded'});status=response.status();assert.equal(status,200);}

    const home=page.locator('main[data-shell-home="workforce"]');await home.waitFor();
    await page.waitForFunction(()=>!Array.from(document.querySelectorAll('#workspace-overview [role="status"]')).some(element=>/^(Loading authorised information|Chargement des informations autorisées)/.test(element.textContent?.trim()||'')),null,{timeout:20000}).catch(()=>{});
    await page.evaluate(async()=>{await document.fonts.ready;});
    for(const width of [1440,320]){
     step='measure-'+width;await page.setViewportSize({width,height:900});await page.evaluate(()=>scrollTo(0,0));
     const measurement=await home.evaluate(main=>{
      const rect=element=>{if(!element)return null;const r=element.getBoundingClientRect();return {x:Math.round(r.x),y:Math.round(r.y),width:Math.round(r.width),height:Math.round(r.height),bottom:Math.round(r.bottom)};};
      const tasks=main.querySelector('#workspace-tasks')?.closest('section'),overview=main.querySelector('#workspace-overview')?.closest('section'),aside=main.querySelector('aside');
      const taskData=link=>{const strong=link.querySelector('strong');if(!strong)return null;const icon=link.querySelector('svg');return {label:strong.textContent.trim(),description:strong.nextElementSibling?.textContent.trim()||null,href:link.getAttribute('href'),icon:icon?{name:Array.from(icon.classList).find(name=>name.startsWith('lucide-'))||null,fill:icon.getAttribute('fill'),strokeWidth:icon.getAttribute('stroke-width')}:null,bounds:rect(link),fontPx:getComputedStyle(strong).fontSize};};
      return {actualLanguage:main.lang,heading:main.querySelector('h1')?.textContent.trim(),viewport:{width:innerWidth,height:innerHeight},documentWidth:document.documentElement.scrollWidth,home:rect(main),tasks:{heading:main.querySelector('#workspace-tasks')?.textContent.trim(),bounds:rect(tasks),primary:Array.from(tasks?.querySelectorAll('ul a')||[]).filter(link=>!link.closest('details')).map(taskData).filter(Boolean),more:Array.from(tasks?.querySelectorAll('details a')||[]).map(taskData).filter(Boolean)},help:{bounds:rect(aside),headings:Array.from(aside?.querySelectorAll('h2')||[]).map(h=>h.textContent.trim())},overview:{present:!!overview,heading:main.querySelector('#workspace-overview')?.textContent.trim(),bounds:rect(overview),panels:['overview-patients','overview-indicators'].map(id=>{const h=main.querySelector('#'+id);return h?{heading:h.textContent.trim(),bounds:rect(h.closest('section'))}:null;}).filter(Boolean)},headingOrder:Array.from(main.querySelectorAll('#workspace-tasks,#workspace-overview,aside h2')).map(h=>h.textContent.trim())};
     });
     for(const list of [measurement.tasks.primary,measurement.tasks.more])for(const task of list){const url=new URL(task.href,origin),route=url.pathname+url.search,screen=byRoute.get(route);delete task.href;task.destination=screen?{route:screen.route,screen:screen.id,en:screen.en,fr:screen.fr}:{route:url.pathname,unregistered:true,hasQuery:!!url.search};}
     if(phase==='after'&&journey==='sidebar-home'){
      const expected={doctor:'M05-S01',nurse:'M09-S01',pharmacist:'M13-S01','lab-technician':'M11-S01'}[role];
      assert.equal(measurement.tasks.primary[0]?.destination.screen,expected);
     }
     report.cases.push({role,language,width,landing,journey,homeLink,homeFragment:new URL(page.url()).hash,focusedElement:await page.evaluate(()=>({tag:document.activeElement?.tagName,id:document.activeElement?.id||null})),status,...measurement});persist();console.log(JSON.stringify({completed:report.cases.length,phase,role,language,journey,width,actualLanguage:measurement.actualLanguage,overviewTop:measurement.overview.bounds?.y??null,helpTop:measurement.help.bounds?.y??null}));
    }
    }
   }catch(error){report.failures.push({role,language,step,errorType:error.name});persist();console.log(JSON.stringify({role,language,step,errorType:error.name}));}
   finally{await context.close();}
  }
 }finally{await browser.close();}
 report.installedBuildAtEnd=mounted();report.finishedUTC=new Date().toISOString();persist();assert.equal(report.installedBuildAtEnd,expectedBuild);assert.equal(report.cases.length,phase==='after'?32:16);assert.deepEqual(report.failures,[]);assert.deepEqual(report.unexpectedMutations,[]);assert.deepEqual(report.pageErrors,[]);console.log(JSON.stringify({complete:true,phase,cases:report.cases.length,failures:report.failures.length,output}));
})().catch(error=>{report.runnerFailure={type:error.name};persist();console.error(error.name);process.exitCode=1;});
