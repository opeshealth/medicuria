/**
 * Patients arriving at a consultation point: which addresses staff and the public may use, what a patient may send about themselves, and
 * the row-level security of the arrival tables.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {selfAnswers,questionDraft,arrivalStage} from "../apps/web/lib/consultation/arrivals.mjs";
import {staffUpstream,selfUpstream,selfBody,selfCheckIn,deskActionBody} from "../apps/web/lib/consultation/arrivals-bff.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ID="3f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",TOKEN="A".repeat(41)+"_-";
const Q=[{questionId:ID,answerKind:"YES_NO",required:true,choices:[]},{questionId:"4f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",answerKind:"CHOICE",required:false,choices:[{en:"A",fr:"A"}]}];

test("staff route table reaches only the arrival paths",()=>{
 assert.equal(staffUpstream("GET",[],""),"/api/v1/triage/consultation-arrivals");
 assert.equal(staffUpstream("GET",[],"pointId="+ID),"/api/v1/triage/consultation-arrivals?pointId="+ID);
 assert.equal(staffUpstream("GET",[],"pointId="+ID.toUpperCase()),null);
 assert.equal(staffUpstream("POST",[],""),"/api/v1/triage/consultation-arrivals");
 assert.equal(staffUpstream("POST",[ID,"identify"],""),"/api/v1/triage/consultation-arrivals/"+ID+"/identify");
 assert.equal(staffUpstream("POST",[ID,"cancel"],""),"/api/v1/triage/consultation-arrivals/"+ID+"/cancel");
 assert.equal(staffUpstream("GET",[ID,"identify"],""),null);
 assert.equal(staffUpstream("POST",[ID,"delete"],""),null);
 assert.equal(staffUpstream("GET",["questions"],""),"/api/v1/triage/consultation-arrivals/questions");
 assert.equal(staffUpstream("POST",["questions",ID],""),"/api/v1/triage/consultation-arrivals/questions/"+ID);
 // V1157: the arrival settings, and an appointment marked Arrived.
 assert.equal(staffUpstream("GET",["settings"],""),"/api/v1/triage/consultation-arrivals/settings");
 assert.equal(staffUpstream("POST",["settings"],""),"/api/v1/triage/consultation-arrivals/settings");
 assert.equal(staffUpstream("POST",["settings",ID],""),null);
 assert.equal(staffUpstream("POST",["from-appointment"],""),"/api/v1/triage/consultation-arrivals/from-appointment");
 assert.equal(staffUpstream("GET",["from-appointment"],""),null);
 assert.equal(staffUpstream("POST",["from-appointment",ID],""),null);
 assert.equal(staffUpstream("GET",["self"],""),null);
 assert.equal(staffUpstream("POST",["..","x"],""),null);
});

test("reception desk queue: today's queue read and one action per ticket, nothing else",()=>{
 assert.equal(staffUpstream("GET",["queue"],""),"/api/v1/triage/reception-queue");
 assert.equal(staffUpstream("GET",["queue"],"pointId="+ID),"/api/v1/triage/reception-queue?pointId="+ID);
 assert.equal(staffUpstream("GET",["queue"],"scope=mine-in-consultation"),null);
 assert.equal(staffUpstream("GET",["queue",ID],""),null);
 assert.equal(staffUpstream("POST",["queue",ID],""),"/api/v1/triage/reception-queue/"+ID);
 assert.equal(staffUpstream("POST",["queue",ID.toUpperCase()],""),null);
 assert.equal(staffUpstream("POST",["queue"],""),null);
 assert.equal(deskActionBody({commandId:ID,action:"CALL_AGAIN",expectedRevision:2}),true);
 assert.equal(deskActionBody({commandId:ID,action:"REMOVE",expectedRevision:2,reasonCode:"PATIENT_LEFT"}),true);
 assert.equal(deskActionBody({commandId:ID,action:"START",expectedRevision:2}),false);
 assert.equal(deskActionBody({commandId:ID,action:"CALL",expectedRevision:2,reason:"free text"}),false);
 assert.equal(deskActionBody({action:"CALL",expectedRevision:2}),false);
});

test("public route table reaches only the self-registration paths",()=>{
 assert.equal(selfUpstream("GET",["point"],"token="+TOKEN),"/api/v1/triage/consultation-arrivals/self/point?token="+TOKEN);
 assert.equal(selfUpstream("GET",["point"],"token=short"),null);
 assert.equal(selfUpstream("GET",["status"],"receipt="+ID),"/api/v1/triage/consultation-arrivals/self/status?receipt="+ID);
 assert.equal(selfUpstream("POST",[],""),"/api/v1/triage/consultation-arrivals/self");
 assert.equal(selfUpstream("POST",["point"],""),null);
 assert.equal(selfUpstream("GET",[],""),null);
 // Staff routes are never reachable without a session.
 assert.equal(selfUpstream("GET",["questions"],""),null);
 assert.equal(selfUpstream("POST",[ID,"identify"],""),null);
});

test("public body carries only the self-registration fields",()=>{
 const ok={commandId:ID,pointToken:TOKEN,name:"Ada",language:"fr",answers:[]};
 assert.deepEqual(selfBody(ok),ok);
 assert.equal(selfBody({...ok,patientId:ID}),null);
 assert.equal(selfBody({...ok,commandId:"x"}),null);
 assert.equal(selfBody({...ok,pointToken:"x"}),null);
 assert.equal(selfBody({...ok,answers:"x"}),null);
 assert.equal(selfBody(null),null);
});

test("public self-registration refuses another origin and sends no bearer or cookie",async()=>{
 const env={MEDICURIA_WEB_PUBLIC_ORIGIN:"https://medicuria.hospital",MEDICURIA_TRUSTED_CELL_ORIGIN:"https://cell.medicuria.hospital/"};
 const body=JSON.stringify({commandId:ID,pointToken:TOKEN,name:"Ada"});
 const denied=await selfCheckIn(new Request("https://medicuria.hospital/api/check-in/self",{method:"POST",headers:{origin:"https://evil.example","content-type":"application/json"},body}),[],{env});
 assert.equal(denied.status,403);
 let seen=null;
 const fetcher=async(url,init)=>{seen={url,init};return new Response(JSON.stringify({queueNumber:7,created:true,state:"AWAITING_IDENTITY"}),{status:201,headers:{"content-type":"application/json"}});};
 const r=await selfCheckIn(new Request("https://medicuria.hospital/api/check-in/self",{method:"POST",headers:{origin:"https://medicuria.hospital","content-type":"application/json",cookie:"staff=secret"},body}),[],{env,fetcher});
 assert.equal(r.status,201);
 assert.equal((await r.json()).queueNumber,7);
 assert.equal(seen.url,"https://cell.medicuria.hospital/api/v1/triage/consultation-arrivals/self");
 assert.equal(seen.init.headers.Authorization,undefined);
 assert.equal(seen.init.headers.cookie,undefined);
 assert.equal(seen.init.credentials,"omit");
});

test("rate limit from the cell is passed on as 429",async()=>{
 const env={MEDICURIA_TRUSTED_CELL_ORIGIN:"https://cell.medicuria.hospital/"};
 const fetcher=async()=>new Response(JSON.stringify({status:429,code:"rate_limited"}),{status:429,headers:{"content-type":"application/json"}});
 const r=await selfCheckIn(new Request("https://medicuria.hospital/api/check-in/self/point?token="+TOKEN),["point"],{env,fetcher});
 assert.equal(r.status,429);
});

test("self answers: name required, phone digits, required questions, formats",()=>{
 assert.equal(selfAnswers(Q,{},"","").error,"name");
 assert.equal(selfAnswers(Q,{[ID]:"YES"},"Ada","call me").error,"phone");
 assert.deepEqual(selfAnswers(Q,{},"Ada","").field,ID);
 assert.equal(selfAnswers(Q,{[ID]:"MAYBE"},"Ada","").error,"answer");
 assert.equal(selfAnswers(Q,{[ID]:"YES",[Q[1].questionId]:"1"},"Ada","").error,"answer");
 assert.deepEqual(selfAnswers(Q,{[ID]:"NO",[Q[1].questionId]:"0"},"Ada","+237 699").answers,[{questionId:ID,value:"NO"},{questionId:Q[1].questionId,value:"0"}]);
 // No question configured: only the name (and the optional phone) is asked.
 assert.deepEqual(selfAnswers([],{},"Ada","").answers,[]);
});

test("administrator question draft",()=>{
 assert.equal(questionDraft({position:0,promptEn:"a",promptFr:"b",answerKind:"TEXT",choices:"",required:false}).error,"position");
 assert.equal(questionDraft({position:1,promptEn:"",promptFr:"b",answerKind:"TEXT",choices:"",required:false}).error,"promptEn");
 assert.equal(questionDraft({position:1,promptEn:"a",promptFr:"b",answerKind:"CHOICE",choices:"",required:false}).error,"choices");
 const v=questionDraft({position:"2",promptEn:"Insurance",promptFr:"Assurance",answerKind:"CHOICE",choices:"Private | Privée\nNone",required:true});
 assert.equal(v.error,null);
 assert.deepEqual(v.value.choices,[{en:"Private",fr:"Privée"},{en:"None",fr:"None"}]);
});

test("arrival stage words",()=>{
 assert.equal(arrivalStage({state:"AWAITING_IDENTITY",admission:null,queueState:null}),"IDENTITY");
 assert.equal(arrivalStage({state:"REGISTERED",admission:"AWAITING_PAYMENT",queueState:null}),"AWAITING_PAYMENT");
 assert.equal(arrivalStage({state:"REGISTERED",admission:"QUEUED",queueState:"CALLED"}),"CALLED");
 assert.equal(arrivalStage({state:"CANCELLED",admission:null,queueState:"WAITING"}),"CANCELLED");
});

test("V484 tables force row-level security and R484 scopes every write to the bound actor",()=>{
 const v=read("services/clinical-core/db/migration/V484__m03_consultation_arrivals_and_queue_numbers.sql");
 const r=read("services/clinical-core/db/runtime-authority/R484__m03_consultation_arrivals_runtime_scope.sql");
 for(const table of ["consultation_intake_questions","consultation_arrival_counters","consultation_arrivals"]){
  assert.ok(v.includes("ALTER TABLE "+table+" FORCE ROW LEVEL SECURITY"),table);
  assert.ok(r.includes(" ON "+table+" FOR SELECT TO medicuria_clinical_runtime"),table);
 }
 assert.ok(!/CREATE POLICY|GRANT /.test(v),"authority lives in R484 only");
 assert.ok(!/INSERT INTO consultation_intake_questions/.test(v),"no question is seeded");
 assert.ok(r.includes("recorded_by=NULLIF(current_setting('app.actor_id',true),'')::uuid"));
 assert.ok(r.includes("aggregate_type='consultation_arrival'"));
 assert.ok(!r.toLowerCase().includes("appointment"));
});

test("check-in page offers self-registration to a visitor and keeps the staff path",()=>{
 const ui=read("apps/web/components/check-in/CheckIn.tsx"),self=read("apps/web/components/check-in/SelfRegistration.tsx");
 assert.ok(ui.includes("<SelfRegistration"));
 assert.ok(self.includes('const BASE="/api/check-in/self"'));
 assert.ok(self.includes('credentials:"omit"'));
 assert.ok(!self.includes("csrfHeader"),"the public form holds no staff session");
 // EN and FR carry the same keys.
 for(const file of [self,read("apps/web/components/consultation/ArrivalDesk.tsx"),read("apps/web/components/consultation/ArrivalQuestions.tsx")]){
  const en=file.match(/\r?\n en:\{([\s\S]*?)\},\r?\n fr:\{/)?.[1]??"",fr=file.match(/\r?\n fr:\{([\s\S]*?)\}\r?\n\} as const/)?.[1]??"";
  const keys=s=>[...s.matchAll(/(?:^|[,{])\s*([A-Za-z_]+):/g)].map(m=>m[1]).sort().join(",");
  assert.ok(en.length>0&&fr.length>0);
  assert.equal(keys(en),keys(fr));
 }
});

// 22 Dec 2026, training: a registered patient added at the desk had no name on the arrivals and queue pages.
test("a registered patient without a declared name gets the registry's name; nothing is invented",async()=>{
 const {unnamedPatients,withPatientNames}=await import("../apps/web/lib/consultation/arrival-names.ts");
 const list=[{arrivalId:"1",patientId:ID.toUpperCase(),declaredName:null},{arrivalId:"2",patientId:null,declaredName:"Said at the desk"},{arrivalId:"3",patientId:ID,declaredName:"  "},{arrivalId:"4",patientId:null,declaredName:null}];
 assert.deepEqual(unnamedPatients(list),[ID]);
 assert.deepEqual(withPatientNames(list,{[ID]:"Synthetic Person"}).map(a=>a.declaredName),["Synthetic Person","Said at the desk","Synthetic Person",null]);
 assert.deepEqual(withPatientNames(list,{}),list);
 const desk=read("apps/web/components/dashboards/office/ReceptionDesk.tsx");
 assert.match(desk,/const day=useNamedDay\(unnamedDay,can\("M01"\)\)/,"every page of the desk reads the named day, and only when the job may read patients");
});
test("no reception address carries a patient's name",()=>{
 const pages=read("apps/web/components/dashboards/office/ReceptionPages.tsx");
 assert.doesNotMatch(pages,/[?&]name=/);assert.doesNotMatch(pages,/params\.get\("name"\)/);
 assert.match(pages,/walkin=1&patient="\+id\)\)/);
});
test("a desk walk-in reads Desk and Guichet",()=>{
 const desk=read("apps/web/components/consultation/ArrivalDesk.tsx");
 assert.ok(desk.includes('GATE:"Desk"')&&desk.includes('GATE:"Guichet"'));
});

// 22 Dec 2026, training: an empty practitioner register left the administrator nobody to give a consultation room to.
const NURSE="5f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",CLERK="6f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",WAITING="7f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b";
const job=(code,status="ACTIVE")=>({code,status,name_en:code+" en",name_fr:code+" fr"});
const account=(user_ref,jobs,more={})=>({user_ref,staff_id:"STF-1",given_name:"Synthetic",family_name:"Person",account_status:"ACTIVE",jobs,...more});
test("the people who can be given a room: the register, and approved accounts with an approved clinical job",async()=>{
 const {staffCandidates}=await import("../apps/web/lib/consultation/staff-candidates.ts");
 const list=staffCandidates([{practitionerId:ID,displayName:"Already Registered",professionCode:"PHYSICIAN"}],[
  account(ID,[job("JOB_DOCTOR")],{given_name:"Other",family_name:"Spelling"}),account(NURSE,[job("JOB_NURSE")],{staff_id:"STF-2"}),account(CLERK,[job("JOB_CASHIER")]),
  account(WAITING,[job("JOB_DOCTOR","PENDING")]),account(WAITING,[job("JOB_DOCTOR")],{account_status:"PENDING"})],"en");
 assert.deepEqual(list.map(x=>[x.id,x.name,x.label,x.profession,x.registered]),[
  [ID,"Already Registered","Already Registered · JOB_DOCTOR en · STF-1","PHYSICIAN",true],[NURSE,"Synthetic Person","Synthetic Person · JOB_NURSE en · STF-2","NURSE",false]]);
 assert.match(staffCandidates([],[account(NURSE,[job("JOB_NURSE")])],"fr")[0].label,/JOB_NURSE fr/);
});
test("every clinical job of the catalogue has a profession the register accepts, and reception's own lists find doctors and nurses",async()=>{
 const {PROFESSIONS}=await import("../apps/web/lib/consultation/staff-candidates.ts");
 const clinical=read("deploy/synthetic/init/job-access.catalog").split(/\r?\n/).filter(l=>!l.startsWith("#")).map(l=>l.split("|")).filter(c=>c[2]==="CLINICAL").map(c=>c[1]);
 assert.ok(clinical.length>10);assert.deepEqual(Object.keys(PROFESSIONS).sort(),clinical.sort());
 for(const p of Object.values(PROFESSIONS))assert.match(p,/^[A-Z][A-Z0-9_]{2,63}$/);
 for(const j of ["JOB_DOCTOR","JOB_SPECIALIST_DOCTOR","JOB_SURGEON","JOB_MEDICAL_DIRECTOR"])assert.match(PROFESSIONS[j],/DOCTOR|PHYSICIAN|SURGEON|MEDECIN/);
 for(const j of ["JOB_NURSE","JOB_TRIAGE_NURSE","JOB_WARD_MANAGER"])assert.match(PROFESSIONS[j],/NURSE/);
});
test("assigning registers a new person first, once, and says what an entry is not",async()=>{
 const {assignPerson}=await import("../apps/web/lib/consultation/staff-candidates.ts");
 const person={id:NURSE,name:"Synthetic Person",label:"",profession:"NURSE",registered:false};
 const run=async(who,answer)=>{const sent=[];const r=await assignPerson(who,async b=>{sent.push(["register",b]);return answer;},async()=>{sent.push(["assign"]);return null;});return [r,sent.map(x=>x[0]),sent[0][1]];};
 assert.deepEqual(await run(person,null),[null,["register","assign"],{practitionerId:NURSE,displayName:"Synthetic Person",professionCode:"NURSE"}]);
 assert.deepEqual((await run({...person,registered:true},null))[1],["assign"]);
 assert.deepEqual((await run(person,"conflict"))[1],["register","assign"],"already in the register: a lost answer or a colleague was first");
 assert.deepEqual((await run(person,"self_record_refused")).slice(0,2),["self_record_refused",["register"]],"a refused entry assigns nobody");
 const page=read("apps/web/components/consultation/ConsultationPoints.tsx");
 assert.match(page,/not a licence/);assert.match(page,/pas une autorisation d’exercer/);assert.doesNotMatch(page,/Register staff there first/);
});
