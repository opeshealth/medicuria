const {base,folder,path,fs,chromium,coverage,screens,read,write,now,login,errorName,serviceEvent,counts}=require('./browser-common.cjs');
const name='account-recheck.json';
const out=fs.existsSync(path.join(folder,name))?read(path.join(folder,name)):{origin:base,started:now(),rows:[]};
const byCard=new Map(coverage.demoCards.map(c=>[c.id,c]));
const tasks=read(path.join(folder,'account-workflows.json')).rows.map(row=>({card:row.card,tasks:row.tasks.filter(t=>!t.atTask&&!out.rows.some(r=>r.card===row.card&&r.screen===t.screen&&r.atTask))})).filter(g=>g.tasks.length);
tasks.sort((a,b)=>Number(b.tasks.some(x=>x.module!=='SHARED'))-Number(a.tasks.some(x=>x.module!=='SHARED')));
async function observe(b,g){
 const ctx=await b.newContext({viewport:{width:1440,height:950}}),p=await ctx.newPage();p.setDefaultTimeout(9000);p.setDefaultNavigationTimeout(17000);
 let events=[];p.on('response',res=>{const ev=serviceEvent(res);if(ev)events.push(ev);});
 try{
  await login(p,byCard.get(g.card));
  for(const item of g.tasks){
   const r={card:g.card,screen:item.screen,module:item.module,entry:'registered task address in a fresh card session',started:now()};
   try{
    const u=new URL(screens.get(item.screen).navigationHrefToVerify,base);events=[];
    const res=await p.goto(u.href,{waitUntil:'domcontentloaded'});await p.waitForTimeout(700);
    r.documentStatus=res?.status();r.atTask=new URL(p.url()).pathname===u.pathname;r.reads=counts(events);
    const work=p.locator('main').last();r.hasWorkArea=await work.isVisible();
    if(r.atTask&&r.hasWorkArea){
     const ctl=work.getByRole('button',{name:/^(Refresh|Refresh list|Refresh queue|Refresh worklist|Search)$/}).filter({visible:true}).first();
     if(await ctl.count()&&await ctl.isEnabled()){
      const label=(await ctl.getAttribute('aria-label')||await ctl.innerText()).trim();
      events=[];await ctl.click({timeout:3000});await p.waitForTimeout(550);r.interaction={control:label,responses:counts(events)};
     }
     r.controls=await work.evaluate(n=>({enabled:n.querySelectorAll('button:not([disabled])').length,disabled:n.querySelectorAll('button[disabled]').length}));
    }
   }catch(e){r.blocker=errorName(e);}
   finally{r.finished=now();out.rows=out.rows.filter(w=>w.card!==r.card||w.screen!==r.screen);out.rows.push(r);write(name,out);}
  }
 }catch(e){
  for(const t of g.tasks)if(!out.rows.some(r=>r.card===g.card&&r.screen===t.screen))out.rows.push({card:g.card,screen:t.screen,module:t.module,blocker:'sign-in '+errorName(e),finished:now()});
  write(name,out);
 }finally{await ctx.close();}
}
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});let n=0;
 try{async function work(){while(n<tasks.length)await observe(b,tasks[n++]);}await Promise.all([work(),work(),work()]);}
 finally{await b.close();out.finished=now();write(name,out);}
})().catch(()=>process.exitCode=1);
