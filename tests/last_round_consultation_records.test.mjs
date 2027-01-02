/** Last round, consultation and records: what a death closes in the portal, who hears of a critical scan, and what stays on the doctor's list. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {signedOrders} from "../apps/web/lib/consultation/prescription-paper.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const CC="services/clinical-core/src/main/java/org/medicuria/",PORTAL="services/portal-core/src/main/java/org/medicuria/portal/";

test("a recorded death closes the portal access and a correction opens it, as a setting that is on by default",()=>{
 const relay=read(CC+"registration/PatientProofRevocationRelay.java"),store=read(PORTAL+"PortalStore.java"),patient=read(PORTAL+"PatientStore.java");
 assert.match(relay,/PORTAL_PATH="\/api\/v1\/portal\/patient-deaths"/);
 assert.match(relay,/Set\.of\(EVENT,DEATH,DEATH_CORRECTED\)/);
 assert.match(store,/return "SUBJECT_DECEASED"/);
 // Every read of the caller's own account that does not go through decide() asks too: own subject, family list, profile, and the list of people to act for.
 assert.equal(patient.split("store.closedByDeath(").length-1,4);
 const sql=read("services/portal-core/db/migration/V562__m18_deceased_patient_closes_access.sql");
 for(const w of ["FORCE ROW LEVEL SECURITY","m18_death_mark_append_only","GRANT SELECT,INSERT ON"])assert.ok(sql.includes(w),w);
 assert.match(read("services/portal-core/src/main/resources/application.yml"),/DEATH_CLOSES_ACCESS:true/);
 assert.match(read(CC+"testdeployment/SyntheticTestCompositionRoot.java"),/PatientProofRevocationRelay\.PORTAL_PREFIX/);
});
test("a critical scan is told to the doctor who answers for the stay now, not only to the one who asked",()=>{
 const relay=read(CC+"imaging/ImagingAlertRelay.java");
 // The doctors also hear when a report with a critical finding is sent back for correction.
 assert.match(relay,/doctorsOnly=FINDING\.equals\(e\.eventType\(\)\)\|\|sentBack\|\|unreported\|\|withdrawn;/);
 assert.match(relay,/withdrawn=WITHDRAWN\.equals\(e\.eventType\(\)\)/);
 assert.match(relay,/VisitDoctorReads\.withWard\(/);
 assert.match(relay,/if\(doctorsOnly\|\|REPORTS\.contains\(e\.eventType\(\)\)\)for\(var member:ward\(/);
 assert.match(relay,/!\(doctorsOnly&&member\.nurse\(\)\)/);
});
test("a patient whose discharge is signed stays on the doctor's list and in the handover until the bed is free",()=>{
 assert.match(read(CC+"longitudinal/EncounterWorklistHttpHandler.java"),/stage='DISCHARGED' AND "\+StayReads\.inBed/);
 for(const f of ["DoctorHandover","DoctorInpatients"])assert.match(read("apps/web/components/dashboards/doctor/drawn/"+f+".tsx"),/\["ACTIVE","DISCHARGE_PLANNED","DISCHARGED"\]\.includes/);
 const page=read("apps/web/components/dashboards/doctor/drawn/DoctorInpatients.tsx");
 assert.equal(page.match(/\bsignedInBed:"/g)?.length,2,"said in English and French");
 assert.equal(page.match(/v\.stage==="DISCHARGED"\?(?:<Pill tone="warn">\{)?t\.signedInBed/g)?.length,2,"in the list and on its paper");
});
test("the medicines page prints a signed prescription only",()=>{
 assert.deepEqual(signedOrders([{status:"DRAFT"}]),[]);
 assert.equal(signedOrders([{status:"AUTHORIZED"}]).length,1);
 const page=read("apps/web/components/medication/MedicationWorkbench.tsx");
 assert.doesNotMatch(page,/onClick=\{\(\)=>window\.print\(\)\}/);
 assert.match(page,/signedOrders\(\[r\.data\]\)\.length===0\)return setError\(W\.printUnsigned/);
});
test("the names of a list are read with the comma written as , or as %2C",()=>{
 const m=read(CC+"registration/PatientRegistryHttpHandler.java").match(/substring\(4\)\.split\("([^"]+)",-1\)/);
 assert.ok(m);
 for(const c of [",","%2C","%2c"])assert.deepEqual(("a"+c+"b").split(new RegExp(m[1])),["a","b"]);
 assert.match(read("apps/web/app/api/registry/proxy/[...segments]/route.ts"),/endpoint\.search="ids="\+search\.get\("ids"\)/);
});
test("the timeline shows the pregnancies of the patient",()=>{
 assert.match(read("apps/web/components/encounters/RecordTimeline.tsx"),/maternity\/proxy\/pregnancies\?patientId="\+patientId/);
});
