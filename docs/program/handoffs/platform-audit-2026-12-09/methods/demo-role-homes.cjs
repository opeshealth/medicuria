// A normal synthetic card login per fresh context. Only registered navigation and counters are retained.
const fs=require('node:fs'), path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||'playwright-core');
const inventory=require(path.resolve('docs/program/handoffs/platform-audit-plan-2026-12-09/coverage.json'));
const base='https://medicuria.hospital:13443';
const routes=new Map(inventory.screens.map(s=>[new URL(s.navigationHrefToVerify,base).pathname,s.id]));
const target=path.join(__dirname,'../evidence/demo-role-homes.json');
const retry=process.argv.includes('--retry');
const data=retry?JSON.parse(fs.readFileSync(target,'utf8')):{started:new Date().toISOString(),rows:[]};
const queue=retry?inventory.demoCards.filter(c=>!data.rows.some(r=>r.card===c.id&&r.result==='signed-in-landing')):inventory.demoCards;
function store(){fs.writeFileSync(target,JSON.stringify(data,null,2)+'\n');}
async function audit(browser,c){
 const ctx=await browser.newContext({viewport:{width:1366,height:900},locale:'en-US'});
 const p=await ctx.newPage();
 const r={card:c.id,profile:c.menu,expectedHome:c.home};const counts={};
 // Reproduce the visible card selection and leave the role home idle. Never follow a clinical action.
 try {
   await p.goto(base+'/login',{waitUntil:'domcontentloaded',timeout:18000});
   await p.waitForLoadState('networkidle',{timeout:5000}).catch(()=>{});
   const search=p.locator('input[type=search]').first();await search.fill(c.id,{timeout:5000});
   const card=p.locator('[data-demo-role="'+c.id+'"]');
   await card.waitFor({state:'visible',timeout:3500});
   if (!await card.isEnabled()) {r.result='card-disabled';return;}
   p.on('response',resp=>{const u=new URL(resp.url());if(u.origin===base && u.pathname.startsWith('/api/')&&!u.pathname.includes('/auth/')) counts[resp.status()]=(counts[resp.status()]||0)+1;});
   await card.click({timeout:8000});
   await p.waitForURL(u=>u.origin===base && /^\/(workforce|platform|portal|patient)(\/|$)/.test(u.pathname),{timeout:12000});
   await p.waitForTimeout(600);
   const u=new URL(p.url());
   r.result='signed-in-landing';
   r.expectedPath=u.pathname===new URL(c.home,base).pathname;
   r.area=u.pathname.split('/')[1];
   r.registeredScreenLinks=[...new Set((await p.locator('a[href]').evaluateAll(nodes=>nodes.map(n=>new URL(n.href).pathname))).map(h=>routes.get(h)).filter(Boolean))].sort();
   r.serviceStatusCounts=counts;
 } catch(e) {r.result=String(e.message).match(/net::[A-Z_]+/)?.[0]||(/data-demo-role/.test(String(e.message))?'card-not-available':e.name==='TimeoutError'?'signin-timeout':'browser-error');}
 finally {await ctx.close();const index=data.rows.findIndex(x=>x.card===c.id);
   if(index>=0){r.earlierResult=data.rows[index].result;data.rows[index]=r;}else data.rows.push(r);store();}
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});let index=0;
 async function walk(){while(index<queue.length){const card=queue[index++];await audit(browser,card);}}
 try{await Promise.all([walk(),walk()]);}finally{await browser.close();data.finished=new Date().toISOString();store();}
 console.log('Role cards observed',data.rows.length);
})().catch(e=>{console.error(e.name);process.exitCode=1;});
