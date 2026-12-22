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
 const last=readdirSync(new URL("../"+MIG,import.meta.url)).filter(f=>/^V\d+__.*\.sql$/.test(f)&&read(MIG+f).includes("FUNCTION clinical_workflow_rule_catalogue() RETURNS"))
  .sort((a,b)=>Number(a.match(/\d+/)[0])-Number(b.match(/\d+/)[0])).at(-1);
 const sql=Object.fromEntries([...read(MIG+last).split("$c$")[1].matchAll(/^\s*\('([a-z_.]+)', (true|false)\)/gm)].map(m=>[m[1],m[2]]));
 assert.deepEqual(sql,java,last);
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
 assert.match(read(JAVA+"doseadministration/DoseAdministrationJdbc.java"),/scan_reason_required"\);\n    witness=true;/);
});
