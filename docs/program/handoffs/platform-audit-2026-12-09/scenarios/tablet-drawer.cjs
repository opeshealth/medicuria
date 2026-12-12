const {base,chromium,coverage,screens,login,write,now,errorName}=require('./browser-common.cjs');
const out={started:now(),origin:base,screen:'M05-S01',card:'doctor',rows:[]};
(async()=>{
 const b=await chromium.launch({channel:'chrome',headless:true}),ctx=await b.newContext(),p=await ctx.newPage();p.setDefaultTimeout(8500);
 try{
  await login(p,coverage.demoCards.find(c=>c.id===out.card));
  for(const lang of ['en','fr'])for(const width of [768,1024]){
   const r={language:lang,width,started:now()};out.rows.push(r);
   try{
    await p.setViewportSize({width,height:900});const url=new URL(screens.get(out.screen).navigationHrefToVerify,base);url.searchParams.set('lang',lang);
    await p.goto(url.href,{waitUntil:'domcontentloaded'});await p.waitForLoadState('networkidle',{timeout:4500}).catch(()=>{});
    const menu=p.locator('header button[aria-controls="app-sidebar"]').first(),drawer=p.locator('#app-sidebar');r.menuVisible=await menu.isVisible();
    if(!r.menuVisible)continue;
    await menu.focus();await p.keyboard.press('Enter');
    await p.waitForFunction(()=>document.querySelector('header button[aria-controls="app-sidebar"]')?.getAttribute('aria-expanded')==='true',{},{timeout:2500}).catch(()=>{});
    r.open=await menu.getAttribute('aria-expanded')==='true';
    r.modal=await drawer.evaluate(el=>el.matches('[aria-modal=true]')||!!el.closest('[aria-modal=true]'));
    const links=drawer.getByRole('link').filter({visible:true});r.visibleLinks=await links.count();if(!r.open||!r.visibleLinks)continue;
    await links.last().focus();await p.keyboard.press('Tab');
    r.forwardInside=await drawer.evaluate(el=>el.contains(document.activeElement));r.nextFocusElement=await p.evaluate(()=>document.activeElement?.tagName);r.wrapToFirst=await links.first().evaluate(el=>el===document.activeElement);
    await links.first().focus();await p.keyboard.press('Shift+Tab');r.backwardInside=await drawer.evaluate(el=>el.contains(document.activeElement));
    r.drawerStillOpen=await menu.getAttribute('aria-expanded')==='true';
    await p.keyboard.press('Escape');r.escapeCloses=await menu.getAttribute('aria-expanded')==='false';
   }catch(e){r.blocker=errorName(e);}
   finally{r.finished=now();write('tablet-drawer.json',out);}
  }
 }catch(e){out.blocker=errorName(e);}
 finally{out.finished=now();write('tablet-drawer.json',out);await b.close();}
})().catch(()=>process.exitCode=1);
