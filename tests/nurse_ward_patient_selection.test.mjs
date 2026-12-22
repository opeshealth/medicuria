// Owner requests 2026-12-09: a ward opens on its most urgent patient; clicking a bed or a name opens that patient's work with no search;
// "My patients" lists only stored assignments; "Patients" lists who needs attention, filtered by need. Identifiers never go in the address.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");
const read=rel=>readFileSync(path.join(root,rel),"utf8");
const nurse=await import(pathToFileURL(path.join(root,"apps/web/lib/dashboards/nurse.mjs")).href);

const P1="aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee",P2="bbbbbbbb-cccc-4ddd-8eee-ffffffffffff",P3="cccccccc-dddd-4eee-8fff-aaaaaaaaaaaa",P4="dddddddd-eeee-4fff-8aaa-bbbbbbbbbbbb";
const E1="11111111-1111-4111-8111-111111111111",E2="22222222-2222-4222-8222-222222222222",E3="33333333-3333-4333-8333-333333333333";
const now=Date.parse("2026-12-09T10:00:00Z");
const bed=(bed,patientId,encounterId,extra={})=>({bedId:"9"+bed.padStart(7,"0")+"-0000-4000-8000-000000000000",bed,status:"IN_SERVICE",occupied:!!patientId,patientId,encounterId,
 tasksOpen:0,tasksOverdue:0,dosesDue:0,dosesOverdue:0,alerts:0,allergy:null,nextRoundDueAt:null,...extra});

test("the ward opens on its most urgent patient: critical alert, then overdue dose, task, round, then the first bed",()=>{
 const quiet=bed("1",P1,E1),late=bed("2",P2,E2,{dosesOverdue:1}),crit=bed("3",P3,E3),free=bed("4",null,null),noStay=bed("5",P4,null,{dosesOverdue:3});
 assert.equal(nurse.pickMostUrgent([quiet,late,crit,free,noStay],{critical:new Set([P3]),now}).patientId,P3,"an open critical alert comes first");
 assert.equal(nurse.pickMostUrgent([quiet,late,free],{now}).patientId,P2,"then an overdue dose");
 assert.equal(nurse.pickMostUrgent([quiet,bed("6",P2,E2,{tasksOverdue:1})],{now}).patientId,P2,"then an overdue task");
 assert.equal(nurse.pickMostUrgent([quiet,bed("7",P2,E2,{nextRoundDueAt:"2026-12-09T09:00:00Z"})],{now}).patientId,P2,"then an overdue round");
 assert.equal(nurse.pickMostUrgent([quiet,bed("8",P2,E2)],{now}).patientId,P1,"otherwise the first occupied bed");
 assert.equal(nurse.pickMostUrgent([free,noStay],{now}),null,"never a free bed or a bed without a stay");
 assert.deepEqual([...nurse.criticalPatients([{patientId:P1,kind:"CRITICAL",resolved:false},{patientId:P2,kind:"CRITICAL",resolved:true},{patientId:P3,kind:"UNINTERPRETABLE",resolved:false}])],[P1]);
});

test("My patients: only stored assignments (my tasks, handovers to me, my consultation points), never the ward chosen on the page",()=>{
 const place=new Map([[P1,{bed:"A1",encounterId:E1}],[P4,{bed:"A4",encounterId:null}]]);
 const rows=nurse.myPatients({
  tasks:[{taskId:"t1",patientId:P1,encounterId:E1,overdue:true},{taskId:"t2",patientId:P1,encounterId:E1,overdue:false}],
  handovers:[{handoverId:"h1",patientId:P2,encounterId:E2,status:"SUBMITTED"},{handoverId:"h2",patientId:P3,encounterId:E3,status:"ACKNOWLEDGED"}],
  consult:[{entryId:"c1",patientId:P3,encounterId:null,pointNameEn:"Room 2",pointNameFr:"Salle 2",state:"WAITING"}],place});
 assert.deepEqual(rows.map(r=>r.patientId),[P1,P2,P3],"overdue work first; P4 is only on the ward and is not 'mine'");
 assert.deepEqual(rows[0].reasons,["task"]);assert.equal(rows[0].bed,"A1");assert.equal(rows[0].overdue,1);
 assert.deepEqual(rows[1].reasons,["handover"]);
 assert.deepEqual(rows[2].reasons,["point"],"an acknowledged handover is not pending");
 assert.equal(nurse.myPatients({}).length,0);
});

test("Patients: needs come from successful reads, are filterable and counted",()=>{
 const board=[bed("1",P1,E1,{nextRoundDueAt:"2026-12-09T09:00:00Z"}),bed("2",P2,E2)];
 const rows=nurse.attentionPatients({board,
  doses:[{doseId:"d1",patientId:P2,overdue:true},{doseId:"d2",patientId:P1,overdue:false}],
  observations:[{alertId:"a1",patientId:P1,kind:"CRITICAL",resolved:false}],
  tasks:[{taskId:"t1",patientId:P2,encounterId:E2,overdue:true}],
  handovers:[{handoverId:"h1",patientId:P3,encounterId:E3,status:"SUBMITTED"}],
  encounters:[{encounterId:E3,patientId:P3,stage:"DISCHARGE_PLANNED",startedAt:"2026-12-01T08:00:00Z",updatedAt:null}],
  triage:[{caseId:"x",patientId:P4,stage:"WAITING",arrivedAt:null,emergency:false},{caseId:"y",patientId:P1,stage:"CLOSED",arrivedAt:null,emergency:false}],
  now:new Date(now)});
 assert.equal(rows[0].patientId,P1,"a critical alert is listed first");
 assert.deepEqual(rows.find(r=>r.patientId===P1).needs,["doseDue","vitalsDue","news2"]);
 assert.deepEqual(rows.find(r=>r.patientId===P2).needs,["doseOverdue","taskDue"]);
 assert.deepEqual(rows.find(r=>r.patientId===P3).needs,["handover","discharge"]);
 assert.deepEqual(rows.find(r=>r.patientId===P4).needs,["triage"]);
 const counts=nurse.needCounts(rows);
 assert.equal(counts.doseOverdue,1);assert.equal(counts.triage,1);assert.equal(counts.admission,0);
 for(const n of nurse.NEEDS)assert.ok(nurse.NEED_TEXT.en[n]&&nurse.NEED_TEXT.fr[n],"EN/FR: "+n);
 assert.equal(nurse.attentionPatients({}).length,0);
});

test("the nurse home: selected-patient panel, in-place selection, My patients and Patients tabs, and no identifiers in links",()=>{
 const tsx=read("apps/web/components/dashboards/nurse/NurseDashboard.tsx");
 assert.ok(tsx.includes("data-nurse-selected-patient")&&tsx.includes("<PatientBanner"),"the attended patient keeps a visible banner");
 assert.ok(tsx.includes("pickMostUrgent(occupiedBedsWithStay"),"the ward selects its most urgent patient");
 assert.ok(tsx.includes("<PatientSelect r={r}"),"a bed card name selects the patient in place");
 assert.ok(!/screen="M05-S01"[^>]*className=\{styles\.bedPatient\}/.test(tsx),"the bed card name no longer jumps to the chart");
 assert.ok(tsx.includes('"my-patients":"mine"')&&tsx.includes('"patients":"patients"'),"menu views open the two lists");
 assert.ok(tsx.includes("handOffActivePatient("),"links hand the patient over through the shared context");
 assert.ok(!/params\.set\("(?:patientId|encounterId)"/.test(tsx),"Go never writes a patient or visit into the address");
 assert.ok(tsx.includes("initialPatient={chosenPatient??undefined}"),"ward rounds open on the attended patient");
});

test("bed board, ward rounds, nursing and MAR screens open the handed-over patient with no search and no identifiers in the address",()=>{
 const board=read("apps/web/components/beds/BedBoard.tsx"),rounds=read("apps/web/components/beds/WardRoundsPanel.tsx");
 const nursing=read("apps/web/components/nursing/NursingWorkbench.tsx"),mar=read("apps/web/components/dose-administration/DoseAdministrationWorkbench.tsx");
 for(const [name,src] of [["BedBoard",board],["WardRoundsPanel",rounds],["NursingWorkbench",nursing],["DoseAdministrationWorkbench",mar]]){
  assert.ok(src.includes("PatientTaskLink"),name+" uses the shared patient link");
  assert.ok(!/new URLSearchParams\(\{patientId/.test(src)&&!/q\.set\("(?:patientId|encounterId)"/.test(src),name+" builds no address with a patient");
 }
 for(const [name,src] of [["BedBoard",board],["NursingWorkbench",nursing],["DoseAdministrationWorkbench",mar]])assert.ok(src.includes("takeActivePatient("),name+" reads the shared hand-over");
 assert.ok(rounds.includes("initialPatient?:string")&&board.includes("initialPatient={handedPatient||bed?.patientId||undefined}"));
 assert.ok(board.includes('screen!=="M04-S04"')&&board.includes("autoSelected.current===ward"),"the bed board opens the ward's urgent bed once, never on the movement screen");
 assert.ok(board.includes('className={cx("tile"')&&board.includes("onClick={()=>selectBed(b)}"),"the occupant tile is one tap target");
 assert.ok(nursing.includes("initialWard={f.ward}")&&nursing.includes("t.changePatient"),"the nursing picker starts on the chosen ward and hides behind Change patient");
 assert.ok(mar.includes('t("changePatient")')&&mar.includes("patientChoice"),"the MAR shows Change patient instead of a second search");
});

test("tap targets: patient names and selection chips are bedside height at every width",()=>{
 const css=read("apps/web/components/dashboards/nurse/nurse.module.css"),bb=read("apps/web/components/beds/bed-board.module.css");
 // The selection chips were a second patient list; the bed board list is the one way to choose a patient.
 for(const sel of ["bedPatient"])assert.match(css,new RegExp("\\."+sel+"\\{[^}]*min-height:var\\(--control-height-bedside\\)"),sel);
 assert.match(bb,/\.bedOccupantBtn\{[^}]*min-height:var\(--control-height-bedside\)/);
});

test("menu: nurse and ward manager get My patients and Patients, opening the role home, with an area the shell can check",()=>{
 const nav=JSON.parse(read("apps/web/lib/app-shell/role-nav.json"));
 // The hospital areas link (My work group) is shared by several roles and checked in tests/hospital_areas.test.mjs.
 const links=role=>nav.roles[role].groups.flatMap(g=>g.links??[]).filter(l=>l.href!=="/workforce/hospital-areas");
 // "Patients from theatre" (dc7a94593, 21 December 2026): the ward nurse receives the patient from recovery.
 assert.deepEqual(links("R06").map(l=>l.href),["/workforce/nurse?view=my-patients","/workforce/surgery/recovery-and-handover","/workforce/nurse?view=patients"]);
 assert.deepEqual(links("R07").map(l=>l.href),["/workforce/ward-manager?view=my-patients","/workforce/ward-manager?view=patients"]);
 for(const l of [...links("R06"),...links("R07")])assert.ok(l.en&&l.fr);
 const shell=read("apps/web/components/app-shell/AppShell.tsx");
 assert.ok(shell.includes('["/workforce/nurse?","M10"]')&&shell.includes('["/workforce/ward-manager?","M04"]'));
});

// V494 nurse shift assignments: the ward manager assigns beds; "My patients" reads the patients in those beds now.
test("My patients includes the beds the ward manager assigned this shift, parsed from the server's own list",()=>{
 const A="44444444-4444-4444-8444-444444444444",W="55555555-5555-4555-8555-555555555555";
 const parsed=nurse.PARSERS.myAssignments({patients:[{assignmentId:A,wardId:W,ward:"Surgical",bedId:null,bed:"B2",patientId:P2.toUpperCase(),encounterId:E2},{patientId:"not-an-id"}]});
 assert.deepEqual(parsed,[{assignmentId:A,wardId:W,ward:"Surgical",bedId:null,bed:"B2",patientId:P2,encounterId:E2}]);
 assert.equal(nurse.PARSERS.myAssignments({}),null,"an unrecognisable body is a failed read, never an empty list");
 const rows=nurse.myPatients({assigned:parsed,tasks:[{patientId:P2,encounterId:E2,overdue:false}]});
 assert.equal(rows.length,1);assert.deepEqual(rows[0].reasons,["assigned","task"]);assert.equal(rows[0].bed,"B2");assert.equal(rows[0].ward,"Surgical");
 assert.ok(nurse.sourcesFor("M10").includes("myAssignments")&&nurse.sourcesFor("M04").includes("myAssignments"));
 assert.equal(nurse.SOURCES.myAssignments.url,"/api/beds/proxy/my-shift-assignments");
 for(const l of ["en","fr"])assert.ok(nurse.NEED_TEXT[l].assigned);
});

test("nurse assignment routes: BFF allow-list, server handler, migration with FORCE RLS, outbox-scoped overlay and a real grant",async()=>{
 const beds=await import(pathToFileURL(path.join(root,"apps/web/lib/beds/proxy-policy.ts")).href);
 const W="55555555-5555-4555-8555-555555555555";
 assert.ok(beds.policy("GET","my-shift-assignments"));
 assert.equal(beds.upstreamRoute("my-shift-assignments"),"/api/v1/clinical/nurse-assignments/mine");
 assert.ok(beds.policy("GET","nurse-assignments/"+W)&&beds.policy("POST","nurse-assignments/"+W));
 assert.equal(beds.upstreamRoute("nurse-assignments/"+W),"/api/v1/clinical/wards/"+W+"/nurse-assignments");
 assert.ok(beds.policy("POST","nurse-assignment-end/"+W)&&!beds.policy("GET","nurse-assignment-end/"+W));
 assert.equal(beds.upstreamRoute("nurse-assignment-end/"+W),"/api/v1/clinical/nurse-assignments/"+W+"/end");
 assert.ok(!beds.policy("POST","my-shift-assignments"),"nobody posts to their own list");
 const v=read("services/clinical-core/db/migration/V494__m04_nurse_shift_assignments.sql");
 for(const t of ["nurse_shift_assignments","nurse_shift_assignment_ends"]){
  assert.ok(v.includes(`ALTER TABLE public.${t} FORCE ROW LEVEL SECURITY;`),t);
  assert.match(v,new RegExp(`CREATE TRIGGER ${t}_append_only BEFORE UPDATE OR DELETE ON public\\.${t}`));
 }
 assert.ok(!/\bGRANT\b|CREATE POLICY/.test(v),"the migration is authority-free");
 const r=read("services/clinical-core/db/runtime-authority/R494__m04_nurse_shift_assignments_runtime_scope.sql");
 assert.ok(r.includes("assigned_by=NULLIF(current_setting('app.actor_id',true),'')::uuid")&&r.includes("ended_by=NULLIF(current_setting('app.actor_id',true),'')::uuid"));
 assert.ok(r.includes("aggregate_type='nurse_shift_assignment' AND event_type IN ('nurse.shift_assigned','nurse.shift_assignment_ended')"));
 assert.match(r,/GRANT SELECT, INSERT ON public\.nurse_shift_assignments, public\.nurse_shift_assignment_ends TO medicuria_clinical_runtime;/);
 assert.ok(!/GRANT[^;]*(UPDATE|DELETE)/.test(r));
 const java=read("services/clinical-core/src/main/java/org/medicuria/facility/NurseShiftAssignmentJdbc.java");
 assert.ok(java.includes('MANAGE="nursing_assignment:manage"')&&java.includes("need(a,\"bed:read\",MANAGE)"));
 assert.ok(read("services/clinical-core/src/main/java/org/medicuria/production/ProductionCompositionRoot.java").includes("NurseShiftAssignmentHttpHandler.handles(u.getRawPath()),nurseAssignments)"));
 const catalog=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").find(l=>l.startsWith("wardmanager|clinical|"));
 assert.ok(catalog.split("|")[3].split(",").includes("nursing_assignment:manage"),"the ward manager holds the assignment permission");
 const wardnurse=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>l.startsWith("wardnurse|")).join(",");
 assert.ok(!wardnurse.includes("nursing_assignment:manage"),"a ward nurse does not assign nurses");
});

test("ward manager home: the assignment panel on the chosen ward, no identifiers in links, bedside-height controls",()=>{
 const home=read("apps/web/components/dashboards/nurse/NurseDashboard.tsx");
 assert.ok(home.includes("<NurseAssignmentsPanel key={currentWard.wardId} wardId={currentWard.wardId}"));
 assert.match(home,/\{charge&&currentWard&&<Panel id="nurse-assignments"/);
 const panel=read("apps/web/components/beds/NurseAssignmentsPanel.tsx");
 assert.ok(panel.includes('bff<{assignments:Assignment[]}>("beds","GET","nurse-assignments/"+wardId)'));
 assert.ok(panel.includes("idempotencyKey:commandId")&&panel.includes("useStaffDirectory()"));
 assert.ok(!/href=|router\.push|location\.(assign|href)/.test(panel),"the panel navigates nowhere");
 assert.ok(panel.includes('status===403?"denied"'),"without the permission a message, never the form");
 const css=read("apps/web/components/beds/nurse-assignments.module.css");
 assert.match(css,/\.endButton\{[^}]*min-block-size:var\(--control-height-bedside\)/);
 assert.ok(!/box-shadow|text-overflow:ellipsis/.test(css));
});
