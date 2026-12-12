const {fs,path,folder,base,coverage,read}=require('./browser-common.cjs');
const rows=read(path.join(folder,'../evidence/account-permissions.json')).demoAccountRows;
const prefix={operations:/^m(?:21|22|23|25|27|29|31|37):[a-z_]{2,40}$/,hr:/^m24:[a-z_]{2,40}$/,nutrition:/^m26:[a-z_]{2,40}$/};
const names=new Set(rows.flatMap(c=>[...c.sourceDeclaredRows.flatMap(r=>r.capabilitiesListed),...c.conditionalPilotOverlay.flatMap(r=>r.conditionalCapabilities)]));
const questions=Object.fromEntries(Object.entries(prefix).map(([svc,re])=>[svc,[...names].filter(x=>re.test(x)).sort()]));
async function ask(p,card){
  if(card.portal)return {patientPortal:true,reason:'Staff presentation capability services do not apply to a patient login.'};
  const result={};
  for(const [service,all] of Object.entries(questions)){
    const record={granted:[],withheld:[],unknown:[],statuses:[]};result[service]=record;
    for(let offset=0;offset<all.length;offset+=40){
      const group=all.slice(offset,offset+40);
      const data=await p.evaluate(async({service,group})=>{
        try{
          const url=new URL('/api/'+service+'/capabilities',location.origin);url.searchParams.set('p',group.join(','));
          const r=await fetch(url,{credentials:'same-origin',cache:'no-store'});const obj=await r.json().catch(()=>null);
          return {status:r.status,held:Array.isArray(obj?.granted)?group.filter(x=>obj.granted.includes(x)):null};
        }catch{return {status:null,held:null};}
      },{service,group});
      record.statuses.push(data.status);
      if(data.status===200&&Array.isArray(data.held)){record.granted.push(...data.held);record.withheld.push(...group.filter(x=>!data.held.includes(x)));}
      else record.unknown.push(...group);
    }
  }
  return result;
}
async function measureHome(page,card){
  const rows=[];
  for(const lang of ['en','fr']){
    const url=new URL(card.home,base);url.searchParams.set('lang',lang);
    await page.goto(url.href,{waitUntil:'domcontentloaded'});await page.waitForTimeout(600);
    for(const width of [320,390,768,1024,1440,1920]){
      await page.setViewportSize({width,height:900});await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(ok)));
      const m=await page.evaluate(()=>{const main=document.querySelector('main')||document.body;return {overflow:Math.max(0,document.documentElement.scrollWidth-innerWidth),lang:main.lang||document.documentElement.lang,workArea:main.innerText.trim().length>20};});
      rows.push({width,requested:lang,...m});
    }
    await page.keyboard.press('Tab');rows.at(-1).keyboardFocused=await page.evaluate(()=>document.activeElement!==document.body&&!!document.activeElement?.getClientRects().length);
  }
  await page.setViewportSize({width:1440,height:900});await page.goto(base+card.home+'?lang=en',{waitUntil:'domcontentloaded'});
  return rows;
}
module.exports={ask,measureHome,questions};
