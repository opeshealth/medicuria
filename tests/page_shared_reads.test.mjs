// What every page asks for, counted (owner, 22 December 2026: the system is slow). Synthetic values only.
import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";
import {existsSync,readFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {readFacilityTriageQueue} from "../apps/web/lib/clinical-cell.mjs";
import {claimsWithKeptKeys} from "../apps/web/lib/issuer-keys.mjs";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=p=>readFileSync(path.join(root,p),"utf8").replace(/\r\n/g,"\n");
const tick=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});

// ------------------------------------------------------------------ one clinical read through the web server
const ISSUER="https://issuer.hospital.internal",CELL="https://cell.hospital.internal";
const env={MEDICURIA_OPS_OIDC_ISSUER:ISSUER,MEDICURIA_OPS_OIDC_CLIENT_ID:"web",MEDICURIA_OPS_OIDC_CLIENT_SECRET:"x".repeat(32),MEDICURIA_CLINICAL_OIDC_AUDIENCE:"aud-clinical",MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS:"43200",
 MEDICURIA_WEB_PUBLIC_ORIGIN:"https://web.hospital.internal",MEDICURIA_TRUSTED_CELL_ORIGIN:CELL};
const who={actorId:"11111111-1111-4111-8111-111111111111",tenantId:"22222222-2222-4222-8222-222222222222",facilityId:"33333333-3333-4333-8333-333333333333"};
// The service token as the sign-in service makes it: readable auth_time, so the exchange may be kept (service-token-exchange.mjs).
const claim=x=>Buffer.from(JSON.stringify(x)).toString("base64url"),serviceToken=()=>[claim({alg:"RS256"}),claim({auth_time:Math.floor(Date.now()/1000),exp:Math.floor(Date.now()/1000)+900}),"c".repeat(40)].join(".");
function cell(){
 const state={calls:[],session:()=>json({...who,capabilities:["triage:read","patient:view"]}),facility:()=>json({facilityId:who.facilityId,revision:1}),discovery:()=>json({issuer:ISSUER,token_endpoint:ISSUER+"/token"}),sessionWaitsFor:null};
 state.fetcher=async url=>{
  const u=String(url),name=u.endsWith("openid-configuration")?"discovery":u.endsWith("/token")?"token":u.endsWith("/security/session")?"session":u.endsWith("/facility/context")?"facility":"list";
  state.calls.push(name);
  if(name==="discovery")return state.discovery();
  if(name==="token")return json({access_token:serviceToken(),issued_token_type:"urn:ietf:params:oauth:token-type:access_token",token_type:"Bearer",expires_in:900});
  if(name==="session"){if(state.sessionWaitsFor)await state.sessionWaitsFor;return state.session();}
  if(name==="facility"){state.facilityAsked?.();return state.facility();}
  return json({items:[],truncated:false});
 };
 state.list=async()=>{state.calls.length=0;const r=await readFacilityTriageQueue(new Request("https://web.hospital.internal/x?view=FACILITY_QUEUE",{headers:{cookie:"__Host-synq_ops_access="+"s".repeat(100)}}),{env,fetcher:state.fetcher});return r.status;};
 return state;
}
test("a clinical list: the issuer is asked once, the person and the facility on every call and at the same time",async()=>{
 const c=cell();
 const first=await c.list();assert.notEqual(first,401);assert.notEqual(first,503);
 assert.deepEqual(c.calls,["discovery","token","facility","session","list"]);
 await c.list();
 assert.deepEqual(c.calls,["facility","session","list"],"no more discovery or exchange; the rights are read again");
 // The facility read starts before the session answered: this would wait forever if they still followed each other.
 c.sessionWaitsFor=new Promise(r=>{c.facilityAsked=r;});
 await Promise.race([c.list(),tick(2000).then(()=>assert.fail("one after the other"))]);
});
test("a suspended account, a withdrawn right and another facility stop the very next call",async()=>{
 const c=cell(),good=c.session;await c.list();
 c.session=()=>json({},401);assert.equal(await c.list(),401);assert.ok(!c.calls.includes("list"),"suspended");
 c.session=()=>json({...who,capabilities:["patient:view"]});assert.equal(await c.list(),404);assert.ok(!c.calls.includes("list"),"right withdrawn");
 c.session=good;c.facility=()=>json({facilityId:who.actorId,revision:1});assert.equal(await c.list(),404);assert.ok(!c.calls.includes("list"),"facility does not match");
 c.facility=()=>json({},503);assert.equal(await c.list(),503);assert.ok(!c.calls.includes("list"));
});
test("a failed discovery refuses and is not remembered",async()=>{
 const c=cell(),good=c.discovery;
 c.discovery=()=>json({},503);assert.equal(await c.list(),503,"slow is not signed out");
 c.discovery=good;const s=await c.list();assert.notEqual(s,401);assert.ok(c.calls.includes("list"));
});

// ------------------------------------------------------------------ the screen lock's check of who is asking
const pair=()=>generateKeyPairSync("rsa",{modulusLength:2048});
const b64=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
const token=(key,kid,claims={})=>{const head=b64({alg:"RS256",kid})+"."+b64({iss:ISSUER,aud:"web",sub:"synthetic-1",exp:Math.floor(Date.now()/1000)+600,...claims});return head+"."+sign("RSA-SHA256",Buffer.from(head),key).toString("base64url");};
const jwk=(key,kid)=>({...key.export({format:"jwk"}),kid,use:"sig"});
test("issuer keys: two calls once in five minutes, every token still checked, a changed key works at once",async()=>{
 const a=pair(),b=pair(),issuer="https://keys.hospital.test";let reads=0,keys=[jwk(a.publicKey,"a")],clock=1000;
 const opts={issuer,audience:"web",now:()=>clock,read:async()=>{reads++;if(!keys)throw new Error("down");return {keys};}};
 const t=(k,kid,c)=>token(k,kid,{iss:issuer,...c});
 assert.equal((await claimsWithKeptKeys(t(a.privateKey,"a"),opts)).sub,"synthetic-1");
 for(let i=0;i<5;i++)await claimsWithKeptKeys(t(a.privateKey,"a"),opts);
 assert.equal(reads,1);
 assert.equal(await claimsWithKeptKeys(t(a.privateKey,"a",{exp:1}),opts),null,"expired");
 assert.equal(await claimsWithKeptKeys(t(b.privateKey,"a"),opts),null,"another signer");
 keys=[jwk(b.publicKey,"b")];
 assert.equal((await claimsWithKeptKeys(t(b.privateKey,"b"),opts)).sub,"synthetic-1","new key at once");
 assert.equal(await claimsWithKeptKeys(t(a.privateKey,"a"),opts),null,"the old key no longer signs");
 clock+=300_001;keys=null;await assert.rejects(claimsWithKeptKeys(t(b.privateKey,"b"),opts),"no keys: refused, as before");
 keys=[jwk(b.publicKey,"b")];assert.ok(await claimsWithKeptKeys(t(b.privateKey,"b"),opts),"the failure was not kept");
});

// ------------------------------------------------------------------ loading the web app's own files, with the network and the framework replaced
const web=createRequire(path.join(root,"apps/web/package.json")),ts=web("typescript");
function loader(stubs={}){
 const files=new Map();
 const load=file=>{
  if(files.has(file))return files.get(file).exports;
  const mod={exports:{}};files.set(file,mod);
  if(file.endsWith(".json")){mod.exports=JSON.parse(readFileSync(file,"utf8"));return mod.exports;}
  const js=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file.replace(/\.mjs$/,".ts"),compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function("require","module","exports",js)(name=>{
   for(const [end,value] of Object.entries(stubs))if(name===end||name.endsWith("/"+end))return value;
   if(!name.startsWith("."))return web(name);
   const base=path.resolve(path.dirname(file),name);
   for(const end of ["",".ts",".tsx",".mjs"])if(existsSync(base+end)&&/\.\w+$/.test(base+end))return load(base+end);
   throw new Error("not found: "+name+" from "+file);
  },mod,mod.exports);
  return mod.exports;
 };
 return p=>load(path.join(root,p));
}
const PROFILE={configured:true,timeZone:"Africa/Douala",values:{hospitalName:"Synthetic Hospital",defaultLanguage:"fr",dateFormat:"DD/MM/YYYY",timeFormat:"24H",defaultCurrency:"XAF"}};

test("the hospital's profile comes with the page: read with the person's own token on every load, never kept, and nothing is invented",async()=>{
 const state={lang:"en",cookie:"session",ok:true,calls:[]};
 const mod=loader({"next/headers":{cookies:async()=>({get:()=>state.cookie?{value:state.cookie}:undefined})},"operations-auth":{OPS_COOKIE:{token:"t"},opsConfig:()=>({apiOrigin:"https://ops.hospital.test"})},
  "service-token":{serviceBearer:async t=>({ok:state.ok,token:"for-"+t})},"request-language":{requestLanguage:async()=>state.lang}})("apps/web/lib/app-shell/hospital-profile.ts");
 const real=globalThis.fetch;let name="Synthetic Hospital",answer=u=>u.endsWith("display")?json({...PROFILE,values:{...PROFILE.values,hospitalName:name}}):json({branding:{nameFr:"Hôpital synthétique"}});
 globalThis.fetch=async(u,init)=>{state.calls.push([new URL(u).pathname,init.headers.Authorization,init.cache]);return answer(String(u),init);};
 try{
  const one=await mod.readHospitalProfile();
  assert.equal(one.profile.values.hospitalName,"Synthetic Hospital");assert.equal(one.profile.timeZone,"Africa/Douala");assert.equal(one.branding,null);
  assert.deepEqual(state.calls,[["/api/v1/operations/M29/facility-profile/display","Bearer for-session","no-store"]],"English: one read");
  name="New name";assert.equal((await mod.readHospitalProfile()).profile.values.hospitalName,"New name","a change shows at the next page load");
  state.lang="fr";state.calls.length=0;const fr=await mod.readHospitalProfile();
  assert.equal(fr.branding.nameFr,"Hôpital synthétique");assert.equal(state.calls.length,2,"French: the French name too");
  answer=()=>json({},403);assert.deepEqual(await mod.readHospitalProfile(),{profile:null,branding:null},"refused");
  answer=(u,init)=>new Promise((_,no)=>init.signal.addEventListener("abort",()=>no(new Error("late"))));
  const from=Date.now();assert.deepEqual(await mod.readHospitalProfile(),{profile:null,branding:null},"late");assert.ok(Date.now()-from<1500,"the page does not wait");
  state.calls.length=0;state.cookie="";assert.deepEqual(await mod.readHospitalProfile(),{profile:null,branding:null});assert.equal(state.calls.length,0,"no session, no read");
 }finally{globalThis.fetch=real;}
});

// ------------------------------------------------------------------ one page in a browser
/** Draws the page frame (seed provider, both letterheads and some cards) and counts what the browser asks for. */
async function page({profile=null,branding=null,cards=null,lang="en"}){
 const {JSDOM}=createRequire(path.join(root,"package.json"))("jsdom");
 const dom=new JSDOM("<!doctype html><html lang='"+lang+"'><body><div id='app'></div></body></html>",{url:"https://web.hospital.test/workforce",pretendToBeVisual:true});
 const w=dom.window,asked=[],printed=[];
 w.print=()=>printed.push(w.document.body.innerHTML);
 class Sync{open(m,u,a){this.u=u;asked.push(["sync",u]);assert.equal(a,false);}setRequestHeader(){}send(){this.status=200;this.responseText=JSON.stringify({branding:{nameFr:"Hôpital synthétique",footerEn:"Synthetic footer"}});}}
 const put={window:w,document:w.document,navigator:w.navigator,requestAnimationFrame:w.requestAnimationFrame.bind(w),XMLHttpRequest:Sync,IS_REACT_ACT_ENVIRONMENT:true,HTMLElement:w.HTMLElement,localStorage:w.localStorage,CustomEvent:w.CustomEvent,Event:w.Event,
  fetch:async(u,init={})=>{u=String(u);asked.push([init.method??"GET",u]);
   if(u.endsWith("/display"))return json(PROFILE);
   if(u.endsWith("/print-branding"))return json({branding:{nameFr:"Hôpital synthétique",footerEn:"Synthetic footer"}});
   if(u.endsWith("/print-releases"))return json({copyNumber:1,verificationPath:"/verify/CHK-1",verificationCode:"CHK-1"});
   return json([]);}};
 const old={};for(const [k,v] of Object.entries(put)){old[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});}
 const get=loader(),React=web("react"),{createRoot}=web("react-dom/client"),h=React.createElement;
 const {FacilitySeedProvider}=get("apps/web/components/app-shell/FacilitySeedProvider.tsx"),{PageLetterhead}=get("apps/web/components/print/PageLetterhead.tsx");
 const app=createRoot(w.document.getElementById("app"));
 await React.act(async()=>{app.render(h(FacilitySeedProvider,{identity:null,profile,branding},h(PageLetterhead,{part:"head"}),cards?.(get,h,React),h(PageLetterhead,{part:"foot"})));await tick(5);});
 return {w,asked,printed,React,get,count:end=>asked.filter(([,u])=>u.endsWith(end)).length,
  close:async()=>{await React.act(async()=>app.unmount());for(const k of Object.keys(put))old[k]?Object.defineProperty(globalThis,k,old[k]):delete globalThis[k];dom.window.close();}};
}
const served={...PROFILE,version:0,changedBy:null,changedAt:null,values:{...PROFILE.values,defaultLanguage:"en"}};
test("a page that is not printed asks the browser for no letterhead and no hospital profile; its first effects know the hospital's clock",async()=>{
 let zone="unread";
 const p=await page({profile:served,cards:(get,h,React)=>{const f=get("apps/web/lib/facility-profile.ts");
  const Card=()=>{f.useFacilityProfile();React.useEffect(()=>{if(zone==="unread")zone=f.facilityZone();},[]);return null;};return h(React.Fragment,null,h(Card),h(Card),h(Card));}});
 try{assert.deepEqual(p.asked,[]);assert.equal(zone,"Africa/Douala");}finally{await p.close();}
});
test("when the server could not read the profile the browser reads it itself, once for all cards",async()=>{
 const p=await page({cards:(get,h,React)=>{const {useFacilityProfile}=get("apps/web/lib/facility-profile.ts");const Card=()=>h("b",null,useFacilityProfile().values.hospitalName);return h(React.Fragment,null,h(Card),h(Card));}});
 try{assert.deepEqual(p.asked,[["GET","/api/operations/proxy/M29/facility-profile/display"]]);assert.match(p.w.document.body.textContent,/Synthetic Hospital/);}finally{await p.close();}
});
test("printing: Ctrl+P reads the branding once, before the paper is printed, and a second print does not ask again",async()=>{
 const p=await page({profile:served});
 try{
  const press=()=>p.React.act(async()=>{p.w.dispatchEvent(new p.w.KeyboardEvent("keydown",{key:"p",ctrlKey:true,cancelable:true}));
   // The print waits for two reads and two drawn frames: wait for the paper itself, not for a fixed time, then a moment for a paper too many.
   const papers=p.printed.length;for(let i=0;i<500&&p.printed.length===papers;i++)await tick(20);await tick(60);});
  await press();
  assert.equal(p.printed.length,1);assert.equal(p.count("/print-branding"),1);
  assert.match(p.printed[0],/Synthetic footer/,"the footer is on the paper");assert.match(p.printed[0],/Synthetic Hospital/);
  p.w.dispatchEvent(new p.w.Event("afterprint"));await press();
  assert.equal(p.printed.length,2);assert.equal(p.count("/print-branding"),1);
 }finally{await p.close();}
});
test("the browser menu's Print: the branding is on the page when beforeprint ends",async()=>{
 const p=await page({profile:served});
 try{
  await p.React.act(async()=>{p.w.dispatchEvent(new p.w.Event("beforeprint"));});
  assert.deepEqual(p.asked,[["sync","/api/operations/proxy/M31/print-branding"]]);
  assert.match(p.w.document.body.innerHTML,/Synthetic footer/);
 }finally{await p.close();}
});
test("in French the server gave the French name: the top bar's reader and the papers ask for nothing more",async()=>{
 const p=await page({profile:served,branding:{nameFr:"Hôpital synthétique"},lang:"fr",cards:(get,h)=>{const {usePrintBranding}=get("apps/web/components/print/print-branding.ts");return h(()=>h("b",null,usePrintBranding(true).nameFr));}});
 try{assert.equal(p.count("/print-branding"),0);assert.match(p.w.document.body.textContent,/Hôpital synthétique/);}finally{await p.close();}
});
test("a paper kept ready while closed reads nothing; opened papers share one read",async()=>{
 let open;
 const p=await page({profile:served,cards:(get,h,React)=>{const {usePrintLetterhead}=get("apps/web/components/print/Letterhead.tsx");
  const Paper=()=>{const [on,set]=React.useState(false);React.useEffect(()=>{open=(old=>()=>{old?.();set(true);})(open);},[]);usePrintLetterhead("en",on);return null;};return h(React.Fragment,null,h(Paper),h(Paper));}});
 try{assert.equal(p.count("/print-branding"),0);await p.React.act(async()=>{open();await tick(5);});assert.equal(p.count("/print-branding"),1);}finally{await p.close();}
});
test("closed papers of the screens that keep one ready pass whether they are open",()=>{
 for(const [file,flag] of [["nursing/NursePrintSheet.tsx","lang,open!==null"],["drawn-support/DualPreview.tsx","lang,!!content"],["pharmacy/drawn/PharmacyDrawnPages.tsx","lang,!!id"],["billing-and-cashier/PriceListPrint.tsx","docLang,!!openedAt"],
  ["imaging-drawn/ImagingDrawnPrint.tsx","lang,preview||!!printedAt"],["lab/LabWorklistPrint.tsx","lang,!!(openedAt||printedAt)"],["lab/drawn/LabReagentsReports.tsx","lang,!!(printedAt||previewAt)"],["consultation/ConsultationDrawers.tsx",'locale,kind==="print"'],
  ["clinical-documents/ClinicalDocuments.tsx","lang as Lang,opened!==null"],["hr/HrPrint.tsx","lang,false"],["print/PageLetterhead.tsx","l,false"]])
  assert.ok(read("apps/web/components/"+file).includes("usePrintLetterhead("+flag+")"),file);
});
test("one timer for the cards of a page, none while it is hidden, a failing card stops no other, and nothing is left behind",async t=>{
 const beats=[],cleared=[],seen={a:0,b:0};let cards;
 t.mock.timers.enable({apis:["Date"]});
 const p=await page({profile:served,cards:(get,h,React)=>{const {useAutoRefresh}=get("apps/web/lib/app-shell/auto-refresh.ts");
  window.setInterval=(f,ms)=>{beats.push([f,ms]);return beats.length;};window.clearInterval=id=>cleared.push(id);
  globalThis.reportError=()=>{seen.error=(seen.error??0)+1;};
  const Bad=()=>{useAutoRefresh(()=>{throw new Error("synthetic");});return null;},A=()=>{useAutoRefresh(()=>{seen.a++;});return null;},B=()=>{useAutoRefresh(()=>{seen.b++;});return null;};
  cards=[h(Bad,{key:1}),h(A,{key:2}),h(B,{key:3})];return cards;}});
 try{
  Object.defineProperty(p.w.navigator,"onLine",{value:true,configurable:true});let state="visible";Object.defineProperty(p.w.document,"visibilityState",{get:()=>state,configurable:true});
  assert.deepEqual(beats.map(b=>b[1]),[30_000],"one timer for three cards");
  beats[0][0]();assert.deepEqual(seen,{a:0,b:0},"just read");
  t.mock.timers.tick(30_000);beats[0][0]();assert.deepEqual(seen,{a:1,b:1,error:1});
  state="hidden";beats[0][0]();assert.equal(seen.a,1,"hidden");
  state="visible";p.w.document.dispatchEvent(new p.w.Event("visibilitychange"));assert.equal(seen.a,2,"read when it is shown again");
 }finally{await p.close();delete globalThis.reportError;}
 assert.deepEqual(cleared,[1]);
});
test("the shell's counts are shared only with a card that asks in the same moment, and the edge keeps idle connections",()=>{
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 for(const api of ["CRITICAL_RESULTS_API","PHARMACY_QUEUE_API"])assert.ok(shell.includes("cachedGetJson("+api+",{ttlMs:0,sameMoment:true})"),api);
 const edge=read("deploy/synthetic/e2e/tls-edge.mjs");
 assert.match(edge,/server\.keepAliveTimeout = KEEPALIVE_MS;/);assert.match(edge,/MEDICURIA_EDGE_KEEPALIVE_MS\) \|\| 65000/);
 assert.match(read("deploy/synthetic/compose.e2e.yaml"),/MEDICURIA_EDGE_KEEPALIVE_MS: \$\{MEDICURIA_EDGE_KEEPALIVE_MS:-65000\}/);
});
