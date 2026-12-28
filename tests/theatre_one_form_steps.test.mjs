// The theatre case page (13-theatre.html): a booking takes its room and time in the same form, an "Open" on the booking page opens the case, the counts and
// the recovery checks of one step are saved together, and a job is only offered what the service accepts from it.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/workforce"});
globalThis.window=dom.window;globalThis.document=dom.window.document;globalThis.Event=dom.window.Event;globalThis.HTMLElement=dom.window.HTMLElement;globalThis.FormData=dom.window.FormData;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
dom.window.matchMedia??=()=>({matches:false,addEventListener(){},removeEventListener(){}});
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React,h=React.createElement;
const say=console.error;console.error=(...a)=>{if(!/not wrapped in act/.test(String(a[0])))say(...a);};
const pushed=[],papers=[],cache=new Map();
const router={push(to){pushed.push(String(to));},replace(){},refresh(){}};
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/")||name==="react-dom")return app(name);
  if(name==="next/navigation")return {useRouter:()=>router,useSearchParams:()=>new URLSearchParams(),usePathname:()=>"/workforce"};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch:_p,onNavigate:_n,...p})=>h("a",p,children)};
  // The one print engine is proved in one_print_engine; here only what the paper says is read.
  if(name.endsWith("print/PrintPreview"))return {printDocument:doc=>papers.push(doc),PrintPreview:()=>null};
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
const CASE="14000000-0000-4000-8000-00000000000a",PATIENT="24000000-0000-4000-8000-00000000000b",STAFF="34000000-0000-4000-8000-00000000000c";
const conf=(kind,code,labelEn,phase=null)=>({kind,code,phase,labelEn,labelFr:labelEn,requiresLaterality:false,status:"ACTIVE",usualMinutes:60});
const CONFIG=[conf("ROOM","R1","Room one"),conf("ROOM","R2","Room two"),conf("PROCEDURE","HERNIA","Hernia repair"),conf("COUNT_ITEM","SWAB","Swabs"),conf("COUNT_ITEM","NEEDLE","Needles"),
 conf("CHECKLIST_ITEM","S1","Identity","SIGN_IN"),conf("CHECKLIST_ITEM","S2","Names","TIME_OUT"),conf("CHECKLIST_ITEM","S3","Labels","SIGN_OUT"),
 conf("RECOVERY_CRITERION","AWAKE","Awake"),conf("RECOVERY_CRITERION","PAIN","Pain controlled"),conf("DESTINATION","WARD","Ward"),conf("MONITORING_FIELD","PULSE","Pulse")];
const ALL={schedule:true,cancel:true,consent:true,readiness:true,checklist:true,start:true,intraop:true,outcome:true,recovery:true};
const row=(state,more={})=>({caseId:CASE,patientRef:PATIENT,procedureCode:"HERNIA",laterality:"LEFT",surgeonId:STAFF,priority:"ELECTIVE",roomCode:"R1",scheduledStart:"2030-01-02T08:00:00Z",scheduledEnd:"2030-01-02T09:00:00Z",state,version:3,signIn:"OK",readinessConfirmed:true,...more});
const detail=(state,more={})=>({case:row(state),checklist:[],phaseStatus:{SIGN_IN:"OK",TIME_OUT:"OK",SIGN_OUT:"OK"},consentProofs:[],exceptions:[],readiness:[],anaesthesia:[],intraop:[],outcome:null,recovery:[],canRequestHandover:true,may:ALL,handoverRequest:null,handoverHistory:[],handover:null,audit:[],...more});
// jsdom has no modal dialogs; the page listens on the window for printing.
dom.window.HTMLDialogElement.prototype.showModal=function(){this.open=true;};dom.window.HTMLDialogElement.prototype.close=function(){this.open=false;};
for(const k of ["addEventListener","removeEventListener"])globalThis[k]??=dom.window[k].bind(dom.window);
let service={};const sent=[];
globalThis.fetch=async(url,init)=>{
 const p=String(url).replace(/^.*\/M14\//,""),reply=(v,status=200)=>({ok:status<400,status,headers:new Headers({"content-type":"application/json"}),json:async()=>v,text:async()=>JSON.stringify(v)});
 if(init?.method==="POST"&&String(url).includes("/M14/")){sent.push([p,JSON.parse(init.body)]);if(service.refuseBody?.(sent.at(-1)[1]))return reply({error:"stale_version"},409);const no=service.refuse?.[p];return no?reply({error:no},409):reply(p==="cases"?{caseId:CASE,state:"PROPOSED",version:1}:{});}
 if(p.startsWith("cssd/")&&service.cssd)return reply(service.cssd(p));
 if(service.blood&&/blood-bank\/proxy\/requests\?/.test(p))return reply(service.blood);
 if(p==="config")return reply(CONFIG);
 if(p==="config/status")return reply(Object.fromEntries(["ROOM","PROCEDURE","CHECKLIST_SIGN_IN","CHECKLIST_TIME_OUT","CHECKLIST_SIGN_OUT","MONITORING_FIELD","COUNT_ITEM","RECOVERY_CRITERION","DESTINATION"].map(k=>[k,1])));
 if(p.startsWith("cases?"))return reply(service.detail?[service.detail.case]:[row("BOOKED")]);
 if(p==="cases/"+CASE)return reply(service.detail??detail("BOOKED"));
 if(p==="theatre-requests")return reply({items:[],truncated:false});
 if(p==="handovers/receivers")return reply(service.receivers??[{receiverId:STAFF,shiftUntil:"2030-01-02T18:00:00Z"}]);
 if(p.startsWith("handovers/"))return reply([]);
 if(p==="facility-settings")return reply({settings:[{key:"theatre_recovery_score_to_leave",value:9},{key:"theatre_team_roles",value:[{code:"SURGEON",en:"Surgeon",fr:"Chirurgien"}]}]});
 if(p.endsWith("/medications")&&service.medicines)return service.medicines==="down"?reply({error:"unavailable"},503):reply({items:service.medicines});
 if(p.endsWith("/times")&&service.times)return reply({current:service.times,history:[service.times]});
 if(p.endsWith("/sets"))return reply(service.sets??[]);
 if(String(url).includes("/practitioners/all")&&service.noRegister)return reply({error:"forbidden"},403);
 if(String(url).includes("/staff-names")&&service.names)return reply({items:service.names});
 if(String(url).includes("/staff-directory")&&service.directory)return reply({items:service.directory});
 return reply({items:[],kinds:[],people:[],practitioners:[{practitionerId:STAFF,displayName:"Marie Test"}],current:null,history:[]});
};
const settle=()=>act(async()=>{await new Promise(r=>setTimeout(r,60));});
const setValue=(el,value)=>{const proto=el.tagName==="SELECT"?dom.window.HTMLSelectElement:el.tagName==="TEXTAREA"?dom.window.HTMLTextAreaElement:dom.window.HTMLInputElement;
 Object.getOwnPropertyDescriptor(proto.prototype,"value").set.call(el,value);el.dispatchEvent(new dom.window.Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));};
async function page(screen,s={},props={}){
 service=s;sent.length=0;pushed.length=0;dom.reconfigure({url:"https://hospital.test/workforce/surgery/x"+(s.detail?"?case="+CASE:"")});
 const profile=load("apps/web/lib/facility-profile.ts"),{NEUTRAL_PROFILE}=load("apps/web/lib/facility-configuration/facility-settings.ts");
 profile.adoptFacilityProfile({...NEUTRAL_PROFILE,timeZone:"Africa/Douala"});
 const {M14Workbench}=load("apps/web/components/surgery-and-theatre/M14Workbench.tsx");
 const host=document.createElement("div");document.body.append(host);const r=createRoot(host);
 await act(async()=>r.render(h(M14Workbench,{screen,locale:"en",viewerRole:"nurse",...props})));await settle();await settle();
 return {host,end:()=>act(async()=>r.unmount())};
}
const button=(host,word)=>[...host.querySelectorAll("button")].find(b=>b.textContent.includes(word));
const press=async(host,word)=>{const b=button(host,word);assert.ok(b,"button "+word);await act(async()=>b.click());await settle();};
const send=async form=>{await act(async()=>form.dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true})));await settle();await settle();};
const formWith=(host,name)=>host.querySelector(`[name="${name}"]`)?.closest("form");

test("Open on the booking page opens the case, not an empty page",async()=>{
 const p=await page("M14-S02");await press(p.host,"Open");
 assert.equal(pushed.at(-1),"/workforce/surgery/theatre-schedule?case="+CASE);
 assert.ok(button(p.host,"Fill in the booking"),"the booking page keeps its own content");await p.end();
});

test("one booking form gives the patient, the room and the time; the case opens on the consent step",async()=>{
 const p=await page("M14-S02",{},{viewerRole:"surgeon"});await press(p.host,"Fill in the booking");
 const fill=async()=>{const f=formWith(p.host,"procedureCode"),tick=[...f.querySelectorAll("input[type=checkbox]")].at(-1);
  await act(async()=>tick.click());
  await act(async()=>{setValue(f.querySelector("input[maxlength='160']"),"OUTSIDE-1");setValue(f.querySelector("#m14-surgeon"),STAFF);
   setValue(f.querySelector("[name=procedureCode]"),"HERNIA");setValue(f.querySelector("[name=laterality]"),"LEFT");setValue(f.querySelector("[name=priority]"),"ELECTIVE");
   setValue(f.querySelector("[name=room]"),"R1");setValue(f.querySelector("[name=start]"),"2035-01-02T09:00");});await send(f);};
 await fill();
 assert.deepEqual(sent.map(([to])=>to),["cases","cases/"+CASE+"/schedule"],p.host.textContent);
 assert.deepEqual([sent[1][1].roomCode,...[sent[1][1].scheduledStart,sent[1][1].scheduledEnd].map(v=>new Date(v).toISOString()),sent[1][1].expectedVersion],["R1","2035-01-02T08:00:00.000Z","2035-01-02T09:00:00.000Z",1],"the usual hour is taken as the end");
 assert.equal(pushed.at(-1),"/workforce/surgery/preoperative-readiness?case="+CASE);
 // A room that is taken: the booking is kept and opens where another time is given.
 await press(p.host,"Fill in the booking");service.refuse={["cases/"+CASE+"/schedule"]:"m14_room_turnover_conflict"};await fill();
 assert.equal(pushed.at(-1),"/workforce/surgery/theatre-schedule?case="+CASE);await p.end();
});

test("first count: every item is counted in one form and saved with one press",async()=>{
 const p=await page("M14-S03",{detail:detail("PRE_OP_VERIFIED")});
 const f=formWith(p.host,"c-SWAB");assert.ok(f,"one form");await act(async()=>{setValue(f.querySelector("[name=c-SWAB]"),"10");setValue(f.querySelector("[name=c-NEEDLE]"),"4");});await send(f);
 assert.deepEqual(sent.map(([to,b])=>[to,b.itemCode,b.countPhase,b.countBefore,b.countAfter]),[["cases/"+CASE+"/intraop","NEEDLE","FIRST",4,4],["cases/"+CASE+"/intraop","SWAB","FIRST",10,10]]);await p.end();
});

test("closing count: the first count is already filled in, and it is not called a match before the closing count is done",async()=>{
 const first=(itemCode,n)=>({eventKind:"COUNT",countPhase:"FIRST",itemCode,countBefore:n,countAfter:n,recordedAt:"2030-01-02T08:00:00Z"});
 const p=await page("M14-S05",{detail:detail("IN_PROCEDURE",{intraop:[first("SWAB",10),first("NEEDLE",4),{eventKind:"SPECIMEN",value:"Appendix",specimenNo:"SP-000007",note:"In formalin",recordedAt:"2030-01-02T08:20:00Z"}]})});
 assert.doesNotMatch(p.host.textContent,/Counts match/);assert.match(p.host.textContent,/SP-000007/,"the number the service gave");
 const row=[...p.host.querySelectorAll("tr")].find(r=>/first count/.test(r.textContent));assert.ok(row);assert.equal([...row.querySelectorAll("td")].filter(c=>/^\D*(10|4)$/.test(c.textContent)).length,1,"a first count is not shown as a closing count");
 const f=formWith(p.host,"a-SWAB");assert.ok(f);assert.equal(f.querySelector("[name=b-SWAB]").value,"10");
 await act(async()=>{setValue(f.querySelector("[name=d-SWAB]"),"5");setValue(f.querySelector("[name=a-SWAB]"),"15");setValue(f.querySelector("[name=a-NEEDLE]"),"4");});await send(f);
 assert.deepEqual(sent.map(([,b])=>[b.itemCode,b.countBefore,b.countAdded,b.countAfter]),[["NEEDLE",4,undefined,4],["SWAB",10,5,15]]);await p.end();
});

test("a wrong closing count needs a note, and nothing is sent without it",async()=>{
 const p=await page("M14-S05",{detail:detail("IN_PROCEDURE")});const f=formWith(p.host,"a-SWAB");
 await act(async()=>{setValue(f.querySelector("[name=b-SWAB]"),"10");setValue(f.querySelector("[name=a-SWAB]"),"9");});await send(f);
 assert.equal(sent.length,0);assert.match(p.host.textContent,/count discrepancy needs a note/);await p.end();
});

test("recovery: all criteria and the score are saved together; the receiver is chosen once",async()=>{
 const p=await page("M14-S06",{detail:detail("RECOVERY")});const f=formWith(p.host,"m-AWAKE");assert.ok(f,"one form");
 await act(async()=>{setValue(f.querySelector("[name=m-AWAKE]"),"true");setValue(f.querySelector("[name=m-PAIN]"),"true");setValue(f.querySelector("[name=aldrete]"),"10");});await send(f);
 assert.deepEqual(sent.map(([,b])=>[b.criterionCode,b.met,b.aldreteScore]),[["AWAKE",true,undefined],["PAIN",true,undefined],["ALDRETE",true,10]]);
 assert.equal(p.host.querySelectorAll("[name=aldrete]").length,1,"the score is asked once");
 assert.ok(p.host.querySelector("[name=rid]"));assert.equal(p.host.querySelector("input[name=receiver]"),null,"the name comes from the staff list");await p.end();
});

test("a refusal in the middle of a round: what was saved leaves the form, and a second press sends only the rest",async()=>{
 for(const [screen,state,role,given,key] of [["M14-S05","IN_PROCEDURE","nurse",{"b-SWAB":"10","a-SWAB":"10","b-NEEDLE":"4","a-NEEDLE":"4"},"itemCode"],
  ["M14-S06","RECOVERY","anaes",{"m-AWAKE":"true","m-PAIN":"true",aldrete:"10"},"criterionCode"]]){
  const seen=[];let stop=true;const p=await page(screen,{detail:detail(state),refuseBody:b=>{seen.push(b[key]);return stop&&seen.length>1;}},{viewerRole:role});
  const first=Object.keys(given).find(n=>n.startsWith("a-")||n.startsWith("m-")),f=()=>formWith(p.host,first);
  await act(async()=>{for(const [n,v] of Object.entries(given))setValue(f().querySelector(`[name="${n}"]`),v);});
  await send(f());const saved=sent[0][1][key];assert.equal(sent.length,2,"it stops at the refusal");
  assert.match(p.host.textContent,/1 of \d answers recorded/);
  stop=false;sent.length=0;await send(f());
  assert.ok(sent.length>0&&sent.every(([,b])=>b[key]!==saved),screen+": the saved entry is not sent again");
  assert.ok(sent.some(([,b])=>b[key]!==saved),screen+": the refused one is");await p.end();
 }
});

test("a job is not offered an entry the service refuses it, and a set shows words, not its code",async()=>{
 const p=await page("M14-S05",{detail:detail("IN_PROCEDURE",{may:{...ALL,intraop:false}}),sets:[{setId:STAFF,code:"SET-1",name:"Hernia set",state:"ISSUED",sterileUntil:null,cycleId:null,cycleCode:null,cycleState:null}]},{viewerRole:"surgeon"});
 assert.equal(button(p.host,"Add implant"),undefined);await press(p.host,"Summary");
 assert.match(p.host.textContent,/Issued to theatre/);assert.doesNotMatch(p.host.textContent,/ISSUED/);await p.end();
});

test("a receiver without a known name is kept by staff reference, never as \"Name not available\"",async()=>{
 const other="74000000-0000-4000-8000-0000000000aa";
 const p=await page("M14-S06",{detail:detail("RECOVERY"),receivers:[{receiverId:other,shiftUntil:"2030-01-02T18:00:00Z"}]});const f=formWith(p.host,"rid");
 assert.doesNotMatch(f.querySelector("[name=rid]").textContent,/Name not available/);
 await act(async()=>{setValue(f.querySelector("[name=rid]"),other);setValue(f.querySelector("[name=dest]"),"WARD");for(const n of ["situation","background","assessment","recommendation"])setValue(f.querySelector(`[name=${n}]`),"Invented");});
 await send(f);const ok=[...document.querySelectorAll("dialog button")].find(b=>b.textContent.includes("Confirm"));assert.ok(ok);await act(async()=>ok.click());await settle();
 const body=sent.find(([to])=>to.endsWith("/handover"))?.[1];assert.equal(body?.receiverId,other);assert.equal(body.receiverName,"Staff member, ref. 74000000");await p.end();
});

test("the end of the operation is one form: the record is saved, then the case moves on",async()=>{
 const p=await page("M14-S05",{detail:detail("IN_PROCEDURE",{intraop:[["SWAB",10],["NEEDLE",4]].map(([itemCode,n])=>({eventKind:"COUNT",countPhase:"CLOSING",itemCode,countBefore:n,countAfter:n,recordedAt:"2030-01-02T08:50:00Z"}))})},{viewerRole:"surgeon"});
 const f=formWith(p.host,"findings");assert.ok(f,"the record is on the page");
 await send(f);assert.equal(sent.length,0,"nothing is sent while something is missing");
 await act(async()=>{setValue(f.querySelector("[name=done]"),"Hernia repair");setValue(f.querySelector("[name=findings]"),"Indirect hernia");setValue(f.querySelector("[name=loss]"),"50");setValue(f.querySelector("[name=orders]"),"Pain relief");});
 await send(f);const ok=[...document.querySelectorAll("dialog button")].find(b=>b.textContent.includes("Confirm"));assert.ok(ok,"one question");await act(async()=>ok.click());await settle();await settle();
 assert.deepEqual(sent.map(([to])=>to),["cases/"+CASE+"/operative-notes","cases/"+CASE+"/outcome"]);
 assert.equal(sent[0][1].countedAtClosing,true,"known from the counts");assert.equal(sent[1][1].summary,"Hernia repair. Indirect hernia");await p.end();
});

test("anaesthesia: all readings of one moment are saved with one press",async()=>{
 const p=await page("M14-S04",{detail:detail("IN_PROCEDURE")},{viewerRole:"anaes"});const f=formWith(p.host,"v-PULSE"); assert.ok(f,"a field for each reading");
 await act(async()=>setValue(f.querySelector("[name=v-PULSE]"),"82"));await send(f);
 assert.deepEqual(sent.map(([to,b])=>[to,b.entryKind,b.fieldCode,b.value]),[["cases/"+CASE+"/anaesthesia","RECORD","PULSE","82"]]);
 for(const n of ["Medicine or fluid given","Times"])assert.ok([...p.host.querySelectorAll("h2,h3")].some(x=>x.textContent.includes(n)),n+" is on the chart the case's button leads to");
 assert.ok(!button(p.host,"New chart"),"no form that can never be saved");await p.end();
});

test("the papers of the case can be printed and name the patient's operation",async()=>{
 const p=await page("M14-S05",{detail:detail("IN_PROCEDURE",{intraop:[{eventKind:"SPECIMEN",value:"Hernia sac",specimenNo:"SP-000009",recordedAt:"2030-01-02T08:20:00Z"}]})},{viewerRole:"surgeon"});
 await press(p.host,"Documents");
 for(const n of ["Consent form","Anaesthesia assessment","Specimen labels"])assert.equal(button(p.host,n)?.disabled,false,n);
 await press(p.host,"Specimen labels");assert.match(JSON.stringify(papers.at(-1)),/SP-000009.*Hernia repair/);
 await press(p.host,"Consent form");const consent=papers.at(-1);assert.equal(consent.signs.length,3);assert.match(JSON.stringify(consent.sections[0]),/Hernia repair/);await p.end();
});

/** The people of the hospital: the HR record and the account are two different numbers; one person has no account. */
const ACCOUNT="44000000-0000-4000-8000-00000000000d",HR_RECORD="54000000-0000-4000-8000-00000000000e",HR_ONLY="64000000-0000-4000-8000-00000000000f";
const PEOPLE=[{id:HR_RECORD,userRef:ACCOUNT,displayName:"Paul Chirurgien",role:"Surgeon",department:"Theatre"},{id:HR_ONLY,userRef:null,displayName:"Rose Sanscompte",role:"Surgeon",department:"Theatre"}];
test("a booking names the surgeon by the account that signs, never by the HR record; somebody without an account is not taken and the reason is said",async()=>{
 const p=await page("M14-S02",{directory:PEOPLE},{viewerRole:"surgeon"});await press(p.host,"Fill in the booking");await settle();
 const box=()=>p.host.querySelector("#m14-surgeon");
 await act(async()=>setValue(box(),"Rose Sanscompte (Surgeon)"));
 assert.equal(box().value,"","the person without an account is not taken");assert.match(box().closest(".field").textContent,/Rose Sanscompte has no sign-in account and cannot be chosen\./);
 await act(async()=>setValue(box(),"Paul Chirurgien (Surgeon)"));
 assert.equal(box().value,"Paul Chirurgien (Surgeon)");assert.doesNotMatch(box().closest(".field").textContent,/cannot be chosen/);
 const f=box().closest("form");await act(async()=>[...f.querySelectorAll("input[type=checkbox]")].at(-1).click());
 await act(async()=>{setValue(f.querySelector("input[maxlength='160']"),"OUTSIDE-2");for(const [n,v] of [["procedureCode","HERNIA"],["laterality","LEFT"],["priority","ELECTIVE"]])setValue(f.querySelector(`[name=${n}]`),v);});
 await act(async()=>f.dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true})));await settle();
 assert.equal(sent.find(x=>x[0]==="cases")?.[1].surgeonId,ACCOUNT);await p.end();
});
test("the surgeon list says when no surgeon has an account, in both languages of a job title, and still lets a colleague be chosen",async()=>{
 const hint=/No surgeon has an account yet: ask human resources/,nurse={id:"84000000-0000-4000-8000-0000000000ab",userRef:"94000000-0000-4000-8000-0000000000ac",displayName:"Ada Autre",role:"Midwife",department:"Maternity"};
 const show=async directory=>{const p=await page("M14-S02",{directory},{viewerRole:"nurse"});await press(p.host,"Fill in the booking");await settle();return {p,field:p.host.querySelector("#m14-surgeon").closest(".field")};};
 const none=await show([PEOPLE[1],nurse]);assert.match(none.field.textContent,hint);
 const box=none.field.querySelector("input");await act(async()=>setValue(box,"Ada Autre (Midwife)"));assert.equal(box.value,"Ada Autre (Midwife)","nobody is stopped");
 assert.doesNotMatch(none.field.textContent,hint);await none.p.end();
 for(const role of ["Surgeon","Chirurgien"]){const one=await show([PEOPLE[1],{...PEOPLE[0],role}]);assert.doesNotMatch(one.field.textContent,hint,role);
  assert.deepEqual([...one.field.querySelectorAll("option")].map(o=>o.value),[`Paul Chirurgien (${role})`],"only who can be chosen");await one.p.end();}
});
test("every person whose account the service checks is chosen by account",()=>{
 for(const [f,ids] of [["surgery-and-theatre/M14Workbench.tsx",["m14-surgeon","m14-pre-team-staff","m14-team-staff"]],["triage/TriageCommandPanel.tsx",["s05-cl"]],["beds/WardAdminPanel.tsx",["wa-staff"]],["specialty/SpecialtyWorkbench.tsx",["m17-clinician"]]]){
  const s=readFileSync(path.join(root,"apps/web/components",f),"utf8");
  for(const id of ids)assert.match(s,new RegExp(`<StaffPicker id="${id}"[^\\n]* accountOnly `),id);
 }
});
test("medicine given: a job that may not read the practitioner register still chooses who gave it, and the signed-in person is chosen first",async()=>{
 const {CurrentStaff}=load("apps/web/components/app-shell/CurrentStaff.tsx"),{MedicationCard}=load("apps/web/components/surgery-and-theatre/PeriopCards.tsx");
 createRequire(path.join(root,"apps/web/lib/x.js"))("./request-cache.mjs").invalidateRequests();service={noRegister:true,names:[{userRef:ACCOUNT,displayName:"Paul Chirurgien",role:"Surgeon"},{userRef:STAFF,displayName:"Marie Test",role:"Anaesthetist"}]};sent.length=0;
 const host=document.createElement("div");document.body.append(host);const r=createRoot(host);
 await act(async()=>r.render(h(CurrentStaff.Provider,{value:STAFF},h(MedicationCard,{caseId:CASE,lang:"en",canRecord:true}))));await settle();await settle();
 await press(host,"Medicine or fluid");const by=document.querySelector("[name=by]");
 assert.deepEqual([...by.options].map(o=>o.value).filter(Boolean).sort(),[STAFF,ACCOUNT].sort());assert.equal(by.value,STAFF,"the person at the screen");
 await act(async()=>setValue(by,ACCOUNT));assert.equal(by.value,ACCOUNT,"and somebody else can be chosen");await act(async()=>r.unmount());
});
test("the printed anaesthesia record holds the medicines given and the times; medicines that cannot be read are said",async()=>{
 const given=(entryId,more)=>({entryId,kind:"MEDICINE",name:"Test medicine",dose:"10 mg",route:"IV",givenAt:"2030-01-02T08:10:00Z",givenBy:STAFF,correctsId:null,correctionReason:null,recordedAt:"2030-01-02T08:11:00Z",...more});
 const read=detail("IN_PROCEDURE",{anaesthesia:[{entryKind:"RECORD",fieldCode:"PULSE",value:"82",observedAt:"2030-01-02T08:05:00Z",clinicianId:STAFF}]});
 const paper=async medicines=>{const p=await page("M14-S05",{detail:read,medicines,times:{timesId:"t1",anaesthesiaStart:"2030-01-02T08:00:00Z",incision:"2030-01-02T08:20:00Z",closure:null,anaesthesiaEnd:null}},{viewerRole:"anaes"});
  await press(p.host,"Documents");await press(p.host,"Anaesthesia record");await settle();/* a read without an answer is asked once more before the paper says so */if(medicines==="down"){await act(async()=>new Promise(r=>setTimeout(r,1000)));await settle();}const said=JSON.stringify(papers.at(-1));await p.end();return said;};
 const whole=await paper([given("m1"),given("m2",{dose:"20 mg",correctsId:"m1",correctionReason:"Wrong dose written"})]);
 assert.match(whole,/82/);assert.match(whole,/20 mg · Into a vein/);assert.match(whole,/Marie Test/);assert.match(whole,/Wrong dose written/);
 assert.match(whole,/"text":"10 mg[^"]*","note":"corrected","old":true/,"the corrected dose is struck through");
 assert.match(whole,/Anaesthesia start/);assert.match(whole,/Incision/);
 assert.match(await paper("down"),/could not be read\. This paper is not complete/);
});
test("a job account is known as the theatre job it is drawn as, and the surgeon's own name is filled in",async()=>{
 const {dashboardProfile}=await import(new URL("../apps/web/lib/app-shell/role-nav.mjs",import.meta.url)),{theatreViewerRole}=load("apps/web/components/surgery-and-theatre/viewer-role.ts");
 assert.deepEqual(["JOB-SURGEON","JOB-SURGEON-2","JOB-ANAESTHETIST","JOB-THEATRENURSE","R20"].map(j=>theatreViewerRole(dashboardProfile(j))),["surgeon","surgeon","anaes","nurse","surgeon"]);
 const {CurrentStaff}=load("apps/web/components/app-shell/CurrentStaff.tsx"),{M14Workbench}=load("apps/web/components/surgery-and-theatre/M14Workbench.tsx");
 service={directory:[{id:HR_RECORD,userRef:STAFF,displayName:"Marie Test",role:"Surgeon",department:"Theatre"}]};createRequire(path.join(root,"apps/web/lib/x.js"))("./request-cache.mjs").invalidateRequests();
 const host=document.createElement("div");document.body.append(host);const r=createRoot(host);
 await act(async()=>r.render(h(CurrentStaff.Provider,{value:STAFF},h(M14Workbench,{screen:"M14-S02",locale:"en",viewerRole:theatreViewerRole(dashboardProfile("JOB-SURGEON"))}))));await settle();await settle();
 await press(host,"Fill in the booking");await settle();assert.match(host.querySelector("#m14-surgeon").value,/Marie Test/);await act(async()=>r.unmount());
});

test("from the case the surgeon opens the patient's record, and the team asks for blood; the address carries no patient",async()=>{
 const steps=async(role,state="IN_PROCEDURE")=>{const p=await page("M14-S05",{detail:detail(state)},{viewerRole:role});
  const link=[...p.host.querySelectorAll("a")].find(a=>a.textContent.includes("Patient record"));return {p,link,blood:button(p.host,"Request blood")};};
 for(const [role,record,blood] of [["surgeon",true,true],["anaes",false,true],["nurse",false,true],["recovery",false,false],["ward",false,false]]){
  const s=await steps(role);assert.equal(!!s.link,record,role+": record");assert.equal(!!s.blood,blood,role+": blood");
  if(s.link)assert.equal(s.link.getAttribute("href"),"/workforce/patients/record");await s.p.end();}
 const over=await steps("surgeon","COMPLETED");assert.ok(over.link);assert.equal(over.blood,undefined,"no blood request on an operation that is over");await over.p.end();
 const open=await steps("nurse");await press(open.p.host,"Request blood");
 assert.equal(document.querySelector("#txr-pt")?.value,PATIENT,"the form names this patient");await open.p.end();
});

test("a sterile set is reserved only by a job the service accepts, while the operation is not over",async()=>{
 for(const [state,may,shown] of [["IN_PROCEDURE",ALL,true],["IN_PROCEDURE",{...ALL,readiness:false,intraop:false},false],["COMPLETED",ALL,false]]){
  const p=await page("M14-S05",{detail:detail(state,{may})});await press(p.host,"Summary");
  assert.equal(!!button(p.host,"Reserve a sterile set"),shown,state);await p.end();}
});

test("sterilisation pages: the test is on its machine, a used set opens its operation, names and words instead of codes",async()=>{
 const {TheatreCssdScreen}=load("apps/web/components/surgery-and-theatre/TheatreCssd.tsx"),{ViewerAccess}=load("apps/web/lib/app-shell/viewer-access.ts");
 const use={caseId:CASE,patientRef:PATIENT,procedureCode:"HERNIA",roomCode:"R1",state:"IN_PROCEDURE",scheduledStart:"2030-01-02T08:00:00Z"};
 const machine={sterilizerId:STAFF,name:"Autoclave A",state:"IN_SERVICE",dailyTestOn:null,dailyTestResult:null,maintenanceDue:"2035-01-01",version:1};
 const show=async(props,statuses=null)=>{service={cssd:p=>p.startsWith("cssd/sterilisers")?{items:[machine],history:[],today:"2030-01-02"}:p.startsWith("cssd/biological")?{items:[{testId:"t1",sterilizerId:STAFF,sterilizerName:"Autoclave A",at:"2030-01-01T08:00:00Z",by:STAFF,result:"PASS"}]}
   :p.startsWith("cssd/cycles")?{items:[],programmes:[]}:p.startsWith("cssd/sets/")?{set:{setId:STAFF,code:"SET-1",name:"Hernia set",state:"ISSUED",version:1,pieces:3},cycle:null,usedFor:[use],history:[],today:"2030-01-02"}:{items:[],today:"2030-01-02"}};
  sent.length=0;const host=document.createElement("div");document.body.append(host);const r=createRoot(host);
  await act(async()=>r.render(h(ViewerAccess.Provider,{value:statuses},h(TheatreCssdScreen,props))));await settle();await settle();return {host,end:()=>act(async()=>r.unmount())};};
 let p=await show({view:"sterilisers"});
 for(const word of ["Daily test","Take out of service","Add a steriliser"])assert.equal([...p.host.querySelectorAll("button")].filter(b=>b.textContent===word).length,1,word+" once");
 assert.match(p.host.textContent,/Marie Test/);assert.ok(!p.host.textContent.includes(STAFF.slice(0,8)));
 await press(p.host,"Daily test");const f=formWith(document,"result");await act(async()=>setValue(f.querySelector("[name=result]"),"PASS"));await send(f);
 assert.deepEqual(sent.map(([to,b])=>[to,b.result]),[["cssd/sterilisers/"+STAFF+"/daily-test","PASS"]]);await p.end();
 p=await show({view:"sterilisers"},{"read.theatreSettingsPropose":"role"});assert.equal(button(p.host,"Add a steriliser"),undefined);await p.end();
 p=await show({view:"set",id:STAFF});const open=[...p.host.querySelectorAll("a")].find(a=>a.textContent==="Open");
 assert.match(open?.getAttribute("href")??"",new RegExp("\\?case="+CASE));
 assert.match(p.host.textContent,/Hernia repair/);assert.doesNotMatch(p.host.textContent,/HERNIA|IN_PROCEDURE/);
 await press(p.host,"Print set label");const label=papers.at(-1);assert.deepEqual([label.kind,label.number,label.label],["label","SET-1",{width:70,height:40}],"a label of its own size, never the page");await p.end();
 for(const link of [true,false]){p=await show({view:"cycles",machinesLink:link});assert.equal([...p.host.querySelectorAll("a")].some(a=>a.textContent==="Sterilisers"),link);await p.end();}
});

test("the label of a recalled or expired set says not to use it, a pack not sterilised again names no old cycle, and a machine under repair can be tested",async()=>{
 const {TheatreCssdScreen}=load("apps/web/components/surgery-and-theatre/TheatreCssd.tsx");
 const show=async(props,answer)=>{service={cssd:answer};const host=document.createElement("div");document.body.append(host);const r=createRoot(host);
  await act(async()=>r.render(h(TheatreCssdScreen,props)));await settle();await settle();return {host,end:()=>act(async()=>r.unmount())};};
 const cycle={cycleId:STAFF,code:"CY-9",sterilizerName:"Autoclave A",programme:"P",state:"RECALLED"};
 for(const [state,until,unsafe,dated,named] of [["QUARANTINE","2030-02-01",true,false,true],["STERILE","2030-01-01",true,true,true],["STERILE","2030-02-01",false,true,true],["PACKED",null,false,false,false]]){
  const p=await show({view:"set",id:STAFF},()=>({set:{setId:STAFF,code:"SET-1",name:"Hernia set",state,sterileUntil:until,version:1,pieces:3},cycle,usedFor:[],history:[],today:"2030-01-02"}));
  await press(p.host,"Print set label");const said=JSON.stringify(papers.at(-1).sections);
  assert.deepEqual([said.includes("DO NOT USE"),!!until&&said.includes(until),said.includes("CY-9")],[unsafe,dated,named],state+" "+until);await p.end();
 }
 const p=await show({view:"sterilisers"},x=>x.startsWith("cssd/sterilisers")?{items:[{sterilizerId:STAFF,name:"Autoclave A",state:"OUT_OF_SERVICE",dailyTestOn:null,dailyTestResult:null,maintenanceDue:"2035-01-01",version:1}],history:[],today:"2030-01-02"}:{items:[],programmes:[]});
 assert.ok(button(p.host,"Daily test"));assert.ok(button(p.host,"Return to service"));await p.end();
});

test("urgent blood: the theatre nurse is told to call a doctor, and only a doctor is offered the emergency signature",async()=>{
 const {TransfusionRequestDrawer}=load("apps/web/components/dashboards/doctor/drawn/TransfusionRequestForm.tsx"),{ViewerAccess}=load("apps/web/lib/app-shell/viewer-access.ts");
 const {featureStatuses}=await import("../apps/web/lib/app-shell/module-status.mjs");
 const rights=permissions=>featureStatuses({operations:{ok:true,permissions}});
 service={blood:[{requestId:CASE,patientRef:PATIENT,product:"RBC",units:1,urgency:"EMERGENCY",status:"REQUESTED",version:1,createdAt:"2030-01-02T08:00:00Z",emergencySignedAt:null}]};
 for(const [held,signs,lang,words] of [[["m15:request"],false,"en",/only a doctor signs/],[["m15:request"],false,"fr",/seul un médecin signe/],[["m15:request","m15:reaction_review"],true,"en",/only a doctor signs/]]){
  const host=document.createElement("div");document.body.append(host);const r=createRoot(host);
  await act(async()=>r.render(h(ViewerAccess.Provider,{value:rights(held)},h(TransfusionRequestDrawer,{lang,patients:[{id:PATIENT,label:"Synthetic One"}],onClose(){}}))));await settle();
  await act(async()=>setValue(document.querySelector("#txr-g"),"EMERGENCY"));await settle();
  assert.equal(!!document.querySelector("[aria-describedby='txr-now-help']"),signs,held.join());
  assert.equal(!!button(document,"Sign the emergency release")||!!button(document,"Signer la délivrance en urgence vitale"),signs);
  assert.equal(words.test(document.body.textContent),!signs);
  assert.ok(button(document,lang==="fr"?"Envoyer la demande":"Send request"),"the request itself can always be sent");
  await act(async()=>r.unmount());host.remove();}
});
