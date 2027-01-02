// Director workspace (drawing 12), second half: supplies, quality, announcements, delegation, reports and settings, and the page where staff find what
// management gave them (audits 05 and 06, 24 December 2026). The pages run here with synthetic answers.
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
for(const k of ["document","HTMLElement","Element","Node","Event","MouseEvent","HTMLInputElement","HTMLTextAreaElement","HTMLSelectElement","HTMLAnchorElement","MutationObserver","sessionStorage","localStorage"])globalThis[k]=dom.window[k];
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
  if(name==="next/navigation")return {useRouter:()=>ROUTER,useSearchParams:()=>new URLSearchParams(dom.window.location.search),usePathname:()=>"/workforce/analytics/director"};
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
/** Addresses the page moved to. */
const REPLACED=[],ROUTER={push(){},replace(to){REPLACED.push(to);}};
/** Answers of one test, by a piece of the address: a body, or a status number for a refusal. They come before the lists above. */
let ANSWERS={};
/** Refusals of the next commands, in order; null is an accepted one. */
let REFUSE=[];
const answer=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"content-type":"application/json"}});
globalThis.fetch=async(url,init={})=>{
 const at=String(url);
 if(init.method==="POST"||init.method==="PUT"){sent.push({at,method:init.method,body:JSON.parse(init.body)});const no=REFUSE.shift();return no?answer({error:no},409):answer({ok:true},201);}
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
async function show(element){const host=document.createElement("div");document.body.append(host);const page=createRoot(host);sent=[];
 await act(async()=>{page.render(element);});await wait();await wait();
 return {host,done:async()=>{await act(async()=>page.unmount());host.remove();document.body.textContent="";ANSWERS={};REFUSE=[];}};}
async function open(query){
 sent=[];dom.window.history.replaceState(null,"","/workforce/analytics/director"+query);
 const {DirectorWorkspace}=load("apps/web/components/analytics/director/DirectorWorkspace.tsx");
 const host=document.createElement("div");document.body.append(host);const page=createRoot(host);
 const state={signedIn:true,identityReady:true,user:"Synthetic Director",person:null,facility:"F1",scopeKey:"k",staffId:id(99),roleProfile:"R38",statuses:{M28:"available",M24:"available",M29:"available"}};
 await act(async()=>{page.render(React.createElement(DirectorWorkspace,{state}));});await wait();await wait();
 return {host,done:async()=>{await act(async()=>page.unmount());host.remove();document.body.textContent="";ANSWERS={};REFUSE=[];}};
}
const button=(box,words)=>[...box.querySelectorAll("button")].find(b=>b.textContent.trim()===words);
const click=async b=>{assert.ok(b,"the button is there");await act(async()=>{b.click();});await wait();};
const fill=(el,value)=>act(async()=>{const p=Object.getPrototypeOf(el);Object.getOwnPropertyDescriptor(p,"value").set.call(el,value);el.dispatchEvent(new dom.window.Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));});
const row=(host,words)=>[...host.querySelectorAll("tbody tr")].find(r=>r.textContent.includes(words));
const field=k=>document.querySelector("#f-"+k);
const submit=()=>act(async()=>{document.querySelector("form.cx-form").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));});

const dialogText=()=>document.querySelector("#box")?.textContent??"";
const urlOf=()=>new URL(dom.window.location.href).searchParams;
const incident=(n,extra={})=>({incidentId:id(n),number:n,category:"PATIENT_FALL",severity:"MINOR",description:"Synthetic fall "+n,occurredAt:"2026-12-22T08:00:00Z",reportedAt:"2026-12-22T09:00:00Z",status:"REPORTED",place:"Laboratory",version:1,...extra});

test("a complaint is answered in one step: the director is named first, a second press names nobody again, and an answered one is closed",async()=>{
 let page=await open("?view=quality&part=complaint&key="+id(41));
 await click(button(page.host,"Record the answer"));
 await fill(field("answer"),"We are sorry");await fill(field("done"),"Queue reorganised");
 REFUSE=[null,"unavailable"];await submit();await wait();await submit();await wait();
 assert.equal(sent.length,4);
 assert.match(sent[0].at,/\/assign$/);assert.equal(sent[0].body.assignedTo,id(99));assert.equal(sent[0].body.expectedVersion,1);
 assert.match(sent[1].at,/\/answer$/);assert.equal(sent[1].body.expectedVersion,2);assert.equal(sent[1].body.response,"We are sorry\nQueue reorganised");
 assert.equal(sent[2].body.commandId,sent[0].body.commandId);assert.equal(sent[3].body.commandId,sent[1].body.commandId);
 assert.notEqual(sent[0].body.commandId,sent[1].body.commandId);
 await page.done();
 ANSWERS={"governance/complaints":{items:[{...LISTS["governance/complaints"][0],state:"ANSWERED",version:5}]}};
 page=await open("?view=quality&part=complaint&key="+id(41));await click(button(page.host,"Close"));await submit();await wait();
 assert.match(sent[0].at,/\/close$/);assert.equal(sent[0].body.expectedVersion,5);await page.done();
});
test("incidents: open and closed apart, the filled-in facts and the later additions on the page of one",async()=>{
 ANSWERS={"/additions":{additions:[{additionId:id(5),text:"Rail repaired",recordedAt:"2026-12-23T08:00:00Z",recordedByMe:false}]},
  "/incidents/proxy/reports":{incidents:[incident(81,{witness:"Synthetic witness",prevention:"Dry floor"}),incident(82,{status:"CLOSED",closingNote:"Floor replaced"})]}};
 let page=await open("?view=quality");
 await click([...page.host.querySelectorAll(".cx-chips button")].find(b=>b.textContent.startsWith("Closed")));
 assert.equal(row(page.host,"Synthetic fall 81"),undefined);assert.ok(row(page.host,"Synthetic fall 82"));
 const kept=ANSWERS;await page.done();ANSWERS=kept;
 page=await open("?view=quality&key="+id(81));
 for(const w of [/Synthetic witness/,/Dry floor/,/Rail repaired/])assert.match(page.host.textContent,w);
 assert.doesNotMatch(page.host.textContent,/Why it happened/,"an empty part is not listed");
 await page.done();ANSWERS=kept;
 page=await open("?view=quality&key="+id(82));assert.match(page.host.textContent,/Floor replaced/);await page.done();
});
test("emergency access: Review stands only before a reviewer; the others read who decides",async()=>{
 const list={items:[{grantId:id(6),actorRef:id(90).slice(0,8),grantedAt:"2026-12-22T08:00:00Z",resourceRef:"x",reviewStatus:"PENDING"}]};
 for(const [held,offered] of [[["READ"],false],[["READ","REVIEW"],true]]){
  ANSWERS={"my-authorities":{emergencyAccess:held},"emergency-access-overview":list};
  const page=await open("?view=quality");
  assert.equal([...page.host.querySelectorAll("a")].some(a=>a.textContent.trim()==="Review"),offered);
  assert.equal(/A person named as reviewer/.test(page.host.textContent),!offered);
  assert.doesNotMatch(page.host.textContent,/00000000/);await page.done();
 }
});
test("supplies: a purchase that waits stands first and is decided under Approvals; an ending contract is shown, none is not",async()=>{
 let page=await open("?view=supplies");
 assert.doesNotMatch(page.host.textContent,/Contracts ending soon/);
 assert.match(row(page.host,"Oxygen cylinders").textContent,/Waits for a decision/);
 await click(button(row(page.host,"Oxygen cylinders"),"Review"));
 assert.equal(urlOf().get("view"),"approvals");assert.equal(urlOf().get("key"),id(31));await page.done();
 ANSWERS={"office/contracts":{items:[{contractId:id(8),supplierTitle:"Synthetic Gas",contractRef:"C-8",effectiveUntil:"2027-01-10",state:"ENDING_SOON"},{contractId:id(9),supplierTitle:"Other",state:"ACTIVE"}]}};
 page=await open("?view=supplies");assert.match(page.host.textContent,/Contracts ending soon.*Synthetic Gas.*10\/01\/2027/s);assert.doesNotMatch(page.host.textContent,/Other/);await page.done();
});
test("announcements: the hospital's groups with their people, a group with nobody is refused before sending, and the list says who read",async()=>{
 ANSWERS={"announcement-audiences":{items:[{code:"ALL_STAFF",en:"All staff",fr:"Tout le personnel",people:12},{code:"LAB",en:"Laboratory",fr:"Laboratoire",people:0}]},
  "governance/announcements":{items:[{announcementId:id(1),title:"Water cut",body:"Tomorrow",audience:"ALL_STAFF",sentAt:"2026-12-22T08:00:00Z",sentBy:id(90),recipients:12,readBy:5},
   {announcementId:id(2),title:"Old notice",body:"Before",audience:"OPD",sentAt:"2026-11-22T08:00:00Z",sentBy:id(90),recipients:null}]}};
 let page=await open("?view=announce");
 assert.match(row(page.host,"Water cut").textContent,/Read 5 of 12/);assert.match(row(page.host,"Old notice").textContent,/Outpatients.*Not sent to inboxes/);
 await click(button(page.host,"New announcement"));
 assert.ok([...field("to").options].some(o=>o.textContent==="All staff (12 people)"));
 await fill(field("title"),"Power cut");await fill(field("text"),"Tonight at nine");await fill(field("to"),"LAB");await submit();await wait();
 assert.equal(sent.length,0);
 await fill(field("to"),"ALL_STAFF");await submit();await wait();
 assert.equal(sent.length,1);assert.equal(sent[0].body.audience,"ALL_STAFF");assert.equal(sent[0].body.body,"Tonight at nine");await page.done();
 ANSWERS={"announcement-audiences":404};
 page=await open("?view=announce");await click(button(page.host,"New announcement"));
 assert.ok([...field("to").options].some(o=>o.value==="OPD"),"an older service: the groups of the drawing");await page.done();
});
test("delegation: one form and one list; one naming for every service, earlier records beside it, and the letter",async()=>{
 const named={id:id(1),person_id:id(91),name:"Synthetic Person",starts_on:"2027-01-02",ends_on:"2027-01-09",decisions:["LEAVE"],reason:"Synthetic absence",named_by:"Synthetic Director",version:1,state:"UPCOMING",may_decide:false};
 const board={items:[named],may_name:true,may_set:true,settings:{version:0,namers:["DIRECTOR","ADMINISTRATOR"],max_days:10,decisions:["LEAVE","PURCHASES"],second_person:false},
  decisions:[{code:"LEAVE",en:"Leave",fr:"Congés"},{code:"PURCHASES",en:"Purchases",fr:"Achats"}],people:[{person_id:id(91),name:"Synthetic Person",staff_id:"SYN-1"}]};
 const before={delegationId:id(2),delegateId:id(90),startsOn:"2026-12-20",endsOn:"2027-01-20",reason:"Leave",state:"ACTIVE",version:1};
 ANSWERS={"workforce/director-stand-ins":board,"hr/proxy/director-stand-ins":{items:[],total:0},"governance/delegations":{items:[before]}};
 let page=await open("?view=delegation");await wait();
 assert.match(page.host.textContent,/Starts on 02\/01\/2027/);assert.match(page.host.textContent,/acting director account only/);assert.match(page.host.textContent,/in every service/);
 assert.equal(page.host.querySelectorAll("table").length,1,"one list");
 await click(button(page.host,"Letter"));
 assert.match(document.body.textContent,/assure l’intérim de la direction du 02\/01\/2027 au 09\/01\/2027/);assert.match(document.body.textContent,/acts as director from/);
 await page.done();
 // the one form: who, the last day, the decisions and the reason go to the sign-in service, and the period has the hospital's limit
 ANSWERS={"workforce/director-stand-ins":board,"hr/proxy/director-stand-ins":{items:[],total:0},"governance/delegations":{items:[]}};
 page=await open("?view=delegation");await wait();await click(button(page.host,"Name a person"));
 const form=()=>[...document.querySelectorAll("form.form-stack")].find(f=>f.querySelector("select")),send=()=>act(async()=>{form().dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));});
 const dates=()=>form().querySelectorAll('input[type="date"]');
 await send();await wait();assert.equal(sent.length,0);assert.match(form().textContent,/Choose a person/);
 await fill(form().querySelector("select"),id(91));await fill(form().querySelector('input[maxlength="300"]'),"Synthetic absence");
 await fill(dates()[1],"2027-01-20");await send();await wait();assert.equal(sent.length,0);assert.match(form().textContent,/At most 10 days/);
 // No decision is ticked beforehand: what is handed over is chosen, and a naming without any is refused.
 await fill(dates()[1],"2026-12-28");assert.equal([...form().querySelectorAll('input[type="checkbox"]')].filter(x=>x.checked).length,0);
 await send();await wait();assert.equal(sent.length,0);assert.match(form().textContent,/Tick at least one/);
 await click(form().querySelector('input[value="LEAVE"]'));await send();await wait();
 assert.equal(sent.length,1);assert.match(sent[0].at,/identity-and-access\/workforce\/director-stand-ins$/);
 const {commandId,...named1}=sent[0].body;assert.match(commandId,/^[0-9a-f-]{36}$/);
 assert.deepEqual(named1,{personId:id(91),startsOn:"2026-12-23",endsOn:"2026-12-28",decisions:["LEAVE"],reason:"Synthetic absence"});
 await page.done();
});
test("reports: a monthly report that waits is opened where its figures stand; an approved one is marked sent",async()=>{
 const stat=(n,status)=>({id:id(n),reportType:"MONTHLY",periodStart:"2026-11-01",periodEnd:"2026-11-30",status,preparedBy:id(90),version:1});
 ANSWERS={"status=READY":{items:[stat(55,"READY")],page:0,size:50,total:1},"status=APPROVED":{items:[],page:0,size:50,total:0},"report-types":[]};
 let page=await open("?view=reports");
 const link=[...page.host.querySelectorAll("a")].find(a=>a.href.includes("report="+id(55)));
 assert.ok(link,"the waiting monthly report has its link");assert.equal(link.textContent.trim(),"Review");await page.done();
 ANSWERS={"governance/reports":{items:[{...LISTS["governance/reports"][0],state:"APPROVED",version:4}]}};
 page=await open("?view=reports&key="+id(51));await click(button(page.host,"Mark sent"));await submit();await wait();
 assert.match(sent[0].at,/\/sent$/);assert.equal(sent[0].body.expectedVersion,4);await page.done();
});
const PROFILE={version:6,values:{hospitalName:"Synthetic Hospital",city:"Douala",currency:"XAF"}};
const changes=(extra={})=>({canSave:false,canPropose:true,canDecide:true,secondPerson:true,waiting:null,decided:[],...extra});
const WAITING={proposalId:id(77),outdated:false,reason:"New phone",changes:[{field:"phone",was:null,now:"600000000"}],proposedBy:id(90),proposedAt:"2026-12-22T08:00:00Z",mine:false,mayDecide:true};
const extras=(name,props)=>show(React.createElement(load("apps/web/components/facility-configuration/control-panel/DirectorExtras.tsx")[name],{locale:"en",go(){},...props}));
const input=name=>document.querySelector('[name="'+name+'"]');
const sendForm=()=>act(async()=>{document.querySelector("form.why").dispatchEvent(new dom.window.Event("submit",{bubbles:true,cancelable:true}));});
const reason=()=>document.querySelector("form.why textarea[required]");
test("the director's old settings address leads to the control panel, to the section that has what stood there",async()=>{
 const page=await open("?view=settings");
 assert.ok([...page.host.querySelectorAll("a")].some(a=>a.getAttribute("href")==="/workforce/facility/facility-hierarchy?view=settings&section=profile"));
 assert.equal(REPLACED.at(-1),"/workforce/facility/facility-hierarchy?view=settings&section=profile");await page.done();
 const jobs=await open("?view=settings&part=work-by-job");
 assert.equal(REPLACED.at(-1),"/workforce/facility/facility-hierarchy?view=settings&section=access&area=M33");await jobs.done();
 assert.match(load("apps/web/components/analytics/director/shared.tsx").panelAddress(null,"fr"),/&section=profile&lang=fr$/,"a French link stays French");
});
test("control panel: a change of the profile is proposed with every other value kept; who may save it has the form of the profile instead",async()=>{
 ANSWERS={"facility-profile/changes":changes(),"M29/facility-profile":PROFILE};
 let told=0,page=await extras("ProfileProposals",{onChanged(){told++;}});
 await click(button(page.host,"Propose a change"));await fill(input("city"),"Yaoundé");await fill(reason(),"Moved");await sendForm();await wait();
 assert.equal(sent.length,1);assert.equal(sent[0].method,"POST");assert.match(sent[0].at,/facility-profile\/changes$/);
 assert.equal(sent[0].body.expectedVersion,6);assert.equal(sent[0].body.reason,"Moved");assert.equal(sent[0].body.values.city,"Yaoundé");assert.equal(sent[0].body.values.currency,"XAF");
 assert.equal(told,1);await page.done();
 ANSWERS={"facility-profile/changes":changes({canSave:true}),"M29/facility-profile":PROFILE};
 page=await extras("ProfileProposals");assert.equal(button(page.host,"Propose a change"),undefined);await page.done();
});
test("control panel: a proposal without a change or a reason is not sent, and a retry after a lost answer keeps its number",async()=>{
 ANSWERS={"facility-profile/changes":changes(),"M29/facility-profile":PROFILE};
 const page=await extras("ProfileProposals");
 await click(button(page.host,"Propose a change"));await fill(reason(),"Moved");await sendForm();await wait();
 assert.equal(sent.length,0);assert.match(document.body.textContent,/Nothing was changed/);
 await fill(input("city"),"Buea");await fill(reason(),"");await sendForm();await wait();assert.equal(sent.length,0);
 await fill(reason(),"Moved again");
 const answers=globalThis.fetch;let lost=true;
 globalThis.fetch=async(url,init={})=>{const r=await answers(url,init);if(init.method==="POST"&&lost){lost=false;throw new TypeError("lost");}return r;};
 try{await sendForm();await wait();assert.match(document.body.textContent,/We do not know yet whether it was saved/);await sendForm();await wait();}finally{globalThis.fetch=answers;}
 assert.equal(sent.length,2);assert.equal(sent[0].body.commandId,sent[1].body.commandId);await page.done();
});
test("control panel: the waiting change is approved by another person, refused with a reason, taken back by its author; an outdated one is not approved",async()=>{
 const shown=async w=>{ANSWERS={"facility-profile/changes":changes({waiting:{...WAITING,...w}}),"M29/facility-profile":PROFILE};return extras("ProfileProposals",{withPropose:false});};
 let page=await shown({});
 assert.match(page.host.textContent,/600000000/);assert.equal(button(page.host,"Take back"),undefined);assert.equal(button(page.host,"Propose a change"),undefined);
 await click(button(page.host,"Refuse"));await sendForm();await wait();assert.equal(sent.length,0,"a refusal needs its reason");
 await fill(reason(),"Wrong number");await sendForm();await wait();
 assert.match(sent[0].at,new RegExp("changes/"+id(77)+"/decision$"));assert.equal(sent[0].body.decision,"REFUSE");assert.equal(sent[0].body.note,"Wrong number");await page.done();
 page=await shown({});await click(button(page.host,"Approve"));await sendForm();await wait();
 assert.equal(sent[0].body.decision,"APPROVE");assert.equal(sent[0].body.note,null);await page.done();
 page=await shown({mine:true,mayDecide:false});
 assert.equal(button(page.host,"Approve"),undefined);await click(button(page.host,"Take back"));await sendForm();await wait();
 assert.equal(sent[0].body.decision,"WITHDRAW");await page.done();
 page=await shown({outdated:true});assert.equal(button(page.host,"Approve"),undefined);assert.ok(button(page.host,"Refuse"));await page.done();
});
test("control panel: the limit and the main fees are amounts; a refused read and a failed one are said apart",async()=>{
 ANSWERS={"governance/approvals-policy":{twoSignaturesAboveMinor:1000000},"director-fees":[{row:"GENERAL_CONSULTATION",chargeCode:"C1",amountMinor:5000,currency:"XAF"},{row:"DELIVERY",chargeCode:"C2",amountMinor:null}]};
 let page=await extras("LimitsAndFees"),text=page.host.textContent;
 assert.match(text,/1\D+000\D+000\s+XAF/);assert.match(text,/General consultation5\D+000\s+XAF/);assert.match(text,/Specialist consultationNot set/);assert.match(text,/DeliveryNo price in force/);await page.done();
 ANSWERS={"governance/approvals-policy":403,"director-fees":500};
 page=await extras("LimitsAndFees");assert.match(page.host.textContent,/Your job may not see this/);assert.match(page.host.textContent,/Could not be read/);assert.ok(button(page.host,"Try again"));await page.done();
 ANSWERS={"facility-profile/changes":403};
 page=await extras("ProfileProposals");assert.match(page.host.textContent,/Your job may not see this/);await page.done();
});

const given=props=>show(React.createElement(load("apps/web/components/dashboards/GivenToMe.tsx").GivenToMe,props??{}));
test("Given to me: an action is closed, a question needs its answer, an incident takes information and has no Close",async()=>{
 ANSWERS={"governance/actions/mine":{items:[{actionId:id(1),title:"Check the doors",dueOn:"2026-12-30",state:"OPEN",version:2},{actionId:id(2),title:"Q",question:"How many beds?",needsAnswer:true,dueOn:"2026-12-30",state:"OPEN",version:3}]},
  "scope=assigned":{incidents:[incident(81,{assignmentNote:"See the floor",assignedToMe:true})]},"/additions":{additions:[]}};
 let page=await given();const kept=ANSWERS;
 await click(button(row(page.host,"Check the doors"),"Mark done"));await submit();await wait();
 assert.match(sent[0].at,new RegExp("actions/"+id(1)+"/done$"));assert.equal(sent[0].body.expectedVersion,2);assert.ok(!("note" in sent[0].body));
 await page.done();ANSWERS=kept;page=await given();
 await click(button(row(page.host,"How many beds?"),"Answer"));await submit();await wait();assert.equal(sent.length,0,"a question needs an answer");
 await fill(field("note"),"Twelve");await submit();await wait();assert.equal(sent[0].body.note,"Twelve");
 assert.match(row(page.host,"Synthetic fall 81").textContent,/See the floor/);await page.done();ANSWERS=kept;
 page=await given({incidentId:id(81)});
 assert.ok(![...page.host.querySelectorAll("button")].some(b=>/^Close/.test(b.textContent.trim())),"management closes it");
 await click(button(page.host,"Add information"));await fill(field("text"),"Floor dried");await submit();await wait();
 assert.match(sent[0].at,/\/additions$/);assert.equal(sent[0].body.text,"Floor dried");await page.done();
 ANSWERS={"/incidents/proxy/reports":{incidents:[]}};
 page=await given({incidentId:id(82)});assert.match(page.host.textContent,/not one you reported/);await page.done();
});
test("the person's menu leads to Given to me, and a statistical report offers each step only with its right",()=>{
 const read=f=>readFileSync(path.join(root,f),"utf8");
 assert.match(read("apps/web/components/app-shell/AppShell.tsx"),/href="\/workforce\/given-to-me"[^\n]*<Inbox[^\n]*Confié à moi/);
 const view=read("apps/web/components/statistics/ReportView.tsx"),rights=read("apps/web/lib/app-shell/module-status.mjs");
 for(const [name,right] of [["statPrepare","stat_prepare"],["statApprove","stat_approve"],["statSubmit","stat_submit"],["statReopen","stat_reopen"]]){
  assert.ok(view.includes('useMayRead("'+name+'")'));assert.ok(rights.includes('"read.'+name+'":["analytics",["m28:'+right+'"]]'));}
});
