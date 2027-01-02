// The picks of jobs that can be left without anybody: the identity database, the services and the pages name the same ones.
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import test from "node:test";
import {picksLeftWords} from "../apps/web/lib/identity-and-access/picks-left.ts";
import {syncWorkforceGrantFeed} from "../services/identity/sync/workforce_grant_feed_sync.mjs";
const read=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8").replaceAll("\r\n","\n");
const sql=read("services/identity/db/picked_jobs_v1.sql");
const names=[...sql.matchAll(/\((\d+),'([A-Z]+)','([\w.]+)','(.+?)','(.+?)',ARRAY\[(.*?)\]/g)].map(m=>({source:m[2],key:m[3],en:m[4],fr:m[5],kinds:[...m[6].matchAll(/'([A-Z_]+)'/g)].map(x=>x[1])}));
const of=source=>names.filter(x=>x.source===source).map(x=>x.key).sort();

test("operations: the keys and the director's decisions of DecisionJobs and V1941, in the grant of the sync too",()=>{
 const java=read("services/operations-core/src/main/java/org/medicuria/operations/api/DecisionJobs.java");
 const keys=[...new Set([...java.matchAll(/="([a-z_]+_jobs)"/g)].map(m=>m[1]))].sort();
 assert.equal(keys.length,14);assert.deepEqual(of("OPERATIONS"),keys);
 const dir="services/operations-core/db/migration/",rules=read(dir+readdirSync(new URL("../"+dir,import.meta.url)).find(f=>f.startsWith("V1941__")));
 for(const x of names.filter(n=>n.source==="OPERATIONS")){
  const row=rules.split("\n").find(l=>l.includes(`('${x.key}','M`));
  assert.ok(row?.includes("ARRAY["+x.kinds.map(k=>`'${k}'`).join(",")+"])"),x.key);}
 const grant=read("services/identity/db/operations_staff_job_holders_sync_v1.sql");
 assert.deepEqual([...grant.slice(grant.indexOf("setting_key IN(")).matchAll(/'([a-z_]+_jobs)'/g)].map(m=>m[1]).sort(),keys);
});
test("pharmacy and laboratory: every pick of jobs is known, and is asked about before it is saved",()=>{
 const p="services/pharmacy-core/src/main/java/org/medicuria/pharmacy/",settings=read("apps/web/lib/facility-configuration/medicine-settings.ts");
 const picks=[...settings.matchAll(/key:"(COUNTER_SALE_[A-Z]+|OPENING_STOCK_APPROVERS)",kind:"ticks"/g)].map(m=>m[1]);
 const second=JSON.parse(read("registers/facility-settings.d/pharmacy-second-person-jobs.json"));assert.equal(second.length,5);
 picks.push(...second.map(s=>"SECOND_PERSON_JOBS_"+s.key.replace(/^m13\.secondPerson\.(\w+)Jobs$/,"$1").toUpperCase()));picks.sort();
 assert.deepEqual(of("PHARMACY"),picks);assert.deepEqual(of("LABORATORY"),["lab.validatorJobs"]);
 const config=read(p+"ConfigService.java"),propose=config.slice(config.indexOf("public Reply propose("),config.indexOf("public Reply review("));
 assert.ok(propose.indexOf("holders.refusal(")>0&&propose.indexOf("holders.refusal(")<propose.indexOf("db.command(")&&propose.indexOf("db.command(")<propose.indexOf("throw new Violation(nobody)"));
 const words=read("apps/web/lib/clinical/server-message.ts"),java=read(p+"PickedJobHolders.java");
 for(const code of ["picked_jobs_without_holder","job_holders_unavailable"])assert.ok(words.includes(` ${code}:p(`)&&java.includes(`"${code}"`),code);
});
test("audit record: the key of the register, asked before the transaction and refused inside it, by way of staff sign-in only",()=>{
 const a="services/audit-core/src/main/java/org/medicuria/auditcore/",signin="services/staff-signin/src/main/java/org/medicuria/signin/";
 const row=JSON.parse(read("registers/facility-settings.d/audit-activity-log.json")).find(s=>s.key==="m34.audit.reviewJobs");
 assert.deepEqual(of("AUDIT"),[row.key]);assert.equal(names.find(n=>n.source==="AUDIT").fr.includes("journal d’audit"),true);
 const jobs=read(a+"ReviewJobs.java"),change=jobs.slice(jobs.indexOf("public AuditStore.Reply change("));
 const at=["holders.refusal(","store.command(","throw new Problem(refused)","INSERT INTO","keep(actor,saved.get())"].map(x=>change.indexOf(x));
 assert.ok(at.every((x,i)=>x>0&&(i===0||x>at[i-1])),String(at));
 const holders=read(a+"ReviewHolders.java"),server=read(signin+"AuditPickController.java"),route="/internal/workforce/audit-reviewers";
 for(const code of ["picked_jobs_without_holder","job_holders_unavailable"])assert.ok(holders.includes(`"${code}"`),code);
 assert.ok(read(a+"AuditPlatform.java").includes("ReviewHolders.UNREAD->HttpStatus.SERVICE_UNAVAILABLE"));
 for(const text of [holders,server,read(signin+"StaffTokenGate.java"),read("contracts/openapi/medicuria-staff-signin-audit-v1.yaml")])assert.ok(text.includes(route));
 for(const f of ["audit_pick_held","note_audit_pick"])assert.ok(server.includes("medicuria_identity."+f+"(?,?,?)")&&sql.includes(`'${f}(uuid,uuid,text[])|m33_screens_runtime'`),f);
 assert.ok(!/identity_(DB|JDBC)|medicuria_identity\./i.test(holders+read("services/audit-core/src/main/resources/application.yml")),"audit-core has no login there");
});
test("the warning names the decisions in both languages, and an unread answer is never taken for nothing",()=>{
 const r={ok:true,status:200,data:{leftWithout:[{key:"a",name_en:"Discounts",name_fr:"Remises"}]}};
 assert.match(picksLeftWords(r,false),/Discounts.*You can go on/);assert.match(picksLeftWords(r,true),/Remises.*Vous pouvez continuer/);
 assert.equal(picksLeftWords({ok:true,status:200,data:{leftWithout:[]}},false),null);
 assert.match(picksLeftWords({ok:false,status:503,code:"unavailable"},false),/could not be checked/);
});
test("every form that ends a job or an account shows it, and no button waits for it",()=>{
 const hr="apps/web/components/hr/people/",admin="apps/web/components/identity-and-access/admin-it/";
 assert.equal(read(hr+"RemoveStaffRecord.tsx").split("<PicksLeft ").length,3);
 assert.ok(read(hr+"Leaving.tsx").includes('picksLeft("staff",number,fr)'));assert.ok(read(hr+"StaffFile.tsx").includes('picksLeft("staff",idOf(s)'));
 assert.ok(read(admin+"StaffAccounts.tsx").includes('<PicksLeft kind="job"'));assert.ok(read(admin+"FormDialog.tsx").includes("wire?.endsAccount"));
 assert.ok(read("apps/web/components/facility-configuration/SettingsRegister.tsx").includes("t.holdersUnchecked"));
});
test("the sync copies the picks of operations; a text that lost its form counts as by right",async()=>{
 const cell="11111111-1111-4111-8111-111111111111",fac="22222222-2222-4222-8222-222222222222";let noted;
 const feedClient={query:async(q,a)=>{
  if(q.includes("note_picked_jobs($1"))noted=JSON.parse(a[2]);
  return {rows:q.includes("IS NOT NULL AS known")?[{known:q.includes("note_picked_jobs")}]:q.includes("workforce_grants_feed")?[{cell_id:cell,facility_id:fac,actor_id:cell,grant_revision:"1",permissions:[],active:true}]:[]};}};
 const writerClient={query:async q=>({rows:q.includes("facility_settings")?[{setting_key:"discount_decision_jobs",jobs:"JOB_CASHIER,JOB_NURSE"},{setting_key:"transfer_check_jobs",jobs:"what?"}]
  :q.includes("AS applied")?[{applied:true}]:q.includes("AS changed")?[{changed:0}]:q===undefined||/conflict|count\(/i.test(q)?[{n:0}]:[]})};
 await syncWorkforceGrantFeed({feedClient,writerClient,cells:[cell]});
 assert.deepEqual(noted,{discount_decision_jobs:["JOB_CASHIER","JOB_NURSE"],transfer_check_jobs:["BY_RIGHT"]});
});
test("the identity file is in every list that applies it",()=>{
 for(const f of ["deploy/synthetic/init/identity-init.sh",".github/workflows/staff-signin-ci.yml","services/identity/db/restore-order.txt","services/identity/db/MANIFEST.sha256","registers/release-files.txt"])
  assert.ok(read(f).includes("picked_jobs_v1"),f);
 const java="services/staff-signin/src/main/java/org/medicuria/signin/";
 assert.ok(read(java+"StaffNoticeSender.java").includes('"PICKS_EMPTY"')&&sql.includes("'PICKS_EMPTY'"));
});
test("what waits for an approver follows the pick: both admissions apply it, and no message is addressed by the right alone",()=>{
 const O="services/operations-core/src/main/java/org/medicuria/operations/",src=p=>readFileSync(new URL("../"+O+p,import.meta.url),"utf8");
 for(const p of ["WorkforceAdmission.java","billing/BillingAdmission.java"])assert.match(src(p),/DecisionJobs\.apply\(/,p);
 assert.match(src("ApprovalsInbox.java"),/a\.permissions\(\)\.contains\("m21:approve"\)/);assert.match(src("billing/M19ApprovalsSource.java"),/Set<String> p=a\.permissions\(\)/);
 const rights=[...new Set([...src("api/DecisionJobs.java").matchAll(/rule\([A-Z_]+,"m\d\d:",List\.of\([^)]*\),List\.of\(([^)]*)\)/g)].flatMap(m=>[...m[1].matchAll(/"([^"]+)"/g)].map(x=>x[1])))];
 assert.ok(rights.length>=14,String(rights.length));
 // A list of people read from the rights table would still name somebody the hospital did not pick. The head of the stores is told by two rights on purpose.
 const files=readdirSync(new URL("../"+O,import.meta.url),{recursive:true}).filter(f=>f.endsWith(".java"));
 for(const f of files){const t=src(f.replaceAll("\\","/"));for(const r of rights)assert.ok(!new RegExp(`'${r}'\\s*=\\s*ANY|onShift(?:OrAll)?\\([^;]*"${r}"`).test(t),f+" "+r);}
});
