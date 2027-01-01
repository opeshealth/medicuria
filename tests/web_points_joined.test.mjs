/**
 * Steps that reach across pages: waiting changes of an account are decided where Human Resources look, "Mark read" is not an answer, lists read
 * themselves again without going blank, and a step is offered only to somebody the service lets do it. The components run in jsdom.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {existsSync,readFileSync} from "node:fs";
import path from "node:path";
import {createRequire} from "node:module";
import {fileURLToPath} from "node:url";
import {blockOf,canDecide,changeRequests,changeText,openedAlone,waitingChanges} from "../apps/web/lib/identity-and-access/staff-accounts.ts";
import {accountsForMe} from "../apps/web/components/identity-and-access/admin-it/my-work.ts";
import {canOpen,isRegister,pageFor,roleForProfile} from "../apps/web/lib/identity-and-access/admin-it/model.ts";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),".."),web=p=>readFileSync(path.join(root,"apps/web",p),"utf8").replace(/\r\n/g,"\n");
const app=createRequire(path.join(root,"apps/web/package.json")),{JSDOM}=app("jsdom"),ts=app("typescript");
const dom=new JSDOM("<!doctype html><body></body>",{url:"https://hospital.test/workforce",pretendToBeVisual:true});
for(const k of ["document","HTMLElement","Element","Node","Event","MouseEvent","HTMLInputElement","HTMLSelectElement","sessionStorage","localStorage"])globalThis[k]=dom.window[k];
globalThis.window=dom.window;globalThis.IS_REACT_ACT_ENVIRONMENT=true;
const React=app("react"),{createRoot}=app("react-dom/client"),{act}=React;
/** What the shared timer would call, and the answers of the services. */
const timed=[],answers={bff:null,jobs:[]};
const cache=new Map();
function load(relative){
 const file=path.join(root,relative);if(cache.has(file))return cache.get(file).exports;
 const module={exports:{}};cache.set(file,module);
 if(file.endsWith(".json")){module.exports=JSON.parse(readFileSync(file,"utf8"));return module.exports;}
 const out=ts.transpileModule(readFileSync(file,"utf8"),{fileName:file,compilerOptions:{esModuleInterop:true,jsx:ts.JsxEmit.ReactJSX,module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,allowJs:true}}).outputText;
 const from=createRequire(file);
 new Function("require","module","exports",out)(name=>{
  if(name==="react"||name.startsWith("react/"))return app(name);
  if(name==="next/link")return {__esModule:true,default:({children,...p})=>React.createElement("a",p,children)};
  if(name.endsWith(".css"))return {__esModule:true,default:new Proxy({},{get:(_,k)=>String(k)})};
  if(name.endsWith("/auto-refresh"))return {useAutoRefresh:(run,on=true)=>{timed[0]=on?run:null;}};
  if(name.endsWith("/clinical-bff"))return {bff:(...a)=>answers.bff(...a)};
  if(name.endsWith("/facility-profile"))return {useFacilityProfile:()=>({values:{},timeZone:"Africa/Douala"}),showTime:String,showDate:String,showDateTime:String,facilityZone:()=>"Africa/Douala",facilityToday:()=>"2026-12-24"};
  if(name.endsWith("/staff-directory"))return {useStaffDirectory:()=>({phase:"ready",entries:[],find:()=>({displayName:"Nurse Example"})})};
  if(name.endsWith("/staff-accounts"))return {readJobs:async()=>({ok:true,data:{jobs:answers.jobs}})};
  if(name.endsWith("/shared-pickers/pickers"))return {patientLabel:()=>"Patient",usePatientIdentities:()=>({})};
  if(name.endsWith("/dashboards/kit"))return kit;
  if(name.endsWith("/app-shell/ListRead"))return {UnreadList:()=>null};
  if(name.startsWith(".")){
   const base=path.relative(root,path.resolve(path.dirname(file),name)),ext=["",".ts",".tsx","/index.ts"].find(e=>existsSync(path.join(root,base+e))&&/\.[a-z]+$/.test(base+e));
   if(ext===undefined)throw Error("not found: "+name+" from "+relative);
   return /\.mjs$/.test(base+ext)?from(path.join(root,base+ext)):load(base+ext);
  }
  return from(name);
 },module,module.exports);return module.exports;
}
const h=React.createElement,box=({children})=>h("div",null,children);
const kit={InFrontDialog:({open,children})=>open?h("div",{role:"dialog"},children):null,StateMessage:({kind,message,title})=>h("p",{"data-kind":kind},title,message),Field:box,FormActions:box,FacilityDateTimeInput:()=>null,formatFacilityDateTime:String,ConfirmDialog:()=>null,Panel:box,CriticalAlert:({title})=>h("p",null,title),CriticalAlerts:box,
 CheckField:({id,label,checked,onChange})=>h("label",null,h("input",{id,type:"checkbox",checked,onChange:e=>onChange(e.target.checked)}),label)};
const settle=()=>act(async()=>{for(let i=0;i<8;i++)await new Promise(r=>setTimeout(r,0));});
async function show(node){const host=document.createElement("div");document.body.append(host);const view=createRoot(host);await act(async()=>view.render(node));await settle();return {host,done:()=>act(async()=>view.unmount())};}

const account=x=>({account_id:"a1",user_ref:"u1",staff_id:"STF-1",given_name:"Ada",family_name:"Example",jobs:[],state:"suspended",account_status:"SUSPENDED",...x});
const change=x=>({change_id:"c1",account_id:"a1",kind:"REACTIVATE",status:"PROPOSED",proposed_at:"2026-12-23T08:00:00Z",can_be_decided_by_you:true,decision_block:null,...x});
test("a change of an account that waits is a request of its own, decided by whom the service names",()=>{
 const list=[change(),change({change_id:"c2",status:"APPLIED"}),change({change_id:"c3",account_id:"elsewhere"}),change({change_id:"c4",can_be_decided_by_you:false,decision_block:"YOU_PREPARED_IT"})];
 assert.deepEqual(waitingChanges(list).map(c=>c.change_id),["c1","c3","c4"]);
 const waiting=changeRequests([account()],list);
 assert.deepEqual(waiting.map(r=>[r.key,canDecide(r),blockOf(r),openedAlone(r,[])]),[["c1",true,null,true],["c4",false,"YOU_PREPARED_IT",true]],"an account without a name here is never decided unseen");
 assert.deepEqual(accountsForMe([account()],[],list).map(x=>x.step),["decide"],"counted in My work of whoever may decide it");
 assert.deepEqual(accountsForMe([account()],[],[change({can_be_decided_by_you:false})]),[]);
 const nurse=[{code:"JOB_NURSE",name_en:"Nurse",name_fr:"Infirmier"}];
 assert.equal(changeText("en",change(),nurse),"Open the account again");
 assert.equal(changeText("fr",change({kind:"CHANGE_JOB",roles:["JOB_NURSE","OLD_CODE"]}),nurse),"Changer le poste : Infirmier","a code nobody knows is not shown");
 const decide=web("lib/identity-and-access/staff-hr.ts");
 assert.match(decide,/r\.change\?decideChange\(r\.change\.change_id,approve,note\)/);assert.match(decide,/some\(r=>!r\.job&&!r\.change\)/,"no staff file link is decided with a change");
});
test("a message about a person opens that person's account",()=>assert.match(web("components/identity-and-access/admin-it/StaffAccounts.tsx"),/a\.account_id===record\|\|a\.user_ref===record/));
test("Mark read marks as read; it never answers an alert",()=>{
 for(const f of ["components/drawn-support/register/RegisterPages.tsx","components/programmes/drawn/Pages.tsx","components/identity-and-access/admin-it/Pages.tsx"]){
  assert.ok(!web(f).includes("inbox.ack("),f);assert.match(web(f),/inbox\.markRead\(\[/,f);}
});
test("the director opens the eight registers drawn for them, and nothing else changes for them",()=>{
 for(const [screen,view,page] of [["M29-S04",null,"publications"],["M33-S05",null,"reviews"],["M32-S05","erasure","erasure"],["M33-S04","competency","competency"],["M34-S04",null,"exports"],["M34-S05",null,"retention"],["M40-S04",null,"recovery"],["M40-S02",null,"incidents"]]){
  assert.equal(pageFor(screen,view),page);assert.ok(isRegister(page)&&canOpen("director",page),page);}
 for(const screen of ["M29-S01","M33-S01","M33-S04","M32-S05","M28-S04","M37-S01"]){const page=pageFor(screen,null);assert.ok(!(isRegister(page)&&canOpen("director",page)),screen);}
 assert.equal(roleForProfile("R38"),"director");for(const deputy of ["R38A","R38D"])assert.equal(roleForProfile(deputy),null,deputy);
 const route=web("app/workforce/clinical/[screenId]/page.tsx");
 assert.equal(route.split("??directorRegister(shellState.roleProfile,").length-1,2);assert.match(route,/m37Admin=[^\n]*\?adminItProfile\(shellState\.roleProfile\):null;/,"their notifications stay in their own workspace");
});
test("a step is offered to those whose right the service names",()=>{
 assert.match(web("lib/app-shell/module-status.mjs"),/"gov\.confirmEntry":\["operations",\["gov:budget_manage","gov:account_confirm"\]\]/);
 assert.match(web("components/dashboards/triage/emergency/EdScreens.tsx"),/mayChange=useMayChange\("clinical:workflow_rules"\),boss=\(role==="charge"\|\|role==="director"\)&&mayChange;/);
 assert.match(web("components/identity-and-access/GrantAdminWorkbench.tsx"),/keeps=steps===null\|\|!!steps\?\.includes\("APPROVE"\)/);
 assert.match(web("components/analytics/director/Approvals.tsx"),/<DecisionsCard headcount=\{false\}\/>/,"the headcount stands in the list above");
});
test("the nurses of a ward stay on screen while they are read again and when that read fails; a refusal takes them away",async()=>{
 const rows=[{assignmentId:"n1",id:"n1",nurseId:"u1",bedId:null,startsAt:"2026-12-24T06:00:00Z",endsAt:"2026-12-25T18:00:00Z",state:"ACTIVE",status:"ACTIVE"}];
 answers.bff=async()=>({ok:true,status:200,data:{assignments:rows}});
 const {NurseAssignmentsPanel}=load("apps/web/components/beds/NurseAssignmentsPanel.tsx");
 const page=await show(h(NurseAssignmentsPanel,{wardId:"w1",lang:"en",beds:[]}));
 assert.match(page.host.textContent,/Nurse Example/);assert.equal(typeof timed[0],"function","read again by itself");
 answers.bff=async()=>({ok:false,status:503,error:"unavailable"});await act(async()=>timed[0]());await settle();
 assert.match(page.host.textContent,/Nurse Example/);assert.equal(page.host.querySelector("[data-kind=loading],[data-kind=unavailable]"),null);
 answers.bff=async()=>({ok:false,status:403,error:"denied"});await act(async()=>timed[0]());await settle();
 assert.doesNotMatch(page.host.textContent,/Nurse Example/);await page.done();
});
test("a doctor's open consultations are read again quietly: a failed read keeps the list, a new list replaces it",async()=>{
 let answer;
 const real=globalThis.fetch;globalThis.fetch=async()=>answer();
 try{
  const {useOwnConsultations}=load("apps/web/components/encounters/OwnConsultations.tsx");
  const seen=[];const Probe=()=>{const o=useOwnConsultations(true);seen.push(o.phase);return h("p",null,o.phase+":"+(o.own?o.own.length:"none"));};
  answer=()=>Response.json({items:[],entries:[]});
  const page=await show(h(Probe));const first=page.host.textContent;seen.length=0;
  answer=()=>{throw Error("offline");};await act(async()=>timed[0]());await settle();
  assert.equal(first,"ready:0");assert.equal(page.host.textContent,first);assert.ok(!seen.includes("reading"),"nothing blinks");
  answer=()=>new Response("{}",{status:500});await act(async()=>timed[0]());await settle();assert.equal(page.host.textContent,first);
  await page.done();
 }finally{globalThis.fetch=real;}
});
test("who receives other messages: shown below, only what changed is sent, and a group without jobs stops nobody",async()=>{
 answers.jobs=[{code:"JOB_NURSE",name_en:"Nurse",name_fr:"Infirmier"},{code:"JOB_DOCTOR",name_en:"Doctor",name_fr:"Médecin"}];
 const cover={roles:[{role:"DOCTOR",jobs:["JOB_DOCTOR"],holders:2,gapFrom:null}],escalationJobs:["JOB_DOCTOR"],escalationHolders:2,rotaRead:true,revision:4,
  otherRoles:[{role:"CRITICAL_LIMIT_REVIEWER",jobs:["JOB_DOCTOR"],holders:2},{role:"PATIENT_PORTAL_DESK",jobs:[],holders:0},{role:"STAFF_ED",jobs:["JOB_NURSE"],holders:3}]};
 const sent=[];let read=cover;const api=async(method,_path,body)=>{if(method==="PUT"){sent.push(body);return {ok:true,data:{revision:5}};}return {ok:true,data:read};};
 const {AlertCover}=load("apps/web/components/notifications/AlertCover.tsx");
 let page=await show(h(AlertCover,{api,lang:"en",revision:4,onRevision(){}}));
 const names=[...page.host.querySelectorAll("legend")].map(x=>x.textContent);
 assert.deepEqual(names.slice(-3),["Review of critical limits (2 people)","Messages from patients (0 people)","Announcements: Emergency (3 people)"]);
 assert.doesNotMatch(page.host.textContent,/Nobody holds these jobs/,"no alarm for an ordinary message");
 const press=async()=>{await act(async()=>[...page.host.querySelectorAll("button")].at(-1).click());await settle();};
 await press();assert.deepEqual(sent.at(-1),{roles:{DOCTOR:["JOB_DOCTOR"]},escalationJobs:["JOB_DOCTOR"],expectedRevision:4});
 await act(async()=>page.host.querySelector("#cfg-cover-STAFF_ED-JOB_DOCTOR").click());await press();
 assert.deepEqual(sent.at(-1).roles,{DOCTOR:["JOB_DOCTOR"],STAFF_ED:["JOB_NURSE","JOB_DOCTOR"]});
 const before=sent.length;await act(async()=>page.host.querySelector("#cfg-cover-STAFF_ED-JOB_NURSE").click());await press();
 assert.equal(sent.length,before,"the last job of a group is not taken away");await page.done();
 const {otherRoles,...older}=cover;read=older;page=await show(h(AlertCover,{api,lang:"fr",revision:4,onRevision(){}}));
 assert.equal(page.host.querySelectorAll("fieldset").length,2);assert.doesNotMatch(page.host.textContent,/autres messages/);await press();
 assert.deepEqual(Object.keys(sent.at(-1).roles),["DOCTOR"]);await page.done();
});
test("a job that only reads the maternity records sees the state of the payment and no button",async()=>{
 const {PaidFirst}=load("apps/web/components/ui/PaidFirst.tsx"),two=x=>[x,x];
 const words={title:two("Planned birth"),plan:two("Plan"),start:two("Receive"),waiting:two("planned"),started:two("received")};
 const draw=(mayAct,state="WAITING")=>show(h(PaidFirst,{lang:"en",words,on:true,busy:false,mayAct,row:state?{state,paymentState:"UNPAID",paymentHolds:true}:null,onPlan(){},onStart(){},onCancel(){}}));
 let page=await draw(true);assert.equal(page.host.querySelectorAll("button").length,2);await page.done();
 page=await draw(false);assert.match(page.host.textContent,/Planned birth/);assert.equal(page.host.querySelectorAll("button,input").length,0);await page.done();
 assert.match(web("components/wards-maternity/MaternityPaidFirst.tsx"),/asked=mayAct&&[^\n]*\n if\(!asked&&!own\.length\)return null;/,"no empty card");
 assert.match(web("lib/app-shell/module-status.mjs"),/"read\.maternityForms":\["clinical",\["maternity:write"\]\]/);
 assert.match(web("components/wards-maternity/ChildHealth.tsx"),/primary=false\)=>mayAdd&&<button/);
});
test("the beds, the deaths, the consultations and the support registers read themselves again and keep what is shown",()=>{
 const beds=web("components/beds/BedBoard.tsx");
 assert.match(beds,/useAutoRefresh\(\(\)=>refresh\(true\),\(state==="ready"\|\|state==="error"\)&&!busy\)/);assert.match(beds,/else if\(!quiet\|\|r\.status===401\|\|r\.status===403\)\{/);
 assert.match(web("components/deaths/DeathRegister.tsx"),/if\(asked===shown\.current&&r\.ok&&/);
 const page=web("components/encounters/ConsultationsPage.tsx");
 assert.match(page,/useProgress\(own\?\?\[\],again\)/);for(const api of ["QUEUE_API","SIGNED_API"])assert.match(page,new RegExp("steady\\(useJsonRead<[^\\n]*\\("+api));
 assert.match(web("components/support-clinics/register/Workspace.tsx"),/useAutoRefresh\(again,!!conn\?\.list&&!form&&/,"never under an open form");
});
