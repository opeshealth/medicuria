/** Open points of the dashboard audits of 27 December 2026 that stand in the screens themselves. Reads the source; no browser, service or database. */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {phoneOf} from "../apps/web/lib/consultation/patient-card.mjs";
const read=p=>readFileSync(new URL("../apps/web/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n"),C="components/";
test("maternity: a woman is found among all pregnancies, not only the 200 newest",()=>{
 const s=read(C+"wards-maternity/MaternityDrawn.tsx");
 assert.match(s,/"GET","pregnancies",\{query:\{patientId:patient\}\}/);assert.match(s,/if\(pregWomanNow\.current!==patient\)return/);
 assert.match(s,/ofWoman\?\.patient===pregWoman&&ofWoman\.items\.length===0/,"none is said only after her own answer came");
});
test("emergency file: the identity form asks only for what it saves, and leads to the records of the rest",()=>{
 const form=read(C+"dashboards/triage/emergency/ed-forms.ts").split("\n").find(l=>l.includes('case "identity"')),page=read(C+"dashboards/triage/emergency/EdCase.tsx");
 assert.doesNotMatch(form,/"phone"|"kin"|"allergies"/);
 for(const screen of ["M01-S03","M07-S02"])assert.ok(page.includes(`<PatientTaskLink screen="${screen}" patient={row.patientId}`),screen);
});
test("prescription: no duration is said before the signature, and never refused; a single dose is left alone",()=>{
 const s=read(C+"consultation/ConsultationDrawers.tsx");
 assert.match(s,/!rx\.duration\.trim\(\)&&!\/\^\(STAT\|ONCE\)\$\/i\.test\(rx\.freqCode\)&&<p data-no-duration/);
 assert.ok(s.includes("No duration: until the doctor stops it.")&&s.includes("Sans durée : jusqu’à l’arrêt par le médecin."));
});
test("call the patient: the newest own number is proposed and never replaces what was typed",()=>{
 const s=read(C+"dashboards/doctor/drawn/ResultReviewDrawer.tsx");
 assert.match(s,/setPhone\(p=>p\|\|known\)/);assert.match(s,/"attributes\/"\+patientId/);
 const c=(use,value)=>({use,labelEn:null,labelFr:null,value});
 assert.equal(phoneOf([c("KIN_PHONE","1"),c("MOBILE","3"),c("PHONE","2")]),"3");
});
test("theatre: orders after the operation say that nothing is prescribed yet, for theatre and for the ward",()=>{
 assert.match(read(C+"surgery-and-theatre/PeriopCards.tsx"),/screen="M08-S03" patient=\{patient\}/);
 assert.match(read(C+"surgery-and-theatre/TheatreCare.tsx"),/<NotPrescribedYet lang=\{lang\}\/>/);
 const s=read(C+"surgery-and-theatre/TheatreCssd.tsx");
 for(const code of ["CREATED","CLEANED","PACKED","LOADED","STERILE","ISSUED","RETURNED","RESERVED","UNRESERVED","FAILED","QUARANTINED","ADDED","DAILY_TEST","BIOLOGICAL_TEST","OUT_OF_SERVICE","IN_SERVICE","CSSD_CYCLE_STARTED","CSSD_CYCLE_VALUES_RECORDED","CSSD_CYCLE_RELEASED","CSSD_CYCLE_FAILED","CSSD_CYCLE_RECALLED"])
  assert.match(s,new RegExp("[\\s,{]"+code+':\\["[^"]+","[^"]+"\\]'),code);
});
test("no page sends a person to a place that does not exist",()=>{
 assert.doesNotMatch(read("lib/insurance/settings.ts"),/Payer settings|Paramètres des payeurs/);
 assert.doesNotMatch(read(C+"records/connections-21.ts"),/is recorded there too|s'y enregistre aussi/);
 assert.doesNotMatch(read(C+"dashboards/diagnostics/DiagnosticsDashboard.tsx"),/QUEUE_BULK_SELECT|bulk/);
 assert.match(read(C+"pharmacy/PharmacyWorkbench.tsx"),/\{!noPanel&&<p data-pharmacy-all-settings=""/);
 assert.match(read(C+"stores/MedicineRequests.tsx"),/r\.status==="APPROVED"\?<span key="a" data-still-to-buy="">/);
});
