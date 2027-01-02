// Module switches on the web server: the short memory of what is off, service tokens that follow a switch at once, the menus, and the proxy of the control panel.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {createRequire} from "node:module";
import {createMobileGateway} from "../apps/web/lib/mobile-gateway.mjs";
import {offIn} from "../apps/web/lib/app-shell/module-pages.mjs";
import {modulesOff,modulesSwitched,modulesOfPage,modulesVersion,newMemory,switchedOffModule} from "../apps/web/lib/modules-off.mjs";
import {createServiceTokenExchanger,memberRead,saidOff,withSessionCheck} from "../apps/web/lib/service-token-exchange.mjs";
import {featureStatuses,moduleStatus} from "../apps/web/lib/app-shell/module-status.mjs";
import {resolveRoleProfile} from "../apps/web/lib/app-shell/role-profile.mjs";
import roleNav from "../apps/web/lib/app-shell/role-nav.mjs";
import {modulesTarget,switchBody} from "../apps/web/lib/identity-and-access/modules-proxy.mjs";
const read=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
const require=createRequire(new URL("../apps/web/package.json",import.meta.url)),ts=require("typescript");
const env={MEDICURIA_STAFF_SIGNIN_INTERNAL_URL:"http://signin.test",MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET:"x".repeat(32)};
const list=(version,off)=>({status:200,json:async()=>({version,off,prefixes:{},kept:{}})});
const settle=()=>new Promise(done=>setTimeout(done,5));
/** A web server with its own memory and clock; answer is what the sign-in service says next. */
function server(answer){
 const s={time:1_000_000,asked:0,logs:[],answer,at:null};
 s.at={env,state:newMemory(),now:()=>s.time,wait:20,log:line=>s.logs.push(line),fetcher:async(url,init)=>{s.asked++;assert.equal(url,"http://signin.test/internal/modules-off");assert.equal(init.headers.Authorization,"Bearer "+"x".repeat(32));return s.answer();}};
 s.off=()=>modulesOff(s.at);
 return s;
}

test("many requests ask once, an answer serves some seconds, and an old one serves while the next is fetched",async()=>{
 const s=server(async()=>list(3,["M08"]));
 for(const x of await Promise.all([1,2,3].map(s.off)))assert.deepEqual(x,{version:3,off:["M08"]});
 s.time+=4_000;await s.off();assert.equal(s.asked,1);
 s.answer=async()=>list(4,[]);s.time+=2_000;
 assert.equal((await s.off()).version,3,"no wait for the new answer");
 await settle();assert.equal((await s.off()).version,4);assert.equal(s.asked,2);
 s.answer=async()=>list(5,["M11"]);s.time+=3_600_000;
 assert.equal((await s.off()).version,5,"after a long pause the old answer is not used");
});
test("a sign-in service that does not answer stops no page, keeps the last answer and is logged once a minute",async()=>{
 const s=server(async()=>{throw Object.assign(new Error("down"),{code:"ECONNREFUSED"});});
 assert.deepEqual(await s.off(),{version:null,off:[]});assert.equal(await modulesVersion(s.at),null);
 assert.equal(s.asked,1,"no new question for some seconds");
 assert.equal(s.logs.length,1);assert.match(s.logs[0],/ECONNREFUSED/);assert.doesNotMatch(s.logs[0],/xxxx/);
 s.answer=async()=>list(7,["M20"]);s.time+=6_000;await s.off();await settle();assert.deepEqual((await s.off()).off,["M20"]);
 for(const bad of [async()=>({status:503}),async()=>({status:200,json:async()=>({version:8,off:["m20"]})}),async()=>({status:200,json:async()=>({off:[]})})]){
  s.answer=bad;s.time+=6_000;await s.off();await settle();assert.deepEqual(await s.off(),{version:7,off:["M20"]});
 }
 assert.equal(s.logs.length,1);s.time+=60_000;await s.off();await settle();assert.equal(s.logs.length,2);
});
test("a service that hangs holds up the first requests only",async()=>{
 const s=server(()=>new Promise(()=>{}));
 assert.deepEqual(await s.off(),{version:null,off:[]});
 s.at.wait=60_000;
 assert.equal(await Promise.race([s.off().then(()=>"at once"),new Promise(done=>setTimeout(()=>done("waited"),500))]),"at once");assert.equal(s.asked,1);
});
test("without a sign-in service nothing is asked and nothing is off",async()=>{
 const s=server(async()=>assert.fail());assert.deepEqual(await modulesOff({...s.at,env:{}}),{version:null,off:[]});assert.equal(s.asked,0);
});
test("after a switch the list is read again at once, and an answer from before the switch is not used",async()=>{
 const s=server(async()=>list(1,[]));await s.off();
 let late;s.time+=6_000;s.answer=()=>new Promise(done=>{late=done;});await s.off();
 s.answer=async()=>list(2,["M08"]);
 assert.deepEqual(await modulesSwitched(2,s.at),{version:2,off:["M08"]});
 late(list(1,[]));await settle();assert.deepEqual(await s.off(),{version:2,off:["M08"]});
 s.answer=async()=>({status:503});assert.deepEqual(await modulesSwitched(3,s.at),{version:3,off:["M08"]},"the version of the switch counts when the read fails");
});

const config={audiences:{MEDICURIA_OPS_OIDC_AUDIENCE:"medicuria-operations"},clientId:"web",clientSecret:"s".repeat(32),tokenEndpoint:"https://issuer.test/token"};
const session="s".repeat(40);
test("a switch makes the next call use a new token; without a switch the token and the question to the issuer are as before",async()=>{
 const sent=[];let version=null;
 const plain=createServiceTokenExchanger({fetcher:async(url,init)=>{sent.push(new URLSearchParams(init.body).get("modules_version"));
  return {status:200,json:async()=>({access_token:"t".repeat(39)+sent.length,issued_token_type:"urn:ietf:params:oauth:token-type:access_token",token_type:"Bearer",expires_in:900})};}});
 const exchange=withSessionCheck(plain,async()=>false,async()=>({version,off:version?["M08"]:[]}));
 const token=async()=>(await exchange(session,"operations",config)).token;
 const first=await token();assert.equal(await token(),first);assert.deepEqual(sent,[null]);
 version=4;const second=await token();assert.notEqual(second,first);assert.equal(await token(),second);assert.deepEqual(sent,[null,"4"]);
});
/** What the issuer sends to a person who holds these rights in a service. */
const issued=held=>"h."+Buffer.from(JSON.stringify({sub:"p",...(held?{medicuria_permissions:held}:{})})).toString("base64url")+".s";
const issuer=held=>createServiceTokenExchanger({fetcher:async()=>({status:200,json:async()=>({access_token:issued(held),issued_token_type:"urn:ietf:params:oauth:token-type:access_token",token_type:"Bearer",expires_in:900})})});
test("a person with no right left in a service hears that the module is off, not that the sign-in is broken",async()=>{
 const ask=(held,off,service="operations")=>withSessionCheck(issuer(held),async()=>false,async()=>off)(session,service,{...config,audiences:{...config.audiences,MEDICURIA_CLINICAL_OIDC_AUDIENCE:"medicuria-clinical"}});
 assert.deepEqual(await ask([],{version:3,off:["M37"]}),{ok:false,status:503,error:"module_not_authorized"});
 assert.equal((await ask(["m19:read"],{version:3,off:["M37"]})).ok,true,"other rights in the same service stay");
 assert.equal((await ask([],{version:3,off:["M24"]})).ok,true,"a module of another service explains nothing: the service decides");
 assert.equal((await ask(null,{version:3,off:["M08"]},"clinical")).ok,true,"the clinical token names no rights");
 assert.equal((await ask([],{version:null,off:[]})).ok,true);
 assert.equal(saidOff({ok:true,token:issued([])},"programmes",["PROGRAMMES"]).error,"module_not_authorized");
 const ended={ok:false,status:401,error:"identity_denied"};assert.equal(saidOff(ended,"operations",["M37"]),ended,"an ended session stays an ended session");
});
test("the hospital's name, areas and alert stay for a person whose modules are all off, on pages and phones",async()=>{
 const off=async()=>({version:3,off:["M37"]});
 assert.equal((await withSessionCheck(issuer([]),async()=>false,off)(session,"operations",{...config,member:true})).ok,true);
 assert.equal((await withSessionCheck(issuer([]),async()=>true,off)(session,"operations",{...config,member:true})).status,401,"an ended session gets nothing");
 for(const path of ["M29/facility-profile/display","M29/hospital-areas","M29/emergency-status"])assert.ok(memberRead("GET",path)&&!memberRead("POST",path),path);
 for(const path of ["M29/facility-profile","M29/hospital-areas/settings","M29/emergency-status/history","M37/inbox"])assert.equal(memberRead("GET",path),false,path);
 const asked=[],gateway=createMobileGateway({env:{MEDICURIA_OPS_API_ORIGIN:"https://ops.test"},verify:async()=>({sub:"p"}),exchange:async(...a)=>{asked.push(a[2]);return {ok:true,token:"t"};},fetcher:async()=>new Response("{}")});
 const call=path=>gateway(new Request("https://h.test/api/mobile/v1/"+path,{headers:{Authorization:"Bearer "+"a".repeat(20)}}),path.split("/"));
 await call("operations/operations/M29/facility-profile/display");await call("operations/operations/M37/inbox");assert.deepEqual(asked,[true,false]);
 assert.match(read("apps/web/lib/app-shell/hospital-profile.ts"),/serviceBearer\(token,"operations",true\)/);
 assert.match(read("apps/web/app/api/operations/proxy/[...segments]/route.ts"),/"operations",memberRead\(method,path\)\)/);
});
test("an older sign-in service (404) or one that is not ready (503) leaves every module on",async()=>{
 for(const status of [404,503]){
  const s=server(async()=>({status,json:async()=>({error:"not_found"})})),answer=await s.off();assert.deepEqual(answer,{version:null,off:[]});
  assert.equal(switchedOffModule("/workforce/emergency",answer.off),null);
  const kept=await withSessionCheck(issuer(["m37:read"]),async()=>false,s.off)(session,"operations",config);assert.equal(kept.ok,true);
 }
});
test("without a right left the menus say off for the switched-off module and role for its neighbours, and no button is offered",()=>{
 const none={operations:{ok:true,permissions:[]}},signed={signedIn:true,identityReady:true};
 const module=(id,prefix)=>({id,gated:false,originEnv:"X",service:"operations",permissionPrefixes:[prefix]});
 assert.equal(moduleStatus(module("M37","m37:"),{X:"1"},signed,none,["M37"]),"off");assert.equal(moduleStatus(module("M21","m21:"),{X:"1"},signed,none,["M37"]),"role");
 assert.match(read("apps/web/lib/app-shell/load-shell-state.ts"),/bearer\.error==="module_not_authorized"\)return \{result:\{ok:true,permissions:\[\]\}/);
 assert.match(read("apps/web/lib/operations/capability-route.ts"),/exchange\.error==="module_not_authorized"\)return send\(\{granted:\[\]\}\)/);
});
test("a token made from an older list than asked is kept five seconds, one from the same or a newer list as long as before",async()=>{
 for(const [made,asked,kept] of [[3,4,false],[undefined,4,false],["4",4,true],[4,4,true],[5,4,true],[undefined,undefined,true]]){
  let time=1_000_000,count=0;
  const exchange=createServiceTokenExchanger({now:()=>time,fetcher:async()=>({status:200,json:async()=>({access_token:"t".repeat(39)+ ++count,...(made===undefined?{}:{modules_version:made}),issued_token_type:"urn:ietf:params:oauth:token-type:access_token",token_type:"Bearer",expires_in:900})})});
  const ask=()=>exchange(session,"operations",{...config,modulesVersion:asked}),name=made+" for "+asked;
  assert.equal((await ask()).ok,true,name);time+=4_900;await ask();assert.equal(count,1,name);
  time+=200;await ask();assert.equal(count,kept?1:2,name);
 }
});
/** A page with links, the guard of the shell, and what reached the link's own handler. */
async function guarded(statuses,lang="en"){
 const {JSDOM}=require("jsdom"),dom=new JSDOM("<!doctype html><body></body>",{url:"https://h.test/workforce/patients"}),w=dom.window;
 const before={window:globalThis.window,document:globalThis.document,Element:globalThis.Element,IS_REACT_ACT_ENVIRONMENT:globalThis.IS_REACT_ACT_ENVIRONMENT};
 w.HTMLDialogElement.prototype.showModal=function(){this.open=true;};w.HTMLDialogElement.prototype.close=function(){this.open=false;this.dispatchEvent(new w.Event("close"));};
 Object.assign(globalThis,{window:w,document:w.document,Element:w.Element,IS_REACT_ACT_ENVIRONMENT:true});
 const React=require("react"),{createRoot}=require("react-dom/client"),mod={exports:{}},pagesOf=await import("../apps/web/lib/app-shell/module-pages.mjs"),routes=await import("../apps/web/lib/app-shell/workforce-routes.mjs");
 const js=ts.transpileModule(read("apps/web/components/app-shell/OffModuleLinks.tsx"),{fileName:"a.tsx",compilerOptions:{jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 new Function("require","module","exports",js)(id=>id.endsWith(".css")?{__esModule:true,default:{}}:id.endsWith("module-pages.mjs")?pagesOf:id.endsWith("workforce-routes.mjs")?routes:require(id),mod,mod.exports);
 const followed=[],h=React.createElement,box=w.document.body.appendChild(w.document.createElement("div")),root=createRoot(box);
 const link=href=>h("a",{key:href,href,onClick:e=>{e.preventDefault();followed.push(href);}},h("span",null,href));
 await React.act(async()=>root.render(h("div",null,h(mod.exports.OffModuleLinks,{lang,statuses}),["/workforce/transport/transport-requests","/workforce/patients","/workforce/programmes/malaria/dashboard","https://other.test/workforce/transport","#top"].map(link))));
 return {followed,box,press:i=>React.act(async()=>{box.querySelectorAll("a span")[i].dispatchEvent(new w.MouseEvent("click",{bubbles:true,cancelable:true}));}),
  close:()=>React.act(async()=>{box.querySelector("dialog button").click();}),done:async()=>{await React.act(async()=>root.unmount());Object.assign(globalThis,before);}};
}
test("a link to a switched-off module says so and stays on the page, from any screen; every other link works",async()=>{
 const p=await guarded({M25:"off",M01:"available",programmes:"off",M21:"role","read.transport":"off"});
 await p.press(0);assert.deepEqual(p.followed,[]);assert.match(p.box.querySelector("dialog").textContent,/switched off at this hospital.*administrator can switch it on in the control panel/);
 await p.close();assert.equal(p.box.querySelector("dialog"),null);
 await p.press(1);await p.press(3);await p.press(4);assert.deepEqual(p.followed,["/workforce/patients","https://other.test/workforce/transport","#top"]);assert.equal(p.box.querySelector("dialog"),null);
 await p.press(2);assert.match(p.box.querySelector("dialog").textContent,/Health programmes: switched off/);await p.done();
 const fr=await guarded({M25:"off"},"fr");await fr.press(0);assert.match(fr.box.querySelector("dialog").textContent,/désactivé dans cet hôpital/);await fr.done();
 const on=await guarded({M25:"available"});await on.press(0);assert.equal(on.followed.length,1);await on.done();
 assert.deepEqual(offIn({M25:"off",programmes:"off","read.x":"off",M21:"role"}),["M25","PROGRAMMES"]);
});
test("the shell carries the guard, pages can ask for one module, and a closed emergency module leaves no home that waits for ever",()=>{
 assert.match(read("apps/web/components/app-shell/AppShell.tsx"),/state\.signedIn&&!locked&&<OffModuleLinks lang=\{lang\} statuses=\{state\.statuses\}\/>/);
 const access=read("apps/web/lib/app-shell/viewer-access.ts");assert.match(access,/export function useModuleOn\(id:string\)/);assert.match(access,/export function moduleOn\(id:string\)/);
 for(const file of ["triage/TriageDashboard","doctor/DoctorDashboard"])assert.match(read("apps/web/components/dashboards/"+file+".tsx"),/state\.statuses\.M03!=="off"/);
 const words=read("apps/web/components/app-shell/RefusalState.tsx");assert.doesNotMatch(words,/authorization reference|référence d’autorisation/);assert.match(words,/if\(resolved==="role"\)return null;/);
 assert.doesNotMatch(read("apps/web/lib/app-shell/module-pages.mjs"),/node:|session-renewal/,"the browser loads this file");
});
test("version 0, never switched, keeps the tokens there are",async()=>{
 const s=server(async()=>list(0,[]));assert.equal(await modulesVersion(s.at),null);
});

test("a switched-off module is off for everybody, before role and set-up are looked at",()=>{
 const m={id:"M20",gated:false,originEnv:"X",service:"insurance",permissionPrefixes:["m20:"]},session={signedIn:true,identityReady:true};
 const held={insurance:{ok:true,permissions:["m20:read"]}};
 assert.equal(moduleStatus(m,{X:"1"},session,held),"available");assert.equal(moduleStatus(m,{X:"1"},session,held,["M19"]),"available");
 assert.equal(moduleStatus(m,{X:"1"},session,held,["M20"]),"off");
 assert.equal(moduleStatus(m,{},session,{insurance:{ok:true,permissions:[]}},["M20"]),"off");
 const programmes={programmes:{ok:true,permissions:["programmes:read"]}};
 assert.equal(featureStatuses(programmes).programmes,"available");assert.equal(featureStatuses(programmes,["PROGRAMMES"]).programmes,"off");
});
test("a staff address belongs to one module; the home page and the patient portal to none",()=>{
 const off=["M11","M24","PROGRAMMES"];
 for(const [path,id] of [["/workforce/laboratory/results","M11"],["/workforce/hr/payroll/runs","M24"],["/workforce/programmes/malaria/cases","PROGRAMMES"],["/workforce/radiology/schedule",null],["/workforce",null],["/portal/patient",null],["/workforce/constructor",null]])
  assert.equal(switchedOffModule(path,off),id,path);
 const areas=new Map();
 for(const m of JSON.parse(read("apps/web/lib/app-shell/catalog.json")).groups.flatMap(g=>g.modules))for(const route of [m.home,...m.screens.map(s=>s.route)].filter(r=>r.startsWith("/workforce/"))){
  const area=route.split("/")[2];assert.equal(areas.get(area)??m.id,m.id,area+" belongs to two modules");areas.set(area,m.id);
 }
});
test("the shell gives the list to both, and the kept clinical rights follow the version",()=>{
 const shell=read("apps/web/lib/app-shell/load-shell-state.ts");
 assert.match(shell,/moduleStatus\(m,process\.env,\{signedIn,identityReady\},exchanges,switches\.off\)/);assert.match(shell,/featureStatuses\(exchanges,switches\.off\)/);
 assert.match(shell,/update\(bearer\)\.update\("\\0"\)\.update\(String\(await modulesVersion\(\)\?\?""\)\)/);
});

const catalogModules=JSON.parse(read("apps/web/lib/app-shell/catalog.json")).groups.flatMap(g=>g.modules);
const ALWAYS=["M01","M29","M30","M32","M33","M34","M40"];
/** Every page file under /workforce as an address; a variable part becomes a sample word. */
const pages=(dir="apps/web/app/workforce",path="/workforce")=>readdirSync(new URL("../"+dir,import.meta.url),{withFileTypes:true}).flatMap(e=>e.isDirectory()?pages(dir+"/"+e.name,e.name.startsWith("[[")?path:path+"/"+(e.name.startsWith("[")?"sample":e.name)):e.name==="page.tsx"?[path]:[]);
/** Every staff area with a page, and its module. "shared": several departments or everybody. A new area fails here until its module is decided (PAGES in modules-off.mjs). */
const AREA_MODULES={"access-admin":"M33","activity-log":"M34",analytics:"M28",audit:"M34",billing:"M19","blood-bank":"M15",clinical:"shared",content:"M30",devices:"M36",emergency:"M03",fleet:"M39","former-records":"shared",
 gate:"M24","given-to-me":"M40","hospital-areas":"shared",hr:"M24",incidents:"M40",insurance:"M20",integrations:"M35",laboratory:"M11",maintenance:"M23",mortuary:"M27","my-profile":"shared",nutrition:"M26",offline:"M38",operations:"shared",
 patients:"M01",pharmacy:"M13",prescriptions:"M08","print-lists":"shared",printables:"shared",privacy:"M32",procurement:"M21",programmes:"PROGRAMMES",radiology:"M12",records:"M01",referrals:"M16",registers:"shared",reliability:"M40",revenue:"M19",
 scheduling:"M02",specialties:"M17","stand-in":"shared","stock-requests":"M22",stores:"M22","support-clinics":"M17+M23+M26+M28",surgery:"M14",transport:"M25",wards:"M04+M10"};
const OWN={"/workforce/hr/accounts":"M33","/workforce/hr/accounts/sample":"M33","/workforce/prescriptions/medicines/sample":"M30","/workforce/prescriptions/medicines/record":"M30","/workforce/laboratory/stock-requests":"M11,M22","/workforce/analytics/director":"shared"};
const said=path=>{const groups=modulesOfPage(path);return groups&&(groups.map(g=>g.join("+")).join(",")||"shared");};
test("every staff page has a decided module",()=>{
 const all=pages().filter(p=>p!=="/workforce");assert.ok(all.length>200,all.length+" pages");
 for(const path of all)assert.equal(said(path),OWN[path]??AREA_MODULES[path.split("/")[2]],path);
 assert.deepEqual([...new Set(all.map(p=>p.split("/")[2]))].sort(),Object.keys(AREA_MODULES).sort());
 assert.deepEqual(modulesOfPage("/workforce"),[]);assert.equal(modulesOfPage("/workforce/a-new-area"),null);assert.equal(switchedOffModule("/workforce/a-new-area",["M08"]),null);
});
test("every page of the catalogue and of the drawn menus closes with its own module, and never with an always-on one",async()=>{
 const every=catalogModules.map(m=>m.id).concat("PROGRAMMES"),off=every.filter(id=>!ALWAYS.includes(id));
 for(const m of catalogModules)for(const route of [m.home,...m.screens.map(s=>s.route)].filter(r=>r.startsWith("/workforce/"))){
  assert.equal(switchedOffModule(route,[m.id]),m.id,route);assert.equal(switchedOffModule(route,every.filter(id=>id!==m.id)),null,route);
 }
 const links=JSON.stringify(roleNav.drawn).match(/"\/workforce[^"]*(?=")/g).map(x=>x.slice(1));assert.ok(links.length>300);
 for(const link of links)assert.ok(modulesOfPage(link.split(/[?#]/)[0],link.split("?")[1]),link);
 for(const path of ["/login","/locked","/platform","/portal/patient","/workforce","/workforce/","/workforce/facility/facility-hierarchy","/workforce/access/account-onboarding-and-verification","/workforce/hr/accounts","/workforce/reliability","/workforce/records","/workforce/my-profile","/workforce/analytics/director"])
  assert.equal(switchedOffModule(path,off,"view=settings"),null,path);
 const s=server(async()=>list(2,["M29","M08","M33"]));assert.deepEqual((await s.off()).off,["M08"],"an always-on module is never off");
});
test("shared areas: the wards close with admissions and nursing together, a support page with the job it is open for",()=>{
 const at=(path,off,q)=>switchedOffModule(path,off,q);
 assert.equal(at("/workforce/wards/views/patients",["M10"]),null);assert.equal(at("/workforce/wards/views/patients",["M04","M10"]),"M04");
 assert.equal(at("/workforce/support-clinics/reports",["M26"],"role=kitchen"),"M26");assert.equal(at("/workforce/support-clinics/reports",["M26"],"role=stat"),null);assert.equal(at("/workforce/support-clinics/indicators",["M28"]),"M28");
 assert.equal(at("/workforce/laboratory/stock-requests",["M22"]),"M22");assert.equal(at("/workforce/laboratory/stock-requests",["M11"]),"M11");
 assert.equal(at("/workforce/clinical/M28-S26",["M28"]),"M28");assert.equal(at("/workforce/operations/M22/M22-S01",["M22"]),"M22");assert.equal(at("/workforce/records/document-workbench",["M31"]),"M31");
 // Two tables of addresses keep these pages; a new one there must be looked at here.
 const paths=[...read("apps/web/components/support-clinics/routes.ts").match(/ROUTES_18[\s\S]*?\};/)[0].matchAll(/C\+"([a-z-]+)"/g)].map(m=>m[1]).filter(x=>!["reports","notifications","help","settings"].includes(x));
 for(const x of paths)assert.equal(at("/workforce/support-clinics/"+x,["M28"]),"M28",x);
 const kept=["reports","notifications","help","settings","possible-duplicate-patients","merge-approval-and-history"];
 for(const [,x] of read("apps/web/components/records/routes.ts").match(/ROUTES_21[\s\S]*?\};/)[0].matchAll(/R\+"([a-z-]+)"/g))assert.equal(said("/workforce/records/"+x)==="M01",kept.includes(x),x);
});
test("the server sends such a page to My work with the reason, after the sign-in was checked, and never the way back in a circle",async()=>{
 const mod={exports:{}},js=ts.transpileModule(read("apps/web/proxy.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 class Reply{constructor(body,init){this.status=init.status;this.headers=new Headers(init.headers);}static redirect(to,status){return new Reply(null,{status,headers:{Location:String(to)}});}static next(){return "opens";}}
 const stubs={"next/server":{NextResponse:Reply},"workforce-routes.mjs":{canonicalRedirect:()=>null},"public-page-routes.mjs":{publicPageRedirect:()=>null},"display-language":{queryLanguage:()=>null},"operations-auth":{OPS_COOKIE:{token:"token"},opsConfig:()=>({issuer:"i",clientId:"c",clientSecret:"s"})},
  "verified-oidc-session.mjs":{fetchIssuerJwks:async()=>({})},"verified-claims.mjs":{verifiedClaims:t=>t==="good"?{}:null},"session-renewal.mjs":{sessionRefused:async()=>false},"resting-session.mjs":{RESUME_ROUTE:"/api/operations/auth/resume"},"return-page.mjs":{returnAddress:()=>null},"screen-lock.mjs":{LOCKED_MARKER:"l"},"modules-off.mjs":{modulesOff:async()=>({version:3,off:["M03","M12"]}),switchedOffModule}};
 new Function("require","module","exports",js)(name=>Object.entries(stubs).find(([k])=>name.endsWith(k))[1],mod,mod.exports);
 const ask=(address,token="good")=>mod.exports.proxy({method:"GET",url:"https://h.test"+address,headers:new Headers(),nextUrl:new URL("https://h.test"+address),cookies:{get:n=>n==="token"&&token?{value:token}:undefined}});
 for(const path of ["/workforce/emergency","/workforce/radiology/schedule"]){const r=await ask(path);assert.equal(r.status,307);assert.equal(r.headers.get("Location"),"https://h.test/workforce?refused=off");assert.match(r.headers.get("Cache-Control"),/no-store/);}
 for(const path of ["/workforce?refused=off","/workforce/laboratory/results","/workforce/facility/facility-hierarchy?view=settings"])assert.equal(await ask(path),"opens",path);
 assert.match((await ask("/workforce/emergency",null)).headers.get("Location"),/\/login$/);
 const page=read("apps/web/app/workforce/page.tsx"),home=read("apps/web/components/app-shell/ModuleHome.tsx");
 assert.match(page,/refused=query\.refused==="1"\|\|switchedOff;/,"the job's own page is not opened again at once");assert.match(page,/if\(access==="off"\)redirect\("\/workforce\?refused=off"\)/);
 assert.match(home,/This module is switched off\. Ask an administrator\./);assert.match(home,/Ce module est désactivé\./);
});
test("the menu of a job comes from the account, so a switch does not change it",()=>{
 const jobs=Object.keys(roleNav.personas).filter(k=>k.startsWith("job"));assert.ok(jobs.length>70);
 // The identity database gives the head of every job the key of the job with a 2 behind it.
 for(const key of jobs.filter(k=>!k.endsWith("2")))for(const k of [key,key+"2"])assert.ok(resolveRoleProfile({claims:{medicuria_persona:k},permissions:[]}),k);
 // These accounts of the demo stack are no hospital job; their menu is read from their rights. No other account may join them.
 const guessed=["departmenthead","followupcare","portalpatient","queuedisplay","specialtyconfig","surgeryconfig"];
 const named=read("deploy/synthetic/init/personas.catalog").split(/\r?\n/).filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|")[1]);
 assert.deepEqual(named.filter(k=>!resolveRoleProfile({claims:{medicuria_persona:k},permissions:[]})).sort(),guessed);
});
test("a phone's service token carries the version too",()=>assert.match(read("apps/web/app/api/mobile/v1/[...path]/route.ts"),/modulesVersion:version\|\|undefined\}\);\s+return member\?answer:saidOff\(answer,service,off\);/));

// ---- the proxy ----------------------------------------------------------------------------------------------------------------
const id="0a1b2c3d-1111-4222-8333-444455556666",me={adminId:"11111111-2222-4333-8444-555566667777",cell:"c",facility:"22222222-3333-4444-8555-666677778888"};
const good={on:false,version:2,reason:"No insurer this month",commandId:id};
test("only the list and the switch of a module reach the service",()=>{
 assert.equal(modulesTarget("GET",undefined),"/internal/workforce/modules");assert.equal(modulesTarget("POST",["M08","switch"]),"/internal/workforce/modules/M08/switch");
 assert.equal(modulesTarget("POST",["PROGRAMMES","switch"]),"/internal/workforce/modules/PROGRAMMES/switch");
 for(const [method,segments] of [["GET",["M08"]],["POST",[]],["POST",["m08","switch"]],["POST",["..","switch"]],["POST",["M08","switch","x"]],["PUT",["M08","switch"]]])assert.equal(modulesTarget(method,segments),null);
});
test("the person comes from the session, and off is only ever said by false itself",()=>{
 assert.deepEqual(Object.fromEntries(switchBody(good,me).form),{actor_ref:me.adminId,facility_id:me.facility,command_id:id,on:"false",version:"2",reason:good.reason});
 for(const [change,error] of [[{on:"false"},"invalid_request"],[{on:undefined},"invalid_request"],[{version:-1},"invalid_request"],[{version:"2"},"invalid_request"],[{commandId:"x"},"invalid_request"],[{reason:"  no "},"reason_required"],[{actor_ref:id},"forbidden_field"]])
  assert.equal(switchBody({...good,...change},me).error,error,JSON.stringify(change));
 assert.equal(switchBody([],me).error,"malformed_request");
});
/** The route itself with its neighbours replaced. */
function route({fetcher,csrf=true,bearer={ok:true,token:"own"},switched=[]}){
 const mod={exports:{}},js=ts.transpileModule(read("apps/web/app/api/identity-and-access/modules/[[...segments]]/route.ts"),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const stubs={"bounded-body":{readBoundedBody:async r=>({ok:true,text:await r.text()})},"next/server":{NextResponse:{json:(body,init)=>({body,...init})}},"service-token":{serviceBearer:async()=>bearer},
  "operations-auth":{OPS_COOKIE:{token:"c"},opsConfig:()=>({issuer:"i"}),opsCheckOrigin:()=>true,opsCheckCsrf:()=>csrf},"screens-http.mjs":{resolveAdminIdentity:async()=>me},
  "session-renewal.mjs":{signinChannel:()=>({url:"http://signin.test",secret:"back"}),signinFault:()=>{}},"modules-proxy.mjs":{modulesTarget,switchBody},"modules-off.mjs":{modulesSwitched:async v=>{switched.push(v);}}};
 new Function("require","module","exports","process","fetch",js)(name=>Object.entries(stubs).find(([key])=>name.endsWith(key))[1],mod,mod.exports,{env:{MEDICURIA_OPS_OIDC_AUDIENCE:"ops"}},fetcher);
 return mod.exports;
}
const request=body=>({cookies:{get:()=>({value:"session"})},text:async()=>JSON.stringify(body)}),params=segments=>({params:Promise.resolve({segments})});
test("the route passes the service's answer on unchanged and makes this web server follow a switch",async()=>{
 const sent=[],switched=[],answer={version:2,modules:[{id:"M08",on:true,alwaysOn:false,version:0,changedAt:null,changedBy:null,reason:null}],log:[]};
 const get=route({switched,fetcher:async(url,init)=>{sent.push([url,init]);return {status:200,json:async()=>answer};}});
 const listed=await get.GET(request(),params());assert.equal(listed.status,200);assert.deepEqual(listed.body,answer);assert.deepEqual(switched,[]);
 assert.equal(sent[0][0],`http://signin.test/internal/workforce/modules?actor_ref=${me.adminId}&facility_id=${me.facility}`);
 assert.deepEqual(sent[0][1].headers,{Authorization:"Bearer back","X-Medicuria-Staff-Token":"own"});
 const done={status:"APPLIED",id:"M08",on:false,version:3,listVersion:9};
 const post=route({switched,fetcher:async(url,init)=>{sent.push([url,init]);return {status:200,json:async()=>done};}});
 assert.deepEqual((await post.POST(request(good),params(["M08","switch"]))).body,done);assert.deepEqual(switched,[9]);
 assert.equal(sent[1][0],"http://signin.test/internal/workforce/modules/M08/switch");assert.equal(new URLSearchParams(sent[1][1].body).get("command_id"),id);assert.equal(sent[1][1].headers["X-Medicuria-Staff-Token"],"own");
});
test("a refused switch keeps its reason and changes nothing here; a forged or signed-out one never reaches the service",async()=>{
 const switched=[],refused=route({switched,fetcher:async()=>({status:409,json:async()=>({error:"module_always_on"})})});
 const r=await refused.POST(request(good),params(["M01","switch"]));assert.equal(r.status,409);assert.deepEqual(r.body,{error:"module_always_on"});assert.deepEqual(switched,[]);
 const never=async()=>assert.fail("must not be called");
 assert.equal((await route({fetcher:never,csrf:false}).POST(request(good),params(["M08","switch"]))).status,403);
 assert.equal((await route({fetcher:never,bearer:{ok:false,status:401,error:"identity_denied"}}).GET(request(),params())).status,401);
 assert.equal((await route({fetcher:never}).POST(request({...good,on:"off"}),params(["M08","switch"]))).status,422);
 assert.doesNotMatch(read("apps/web/app/api/identity-and-access/modules/[[...segments]]/route.ts"),/request\.(?:text|json|arrayBuffer|formData)\(\)/,"the size of a body is limited");
});
