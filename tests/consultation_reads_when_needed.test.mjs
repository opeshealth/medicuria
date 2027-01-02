// What the consultation page asks for when it opens (owner, 26 December 2026: the page starts too many reads at once). Synthetic values only.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><div id=root></div>",{url:"https://hospital.test/workforce/consultation",pretendToBeVisual:true});
for(const k of ["document","HTMLElement","HTMLDialogElement","Element","Node","Event","MouseEvent","CustomEvent"])if(dom.window[k])globalThis[k]=dom.window[k];
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;globalThis.requestAnimationFrame=f=>setTimeout(f,0);
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
dom.window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});
globalThis.IntersectionObserver=class{observe(){}disconnect(){}};
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React,h=React.createElement;
const cache=new Map();
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/")||name.startsWith("react-dom"))return app(name);
  if(name==="next/navigation")return {useRouter:()=>({push(){},replace(){}}),useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/workforce/consultation"};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch:_p,onNavigate:_n,...p})=>h("a",p,children)};
  if(name==="next/dynamic")return {__esModule:true,default:()=>()=>null};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.startsWith(".")){
   const base=path.relative(root,path.resolve(path.dirname(file),name));
   const ext=["",".ts",".tsx","/index.ts","/index.tsx"].find(e=>existsSync(path.join(root,base+e))&&/\.[a-z]+$/.test(base+e));
   if(ext===undefined)throw Error("not found: "+name+" from "+relative);
   return /\.mjs$/.test(base+ext)?from(path.join(root,base+ext)):load(base+ext);
  }
  return from(name);
 },module,module.exports);return module.exports;
}
let asked=[];
function serve(answer){
 asked=[];
 globalThis.fetch=async input=>{const p=String(input?.url??input).replace("https://hospital.test","");asked.push(p);const [status,body]=await answer(p);
  return new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});};
}
const wait=ms=>act(async()=>{await new Promise(r=>setTimeout(r,ms));});
const P="b0000000-0000-4000-8000-000000000001",V="c0000000-0000-4000-8000-000000000001",OLD="c0000000-0000-4000-8000-000000000002";
const rx=(n,encounterId)=>({orderId:"d0000000-0000-4000-8000-00000000000"+n,patientId:P,encounterId,medication:"Synthetic medicine "+n,status:"AUTHORIZED",dose:"1",doseUnit:"TABLET"});
const RX=[rx(1,V),rx(2,OLD),rx(3,OLD),rx(4,OLD)];
const hospital=p=>/patientOrders/.test(p)?[200,{items:RX}]
 :/\/dispenses$/.test(p)?[200,{dispenses:[{dispenseId:"e1",status:"HANDED_OVER",quantity:"9",unit:"TABLET",handedOverAt:"2026-12-24T09:00:00Z"}]}]
 :/observations\?code=HEART_RATE/.test(p)?[200,{data:{observations:[{id:"o1",code:"HEART_RATE",value:"81",unit:"/min",measuredAt:"2026-12-24T08:00:00Z",status:"VERIFIED"}]}}]
 :/allergies\/proxy\/summary/.test(p)?[200,{patientId:P,assessmentState:"NO_KNOWN_ALLERGIES",entries:[]}]
 :/note-index/.test(p)?[200,{data:{notes:[]}}]:/lineage|diagnoses\/proxy\/patient/.test(p)?[200,{diagnoses:[]}]
 :/config\/TEST/.test(p)?[200,{versions:[]}]:/practitioners\/all/.test(p)?[200,{practitioners:[]}]
 :/lab\/proxy\/patients/.test(p)?[200,{orders:[]}]:/names\?ids/.test(p)?[200,{items:[{patientId:P,legalName:"SYNTHETIC One",dateOfBirth:"1990-01-01"}]}]:[200,{items:[]}];
/** The joint read of the vital signs, put together from the answer for each code; a code without readings is an empty list, as the service says it. */
const together=async(p,answer)=>{
 const lists=[];
 for(const code of new URL(p,"https://hospital.test").searchParams.get("codes").split(",")){
  const rows=(await answer(p.split("/observation-lists")[0]+"/observations?code="+code+"&limit=100"))[1].data?.observations??[];lists.push({code,observations:rows,nextCursor:null});}
 return [200,{data:{lists}}];
};
/** The consultation page as the doctor opens it: `show` changes the view. */
async function openChart(answer=hospital,locale="en"){
 serve(async p=>/observation-lists/.test(p)&&!answer.joint?together(p,answer):answer(p));
 const Chart=load("apps/web/components/consultation/ConsultationOverview.tsx").default;
 const host=document.createElement("div");document.body.append(host);const at=createRoot(host);
 const show=view=>act(async()=>{at.render(h(Chart,{patientId:P,encounterId:V,locale,page:{view,setView(){},triage:null,triageRead:null,noTests:{on:false,set(){}},onUnsent(){}}}));});
 await show("one");await wait(250);
 return {host,show,close:async()=>{await act(async()=>at.unmount());host.remove();}};
}
const LATER=[/referrals\/proxy\/page/,/appointments\/page/,/scheduling\/proxy\/follow-ups/];
const dispensed=()=>asked.filter(p=>/\/dispenses$/.test(p));

test("the drawn page does not ask for what only the full record shows; safety reads start at once",async()=>{
 const chart=await openChart();
 for(const list of LATER)assert.ok(!asked.some(p=>list.test(p)),list+" waits for the full record");
 assert.deepEqual(dispensed(),["/api/pharmacy/proxy/orders/"+RX[0].orderId+"/dispenses"],"only the prescription of this visit");
 for(const now of [/allergies\/proxy\/summary/,/lab\/proxy\/patients/,/imaging\/proxy\/patients\/[^/]+\/results/,/diagnoses\/proxy\/patient\//,/patientOrders/,/names\?ids/])assert.ok(asked.some(p=>now.test(p)),now+" is read at once");
 const signs=asked.filter(p=>/observation/.test(p));assert.equal(signs.length,1,"every vital sign in one read");
 assert.equal(new URL(signs[0],"https://hospital.test").searchParams.get("codes").split(",").length,12);
 assert.match(chart.host.textContent,/Given to patient/,"the page still says that the medicine was given");
 await chart.close();
});

test("the full record reads the rest when it opens, and again when it is opened again",async()=>{
 const chart=await openChart();asked=[];
 await chart.show("record");await wait(150);
 for(const list of LATER)assert.equal(asked.filter(p=>list.test(p)).length,1,String(list));
 assert.equal(dispensed().length,4,"the medicines of every visit");
 assert.ok(!asked.some(p=>/observation|allergies|patientOrders/.test(p)),"what is on screen is not asked again");
 await chart.show("one");asked=[];await chart.show("record");await wait(100);
 for(const list of LATER)assert.equal(asked.filter(p=>list.test(p)).length,1,"again: "+list);
 await chart.close();
});

test("the printed summary waits for the referrals and appointments",async()=>{
 let release;const held=new Promise(go=>{release=go;});
 const chart=await openChart(async p=>{if(/referrals\/proxy\/page/.test(p))await held;return hospital(p);});
 await act(async()=>{chart.host.querySelector("[data-open-drawer=print]").click();});await wait(300);
 assert.ok(asked.some(p=>/referrals\/proxy\/page/.test(p)),"asked when the summary opens");
 const print=()=>[...document.querySelectorAll("button")].find(b=>/Print \/ Export PDF/.test(b.textContent));
 assert.ok(print(),"the summary is open");assert.equal(print().disabled,true,"not printed with a list still on its way");
 release();await wait(150);assert.equal(print().disabled,false);
 await chart.close();
});

test("vital signs that were not read say so, each of them, and are never shown as absent",async()=>{
 const answer=p=>/observation-lists/.test(p)?[503,{}]:hospital(p);answer.joint=true;
 const chart=await openChart(answer);await wait(1500);
 assert.ok(!asked.some(p=>/observations\?code=/.test(p)),"a failure is not turned into twelve more reads");
 const tiles=[...chart.host.querySelectorAll(".cv1-vitals li")];assert.equal(tiles.length,6);
 for(const tile of tiles)assert.equal(tile.querySelector("b").textContent,"Not read");
 await chart.close();
});

test("Latest vitals says when the oxygen reading was taken on oxygen, in English and French",async()=>{
 const spo2=(code,value,hour)=>[200,{data:{observations:[{id:code,code,value,unit:"%",measuredAt:"2026-12-24T"+hour+":00:00Z",status:"VERIFIED"}]}}];
 // [locale, hour of the reading on oxygen, what the tile holds]; the reading on room air is of 09:00.
 for(const [locale,hour,value,words] of [["en","10","93 %","on oxygen"],["fr","10","93 %","sous oxygène"],["en","08","97 %",null]]){
  const chart=await openChart(p=>/code=SPO2_ROOM_AIR/.test(p)?spo2("SPO2_ROOM_AIR","97","09"):/code=SPO2_ON_OXYGEN/.test(p)?spo2("SPO2_ON_OXYGEN","93",hour):hospital(p),locale);
  await wait(150);
  const tile=[...chart.host.querySelectorAll(".cv1-vitals li")].find(x=>/SpO/.test(x.textContent));
  assert.equal(tile.querySelector("b").textContent,value);assert.equal(tile.querySelector("[data-vital-note]")?.textContent??null,words,locale+" "+hour);
  assert.equal(chart.host.querySelectorAll("[data-vital-note]").length,words?1:0,"no other sign carries the words");
  await chart.close();
 }
});
