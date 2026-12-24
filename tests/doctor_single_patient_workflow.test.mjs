/**
 * A doctor who opened a patient keeps that patient on every following screen without searching again, no patient number is put in a link,
 * and the wrong-patient checks stay.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import path from "node:path";
import {fileURLToPath,pathToFileURL} from "node:url";
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),"..");

// Owner request 2026-12-09: a doctor who opened a patient is never asked to search for that patient again, and no patient identifier goes in an address.
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8");

test("doctor home and consultation chart write no patient identifier into a link",()=>{
 for(const p of ["components/dashboards/doctor/DoctorDashboard.tsx","components/dashboards/doctor/DoctorWorklists.tsx","components/consultation/ConsultationOverview.tsx","components/observations/ObservationCapture.tsx"]){
  const s=read(p);
  assert.doesNotMatch(s,/params\.set\("patient(Id)?"|q\.set\("patient(Id)?"|params\.set\("encounterId"|q\.set\("encounterId"|safeHref\(/,p);
  assert.doesNotMatch(s,/[?&](patientId|encounterId|noteId)=\$\{/,p);
 }
});

test("the doctor's row and step links carry the patient through the shared context",()=>{
 assert.match(read("components/dashboards/doctor/DoctorDashboard.tsx"),/<PatientTaskLink screen=\{screen\}[^>]*patient=\{pid\} encounter=\{context\?\.encounter\}/);
 const chart=read("components/consultation/ConsultationOverview.tsx");
 assert.match(chart,/<PatientTaskLink screen=\{screen\} patient=\{patientId\} encounter=\{encounterId\}/,"vitals, allergy, follow-up, referral and discharge steps");
 assert.match(chart,/note=\{n\.id\}/);
 assert.match(chart,/screen="M08-S05" patient=\{patientId\} encounter=\{encounterId\} order=\{o\.orderId\}/);
 assert.match(chart,/screen="M11-S09" patient=\{patientId\} encounter=\{encounterId\} order=\{ord\.orderId\}/);
});

test("vitals, referral, prescription and imaging request show the handed-over patient instead of a search",()=>{
 const screens={
  "components/observations/ObservationCapture.tsx":/<PatientContextBar idPrefix="obs"/,
  "components/referrals/ReferralWorkbench.tsx":/<PatientContextBar idPrefix="rf"/,
  "components/medication/MedicationWorkbench.tsx":/<PatientContextBar idPrefix="e"/,
  "components/imaging/ImagingWorkbench.tsx":/<PatientContextBar idPrefix="im"/,
 };
 for(const [p,bar] of Object.entries(screens)){
  const s=read(p);
  assert.match(s,bar,p);
  assert.match(s,/takeActivePatient\(/,p);
  assert.doesNotMatch(s,/<PatientPicker /,p+": the only patient search is the shared bar, shown when no patient came with the task");
 }
 assert.match(read("components/medication/MedicationWorkbench.tsx"),/<PatientContextBar idPrefix="md"/,"medicine reconciliation too");
});

test("wrong-patient checks stay: referral consent must belong to the patient, imaging and referral confirm by name",()=>{
 const rf=read("components/referrals/ReferralWorkbench.tsx");
 assert.match(rf,/patient=\{uuid\.test\(form\.patientRef\)\?form\.patientRef:undefined\}/);
 assert.match(rf,/proof\.patientRef\.toLowerCase\(\)!==form\.patientRef\.toLowerCase\(\)/);
 assert.match(rf,/consentOtherPatient/);
 assert.match(rf,/ask\(\{title:t\.create,message:fill\(t\.confirmBody,\{action:t\.create,patient:who\(form\.patientRef\)/);
 assert.match(read("components/referrals/EvidenceProofPicker.tsx"),/!patient\|\|text\(r\.claim\.patient_ref\)\.toLowerCase\(\)===patient\.toLowerCase\(\)/);
 assert.match(read("components/imaging/ImagingWorkbench.tsx"),/confirmAccessible\(who\(f\.patient\)/);
});

test("the consultation opens with the triage reason, assessment, addenda and vitals; no questionnaire is invented",()=>{
 const ov=read("components/encounters/EncounterOverview.tsx");
 assert.match(ov,/triageSummary=\{/);
 assert.match(ov,/<QueueTriageRecord key=\{"v"\+visit\.encounter\} encounterId=\{visit\.encounter\} patientId=\{visit\.patient\}/);
 assert.doesNotMatch(ov,/<details[^>]*>\s*<summary>[^<]*Triage/,"the triage record is open on arrival");
 const rec=read("components/triage/QueueTriageRecord.tsx");
 assert.match(rec,/BASE\+"\/encounter\/"\+encounterId\.toLowerCase\(\)\+"\/triage"/);
 assert.match(rec,/v\.patientId\.toLowerCase\(\)!==patientId\.toLowerCase\(\)/,"a record of another patient is not shown");
 assert.doesNotMatch(rec+ov,/["/]api[^"]*questionnaire/i,"no questionnaire store is read");
});

// ---- Owner request 2026-12-09: "My patients" (assigned) and "Patients to attend" (filters by need).
const docLib=await import(pathToFileURL(path.join(root,"apps/web/lib/dashboards/doctor.mjs")).href);
const pid=n=>"00000000-0000-4000-8000-"+String(n).padStart(12,"0");
test("My patients lists only the visits assigned to the clinician by the server, never a name guess",()=>{
 const enc=(n,extra)=>({patientId:pid(n),encounterId:pid(100+n),stage:"ACTIVE",startedAt:"2026-12-08T08:00:00Z",updatedAt:"2026-12-08T09:00:00Z",...extra});
 const parsed=docLib.SOURCES.find(s=>s.id==="assigned").parse({items:[enc(1,{responsibleIsMe:true}),enc(2,{onMyCareTeam:true}),enc(3,{})]});
 assert.equal(parsed[0].responsibleIsMe,true);assert.equal(parsed[1].onMyCareTeam,true);
 assert.deepEqual(docLib.assignedPatients(parsed,{}).map(p=>p.patientId),[pid(1),pid(2)],"an unflagged row is not mine");
 assert.equal(docLib.SOURCES.find(s=>s.id==="assigned").url(),"/api/beds/proxy/encounter-worklist-mine");
 // The lists moved off the home to the encounter worklist (owner, 13 Dec 2026: the home is the drawing).
 const src=readFileSync(path.join(root,"apps/web/components/dashboards/doctor/DoctorWorklists.tsx"),"utf8");
 assert.match(src,/assignedPatients\(d\.assigned/);
 assert.doesNotMatch(src,/legalName\s*===|name\s*===\s*state\.user/,"no client-side filter by a guessed name");
});
test("Patients to attend: each need opens the patient on the screen that acts on it, urgent first",()=>{
 const data={
  clinic:[{id:pid(901),patientId:pid(1),status:"ARRIVED",startsAt:"2026-12-09T08:00:00Z"},{id:pid(902),patientId:pid(2),status:"BOOKED",startsAt:"2026-12-09T09:00:00Z"}],
  triage:[{id:pid(903),patientId:pid(3),stage:"WAITING",arrivedAt:"2026-12-09T07:00:00Z",emergency:true}],
  labCritical:[{id:pid(904),patientId:pid(4),at:"2026-12-09T06:00:00Z",critical:true,status:"OPEN"}],
  labResults:[{id:pid(905),patientId:pid(5),at:"2026-12-09T05:00:00Z",critical:false}],
  notes:[{id:pid(906),patientId:pid(6),kind:"SIGN",since:"2026-12-09T04:00:00Z"}],
  medication:[{id:pid(907),patientId:pid(7),status:"DRAFT",reviewRequired:false,openStop:false,at:null},{id:pid(908),patientId:pid(8),status:"AUTHORIZED",reviewRequired:false,openStop:false,at:null}],
  referrals:[{id:pid(909),patientId:pid(9),status:"SENT",side:"RECEIVING",urgency:"ROUTINE",at:"2026-12-09T03:00:00Z"},{id:pid(910),patientId:pid(10),status:"SENT",side:"REFERRING",urgency:"ROUTINE"}],
 };
 const patients=[{patientId:pid(11),encounterId:pid(111),wardId:pid(500),inpatient:true,since:"2026-12-07T00:00:00Z",stage:"ACTIVE"},{patientId:pid(12),encounterId:pid(112),inpatient:false,stage:"ACTIVE"}];
 const rows=docLib.patientNeeds(data,patients);
 const by=Object.fromEntries(rows.map(r=>[r.patientId,r]));
 assert.equal(rows[0].urgent,true);assert.ok(rows.slice(0,2).every(r=>r.urgent),"urgent rows lead");
 assert.equal(by[pid(1)].need,"waiting");assert.equal(by[pid(2)],undefined,"a booked appointment is not waiting");
 assert.equal(by[pid(3)].screen,"M03-S03");assert.equal(by[pid(3)].caseId,pid(903));
 assert.equal(by[pid(4)].screen,"M11-S08");assert.equal(by[pid(5)].orderId,pid(905));
 assert.equal(by[pid(6)].need,"sign");assert.equal(by[pid(7)].screen,"M08-S05");assert.equal(by[pid(8)],undefined,"an authorised order needs nothing");
 assert.equal(by[pid(9)].need,"referral");assert.equal(by[pid(10)],undefined,"a referral we sent is not received");
 assert.equal(by[pid(11)].need,"round");assert.equal(by[pid(11)].wardId,pid(500));assert.equal(by[pid(12)],undefined);
 for(const n of docLib.NEEDS)for(const lang of ["en","fr"])assert.ok(docLib.DOCTOR_TEXT[lang]["need_"+n],lang+" "+n);
 assert.ok(docLib.panelOrder("M05").includes("needs"));
 // The lists moved off the home to the encounter worklist (owner, 13 Dec 2026: the home is the drawing).
 const src=readFileSync(path.join(root,"apps/web/components/dashboards/doctor/DoctorWorklists.tsx"),"utf8");
 assert.match(src,/<PatientCell id=\{r\.patientId\}[^>]*screen=\{r\.screen\}/,"each need row opens through the patient task link");
});
