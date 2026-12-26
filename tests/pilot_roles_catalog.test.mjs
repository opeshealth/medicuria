import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const rows=readFileSync(new URL("../deploy/synthetic/init/pilot-roles.catalog",import.meta.url),"utf8").split("\n").filter(l=>l&&!l.startsWith("#"))
 .map(l=>{const [key,audience,scope,perms]=l.split("|");return {key,audience,scope,perms:perms.split(",")};});
const held=key=>new Set(rows.filter(r=>r.key===key).flatMap(r=>r.perms));

test("pilot roles name known personas, one audience each, with well-formed permissions",()=>{
 const secrets=readFileSync(new URL("../deploy/synthetic/init/secrets.sh",import.meta.url),"utf8");
 assert.ok(rows.length>=5);
 for(const r of rows){
  const minted=readFileSync(new URL("../deploy/synthetic/init/personas.catalog",import.meta.url),"utf8");
  assert.ok(secrets.includes("\n"+r.key+"|")||minted.includes("|"+r.key+"|"),r.key+" is a persona in secrets.sh or personas.catalog");
  assert.match(r.audience,/^(clinical|pharmacy|scheduling|operations|content|insurance|specialty|analytics|referrals|programmes|hr|audit|reliability|nutrition|integration|offline|fleet|portal|privacy)$/);
  assert.match(r.scope,/^(care|aggregate)?$/);
  for(const p of r.perms)assert.match(p,/^[a-z][a-z0-9._:-]{1,63}$/,r.key+" "+p);
 }
 assert.equal(new Set(rows.map(r=>r.key+"|"+r.audience)).size,rows.length,"one row per persona and audience");
});

test("nobody who enters something also holds the permission that checks it",()=>{
 const never={
  // The doctor finishes their own work alone (owner, 22 December 2026, V1219): signing a prescription, approving the admission and confirming the outcome are theirs.
  clinician:["lab:verify","lab:release","lab:result_enter","imaging:verify","imaging:report","medication:order:check","medication:witness","patient:merge-decide","m17:configure","m17:approve_config","m16:authorize"],
  wardnurse:["medication:witness","medication:authorize","nursing_plan:publish","nursing_plan:review","nursing_task:verify","nursing_policy:review","observation.verify","lab:verify","lab:result_enter","medication:prescribe"],
  registrar:["nursing_task:perform","nursing_task:create","nursing_task:assign","nursing_task:read","nursing_task:verify","nursing_task:cancel","patient:merge-decide","m02:slot_publish","m02:facility_settings","m02:override_request"],
  billing:["m19:config","m19:config_approve","m19:discount_approve","m19:refund_approve","m19:dispute_resolve","m19:shift_approve","m19:cancel_invoice","m19:coverage_approve","m19:payment_verify","m20:adjudicate","m20:adjudicate_confirm","m20:payer_activate","m20:settle"],
  hrmanager:["m24:staff_manage","m24:contract_manage","m24:roster_manage","m24:leave_request","m24:attendance_capture"],
  hrofficer:["m24:staff_approve","m24:contract_approve"],
  hrapprover:["m24:staff_manage","m24:contract_manage"],
  auditor:["m34:export_review","m34:retention_review","m34:hold_rescind"],
  itadmin:["m40:policy_approve","m40:backup_verify","m40:recovery_authorize","m40:incident_verify","m40:reopen_approve","m40:restore_approve"],
  // The ward manager also sends the shift handover (drawing 12, 24 December 2026). Nobody accepts their own: the database takes only the named receiver, never the sender (V083, V1240).
  wardmanager:["nursing_plan:write","adt:outcome:propose","adt:outcome:confirm-death","encounter.write","encounter.discharge.authorize","note.sign","medication:prescribe"]
 };
 for(const [key,perms] of Object.entries(never))for(const p of perms)assert.ok(!held(key).has(p),key+" must not hold "+p);
});

// Owner decision 21 December 2026: a doctor may answer a received referral, but never one they wrote: the server and V566 refuse it.
test("a doctor may answer a referral, never their own",()=>{
 assert.ok(held("clinician").has("m16:receiving_review"));
 const java=readFileSync(new URL("../services/referrals-core/src/main/java/org/medicuria/referrals/ReferralStore.java",import.meta.url),"utf8");
 assert.match(java,/Set\.of\("ACCEPTED","REJECTED"\)\.contains\(target\)&&a\.id\(\)\.equals\(r\.get\("creator_id"\)\)/);
 const sql=readFileSync(new URL("../services/referrals-core/db/migration/V566__m16_no_self_answer.sql",import.meta.url),"utf8");
 assert.match(sql,/NEW\.acceptance_actor=NEW\.creator_id/);
});

// Drawing 4-reception, Tasks: Start, Done and Reopen. The narrow permission reaches department tasks only; the server holds the rule.
test("the receptionist works on department tasks through the narrow desk permission, and nobody else is given it",()=>{
  assert.ok(held("registrar").has("nursing_task:desk_perform"));
  assert.deepEqual(rows.filter(r=>r.perms.includes("nursing_task:desk_perform")).map(r=>r.key+"|"+r.audience),["registrar|clinical"]);
  const gone=readFileSync(new URL("../deploy/synthetic/init/retired-grants.catalog",import.meta.url),"utf8");
  for(const p of ["nursing_task:create","nursing_task:read"])assert.ok(gone.includes("\nregistrar|clinical|"+p+"\n"),p+" is withdrawn from stacks built earlier");
  const java=readFileSync(new URL("../services/clinical-core/src/main/java/org/medicuria/nursing/NursingTaskJdbc.java",import.meta.url),"utf8");
  assert.match(java,/DESK="nursing_task:desk_perform"/);
  assert.match(java,/if\(t\.patient\(\)!=null\|\|t\.encounter\(\)!=null\|\|t\.requiresVerification\(\)\)throw new Refused\("not_desk_task"\)/,"no patient task and no verified task");
  const jobs=readFileSync(new URL("../services/identity/db/job_roles_reception_tasks_v1.sql",import.meta.url),"utf8");
  assert.ok(jobs.includes("jobs.perms@>ARRAY['patient:register','consultation:arrival']")&&jobs.includes("ARRAY['nursing_task:desk_perform']"),"a real installation grants it to the reception jobs");
});

// Owner decision 20 Dec 2026: "reception may also publish clinic slots" is the hospital setting m02.reception.mayPublishSlots
// (default ON, as drawn). It never hands the registrar m02:slot_publish or m02:facility_settings (the test above still holds): when ON,
// scheduling-core accepts a publish from a holder of the booking capability m02:book and stamps the slot, and V564 re-checks it.
test("reception publishing is a hospital setting on the booking capability, never a granted m02:slot_publish",()=>{
  assert.ok(held("registrar").has("m02:book"),"the registrar books");
  assert.ok(!held("registrar").has("m02:slot_publish"),"the registrar is never granted m02:slot_publish");
  const settings=JSON.parse(readFileSync(new URL("../registers/facility-settings.d/m02-reception-publish.json",import.meta.url),"utf8"));
  const s=settings.find(x=>x.key==="m02.reception.mayPublishSlots");
  assert.ok(s,"the setting is registered");
  assert.equal(s.default,"ON","the default follows the approved drawing");
  assert.equal(s.permission,"m02:facility_settings","only the settings administrator changes it");
  const store=readFileSync(new URL("../services/scheduling-core/src/main/java/org/medicuria/scheduling/SchedulingStore.java",import.meta.url),"utf8");
  assert.match(store,/RECEPTION_BOOK="m02:book"/,"the setting extends the booking capability");
  const sql=readFileSync(new URL("../services/scheduling-core/db/migration/V564__m02_reception_may_publish_slots.sql",import.meta.url),"utf8");
  assert.match(sql,/m02_reception_publish_not_allowed/,"the database re-checks the stamped setting");
});

test("the pilot roles are opt-in and applied by one script",()=>{
 const secrets=readFileSync(new URL("../deploy/synthetic/init/secrets.sh",import.meta.url),"utf8");
 assert.ok(secrets.includes('MEDICURIA_SYNTHETIC_PILOT_ROLES:-0}" = 1 ]; then sh /init/pilot-roles.sh'),"off unless asked for");
 const script=readFileSync(new URL("../deploy/synthetic/init/pilot-roles.sh",import.meta.url),"utf8");
 assert.ok(script.includes("ops_grants.txt")&&script.includes("roster.txt")&&script.includes("personas.txt"));
});

test("own gate scan and own workday come to every staff account from staff-self-profile.sh, never from a pilot role (SM-02)",()=>{
 const self=readFileSync(new URL("../deploy/synthetic/init/staff-self-profile.sh",import.meta.url),"utf8").match(/^SELF_PERMS=([a-z0-9_:,]+)\r?$/m)[1].split(",");
 assert.ok(self.includes("m24:self_gate_scan")&&self.includes("m24:self_workday_read"));
 for(const p of self)assert.match(p,/^(staff:self_|m24:self_)[a-z_]+$/,p+" is self-service");
 for(const p of self)assert.doesNotMatch(p,/approve|manage|record|decide|authorize|verify/,p+" carries no approval or management");
 // Not self-service despite its name: the hospital director decides what other staff ask of human resources, never their own request.
 const decides=(r,p)=>p==="m24:self_request_decide"&&r.key==="hospitaldirector";
 for(const r of rows)for(const p of r.perms)assert.ok(!p.startsWith("m24:self_")||decides(r,p),r.key+" gets "+p+" from staff-self-profile.sh, not a pilot role");
 // The staff-self-profile step runs before the pilot roles, which merge and so keep it.
 const secrets=readFileSync(new URL("../deploy/synthetic/init/secrets.sh",import.meta.url),"utf8");
 assert.ok(secrets.indexOf('sh /init/staff-self-profile.sh "$OUT"')<secrets.indexOf("then sh /init/pilot-roles.sh"));
 const refresh=readFileSync(new URL("../deploy/synthetic/init/refresh-personas.sh",import.meta.url),"utf8");
 assert.ok(refresh.indexOf('sh /init/staff-self-profile.sh "$OUT"')>0&&refresh.indexOf('sh /init/staff-self-profile.sh "$OUT"')<refresh.indexOf("sh /init/pilot-roles.sh"));
});

// A midwife is a ward nurse of the maternity ward: the ward handover, the stay and the tasks of the patients there were refused to them (23 December 2026).
test("the midwife reads the ward handover and the stay as every ward nurse does, and manages no ward",()=>{
 const secrets=readFileSync(new URL("../deploy/synthetic/init/secrets.sh",import.meta.url),"utf8");
 const base=secrets.split("\n").filter(l=>l.startsWith("$WARDNURSE|P|")).join("\n");
 assert.ok(base,"the ward nurse is a persona of secrets.sh");
 for(const p of ["observation.read","observation.write","nursing_plan:read","nursing_task:read","nursing_task:perform","nursing_handover:read","nursing_handover:acknowledge","bed:read"]){
  assert.ok(base.includes(p)||held("wardnurse").has(p),"ward nurse "+p);assert.ok(held("midwife").has(p),"midwife "+p);
 }
 for(const p of ["bed:manage","bed:assign","adt:outcome:confirm-death","nursing_plan:publish","nursing_plan:review","nursing_task:verify","medication:witness","medication:prescribe"])assert.ok(!held("midwife").has(p),"midwife must not hold "+p);
});

test("the ward handover and the stay stay inside the hospital of the reader, and staff access to a ward needs bed:manage",()=>{
 const src=p=>readFileSync(new URL("../services/clinical-core/src/main/java/org/medicuria/"+p,import.meta.url),"utf8");
 assert.match(src("nursing/NursingHandoverJdbc.java"),/nursing_handover:read/);
 assert.match(src("wardlist/StayDetailsHttpHandler.java"),/nursing_task:read/);
 const web=readFileSync(new URL("../apps/web/lib/adt-commands.mjs",import.meta.url),"utf8");
 const guard=web.indexOf("if(!canManage)return ok("),call=web.indexOf('"/staff-grants"',guard);
 assert.ok(guard>0&&call>guard,"the list of who may work in another ward is never asked for without bed:manage");
 const panel=readFileSync(new URL("../apps/web/components/beds/WardAdminPanel.tsx",import.meta.url),"utf8");
 assert.match(panel,/ward&&canManage!==false&&<div className=\{bb\.grantsBlock\}/);
});
