// Director workspace (drawing 12), audit of 23 December 2026: "Mark done" closed the first open action and "Confirm" the first waiting entry,
// whichever was meant; "Report an incident" could not be saved; the workers had no department tabs. The page runs here with synthetic answers.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/workforce/analytics/director",pretendToBeVisual:true});
for(const k of ["document","HTMLElement","Element","Node","Event","MouseEvent","HTMLInputElement","HTMLTextAreaElement","HTMLSelectElement","HTMLAnchorElement","sessionStorage","localStorage"])globalThis[k]=dom.window[k];
globalThis.window=dom.window;dom.window.scrollTo=()=>{};globalThis.IS_REACT_ACT_ENVIRONMENT=true;
Object.defineProperty(globalThis,"navigator",{value:dom.window.navigator,configurable:true});
dom.window.HTMLDialogElement&&Object.assign(dom.window.HTMLDialogElement.prototype,{showModal(){this.open=true;},close(){this.open=false;}});
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React;
const cache=new Map();
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/"))return app(name);
  if(name==="next/navigation")return {useRouter:()=>({push(){},replace(){}}),useSearchParams:()=>new URLSearchParams(dom.window.location.search),usePathname:()=>"/workforce/analytics/director"};
  if(name==="next/link")return {__esModule:true,default:({children,prefetch:_p,onNavigate:_n,...p})=>React.createElement("a",p,children)};
  if(name==="next/dynamic")return {__esModule:true,default:()=>()=>null};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("/facility-profile"))return {useFacilityProfile:()=>({values:{defaultCurrency:"XAF"},timeZone:"Africa/Douala"}),showTime:v=>String(v),showDateTime:v=>String(v),facilityZone:()=>"Africa/Douala",facilityToday:()=>"2026-12-23",showDate:v=>String(v)};
  if(name.startsWith(".")){
   const base=path.relative(root,path.resolve(path.dirname(file),name));
   const ext=["",".ts",".tsx","/index.ts","/index.tsx"].find(e=>existsSync(path.join(root,base+e))&&/\.[a-z]+$/.test(base+e));
   if(ext===undefined)throw Error("not found: "+name+" from "+relative);
   return /\.mjs$/.test(base+ext)?from(path.join(root,base+ext)):load(base+ext);
  }
  return from(name);
 },module,module.exports);return module.exports;
}
const id=n=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
const LAB=id(501),WARD=id(502);
const member=(n,given,family,extra={})=>({id:id(n),staffNumber:"SYN-"+n,givenName:given,familyName:family,jobTitle:"Technician",status:"ACTIVE",hasAccount:true,onLeaveToday:false,role:"MEMBER",...extra});
const LISTS={
 "governance/actions":[{actionId:id(1),title:"First action",ownerId:id(90),dueOn:"2026-12-20",state:"OPEN",late:true,version:3},{actionId:id(2),title:"Second action",ownerId:id(90),dueOn:"2026-12-30",state:"OPEN",late:false,version:7}],
 "governance/account-entries":[{entryId:id(11),entryOn:"2026-12-01",kind:"ADVANCE",amountMinor:1000,currency:"XAF",note:"First entry",state:"WAITING",recordedBy:id(91)},{entryId:id(12),entryOn:"2026-12-02",kind:"EXPENSE",amountMinor:2000,currency:"XAF",note:"Second entry",state:"WAITING",recordedBy:id(91)}],
 "departments/heads":[{id:LAB,code:"LAB",name:"Laboratory",headName:"Ada Example"},{id:WARD,code:"WARD",name:"Médecine générale"}],
 "staff-directory":[{id:id(3),userRef:id(90),displayName:"Olu Example"}],
 ["departments/"+LAB+"/staff"]:[member(21,"Ada","Example",{role:"HEAD"}),member(22,"Bea","Example",{onLeaveToday:true})],
 ["departments/"+WARD+"/staff"]:[member(23,"Cy","Example")],
 "operations/approvals-inbox":[{source:"M21",kind:"REQUISITION",id:id(31),title:"Oxygen cylinders",amountMinor:900000,currency:"XAF",requestedBy:id(90),stage:"SECOND_SIGNATURE",since:"2026-12-22T08:00:00Z"},{source:"M22",kind:"STOCK_REQUEST",id:id(32),title:"Stock request 12 (WARD)",priority:"URGENT",requestedBy:id(90),stage:"DECIDE"}],
 "governance/decisions":[{source:"M21",kind:"REQUISITION",id:id(33),title:"Gloves",decision:"APPROVED",decidedAt:"2026-12-21T08:00:00Z"}],
 "governance/complaints":[{complaintId:id(41),code:"C-1",source:"PATIENT",subject:"Long wait",detail:"Synthetic",state:"OPEN",createdAt:"2026-12-21T08:00:00Z",version:1}],
 "governance/reports":[{reportId:id(51),title:"Monthly report",destination:"District",state:"WAITING",createdBy:id(90),periodFrom:"2026-11-01",periodTo:"2026-11-30",version:1}],
 "office/orders":[{itemId:id(61),title:"Gauze",purchaseRef:"PO-1",state:"ORDERED",amountMinor:5000,currency:"XAF",askedBy:id(90),orderedAt:"2026-12-20T08:00:00Z"}],
 "office/par-levels":[{parId:id(71),title:"Oxygen",unitCode:"WARD",cupboardQuantity:1,parQuantity:4,toTopUp:3}],
 "proxy/shifts":[{closedAt:"2026-12-22T18:00:00Z",currency:"XAF",countedCashMinor:9000,openingFloatMinor:1000,paidOutMinor:500,varianceMinor:0}],
 "rosters/shifts":[{staffId:id(21),state:"CLOCKED_IN"}],
};
const FIGURES={byDepartment:[],expiring:[],absenceThisMonth:{staff:1,days:2}};
let sent=[];
const answer=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
globalThis.fetch=async(url,init={})=>{
 const at=String(url);
 if(init.method==="POST"){sent.push({at,body:JSON.parse(init.body)});return answer({ok:true},201);}
 if(at.includes("/money-by-method"))return answer({items:[{currency:"XAF",minorDigits:0,method:"CARD",receivedMinor:4000,paidBackMinor:0},{currency:"XAF",minorDigits:0,method:"MOBILE_MONEY",receivedMinor:7000,paidBackMinor:500}],insurers:[{currency:"XAF",minorDigits:0,billedMinor:8000,settledMinor:0}]});
 if(at.includes("/staff-figures"))return answer(FIGURES);
 if(at.includes("/statistics"))return answer({error:"off"},503);
 if(LISTS["proxy/staff"]===null&&at.split("?")[0].endsWith("proxy/staff"))return answer({error:"permission_denied"},403);
 const hit=Object.keys(LISTS).sort((a,b)=>b.length-a.length).find(k=>at.split("?")[0].endsWith(k));
 if(at.includes("/incidents/proxy/reports"))return answer({incidents:[{incidentId:id(81),number:12,category:"PATIENT_FALL",severity:"MINOR",harm:"MINOR",description:"A synthetic fall",occurredAt:"2026-12-22T08:00:00Z",reportedAt:"2026-12-22T09:00:00Z",status:"REPORTED",place:"Laboratory",version:1,assigneeId:null}]});
 return answer(hit?{items:LISTS[hit],total:LISTS[hit].length}:{items:[],incidents:[]});
};
const wait=()=>act(async()=>{await new Promise(r=>setTimeout(r,40));});
async function open(query){
 sent=[];dom.window.history.replaceState(null,"","/workforce/analytics/director"+query);
 const {DirectorWorkspace}=load("apps/web/components/analytics/director/DirectorWorkspace.tsx");
 const host=document.createElement("div");document.body.append(host);const page=createRoot(host);
 const state={signedIn:true,identityReady:true,user:"Synthetic Director",person:null,facility:"F1",scopeKey:"k",staffId:id(99),roleProfile:"R38",statuses:{M28:"available",M24:"available"}};
 await act(async()=>{page.render(React.createElement(DirectorWorkspace,{state}));});await wait();await wait();
 return {host,done:async()=>{await act(async()=>page.unmount());host.remove();document.body.textContent="";}};
}
const button=(box,words)=>[...box.querySelectorAll("button")].find(b=>b.textContent.trim()===words);
const click=async b=>{assert.ok(b,"the button is there");await act(async()=>{b.click();});await wait();};
const fill=(el,value)=>act(async()=>{const p=Object.getPrototypeOf(el);Object.getOwnPropertyDescriptor(p,"value").set.call(el,value);el.dispatchEvent(new dom.window.Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));});
const row=(host,words)=>[...host.querySelectorAll("tbody tr")].find(r=>r.textContent.includes(words));
const field=k=>document.querySelector("#f-"+k);
const submit=()=>act(async()=>{document.querySelector("form.cx-form").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));});

test("Mark done closes the action of its own line, with that action's version",async()=>{
 const {host,done}=await open("?view=followup");
 await click(button(row(host,"Second action"),"Mark done"));
 assert.match(document.querySelector("form.cx-form").textContent,/Second action/,"the dialog names the action");
 await fill(field("note"),"Finished");await submit();await wait();
 assert.equal(sent.length,1);assert.match(sent[0].at,new RegExp("governance/actions/"+id(2)+"/done$"));
 assert.equal(sent[0].body.expectedVersion,7);assert.equal(sent[0].body.note,"Finished");assert.ok(sent[0].body.commandId);
 await done();
});
test("Confirm confirms the entry of its own line; one's own entry cannot be confirmed",async()=>{
 const {host,done}=await open("?view=account");
 await click(button(row(host,"Second entry"),"Confirm"));
 assert.match(document.querySelector("form.cx-form").textContent,/Second entry/);
 await act(async()=>field("ok").click());await submit();await wait();
 assert.equal(sent.length,1);assert.match(sent[0].at,new RegExp("governance/account-entries/"+id(12)+"/confirm$"));
 await done();
 LISTS["governance/account-entries"][1].recordedBy=id(99);
 const again=await open("?view=account");
 assert.equal(button(row(again.host,"Second entry"),"Confirm").disabled,true);
 assert.equal(button(row(again.host,"First entry"),"Confirm").disabled,false);
 // Nobody decides on their own entry, neither way; the entry of another person is refused with a reason, on its own line.
 assert.equal(button(row(again.host,"Second entry"),"Refuse").disabled,true);
 await click(button(row(again.host,"First entry"),"Refuse"));
 await fill(field("why"),"No receipt");await submit();await wait();
 assert.equal(sent.length,1);assert.match(sent[0].at,new RegExp("governance/account-entries/"+id(11)+"/refuse$"));
 assert.equal(sent[0].body.reason,"No receipt");assert.ok(sent[0].body.commandId);
 await again.done();
});
test("a closing shows every way of payment, and what the insurers were billed",async()=>{
 const {host,done}=await open("?view=money&key=2026-12-22");
 const text=host.textContent;
 assert.match(text,/Mobile money/);assert.match(text,/Card/);assert.match(text,/Billed to insurers/);
 await done();
});
test("lateness is a count when attendance is recorded, and is said to be missing when it is not",async()=>{
 for(const [recorded,late,want] of [[true,4,/Late arrivals4/],[false,null,/Late arrivalsAttendance not recorded/]]){
  FIGURES.attendanceThisMonth={recorded,lateArrivals:late,lateStaff:late,shiftsWithoutClockRecord:late,unjustifiedAbsences:2,absencesToDecide:1};
  const {host,done}=await open("?view=staff");
  assert.match(host.textContent,want);assert.match(host.textContent,/Unjustified absences2/);
  await done();
 }
});
test("a report of an incident is sent once to the incident service, with what was written",async()=>{
 const {host,done}=await open("?view=quality");
 await click(button(host,"Report an incident"));
 await fill(field("category"),"PATIENT_FALL");await fill(field("level"),"MINOR");await fill(field("notes"),"short");await submit();await wait();
 assert.equal(sent.length,0,"too short is refused before it is sent");
 await fill(field("notes"),"A synthetic fall beside the bed");await submit();await wait();
 assert.equal(sent.length,1);assert.match(sent[0].at,/\/api\/incidents\/proxy\/reports$/);
 assert.equal(sent[0].body.category,"PATIENT_FALL");assert.equal(sent[0].body.severity,"MINOR");assert.ok(sent[0].body.commandId);
 await done();
});
const FILES=[[21,"Ada","LAB"],[22,"Bea","LAB"],[23,"Cy","WARD"]].map(([n,given,dept])=>({id:id(n),staffNumber:"SYN-"+n,givenName:given,familyName:"Example",positionTitle:"Technician",departmentCode:dept,status:"ACTIVE"}));
for(const [who,files] of [["a job without the staff files",null],["a job with the staff files",FILES]])
test("each department is a tab with its count; the address opens it; it lists its own workers and nobody else: "+who,async()=>{
 LISTS["proxy/staff"]=files;
 const {host,done}=await open("?view=staff&department=laboratory");
 const tabs=[...host.querySelectorAll('[role="tab"]')];
 assert.deepEqual(tabs.map(t=>t.textContent),["All3","Laboratory2","Médecine générale1"]);
 assert.ok(tabs.every(t=>t.querySelector("svg")),"every tab has its icon");
 const names=()=>[...document.getElementById(host.querySelector('[role="tab"][aria-selected="true"]').getAttribute("aria-controls")).querySelectorAll("tbody tr")].map(r=>r.textContent);
 assert.equal(names().length,2);assert.match(names()[0],/Ada Example.*SYN-21.*On duty now/);assert.match(names()[1],/Bea Example.*On leave/);
 await click(tabs[2]);
 assert.equal(new URL(dom.window.location.href).searchParams.get("department"),"medecine-generale");
 assert.equal(names().length,1);assert.match(names()[0],/Cy Example/);
 await done();
});
test("no page prints a piece of an internal number, and every button has an icon",async()=>{
 for(const v of ["approvals","money","activity","departments","staff","supplies","quality","followup","announce","delegation","reports","settings","account","money&key=2026-12-22","departments&key=Laboratory","departments&part=heads","departments&part=figures","approvals&key="+id(31),"approvals&key="+id(33),"approvals&key="+id(999),"supplies&key="+id(61),"quality&key="+id(81),"quality&part=complaint&key="+id(41),"reports&key="+id(51),"account&key="+id(11)]){
  const {host,done}=await open("?view="+v);
  assert.doesNotMatch(host.textContent,/00000000/,v);
  assert.ok(host.querySelector(".cx-mark svg"),v+" has its mark");
  assert.doesNotMatch(host.textContent,/\b(?:REPORTED|ORDERED|WAITING|SUCCESS|PATIENT_FALL|undefined|NaN)\b/,v);
  const bare=[...host.querySelectorAll("button.b,a.b")].filter(b=>!b.querySelector("svg")).map(b=>b.textContent);
  assert.deepEqual(bare,[],v);
  await done();
 }
});

test("urgent requests come first, in words; a request above the limit says two signatures; a closed step says why it waits",async()=>{
 let page=await open("?view=approvals");
 const rows=[...page.host.querySelectorAll("tbody tr")].map(r=>r.textContent);
 assert.match(rows[0],/Stock request 12.*Urgent.*Olu Example/);assert.match(rows[1],/Oxygen cylinders.*Purchase/);assert.match(rows[2],/Gloves.*Approved/);
 await click([...page.host.querySelectorAll(".cx-chips button")].find(b=>b.textContent.startsWith("Waiting")));
 assert.equal(page.host.querySelectorAll("tbody tr").length,2,"the chip filters the list");await page.done();
 page=await open("?view=approvals&key="+id(31));assert.match(page.host.textContent,/Two signatures needed/);await page.done();
 page=await open("?view=quality&key="+id(81));assert.equal(button(page.host,"Close incident").disabled,true);assert.match(page.host.textContent,/IN-12/);await page.done();
 page=await open("?view=supplies");await click(button(row(page.host,"Oxygen"),"Ask stores"));assert.match(field("text").value,/Oxygen/);await page.done();
});
