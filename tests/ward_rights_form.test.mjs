// A new ward can be used at once, and the ward rights form offers only what the service accepts (training audit, 22 December 2026, rows 5 and 5b).
import assert from "node:assert/strict";
import test from "node:test";
import {readFileSync,readdirSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const CORE="services/clinical-core/",JAVA=CORE+"src/main/java/org/medicuria/",MIG=CORE+"db/migration/";
const V1222=read(MIG+"V1222__m04_placement_without_ward_grant.sql");
const words=s=>[...s.matchAll(/"([A-Z_]+)"/g)].map(m=>m[1]).sort();

test("the form, the web server and the service accept the same ward rights, and the form starts on one of them",()=>{
 const form=read("apps/web/components/beds/WardAdminPanel.tsx");
 const service=words(read(JAVA+"facility/AdtWorkflowJdbc.java").match(/PRIVILEGES=Set\.of\(([^)]*)\)/)[1]);
 assert.deepEqual(words(form.match(/const PRIVILEGES=\[([^\]]*)\]/)[1]),service);
 assert.deepEqual(words(read("apps/web/lib/adt-commands.mjs").match(/const PRIVILEGES=new Set\(\[([^\]]*)\]/)[1]),service);
 assert.match(form,/const PRIVILEGES=\["ADMIT"/);assert.match(form,/>\(PRIVILEGES\[0\]\)/);
 for(const p of service)assert.equal(form.split("priv_"+p+":").length,3,p+" has words in English and French");
 assert.doesNotMatch(form,/payload\.(staffName|roleLabel)/,"the service refuses a staff name");
 assert.match(form,/staffName\(people,g\.staffId,lang\)/,"the list names the person from the staff register");
});
test("the rules in Java and in the newest catalogue are the same, with the same defaults",()=>{
 const java=Object.fromEntries([...read(JAVA+"workflowrules/WorkflowRule.java").matchAll(/^ [A-Z_]+\("([a-z_.]+)",(true|false)\)/gm)].map(m=>[m[1],m[2]]));
 const files=readdirSync(new URL("../"+MIG,import.meta.url)).filter(f=>/^V\d+__.*\.sql$/.test(f)&&read(MIG+f).includes("FUNCTION clinical_workflow_rule_catalogue() RETURNS"))
  .sort((a,b)=>Number(a.match(/\d+/)[0])-Number(b.match(/\d+/)[0]));
 // A file lists the whole catalogue ($c$), or, since V1500, copies the one in force and adds its own rules (UNION ALL VALUES): follow the files in order.
 let sql={};
 for(const f of files){
  const text=read(MIG+f);
  if(/clinical_workflow_rule_catalogue\(\) RETURNS[^\n]*\$c\$/.test(text)){
   sql=Object.fromEntries([...text.split("FUNCTION clinical_workflow_rule_catalogue() RETURNS")[1].split("$c$")[1].matchAll(/^\s*\('([a-z_.]+)', (true|false)\)/gm)].map(m=>[m[1],m[2]]));continue;
  }
  const added=/FROM rules_before_v\d+\s[\s\S]*?UNION ALL VALUES ([^;]*?)\) x;/.exec(text)?.[1];assert.ok(added,f+" neither lists the catalogue nor adds to it");
  const rules=[...added.matchAll(/\('([a-z._]+)', (true|false), \d+\)/g)].map(m=>[m[1],m[2]]);assert.ok(rules.length,f+" adds no rule");
  sql={...sql,...Object.fromEntries(rules)};
 }
 // Whether a patient's sex may be left out is no longer a choice (27 December 2026): the database keeps the old row, on, and the service reads it nowhere.
 assert.equal(sql["registration.sex_required"],"true");assert.ok(!("registration.sex_required" in java));delete sql["registration.sex_required"];
 assert.deepEqual(sql,java,files.at(-1));
 assert.equal(java["admission.ward_grant_required"],"false");
});
test("the service and the database ask the same question, and a revoked right still refuses",()=>{
 assert.match(read(JAVA+"facility/GatedPlacementGuard.java"),/SELECT ward_placement_allowed\(\?,\?,\?,\?,\?,\?\)/);
 assert.match(V1222,/BEFORE INSERT OR UPDATE ON bed_assignments/);
 assert.match(V1222,/NEW\.ward_grant_required := clinical_workflow_rule_on/);
 assert.match(V1222,/AND NOT EXISTS \(SELECT 1 FROM ward_staff_grants[\s\S]*?revoked_at IS NOT NULL/);
 assert.match(read(JAVA+"facility/BedOccupancyJdbc.java"),/public Placement assign\([^\n]*\{\n  need\(a,"bed:assign"\);/);
 assert.match(read(JAVA+"facility/AdtWorkflowJdbc.java"),/self_grant_refused/);
});
test("without scanners the real medicine content is used, scans stay closed and a check by hand still needs a second person",()=>{
 const ports=read(JAVA+"doseadministration/DoseAdministrationPorts.java");
 assert.match(ports,/if\(content\.isEmpty\(\)\)return ordersOnly\(orders\);/);
 assert.match(ports,/\.orElse\(NO_BEDSIDE\),new M30DoseContent\(content\.get\(\)\)\)/);
 assert.match(ports,/NO_BEDSIDE=\(a,d,p,r,m\)->Verdict\.UNKNOWN/);
 const doses=read(JAVA+"doseadministration/DoseAdministrationJdbc.java"),V1390=read(MIG+"V1390__m08_m09_doses_controlled_and_second_person.sql");
 // The second person after a check by hand is a hospital setting (V1390), on by default; the rule only adds a witness, it never takes one away.
 // The whole branch of a check by hand, line by line: since V1621 the reason may be the hospital's own, and an unknown one is refused. The question about
 // the second person follows for every accepted reason, on a line of its own, so no reason can pass it by.
 const byHand=doses.match(/\n   if\(manual\)\{[^\n]*\n([\s\S]*?)\n   \}/)[1].split("\n").map(l=>l.replace(/\s*\/\/.*$/,"").trim());
 assert.deepEqual(byHand,['if(in.scanUnavailableReason()==null)throw new SafetyRefused("scan_reason_required");',
  'if(!DoseAdministrationModel.SCAN_UNAVAILABLE.contains(in.scanUnavailableReason())&&!HospitalWords.known(c,a,"scanReasons",in.scanUnavailableReason()))throw new SafetyRefused("invalid_check");',
  "witness=witness||WorkflowRules.on(c,a,WorkflowRule.MEDICATION_MANUAL_DOSE_SECOND_PERSON);"]);
 assert.match(read(JAVA+"workflowrules/WorkflowRule.java"),/MEDICATION_MANUAL_DOSE_SECOND_PERSON\("medication\.manual_dose_second_person",true\)/);
 assert.match(V1390,/\('medication\.manual_dose_second_person', true\)/);
 assert.match(V1390,/verification_source = 'MANUAL' AND NOT NEW\.witness_required AND NEW\.manual_second_person_required IS NOT FALSE/);
 // A controlled medicine always needs one, whatever the setting says: in the service, and in the database on the check and on the dose record.
 assert.match(doses,/alertFlags\(\)\.contains\([^)]*CONTROLLED_FLAG\)/);
 const guard=name=>V1390.split("CREATE FUNCTION "+name+"()")[1].split("$guard$;")[0];
 assert.match(guard("medication_dose_checks_controlled_guard"),/IF NOT NEW\.witness_required AND medication_dose_is_controlled\(/);
 assert.match(guard("medication_dose_records_controlled_guard"),/NEW\.outcome = 'ADMINISTERED' AND NEW\.witness_id IS NULL/);
 for(const name of ["checks","records"])assert.doesNotMatch(guard("medication_dose_"+name+"_controlled_guard"),/manual_second_person|workflow_rule/);
});
