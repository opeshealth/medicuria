const {chromium,base,coverage,path,folder,read,write,now,login,errorName,serviceEvent,counts}=require('./browser-common.cjs');
const pages=read(path.join(folder,'../evidence/programme-ui.json')).pages;
const cards=coverage.demoCards.filter(c=>c.id.startsWith('programmes-'));
const out={started:now(),origin:base,rows:[]};
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
  for(const c of cards){
   const ctx=await b.newContext(),p=await ctx.newPage();p.setDefaultTimeout(12000);
   const r={card:c.id,started:now(),tasks:[]};out.rows.push(r);
   try{
    await login(p,c);r.signedIn=true;
    const targets=await p.locator('a[href]').evaluateAll(ls=>[...new Set(ls.filter(l=>l.getClientRects().length).map(l=>new URL(l.href).pathname))]);
    r.homeProgrammeLinks=pages.filter(q=>targets.includes(q.route)).map(q=>q.id);
    const prefix=c.id.includes('coverage')?'UHC':c.id.includes('finance')?'FIN':c.id.includes('surveillance')?'SUR':'X';
    const target=pages.find(q=>r.homeProgrammeLinks.includes(q.id)&&q.id.startsWith(prefix+'-'))||pages.find(q=>q.id.startsWith(prefix+'-'));
    if(target){
     let rx=[];p.on('response',res=>{const event=serviceEvent(res);if(event)rx.push(event);});
     const href=new URL(target.route,base);
     const response=await p.goto(href.href,{waitUntil:'domcontentloaded'});await p.waitForTimeout(1250);
     const status=response?.status();r.tasks.push({id:target.id,registeredTask:target.route,homeLink:r.homeProgrammeLinks.includes(target.id),atTask:new URL(p.url()).pathname===href.pathname,documentStatus:status,reads:counts(rx)});
    }
   }catch(e){r.blocker=errorName(e);}
   finally{r.finished=now();await ctx.close();write('programme-accounts.json',out);}
  }
 }finally{out.finished=now();write('programme-accounts.json',out);await b.close();}
})().catch(()=>process.exitCode=1);
