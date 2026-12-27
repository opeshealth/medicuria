// The office services (27 December 2026): the release of a body, a solved server incident and the backup objectives ask for a second person only while the
// hospital's setting says so. Service, database, register and screens read the same rule. Static checks; the PostgreSQL tests prove the behaviour.
import assert from "node:assert/strict";
import test from "node:test";
import {existsSync,readFileSync} from "node:fs";
const at=p=>new URL("../"+p,import.meta.url),read=p=>readFileSync(at(p),"utf8");
const OPS="services/operations-core/",REL="services/reliability-core/",RJ=REL+"src/main/java/org/medicuria/reliability/";
const entry=(file,key)=>JSON.parse(read("registers/facility-settings.d/"+file)).find(s=>s.key===key);

test("each rule ships two people and says its risk in both languages",()=>{
 for(const [file,key,module] of [["mortuary-registers.json","body_release_needs_second_person","M27"],["reliability-second-person.json","incident_check_needs_second_person","M40"],
   ["reliability-second-person.json","backup_policy_needs_second_person","M40"]]){
  const s=entry(file,key);assert.deepEqual([s?.module,s?.default,s?.min,s?.max],[module,1,0,1],key);assert.notEqual(s.labelEn,s.labelFr);
  assert.match(s.helpEn,/The risk: /,key);assert.match(s.helpFr,/Le risque : /,key);
 }
 assert.equal(entry("mortuary-registers.json","body_release_needs_second_person").approval,"two-person");
});
test("the database stamps the rule from the setting, checks the stamp, and each migration has its way back",()=>{
 for(const [dir,name,parts] of [
  [OPS,"1760__m27_body_release_by_one_person_is_a_setting",["'M27','body_release_needs_second_person',1)=0","'M27','custody_move_second_person',0)=0","decided_by<>checked_by) OR single_person_allowed"]],
  [REL,"611__m40_one_person_steps_are_settings",["person_rule('incident_check_needs_second_person')","person_rule('backup_policy_needs_second_person')","COALESCE(needed,1)=0","verified_by<>owner_id OR single_person_allowed","approved_by<>created_by OR single_person_allowed"]]]){
  const sql=read(dir+"db/migration/V"+name+".sql");
  for(const p of [...parts,"SET LOCAL lock_timeout","IF TG_OP='INSERT' THEN NEW.single_person_allowed:=false"])assert.ok(sql.includes(p),p);
  assert.doesNotMatch(sql,/DISABLE TRIGGER|NO FORCE|\bGRANT\b/);
  assert.ok(existsSync(at(dir+"db/undo/U"+name+".sql")),name);assert.match(read(dir+"db/undo/U"+name+".sql"),/RAISE EXCEPTION 'one person/);
 }
});
test("the service asks the same setting and its audit names a decision one person took alone",()=>{
 const body=read(OPS+"src/main/java/org/medicuria/operations/mortuary/MortuaryRegisterStore.java");
 assert.equal(body.match(/if\(alone&&releaseNeedsSecondPerson\(a\)\)throw new WorkflowViolation\("second_person_required"\)/g)?.length,2);
 assert.ok(body.includes('alone?act+"_ALONE":act'));
 const incident=read(RJ+"IncidentService.java"),policy=read(RJ+"PolicyService.java");
 assert.ok(incident.includes('if(alone&&!FacilitySettings.onePersonAllowed(db,"incident_check_needs_second_person"))throw'));assert.ok(incident.includes('"RESOLVE_WITHOUT_SECOND_PERSON"'));
 assert.ok(policy.includes('if(alone&&!FacilitySettings.onePersonAllowed(db,"backup_policy_needs_second_person"))throw'));assert.ok(policy.includes('"APPROVE_WITHOUT_SECOND_PERSON"'));
});
test("the phone's cashier asks the hospital's own length of a transaction number",()=>{
 const desk=read("apps/workforce-mobile/src/console/api.ts");
 assert.match(desk,/typed\.length < await shortestTransactionNumber\(\)/);assert.ok(desk.includes("x.key === 'transaction_number_min_length'"));assert.doesNotMatch(desk,/typed\.length < 6/);
});
test("the release page and the workflow map follow the setting",()=>{
 assert.match(read("apps/web/components/drawn-support/register/connect-mortuary.ts"),/const releaseMap=.*onePerson:r\.secondPersonRequired===false/);
 const step=JSON.parse(read("apps/web/lib/facility-configuration/workflows.json")).find(w=>w.id==="death").steps.find(s=>s.id==="release");
 assert.ok(step.settings.includes("body_release_needs_second_person"));assert.equal(step.fixedEn,undefined);
 assert.ok(read("docs/drawings/23-control-panel.html").includes('{"k":"body_release_needs_second_person","m":"M27"'));
});
