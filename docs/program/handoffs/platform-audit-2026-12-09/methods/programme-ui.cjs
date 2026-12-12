const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_CORE_PATH || 'playwright-core');
const pages = require(path.resolve('registers/health-programmes.json')).pages;
const base = 'https://medicuria.hospital:13443';
const output = path.join(__dirname,'../evidence/programme-ui.json');
const out = {started:new Date().toISOString(), pages:[], lock:{}};
const roles = {MAL:'programmes-surveillance', SUR:'programmes-surveillance', UHC:'programmes-coverage', FIN:'programmes-finance', X:'programmes-exchange-maker'};
async function login(page, card) {
  await page.goto(base+'/login', {waitUntil:'networkidle'});
  await page.locator('input[type=search]').fill(card);
  await page.locator('[data-demo-role="'+card+'"]').click();
  await page.waitForURL(u=>u.origin===base && u.pathname.startsWith('/workforce/'));
}
(async()=>{
  const browser=await chromium.launch({channel:'chrome',headless:true});
  try {
    for(const domain of [...new Set(pages.map(x=>x.domain))]){
      const group=pages.filter(x=>x.domain===domain), card=roles[domain]||roles[group[0].id.split('-')[0]];
      if(!card){for(const x of group)out.pages.push({id:x.id,error:'no mapped card'});continue;}
      const ctx=await browser.newContext();
      try{
        const p=await ctx.newPage();
        await login(p,card);
        await ctx.route('**/*',r=>['GET','HEAD','OPTIONS'].includes(r.request().method())?r.continue():r.abort());
        let status;
        p.on('response',r=>{const u=new URL(r.url());if(status&&u.origin===base&&u.pathname.startsWith('/api/')){const k=u.pathname.split('/')[2]+' '+r.status();status[k]=(status[k]||0)+1;}});
        for(const x of group){
          status={};
          const row={id:x.id,route:x.route,card,mode:x.mode};
          try{
            const resp=await p.goto(base+x.route,{waitUntil:'domcontentloaded',timeout:18000});
            await p.waitForTimeout(800);
            row.status=resp.status();row.expectedPath=new URL(p.url()).pathname===x.route;
            row.content=await p.locator('main').evaluateAll(nodes=>nodes.some(n=>n.innerText.trim().length>=20));
            row.api=status;
          }catch(e){row.error=e.name;}
          out.pages.push(row);
        }
      }catch(e){out.pages.push({domain,error:e.name});}finally{await ctx.close();}
    }
    const ctx=await browser.newContext(),p=await ctx.newPage();
    try{
      await login(p,'receptionist');
      const home=new URL(p.url()).pathname;const responses=[];
      p.on('response',r=>{const u=new URL(r.url());if(u.origin===base&&u.pathname.endsWith('/logout'))responses.push({path:u.pathname,status:r.status()});});
      await p.goto(base+'/workforce/workspace/session-lock-and-reauthentication');
      await p.waitForTimeout(3000);
      out.lock={ownSyntheticSession:true,lockedPageHeading:await p.getByText('This screen is locked',{exact:true}).count(),confirmedText:await p.getByText('You are signed out.',{exact:true}).count(),responses};
      await p.goto(base+home);await p.waitForTimeout(1200);
      out.lock.revisitOutcome=new URL(p.url()).pathname===home?'stayed-on-role-home':new URL(p.url()).pathname;
    }catch(e){out.lock.error=e.name;}finally{await ctx.close();}
  }finally{await browser.close();out.finished=new Date().toISOString();fs.writeFileSync(output,JSON.stringify(out,null,2)+'\n');}
})().catch(e=>{console.error(e.name);process.exitCode=1;});
