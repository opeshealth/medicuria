const {fs,path,chromium,folder,base,coverage,spec,screens,read,write,now,login,errorName,serviceEvent,counts}=require('./browser-common.cjs');
const file='screen-layout.json';
const result=fs.existsSync(path.join(folder,file))?read(path.join(folder,file)):{started:now(),origin:base,widths:[320,390,768,1024,1440,1920],rows:[]};
if(result.finished){(result.earlierSweeps||=[]).push({finished:result.finished,complete:result.rows.filter(r=>r.measurements?.length===6).length});delete result.finished;write(file,result);}
const baseline=read(path.join(folder,'../evidence/demo-screens.json')).rows;
const repair=process.argv.includes('--fix-route');
const preferred=repair?read(path.join(folder,'primary-controls.json')).rows:[];
const groups=new Map();
for(const contract of spec.screen_contracts){
  const id=contract.id,previous=baseline.find(r=>r.id===id);
  const sampled=preferred.find(r=>r.screen===id&&r.atTask);
  const card=sampled?.card||(previous.card==='session-lock'?'receptionist':previous.card);
  const key=card+' '+(id==='G-S07'?'lock':'group');
  if(!groups.has(key))groups.set(key,{card,ids:[]});
  groups.get(key).ids.push(id);
}
async function runGroup(browser,group){
  for(const lang of ['en','fr']){
    const ids=group.ids.filter(id=>!result.rows.some(r=>r.screen===id&&r.language===lang&&r.measurements?.length===6&&(!repair||r.expectedAddress||['G-S01','G-S02'].includes(id))));
    if(!ids.length)continue;
    const ctx=await browser.newContext({viewport:{width:1440,height:900},locale:lang==='fr'?'fr-CM':'en-US'});
    const p=await ctx.newPage();p.setDefaultTimeout(9000);p.setDefaultNavigationTimeout(22000);
    let events=[];p.on('response',res=>{const e=serviceEvent(res);if(e)events.push(e);});
    try{
      if(group.card!=='public')await login(p,coverage.demoCards.find(c=>c.id===group.card));
      for(const id of ids){
        const row={screen:id,card:group.card,language:lang,started:now(),measurements:[]};
        try{
          const url=new URL(screens.get(id).navigationHrefToVerify,base);url.searchParams.set('lang',lang);
          events=[];const r=await p.goto(url.href,{waitUntil:'domcontentloaded'});
          await p.waitForTimeout(600);
          row.documentStatus=r?.status();row.expectedAddress=new URL(p.url()).pathname===url.pathname;
          row.loginSurface=new URL(p.url()).pathname==='/login';
          for(const width of result.widths){
            await p.setViewportSize({width,height:900});
            await p.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(ok))));
            const view=await p.evaluate(()=>{
              const main=document.querySelector('main')||document.body;
              return {overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),lang:main.lang||document.documentElement.lang,
                workArea:main.innerText.trim().length>20,visibleControls:[...main.querySelectorAll('input,select,button,a[href]')].filter(n=>n.getClientRects().length).length};
            });row.measurements.push({width,...view});
          }
          await p.keyboard.press('Tab');row.keyboardTarget=await p.evaluate(()=>document.activeElement!==document.body&&!!document.activeElement?.getClientRects().length);
          row.serviceReads=counts(events);
        }catch(e){row.blocker=errorName(e);}
        row.finished=now();
        const old=result.rows.find(r=>r.screen===id&&r.language===lang);
        if(repair&&old)(result.priorRouteOutcomes||=[]).push(old);
        result.rows=result.rows.filter(r=>r.screen!==id||r.language!==lang);result.rows.push(row);write(file,result);
      }
    }catch(e){
      for(const id of ids)if(!result.rows.some(r=>r.screen===id&&r.language===lang))result.rows.push({screen:id,card:group.card,language:lang,blocker:'sign-in '+errorName(e)});
      write(file,result);
    }finally{await ctx.close();}
  }
}
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});const tasks=[...groups.values()];let n=0;
  try{async function worker(){while(n<tasks.length)await runGroup(b,tasks[n++]);}await Promise.all([worker(),worker()]);}
  finally{await b.close();result.finished=now();write(file,result);}
})().catch(e=>{console.error(errorName(e));process.exitCode=1;});
