const {chromium,base,coverage,screens,write,now,serviceEvent,counts}=require('./browser-common.cjs');
const out={started:now(),context:'fresh browser with no patient or staff sign-in',rows:[]};
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});try{
  const ctx=await b.newContext(),p=await ctx.newPage();let events=[];
  p.on('response',r=>{const e=serviceEvent(r);if(e)events.push(e);});
  for(const s of coverage.screens.filter(x=>x.module==='M18')){
    events=[];const r=await p.goto(base+s.navigationHrefToVerify,{waitUntil:'domcontentloaded'});await p.waitForTimeout(1700);
    const row={id:s.id,when:now(),addressReturned:new URL(p.url()).pathname===new URL(s.navigationHrefToVerify,base).pathname,status:r?.status(),
      ownerResponses:counts(events),signInLink:await p.getByRole('link',{name:/sign in|log in|connecter/i}).count()>0,
      sessionNotice:await p.getByText(/sign in to|not signed in|sign in again|your session has|session expired|connectez-vous|session a expiré/i).count()>0};
    out.rows.push(row);write('portal-boundary.json',out);
  }await ctx.close();
}finally{await b.close();out.finished=now();write('portal-boundary.json',out);}})().catch(()=>{process.exitCode=1;});
