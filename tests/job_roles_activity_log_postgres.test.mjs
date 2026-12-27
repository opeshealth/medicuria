// The rights to the activity log follow the job: its profile, or its head-of-department list. Real disposable PostgreSQL holding the identity files
// (staff-signin-ci.yml). Synthetic identifiers only.
import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
if(process.env.MEDICURIA_POSTGRES_INTEGRATION!=="1")throw Error("Requires disposable PostgreSQL integration DB");
const cell=randomUUID(),fac=randomUUID(),tenant=randomUUID(),maker=randomUUID(),checker=randomUUID();
const run=sql=>{const o=spawnSync(process.env.PSQL_BIN||"psql",["-X","-A","-t","-q","-v","ON_ERROR_STOP=1"],{input:`SET ROLE medicuria_identity_owner;SELECT set_config('medicuria.cell','${cell}',false),set_config('medicuria.facility','${fac}',false);\n`+sql,encoding:"utf8",env:process.env,timeout:30000});
 assert.equal(o.status,0,(o.stderr||o.error?.message)+"\n"+sql);return o.stdout.trim().split(/\r?\n/).pop();};
const job=(code,head,audience,permissions)=>({code,category:"OPERATIONS",name_en:code,name_fr:code,menu_key:code.toLowerCase().replaceAll("_",""),password_only:false,clinical_steps:"",patient_scope:false,head,audience:"medicuria-synthetic-"+audience,permissions});
const install=jobs=>run(`SELECT medicuria_identity.install_job_access('${cell}','${fac}','${tenant}',$j$${JSON.stringify(jobs)}$j$::jsonb,'medicuria-synthetic-operations','medicuria-synthetic-clinical');`);
const OLD=[job("JOB_STORE",false,"operations","m22:read"),job("JOB_IT",false,"operations","m33:read"),job("JOB_AUDIT",false,"audit","m34:read")];
const NEW=[...OLD,job("JOB_STORE",true,"audit","m34:activity_department"),job("JOB_IT",false,"audit","m34:activity_all")];
const give=(code,head)=>{const who=randomUUID();run(`INSERT INTO medicuria_identity.staff_assignments(assignment_id,cell_id,facility_id,actor_id,profile_code,department,department_head,starts_at,ends_at,status,requested_by,decided_by,decided_at)
 VALUES('${randomUUID()}','${cell}','${fac}','${who}','${code}','main-store',${head},now()-interval '1 hour',now()+interval '1 day','ACTIVE','${maker}','${checker}',now());`);return who;};
const audit=who=>run(`SELECT COALESCE((SELECT array_to_string(permissions,',') FROM medicuria_identity.staff_audience_rights('${cell}','${fac}','${who}') WHERE audience='medicuria-synthetic-audit'),'none');`);

test("an installation that never had the rights receives them, in edited jobs too, and only once",()=>{
 install(OLD);
 run(`UPDATE medicuria_identity.role_profiles SET permissions=permissions||ARRAY['m22:read'],version=version+1,updated_by='${maker}' WHERE cell_id='${cell}' AND profile_code='JOB_IT';`);
 assert.equal(install(NEW),"3");
 const it=give("JOB_IT",false),head=give("JOB_STORE",true),member=give("JOB_STORE",false);
 assert.equal(audit(it),"m34:activity_all");assert.equal(audit(head),"m34:activity_department");assert.equal(audit(member),"none");
 // The administrator takes the right away: installing again does not give it back.
 run(`UPDATE medicuria_identity.role_profiles SET permissions=array_remove(permissions,'m34:activity_all'),version=version+1 WHERE cell_id='${cell}' AND profile_code='JOB_IT';`);
 install(NEW);assert.notEqual(audit(it),"m34:activity_all");
});
test("an administrator may give the right to a job that did not have it",()=>{
 const member=give("JOB_STORE",false);assert.equal(audit(member),"none");
 run(`UPDATE medicuria_identity.role_profiles SET permissions=permissions||ARRAY['m34:activity_all'],version=version+1,updated_by='${maker}' WHERE cell_id='${cell}' AND profile_code='JOB_STORE';`);
 assert.equal(audit(member),"m34:activity_all");
});

test("a confidential right reaches its service only for the job an administrator gave it to",()=>{
 const rights=(who,audience)=>run(`SELECT COALESCE((SELECT array_to_string(permissions,',') FROM medicuria_identity.staff_audience_rights('${cell}','${fac}','${who}') WHERE audience='medicuria-synthetic-${audience}'),'none');`);
 install([...NEW,job("JOB_DOC",false,"operations","m22:read"),job("JOB_DOC",false,"programmes","programmes:surveillance:read"),job("JOB_DOC",false,"specialty","m17:read")]);
 run(`INSERT INTO medicuria_identity.permission_catalog(cell_id,permission) VALUES('${cell}','programmes:followup:read'),('${cell}','m17:restricted_specialty') ON CONFLICT(cell_id,permission) DO NOTHING;`);
 const doctor=give("JOB_DOC",false),store=give("JOB_STORE",false);
 assert.equal(rights(doctor,"programmes"),"programmes:surveillance:read");assert.equal(rights(doctor,"specialty"),"m17:read");
 run(`UPDATE medicuria_identity.role_profiles SET permissions=permissions||ARRAY['programmes:followup:read','m17:restricted_specialty'],version=version+1,updated_by='${maker}' WHERE cell_id='${cell}' AND profile_code='JOB_DOC';`);
 assert.equal(rights(doctor,"programmes"),"programmes:followup:read,programmes:surveillance:read");assert.equal(rights(doctor,"specialty"),"m17:read,m17:restricted_specialty");
 assert.equal(rights(store,"programmes"),"none");
 run(`UPDATE medicuria_identity.role_profiles SET permissions=array_remove(permissions,'programmes:followup:read'),version=version+1 WHERE cell_id='${cell}' AND profile_code='JOB_DOC';`);
 assert.equal(rights(doctor,"programmes"),"programmes:surveillance:read");
});
// What the pages of these jobs asked for on 24 December 2026, right by right with its reason. Another right in the SQL file fails the tests below.
const ASKED={
 JOB_HOSPITAL_DIRECTOR:{
  "gov:account_read":"reads the director's own account of the hospital money",
  "m19:price_approve":"approves or refuses a proposed price, never their own",
  "m22:disposal_approve":"approves stock to destroy, without the right to correct stock",
  "m33:read":"opens the access reviews",
  "m33:access_review":"keeps or removes an access there, with a reason",
  // The owner, 24 December 2026: no list or register of the hospital is closed to its head. Reading only.
  "facility:view":"the hospital's own entry and which versions of its safety rules exist",
  "authority:read":"the register of practitioners and their licences",
  "death:mortuary_read":"the deaths sent to the mortuary",
  "maternity:caesarean_calls_read":"the calls for a caesarean",
  "nursing_policy:read":"the nursing rules","observation:policy_read":"the alert limits","triage:policy_read":"the triage rules",
  "m14:read":"the theatre registers","m15:read":"the blood bank registers","m15:audit":"the history of a blood unit",
  "m19:lab_price_read":"laboratory prices","m19:medicine_price_read":"medicine prices",
  "m23:audit_read":"who did what in the maintenance history","m25:read":"the transport registers",
  "m27:read":"the mortuary registers","m27:audit":"the history of a mortuary case",
  "m36:read":"the medical devices","m36:audit":"the history of a device",
  "gov:director":"marks the director by office; keeps the director's own menu and opens nothing"},
 JOB_DOCTOR:{
  "patient:identity-proof":"books an appointment or a follow-up; the booking asks for the proof",
  "nursing_task:cancel":"cancels the nursing tasks still open when a stay ends",
  "m14:read":"sees the operation still booked when a stay ends; cancelling it stays with theatre",
  "m25:request":"asks for a transport and sees only their own requests"},
 JOB_NURSE:{
  "m25:request":"asks for a transport and sees only their own requests",
  "m23:create":"reports a fault of a machine","m23:read":"follows the fault they reported"},
 JOB_THEATRE_NURSE:{"m23:create":"reports a fault of a machine","m23:read":"follows the fault they reported"},
 JOB_WARD_MANAGER:{
  "observation.write":"records observations and the ward round in the patient record",
  "triage:read":"opens the emergency page; assessing stays with doctors and nurses",
  "m23:create":"reports a fault of a machine","m23:read":"follows the fault they reported"},
 JOB_SURGEON:{
  "m25:request":"asks for a transport and sees only their own requests",
  "triage:read":"opens the emergency page","triage:assess":"assesses an emergency patient, as every doctor"}};
const plus=(code,before)=>[...before,...Object.keys(ASKED[code])].sort();
// job_roles_added_rights_v1.sql: a job an administrator edited receives the new reading rights once; one taken away stays away.
test("rights added to an installed job reach an edited job once",async()=>{
 const {readFileSync}=await import("node:fs");
 const file=readFileSync(new URL("../services/identity/db/job_roles_added_rights_v1.sql",import.meta.url),"utf8");
 const held=()=>run(`SELECT array_to_string(permissions,',') FROM medicuria_identity.role_profiles WHERE cell_id='${cell}' AND profile_code='JOB_HOSPITAL_DIRECTOR';`).split(",");
 install([job("JOB_HOSPITAL_DIRECTOR",false,"operations","m21:read")]);
 run(`UPDATE medicuria_identity.role_profiles SET updated_by='${maker}',version=version+1 WHERE cell_id='${cell}' AND profile_code='JOB_HOSPITAL_DIRECTOR';`);
 run(file);assert.deepEqual(held().sort(),plus("JOB_HOSPITAL_DIRECTOR",["m19:coverage_approve","m19:discount_approve","m19:read","m19:refund_approve","m21:read","maternity:read"]));
 run(`UPDATE medicuria_identity.role_profiles SET permissions=array_remove(array_remove(permissions,'m19:read'),'m19:refund_approve'),version=version+1 WHERE cell_id='${cell}' AND profile_code='JOB_HOSPITAL_DIRECTOR';`);
 run(file);assert.deepEqual(held().sort(),plus("JOB_HOSPITAL_DIRECTOR",["m19:coverage_approve","m19:discount_approve","m21:read","maternity:read"]));
});
test("the doctor, the nurse and the theatre nurse may ask for stock; no other job, and no right to issue or approve",async()=>{
 const {readFileSync}=await import("node:fs");
 const file=readFileSync(new URL("../services/identity/db/job_roles_added_rights_v1.sql",import.meta.url),"utf8");
 const held=code=>run(`SELECT array_to_string(permissions,',') FROM medicuria_identity.role_profiles WHERE cell_id='${cell}' AND profile_code='${code}';`).split(",").sort();
 install(["JOB_DOCTOR","JOB_NURSE","JOB_THEATRE_NURSE","JOB_WARD_MANAGER","JOB_SURGEON","JOB_CASHIER"].map(c=>job(c,false,"operations","m21:read")));
 run(file);run(file);
 assert.deepEqual(held("JOB_DOCTOR"),plus("JOB_DOCTOR",["m21:read","m22:request","nursing_policy:read","observation:alert_acknowledge","observation:alert_act","observation:quarantine_read","observation:quarantine_reenter","observation:quarantine_resolve"]));
 assert.deepEqual(held("JOB_NURSE"),plus("JOB_NURSE",["m21:read","m22:request","nursing_task:write","observation:alert_acknowledge","observation:alert_act","observation:alert_escalate","observation:quarantine_read","observation:quarantine_reenter","patient:search"]));assert.deepEqual(held("JOB_THEATRE_NURSE"),plus("JOB_THEATRE_NURSE",["m21:read","m22:request"]));
 assert.deepEqual(held("JOB_WARD_MANAGER"),plus("JOB_WARD_MANAGER",["m21:read","nursing_policy:read","nursing_task:cancel","nursing_task:write","observation:alert_acknowledge","observation:alert_act","observation:alert_escalate","observation:quarantine_read","observation:quarantine_reenter","observation:quarantine_resolve","patient:search"]));
 assert.deepEqual(held("JOB_SURGEON"),plus("JOB_SURGEON",["m21:read","patient:search"]));
 assert.deepEqual(held("JOB_CASHIER"),["m21:read"]);
});
// The undo of version 4 (26 December 2026) takes back what version 4 gave, and nothing an administrator had given before or gave afterwards.
test("taking version 4 back leaves the rights an administrator gave before it and after it",async()=>{
 const {readFileSync}=await import("node:fs"),file=p=>readFileSync(new URL("../services/identity/"+p,import.meta.url),"utf8");
 const held=()=>run(`SELECT array_to_string(permissions,',') FROM medicuria_identity.role_profiles WHERE cell_id='${cell}' AND profile_code='JOB_IT_ADMINISTRATOR';`).split(",").sort();
 const add=right=>{run(`INSERT INTO medicuria_identity.permission_catalog(cell_id,permission) VALUES('${cell}','${right}') ON CONFLICT(cell_id,permission) DO NOTHING;`);
  run(`UPDATE medicuria_identity.role_profiles SET permissions=permissions||ARRAY['${right}'],version=version+1,updated_by='${maker}' WHERE cell_id='${cell}' AND profile_code='JOB_IT_ADMINISTRATOR';`);};
 install([job("JOB_IT_ADMINISTRATOR",false,"operations","m33:read")]);add("m25:configure");add("m27:configure");
 run(file("db/job_roles_added_rights_v4.sql"));assert.ok(held().includes("m31:settings_approve"));add("m21:read");
 const undo=file("undo/U_job_roles_added_rights_v4_2026-12-26.sql");
 run(undo);assert.deepEqual(held(),["m21:read","m25:configure","m27:configure","m33:read"]);
 run(undo);assert.deepEqual(held(),["m21:read","m25:configure","m27:configure","m33:read"],"a second undo changes nothing");
});
