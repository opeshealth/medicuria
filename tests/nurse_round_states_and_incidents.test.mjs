/** The medication round as a nurse reads it (26 December 2026): a wristband that cannot be verified, a late dose that waits for the pharmacy, a witness the hospital asks for, a refused dose, and the way from Tasks to Incidents. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><div id=root></div>",{url:"https://hospital.test/workforce/nurse"});
for(const k of ["document","HTMLElement","HTMLDialogElement","HTMLInputElement","Element","Node","Event","MouseEvent","CustomEvent","localStorage","sessionStorage"])if(dom.window[k])globalThis[k]=dom.window[k];
globalThis.window=dom.window;globalThis.location=dom.window.location;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
dom.window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});dom.window.scrollTo=()=>{};
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React,h=React.createElement;
let lang="en",sheet=null;
const cache=new Map();
const load=relative=>{
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/")||name.startsWith("react-dom"))return app(name);
  if(/app-shell\/lang-sync$/.test(name))return {useShellLanguage:()=>[lang,()=>{}]};
  // The sheet is read as it is handed to the printer.
  if(name==="./NursePrintSheet")return {...load("apps/web/components/nursing/NursePrintSheet.tsx"),NurseSheetButton:p=>{sheet=p.make;return null;}};
  if(name==="next/navigation")return {useRouter:()=>({push(){},replace(){}}),useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/workforce/nurse"};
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
};
const P="b0000000-0000-4000-8000-000000000001",id=n=>"d0000000-0000-4000-8000-00000000000"+n;
const coded=c=>"urn:synthetic | "+c;
const dose=(n,name,more={})=>({doseId:id(n),patientId:P,encounterId:null,orderId:id(9),orderVersion:1,medicationDisplay:name,medication:coded("M"+n),scheduledAt:"2026-12-26T07:08:00Z",overdue:false,late:false,status:"DUE",doseValue:"10",unit:coded("MG"),route:coded("PO"),
 lastGivenAt:null,reason:null,prescriberId:null,pharmacyState:"RELEASED",witnessRequired:false,controlled:false,recordNumber:"SYN-1",ward:"W",bed:"1",weight:null,record:null,...more});
/** The service as the page meets it: the round, the chart, the hospital's lists, and a check that refuses the scan. */
function serve(doses){
 const sent=[];
 globalThis.fetch=async(input,init={})=>{
  const p=String(input?.url??input).replace("https://hospital.test",""),body=init.body?JSON.parse(init.body):null;let r={items:[]},status=200;
  if((init.method??"GET")==="POST")sent.push({p,body});
  if(/proxy\/worklist/.test(p))r={items:doses.filter(d=>d.status==="DUE"),total:doses.length,overdue:doses.filter(d=>d.overdue).length};
  else if(/proxy\/mar\//.test(p))r={patientId:P,ward:"W",bed:"1",recordNumber:"SYN-1",weight:null,doses};
  else if(/proxy\/pickLists/.test(p))r={identityMethods:[{code:"MANUAL",manual:true},{code:"SCAN",manual:false}],reasonCodes:{HELD:["H"],REFUSED:["R"],OMITTED:["O"],LATE:["L"],CORRECTION:["C"]},labels:{},administrationSites:[],escalationRequiredOutcomes:[],bedsideWitnessPin:true,manualDoseSecondPerson:true,batchAndExpiryRequired:false,mayRecordDoses:true};
  else if(/proxy\/check\//.test(p)){status=503;r={status:503,code:"bedside_verification_unavailable"};}
  else if(/allerg/.test(p))r={patientId:P,assessmentState:"NO_KNOWN_ALLERGIES",safetyRevision:1,entries:[]};
  return new Response(JSON.stringify(r),{status,headers:{"content-type":"application/json"}});
 };
 return sent;
}
const settle=()=>act(async()=>{for(let i=0;i<30;i++)await new Promise(r=>setTimeout(r,2));});
async function round(l,doses,work){lang=l;const sent=serve(doses),R=load("apps/web/components/nursing/NurseMedicationRound.tsx"),rootEl=createRoot(document.getElementById("root"));
 try{await act(async()=>rootEl.render(h(R.default??R.NurseMedicationRound)));await settle();await work(sent);}finally{await act(async()=>rootEl.unmount());}}
const buttons=()=>[...document.querySelectorAll("button")],text=()=>document.body.textContent.replace(/\s+/g," ");
const press=async(word,within=document)=>{const e=[...within.querySelectorAll("button")].find(b=>b.textContent.trim()===word);assert.ok(e,"no button "+word+" among "+buttons().map(b=>b.textContent.trim()).join(" | "));await act(async()=>e.click());await settle();};
const type=(q,v)=>act(async()=>{const e=document.getElementById(q);assert.ok(e,"no field "+q);const proto=e.tagName==="SELECT"?dom.window.HTMLSelectElement:dom.window.HTMLInputElement;Object.getOwnPropertyDescriptor(proto.prototype,"value").set.call(e,v);e.dispatchEvent(new dom.window.Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}));});
const card=name=>[...document.querySelectorAll("[data-dose-status]")].find(c=>c.textContent.includes(name));
const W={en:{check:"Check",give:"Give dose",scan:"Scan wristband",ok:"Identity confirmed",rec:"Record as given",no:"Not given",save:"Record",match:"Name and date of birth match"},
 fr:{check:"Vérifier",give:"Donner la dose",scan:"Scanner le bracelet",ok:"Identité confirmée",rec:"Enregistrer comme donné",no:"Non donné",save:"Enregistrer",match:"Le nom et la date de naissance correspondent"}};

for(const l of ["en","fr"]){
 const w=W[l];
 test(l+": a wristband that cannot be verified says so, names the other way and keeps what was typed",()=>round(l,[dose(1,"Alpha")],async sent=>{
  await press(w.give);await press(w.scan);await type("mr-ids","X1");await press(w.ok);
  await type("mr-com","typed text");await press(w.rec);
  assert.equal(sent.filter(x=>/proxy\/check\//.test(x.p)).length,1);assert.equal(sent.filter(x=>/administer/.test(x.p)).length,0);
  assert.match(text(),l==="en"?/The wristband could not be checked, so nothing was recorded\. Scan it again, or press “Name and date of birth match”/:/Le bracelet n’a pas pu être vérifié : rien n’a été enregistré/);
  assert.doesNotMatch(text(),/No answer came back|Aucune réponse n’est arrivée/);
  assert.ok(buttons().some(b=>b.textContent.trim()===w.match),"the other way is offered again");
  assert.equal(document.getElementById("mr-com").value,"typed text");
 }));
 test(l+": a late dose that waits for the pharmacy is overdue, and still says that it waits",()=>round(l,[dose(1,"Alpha",{overdue:true,late:true,pharmacyState:"AWAITING"}),dose(2,"Beta",{pharmacyState:"AWAITING"})],async()=>{
  const chip=word=>buttons().find(b=>b.textContent.trim().startsWith(word)&&/\d$/.test(b.textContent.trim())).textContent.trim().slice(word.length).trim();
  const late=l==="en"?"Overdue":"En retard",wait=l==="en"?"Awaiting pharmacy":"Attente pharmacie";
  assert.equal(chip(late),"1");assert.equal(chip(wait),"1");
  const [a,b]=["Alpha","Beta"].map(n=>[...document.querySelectorAll("tbody tr")].find(r=>r.textContent.includes(n)));
  assert.ok(a.textContent.includes(late)&&a.textContent.includes(wait));assert.ok(!b.textContent.includes(late)&&b.textContent.includes(wait));
  assert.ok(a.textContent.includes(w.check),"waiting for the pharmacy is still looked at first");
 }));
 test(l+": only a controlled medicine is called controlled, and both ask for the witness",()=>round(l,[dose(1,"Alpha",{witnessRequired:true,controlled:false}),dose(2,"Beta",{witnessRequired:true,controlled:true}),dose(3,"Gamma",{witnessRequired:true,controlled:undefined})],async()=>{
  const words=l==="en"?/Controlled medicine:/:/Médicament contrôlé/,own=l==="en"?/This hospital asks for a witness for this medicine/:/Cet hôpital demande un témoin pour ce médicament/;
  await press(w.give);
  for(const [n,controlled] of [["Alpha",false],["Beta",true],["Gamma",true]]){
   if(!card(n).querySelector("#mr-amt"))await press(l==="en"?"Give":"Donner",card(n));
   assert.equal(words.test(card(n).textContent),controlled,n);assert.equal(own.test(card(n).textContent),!controlled,n);assert.ok(card(n).querySelector("#mr-wpin"),n);
  }
 }));
 test(l+": a dose not given is never shown as done or merely held, and its button has the right word",()=>round(l,[dose(1,"Alpha"),dose(2,"Beta",{status:"REFUSED",record:{outcome:"REFUSED"}}),dose(3,"Gamma",{status:"OMITTED",record:{outcome:"OMITTED"}}),dose(4,"Delta",{status:"HELD",record:{outcome:"HELD"}})],async()=>{
  await press(w.give);const state=n=>card(n).firstChild.lastChild;
  assert.equal(state("Beta").textContent.trim(),l==="en"?"Refused":"Refusé");assert.equal(state("Gamma").textContent.trim(),w.no);assert.equal(state("Delta").textContent.trim(),l==="en"?"Held":"Suspendu");
  for(const n of ["Beta","Gamma","Delta"])assert.doesNotMatch(state(n).outerHTML,/lucide-check/,n);
  await press(w.no,card("Alpha"));assert.ok(!text().includes("Dossier"));assert.ok(buttons().some(b=>b.textContent.trim()===w.save));
 }));
}
test("the printed register keeps every dose with a witness and marks those the hospital asks for",()=>round("en",[dose(1,"Alpha",{witnessRequired:true,controlled:false}),dose(2,"Beta",{witnessRequired:true,controlled:true}),dose(3,"Gamma",{witnessRequired:true,controlled:undefined}),dose(4,"Delta")],async()=>{
 for(const [l,mark] of [["en","witness asked by the hospital"],["fr","témoin demandé par l’hôpital"]])assert.deepEqual(sheet(l).rows.map(r=>r[1]).sort(),["Alpha ("+mark+")","Beta","Gamma"],l);
}));
test("the nurse's Tasks lead to the nurse's own page Incidents, others to the incident desk",()=>{
 const x=readFileSync(path.join(root,"apps/web/components/nursing/NursingWorkbench.tsx"),"utf8"),nav=readFileSync(path.join(root,"apps/web/lib/app-shell/role-nav.json"),"utf8");
 const own=/const NURSE_INCIDENTS="([^"]+)"/.exec(x)?.[1];assert.ok(own&&nav.includes('"href": "'+own+'"'),"a page of the nurse menu");
 assert.match(x,/href=\{drawnOnly\?NURSE_INCIDENTS:screenPath\("M40-S02"\)\} data-report-incident/);
});
test("the service says which medicine is controlled, and the contract names it",()=>{
 const c=JSON.parse(readFileSync(path.join(root,"contracts/openapi/medicuria-m09-medication-administration-v1.json"),"utf8"));
 assert.deepEqual(c.components.schemas.DoseOnRound.properties.controlled.type,["boolean","null"]);assert.equal(JSON.stringify(c).split('"controlled":{').length,3,"round and chart");
 assert.match(readFileSync(path.join(root,"services/clinical-core/src/main/java/org/medicuria/doseadministration/DoseAdministrationJdbc.java"),"utf8"),/m\.put\("controlled",o\.alertFlags\(\)==null\?null:\(Object\)o\.alertFlags\(\)\.contains\(CONTROLLED_FLAG\)\)/);
});
