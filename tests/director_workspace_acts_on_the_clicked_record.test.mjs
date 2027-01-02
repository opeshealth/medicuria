// Director workspace (drawing 12), audit of 23 December 2026: "Mark done" closed the first open action and "Confirm" the first waiting entry,
// whichever was meant; "Report an incident" could not be saved; the workers had no department tabs. The page runs here with synthetic answers.
import test,{mock} from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
// The answers below are of December 2026: the page is opened on that day, whatever the day of the run.
mock.timers.enable({apis:["Date"],now:Date.parse("2026-12-23T10:00:00Z")});
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const app=createRequire(path.join(root,"apps/web/package.json"));
const {JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/workforce/analytics/director",pretendToBeVisual:true});
for(const k of ["document","HTMLElement","Element","Node","Event","MouseEvent","HTMLInputElement","HTMLTextAreaElement","HTMLSelectElement","HTMLAnchorElement","sessionStorage","localStorage"])globalThis[k]=dom.window[k];
globalThis.window=dom.window;dom.window.scrollTo=()=>{};for(const k of ["addEventListener","removeEventListener","dispatchEvent"])globalThis[k]=dom.window[k].bind(dom.window);globalThis.IS_REACT_ACT_ENVIRONMENT=true;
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
  // The sheets are laid out in a real browser only (one_print_engine.browser.mjs); here the words given to the paper are read.
  if(name.endsWith("print/PrintPreview"))return {PrintPreview:()=>null,printDocument:doc=>{const p=document.createElement("p");p.textContent=JSON.stringify(doc);document.body.append(p);}};
  if(name.endsWith("/facility-profile"))return {useFacilityProfile:()=>({values:{defaultCurrency:"XAF"},timeZone:"Africa/Douala"}),showTime:v=>String(v),showDateTime:v=>String(v),facilityZone:()=>"Africa/Douala",facilityToday:()=>"2026-12-23",facilityClock:()=>"08:00",facilityInstant:(d,t)=>d&&t?d+"T"+t+":00.000Z":null,showDate:v=>String(v)};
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
 "proxy/shifts":[{closedAt:"2026-12-22T18:00:00Z",closingDay:"2026-12-22",currency:"XAF",countedCashMinor:9000,openingFloatMinor:1000,paidOutMinor:500,varianceMinor:0,
  cashReceivedMinor:8500,cashDepositsMinor:0,cashPaidOutMinor:500,cashRefundsMinor:500,cashBillsMinor:0,cashMovedMinor:0,cashToBankMinor:0}],
 "rosters/shifts":[{staffId:id(21),state:"CLOCKED_IN"}],
};
const FIGURES={byDepartment:[],expiring:[],absenceThisMonth:{staff:1,days:2}};
let sent=[];
/** Answers of one test, by a piece of the address: a body, or a status number for a refusal. They come before the lists above. */
let ANSWERS={};
const answer=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
globalThis.fetch=async(url,init={})=>{
 const at=String(url);
 if(init.method==="POST"){sent.push({at,body:JSON.parse(init.body)});return answer({ok:true},201);}
 const own=Object.keys(ANSWERS).find(k=>at.includes(k));
 if(own)return typeof ANSWERS[own]==="number"?answer({error:"refused"},ANSWERS[own]):answer(ANSWERS[own]);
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
 assert.equal(sent[0].body.category,"PATIENT_FALL");assert.equal(sent[0].body.severity,"MINOR");assert.equal(sent[0].body.occurredAt,"2026-12-23T08:00:00.000Z","the time it happened, now unless changed");assert.ok(sent[0].body.commandId);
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

// 24 December 2026, audits 01 to 04: decisions of every kind, the money of the period, heads of department and the director's account.
const part=name=>load("apps/web/components/analytics/director/"+name);
const inboxOf=(...items)=>({"operations/approvals-inbox":{items,unavailable:[]}});
const request=(n,source,kind,extra={})=>({source,kind,id:id(n),title:"Synthetic "+kind,requestedBy:id(90),since:"2026-12-22T08:00:00Z",version:4,...extra});
const drawer=(at,extra={})=>({shiftId:id(700+Number(at.slice(8,10))),shiftNumber:1,closedAt:at,currency:"XAF",countedCashMinor:1000,openingFloatMinor:0,varianceMinor:0,cashReceivedMinor:1000,cashPaidOutMinor:0,cashMovedMinor:0,...extra});
/** The text of a part of the page, with the narrow and fixed spaces of an amount as plain ones. */
const words=el=>(el?.textContent??"").replace(/[\u202f\u00a0]/g," ");
const dialogText=()=>words(document.querySelector("#box"));

test("every kind of request is sent to the service that owns it, with the reason that was written",async()=>{
 const {decideItem,refusable}=part("decisions.ts");
 const cases=[
  ["M19","PAYMENT_REFUND",{},"billing-and-cashier/proxy/refunds/ID/decision",{decision:"APPROVE",note:"N"},{decision:"REJECT",note:"N"}],
  ["M19","INVOICE_CANCELLATION",{},"billing-and-cashier/proxy/cancellation-requests/ID/decision",{decision:"APPROVE"},{decision:"REJECT",note:"N"}],
  ["M19","CORRECTION",{},"billing-and-cashier/proxy/correction-requests/ID/decision",{decision:"APPROVE"},{decision:"REJECT"}],
  ["M19","CREDIT",{},"billing-and-cashier/proxy/coverages/ID/decision",{decision:"APPROVE"},{decision:"REJECT"}],
  ["M19","EXEMPTION",{},"billing-and-cashier/proxy/coverages/ID/decision",{decision:"APPROVE"},{decision:"REJECT"}],
  ["M22","STOCK_DISPOSAL",{},"operations/proxy/M22/stores/office/disposals/ID/decision",{accept:true,note:"N"},{accept:false,note:"N"}],
  ["M24","VACANCY",{},"hr/proxy/staff-records/ID/steps",{action:"approve",expectedVersion:4},{action:"reject",note:"N"}],
  ["M24","WORKFORCE_PLAN",{},"hr/proxy/staff-records/ID/steps",{action:"approve"},{action:"reject"}],
  ["M24","HEADCOUNT",{},"hr/proxy/establishment/proposals/ID/decision",{approve:true,expectedVersion:4},{approve:false,note:"N"}],
  ["M21","REQUISITION",{stage:"APPROVE"},"operations/proxy/M21/items/ID/transitions",{action:"APPROVE",fields:{decisionNote:"N"}},{action:"REJECT",fields:{decisionNote:"N"}}]];
 for(const [source,kind,extra,at,yes,no] of cases)for(const [approve,want] of [[true,yes],[false,no]]){
  sent=[];assert.equal(await decideItem(request(31,source,kind,extra),approve," N ",id(1)),undefined,kind);
  assert.equal(sent.length,1,kind);assert.equal(sent[0].at,"/api/"+at.replace("ID",id(31)));
  for(const [k,v] of Object.entries(want))assert.deepEqual(sent[0].body[k],v,kind+" "+k);
 }
 const to=async(x,approve,note="why")=>{sent=[];await decideItem(x,approve,note,id(1));return sent[0];};
 assert.match((await to(request(1,"M19","EXPENSE",{stage:"APPROVE"}),true)).at,/expenses\/[^/]+\/approve$/);
 assert.match((await to(request(1,"M19","EXPENSE",{stage:"FIRST_SIGNATURE"}),true)).at,/\/first-signature$/);
 assert.match((await to(request(1,"M19","EXPENSE",{stage:"SECOND_SIGNATURE"}),true)).at,/\/approve$/);
 const no=await to(request(1,"M19","EXPENSE",{stage:"APPROVE"}),false);assert.match(no.at,/\/refuse$/);assert.equal(no.body.reason,"why");
 const price=await to(request(1,"M19","PRICE_CHANGE",{version:undefined}),true);assert.match(price.at,/config\/tariff-prices\/[^/]+\/approve$/);assert.deepEqual(price.body,{replacesCurrent:true});
 const off=await to(request(1,"M19","PRICE_CHANGE"),false);assert.match(off.at,/\/retire$/);assert.deepEqual(off.body,{reason:"why"});
 assert.match((await to(request(1,"GOV","OUTGOING_REPORT"),true)).at,/governance\/reports\/[^/]+\/approve$/);
 assert.match((await to(request(1,"GOV","OUTGOING_REPORT"),false)).at,/\/refuse$/);
 assert.ok(!("decisionNote" in (await to(request(1,"M21","REQUISITION"),true,"  ")).body.fields),"a blank note is not sent");
 assert.ok(!refusable(request(1,"M24","OFFER"))&&!refusable(request(1,"M24","VACANCY",{refusable:false}))&&refusable(request(1,"M24","VACANCY")));
});
test("a request is decided on its own page: one press refuses with the reason, one press approves, and the next request follows",async()=>{
 let page=await open("?view=approvals&key="+id(31));
 assert.match(words(page.host),/Oxygen cylinders/);assert.match(words(page.host),/900.000 XAF/,"the case is in view beside the buttons");
 await click(button(page.host,"Refuse"));
 assert.equal(sent.length,0,"no refusal without a reason");assert.equal(document.activeElement.id,"dc-note","the cursor goes to the reason");
 await fill(document.querySelector("#dc-note"),"Too expensive");await click(button(page.host,"Refuse"));
 assert.equal(sent.length,1);assert.equal(sent[0].body.fields.decisionNote,"Too expensive");
 assert.equal(document.querySelector("#box"),null,"no form opened over the case");
 assert.match(words(page.host.querySelector('[role="status"][tabindex="-1"]')),/Refused.*Oxygen cylinders/);
 assert.equal(button(page.host,"Approve"),undefined,"it cannot be decided twice");
 await click(button(page.host,"Next approval"));
 assert.equal(new URL(dom.window.location.href).searchParams.get("key"),id(32));await page.done();
 page=await open("?view=approvals&key="+id(31));await click(button(page.host,"Approve"));
 assert.equal(sent.length,1,"one press sends the approval");assert.equal(sent[0].body.action,"APPROVE");await page.done();
});
test("a report that leaves the hospital is approved in one press on its page",async()=>{
 const {done,host}=await open("?view=reports&key="+id(51));
 await click(button(host,"Approve"));
 assert.equal(sent.length,1);assert.match(sent[0].at,new RegExp("governance/reports/"+id(51)+"/approve$"));assert.ok(sent[0].body.commandId);
 await done();
});
test("a lost reply is sent again with the same command id",async()=>{
 const {done,host}=await open("?view=approvals&key="+id(31)),real=globalThis.fetch,ids=[];
 globalThis.fetch=async(url,init={})=>{if(init.method==="POST"){ids.push(JSON.parse(init.body).commandId);throw new TypeError("lost");}return real(url,init);};
 try{await click(button(host,"Approve"));await click(button(host,"Approve"));}finally{globalThis.fetch=real;}
 assert.equal(ids.length,2);assert.ok(ids[0]);assert.equal(ids[0],ids[1]);await done();
});
test("after a lost reply the second press sends exactly the first command, whatever was read meanwhile; a refused version is read anew",async()=>{
 const {decideItem}=part("decisions.ts"),real=globalThis.fetch,posts=[];let version=4,answer="lost";
 globalThis.fetch=async(url,init={})=>{
  if(init.method!=="POST")return {ok:true,status:200,json:async()=>({version,lines:[{lineNo:1,quantityRequested:version}]})};
  posts.push({at:String(url),body:init.body,key:init.headers["Idempotency-Key"]});
  // The decision was saved, so the version is one higher, but the reply never arrives.
  if(answer==="lost"){version++;throw new TypeError("lost");}
  return answer==="stale"?{ok:false,status:409,json:async()=>({error:"stale_version"})}:{ok:true,status:200,json:async()=>({})};};
 try{
  for(const [source,kind] of [["M22","STOCK_REQUEST"],["M21","REQUISITION"],["GOV","OUTGOING_REPORT"],["M19","DISCOUNT"],["M19","EXPENSE"],["M24","LEAVE"],["M24","PAYROLL_RUN"],["M24","VACANCY"],["M24","HEADCOUNT"]]){
   posts.length=0;version=4;answer="lost";const key=crypto.randomUUID(),item=()=>request(31,source,kind,{version});
   assert.match(await decideItem(item(),true,"",key),/_answer_lost$/,kind);answer="saved";
   assert.equal(await decideItem(item(),true,"",key),undefined,kind);assert.deepEqual(posts[1],posts[0],kind);
  }
  // Somebody else changed it: nothing was saved, so the next press goes with what is read now.
  posts.length=0;version=4;answer="stale";const key=crypto.randomUUID(),item=()=>request(31,"M22","STOCK_REQUEST",{version});
  assert.equal(await decideItem(item(),true,"",key),"stale_version");version=6;answer="saved";
  assert.equal(await decideItem(item(),true,"",key),undefined);assert.equal(JSON.parse(posts[1].body).expectedVersion,6);
 }finally{globalThis.fetch=real;}
});
test("a saved form closes by itself and one line says so; the name of a member of staff leads to their file",async()=>{
 const {host,done}=await open("?view=followup");
 await click(button(row(host,"Second action"),"Mark done"));await fill(field("note"),"Finished");await submit();await wait();
 assert.equal(document.querySelector("#box"),null);assert.match(host.textContent,/Mark done: saved/);await done();
 const page=await open("?view=staff&department=laboratory");
 assert.ok([...page.host.querySelectorAll("a.lnk")].some(a=>a.textContent==="Ada Example"&&a.getAttribute("href").endsWith("/hr/staff/"+id(21))));await page.done();
});
test("a request without an amount shows none, an offer has no refusal, and a request sent back says so",async()=>{
 ANSWERS=inboxOf(request(1,"M19","EXEMPTION",{title:"Fee exemption: family"}),request(2,"M24","OFFER",{amount:"250000",requestedByName:"Synthetic Asker",currency:"XAF"}),
  request(3,"M19","EXPENSE",{title:"Supplier bill: Example",amountMinor:5000,currency:"XAF",stage:"APPROVE",openQuestion:{question:"Which month?"}}));
 let page=await open("?view=approvals");
 assert.doesNotMatch(words(row(page.host,"family")),/\b0 XAF|undefined/);
 assert.match(words(row(page.host,"OFFER")),/250\s000 XAF.*Synthetic Asker/);
 assert.match(words(row(page.host,"Supplier bill")),/More information asked/);
 await page.done();
 page=await open("?view=approvals&key="+id(2));
 assert.ok(button(page.host,"Approve"));assert.equal(button(page.host,"Refuse"),undefined);await page.done();
 ANSWERS={};
});
test("a payroll asks a person without a staff file to say that none of the lines is their pay",async()=>{
 ANSWERS=inboxOf(request(5,"M24","PAYROLL_RUN",{title:"Payroll run 2026-12",ownPayUnknown:true}));
 const {host,done}=await open("?view=approvals&key="+id(5));
 await click(button(host,"Approve"));
 assert.equal(sent.length,0,"not sent before the box is ticked");
 await act(async()=>document.querySelector("#dc-own").click());await click(button(host,"Approve"));
 // A payroll moves money: the approval is asked once in front (28 December 2026), and nothing leaves before the answer.
 assert.equal(sent.length,0,"not sent before the question in front is answered");
 assert.match(document.querySelector("dialog").textContent,/Approve this payment\?.*Payroll 2026-12/s);
 await click([...document.querySelectorAll("dialog button")].find(x=>x.textContent.trim()==="Approve"));
 assert.equal(sent[0].body.notPaidHere,true);
 ANSWERS={};await done();
});
test("refused requests have their own chip, and the billing link opens the billing approvals",async()=>{
 ANSWERS={"governance/decisions":{items:[{source:"M19",kind:"DISCOUNT",id:id(6),title:"Discount: Example",decision:"REJECTED",decidedAt:"2026-12-21T08:00:00Z",amountMinor:700,currency:"XAF",requestedBy:id(90),note:"Not justified"}]}};
 let page=await open("?view=approvals");
 await click([...page.host.querySelectorAll(".cx-chips button")].find(b=>b.textContent.startsWith("Refused")));
 assert.equal(page.host.querySelectorAll("tbody tr").length,1);assert.match(words(row(page.host,"Example")),/700 XAF/);await page.done();
 page=await open("?view=approvals&key="+id(6));assert.match(words(page.host),/Not justified/);assert.match(words(page.host),/Olu Example/);await page.done();
 assert.ok(part("shared.tsx").LINKS.approvals.some(l=>l.href==="/workforce/billing/billing-account?tab=approvals"));
 ANSWERS={};
});

test("a day of closings gives cash received, paid out and moved; an older answer is never a guess; the day is the hospital's",()=>{
 const {closingsByDay,dayIn}=part("shared.tsx");
 const [d]=closingsByDay([drawer("2026-12-22T18:00:00Z",{countedCashMinor:100000,cashReceivedMinor:500000,cashPaidOutMinor:0,cashMovedMinor:400000})],"Africa/Douala");
 assert.deepEqual([d.received,d.paidOut,d.moved,d.net],[500000,0,400000,500000]);
 const [old]=closingsByDay([{closedAt:"2026-12-22T18:00:00Z",currency:"XAF",countedCashMinor:9000,openingFloatMinor:1000,paidOutMinor:500,varianceMinor:-5}],"Africa/Douala");
 assert.deepEqual([old.received,old.paidOut,old.moved,old.net,old.variance],[null,null,null,null,-5]);
 assert.equal(dayIn("2026-12-22T23:30:00Z","Africa/Douala"),"2026-12-23");
 assert.equal(closingsByDay([{...drawer("2026-12-22T23:30:00Z"),closingDay:undefined}],"Africa/Douala")[0].day,"2026-12-23");
 assert.equal(closingsByDay(Array.from({length:15},(_,i)=>drawer("2026-12-"+String(i+1).padStart(2,"0")+"T12:00:00Z")),"Africa/Douala").length,15,"no day is left out");
});
const DEBTS={purchasing:[{currency:"XAF",owedMinor:70000}],suppliers:[{supplierId:id(1),supplier:"Synthetic Supplies",currency:"XAF",billedMinor:90000,paidMinor:20000,creditedMinor:0,owedMinor:70000}],
 finance:[{currency:"XAF",minorDigits:0,toPayMinor:30000,bills:2,overdueMinor:0,overdueBills:0}],unavailable:[]};
const SUMMARY={items:[{currency:"XAF",minorDigits:0,revenueMinor:123000,invoicedMinor:150000,owedByInsurersMinor:8000,depositsMinor:4000,insurersPaidMinor:3000,paidBackMinor:2000}]};
const tile=(host,words)=>[...host.querySelectorAll("button,div")].filter(x=>x.textContent.startsWith(words)).sort((a,b)=>a.textContent.length-b.textContent.length)[0];
test("money: the two supplier debts stand apart, the closings follow the period, the paper has the amounts",async()=>{
 ANSWERS={"supplier-debts":DEBTS,"money-summary":SUMMARY,"cash-and-bank":{items:[{accountCode:"1000",name:"Till",currency:"XAF",balanceMinor:44000},{accountCode:"1001",name:"Bank",currency:"EUR",balanceMinor:1250}]},
  "office/budgets":{items:[{costCentre:"LAB",currency:"XAF",limitMinor:1000,committedMinor:800,releasedMinor:300}]}};
 const asked=[];const plain=globalThis.fetch;globalThis.fetch=(u,i)=>{asked.push(String(u));return plain(u,i);};
 const {host,done}=await open("?view=money");globalThis.fetch=plain;
 assert.ok(asked.some(u=>/shifts\?status=CLOSED&from=2026-12-01&to=2026-12-23/.test(u)),"the closings of the period are asked for");
 assert.match(words(host),/70 000 XAF/);assert.match(words(host),/30 000 XAF/);assert.doesNotMatch(words(host),/100 000 XAF/);
 assert.match(words(host),/44 000 XAF · 12\.50 EUR/,"one figure per currency");
 assert.match(words(host),/50 %/,"a released order is not counted as used");
 await click(button(host,"Monthly finance summary"));
 for(const w of [/123 000 XAF/,/4 000 XAF/,/127 000 XAF/,/Total received/,/3 000 XAF/,/2 000 XAF/,/70 000 XAF/,/30 000 XAF/,/8 500 XAF/,/Synthetic Supplies/])assert.match(words(document.body),w);
 ANSWERS={};await done();
});
test("the home counts deposits in the cash received, as the cashier does, and says what was paid back",async()=>{
 const {summaryFigure,receivedOf}=load("apps/web/components/analytics/director/shared.tsx");
 assert.equal(summaryFigure(SUMMARY.items,"receivedMinor","en").replace(/\s/g," "),"127 000 XAF");assert.equal(receivedOf({revenueMinor:5}),null,"an older service does not give the deposits");
 ANSWERS={"money-summary":SUMMARY};
 const page=await open("");assert.match(words(page.host),/127 000 XAF/);assert.match(words(page.host),/paid back: 2 000 XAF/);await page.done();
 for(const [f,fr] of [["Home","remboursé : "],["Home","Factures et acomptes, tous modes de paiement"],["Money","Total reçu"],["documents","Total reçu"],["Reports","Remboursé aux patients ce jour"]])
  assert.ok(readFileSync(path.join(root,"apps/web/components/analytics/director/"+f+".tsx"),"utf8").includes(fr),fr);
 ANSWERS={};
});
test("the reports give the same total received as the money page, and none when the deposits are not known",async()=>{
 ANSWERS={"money-summary":SUMMARY};
 let page=await open("?view=reports");
 const total=()=>[...page.host.querySelectorAll(".cx-kpi")].find(x=>/^Total received/.test(x.textContent));
 assert.match(words(total()),/127 000 XAF/);
 assert.match(words(row(page.host,"Payments of bills")),/123 000 XAF/);assert.match(words(row(page.host,"Total received")),/127 000 XAF/);await page.done();
 ANSWERS={"money-summary":{items:[{currency:"XAF",revenueMinor:123000,invoicedMinor:150000,owedByInsurersMinor:8000}]}};
 page=await open("?view=reports");assert.match(words(total()),/^Total received—$/);assert.doesNotMatch(words(total()),/123 000/);await page.done();
 ANSWERS={};
});
test("money with an older or silent service: not read or not recorded, never zero",async()=>{
 ANSWERS={"supplier-debts":404,"money-summary":{items:[{currency:"XAF",revenueMinor:123000,invoicedMinor:150000,owedByInsurersMinor:8000}]},
  "proxy/shifts":{items:[{closedAt:"2026-12-22T18:00:00Z",currency:"XAF",countedCashMinor:9000,openingFloatMinor:1000,paidOutMinor:500,varianceMinor:0}]}};
 let page=await open("?view=money");
 assert.match(words(tile(page.host,"Owed to suppliers")),/Not read/);
 assert.match(words(row(page.host,"22/12/2026")),/Not recorded/);
 await click(button(page.host,"Monthly finance summary"));assert.match(words(document.body),/Not recorded/);await page.done();
 ANSWERS={"supplier-debts":{...DEBTS,finance:null}};
 page=await open("?view=money");assert.match(words(tile(page.host,"Owed to suppliers")),/could not be read/);await page.done();
 ANSWERS={};
});
test("a closing shows each drawer with the reason of its difference and who closed it",async()=>{
 ANSWERS={"proxy/shifts":{items:[drawer("2026-12-22T18:00:00Z",{shiftNumber:7,varianceMinor:-100,varianceReason:"Coins missing",closedBy:id(90),cashierId:id(90)})]}};
 const {host,done}=await open("?view=money&key=2026-12-22");
 assert.match(words(host),/Coins missing/);assert.match(words(host),/Olu Example/);assert.match(words(host),/Moved to the bank or the safe/);
 ANSWERS={};await done();
});

test("the staff list of a department names its head too",async()=>{
 const page=await open("?view=departments&key=Laboratory"),said=page.host.querySelector("#de-s").closest("section,.cx-card").textContent;
 assert.match(said,/Ada Example · TechnicianHead/);assert.match(said,/Bea Example/);await page.done();
});
test("the new head is chosen among the active staff of the open department, which cannot be changed",async()=>{
 let page=await open("?view=departments&key=Laboratory");
 await click(button(page.host,"Change head"));
 assert.deepEqual([...field("head").options].map(o=>o.textContent),["—","Bea Example · Technician"]);assert.equal(field("dept"),null);
 await fill(field("head"),id(22));await submit();await wait();
 assert.match(sent[0].at,new RegExp("departments/"+LAB+"/head$"));assert.equal(sent[0].body.headStaffId,id(22));await page.done();
 page=await open("?view=departments&key=M%C3%A9decine%20g%C3%A9n%C3%A9rale");assert.ok(button(page.host,"Name a head"),"nobody is replaced");await page.done();
 const staff=LISTS["departments/"+WARD+"/staff"];LISTS["departments/"+WARD+"/staff"]=[];
 page=await open("?view=departments&key=M%C3%A9decine%20g%C3%A9n%C3%A9rale");await click(button(page.host,"Name a head"));
 assert.match(dialogText(),/No active staff in this department: HR places them first/);
 LISTS["departments/"+WARD+"/staff"]=staff;await page.done();
});
test("departments without a head are said first, and lead to the page that names them",async()=>{
 const {host,done}=await open("?view=departments");
 assert.match(words(host),/1 department has no head/);await click(button(host,"Name heads"));
 assert.equal(new URL(dom.window.location.href).searchParams.get("part"),"heads");await done();
});
test("a head who left is not shown as the head in force; the history says what was replaced and what ended",async()=>{
 const heads=LISTS["departments/heads"];LISTS["departments/heads"]=[{...heads[0],headStaffId:id(21),headCurrent:false},heads[1]];
 ANSWERS={"lead-history":{items:[{id:id(1),post:"ASSISTANT",action:"END",staffName:"Bea Example",status:"APPLIED",proposedAt:"2026-12-20T08:00:00Z"},{id:id(2),post:"HEAD",action:"APPOINT",staffName:"Ada Example",status:"APPLIED",proposedAt:"2026-12-19T08:00:00Z"},
  {id:id(3),post:"HEAD",action:"APPOINT",staffName:"Cy Example",status:"APPLIED",proposedAt:"2026-12-18T08:00:00Z"}]}};
 const {host,done}=await open("?view=departments&key=Laboratory");
 assert.match(words(host),/Ada Example \(no longer in this department\)/);
 const story=host.textContent.slice(host.textContent.lastIndexOf("History"));
 assert.match(story,/Bea Example.*ended.*Ada Example.*in force.*Cy Example.*replaced/s);
 LISTS["departments/heads"]=heads;ANSWERS={};await done();
});
test("Staff leads to the recruitment requests, counts leave as HR does and lists the vacant posts",async()=>{
 assert.ok(part("shared.tsx").LINKS.staff.some(l=>l.href==="/workforce/hr/list/vacancies"));
 FIGURES.onLeaveToday=17;ANSWERS={"proxy/establishment":{vacantTotal:2,positions:[{positionId:id(1),title:"Midwife",department:"Maternity",planned:5,active:3,vacant:2}],proposals:[]}};
 const {host,done}=await open("?view=staff");
 assert.match(words(host),/On leave today17/);await click(tile(host,"Posts vacant").closest("button"));assert.match(dialogText(),/Midwife/);
 delete FIGURES.onLeaveToday;ANSWERS={};await done();
});

test("the deputy opens the account to confirm, and records nothing; the balance is said in words",async()=>{
 ANSWERS={"account-statement":{from:"2026-12-01",to:"2026-12-23",complete:true,currencies:[{currency:"XAF",openingMinor:0,advanceMinor:9000,repaymentMinor:2000,expenseMinor:0,reimbursementMinor:0,closingMinor:7000,waiting:1}],entries:[{entryId:id(11),entryOn:"2026-12-01",kind:"ADVANCE",amountMinor:9000,currency:"XAF",note:"First entry"}]}};
 let page=await open("?role=deputy&view=account");
 assert.doesNotMatch(words(page.host),/Not allowed/);assert.ok(button(row(page.host,"First entry"),"Confirm"));assert.equal(button(page.host,"Record an entry"),undefined);await page.done();
 page=await open("?view=account");assert.ok(button(page.host,"Record an entry"));
 assert.match(words(page.host),/The director owes the hospital.*7 000 XAF/);
 await click(button(page.host,"Print the statement"));assert.match(words(document.body),/9 000 XAF/);
 ANSWERS={};await page.done();
});
test("a correction opens with the present values, refuses to change nothing, and keeps the proof apart",async()=>{
 const list=LISTS["governance/account-entries"];
 LISTS["governance/account-entries"]=[{...list[0],note:"Fuel · Proof: receipt 4",state:"CONFIRMED",secondPersonRequired:false},{...list[1],replaced:true}];
 let page=await open("?view=account&key="+id(11));
 assert.match(words(page.host),/No second person was required/);assert.match(words(page.host),/Proofreceipt 4/);
 await click(button(page.host,"Correct details"));
 assert.equal(field("amount").value,"1000");assert.equal(field("purpose").value,"Fuel");assert.equal(field("proof").value,"receipt 4");
 await fill(field("why"),"Synthetic");await submit();await wait();assert.equal(sent.length,0);assert.match(dialogText(),/Nothing was changed/);
 await fill(field("amount"),"1200");await submit();await wait();
 assert.equal(sent[0].body.correctsEntryId,id(11));assert.equal(sent[0].body.amountMinor,1200);assert.match(sent[0].body.note,/^Fuel · Proof: receipt 4 · Correction: Synthetic$/);await page.done();
 page=await open("?view=account&key="+id(12));assert.equal(button(page.host,"Correct details").disabled,true);await page.done();
 page=await open("?view=account");await click(button(page.host,"Record an entry"));
 await fill(field("date"),"2027-01-01");await fill(field("kind"),"EXPENSE");await fill(field("amount"),"5");await fill(field("purpose"),"Later");await submit();await wait();
 assert.equal(sent.length,0,"a date to come is refused");await page.done();
 LISTS["governance/account-entries"]=list;
});

test("My work: the emergency alert leads to its page, the next approval is the urgent one, an entry to confirm is named",async()=>{
 ANSWERS={"emergency-status":{level:"MASS_CASUALTY",version:2,canDeclare:true}};
 let page=await open("");
 const alert=[...page.host.querySelectorAll("a")].find(a=>a.getAttribute("href")==="/workforce/emergency?view=mass");
 assert.ok(alert,"the alert opens the emergency page");assert.match(words(page.host),/Accounts? entr(?:y|ies) to confirm|Account entries to confirm/);
 await click(button(page.host,"Next approval"));assert.equal(new URL(dom.window.location.href).searchParams.get("key"),id(32));await page.done();
 ANSWERS={"emergency-status":{level:"NORMAL",version:1,canDeclare:true}};
 page=await open("");assert.ok(![...page.host.querySelectorAll("a")].some(a=>/view=mass/.test(a.getAttribute("href")??"")));await page.done();
 ANSWERS={};
 assert.ok(part("shared.tsx").LINKS.quality.some(l=>l.href==="/workforce/emergency?view=mass"));
});

// 25 December 2026: steps the incident service refuses are not offered, and a note is read in the reader's language.
test("an incident: the acting director is offered no step they may not take, and nobody closes their own report",async()=>{
 const incident={incidentId:id(81),number:12,category:"PATIENT_FALL",severity:"MINOR",harm:"MINOR",description:"A synthetic fall",occurredAt:"2026-12-22T08:00:00Z",reportedAt:"2026-12-22T09:00:00Z",status:"ASSIGNED",place:"Laboratory",version:2,assigneeId:id(21),reportedByMe:false};
 try{
  ANSWERS={"incidents/proxy/reports":{incidents:[incident]}};
  let page=await open("?view=quality&key="+id(81));
  assert.ok(button(page.host,"Assign"));assert.equal(button(page.host,"Close incident").disabled,false);await page.done();
  page=await open("?role=acting&view=quality&key="+id(81));
  assert.match(words(page.host),/A synthetic fall/,"the incident is still read");
  assert.equal(button(page.host,"Assign"),undefined);assert.equal(button(page.host,"Close incident"),undefined);await page.done();
  ANSWERS={"incidents/proxy/reports":{incidents:[{...incident,reportedByMe:true}]}};
  page=await open("?view=quality&key="+id(81));
  assert.equal(button(page.host,"Close incident").disabled,true);assert.match(words(page.host),/Another person closes your own report/);await page.done();
 }finally{ANSWERS={};}
});
test("the parts of a patient's note are named in the reader's language",async()=>{
 const {PatientNotes}=part("PatientNotes.tsx"),real=globalThis.fetch;
 const line={encounterId:id(61),noteId:id(62),title:"Note",author:id(21),signedAt:"2026-12-22T08:00:00Z"};
 globalThis.fetch=async(_url,init={})=>init.method!=="POST"?answer({open:true}):answer(JSON.parse(init.body).noteId?{...line,body:"",sections:{history:"Toux",plan:"Repos"}}:{notes:[line],more:false});
 const host=document.createElement("div");document.body.append(host);const page=createRoot(host);
 try{
  await act(async()=>{page.render(React.createElement(PatientNotes,{tr:(_en,fr)=>fr,personName:()=>"Ada Example"}));});await wait();
  await fill(host.querySelector("#qu-notes-no"),"SYN-1");
  await act(async()=>{host.querySelector("form").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));});await wait();
  await click(button(host,"Ouvrir"));
  assert.match(words(host),/Anamnèse/);assert.match(words(host),/Toux/);assert.doesNotMatch(words(host),/history/);
 }finally{globalThis.fetch=real;await act(async()=>page.unmount());host.remove();}
});
