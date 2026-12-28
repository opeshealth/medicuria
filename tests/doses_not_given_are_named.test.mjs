// 27 December 2026 (walk of the demo, nurse): a refused dose showed "Time given", and Reports > Medicines said "No dose recorded on this day"
// although three doses were refused.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {notGivenCounts} from "../apps/web/lib/dashboards/nurse-day.mjs";
const web=f=>readFileSync(new URL("../apps/web/components/"+f,import.meta.url),"utf8");

test("refused, missed and held doses are counted as what they are; given doses are never among them",()=>{
 assert.deepEqual(notGivenCounts({REFUSED:3}),[["REFUSED",3]]);
 assert.deepEqual(notGivenCounts({HELD:1,ADMINISTERED:4,OMITTED:2,REFUSED:0}),[["OMITTED",2],["HELD",1]]);
 for(const none of [{},{ADMINISTERED:2},null,undefined])assert.deepEqual(notGivenCounts(none),[]);
});
test("the report says that none was given, and how many were refused, missed or held, in both languages",()=>{
 const src=web("dashboards/nurse/NurseReportsExtras.tsx");
 assert.ok(src.includes("empty={notGiven.length?d.noneGiven:d.noDoses}"));
 for(const words of ['noneGiven:"No dose given on this day."','OMITTED:"Missed"','noneGiven:"Aucune dose donnée ce jour."','OMITTED:"Manquées"'])assert.ok(src.includes(words),words);
 assert.ok(src.includes("{value:doses.given,"),"the count of given doses stays the service's own");
 assert.ok(web("dashboards/nurse/NurseDashboard.tsx").includes("notGiven={dayFigures.notGiven}"));
});
test("the printed shift report names the doses refused, missed or held, in both languages",()=>{
 const src=web("dashboards/nurse/NurseReportsExtras.tsx");
 for(const words of ['REFUSED:"Doses refused",OMITTED:"Doses missed",HELD:"Doses held"','REFUSED:"Doses refusées",OMITTED:"Doses manquées",HELD:"Doses suspendues"',"doses.notGiven.map(([k,v])=>({figure:k,value:v}))"])assert.ok(src.includes(words),words);
 assert.match(web("dashboards/nurse/NurseDashboard.tsx"),/<ShiftReportActions[\s\S]{0,700}\.\.\.dayFigures\.notGivenRows,/);
});
test("only a dose that was given has a time given",()=>{
 assert.ok(web("nursing/NurseMedicationRound.tsx").includes('t(out==="ADMINISTERED"?"time":"timeNotGiven")'));
 const words=web("nursing/nurse-medication-round-i18n.ts");
 assert.ok(words.includes('timeNotGiven:"Time recorded"'));assert.ok(words.includes('timeNotGiven:"Heure de l’enregistrement"'));
});
