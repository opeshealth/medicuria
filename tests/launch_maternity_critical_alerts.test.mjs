// Launch test, maternity (28 December 2026):
//  MA1  a visit outside the limits (165/110 at 37 weeks) carried only a small yellow tag and the risk stayed "-";
//  MA9  a birth with an Apgar score of 4 then 6 gave no warning, and after Save nothing said the birth was recorded;
//  MA10 a labour reading with a fetal heart of 90 carried the same small yellow tag as a minor remark;
//  MA11 after "Admit in labour" with a bed that could not be taken, the list was not read again;
//  MA3  the pregnancy form asked for the due date only.
// The limits stay the hospital's settings: the service stamps "alert" on each reading and no second set of limits is kept in the web.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {APGAR_LOW,apgarLow,babyNeedsLook,dueDateFromLastPeriod,latestVisit} from "../apps/web/lib/maternity/birth-reading.ts";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
// Line ends differ between a Windows checkout and the build machine: the page is read with plain line ends.
const page=read("apps/web/components/wards-maternity/MaternityDrawn.tsx").replace(/\r\n/g,"\n");
const NOW=Date.parse("2026-12-28T12:00:00Z"),born=(h)=>new Date(NOW-h*3600_000).toISOString();

test("MA9: a live baby with an Apgar score under 7 at five minutes needs a look during the first day",()=>{
 assert.equal(APGAR_LOW,7);
 assert.equal(babyNeedsLook({bornAt:born(1),apgar5:6,newbornId:"n"},NOW),true);
 assert.equal(babyNeedsLook({bornAt:born(1),apgar5:4,babyRecordNo:"B-1"},NOW),true);
 assert.equal(babyNeedsLook({bornAt:born(1),apgar5:7,newbornId:"n"},NOW),false);
 assert.equal(babyNeedsLook({bornAt:born(1),apgar5:3,newbornId:null,babyRecordNo:null},NOW),false,"a stillbirth is not a baby to resuscitate");
 assert.equal(babyNeedsLook({bornAt:born(30),apgar5:4,newbornId:"n"},NOW),false);
 assert.equal(babyNeedsLook({bornAt:born(1),newbornId:"n"},NOW),false,"a score that was not read is not judged");
 assert.equal(apgarLow(6),true);assert.equal(apgarLow(7),false);assert.equal(apgarLow(null),false);
});
test("MA9: the low score is said with the shared critical alert, on the births page and right after Save",()=>{
 assert.match(page,/const babyAlerts=births\.filter\(b=>babyNeedsLook\(b,Date\.now\(\)\)\);/);
 assert.match(page,/babyAlerts\.map\(b=><CriticalAlert key=\{b\.birthId\} id=\{"apgar-"\+b\.birthId\} title=\{checkBaby\}/);
 assert.match(page,/saved\.low&&view!=="births"&&<CriticalAlerts label=\{checkBaby\}>/);
 assert.match(page,/Low Apgar score at 5 minutes: the baby needs help now","Score d’Apgar bas à 5 minutes : le bébé a besoin d’aide maintenant"/);
});
test("MA9: after Save the page says the birth is recorded and leads on to the newborn's care",()=>{
 assert.match(page,/why\("Birth recorded\.","Naissance enregistrée\."\)/);
 assert.match(page,/<p className="fnote" role="status">\{saved\.text\}\{saved\.birth!==undefined&&<> <Link className="lnk" href=\{tab\("births"\)/);
 assert.match(page,/\{w\("Newborn care"\)\}<\/Link>/);
 for(const at of ['{view==="labour"&&<>\n    {savedNote}','{view==="births"&&<>\n    {savedNote}'])assert.ok(page.includes(at),at);
});
test("MA10: a labour reading outside the hospital's limits is a red critical alert, not a yellow remark",()=>{
 assert.match(page,/const labourAlerts=activeLabours\.filter\(x=>x\.lastAlert\);/);
 assert.match(page,/labourAlerts\.map\(x=><CriticalAlert key=\{x\.labourId\} id=\{"labour-"\+x\.labourId\} title=\{checkLabour\}/);
 assert.match(page,/className=\{cx\("pill",x\.lastAlert\?"urg":x\.theatreCalledAt&&"warn"\)\}/);
 assert.match(page,/x\.alert\?<span key="f"><span className="pill urg">/);
 assert.doesNotMatch(page,/x\.alert\?<span key="[fp]"><span className="pill warn">/);
});
test("MA1: a visit outside the limits is a red critical alert and marks the risk, on the list and in the record",()=>{
 assert.match(page,/const visitAlerts=preg\.filter\(p=>p\.lastVisitAlert&&!p\.delivered&&!p\.closedAt\);/);
 assert.match(page,/visitAlerts\.map\(p=><CriticalAlert key=\{p\.pregnancyId\} id=\{"visit-"\+p\.pregnancyId\} title=\{checkVisit\}/);
 assert.match(page,/\{ancHigh&&ancPreg&&<CriticalAlerts label=\{checkVisit\}>/);
 assert.match(page,/\[w\("Risk"\),riskOf\(ancPreg,ancHigh\)\]/);
 assert.match(page,/<span key="r">\{riskOf\(p,!!p\.lastVisitAlert&&!p\.delivered&&!p\.closedAt\)\}<\/span>/);
 assert.match(page,/High risk: last visit outside the limits","Risque élevé : dernière visite hors limites"/);
 // The service names the latest visit's alert on the pregnancy, from the alert it stamped when the visit was written.
 const jdbc=read("services/clinical-core/src/main/java/org/medicuria/nursing/MaternityJdbc.java");
 assert.match(jdbc,/COALESCE\(lv\.alert,false\) AS \\"lastVisitAlert\\"/);
 assert.match(jdbc,/SELECT x\.alert FROM maternity_antenatal_visits x WHERE x\.pregnancy_id=p\.pregnancy_id ORDER BY x\.visited_at DESC LIMIT 1\) lv ON true/);
 assert.match(read("contracts/openapi/medicuria-maternity-v1.json"),/lastVisitAlert is true when her latest antenatal visit was outside the hospital's limits/);
 assert.equal(latestVisit([{visitedAt:"2026-12-01T08:00:00Z",alert:true},{visitedAt:"2026-12-20T08:00:00Z",alert:false}]).alert,false,"a later normal visit ends the alert");
 assert.equal(latestVisit([]),null);
});
test("no limit of the hospital is written in the page: only the alert the service stamped is read",()=>{
 const added=page.slice(page.indexOf("const checkBaby="),page.indexOf("const savedNote="));
 assert.doesNotMatch(added,/\b(110|160|140|90)\b/);
});
test("MA11: the labour list is read again and the form closes whenever the labour is saved, whatever happened to the bed",()=>{
 // MA7 moved the bed into the service's own step: the page no longer leaves the form early with the labour saved and the bed not. The case only
 // notes what the service said about the bed and falls through to the common end, which closes the form and reads the lists again.
 const labstart=page.slice(page.indexOf('case "labstart":{'),page.indexOf('case "reading":'));
 assert.doesNotMatch(labstart.slice(labstart.indexOf('r=await post("labours"')),/\breturn\b/);
 assert.match(page,/if\(!r\.ok\)return refusal\(locale,r\);\n[^\n]*\n   setForm\(null\);await Promise\.all\(\[loadMat\(locale\)/);
});
test("MA3: the due date is worked out from the last period, and a typed due date wins",()=>{
 assert.equal(dueDateFromLastPeriod("2026-03-01"),"2026-12-06");
 assert.equal(dueDateFromLastPeriod("2026-12-28"),"2027-10-04");
 assert.equal(dueDateFromLastPeriod(""),"");
 assert.equal(dueDateFromLastPeriod("28/12/2026"),"");
 assert.equal(page.split('dueDate:v.edd||dueDateFromLastPeriod(v.lmp??"")||null').length-1,2);
 const forms=read("apps/web/components/wards-maternity/maternity-forms.ts");
 assert.match(forms,/name:"lmp",label:pick\(l,"Last period \(first day\)","Dernières règles \(premier jour\)"\),type:"date"/);
 assert.equal(forms.split("   lastPeriod,{name:\"edd\"").length-1,2);
});
