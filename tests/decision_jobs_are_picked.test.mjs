// Who decides about money given back, discounts, credit, transfers and purchases is a pick of jobs (V1940). Source-level; the PostgreSQL rules are in
// DecisionJobsPgTest.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const J="services/operations-core/src/main/java/org/medicuria/operations/";
const picks=read(J+"api/DecisionJobs.java"),specs=read(J+"FacilitySettings.java");
const sql=read("services/operations-core/db/migration/V1940__who_decides_money_and_purchases_is_a_pick_of_jobs.sql");
const undo=read("services/operations-core/db/undo/U1940__who_decides_money_and_purchases_is_a_pick_of_jobs.sql");
const register=JSON.parse(read("registers/facility-settings.d/decision-jobs.json"));
const RIGHT={money_back_decision_jobs:"m19:refund_approve",discount_decision_jobs:"m19:discount_approve",credit_decision_jobs:"m19:coverage_approve",transfer_check_jobs:"m19:payment_verify",purchase_decision_jobs:"m21:approve"};

test("five picks of jobs, shipped as today, in English and French, changed by two people",()=>{
 assert.deepEqual(register.map(s=>s.key).sort(),Object.keys(RIGHT).sort());
 for(const s of register){
  assert.equal(s.default,"BY_RIGHT");assert.equal(s.approval,"two-person");assert.deepEqual(Object.keys(s.optionLabels),s.tick);
  for(const k of ["labelEn","labelFr","helpEn","helpFr"])assert.ok(s[k],s.key+" "+k);
  for(const job of s.tick.filter(x=>x!=="BY_RIGHT"))assert.ok(picks.includes(job),job+" is accepted by the service");
  assert.ok(picks.includes('"'+s.key+'"')&&picks.includes('"'+RIGHT[s.key]+'"'));
  assert.ok(sql.includes("WHEN '"+s.key+"' THEN '"+RIGHT[s.key]+"'"),"the database knows the same right");
 }
});
test("the service offers each pick and changes it by two people",()=>{
 for(const s of register){
  assert.ok(specs.includes('"'+s.module+"/"+s.key+'"'),s.key+" is in TWO_PERSON_KEYS");
 }
 assert.equal((specs.match(/DecisionJobs\.(MONEY_BACK|DISCOUNT|CREDIT|TRANSFER|PURCHASE),/g)??[]).length,5);
 assert.equal((specs.match(/DecisionJobs\.refuseOwnGain\(/g)??[]).length,1);
});
test("both doors apply the pick, and the database asks again on every decision",()=>{
 assert.match(read(J+"WorkforceAdmission.java"),/DecisionJobs\.apply\([^;]*"M21",jdbc\)/);
 assert.match(read(J+"billing/BillingAdmission.java"),/DecisionJobs\.apply\([^;]*"M19",jdbc\)/);
 for(const t of ["m19_refunds","m19_deposit_refunds","m19_cancellation_requests","m19_correction_requests","m19_expenses","m19_expense_signatures","m19_charges","m19_coverages","m19_payment_verifications","m19_deposit_verifications","items","m21_requisition_signatures"])
  assert.match(sql,new RegExp("CREATE TRIGGER m(19|21)_decision_job\\w* BEFORE [A-Z a-z_]+ ON medicuria_operations\\."+t+"\\b"),t);
});
test("the undo drops everything the migration made",()=>{
 for(const [,name] of sql.matchAll(/CREATE FUNCTION (medicuria_operations\.\w+)\(/g))assert.ok(undo.includes("DROP FUNCTION "+name+"("),name);
 const made=[...sql.matchAll(/CREATE TRIGGER (\w+) [\s\S]*? ON (medicuria_operations\.\w+)/g)].map(m=>m[1]+" "+m[2]).sort();
 const gone=[...undo.matchAll(/DROP TRIGGER (\w+) ON (medicuria_operations\.\w+)/g)].map(m=>m[1]+" "+m[2]).sort();
 assert.deepEqual(gone,made);
});
