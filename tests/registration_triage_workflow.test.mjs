/** Repairs of the registration and triage reviews (22 December 2026): ages, NEWS2, critical limits, glucose units, arrivals and settings. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {ageInMonths,glucoseToMmol,judgeVitals,usualRange} from "../apps/web/lib/triage/vital-range.mjs";
import {newsApplies,triageNews} from "../apps/web/lib/triage-news.mjs";
import {limitsForAge,outsideLimits} from "../apps/web/lib/triage/limit-reminder.mjs";
import {sameComing,withoutQueued} from "../apps/web/lib/triage/waiting-arrivals.mjs";
import {parsePolicyProposal} from "../apps/web/lib/observation-governance.mjs";
import {ARRIVAL_MODES} from "../apps/web/lib/triage-emergency-intake.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const J="services/clinical-core/src/main/java/org/medicuria/";

test("the age in months comes from the birth date, else from the years",()=>{
 const now=new Date("2026-12-23T10:00:00Z");
 assert.equal(ageInMonths({dob:"2026-12-01"},now),0);assert.equal(ageInMonths({dob:"2026-10-24"},now),1);assert.equal(ageInMonths({dob:"2024-12-23"},now),24);
 assert.equal(ageInMonths({age:3},now),36);assert.equal(ageInMonths({},now),null);assert.equal(ageInMonths({dob:"2027-01-01"},now),null);
});
test("a newborn's pulse and pressure are not judged by a child's range, and fast breathing follows the age",()=>{
 assert.deepEqual(judgeVitals({hr:"140",rr:"45",sys:"70"},0),{outside:[],unset:["sys","hr"]});
 assert.deepEqual(judgeVitals({rr:"60"},1).outside,["rr"]);assert.deepEqual(judgeVitals({rr:"50"},6).outside,["rr"]);assert.deepEqual(judgeVitals({rr:"49"},6).outside,[]);
 assert.deepEqual(judgeVitals({rr:"40"},30).outside,["rr"]);
 assert.deepEqual(usualRange("hr",60),[70,120]);assert.deepEqual(usualRange("hr",null),[60,100],"as drawn when the age is not recorded");
 assert.deepEqual(judgeVitals({hr:"140"},0,["HR:0:3:100:130"]),{outside:["hr"],unset:[]},"the hospital's own range comes first");
});
test("NEWS2 gives no score under 16 or in pregnancy",()=>{
 const rows=[{code:"RESPIRATORY_RATE",value:"30"}];
 assert.equal(triageNews(rows,{age:3}),null);assert.equal(triageNews(rows,{age:30,pregnant:true}),null);assert.equal(newsApplies({age:null}),true);
 assert.equal(triageNews(rows,{age:16}).response,"urgent");
});
test("a critical limit entered for an age counts for that age only",()=>{
 const limits=[{code:"HEART_RATE",unit:"/min",lower:"1",upper:"2"},{code:"HEART_RATE",unit:"/min",lower:"3",upper:"9",ageFromMonths:0,ageToMonths:12}];
 assert.equal(limitsForAge(limits,3)[0].upper,"9");assert.equal(limitsForAge(limits,40)[0].upper,"2");assert.equal(limitsForAge(limits,null)[0].upper,"2");
 assert.equal(limitsForAge([limits[1]],40).length,0);assert.equal(limitsForAge([limits[1]],null).length,1,"unknown age: looked at, not missed");
 assert.equal(outsideLimits([{code:"SPO2",unit:"%",lower:"90",upper:null}],[{code:"SPO2_ON_OXYGEN",unit:"%",value:"80"}]).length,1);
 const p={commandId:"3f2a6c1e-8b4d-4e2f-9a1b-0c2d3e4f5a6b",kind:"CRITICAL",code:"X",unit:"u",sourceRef:"Local guideline",lower:"1"};
 assert.ok(parsePolicyProposal({...p,ageFromMonths:0,ageToMonths:12}));
 for(const bad of [{ageFromMonths:0},{ageFromMonths:12,ageToMonths:12},{kind:"PLAUSIBILITY",ageFromMonths:0,ageToMonths:12}])assert.equal(parsePolicyProposal({...p,...bad}),null);
});
test("glucose is stored in mmol/L whatever the meter shows",()=>{
 assert.equal(glucoseToMmol("1","G_L"),"5.55");assert.equal(glucoseToMmol("100","MG_DL"),"5.55");assert.equal(glucoseToMmol("0,9","G_L"),"5");assert.equal(glucoseToMmol("5.5","MMOL_L"),"5.5");assert.equal(glucoseToMmol("","G_L"),"");
});
test("a case left open from an earlier visit is not taken for today's",()=>{
 const w={caseId:"a",patientId:"p",arrivedAt:"2026-12-23T08:00:00Z"};
 assert.equal(sameComing({caseId:"b",arrivedAt:"2026-12-20T08:00:00Z"},w),false);
 assert.equal(sameComing({caseId:"b",arrivedAt:"2026-12-23T07:50:00Z"},w),true,"an emergency is taken in first and registered after");
 assert.equal(sameComing({caseId:"a",arrivedAt:"2026-12-01T08:00:00Z"},w),true);
 assert.equal(withoutQueued([w],[{patientId:"p",caseId:"b",arrivedAt:"2026-12-20T08:00:00Z"}]).length,1);
});
test("the arrival modes are the same on the screen, in the web service and in the clinical service",()=>{
 const java=read(J+"triage/TriageIntakeService.java").match(/ARRIVAL_CHANNELS=Set\.of\(([^)]*)\)/)[1].match(/[A-Z_]+/g);
 assert.deepEqual([...java].sort(),[...ARRIVAL_MODES].sort());assert.ok(java.includes("POLICE"));
});
test("every added setting is registered with the name and the default of the service",()=>{
 const java=read(J+"triage/ArrivalOption.java"),list=JSON.parse(read("registers/facility-settings.d/registration-triage-workflow.json"));
 assert.equal(list.length,5);
 for(const s of list)assert.ok(java.includes(s.web.write.fixed.setting+'("'+s.web.valuePath+'"'),s.key);
});
test("the relay knows each message it is given, and the database lets the service write them",()=>{
 const relay=read(J+"triage/TriageEscalationRelay.java"),grants=read("services/clinical-core/db/runtime-authority/R1237__m01_m03_registration_and_triage_repairs_runtime_scope.sql");
 for(const type of ["triage.critical.signed","triage.emergency.arrived"]){assert.ok(relay.includes('"'+type+'"'));assert.ok(grants.includes("'"+type+"'"));}
});
test("brought in dead is the same outcome everywhere",()=>{
 for(const f of [J+"triage/EmergencyCaseEvents.java",J+"triage/TriageOutcomeClosure.java","services/clinical-core/db/migration/V1237__m01_m03_registration_and_triage_repairs.sql","apps/web/components/dashboards/triage/emergency/ed-events.ts","apps/web/components/dashboards/triage/emergency/ed-forms.ts","contracts/openapi/medicuria-m03-emergency-case-events-v1.yaml"])assert.ok(read(f).includes("DEAD_ON_ARRIVAL"),f);
});
