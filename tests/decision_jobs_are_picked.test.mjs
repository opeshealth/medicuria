// Who takes fourteen decisions is a pick of jobs (V1940, V1941). Source-level; the PostgreSQL rules are in
// DecisionJobsPgTest.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const J="services/operations-core/src/main/java/org/medicuria/operations/";
const picks=read(J+"api/DecisionJobs.java"),specs=read(J+"FacilitySettings.java");
const V=n=>read("services/operations-core/db/"+n);
const first="V1940__who_decides_money_and_purchases_is_a_pick_of_jobs.sql",second="V1941__nine_more_decisions_are_a_pick_of_jobs.sql";
const sql=V("migration/"+first),more=V("migration/"+second);
const register=JSON.parse(read("registers/facility-settings.d/decision-jobs.json"));
const identity=read("services/identity/db/director_stand_in_v1.sql");
const rules=[...more.matchAll(/^ {2}\('(\w+)','(M\d+)',ARRAY\[([^\]]+)\],ARRAY\[([^\]]+)\]\)/gm)].map(m=>({key:m[1],module:m[2],rights:m[3].replaceAll("'","").split(","),kinds:m[4].replaceAll("'","").split(",")}));

test("fourteen picks of jobs, shipped as today, in English and French, changed by two people",()=>{
 assert.equal(register.length,14);assert.deepEqual(rules.map(r=>r.key+r.module).sort(),register.map(s=>s.key+s.module).sort());
 for(const s of register){
  assert.equal(s.default,"BY_RIGHT");assert.equal(s.approval,"two-person");assert.deepEqual(Object.keys(s.optionLabels),s.tick);
  for(const k of ["labelEn","labelFr","helpEn","helpFr"])assert.ok(s[k],s.key+" "+k);
  for(const job of s.tick.filter(x=>x!=="BY_RIGHT"))assert.ok(picks.includes(job),job+" is accepted by the service");
  assert.ok(picks.includes('"'+s.key+'"'));
  for(const right of rules.find(r=>r.key===s.key).rights)assert.ok(picks.includes('"'+right+'"'),"service and database know "+right);
  assert.ok(specs.includes('"'+s.module+"/"+s.key+'"'),s.key+" is in TWO_PERSON_KEYS");
  assert.ok((sql+more).includes("'"+s.key+"'"));
  // every form of the service allows as many jobs as are offered
  assert.ok(s.tick.length<=7);
 }
 assert.equal((specs.match(/SettingSpec\.text\(DecisionJobs\./g)??[]).length,14);
 assert.equal((specs.match(/DecisionJobs\.refuseOwnGain\(/g)??[]).length,1);
});
test("both doors apply the picks, and the database asks again on every decision",()=>{
 assert.match(read(J+"WorkforceAdmission.java"),/DecisionJobs\.apply\([^;]*,jdbc\),jdbc\)/);
 assert.match(read(J+"billing/BillingAdmission.java"),/DecisionJobs\.apply\([^;]*,jdbc\),jdbc\)/);
 for(const r of rules.filter(r=>!sql.includes("WHEN '"+r.key+"'")))assert.match(more,new RegExp("CREATE TRIGGER decision_job_\\w+ BEFORE [^;]*decision_job_check\\('"+r.key+"'"),r.key);
 for(const t of ["m19_refunds","m19_deposit_refunds","m19_cancellation_requests","m19_correction_requests","m19_expenses","m19_expense_signatures","m19_charges","m19_coverages","m19_payment_verifications","m19_deposit_verifications","items","m21_requisition_signatures"])
  assert.match(sql,new RegExp("CREATE TRIGGER m(19|21)_decision_job\\w* BEFORE [A-Z a-z_]+ ON medicuria_operations\\."+t+"\\b"),t);
});
test("a stand-in of the picked director decides the kinds of decision the identity service knows",()=>{
 const known=[...identity.matchAll(/\(\d+,'([A-Z_]+)','/g)].map(m=>m[1]);
 for(const r of rules)for(const k of r.kinds)assert.ok(known.includes(k),k);
 assert.match(more,/'JOB_STAND_IN_'\|\|k\.kind/);
});
test("the head of the stores stays the head of the stores whatever the pick of stock requests says",()=>{
 assert.match(read(J+"OpeningStockService.java"),/DecisionJobs\.ownRight\(p, "m22:approve"\) && p\.contains\("m22:receive"\)/);
});
test("each undo drops everything its migration made",()=>{
 for(const file of [first,second]){
  const made=V("migration/"+file),undo=V("undo/U"+file.slice(1));
  for(const [,name] of made.matchAll(/CREATE FUNCTION (medicuria_operations\.\w+)\(/g))assert.ok(undo.includes("DROP FUNCTION "+name+"("),name);
  const on=(t,re)=>[...t.matchAll(re)].map(m=>m[1]+" "+m[2]).sort();
  assert.deepEqual(on(undo,/DROP TRIGGER (\w+) ON (medicuria_operations\.\w+)/g),on(made,/CREATE TRIGGER (\w+) [\s\S]*? ON (medicuria_operations\.\w+)/g));
 }
});
