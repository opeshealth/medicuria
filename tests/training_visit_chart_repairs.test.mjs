// Found on the pictures of the training visit (23 December): the priority and the readings of triage, the time zone, the allergy line, the pharmacy line, the table.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {withTriageReadings} from "../apps/web/lib/consultation/triage-vitals.mjs";
import {visitFromQueue} from "../apps/web/lib/consultation/patient-card.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const at="2026-12-23T19:30:00Z",temp={code:"BODY_TEMPERATURE",value:36.8,unit:"Cel",takenAt:at};

test("the readings of triage count with the readings of the visit, once, and say where they were taken",()=>{
 const all=withTriageReadings({},[temp,{code:"HEART_RATE",value:"78",unit:null,takenAt:at}]);
 assert.deepEqual(Object.keys(all),["BODY_TEMPERATURE","HEART_RATE"]);
 assert.deepEqual({...all.BODY_TEMPERATURE[0],id:""},{id:"",code:"BODY_TEMPERATURE",value:"36.8",unit:"Cel",measuredAt:at,status:"TRIAGE"});
 const own={BODY_TEMPERATURE:[{id:"1",code:"BODY_TEMPERATURE",value:"36.8",unit:"Cel",measuredAt:"2026-12-23T19:30:00.000Z",status:"VERIFIED"}]};
 assert.equal(withTriageReadings(own,[temp]).BODY_TEMPERATURE.length,1,"the same reading is not shown twice");
 assert.equal(withTriageReadings(own,[{...temp,value:38}]).BODY_TEMPERATURE.length,2);
 assert.equal(own.BODY_TEMPERATURE.length,1,"the visit's own list is left as it is");
 for(const none of [null,undefined,[],[{...temp,value:null}],[{...temp,takenAt:"x"}]])assert.equal(Object.keys(withTriageReadings({},none)).length,0);
 const chart=read("apps/web/components/consultation/ConsultationOverview.tsx");
 assert.match(chart,/withTriageReadings\(obs,triageObs\)/);assert.match(chart,/latest\(readings\[c\]\?\?\[\]\)/);
 for(const w of ["Taken at triage","Prise au triage"])assert.ok(chart.includes(w),w);
});
test("a priority that is stored is never shown as none",()=>{
 const body={entries:[{entryId:"a",patientId:"p",priorityCode:"P9",priorityLabelEn:null,priorityLabelFr:null}]};
 assert.equal(visitFromQueue(body,{entryId:"a",patientId:"p"}).priorityEn,"P9");
 assert.equal(visitFromQueue({entries:[{entryId:"a",patientId:"p"}]},{entryId:"a",patientId:"p"}).priorityEn,null);
 // Without an approved list the service refuses every priority: the nurse reads it on the card before signing, and the visit test prepares the list.
 const nurse=read("apps/web/components/nursing/NurseTriage.tsx");
 assert.match(nurse,/setNoPriorityList\(!active\)/);assert.match(nurse,/\{noPriorityList\?<p/);
 assert.match(read(".github/workflows/training-visit-browser.yml"),/seed-demo-staff-config\.mjs allergy triage\n/);
 assert.match(read("tests/e2e_training_visit_browser.cjs"),/priority not recorded/);
});
test("staff pages do not name the time zone; prints, exports and the activity log ask for it",()=>{
 assert.match(read("apps/web/lib/facility-profile.ts"),/noZone:style\.noZone\?\?!style\.zone/);
 for(const f of ["audit/ActivityLog","print/ListOutput","lab/LabWorklistPrint","pharmacy/PharmacyPrints"])assert.match(read("apps/web/components/"+f+".tsx"),/showTime\([^\n]*zone:true\}\)/,f);
 for(const f of ["consultation/ConsultationOverview","consultation/PatientSummaryCard","nursing/NurseTriage"])assert.doesNotMatch(read("apps/web/components/"+f+".tsx"),/zone:true/,f);
});
test("the patient card says the allergy state once",()=>{
 const card=read("apps/web/components/consultation/PatientSummaryCard.tsx");
 assert.equal(card.split("{t.noKnownAllergy}").length-1,1);assert.equal(card.split("{allergyGap}").length-1,1);
 assert.match(card,/list\.slice\(1\)\.map/);
});
test("a prescription just signed is on its way, not lost, and the line asks again by itself",()=>{
 const line=read("apps/web/components/pharmacy/DoctorPharmacyQuestions.tsx");
 assert.ok(line.includes("has not confirmed receipt yet")&&line.includes("n’a pas encore confirmé la réception"));
 assert.match(line,/useAutoRefresh\([^\n]*care==="none",10_000\)/);
});
test("the tables of the chart break lines between words only and keep both row actions",()=>{
 const css=read("apps/web/components/consultation/consultation-overview.css");
 assert.match(css,/\.cvw-table :is\(th,td\),\.cvw-table :is\(th,td\) \*\{overflow-wrap:break-word;word-break:normal;min-width:auto\}/);
 assert.match(css,/\.cvw-row-actions\{display:flex;flex-wrap:wrap/);
});
