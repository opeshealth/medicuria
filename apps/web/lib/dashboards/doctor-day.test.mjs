/** The doctor's day: what a call to a patient sends, lists that were cut, and the hospital's own day whatever zone the computer is set to. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {callRecord,CALL_ANSWERS} from "../patient-call-record.mjs";
import {CALL_OUTCOMES,parsePatientCall} from "../patient-calls.mjs";
import {oneLine} from "../one-line.mjs";
import {fullLists,localDay,sourceUrl,SOURCES} from "./doctor.mjs";

const commandId="11111111-1111-4111-8111-111111111111",patientId="22222222-2222-4222-8222-222222222222";
const call={patientId,outcome:"REACHED",message:"Come back tomorrow.\r\nDo not eat before the test.",regarding:"Potassium",phone:""};

test("what was told in two lines is accepted by the route",()=>{
 const body=callRecord(call);
 assert.equal(body.message,"Come back tomorrow.; Do not eat before the test.");
 assert.ok(parsePatientCall({commandId,...body}));
});
test("a longest message with line breaks still fits after they are joined",()=>{
 const body=callRecord({...call,message:"a\n".repeat(500)});
 assert.ok(body.message.length<=1000);
 assert.ok(parsePatientCall({commandId,...body}));
});
test("a call nobody answered is recorded as such, with or without words",()=>{
 assert.deepEqual([...CALL_ANSWERS],[...CALL_OUTCOMES]);
 for(const outcome of ["NO_ANSWER","MESSAGE_LEFT","WRONG_NUMBER"]){
  const body=callRecord({...call,outcome,message:""});
  assert.equal(body.outcome,outcome);
  assert.equal("message" in body,false);
  assert.ok(parsePatientCall({commandId,...body}));
 }
});
test("lines are joined and empty lines dropped",()=>{
 assert.equal(oneLine(" Low oxygen \n\n  needs a monitor\n"),"Low oxygen; needs a monitor");
 assert.equal(oneLine("one line"),"one line");
});
test("a list that reached the length its service stops at is said to be cut; an unread one is not",()=>{
 assert.deepEqual(fullLists({labResults:499,labCritical:200,imagingResults:null,medication:3}),["labCritical"]);
 assert.deepEqual(fullLists({labResults:500,imagingRequests:200}),["labResults","imagingRequests"]);
});
test("the clinic and the theatre of the day follow the hospital's clock",()=>{
 const now=new Date("2026-12-24T23:30:00Z");// 00:30 on the 25th in Douala
 assert.deepEqual(localDay(now,"Africa/Douala"),{from:"2026-12-24T23:00:00Z",to:"2026-12-25T23:00:00Z"});
 const clinic=SOURCES.find(s=>s.id==="clinic"),theatre=SOURCES.find(s=>s.id==="theatre");
 for(const s of [clinic,theatre])assert.match(sourceUrl(s,now,"Africa/Douala"),/from=2026-12-24T23%3A00%3A00Z&to=2026-12-25T23%3A00%3A00Z/);
});

const page=f=>readFileSync(new URL("../../components/dashboards/doctor/"+f,import.meta.url),"utf8");
test("the transfer reason goes to the ward on one line, and no discharge plan is cut after it was written",()=>{
 const forms=page("drawn/DoctorAdtForms.tsx");
 assert.match(forms,/const body=\{reason:oneLine\(reason\)/);
 const limits=["dp-follow","dp-needs","dp-meds"].map(id=>Number(new RegExp('id="'+id+'" className=\\{cx\\.in\\} maxLength=\\{(\\d+)\\}').exec(forms)?.[1]));
 assert.ok(limits.reduce((a,b)=>a+b,0)<=3900,"the boxes leave room for the four labels and the date");
 assert.doesNotMatch(forms,/folded\.slice/);
});
test("the consents of the chosen patient are asked for, not the first hundred of the hospital",()=>{
 assert.match(page("drawn/PatientActions.tsx"),/"directives",\{query:\{limit:100,subjectRef:f\.patient/);
});
test("every ward, stay and diagnosis of the inpatients page is read, and a changed bed is read again",()=>{
 const inpatients=page("drawn/DoctorInpatients.tsx");
 assert.doesNotMatch(inpatients,/slice\(0,(12|30|40)\)/);
 assert.match(inpatients,/freshBoards\(\);setDrawer\(null\);say\(t\.bedReleased\)/);
 assert.match(inpatients,/freshBoards\(\);setDrawer\(null\);say\(evs==="CLEAN"/);
 assert.match(inpatients,/"encounter\.accept_transfer",\{\},t\.transferTaken\)/);
});
test("a full list says so on Results and on Orders",()=>{
 for(const f of ["ResultsInbox.tsx","OrdersPage.tsx"]){const s=page(f);assert.match(s,/fullLists\(\{/);assert.match(s,/t\.listFull/);}
});
test("Follow-up on a result opens the form for that patient",()=>{
 assert.match(page("drawn/ResultReviewDrawer.tsx"),/<PatientTaskLink screen="M02-S04" patient=\{item\.patientId\}/);
 assert.match(page("drawn/DoctorFollowUps.tsx"),/initialPatient=\{patient\|\|undefined\}/);
});
test("the doctor's lists read themselves again, never behind an open form",()=>{
 const pages={"OrdersPage.tsx":"!form&&!chosen&&!ordering,60_000","drawn/DoctorInpatients.tsx":"!drawer&&sub===0,60_000","drawn/DoctorHandover.tsx":'view==="list"',"drawn/DoctorTasks.tsx":"!open&&!creating",
  "drawn/DoctorAppointments.tsx":"!booking&&!openId&&sub===0","drawn/DoctorFollowUps.tsx":"!booking&&!openId&&sub===0","drawn/DoctorPatients.tsx":"!open&&!q&&sub===0","pages/PatientsPage.tsx":"!form&&!q"};
 for(const [f,off] of Object.entries(pages)){const s=page(f);assert.ok(s.includes("useAutoRefresh(()=>")&&s.includes(","+off+");"),f);}
});
