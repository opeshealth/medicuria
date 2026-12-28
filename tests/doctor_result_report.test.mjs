// The result a doctor opens, its preview in the patient record and its paper: one component, every field of the laboratory and imaging papers, nothing hidden.
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {measurementCode,measurementLabel,measurementUnit} from "../apps/web/lib/imaging/echo-measurements.ts";
import {outsideDoctorTold,unreleasedIds} from "../apps/web/lib/lab/unreleased-values.ts";
const read=p=>readFileSync(new URL("../apps/web/components/"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const report=read("dashboards/doctor/drawn/ResultReport.tsx"),drawer=read("dashboards/doctor/drawn/ResultReviewDrawer.tsx"),record=read("encounters/PatientRecord.tsx");
test("every word of the report exists in English and French",()=>{
 const keys=b=>[...b.replace(/"[^"]*"/g,'""').matchAll(/(\w+):""/g)].map(m=>m[1]).sort();
 const en=report.slice(report.indexOf(" en:{"),report.indexOf(" fr:{")),fr=report.slice(report.indexOf(" fr:{"),report.indexOf("} as const"));
 assert.ok(keys(en).length>60);assert.deepEqual(keys(en),keys(fr));
});
test("request, sample, times, correction, validation and release are on the laboratory report",()=>{
 for(const f of ["orderingClinicianId","requestingUnit","indication","accessionNo","collectedAt","receivedAt","releasedAt","verifiedByName","releasedByName","amendmentNote","acceptanceNote","validatedBySamePerson","readBackConfirmed","acknowledgedByName"])assert.ok(report.includes(f),f);
 // Unverified values are counted in words, and unread request details never hide the values.
 assert.match(report,/unverified:"\{n\} value/);assert.match(report,/if\(!values\.ok\|\|!reports\.ok\)return null/);assert.match(report,/!data\.order&&/);
});
test("the imaging report has question, measurements, writer, verifier, version and its earlier versions",()=>{
 for(const f of ["r.indication","measurements","x.authorId","x.verifiedBy","x.versionNo","data.older.map","data.newer&&","contrastGiven","dlpMgyCm"])assert.ok(report.includes(f),f);
});
test("the inbox drawer and the patient record show the same report, on the hospital's paper",()=>{
 for(const s of [drawer,report]){assert.match(s,/printDocument\(resultPaper\(/);assert.match(s,/<LabReport /);assert.match(s,/<ImagingReport /);}
 // The hospital's head, foot, copy number and check code are the print engine's; the paper is counted for its own record.
 assert.match(report,/kind:"LAB_RESULT"\|"IMAGING_REPORT"\|"RESULT"/);assert.doesNotMatch(report+drawer,/window\.print|@media print|printElement/);
 assert.match(record,/<ResultPreview /);assert.match(record,/result:\{kind:"lab",id:o\.orderId\}/);assert.match(record,/result:\{kind:"imaging",id:i\.requestId\}/);
});
test("a stored measurement is shown in words with its unit in both languages",()=>{
 const c=measurementCode("Estimated gestational age");
 assert.equal(measurementLabel(c,"en"),"Estimated gestational age");assert.equal(measurementLabel(c,"fr"),"Âge gestationnel estimé");
 assert.equal(measurementUnit(c,"weeks","fr"),"semaines");assert.equal(measurementUnit(c,"days","fr"),"days");
 assert.equal(measurementLabel("m_other_size","en"),"Other size");
});
test("a validated value that the released report does not contain is never shown as released",()=>{
 const v=(resultId,status="VERIFIED")=>({resultId,status}),values=[v("old","AMENDED"),v("new"),v("kept"),v("bench","ENTERED")];
 assert.deepEqual(unreleasedIds(values,{resultIds:["old","kept"]}),["new"]);
 assert.deepEqual(unreleasedIds(values,{resultIds:["new","kept"]}),[]);
 // No report at all, or a report that does not name its values: nothing is said to be released.
 assert.deepEqual(unreleasedIds(values,null),["new","kept"]);assert.deepEqual(unreleasedIds(values,{}),["new","kept"]);
 assert.match(report,/unreleased:unreleasedIds\(all,last\)/);
 // Named above the values, marked beside each one, said in the number of the paper, and the pill of both drawers uses the same list.
 assert.match(report,/data-not-released=""/);assert.match(report,/held\.includes\(r\)\?" · "\+t\.notReleased/);assert.match(report,/lab\.unreleased\.length\?" "\+t\.someHeld/);
 for(const s of [drawer,report])assert.match(s,/!!data\?\.lab\?\.unreleased\.length/);
});
test("the outside doctor of a paper request is named as told, not the staff member who entered it",()=>{
 const n={outsideDoctorName:"Dr Ngo",recipientId:"a",toldStaffId:"a"};
 assert.equal(outsideDoctorTold(n),"Dr Ngo");assert.equal(outsideDoctorTold({...n,toldStaffId:"b"}),null);assert.equal(outsideDoctorTold({...n,outsideDoctorName:null}),null);
 assert.equal(outsideDoctorTold({outsideDoctorName:"Dr Ngo"}),null);assert.match(report,/outsideDoctorTold\(n\)\?\?person\(/);
});
test("a limit counts as inside its interval, as the laboratory compares it",()=>{
 assert.match(report,/b\?"≤ "\+b:a\?"≥ "\+a/);assert.doesNotMatch(report,/Below \{v\}|Moins de \{v\}/);
});
test("a critical alert, whose row holds the code of its test only, is opened and printed with the hospital's name of the test",()=>{
 assert.match(report,/names=several\|\|named\?await bff/);
 // The page of the report's own address knows the order only.
 assert.match(read("print-bound/ResultPaperPage.tsx"),/readLab\(ref,true\)/);
assert.match(drawer,/readLab\(item\.sourceId,item\.source==="LAB_CRITICAL"\)/);
 // Screen and paper both take the name read with the result; the recorded name stays the listed one, so a second press is the same command.
 assert.equal(drawer.match(/<b>\{itemName\}<\/b>/g)?.length,2);assert.doesNotMatch(drawer,/<b>\{item\.name\}<\/b>|name:item\.name\}/);assert.match(drawer,/resultName:item\.name/);
});
