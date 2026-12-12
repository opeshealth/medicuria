// Run from the project root. Read ordinary screens through the published synthetic sign-in.
// Evidence contains counts and statuses only. No clinical values, screenshots or credentials.
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const root = process.cwd();
const base = 'https://medicuria.hospital:13443';
const inventory = require(path.join(root, 'docs/program/handoffs/platform-audit-plan-2026-12-09/coverage.json'));
const out = path.join(__dirname, '../evidence/demo-screens.json');
const previous=process.argv.includes('--retry')?JSON.parse(fs.readFileSync(out,'utf8')):null;
const primary = new Map();
for (const l of fs.readFileSync('deploy/synthetic/init/personas.catalog','utf8').split(/\r?\n/)) {
  if (!l || l.startsWith('#')) continue;
  const [area,key] = l.split('|');
  if (!primary.has(area)) primary.set(area,key);
}
const groups = new Map();
for (const screen of inventory.screens) {
  if(previous?.rows.some(r=>r.id===screen.id && !['sign-in-unverified','timeout','browser-error'].includes(r.result))) continue;
  let key = primary.get(screen.module) || 'registrar';
  if (screen.module === 'M18' && screen.id !== 'M18-S07') key='patient';
  let card = inventory.demoCards.find(c=>c.persona===key)?.id;
  if (screen.id==='G-S01'||screen.id==='G-S02') card='public';
  if (screen.id==='G-S07') card='session-lock';
  const group=card || ('unmapped-'+key);
  if (!groups.has(group)) groups.set(group,[]);
  groups.get(group).push(screen);
}
const result=previous||{origin:base, started:new Date().toISOString(), browserTLS:'default', observationWindowMs:650, rows:[]};
function save() { fs.writeFileSync(out,JSON.stringify(result,null,2)+'\n'); }
function errorType(err) {
  const msg=String(err.message);
  return msg.match(/net::[A-Z_]+/)?.[0] || (err.name==='TimeoutError'?'timeout':err.name || 'error');
}
async function main() {
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    for(const [key,screens] of groups) {
      const ctx=await browser.newContext({locale:'en-US',viewport:{width:1440,height:900}});
      const page=await ctx.newPage();
      let auth='public';
      if (key!=='public') {
        if(key.startsWith('unmapped-')) auth='missing-card-mapping';
        else try {
          const card=key==='session-lock'?'receptionist':key;
          await page.goto(base+'/login',{waitUntil:'domcontentloaded',timeout:20000});
          await page.waitForLoadState('networkidle',{timeout:5000}).catch(()=>{});
          const search=page.locator('input[type=search]');
          if(await search.count()) await search.first().fill(card);
          const button=page.locator('[data-demo-role="'+card+'"]');
          await button.waitFor({state:'visible',timeout:4500});
          if(!await button.isEnabled()) auth='unavailable-card';
          else {
            await button.click({timeout:8500});
            await page.waitForURL(u=>u.origin===base && (u.pathname.startsWith('/workforce')||u.pathname.startsWith('/portal')||u.pathname.startsWith('/platform')||u.pathname.startsWith('/patient')), {timeout:14000});
            auth='signed-in-landing';
          }
        } catch(err) { auth='signin-'+errorType(err); }
      }
      let metrics=null;
      await ctx.route('**/*',async route=>{
        if(!['GET','HEAD','OPTIONS'].includes(route.request().method())) {
          if(metrics) metrics.blockedWrites++;
          await route.abort();
        } else await route.continue();
      });
      page.on('response',res=>{
        const u=new URL(res.url());
        if(metrics && u.origin===base && u.pathname.startsWith('/api/')) {
          const code=String(res.status());metrics.apiStatus[code]=(metrics.apiStatus[code]||0)+1;
        }
      });
      for(const screen of screens) {
        const row={id:screen.id,module:screen.module,card:key,auth,href:screen.navigationHrefToVerify};
        if (auth!=='signed-in-landing' && auth!=='public') row.result='sign-in-unverified';
        else if(screen.id==='G-S07') row.result='session-lock-needs-mutation';
        else {
          metrics={apiStatus:{},blockedWrites:0};const start=Date.now();
          try {
            const response=await page.goto(base+row.href,{waitUntil:'domcontentloaded',timeout:15000});
            await page.waitForTimeout(result.observationWindowMs);
            row.documentStatus=response?.status() || 0;
            const url=new URL(page.url());row.expectedPath=url.origin===base && url.pathname===new URL(base+row.href).pathname;
            const measure=await page.evaluate(()=>{
              const main=document.querySelector('main')||document.body;
              const content=main.innerText;
              return {hasContent:content.trim().length>=20,hasControls:!!main.querySelector('button,input,form,select,a[href]'),horizontalOverflow:document.documentElement.scrollWidth>innerWidth+2,
                explicitDenial:/access denied|permission denied|access forbidden|accès refusé/i.test(content),
                shellOnly:/this screen is not integrated|screen not integrated/i.test(content)};
            });
            Object.assign(row,measure);
            row.result=url.pathname==='/login'?'returned-to-login':row.documentStatus>=400?'document-error':
              !row.hasContent?'empty':row.shellOnly?'placeholder-marker':row.explicitDenial?'denial-marker':!row.expectedPath?'redirected':'rendered';
          } catch(err) {row.result=errorType(err);}
          Object.assign(row,metrics,{elapsedMs:Date.now()-start});metrics=null;
        }
        const earlier=result.rows.findIndex(r=>r.id===row.id);
        if(earlier>=0){row.earlierResult=result.rows[earlier].result;result.rows[earlier]=row;}else result.rows.push(row);
        save();
      }
      await ctx.close();console.log(key,screens.length,auth);
    }
  } finally { await browser.close();result.finished=new Date().toISOString();save(); }
}
main().catch(e=>{console.error(errorType(e));process.exitCode=1});
