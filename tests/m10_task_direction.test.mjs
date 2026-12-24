// M10 directed nursing tasks and handover carry-over (V496/V497): request shapes, one command id per intent, status shown to the assigner,
// the nurse's actions, carry-over selection, EN/FR parity, the server contract and the role grants. Synthetic ids only.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as td from "../apps/web/lib/nursing/task-direction.ts";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const W="0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",E="1a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",P="2a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",N="3a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
const form=o=>({scope:"patient",ward:W,encounter:E,patient:P,policy:{categorySystem:"https://terminology.example.invalid/x",categoryCode:"C1"},categoryDisplay:"Synthetic",description:"Synthetic task",instructions:"",priority:"URGENT",dueAt:"2026-12-09T10:00:00.000Z",assignee:N,...o});

test("a patient task goes to the stay, a ward task to the ward, and both are assigned in the same command",()=>{
 const p=td.directedTaskRequest(form({}));
 assert.equal(p.ok,true);assert.equal(p.route,"encounters/"+E+"/tasks");
 assert.deepEqual(Object.keys(p.body).sort(),["assigneeId","categoryCode","categoryDisplay","categorySystem","description","dueAt","patientId","priority"]);
 const w=td.directedTaskRequest(form({scope:"ward",encounter:"",patient:"",instructions:"  Synthetic instructions  "}));
 assert.equal(w.route,"wards/"+W+"/tasks");assert.equal(w.body.instructions,"Synthetic instructions");assert.ok(!("patientId" in w.body));
 // never any scope or status in a body
 for(const r of [p,w])for(const k of ["tenantId","facilityId","actorId","status","assignedBy"])assert.ok(!(k in r.body),k);
});

test("missing or out-of-range inputs are named, nothing is defaulted",()=>{
 const r=td.directedTaskRequest(form({policy:null,priority:"",dueAt:"",assignee:"nurse-1",description:" ",instructions:"x".repeat(2001)}));
 assert.equal(r.ok,false);
 assert.deepEqual(r.missing.sort(),["assignee","description","dueAt","instructions","policy","priority"]);
 assert.deepEqual(td.directedTaskRequest(form({encounter:""})).missing,["patient"]);
 assert.deepEqual(td.directedTaskRequest(form({scope:"ward",ward:""})).missing,["ward"]);
 assert.deepEqual(td.directedTaskRequest(form({priority:"SOON"})).missing,["priority"]);
});

test("one command id per intent: reused on retry, new when inputs change, dropped after the server confirms",()=>{
 let n=0;const ids=td.commandIds(()=>"id-"+(++n));
 const a=ids.id("create",{x:1});assert.equal(ids.id("create",{x:1}),a,"a retry replays");
 assert.notEqual(ids.id("create",{x:2}),a,"changed inputs are a new intent");
 ids.done("create",{x:1});assert.notEqual(ids.id("create",{x:1}),a,"after success a new intent gets a new id");
});

test("the assigner sees the server's status, including acceptance and not-done",()=>{
 assert.equal(td.taskProgress({status:"PLANNED"}),"unassigned");
 assert.equal(td.taskProgress({status:"ASSIGNED",acceptedBy:null}),"awaiting_acceptance");
 assert.equal(td.taskProgress({status:"ASSIGNED",acceptedBy:N}),"accepted");
 assert.equal(td.taskProgress({status:"PERFORMED"}),"done");assert.equal(td.taskProgress({status:"REVIEWED"}),"verified");
 assert.equal(td.taskProgress({status:"NOT_DONE"}),"not_done");assert.equal(td.taskProgress({status:"CANCELLED"}),"cancelled");
 assert.ok(td.canReassign({status:"ASSIGNED",assignedTo:N},P));
 assert.ok(!td.canReassign({status:"ASSIGNED",assignedTo:N},N),"not to the same nurse");
 assert.ok(!td.canReassign({status:"PERFORMED",assignedTo:N},P),"not once finished");
 assert.ok(!td.canReassign({status:"ASSIGNED",assignedTo:N},"typed-ref"),"only a picked account");
});

test("the nurse accepts once and records done or not done only on her open task",()=>{
 assert.deepEqual(td.nurseActions({status:"ASSIGNED",assignedTo:N,acceptedBy:null},N),{accept:true,done:true,notDone:true});
 assert.deepEqual(td.nurseActions({status:"ASSIGNED",assignedTo:N,acceptedBy:N},N),{accept:false,done:true,notDone:true});
 assert.deepEqual(td.nurseActions({status:"ASSIGNED",assignedTo:N},P),{accept:false,done:false,notDone:false});
 assert.deepEqual(td.nurseActions({status:"PERFORMED",assignedTo:N},N),{accept:false,done:false,notDone:false});
});

test("handover carry-over preselects only my open tasks of this stay and the doses due",()=>{
 const T1="4a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",T2="5a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",D1="6a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d",D2="7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";
 const c=td.carryOver([{taskId:T1,encounterId:E,status:"ASSIGNED"},{taskId:T2,encounterId:W,status:"ASSIGNED"},{taskId:"bad",encounterId:E,status:"ASSIGNED"}],E,
  [{doseId:D1,status:"DUE",medicationDisplay:null,scheduledAt:null},{doseId:D2,status:"GIVEN",medicationDisplay:null,scheduledAt:null}]);
 assert.deepEqual(c.taskIds,[T1]);assert.deepEqual(c.doseIds,[D1]);
});

test("every visible string exists in English and French, and no spec code is shown",()=>{
 const keys=o=>Object.entries(o).flatMap(([k,v])=>typeof v==="object"?Object.keys(v).map(x=>k+"."+x):[k]).sort();
 assert.deepEqual(keys(td.TEXT.en),keys(td.TEXT.fr));
 for(const l of ["en","fr"])for(const v of Object.values(td.TEXT[l]).flatMap(v=>typeof v==="object"?Object.values(v):[v]))assert.doesNotMatch(v,/\bM\d{2}-S\d{2}\b/);
 for(const code of Object.keys(td.REFUSALS))assert.ok(td.REFUSALS[code].en&&td.REFUSALS[code].fr,code);
 for(const p of td.PRIORITIES)assert.ok(p.en&&p.fr);
});

test("the screens use the in-front dialog, real saves, Lucide icons and 44/48px controls",()=>{
 const css=read("apps/web/components/nursing/task-direction.module.css");
 assert.match(css,/\.button\{[^}]*min-height:var\(--control-height\)/);assert.match(css,/\.bedside\{min-height:var\(--control-height-bedside\)\}/);
 assert.doesNotMatch(css,/box-shadow|backdrop-filter|text-shadow/);
 for(const f of ["TaskAssignment","MyNursingTasks"]){
  const src=read("apps/web/components/nursing/"+f+".tsx");
  assert.ok(src.includes("<InFrontDialog"),f+" opens its forms in front of the page");
  assert.ok(src.includes("cmds.id(")&&src.includes("cmds.done("),f+" keeps one command id per intent");
  assert.ok(src.includes('from "lucide-react"'));
  assert.ok(!/localStorage|tenantId|facilityId/.test(src),f+" sends no scope");
  // saved is announced only after a confirmed answer (the notice is set after the r.ok check)
  const okAt=src.indexOf("if(!r.ok)");assert.ok(okAt>0&&src.indexOf("setNotice(",okAt)>okAt);
 }
 const mine=read("apps/web/components/nursing/MyNursingTasks.tsx");assert.ok(mine.includes("styles.bedside"));
 const carry=read("apps/web/components/nursing/HandoverCarryOver.tsx");
 assert.ok(carry.includes('"mar/"')&&carry.includes("dosesDown"),"a failed medication chart read is said, never shown as nothing due");
});

test("the server contract carries the new routes and fields, and the database keeps FORCE RLS, audit and outbox",()=>{
 const spec=JSON.parse(read("contracts/openapi/medicuria-m10-nursing-v1.json")).paths;const B="/api/v1/clinical/nursing";
 assert.equal(spec[B+"/wards/{wardId}/tasks"].post["x-kind"],"task.createWard");
 assert.equal(spec[B+"/tasks/{taskId}/accept"].post["x-kind"],"task.accept");
 assert.equal(spec[B+"/tasks-assigned-by-me"].get["x-kind"],"task.assignedByMe");
 assert.ok(spec[B+"/encounters/{encounterId}/handovers"].post.requestBody.content["application/json"].schema.properties.dueDoseIds);
 const v496=read("services/clinical-core/db/migration/V496__m10_nursing_task_direction.sql"),v497=read("services/clinical-core/db/migration/V497__m10_nursing_handover_carry_over.sql");
 assert.match(v496,/ACCEPTED/);assert.match(v496,/HANDED_OVER/);assert.match(v496,/task definition is immutable/);
 assert.doesNotMatch(v496+v497,/INSERT INTO/i,"no clinical content shipped");
 assert.doesNotMatch(v496+v497,/NO FORCE ROW LEVEL SECURITY|DISABLE ROW LEVEL SECURITY/i);
 const r496=read("services/clinical-core/db/runtime-authority/R496__m10_nursing_task_direction_runtime_scope.sql");
 assert.match(r496,/nursing_task\.accepted/);assert.match(r496,/nursing_task\.handed_over/);
 const java=read("services/clinical-core/src/main/java/org/medicuria/nursing/NursingTaskJdbc.java");
 assert.ok(java.includes('"nursing_task.accepted"')&&java.includes('"nursing_task.handed_over"')&&java.includes("NursingDb.outbox("),"every step is outboxed and hash-chain audited");
});

test("head of department and administrator hold a real assign permission; the administrator only for ward tasks",()=>{
 const rows=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>l&&!l.startsWith("#")).map(l=>l.split("|"));
 const held=(key,aud)=>new Set(rows.filter(r=>r[0]===key&&r[1]===aud).flatMap(r=>r[3].split(",")));
 const ward=held("wardmanager","clinical");for(const p of ["nursing_task:create","nursing_task:assign","nursing_task:read"])assert.ok(ward.has(p),"wardmanager "+p);
 const admin=held("orgeditor","clinical");assert.ok(admin.has("nursing_task:ward_assign"));
 for(const p of ["nursing_task:assign","nursing_task:create","nursing_task:read","nursing_task:perform"])assert.ok(!admin.has(p),"administrator must not hold "+p);
 assert.ok(!ward.has("nursing_task:perform"),"the head assigns; performing stays with the nurse");
});

test("the button above the tasks I assigned says Refresh; Try again is kept for a list that failed",()=>{
 assert.equal(td.TEXT.en.refresh,"Refresh");assert.equal(td.TEXT.fr.refresh,"Actualiser");
 const ui=read("apps/web/components/nursing/TaskAssignment.tsx");
 const start=ui.indexOf('<h2 id="ta-heading">'),head=ui.slice(start,ui.indexOf("{list.error&&",start));
 assert.ok(head.includes("{t.refresh}")&&!head.includes("{t.retry}"));
 assert.ok(ui.slice(ui.indexOf("{list.error&&",start)).includes("{t.retry}"));
});
