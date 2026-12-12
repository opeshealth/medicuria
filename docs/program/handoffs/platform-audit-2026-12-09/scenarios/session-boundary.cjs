const {chromium,base,coverage,screens,spec,write,now,login,errorName}=require('./browser-common.cjs');
const out={started:now(),origin:base,rows:[]};
const output='session-boundary.json';
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});const ctx=await b.newContext();const p=await ctx.newPage();p.setDefaultTimeout(16000);
  try{
    const card=coverage.demoCards.find(c=>c.id==='receptionist');
    await login(p,card);out.signedIn=true;
    p.on('response',r=>{const u=new URL(r.url());if(u.origin===base&&u.pathname.endsWith('/logout'))(out.logoutResponses||=[]).push(r.status());});
    await p.goto(base+screens.get('G-S07').navigationHrefToVerify,{waitUntil:'domcontentloaded'});
    await p.getByText(/This screen is locked/i).first().waitFor({timeout:7000}).catch(()=>{});
    await p.getByText('You are signed out.',{exact:true}).waitFor({timeout:15000});
    await p.goto(base+card.home,{waitUntil:'domcontentloaded'});
    await p.waitForURL(u=>u.pathname==='/login',{timeout:5000}).catch(()=>{});
    out.revisitHome=new URL(p.url()).pathname==='/login';
    if(!out.revisitHome||!out.logoutResponses?.some(v=>v>=200&&v<400))throw Error('logout-unconfirmed');
    // All addresses come from the published register. Only redirect/denial metadata is recorded.
    for(const screen of spec.screen_contracts){
      const url=new URL(screens.get(screen.id).navigationHrefToVerify,base);
      const row={id:screen.id,started:now()};
      try{
        const res=await p.goto(url.href,{waitUntil:'domcontentloaded',timeout:15000});row.status=res?.status();
        if(new URL(p.url()).pathname===url.pathname)await p.waitForURL(u=>u.pathname!==url.pathname,{timeout:1000}).catch(()=>{});
        const actual=new URL(p.url());
        row.reachedSignIn=['/login','/portal/login','/patient/login','/portal/patient/login'].includes(actual.pathname)||actual.pathname.includes('/auth/');
        row.refused=[401,403].includes(row.status);row.originalPathReturned=actual.pathname===url.pathname;
      }catch(e){row.blocker=errorName(e);}row.finished=now();out.rows.push(row);if(out.rows.length%12===0)write(output,out);
    }
    await login(p,card);out.reauthenticatedAtHome=true;
  }catch(e){out.blocker=e.message==='logout-unconfirmed'?e.message:errorName(e);}
  finally{out.finished=now();write(output,out);await ctx.close();await b.close();}
})().catch(e=>{console.error(errorName(e));process.exitCode=1;});
