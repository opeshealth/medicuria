// The home of an account asks for each figure once (speed finding of 22 December 2026: the laboratory home asked for the day's figures 11 times).
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom");
const dom=new JSDOM("<!doctype html><body><div id=root></div></body>",{url:"https://hospital.test/workforce",pretendToBeVisual:true});
for(const k of ["window","document","HTMLElement","Element","Node","Event","CustomEvent","KeyboardEvent","MutationObserver","sessionStorage","localStorage","getComputedStyle"])globalThis[k]=k==="window"?dom.window:dom.window[k];
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
// No React.act here: it would hold every update back until the end and hide a read that follows each answer.
dom.window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}});
const React=app("react"),{createRoot}=app("react-dom/client"),ts=app("typescript");
const mjs=new Map();const cache=new Map();
/** ES modules cannot be required synchronously by the transpiled code: they are imported first. */
async function ready(file,seen=new Set()){
 if(seen.has(file)||!existsSync(file))return;seen.add(file);
 const src=readFileSync(file,"utf8");
 for(const [,name] of src.matchAll(/(?:from\s*|import\s*\(\s*|import\s+)"(\.[^"]+)"/g)){
  const t=path.resolve(path.dirname(file),name);
  if(/\.(css|json)$/.test(name))continue;
  if(name.endsWith(".mjs")){if(!mjs.has(t))mjs.set(t,await import(pathToFileURL(t).href));continue;}
  const f=[t,t+".ts",t+".tsx",t+"/index.ts",t+"/index.tsx"].find(x=>/\.tsx?$/.test(x)&&existsSync(x));if(f)await ready(f,seen);
 }
}
function load(file){
 if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);
 const req=name=>{
  if(name==="next/dynamic")return {__esModule:true,default:()=>()=>null};
  if(name==="next/navigation")return {useSearchParams:()=>null,usePathname:()=>"/workforce",useRouter:()=>({push(){},replace(){},refresh(){},prefetch(){}})};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch,...p})=>React.createElement("a",p,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  const t=path.resolve(path.dirname(file),name);
  if(mjs.has(t))return mjs.get(t);
  if(name.startsWith(".")&&!name.endsWith(".json")){const f=[t,t+".ts",t+".tsx",t+"/index.ts",t+"/index.tsx"].find(x=>/\.tsx?$/.test(x)&&existsSync(x));if(f)return load(f);}
  return name.startsWith(".")?from(name):app(name);
 };
 new Function("require","module","exports",out)(req,module,module.exports);return module.exports;
}
const id=n=>"00000000-0000-4000-8000-00000000000"+n;
/** Shows one home with every read answered (each after its own short wait, as on the network) and gives how often each address was asked. */
async function asked(file,name,props,answer){
 const count=new Map();
 globalThis.fetch=dom.window.fetch=async u=>{const url=String(u);count.set(url,(count.get(url)??0)+1);await new Promise(r=>setTimeout(r,count.size%9));
  const body=answer(url);return {ok:body!==undefined,status:body===undefined?404:200,headers:new Headers(),json:async()=>body??{},text:async()=>JSON.stringify(body??{})};};
 const f=path.join(root,"apps/web",file);await ready(f);
 const host=dom.window.document.createElement("div");dom.window.document.body.append(host);const r=createRoot(host);
 r.render(React.createElement(load(f)[name],props));await new Promise(x=>setTimeout(x,900));
 const text=host.textContent;
 r.unmount();
 return {count,text};
}
const often=(count,part)=>[...count].filter(([u])=>u.includes(part)).reduce((n,[,c])=>n+c,0);

test("the laboratory home shows the value in force and says when a correction of it waits",async()=>{
 const order=n=>({orderId:id(n),patientId:id(n),status:"VERIFIED",priority:"ROUTINE",testCodes:["T"],testNames:["Test"],requestedAt:"2026-12-22T08:0"+n+":00Z",releasedAt:"2026-12-22T09:00:00Z"});
 const value=(n,x,beingCorrected)=>({orderId:id(n),valueNumeric:x,unit:"mmol/L",status:"VERIFIED",beingCorrected});
 for(const [lang,word] of [["en","Being corrected"],["fr","En cours de correction"]]){
  const {text}=await asked("components/dashboards/diagnostics/DiagnosticsDashboard.tsx","DiagnosticsDashboard",{role:"laboratory",lang,sessionKey:"s",user:"Test"},
   u=>u.includes("/orders/status/VERIFIED")?{orders:[1,2].map(order)}:u.includes("results/first/")?{results:[value(1,"5.2",false),value(2,"6.1",true)]}:u.includes("day-figures")?{today:{},previousDay:{},late:0}:u.includes("/api/lab/")?{orders:[],results:[],analyzers:[]}:undefined);
  assert.ok(text.includes("5.2 mmol/L"));assert.ok(text.includes("6.1 mmol/L"+word));assert.equal(text.split(word).length-1,1);
 }
});
test("tests in progress count the samples of the worklist the tile opens",()=>{
 const java=readFileSync(path.join(root,"services/clinical-core/src/main/java/org/medicuria/laboratory/LabAggregateService.java"),"utf8");
 assert.match(java,/s\.status='RECEIVED' AND o\.status<>'CANCELLED' AND \(o\.status<>'VERIFIED' OR EXISTS/);
 assert.match(readFileSync(path.join(root,"apps/web/components/dashboards/diagnostics/DiagnosticsDashboard.tsx"),"utf8"),/figure\("inProgress",known\(benchPhase\)\?v\.bench\.length:null\)/);
});
test("the laboratory home asks for the day's figures once, and for the latest results in one call",async()=>{
 const order=n=>({orderId:id(n),patientId:id(n),status:"VERIFIED",priority:"ROUTINE",testCodes:["T"],testNames:["Test"],requestedAt:"2026-12-22T08:0"+n+":00Z",releasedAt:"2026-12-22T09:00:00Z"});
 const {count}=await asked("components/dashboards/diagnostics/DiagnosticsDashboard.tsx","DiagnosticsDashboard",{role:"laboratory",lang:"en",sessionKey:"s",user:"Test"},
  u=>u.includes("/orders/status/VERIFIED")?{orders:[1,2,3,4,5].map(order)}:u.includes("day-figures")?{today:{},previousDay:{},late:0}:u.includes("/api/lab/")?{orders:[],results:[],analyzers:[]}:undefined);
 assert.equal(often(count,"day-figures"),1);
 assert.equal([...count.keys()].filter(u=>/orders\/[0-9a-f-]{36}\/results/.test(u)).length,0,"never one call per order");
 assert.ok(often(count,"results/first/")<=1);
 assert.deepEqual([...count].filter(([u,n])=>u.includes("/api/lab/")&&n>1),[]);
});

test("the pharmacy home asks for the chosen prescription and its cover once",async()=>{
 const {count}=await asked("components/dashboards/diagnostics/DiagnosticsDashboard.tsx","DiagnosticsDashboard",{role:"pharmacy",lang:"en",sessionKey:"p",user:"Test"},
  u=>/worklist|queue/.test(u)?[{orderRef:id(1),patientRef:id(2),productCode:"X",priority:"ROUTINE",stage:"verify",quantity:1}]:u.includes("/api/pharmacy/")?[]:u.includes("/prescription/")?{}:undefined);
 const twice=[...count].filter(([u,n])=>/prescription\/|pharmacy-cover|\/api\/pharmacy\//.test(u)&&n>1);
 assert.deepEqual(twice,[]);
 assert.equal(often(count,"prescription/"),1);
});

const kpis={outOfStockItems:3,vitalOut:[{itemId:id(7),title:"Suture kit"}],stockValueMinor:5000,stockValueCurrency:"XAF",stockValueByCategory:[{category:"LINEN",valueMinor:5000}]};
const stores=u=>u.includes("/office/kpis")?kpis:u.includes("reorder-suggestions")?{counts:{NOT_YET_BOUGHT:2}}:u.includes("delivery-performance")?{onTimePercent:null,bySupplier:[]}:u.includes("my-store")?{storeRef:null}:u.includes("/api/operations/proxy/M2")?[]:undefined;
for(const [role,props] of [["storekeeper",{area:"M22",profile:"R29"}],["procurement",{area:"M21"}],["manager",{area:"M22",profile:"R29M"}],["auditor",{area:"M22",profile:"R29A"}]])
 test("the "+role+" home asks for each stores list once and reports no failed read",async()=>{
  const {count,text}=await asked("components/stock-office/StockOfficePages.tsx","StockOfficeHome",{user:"Test",...props},stores);
  const twice=[...count].filter(([u,n])=>/proxy\/M2[12]\//.test(u)&&n>1);
  assert.deepEqual(twice,[]);
  assert.ok(often(count,"M22/stores/office/kpis")===1);
  assert.equal(often(count,"items-overview"),0,"the counts come from the service, not from a page of the item list");
  assert.doesNotMatch(text,/could not be read|Loading/);
  assert.match(text,/Suture kit/);
 });
test("a card whose service did not answer says so",async()=>{
 const real=globalThis.fetch;
 const {text}=await asked("components/stock-office/StockOfficePages.tsx","StockOfficeHome",{user:"Test",area:"M21"},u=>u.includes("budgets")?undefined:stores(u));
 assert.match(text,/could not be read/);
 // 22 December 2026: a figure that cannot be shown is said in words, never a bare dash, and the drawn queue panel keeps its heading when it is empty.
 assert.match(text,/Budget left\s*Not read/);assert.match(text,/Buying queue/);globalThis.fetch=real;
});
test("a long item list is read to its last page, a growing one by its latest page",async()=>{
 const seen=[];globalThis.fetch=dom.window.fetch=async u=>{const url=new URL(String(u),"https://hospital.test");seen.push(url.pathname+url.search);
  const from=Number(url.searchParams.get("offset")||0),n=Math.max(0,Math.min(Number(url.searchParams.get("limit")),850-from));
  return {ok:true,status:200,json:async()=>Array.from({length:n},(_,i)=>({itemId:from+i}))};};
 const {readList}=load(path.join(root,"apps/web/components/stock-office/stock-lists.ts"));
 const all=await readList("M22/stores/office/items-overview?limit=100");
 assert.equal(all.rows.length,850);assert.equal(all.more,false);assert.equal(new Set(all.rows.map(r=>r.itemId)).size,850);assert.equal(seen.length,5);
 const ledger=await readList("M22/stores/office/ledger?limit=100","gauze");
 assert.equal(ledger.rows.length,200);assert.equal(ledger.more,true);assert.match(seen.at(-1),/q=gauze/);
});
test("the gate home shows visitors, takes one step per press and says when a list is not in the job",async()=>{
 const pass=(n,status)=>({id:id(n),code:"ABCD-"+n,visitorName:"Visitor "+n,phone:null,wardLabel:"Ward A",validFrom:"2026-12-01T08:00:00Z",validUntil:"2099-12-22T18:00:00Z",status,checkedInAt:"2026-12-22T08:00:00Z"});
 const {count,text}=await asked("components/gate/GateHome.tsx","GateHome",{user:"Test"},
  u=>u.includes("visitors/on-site")?{items:[pass(2,"CHECKED_IN")]}:u.includes("visitors/passes")?{items:[pass(1,"ISSUED"),pass(2,"CHECKED_IN")],maxHours:3}:u.includes("visitors/blocked")?{items:[]}:undefined);
 for(const x of ["passes","on-site","blocked"])assert.equal(often(count,"visitors/"+x),1,x);
 assert.match(text,/Visitor 1/);assert.match(text,/Check out/);assert.equal(text.match(/Visitor 2/g).length,1,"a visitor inside is listed once");
 assert.doesNotMatch(text,/payroll|leave|Today's arrivals|could not be read/i);
 assert.equal([...count.keys()].filter(u=>/leave|payroll|arrivals|staff\?/.test(u)).length,0);
});
