const {fs,path,chromium,folder,coverage,read,write,base,now,screens,login,errorName}=require('./browser-common.cjs');
const file='workflow-round-control-size.json',out=fs.existsSync(path.join(folder,file))?read(path.join(folder,file)):{origin:base,started:now(),rows:[]};
const groups=new Map(coverage.demoCards.map(c=>[c.id,{card:c,targets:[{id:c.id,type:'account',url:c.home}]}]));groups.set('public',{card:{id:'public'},targets:[]});
for(const r of read(path.join(folder,'primary-controls.json')).rows){const g=groups.get(r.card);if(g)g.targets.push({type:'screen',id:r.screen,url:screens.get(r.screen).navigationHrefToVerify});}
const done=new Set(out.rows.filter(r=>r.completed&&r.atTarget&&r.measurements.length===2).map(r=>r.type+r.id));
async function readSize(p,id,type,width){
 const measure=()=>p.evaluate(({id,type,width})=>{
 const visible=e=>{const s=getComputedStyle(e),b=e.getBoundingClientRect();return b.width>0&&b.height>0&&s.visibility==='visible'&&s.display!=='none'&&s.pointerEvents!=='none';};
 const exact=[...document.querySelectorAll('[data-real-screen-id],section[data-screen-id]')].find(e=>(e.dataset.realScreenId||e.dataset.screenId)===id&&visible(e));
 const scope=exact||[...document.querySelectorAll('main')].filter(visible).at(-1);
 if(!scope)return {stableViewport:innerWidth===width,eligible:0};
 const buttons=[...scope.querySelectorAll('button')].filter(e=>visible(e)&&!e.disabled&&!e.closest('nav,aside,[role=navigation],label')&&!e.matches('[role=tab]')&&!e.closest('td')&&!e.matches('[aria-hidden=true]')&&e.textContent.trim().length>1);
 const min=width<600?48:44;const candidates=buttons.map((e,i)=>({e,i,b:e.getBoundingClientRect()})).filter(x=>x.b.width<min-1||x.b.height<min-1);
 for(const {e,i} of candidates){
 e.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});const b=e.getBoundingClientRect(),cx=b.x+b.width/2,cy=b.y+b.height/2;
 if(b.x<0||b.right>innerWidth||b.y<0||b.bottom>innerHeight||!e.contains(document.elementFromPoint(cx,cy)))continue;
 const axis=b.height<min-1?'height':'width';const occupied=(d)=>{const el=document.elementFromPoint(axis==='width'?cx+d:cx,axis==='height'?cy+d:cy);return !!el&&e.contains(el);};
 // Sample a one-dimensional hit area through the centre, including any pseudo-element extension.
 let leading=0,trailing=0;while(leading<min&&occupied(-leading-1))leading++;while(trailing<min&&occupied(trailing+1))trailing++;
 const span=leading+trailing+1;if(span>=min-1)continue;
 const words=['Refresh','Search','Save','Cancel','Retry','Register patient','Open the visit','Start assessment','Record arrival','Apply filters','Back','Continue','Edit','View','Clear','Details','Sign in','Clear filters','Find a role','Update','Save changes','Reassess','Reset','Show filters','Save draft','Next','Search patients','New visit'];
 const label=e.innerText.trim();return {stableViewport:innerWidth===width,scope:exact?'registered work area':'main content',eligible:buttons.length,small:{buttonOrdinal:i+1,label:words.includes(label)?label:null,width:Math.round(b.width*10)/10,height:Math.round(b.height*10)/10,axis,hitSpan:span,required:min}};
 }
 return {stableViewport:innerWidth===width,scope:exact?'registered work area':'main content',eligible:buttons.length};
 },{id,type,width});
 const first=await measure();if(!first.small)return {first};
 await p.waitForTimeout(450);const second=await measure();return {first,second,confirmed:!!second.small&&first.stableViewport&&second.stableViewport&&first.small.axis===second.small.axis&&first.small.buttonOrdinal===second.small.buttonOrdinal&&Math.abs(first.small.hitSpan-second.small.hitSpan)<=1};
}
async function measureGroup(p,g){
 const needs=g.targets.filter(q=>!done.has(q.type+q.id));if(!needs.length)return;
 for(const what of needs){const r={id:what.id,type:what.type,card:g.card.id,started:now(),measurements:[]};
 try{await p.setViewportSize({width:1440,height:950});const url=new URL(what.url,base);if(new URL(p.url()).pathname!==url.pathname)await p.goto(url.href,{waitUntil:'domcontentloaded',timeout:28000});
 await p.waitForLoadState('networkidle',{timeout:3300}).catch(()=>{});r.atTarget=new URL(p.url()).pathname===url.pathname;
 if(r.atTarget){for(const width of [1440,390]){await p.setViewportSize({width,height:950});await p.waitForTimeout(250);r.measurements.push({width,...await readSize(p,what.id,what.type,width)});}}
 r.completed=r.atTarget&&r.measurements.length===2;if(r.completed)done.add(r.type+r.id);
 }catch(e){r.error=errorName(e);}r.finished=now();const old=out.rows.find(x=>x.type===r.type&&x.id===r.id);if(old)(out.prior||=[]).push(old);out.rows=out.rows.filter(x=>x.type!==r.type||x.id!==r.id);out.rows.push(r);write(file,out);}
}
async function one(b,g){
 const needs=g.targets.filter(q=>!done.has(q.type+q.id));if(!needs.length)return;
 const c=await b.newContext({viewport:{width:1440,height:950},locale:'en-US'});const p=await c.newPage();p.setDefaultTimeout(15000);
 try{if(g.card.id!=='public')await login(p,g.card);await measureGroup(p,g);}
 catch(e){for(const t of needs)if(!out.rows.some(x=>x.type===t.type&&x.id===t.id))out.rows.push({type:t.type,id:t.id,card:g.card.id,error:'login '+errorName(e),finished:now()});write(file,out);}
 finally{await c.close();}
}
module.exports.sampleAccount=async(p,id)=>{const group=groups.get(id);if(group)await measureGroup(p,group);};
if(require.main===module)(async()=>{const b=await chromium.launch({channel:'chrome'});try{for(const g of [...groups.values()].sort((a,b)=>b.targets.length-a.targets.length))await one(b,g);}finally{await b.close();out.finished=now();write(file,out);}})().catch(e=>{console.error(errorName(e));process.exitCode=1;});
