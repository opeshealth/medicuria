const {fs,path,chromium,folder,coverage,read,write,base,now,screens,screenAt,login,errorName}=require('./browser-common.cjs');
const os=require('node:os');
const file='workflow-round-screens.json';
const out=fs.existsSync(path.join(folder,file))?read(path.join(folder,file)):{started:now(),origin:base,rows:[]};
const groups=new Map();
for(const s of read(path.join(folder,'primary-controls.json')).rows){
 if(out.rows.some(r=>r.screen===s.screen&&r.finished&&!r.error&&(!process.argv.includes('--settled')||r.settledAttempt)))continue;
 const k=s.card+(s.screen==='G-S07'?'-lock':'');
 if(!groups.has(k))groups.set(k,{card:s.card,items:[]});
 groups.get(k).items.push(s.screen);
}
// Match only conventional English application control names, never clinical content or record values.
const english=['Search','Refresh','Cancel','Retry','Next page','Previous page','Save changes','Load encounter','Select patient','Apply filters','Clear filters','View details','Open encounter','Start draft','Save draft','Sign out','Back to work','New visit','Register patient','Print receipt','Add item','Search patients','Select a patient','Open the visit','Create encounter','Refresh list','Go back','Show history'];
async function inspect(p,id){
 return p.evaluate(({id,english})=>{
   const visible=e=>!!e.getClientRects().length&&getComputedStyle(e).visibility!=='hidden';
   const scope=[...document.querySelectorAll('[data-real-screen-id],section[data-screen-id]')].find(e=>(e.dataset.realScreenId||e.dataset.screenId)===id&&visible(e))||[...document.querySelectorAll('main')].filter(visible).at(-1);
   const viewport=innerWidth;
   if(!scope)return {viewport,zoom:devicePixelRatio};
   const controls=[...scope.querySelectorAll('button,a[href],[role=button],input[type=submit]')].filter(visible);
   const label=e=>(e.getAttribute('aria-label')||e.innerText||(e.type==='submit'?e.value:'')||'').trim().replace(/\s+/g,' ');
   const fr=e=>/^fr(-|$)/i.test(e.closest('[lang]')?.lang||document.documentElement.lang);
   return {zoom:devicePixelRatio,viewport,lang:scope.closest('[lang]')?.lang||document.documentElement.lang,work:scope.innerText.trim().length>15,
     scroll:Math.max(document.body.scrollWidth,document.documentElement.scrollWidth)-viewport,
     untranslated:[...new Set(controls.filter(e=>fr(e)&&english.includes(label(e))).map(label))],controls:controls.length};
 },{id,english});
}
async function group({card,items}){
 const profile=fs.mkdtempSync(path.join(os.tmpdir(),'medicuria-reflow-'));fs.mkdirSync(path.join(profile,'Default'));
 fs.writeFileSync(path.join(profile,'Default','Preferences'),JSON.stringify({partition:{default_zoom_level:{x:Math.log(4)/Math.log(1.2)}}}));
 let ctx;
 try{
 ctx=await chromium.launchPersistentContext(profile,{channel:'chrome',headless:true,locale:'fr-FR',viewport:null,args:['--window-size=1440,1000']});
 const p=ctx.pages()[0];p.setDefaultTimeout(7000);p.setDefaultNavigationTimeout(18000);
 if(card!=='public'){
 const cdp=await ctx.newCDPSession(p);const {windowId}=await cdp.send('Browser.getWindowForTarget');
 await cdp.send('Browser.setWindowBounds',{windowId,bounds:{width:4200,height:1600}});await login(p,coverage.demoCards.find(c=>c.id===card));
 await cdp.send('Browser.setWindowBounds',{windowId,bounds:{width:1440,height:1000}});
 }
 for(const id of items){
 const row={card,screen:id,started:now(),settledAttempt:process.argv.includes('--settled')};try{
 const u=new URL(screens.get(id).navigationHrefToVerify,base);u.searchParams.set('lang','fr');
 await p.goto(u.href,{waitUntil:'domcontentloaded'});await p.waitForTimeout(550);
 if(row.settledAttempt){
 await p.waitForLoadState('networkidle',{timeout:3800}).catch(()=>{});
 await p.waitForFunction(()=>{const m=document.querySelector('main');return m&&!Array.from(m.querySelectorAll('*')).some(e=>e.getClientRects().length&&Array.from(e.attributes).some(a=>/^data-.*(?:status|state)$/.test(a.name)&&a.value==='loading'));},{},{timeout:4500}).catch(()=>{});
 }
 let observed=await inspect(p,id);
 if(!observed.lang?.startsWith('fr')){
 const b=p.locator('header').getByRole('button',{name:/^FR[, ]/}).filter({visible:true}).first();
 if(await b.count()){await b.click();await p.waitForTimeout(300);observed=await inspect(p,id);}
 }
 row.atTask=new URL(p.url()).pathname===u.pathname;row.first=observed;
 if(row.atTask&&observed.work&&(observed.untranslated?.length||observed.scroll>2)){
   await p.waitForTimeout(650);row.confirmed=await inspect(p,id);
 }
 // Exercise an offered read-only detail, filter or tab through this account's visible controls.
 const work=p.locator('main').filter({visible:true}).last();
 const buttons=work.getByRole('button',{name:/^(Actualiser|Rechercher|Afficher les filtres|Masquer les filtres|Effacer les filtres|Afficher l.historique|Réessayer|Refresh|Clear filters|Show history|Retry)$/i}).filter({visible:true});
 const tab=work.getByRole('tab',{selected:false}).filter({visible:true});
 const control=await tab.count()?tab.first():buttons.first();
 if(row.atTask&&await control.count()&&await control.isEnabled()){
  const isTab=await control.getAttribute('role')==='tab';
  const target=isTab?await control.elementHandle():null;row.interaction={kind:isTab?'select a different worklist tab':'use a visible read control'};
  const replies=[];const collect=r=>{const u=new URL(r.url());if(u.origin===base&&u.pathname.startsWith('/api/')&&!u.pathname.includes('/auth/')&&r.request().method()==='GET')replies.push(r.status());};
  p.on('response',collect);await control.click({timeout:3500});await p.waitForTimeout(400);p.off('response',collect);
  row.interaction.clicked=true;row.interaction.atTask=new URL(p.url()).pathname===u.pathname;row.interaction.readStatuses=replies;
  if(target)row.interaction.tabSelected=await target.getAttribute('aria-selected').catch(()=>null);
 }
 }catch(e){row.error=errorName(e);}row.finished=now();const old=out.rows.find(x=>x.screen===id);if(old)(out.previousAttempts||=[]).push(old);out.rows=out.rows.filter(x=>x.screen!==id);out.rows.push(row);write(file,out);
 }
 }catch(e){for(const id of items)if(!out.rows.some(x=>x.screen===id))out.rows.push({card,screen:id,error:'session '+errorName(e),finished:now()});write(file,out);}
 finally{if(ctx)await ctx.close();const target=path.resolve(profile);if(path.dirname(target)===path.resolve(os.tmpdir())&&path.basename(target).startsWith('medicuria-reflow-'))fs.rmSync(target,{recursive:true,force:true,maxRetries:3});}
}
(async()=>{for(const g of groups.values())await group(g);out.finished=now();write(file,out);})().catch(e=>{console.error(errorName(e));process.exitCode=1;});
