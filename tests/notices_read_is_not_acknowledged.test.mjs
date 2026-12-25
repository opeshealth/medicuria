// 24 December 2026 (director's Notifications, also emergency and theatre): "Mark read" acknowledged the message and a refusal was silent, the text and the
// link of a message were not shown, and after "Mark all read" an urgent alert could no longer be acknowledged. Read and acknowledged stay apart.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/workforce/analytics/director?view=notices"});
for(const k of ["document","HTMLElement","Element","Node","Event","MouseEvent"])globalThis[k]=dom.window[k];
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React;
const cache=new Map();
let lang="en";
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/"))return app(name);
  if(name==="next/navigation")return {useRouter:()=>({push(){},replace(){}}),useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/workforce"};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch:_p,...p})=>React.createElement("a",p,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("/lang-sync"))return {useShellLanguage:()=>[lang,()=>{}],useShellLangSync(){},setShellLang(){}};
  if(name.endsWith("/clinical-bff"))return {csrfHeader:()=>({})};
  if(name.endsWith("/facility-profile"))return {useFacilityProfile:()=>({values:{},timeZone:"Africa/Douala"}),showTime:v=>String(v),facilityZone:()=>"Africa/Douala",facilityToday:()=>"2026-12-24",showDate:v=>String(v)};
  if(name.startsWith(".")){
   const base=path.relative(root,path.resolve(path.dirname(file),name));
   const ext=["",".ts",".tsx","/index.ts","/index.tsx"].find(e=>/\.[a-z]+$/.test(base+e)&&existsSync(path.join(root,base+e)));
   if(ext===undefined)throw Error("not found: "+name+" from "+relative);
   return /\.mjs$/.test(base+ext)?from(path.join(root,base+ext)):load(base+ext);
  }
  return from(name);
 },module,module.exports);return module.exports;
}
const tick=()=>act(async()=>{await new Promise(r=>setTimeout(r,20));});
const alert_={item_id:"a1",title:"Severe incident reported / Incident grave signalé",body:"A fall on the ward. / Une chute dans le service.",severity:"CRITICAL",state:"DELIVERED",actionRequired:true,noteRequired:false,created_at:"2026-12-24T08:00:00Z",deep_link:"/workforce/analytics/director?view=quality&key=i1"};
/** The service: marks read and acknowledges like the real one; answers can be overridden. */
async function open(rows,{ack,read}={}){
 const sent=[];
 globalThis.fetch=async(url,o={})=>{
  const say=(status,b)=>new Response(JSON.stringify(b),{status,headers:{"content-type":"application/json"}});
  if(o.method==="POST"){const body=JSON.parse(o.body);sent.push({url:String(url),body,key:o.headers["Idempotency-Key"]});
   if(String(url).endsWith("/inbox/read")){if(read)return say(read,{});for(const r of rows)if(body.itemIds.includes(r.item_id))r.read_at="2026-12-24T09:00:00Z";return say(200,{read:body.itemIds});}
   if(ack&&!(ack.until&&body.note))return say(ack.status,{error:ack.error});
   for(const r of rows)if(String(url).includes("/"+r.item_id+"/"))Object.assign(r,{state:"ACKNOWLEDGED",actionRequired:false,noteRequired:false});return say(200,{});}
  return say(200,rows);
 };
 const {NotificationsView}=load("apps/web/components/dashboards/dw/dw-inbox.tsx");
 const host=document.createElement("div");document.body.append(host);const page=createRoot(host);
 await act(async()=>page.render(React.createElement(NotificationsView)));await tick();
 const button=label=>[...host.querySelectorAll("button,a")].find(b=>b.textContent===label);
 return {host,sent,button,press:async label=>{const b=button(label);assert.ok(b,"button "+label+" in: "+host.textContent);await act(async()=>b.click());await tick();},close:()=>act(async()=>{page.unmount();host.remove();})};
}
test("an opened message shows its title in one language, its text and its link",async()=>{
 const p=await open([{...alert_}]);await p.press("Open");
 assert.match(p.host.textContent,/Severe incident reported/);assert.match(p.host.textContent,/A fall on the ward\./);
 assert.doesNotMatch(p.host.textContent,/Incident grave|Une chute/);
 assert.equal(p.button("Open").getAttribute("href"),alert_.deep_link);await p.close();
});
test("Mark read never acknowledges, and an urgent message that was read can still be acknowledged",async()=>{
 const p=await open([{...alert_}]);await p.press("Open");await p.press("Mark read");
 assert.deepEqual(p.sent.map(s=>s.url.replace(/.*M37\//,"")),["inbox/read"]);
 assert.ok(!p.button("Mark read"));await p.press("Acknowledge");
 assert.match(p.sent[1].url,/\/a1\/acknowledge$/);assert.match(p.host.textContent,/Acknowledged/);assert.ok(!p.button("Acknowledge"));await p.close();
});
test("after Mark all read the alert still says it waits for an acknowledgement",async()=>{
 const p=await open([{...alert_}]);await p.press("Mark all read");
 assert.match(p.host.textContent,/To acknowledge/);await p.press("Open");assert.ok(p.button("Acknowledge"));await p.close();
});
test("a refusal is said, and the retry after a lost answer is the same command",async()=>{
 const p=await open([{...alert_}],{ack:{status:503,error:"unavailable"},read:503});await p.press("Open");
 await p.press("Mark read");assert.match(p.host.querySelector("[role=alert]").textContent,/Not marked read/);
 await p.press("Acknowledge");assert.match(p.host.querySelector("[role=alert]").textContent,/Not acknowledged/);await p.press("Acknowledge");
 const keys=p.sent.filter(s=>s.url.endsWith("/acknowledge")).map(s=>s.key);assert.ok(keys[0]);assert.equal(keys[0],keys[1]);await p.close();
});
test("a note the hospital asks for is asked before anything is sent",async()=>{
 const p=await open([{...alert_,noteRequired:true}]);await p.press("Open");await p.press("Acknowledge");
 assert.equal(p.sent.length,0);assert.match(p.host.querySelector("[role=alert]").textContent,/Write what you did/);
 const field=p.host.querySelector("textarea");
 await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLTextAreaElement.prototype,"value").set.call(field,"Called the ward");field.dispatchEvent(new dom.window.Event("input",{bubbles:true}));});
 await p.press("Acknowledge");assert.deepEqual(p.sent[0].body,{note:"Called the ward"});await p.close();
});
test("a message without a title is named by its kind, and an ordinary one asks for nothing",async()=>{
 const p=await open([{item_id:"b1",title:null,template_ref:"M11_ORDER_RETURNED",severity:"LOW",state:"DELIVERED",actionRequired:false,created_at:null}]);
 assert.match(p.host.textContent,/Laboratory request returned/);assert.doesNotMatch(p.host.textContent,/M11_|To acknowledge/);
 await p.press("Open");assert.ok(!p.button("Acknowledge"));assert.ok(p.button("Mark read"));await p.close();
});
test("the reader's half of a bilingual title is shown; two numbers with a slash are not a translation",()=>{
 const {own}=load("apps/web/components/notifications/HomeUrgentAlerts.tsx");
 assert.equal(own("Approved / Approuvé",true),"Approuvé");assert.equal(own("Approved / Approuvé",false),"Approved");assert.equal(own("Beds 5 / 10 used",true),"Beds 5 / 10 used");
});
// 25 December 2026: "Mass casualty declared" stays DELIVERED for its other readers, so the service says acknowledged for this reader (EmergencyStatusNoticePgTest).
test("an announcement this person acknowledged, or of an emergency that is over, is calm on the home and in the inbox",async()=>{
 const drill={...alert_,title:"Mass casualty declared / Afflux massif déclaré",announcement:true};
 const {parseM37Inbox}=load("apps/web/lib/m37-client.ts");
 assert.equal(parseM37Inbox([{...drill,acknowledged:false}])[0].acked,false);
 assert.equal(parseM37Inbox([{...drill,acknowledged:true,actionRequired:false}])[0].acked,true);
 const calm=await open([{...drill,acknowledged:true,actionRequired:false}]);
 assert.match(calm.host.textContent,/Mass casualty declared/);assert.doesNotMatch(calm.host.textContent,/To acknowledge/);
 await calm.press("Open");assert.ok(!calm.button("Acknowledge"));await calm.close();
 const waits=await open([{...drill,acknowledged:false}]);assert.match(waits.host.textContent,/To acknowledge/);await waits.close();
});
test("the shared inbox client marks all read without acknowledging, and the home alert waits for the acknowledgement",()=>{
 const client=readFileSync(path.join(root,"apps/web/lib/m37-client.ts"),"utf8");
 assert.match(client.slice(client.indexOf("const markRead"),client.indexOf("return {...state")),/markNoticesRead\(ids\)/);
 const {parseM37Inbox}=load("apps/web/lib/m37-client.ts");
 const [n]=parseM37Inbox([{...alert_,read_at:"2026-12-24T09:00:00Z"}]);assert.deepEqual([n.read,n.acked],[true,false]);
});
