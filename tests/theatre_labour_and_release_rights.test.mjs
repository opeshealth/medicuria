// Who may do what in theatre, in labour and at the mortuary (26 December 2026): the rights of the theatre jobs reach new and installed hospitals alike, a
// woman in labour and her newborn are treated first, the operating doctor runs their own case, and the director releases a body when nobody else can.
// Reads the files and calls the web proxy; needs no database, browser or running service. The database side is in M14SurgeryPgTest and MortuaryRegisterPgTest.
import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {writeAdtEncounterCommand} from "../apps/web/lib/adt-commands.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replaceAll("\r\n","\n");
const pilot=read("deploy/synthetic/init/pilot-roles.catalog").split("\n").filter(l=>/^[a-z]+\|/.test(l)).map(l=>l.split("|"));
const holds=(persona,service)=>new Set(pilot.filter(r=>r[0]===persona&&r[1]===service).flatMap(r=>r[3].split(",")));
const phone=JSON.parse(read("apps/workforce-mobile/src/medicuria/jobRights.generated.json"));
const BLOOD=["m15:read","m15:request","m15:custody_receive","m15:bedside_verify","m15:administer","m15:monitor"];
const SURGEON=["note.read","note.write","note.sign","medication:prescribe","medication:read","lab:order","lab:read","imaging:request","imaging:read","diagnosis:record","allergy:read","allergy:assess"];

test("theatre asks for blood, receives, checks and starts it; the surgeon works as every doctor; the theatre nurse records recovery",()=>{
 for(const p of ["surgeon","anaesthetist","theatrenurse"])for(const r of BLOOD)assert.ok(holds(p,"operations").has(r),p+" "+r);
 for(const r of SURGEON)assert.ok(holds("surgeon","clinical").has(r),r);
 assert.ok(holds("surgeon","content").has("m30:formulary_read"));
 assert.ok(holds("recoverynurse","operations").has("m14:recovery"));
 // The emergency release and the review of a reaction are signed by a doctor.
 assert.ok(holds("surgeon","operations").has("m15:reaction_review")&&holds("anaesthetist","operations").has("m15:reaction_review"));
 assert.ok(!holds("theatrenurse","operations").has("m15:reaction_review"));
 // The blood bank's own steps stay with the blood bank.
 for(const p of ["surgeon","anaesthetist","theatrenurse"])for(const r of ["m15:issue","m15:reserve","m15:screen_review"])assert.ok(!holds(p,"operations").has(r),p+" "+r);
 for(const j of ["jobsurgeon","jobsurgeon2"])for(const r of [...BLOOD,...SURGEON,"service:content"])assert.ok(phone[j].rights.includes(r),j+" "+r);
 for(const j of ["jobanaesthetist","jobtheatrenurse","jobtheatrenurse2"])for(const r of [...BLOOD,"m14:recovery"])assert.ok(phone[j].rights.includes(r),j+" "+r);
});
test("a job an administrator edited receives the same rights once",()=>{
 const sql=read("services/identity/db/job_roles_added_rights_v3.sql"),undo=read("services/identity/undo/U_job_roles_added_rights_v3_2026-12-26.sql");
 const rows=t=>[...t.matchAll(/\('(JOB_[A-Z_]+)',ARRAY\[([^\]]*)\]\)/g)].map(m=>[m[1],m[2]]);
 assert.deepEqual(rows(sql).map(r=>r[0]),["JOB_SURGEON","JOB_ANAESTHETIST","JOB_THEATRE_NURSE","JOB_WARD_MANAGER"]);assert.deepEqual(rows(undo),rows(sql));
 const job={JOB_SURGEON:"jobsurgeon",JOB_ANAESTHETIST:"jobanaesthetist",JOB_THEATRE_NURSE:"jobtheatrenurse",JOB_WARD_MANAGER:"jobwardmanager"};
 for(const [code,list] of rows(sql))for(const r of list.replaceAll("'","").split(","))assert.ok(phone[job[code]].rights.includes(r),code+" "+r);
 assert.match(sql,/NOT EXISTS\(SELECT 1 FROM medicuria_identity\.role_profile_versions/);
 assert.match(undo,/v\.version<s\.version ORDER BY v\.version DESC LIMIT 1\) before/,"a right the job held just before stays");
 const hash=createHash("sha256").update(sql).digest("hex");assert.ok(read("services/identity/db/MANIFEST.sha256").includes(hash+" identity owner job_roles_added_rights_v3.sql"));
 for(const f of ["deploy/synthetic/init/identity-init.sh",".github/workflows/staff-signin-ci.yml"])assert.match(read(f),/ job_roles_added_rights_v3 /,f);
});
test("a surgeon who prescribes keeps the surgeon's menu",()=>{
 const rules=JSON.parse(read("apps/web/lib/app-shell/role-nav.json")).rules;
 const menu=held=>rules.find(([,...needs])=>needs.every(n=>n[0]==="!"?!held.has(n.slice(1)):held.has(n)))?.[0];
 assert.equal(menu(new Set(["m31:create","medication:prescribe","m14:perform"])),"R20");assert.equal(menu(new Set(["m31:create","medication:prescribe"])),"R01");
});

const WEB="https://web.hospital.internal",P="11111111-1111-4111-8111-111111111111",E="22222222-2222-4222-8222-222222222222",F="33333333-3333-4333-8333-333333333333",CSRF="c".repeat(40);
async function ask(operation,inputs,capabilities){
 const sent=[];const json=b=>new Response(JSON.stringify(b),{status:200,headers:{"content-type":"application/json"}});
 const r=await writeAdtEncounterCommand(new Request(WEB+"/x",{method:"POST",body:JSON.stringify({commandId:P,expectedRevision:2,operation,inputs}),
  headers:{origin:WEB,"content-type":"application/json",cookie:"__Host-synq_ops_csrf="+CSRF,"x-synq-ops-csrf":CSRF}}),P,E,{env:ENV,
  fetcher:async(u,i)=>{if(String(u).endsWith("/facility/context"))return json({facilityId:F,revision:1});sent.push(JSON.parse(i.body));return json({revision:3,replay:false,auditDigest:"a".repeat(64)});},
  sessionResolver:async()=>({...STAFF,capabilities,bearer:"b".repeat(40),sessionExpiresAt:Date.now()+60000})});
 return {status:r.status,sent};
}
const ENV={MEDICURIA_WEB_PUBLIC_ORIGIN:WEB,MEDICURIA_TRUSTED_CELL_ORIGIN:"https://cell.hospital.internal"};
const STAFF={actorId:P,tenantId:E,facilityId:F};
test("the nurse asks for the admission of a woman in labour, and for nothing else of a visit",async()=>{
 const NURSE=["patient:view","facility:view","encounter.read","maternity:write"];
 const ok=await ask("encounter.request_admission",{reason:"In labour"},NURSE);assert.equal(ok.status,200);assert.equal(ok.sent.length,1);
 for(const [op,inputs] of [["encounter.propose_bed",{bedId:F}],["encounter.request_transfer",{destinationId:F}],["encounter.approve_admission",{}]]){
  const no=await ask(op,inputs,NURSE);assert.equal(no.status,404,op);assert.equal(no.sent.length,0,op);}
 assert.equal((await ask("encounter.request_admission",{reason:"In labour"},["patient:view","facility:view","encounter.read"])).status,404);
 // The service looks at the labour in the transaction that writes, and at the ward asked too.
 const L="services/clinical-core/src/main/java/org/medicuria/",gate=read(L+"longitudinal/LongitudinalAuthenticatedGateway.java");
 assert.match(gate,/if\(cap\.equals\("maternity:write"\)\)requireLabour\(tx,scope\);/);
 assert.match(read(L+"facility/AdtWorkflowJdbc.java"),/if\(forLabour&&!labour\.of\(c,a\.tenantId\(\),a\.facilityId\(\),patient\)\)throw new BedOccupancyJdbc\.Refused\("permission_denied"\)/);
 for(const f of ["production/ProductionCompositionRoot.java","testdeployment/SyntheticTestCompositionRoot.java"])assert.equal(read(L+f).split("PregnancyReads::inLabour").length,3,f);
});
test("an open labour and its newborn are treated first; everything else of the rule is unchanged",()=>{
 const M="services/clinical-core/db/",now=read(M+"migration/V1530__m10_m12_labour_pays_later.sql"),before=read(M+"migration/V1394__m11_m12_who_pays_later_merged_records.sql");
 const fn=s=>s.slice(s.indexOf("CREATE OR REPLACE FUNCTION patient_pays_later("),s.indexOf("$later$;\n")+9);
 const added=fn(now).split("\n").filter(l=>!fn(before).split("\n").includes(l)).join("\n");
 for(const l of fn(before).split("\n"))assert.ok(fn(now).split("\n").includes(l),l);
 assert.match(added,/l\.state = 'ACTIVE' OR ordered IS NOT NULL AND ordered >= l\.started_at AND ordered <= l\.closed_at/);
 assert.match(added,/l\.patient_id = n\.mother_patient_id AND l\.started_at <= n\.recorded_at/);assert.match(added,/emergencyPaysLaterHours/);
 assert.equal(fn(read(M+"undo/U1530__m10_m12_labour_pays_later.sql")),fn(before));
 // Billing reads the same function: it may read those columns, whichever of the two files ran last.
 const columns=/GRANT SELECT \(tenant_id,facility_id,patient_id,started_at,state,closed_at\) ON maternity_labours TO medicuria_m19_capture_reader;/;
 const capture=read("services/operations-core/db/source-authority/clinical__m19_capture.sql");
 assert.match(now,columns);assert.match(capture,columns);assert.match(capture,/ARRAY\['maternity_labours',/);
});
const setting=(file,key)=>JSON.parse(read("registers/facility-settings.d/"+file)).find(s=>s.key===key);
const OPS="services/operations-core/src/main/java/org/medicuria/operations/";
test("the doctor named as surgeon runs their own operation, as a setting that ships on",()=>{
 const s=setting("theatre-emergency.json","theatre_operating_doctor_runs_case"),java=read(OPS+"M14Service.java");
 assert.equal(s.default,1);assert.notEqual(s.labelEn,s.labelFr);
 assert.match(java,/a\.actor\(\)\.equals\(c\.get\("surgeon_id"\)\)&&setting\(a,"theatre_operating_doctor_runs_case"\)==1/);
 for(const r of ["schedule","cancel","perform"])assert.ok(java.includes('requireOnCase(a,c,"m14:'+r+'");expect('),r);
 assert.match(read("apps/web/components/surgery-and-theatre/M14Workbench.tsx"),/roleFilter="surgeon\|chirurgien\|doctor\|médecin\|medecin"/);
});
test("the director releases a body only when nobody else can, and follows the second-person setting",()=>{
 const s=setting("mortuary-registers.json","release_by_director"),java=read(OPS+"mortuary/MortuaryRegisterStore.java"),sql=read("services/operations-core/db/migration/V1650__m27_director_authorises_a_release.sql");
 assert.equal(s.default,1);assert.notEqual(s.labelEn,s.labelFr);
 assert.match(java,/if\(Boolean\.FALSE\.equals\(r\.directorDecides\(\)\)\)throw new WorkflowViolation\("mortuary_head_doctor_authorises"\)/);
 assert.match(java,/g\.actor_id<>x\.created_by AND g\.actor_id IS DISTINCT FROM x\.checked_by/);
 assert.equal(java.match(/case "RELEASE:(?:AUTHORISE|REFUSE)"->\{[^}]*second_person_required/g).length,2,"the second person is asked of the director too");
 assert.match(sql,/hospital_setting\(NEW\.cell_id,NEW\.facility_id,'M27','release_by_director',1\)=1/);
 assert.doesNotMatch(sql,/DROP CONSTRAINT/);
 const link=read("apps/web/components/drawn-support/register/connect-mortuary.ts");
 assert.match(link,/office:\{right:"gov:director",steps:\["a1","a2"\]\}/);assert.match(link,/officeDecides:r\.directorDecides===true/);
 assert.match(read("apps/web/lib/clinical/server-message.ts"),/ mortuary_head_doctor_authorises:p\("[^"]+","[^"]+"\)/);
});
