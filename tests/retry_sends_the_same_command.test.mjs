// A retry after a lost reply sends exactly the same command: same id, same time. Otherwise the service refuses it as another command, or does it twice.
// The real drawers are drawn in jsdom; only the network is replaced. Synthetic values only.
import test from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";
import {saveTriageAllergy} from "../apps/web/lib/triage/allergy-answer.mjs";
import {keptCommands} from "../apps/web/lib/uuid.ts";

const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const web=createRequire(path.join(root,"apps/web/package.json")),ts=web("typescript");
const read=p=>readFileSync(path.join(root,p),"utf8").replace(/\r\n/g,"\n");
const tick=(ms=0)=>new Promise(r=>setTimeout(r,ms));
const classes=new Proxy({},{get:(_,k)=>k==="__esModule"?false:String(k)});
/** Loads a file of the web app with its own imports; `stubs` replace a module by the end of its name. */
function loader(stubs){
 const files=new Map();
 const load=file=>{
  if(files.has(file))return files.get(file).exports;
  const mod={exports:{}};files.set(file,mod);
  if(file.endsWith(".json")){mod.exports=JSON.parse(readFileSync(file,"utf8"));return mod.exports;}
  const js=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file.replace(/\.mjs$/,".ts"),compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  new Function("require","module","exports",js)(name=>{
   if(name.endsWith(".css"))return classes;
   for(const [end,value] of Object.entries(stubs))if(name===end||name.endsWith("/"+end))return value;
   if(!name.startsWith("."))return web(name);
   const base=path.resolve(path.dirname(file),name);
   for(const end of ["",".ts",".tsx",".mjs","/index.ts","/index.tsx"])if(existsSync(base+end)&&/\.\w+$/.test(base+end))return load(base+end);
   throw new Error("not found: "+name+" from "+file);
  },mod,mod.exports);
  return mod.exports;
 };
 return p=>load(path.join(root,p));
}
/** Draws one component; act() runs a step, choose() and press() work as a person does. */
async function draw(file,name,props,stubs){
 const {JSDOM}=createRequire(path.join(root,"package.json"))("jsdom");
 const dom=new JSDOM("<!doctype html><html lang='en'><body><div id='app'></div></body></html>",{url:"https://web.hospital.test/workforce",pretendToBeVisual:true}),w=dom.window;
 w.HTMLDialogElement.prototype.showModal??=function(){this.setAttribute("open","");};w.HTMLDialogElement.prototype.close??=function(){this.removeAttribute("open");};
 const put={window:w,document:w.document,navigator:w.navigator,requestAnimationFrame:w.requestAnimationFrame.bind(w),IS_REACT_ACT_ENVIRONMENT:true,HTMLElement:w.HTMLElement,localStorage:w.localStorage,sessionStorage:w.sessionStorage,CustomEvent:w.CustomEvent,Event:w.Event,
  fetch:async()=>new Response("{}",{status:404,headers:{"Content-Type":"application/json"}})};
 const old={};for(const [k,v] of Object.entries(put)){old[k]=Object.getOwnPropertyDescriptor(globalThis,k);Object.defineProperty(globalThis,k,{value:v,configurable:true,writable:true});}
 const React=web("react"),{createRoot}=web("react-dom/client"),Component=loader(stubs)(file)[name],app=createRoot(w.document.getElementById("app"));
 const act=f=>React.act(async()=>{await f();await tick(5);});
 await act(()=>app.render(React.createElement(Component,props)));
 return {w,act,text:()=>w.document.body.textContent,
  choose:(id,value)=>act(()=>{const e=w.document.getElementById(id);assert.ok(e,id);const p=e.tagName==="SELECT"?w.HTMLSelectElement:w.HTMLInputElement;Object.getOwnPropertyDescriptor(p.prototype,"value").set.call(e,value);e.dispatchEvent(new w.Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}));}),
  press:label=>act(()=>{const b=[...w.document.querySelectorAll("button")].find(x=>x.textContent.trim()===label);assert.ok(b,"button "+label);assert.equal(b.disabled,false,label+" can be pressed");b.click();}),
  has:label=>[...w.document.querySelectorAll("button")].some(x=>x.textContent.trim()===label),
  close:async()=>{await act(()=>app.unmount());for(const k of Object.keys(put))old[k]?Object.defineProperty(globalThis,k,old[k]):delete globalThis[k];w.close();}};
}
const DIR="apps/web/components/dashboards/doctor/drawn/",LOST={ok:false,status:0,error:"unavailable"};

test("a kept command is the same until a definite answer; a changed one is another command",()=>{
 const kept=keptCommands();let n=0;const make=()=>({commandId:"c"+(++n)});
 const first=kept.of("a",make);
 for(const s of [0,500,503,401]){kept.settle("a",s);assert.equal(kept.of("a",make),first,String(s));}
 assert.notEqual(kept.of("b",make).commandId,first.commandId);
 kept.settle("a",409);assert.notEqual(kept.of("a",make).commandId,first.commandId);
});
test("hold or cancel a medicine: the retry after a lost reply repeats the command, a changed one is new",async()=>{
 const sent=[],answers=[LOST,LOST,{ok:false,status:409,error:"version_conflict"},{ok:true,status:200,data:{}}];
 const medicationCall=async(method,route,body)=>{if(method==="GET")return {ok:true,status:200,data:{items:[{orderId:"o-1",version:3,medication:"Synthetic medicine",status:"AUTHORIZED"}]}};sent.push(structuredClone(body));return answers.shift();};
 const p=await draw(DIR+"DoctorOrderForms.tsx","HoldMedicineDrawer",{lang:"en",onClose(){}},{"lib/medication/client":{medicationCall}});
 try{
  await p.choose("hm-med","o-1");await p.choose("hm-why","CLINICAL_DECISION");
  await p.press("Confirm");await tick(15);await p.press("Confirm");
  assert.deepEqual(sent[1],sent[0],"same id and same effective time");
  await p.choose("hm-act","CANCEL");await p.press("Confirm");
  assert.notEqual(sent[2].commandId,sent[0].commandId);assert.equal(sent[2].action,"CANCEL");
  await tick(15);await p.press("Confirm");
  assert.notEqual(sent[3].commandId,sent[2].commandId,"a refused command is finished");assert.notEqual(sent[3].effectiveAt,sent[2].effectiveAt);
 }finally{await p.close();}
});
test("an unknown emergency patient: a reason that is not recorded stays open, and the retry sends the same command without registering again",async()=>{
 const sent=[],told=[],reasons=[LOST,{ok:false,status:503,error:"unavailable"},{ok:true,status:200,data:{}}];
 const bff=async(area,method,route,opts)=>{if(method==="GET")return {ok:false,status:404,error:"not_found"};sent.push([route,opts.body]);return route==="register"?{ok:true,status:200,data:{patientId:"11111111-1111-4111-8111-111111111111"}}:reasons.shift();};
 const real=loader({})("apps/web/lib/clinical-bff.ts");
 const p=await draw(DIR+"PatientActions.tsx","RegisterDrawer",{lang:"en",onClose(){},onDone:m=>told.push(m)},{"lib/clinical-bff":{...real,bff},"next/link":{__esModule:true,default:({children})=>children}});
 try{
  await p.press("Unknown emergency patient");await p.choose("pa-r-sex","male");await p.press("Register");
  assert.deepEqual(sent.map(x=>x[0]),["register","provisional-reason/11111111-1111-4111-8111-111111111111"]);
  assert.match(p.text(),/Registered, but the provisional reason was not recorded/);assert.deepEqual(told,[],"not said to be finished");
  assert.equal(p.has("Register"),false,"nobody is registered a second time");
  await p.press("Try again");await p.press("Try again");
  assert.equal(sent.filter(x=>x[0]==="register").length,1);
  assert.deepEqual(sent[2],sent[1]);assert.deepEqual(sent[3],sent[1]);
  assert.equal(told.length,1);assert.doesNotMatch(p.text(),/was not recorded/);
 }finally{await p.close();}
});
test("medication round: a dose not given and an allergy keep their command after a lost reply",()=>{
 const s=read("apps/web/components/nursing/NurseMedicationRound.tsx");
 const part=(a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>0&&j>i,a);return s.slice(i,j);};
 assert.match(part("async function send<","/** This screen"),/if\(r\.status>0&&r\.status<500&&r\.status!==401\)delete pending/,"any 5xx keeps the id");
 assert.match(read("apps/web/components/dose-administration/DoseAdministrationWorkbench.tsx"),/if\(r\.status>0&&r\.status<500&&r\.status!==401\)delete pending/);
 const outcome=part("const recordNotGiven=","// ---- correction note");
 assert.match(outcome,/kept\.of\(intent,/);assert.match(outcome,/kept\.settle\(intent,r\.status\)/);
 const allergy=part("const saveAllergy=","// ---- give ----");
 assert.match(allergy,/allergyIds\.id\(intent\)/);assert.match(allergy,/allergyIds\.settle\(intent,r\.status\)/);assert.doesNotMatch(allergy,/newCommand\(\)/);
});
test("the allergy answer of a triage: a lost reply repeats the same command once, a refusal is not repeated",async()=>{
 const save=async answers=>{const sent=[];const r=await saveTriageAllergy({patientId:"P-1",answer:"penicillin",known:null,commandId:"c-1",call:async(_,route,o)=>{sent.push(structuredClone([route,o.body]));const a=answers.shift();if(a===undefined)throw new Error("lost");return a;}});return [r,sent];};
 for(const lost of [LOST,{ok:false,status:503},undefined]){
  const [r,sent]=await save([lost,{ok:true,status:200}]);
  assert.equal(r,"saved");assert.equal(sent.length,2);assert.deepEqual(sent[1],sent[0]);
 }
 const [r,sent]=await save([{ok:false,status:409},{ok:true,status:200}]);assert.equal(r,"todo");assert.equal(sent.length,1,"a refusal is final");
 const [r2,sent2]=await save([LOST,LOST]);assert.equal(r2,"todo");assert.equal(sent2.length,2,"then a person adds it");
});
test("bed release, reminders and the emptied handover draft keep one command id until a definite answer",()=>{
 const part=(f,a,b)=>{const s=read(f),i=s.indexOf(a),j=s.indexOf(b,i);assert.ok(i>0&&j>i,f+" "+a);return s.slice(i,j);};
 const panel="apps/web/components/nursing/NurseTaskPanel.tsx";
 for(const [f,a,b,ids] of [[DIR+"DoctorInpatients.tsx","const bedRelease=async","const bedNeedsCleaning=","releaseIds"],[DIR+"DoctorTasks.tsx","const remindTask=async","/** One task as drawn","reminderIds"],
  [DIR+"DoctorTasks.tsx","const remindNow=async","const markDone=","reminderIds"],[panel,"const remind=async","const events=","reminderIds"]]){
  const code=part(f,a,b);
  assert.match(code,new RegExp(ids+"\\.id\\(intent\\)"),f);assert.match(code,new RegExp(ids+"\\.settle\\(intent,r\\.status\\)"),f);assert.doesNotMatch(code,/uuidV4\(/,f);
 }
 const clear=part(DIR+"DoctorHandover.tsx","const emptyDraft=async","// The results the sender");
 assert.match(clear,/const body=\{commandId:uuidV4\(\),expectedRevision:revision\.current\}/);assert.equal(clear.split('"handover-draft/clear",body').length,3,"the same body, once more");
});
