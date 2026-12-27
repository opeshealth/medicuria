// How often the doctor's home asks again (owner, 26 December 2026: the web server and the database are the busy parts). Synthetic values only.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><div id=root></div>",{url:"https://hospital.test/workforce/doctor",pretendToBeVisual:true});
for(const k of ["window","document","HTMLElement","Element","Node","Event","MouseEvent"])globalThis[k]=dom.window[k]??dom.window;
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React;
const zone="Africa/Douala";
const cache=new Map();
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/"))return app(name);
  if(name==="next/navigation")return {useRouter:()=>({push(){},replace(){}}),useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/workforce/doctor"};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch:_p,onNavigate:_n,...p})=>React.createElement("a",p,children)};
  if(name==="next/dynamic")return {__esModule:true,default:()=>()=>null};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("/facility-profile"))return {useFacilityProfile:()=>({values:{},timeZone:zone}),showTime:v=>String(v),homeTime:v=>String(v),facilityZone:()=>zone,facilityToday:()=>"2026-12-22",showDate:v=>String(v)};
  if(name.startsWith(".")){
   const base=path.relative(root,path.resolve(path.dirname(file),name));
   const ext=["",".ts",".tsx","/index.ts","/index.tsx"].find(e=>existsSync(path.join(root,base+e))&&/\.[a-z]+$/.test(base+e));
   if(ext===undefined)throw Error("not found: "+name+" from "+relative);
   return /\.mjs$/.test(base+ext)?from(path.join(root,base+ext)):load(base+ext);
  }
  return from(name);
 },module,module.exports);return module.exports;
}
// Nothing below the queue is on the screen in this test: those cards wait until they are about to be seen.
globalThis.IntersectionObserver=class{observe(){}disconnect(){}};
/** The hospital's services: `answer(path)` gives the status and body, or a promise of them. Every asked address is kept. */
let asked=[];
function serve(answer){
 asked=[];
 globalThis.fetch=async input=>{const path=String(input?.url??input).replace("https://hospital.test","");asked.push(path);const [status,body]=await answer(path);
  return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});};
}
const isQueue=p=>/consultation\/queue(\?|$)/.test(p);
const SLOW=[/questions\/open/,/referrals\/proxy\/page/,/facility-queue/,/worklists\/requests/,/orders\/status\/CANCELLED/,/blood-bank\/proxy\/requests/,/my-stages/];
const empty=p=>/facility-queue/.test(p)?{items:[],truncated:false}:isQueue(p)?{entries:[],asOf:"2026-12-22T08:00:00Z"}
 :/CANCELLED|worklists\/requests|blood-bank|questions\/open/.test(p)?[]:/orders/.test(p)?{orders:[],items:[]}:{items:[],entries:[],notifications:[],reports:[],alerts:[],tasks:[],referrals:[]};
const wait=ms=>act(async()=>{await new Promise(r=>setTimeout(r,ms));});
async function openHome(){
 const {DoctorDashboard}=load("apps/web/components/dashboards/doctor/DoctorDashboard.tsx");
 const statuses=Object.fromEntries(Array.from({length:40},(_,i)=>["M"+String(i+1).padStart(2,"0"),"available"]));
 const host=document.createElement("div");document.body.append(host);
 const page=createRoot(host),state={signedIn:true,identityReady:true,user:"Synthetic Doctor",person:null,facility:"F1",scopeKey:"k"+Math.random(),staffId:"S1",roleProfile:"R05",statuses};
 await act(async()=>{page.render(React.createElement(DoctorDashboard,{state,lang:"en",workArea:"M05"}));});
 return {host,close:async()=>{await act(async()=>page.unmount());host.remove();}};
}

// The page's own timers are held here, so a minute passes when the test says so.
const timers=[];let ahead=0;const clock=Date.now.bind(Date);
Date.now=()=>clock()+ahead;
dom.window.setInterval=(run,every)=>{timers.push({run,every});return timers.length;};
dom.window.clearInterval=id=>{if(timers[id-1])timers[id-1].run=()=>{};};
/** One beat of 30 seconds: the timers of 15 and 30 seconds run, those of a minute at every second beat. */
async function halfMinute(beat){ahead+=30_000;asked=[];await act(async()=>{for(const x of [...timers])if(x.every===15_000||x.every===30_000||(x.every===60_000&&beat%2===0))x.run();});await wait(150);return [...asked];}
// Updated 2026-12-27: since 26 December the home reads every order with a verified or outside result, finished or not (WITH_RESULTS), not only the finished ones.
const SAFETY=[/referrals\/proxy\/page/,/critical\/open/,/orders\/status\/WITH_RESULTS/,/worklists\/results/,/observation-governance\/alerts/,/facility-queue/,/medication\/proxy\/worklist/];
const ONCE_A_MINUTE=[/appointments\/day/,/worklists\/requests/,/status\/CANCELLED/,/blood-bank\/proxy\/requests\?status=REFUSED/];
const has=(list,address)=>list.some(p=>address.test(p));

test("critical results, alerts and referrals are read every 30 seconds, the lists behind a chart or a single line once a minute",async()=>{
 serve(async p=>[200,empty(p)]);
 const home=await openHome();await wait(200);
 for(const list of [...SAFETY,...ONCE_A_MINUTE])assert.ok(has(asked,list),list+" is read when the home opens");
 const first=await halfMinute(1),second=await halfMinute(2);
 for(const list of SAFETY)assert.ok(has(first,list)&&has(second,list),list+" at every beat");
 for(const list of ONCE_A_MINUTE)assert.ok(!has(first,list)&&has(second,list),list+" at the second beat only");
 await home.close();
});

test("a slow list that failed is asked again at the very next beat",async()=>{
 let down=true;
 serve(async p=>down&&/appointments\/day/.test(p)?[503,{}]:[200,empty(p)]);
 const home=await openHome();await wait(200);down=false;
 const next=await halfMinute(1);
 assert.ok(has(next,/appointments\/day/));assert.ok(!has(next,/worklists\/requests/));
 await home.close();
});
