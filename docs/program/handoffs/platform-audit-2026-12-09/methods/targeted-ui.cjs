// Recheck observed UI errors after hydration on both viewport sizes. Record only non-identifying results.
const fs=require('node:fs'),path=require('node:path');
const {chromium}=require(process.env.PLAYWRIGHT_CORE_PATH||'playwright-core');
const dir=path.join(__dirname,'../evidence'), base='https://medicuria.hospital:13443';
const all=JSON.parse(fs.readFileSync(path.join(dir,'demo-screens.json'))).rows;
const errorOnly=process.argv.includes('--errors');
const filename=errorOnly?'service-read-errors.json':'targeted-ui.json';
const samples=errorOnly?['M33-S07','M18-S01']:['M11-S02','M15-S06','M28-S24','M33-S07','M39-S05','M19-S06','M18-S01'];
const out={started:new Date().toISOString(),rows:[],publicHeaders:{}};
const allowedCodes=new Set(['m33_unavailable','m33_not_configured','grant_admin_unavailable','grant_admin_not_configured','identity_not_configured','operations_identity_unavailable','portal_database_unavailable','portal_not_configured','portal_oidc_not_configured','portal_unavailable','portal_service_unavailable','consent_unverified_unavailable','billing_unavailable','cell_fence_unavailable','upstream_unavailable','service_unavailable']);
for(const value of ['invalid_response','payload_too_large','portal_jwt_decoder_missing','portal_error','portal_upstream_unavailable','queue_status_unavailable','relationship_not_configured','response_too_large','scope_not_configured','service_not_configured','slots_unavailable','team_not_configured','token_missing','unavailable'])allowedCodes.add(value);
if(errorOnly)out.recognizedErrors=[];
async function run(){
 const b=await chromium.launch({channel:'chrome',headless:true});
 try{
 for(const id of samples) {
  const screen=all.find(r=>r.id===id),ctx=await b.newContext({viewport:{width:1440,height:900},locale:'en-US'}),p=await ctx.newPage();
  try{
   const login=await p.goto(base+'/login',{waitUntil:'networkidle'});
   if(!Object.keys(out.publicHeaders).length){const headers=login.headers();for(const k of ['cache-control','content-security-policy','x-frame-options','strict-transport-security','referrer-policy','x-content-type-options','permissions-policy'])out.publicHeaders[k]=headers[k]||null;}
   await p.locator('input[type=search]').fill(screen.card);
   await p.locator('[data-demo-role="'+screen.card+'"]').click({timeout:8000});
   await p.waitForURL(u=>u.origin===base&&/^\/(portal|workforce|patient|platform)(\/|$)/.test(u.pathname),{timeout:20000});
   let metrics=null;
   await ctx.route('**/*',route=>['GET','HEAD','OPTIONS'].includes(route.request().method())?route.continue():route.abort());
   p.on('response',async resp=>{
    const u=new URL(resp.url());if(!metrics||u.origin!==base||!u.pathname.startsWith('/api/'))return;
    const area='/api/'+u.pathname.split('/')[2],value=area+' HTTP '+resp.status();
    metrics[value]=(metrics[value]||0)+1;
    if(errorOnly&&resp.status()===503&&['/api/m33','/api/m18'].includes(area)){
      try{const body=await resp.json();const code=typeof body.error==='string'?body.error:body.error?.code||body.code;out.recognizedErrors.push({id,service:area,code:allowedCodes.has(code)?code:'other-error'});}catch{out.recognizedErrors.push({id,service:area,code:'non-json-error'});}
    }
   });
   for(const [lang,width] of [['en',1440],['fr',390]]){
    await p.setViewportSize({width,height:width===390?844:900});
    metrics={};const start=Date.now(),url=new URL(screen.href,base);url.searchParams.set('lang',lang);
    const link=p.locator('a').filter({visible:true});
    const matching=await link.evaluateAll((nodes,pathname)=>nodes.findIndex(a=>new URL(a.href).pathname===pathname),url.pathname);
    let mode='direct';
    if(lang==='en'&&matching>=0){mode='visible-link';await link.nth(matching).click({timeout:4000});}else{await p.goto(url.href,{waitUntil:'domcontentloaded',timeout:20000});}
    await p.waitForTimeout(4500);
    const view=await p.evaluate(()=>{
      const text=(document.querySelector('main')||document.body).innerText;
      return {hasContent:text.trim().length>=20,overflow:document.documentElement.scrollWidth>innerWidth+2,documentLanguage:document.documentElement.lang||null,mainLanguage:document.querySelector('main')?.lang||null,mainControls:(document.querySelector('main')||document.body).querySelectorAll('button,select,input,a[href]').length};
    });
    out.rows.push({id,card:screen.card,requestedLanguage:lang,width,mode,expectedPath:new URL(p.url()).pathname===url.pathname,...view,apiStatus:metrics,elapsedIncludingObservationMs:Date.now()-start});
   }
  }catch(e){out.rows.push({id,error:e.name});}finally{await ctx.close();fs.writeFileSync(path.join(dir,filename),JSON.stringify(out,null,2)+'\n');}
 }
 }finally{await b.close();out.finished=new Date().toISOString();fs.writeFileSync(path.join(dir,filename),JSON.stringify(out,null,2)+'\n');}
}
run().catch(e=>{console.error(e.name);process.exitCode=1;});
