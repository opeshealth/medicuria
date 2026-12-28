/** WORKFLOW-AUDIT 26 December 2026, inpatient stay: when the first dose of a ward patient is given, a medicine that is not available, and an as-needed medicine given again too soon. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
// The hospital's clock: without it the times below would depend on the computer that runs the test.
process.env.TZ="Africa/Douala";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><div id=root></div>",{url:"https://hospital.test/workforce/nurse"});
for(const k of ["document","HTMLElement","HTMLDialogElement","HTMLInputElement","Element","Node","Event","MouseEvent","CustomEvent","localStorage","sessionStorage"])if(dom.window[k])globalThis[k]=dom.window[k];
globalThis.window=dom.window;globalThis.location=dom.window.location;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
dom.window.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){}});dom.window.scrollTo=()=>{};
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React,h=React.createElement;
let lang="en";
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
const {parseBody,VERBS,handleMedicationRequest}=await import("../apps/web/lib/medication/medication-bff.mjs");
const read=p=>readFileSync(path.join(root,p),"utf8").replace(/\r\n/g,"\n");
const P="b0000000-0000-4000-8000-000000000001",O="e0000000-0000-4000-8000-000000000009",D="d0000000-0000-4000-8000-000000000001";
const settle=()=>act(async()=>{for(let i=0;i<30;i++)await new Promise(r=>setTimeout(r,2));});
const text=()=>document.body.textContent.replace(/\s+/g," ");
const press=async word=>{const e=[...document.querySelectorAll("button")].find(b=>b.textContent.trim()===word);assert.ok(e,"no button "+word+" in "+text());await act(async()=>e.click());await settle();};
const type=(q,v)=>act(async()=>{const e=document.getElementById(q);assert.ok(e,"no field "+q);const proto=e.tagName==="SELECT"?dom.window.HTMLSelectElement:dom.window.HTMLInputElement;Object.getOwnPropertyDescriptor(proto.prototype,"value").set.call(e,v);e.dispatchEvent(new dom.window.Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}));});
const show=async(element,work)=>{const r=createRoot(document.getElementById("root"));try{await act(async()=>r.render(element));await settle();await work(r);}finally{await act(async()=>r.unmount());}};
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});

// ---- the first dose of a patient in a bed ----
const now="2026-12-26T09:00:00Z",round="2026-12-27T07:00:00Z";
for(const l of ["en","fr"])test(l+": the prescriber sees when the first dose is given, and chooses now or the next round",async()=>{
 const C=load("apps/web/components/medication/FirstDoseChoice.tsx").FirstDoseChoice;let asked=[],answer=()=>json({nextRoundAt:round,nowAt:now}),chosen=[];
 globalThis.fetch=async u=>{asked.push(String(u));return answer();};
 const el=(frequency,priority)=>h(C,{id:"x",lang:l,frequency,priority,onPriority:p=>chosen.push(p)});
 await show(el("ONCE_DAILY","routine"),async r=>{
  assert.match(asked[0],/\/api\/medication\/proxy\/firstDose\/ONCE-DAILY$/);
  const [a,b]=document.querySelectorAll("input[type=radio]");assert.equal(b.checked,true,"the next round, as before, but now it is said");
  const line=b.closest("label").textContent;assert.match(line,l==="en"?/Next round/:/Prochaine tournée/);assert.match(line,/0?8:00/);assert.match(line,l==="en"?/in 22 hours/:/dans 22 heures/);
  assert.match(a.closest("label").textContent,l==="en"?/Now.*10:00/:/Maintenant.*10:00/);
  await act(async()=>a.click());assert.deepEqual(chosen,["asap"]);
  await act(async()=>r.render(el("ONCE_DAILY","asap")));await settle();
  assert.match(text(),l==="en"?/next doses then follow at equal intervals/:/doses suivantes sont ensuite données à intervalles égaux/);
  await act(async()=>document.querySelectorAll("input[type=radio]")[1].click());assert.deepEqual(chosen,["asap","routine"]);
  // Nothing to choose, no times known, and an answer that did not come.
  answer=()=>json({nextRoundAt:now,nowAt:now});await act(async()=>r.render(el("STAT","routine")));await settle();
  assert.equal(document.querySelectorAll("input[type=radio]").length,0);assert.match(text(),/10:00/);
  answer=()=>json({nextRoundAt:null,nowAt:null});await act(async()=>r.render(el("WEEKLY","routine")));await settle();
  assert.match(text(),l==="en"?/has no round times/:/n’a pas d’horaires de tournée/);
  answer=()=>json({code:"unavailable"},503);await act(async()=>r.render(el("BID","routine")));await settle();
  await act(async()=>{await new Promise(x=>setTimeout(x,900));}); // the read is asked once more before the failure is said
  assert.match(text(),l==="en"?/could not be read/:/n’a pas pu être lue/);assert.equal(document.querySelectorAll("input[type=radio]").length,2,"the choice stays");
 });
});
test("both prescription forms show it for a patient in a bed, outside the hidden details, never for an as-needed or take-home medicine",()=>{
 const d=read("apps/web/components/consultation/ConsultationDrawers.tsx"),w=read("apps/web/components/medication/MedicationWorkbench.tsx");
 assert.match(d,/const firstDose=patient\.inBed===true&&!rx\.asNeeded&&!rx\.takeHome;/);
 assert.ok(d.indexOf("{firstDose&&<FirstDoseChoice")>0&&d.indexOf("{firstDose&&<FirstDoseChoice")<d.indexOf("<MoreDetails lang={locale} show={(rx.priority"));
 assert.match(w,/\{inBed!==false&&!editor\.asNeeded&&<FirstDoseChoice/);
});
test("the web server passes the frequency only, to a person who may prescribe",async()=>{
 assert.equal(VERBS.firstDose?.cap,"medication:prescribe");assert.equal(VERBS.firstDose.path("twice-daily"),"/api/v1/medication/round-times/first-dose/twice-daily");
 const env={MEDICURIA_M08_ENABLED:"true",MEDICURIA_M08_AUTHORIZATION_REF:"SYNTHETIC-REF-1"};
 for(const bad of [null,"a/b","A_B","","x".repeat(47)])assert.equal((await handleMedicationRequest(new Request("https://hospital.test/x"),"firstDose",bad,null,{env})).status,404);
 const c=JSON.parse(read("contracts/openapi/medicuria-m08-medication-v1.json"));assert.ok(c.paths["/api/v1/medication/round-times/first-dose/{frequency}"].get);
});

// ---- the round ----
const item={doseId:D,patientId:P,encounterId:null,orderId:O,orderVersion:1,medicationDisplay:"Alpha",medication:"urn:synthetic | M1",scheduledAt:"2026-12-26T07:08:00Z",overdue:false,late:false,status:"DUE",doseValue:"10",unit:"urn:synthetic | MG",route:"urn:synthetic | PO",
 lastGivenAt:null,reason:null,prescriberId:null,pharmacyState:"RELEASED",witnessRequired:false,controlled:false,recordNumber:"SYN-1",ward:"W",bed:"1",weight:null,record:null};
const later=()=>new Date(Date.now()+3*3600_000).toISOString(),before=()=>new Date(Date.now()-3600_000).toISOString();
const prn=more=>({orderId:O,orderVersion:1,patientId:P,encounterId:P,prescriberId:P,medicationDisplay:"Paracetamol",doseValue:"500",unit:"MG",route:"PO",frequency:"EVERY_4_HOURS",need:"AS_NEEDED",lastGivenAt:before(),againFrom:null,ward:"W",bed:"1",...more});
function serve({items=[],loose=[],typedFor=[],tooSoon=false}){
 const sent=[];
 globalThis.fetch=async(input,init={})=>{
  const p=String(input?.url??input).replace("https://hospital.test",""),body=init.body?JSON.parse(init.body):null;
  if((init.method??"GET")==="POST")sent.push({p,body});
  if(/asNeededDose/.test(p))return tooSoon&&!body.earlyReason?json({status:409,code:"as_needed_too_soon"},409):json({orderId:O,doseId:D},201);
  if(/proxy\/worklist/.test(p))return json({items,total:items.length,overdue:0,withoutTimes:loose});
  if(/proxy\/mar\//.test(p))return json({patientId:P,ward:"W",bed:"1",recordNumber:"SYN-1",weight:null,doses:[item]});
  if(/proxy\/pickLists/.test(p))return json({identityMethods:[{code:"MANUAL",manual:true}],reasonCodes:{HELD:["H"],REFUSED:["R"],OMITTED:["MEDICINE_NOT_AVAILABLE"],LATE:["L"],CORRECTION:["C"]},labels:{},administrationSites:[],escalationRequiredOutcomes:typedFor,bedsideWitnessPin:true,manualDoseSecondPerson:true,batchAndExpiryRequired:false,mayRecordDoses:true});
  if(/allerg/.test(p))return json({patientId:P,assessmentState:"NO_KNOWN_ALLERGIES",safetyRevision:1,entries:[]});
  return json({items:[]});
 };
 return sent;
}
const onRound=(l,o,work)=>{lang=l;const sent=serve(o),R=load("apps/web/components/nursing/NurseMedicationRound.tsx");return show(h(R.default??R.NurseMedicationRound),()=>work(sent));};
const W={en:{give:"Give an as-needed dose now",go:"Give now with this reason",warn:/Given a short time ago/,line:/Paracetamol: last given .+ The prescribed interval ends /,open:"Give dose",match:"Name and date of birth match",ok:"Identity confirmed",no:"Not given",save:"Record"},
 fr:{give:"Donner une dose si besoin maintenant",go:"Donner maintenant avec ce motif",warn:/Donné il y a peu de temps/,line:/Paracetamol : dernière dose .+ L’intervalle prescrit se termine /,open:"Donner la dose",match:"Le nom et la date de naissance correspondent",ok:"Identité confirmée",no:"Non donné",save:"Enregistrer"}};
for(const l of ["en","fr"]){const w=W[l],calls=s=>s.filter(x=>/asNeededDose/.test(x.p));
 test(l+": an as-needed medicine given again too soon warns, asks why, and can then be given",()=>onRound(l,{loose:[prn({againFrom:later()})],tooSoon:true},async sent=>{
  await press(w.give);assert.equal(calls(sent).length,0,"warned before anything is sent");assert.match(text(),w.warn);assert.match(text(),w.line);
  await press(w.go);assert.equal(calls(sent).length,0,"a reason is needed");
  await type("mr-soon","Fever is back");await press(w.go);
  assert.equal(calls(sent).length,1);assert.equal(calls(sent)[0].body.earlyReason,"Fever is back");
 }));
 test(l+": a list that is out of date gets the same warning from the service",()=>onRound(l,{loose:[prn()],tooSoon:true},async sent=>{
  await press(w.give);assert.equal(calls(sent).length,1);assert.match(text(),w.warn);
  await type("mr-soon","Pain");await press(w.go);assert.equal(calls(sent).length,2);assert.equal(calls(sent)[1].body.earlyReason,"Pain");
 }));
 test(l+": after the interval nothing is asked",()=>onRound(l,{loose:[prn({againFrom:before()})]},async sent=>{
  await press(w.give);assert.equal(calls(sent).length,1);assert.deepEqual(Object.keys(calls(sent)[0].body),["commandId"]);assert.equal(document.querySelector("[data-m09-too-soon]"),null);
 }));
 test(l+": a medicine that is not available is recorded with its reason alone",()=>onRound(l,{items:[item]},async sent=>{
  await press(w.open);await press(w.match);await type("mr-idr","SCANNER_UNAVAILABLE");await press(w.ok);await press(w.no);await type("mr-why","OMITTED:MEDICINE_NOT_AVAILABLE");
  assert.equal(document.getElementById("mr-esc"),null);await press(w.save);
  const out=sent.filter(x=>/proxy\/outcome/.test(x.p));assert.equal(out.length,1);assert.equal(out[0].body.outcome,"OMITTED");assert.equal("escalationRef" in out[0].body,false);
 }));
}
test("the service never asks a typed reference for a dose not given, also under a policy approved earlier",()=>{
 const J="services/clinical-core/src/main/java/org/medicuria/doseadministration/",x=read(J+"DoseAdministrationJdbc.java"),m=read(J+"DoseAdministrationModel.java");
 assert.match(m,/typedReferenceOutcomes\(\)\{\s*Set<String> out=new TreeSet<>\(escalationRequiredOutcomes\);out\.remove\("OMITTED"\)/);
 assert.match(x,/if\(p\.typedReferenceOutcomes\(\)\.contains\(in\.outcome\(\)\)/);assert.match(x,/"escalationRequiredOutcomes",new ArrayList<Object>\(p\.typedReferenceOutcomes\(\)\)/);
 assert.match(read("apps/web/lib/clinical/first-day-setup.mjs"),/escalationRequiredOutcomes:\[\]/);
});
test("the reason is passed on, bounded, and kept on the dose; the witness and wristband steps are untouched",()=>{
 assert.ok(parseBody("asNeededDose",{commandId:O}));assert.ok(parseBody("asNeededDose",{commandId:O,earlyReason:"Fever is back"}));
 for(const earlyReason of ["x"," ","y".repeat(301),7,"a\nb"])assert.equal(parseBody("asNeededDose",{commandId:O,earlyReason}),null);
 assert.match(read("services/clinical-core/db/migration/V1520__m08_as_needed_dose_again_early.sql"),/ADD COLUMN early_reason text/);
 assert.match(read("services/clinical-core/db/undo/U1520__m08_as_needed_dose_again_early.sql"),/keep V1520/);
 const j=read("services/clinical-core/src/main/java/org/medicuria/medication/MedicationDoses.java");
 assert.match(j,/if\(early&&why==null\)throw new SafetyRefused\("as_needed_too_soon"\)/);
});
