// A critical limit works the same at triage and on the ward, and the settings page offers only codes and units the forms record.
// The database side is in ObservationGovernancePgIntegrationTest.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {MEASUREMENT_CHOICES,unitsOf} from "../apps/web/lib/observations/measurement-choices.mjs";
import {VITAL_CODES} from "../apps/web/lib/nursing/carry-out.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const java="services/clinical-core/src/main/java/org/medicuria/";

test("triage and ward ask the same rule whether a limit is meant for a reading",()=>{
 const ward=read(java+"observation/ObservationGovernanceJdbc.java");
 const active=ward.slice(ward.indexOf("public List<ActivePolicy> active(UUID tenant,UUID facility,String code"),ward.indexOf("// ---",ward.indexOf("public List<ActivePolicy> active(")));
 assert.match(active,/observation_code=\? OR policy_kind='CRITICAL'/);assert.match(active,/CriticalLimits\.judges\(/);
 assert.match(read(java+"triage/TriageEscalationRelay.java"),/CriticalLimits\.judges\(/);
});
test("every measurement on the list has both names and a unit, and no limit",()=>{
 for(const c of MEASUREMENT_CHOICES){
  assert.ok(c.en&&c.fr&&c.units.length,c.code);assert.deepEqual(Object.keys(c).sort(),["code","en","fr","units"]);
 }
 assert.equal(new Set(MEASUREMENT_CHOICES.map(c=>c.code)).size,MEASUREMENT_CHOICES.length);
 assert.deepEqual(unitsOf("SPO2"),["%"]);assert.deepEqual(unitsOf("NO_SUCH_CODE"),[]);
});
test("the numbers the triage, vital signs and ward round forms record are on the list with their unit",()=>{
 const has=(code,unit,where)=>assert.ok(unitsOf(code).includes(unit),where+" "+code+" "+unit);
 for(const v of VITAL_CODES)has(v.code,v.unit,"vital signs");
 for(const [,unit,code] of read("apps/web/components/nursing/ward-round.mjs").matchAll(/type:"number",unit:"([^"]+)",code:"([A-Z0-9_]+)"/g))has(code,unit,"ward round");
 for(const [,code,unit] of read("apps/web/components/observations/ObservationCapture.tsx").matchAll(/\["([A-Z0-9_]+)","([^"]+)","[^"]+","[^"]+"\]/g))has(code,unit,"vital signs page");
});
test("the settings page chooses code and unit from the list",()=>{
 const page=read("apps/web/components/observations/ObservationGovernance.tsx"),form=page.slice(page.indexOf("aria-label={x.propose}"));
 assert.match(form,/<label>\{x\.code\}<select /);assert.match(form,/<label>\{x\.unit\}<select /);assert.doesNotMatch(form,/<label>\{x\.(?:code|unit)\}<input/);
 assert.match(page,/choose:"Choose"/);assert.match(page,/choose:"Choisir"/);
});
