/** M33 job assignments (docs/specs/SPEC-job-roles.md): person + job + department, two administrators, rebuilt grant. Real disposable PostgreSQL. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
if(process.env.MEDICURIA_POSTGRES_INTEGRATION!=="1")throw Error("Requires disposable PostgreSQL integration DB");
const env={...process.env,PGHOST:process.env.PGHOST||"127.0.0.1",PGPORT:process.env.PGPORT||"5432",
 PGUSER:process.env.PGUSER||"postgres",PGPASSWORD:process.env.PGPASSWORD||"test-only-never-use-production",
 PGDATABASE:process.env.PGDATABASE||"medicuria_oidc_test"};
const PSQL=process.env.PSQL_BIN||"psql";
const run=(sql,{fail=false}={})=>{
 const o=spawnSync(PSQL,["-X","-A","-t","-q","-v","ON_ERROR_STOP=1"],{input:sql,encoding:"utf8",env,timeout:30000});
 if(fail){assert.notEqual(o.status,0,"must fail: "+sql);return o.stderr;}
 assert.equal(o.status,0,(o.stderr||o.error?.message)+"\n"+sql);
 return o.stdout.split(String.fromCharCode(13)).join("").trim();
};
const last=s=>s.split("\n").pop();
const file=n=>"SET ROLE medicuria_identity_admin_owner;\n"+readFileSync(new URL("../services/identity/db/"+n+".sql",import.meta.url),"utf8");
const cell=randomUUID(),fac=randomUUID(),otherFac=randomUUID();
const maker=randomUUID(),checker=randomUUID(),nurse=randomUUID(),clerk=randomUUID();
const scope=(f=fac)=>`SET ROLE medicuria_identity_admin_runtime;SELECT set_config('medicuria.cell','${cell}',false),set_config('medicuria.facility','${f}',false);\n`;
const owner=`SET ROLE medicuria_identity_admin_owner;SELECT set_config('medicuria.cell','${cell}',false),set_config('medicuria.facility','${fac}',false);\n`;
const propose=(id,actor,code,{head=false,by=maker,from="now()-interval '1 minute'",until="now()+interval '30 days'",dept="'general-ward'"}={})=>
 `SELECT medicuria_identity.propose_assignment('${id}','${cell}','${fac}','${actor}','${code}',${dept},NULL,${head},${from},${until},'${by}');`;
const decide=(id,ok=true,by=checker)=>`SELECT medicuria_identity.decide_assignment('${id}','${by}',${ok});`;
const grant=a=>last(run(owner+`SELECT COALESCE((SELECT active::text||'|'||array_to_string(permissions,',') FROM medicuria_identity.workforce_grants WHERE actor_id='${a}'),'none');`));
const effective=(a,p)=>last(run(scope()+`SELECT medicuria_identity.grant_effective('${cell}','${fac}','${a}','${p}',clock_timestamp());`));
const a1=randomUUID(),a2=randomUUID(),a3=randomUUID();

test("setup: applied twice as the owner; forced row security; nothing seeded",()=>{
 run(`DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_admin_owner') THEN CREATE ROLE medicuria_identity_admin_owner NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_admin_runtime') THEN CREATE ROLE medicuria_identity_admin_runtime NOLOGIN NOINHERIT NOBYPASSRLS; END IF;
 END $$;
 CREATE SCHEMA IF NOT EXISTS medicuria_identity; ALTER SCHEMA medicuria_identity OWNER TO medicuria_identity_admin_owner;`);
 for(const n of ["workforce_grant_admin_v1","workforce_grant_revocation_reason_v1","hospital_role_profiles_v1","hospital_role_profiles_v2","job_roles_v1","job_roles_v1","job_rights_second_person_v1","job_rights_second_person_v1"])run(file(n));
 assert.equal(run(`SELECT count(*) FROM pg_class WHERE relnamespace='medicuria_identity'::regnamespace AND relname IN('staff_assignments','job_head_permissions','job_conflicts') AND relrowsecurity AND relforcerowsecurity`),"3");
 assert.equal(run("SELECT count(*) FROM medicuria_identity.staff_assignments"),"0");
 run(owner+`INSERT INTO medicuria_identity.admin_authorities VALUES
   ('${cell}','${fac}','${maker}',true,false,true,true,now()+interval '1 day'),('${cell}','${fac}','${checker}',false,true,true,true,now()+interval '1 day');`);
 run(scope()+`SELECT medicuria_identity.install_standard_role_profiles('${cell}','${fac}','${checker}');`);
 run(scope()+`SELECT medicuria_identity.save_job_conflict('${cell}','${fac}','${checker}','STORES_CLERK','STORES_APPROVER',true);`);
});
test("the runtime role cannot write the tables directly and sees nothing outside its facility",()=>{
 assert.match(run(scope()+`INSERT INTO medicuria_identity.staff_assignments(assignment_id,cell_id,facility_id,actor_id,profile_code,department,starts_at,ends_at,requested_by) VALUES(gen_random_uuid(),'${cell}','${fac}','${nurse}','DOCTOR','x-ward',now(),now()+interval '1 day','${maker}');`,{fail:true}),/permission denied/);
 assert.match(run(scope(otherFac)+propose(randomUUID(),nurse,"NURSE_MEDICATION"),{fail:true}),/SCOPE_DENIED/);
});
test("proposing: authority, never for oneself, known job, sensible dates, same request twice is one request",()=>{
 assert.match(run(scope()+propose(randomUUID(),nurse,"NURSE_MEDICATION",{by:checker}),{fail:true}),/AUTHORITY_DENIED:REQUEST/);
 assert.match(run(scope()+propose(randomUUID(),maker,"NURSE_MEDICATION"),{fail:true}),/SELF_GRANT_FORBIDDEN/);
 assert.match(run(scope()+propose(randomUUID(),nurse,"NO_SUCH_JOB"),{fail:true}),/JOB_NOT_FOUND/);
 assert.match(run(scope()+propose(randomUUID(),nurse,"NURSE_MEDICATION",{until:"now()-interval '1 hour'",from:"now()-interval '2 hours'"}),{fail:true}),/ASSIGNMENT_IN_THE_PAST/);
 const fixed={from:`'${new Date(Date.now()-60000).toISOString()}'`,until:`'${new Date(Date.now()+30*864e5).toISOString()}'`};
 run(scope()+propose(a1,nurse,"NURSE_MEDICATION",fixed));run(scope()+propose(a1,nurse,"NURSE_MEDICATION",fixed));
 assert.match(run(scope()+propose(a1,nurse,"DOCTOR",fixed),{fail:true}),/IDEMPOTENCY_CONFLICT/);
 assert.equal(grant(nurse),"none","a proposal alone gives nothing");
});
test("approval needs a second administrator who is not the person; it gives exactly the job's permissions",()=>{
 assert.match(run(scope()+decide(a1,true,maker),{fail:true}),/AUTHORITY_DENIED:APPROVE|MAKER_CHECKER_VIOLATION/);
 run(scope()+decide(a1));run(scope()+decide(a1)); // same decision again is harmless
 const g=grant(nurse);assert.match(g,/^true\|/);
 const want=last(run(owner+`SELECT array_to_string(ARRAY(SELECT unnest(permissions) FROM medicuria_identity.role_profiles WHERE profile_code='NURSE_MEDICATION' ORDER BY 1),',');`));
 assert.equal(g.split("|")[1],want);
 assert.equal(effective(nurse,"medication:administer"),"t");assert.equal(effective(nurse,"lab:verify"),"f");
 assert.match(run(scope()+decide(a1,false),{fail:true}),/INVALID_TRANSITION/);
});
test("another hospital sees neither the job nor what it gives",()=>{
 const other=randomUUID(),elsewhere=`SET ROLE medicuria_identity_admin_runtime;SELECT set_config('medicuria.cell','${other}',false),set_config('medicuria.facility','${fac}',false);\n`;
 for(const tab of ["staff_assignments","workforce_grants","role_profiles"]){
  const rows=where=>last(run(where+`SELECT count(*) FROM medicuria_identity.${tab};`));
  assert.notEqual(rows(scope()),"0",tab+" has rows here");
  assert.equal(rows(elsewhere),"0",tab+" in another cell");
  if(tab!=="workforce_grants")assert.equal(rows(scope(otherFac)),"0",tab+" in another facility of the cell");
 }
});
test("a second job adds its permissions; a refused combination cannot be proposed",()=>{
 run(scope()+propose(a2,nurse,"DOCTOR"));run(scope()+decide(a2));
 assert.equal(effective(nurse,"note.write"),"t");assert.equal(effective(nurse,"medication:administer"),"t");
 const c1=randomUUID();
 run(scope()+propose(c1,clerk,"STORES_CLERK",{dept:"'stores'"}));run(scope()+decide(c1));
 assert.match(run(scope()+propose(randomUUID(),clerk,"STORES_APPROVER",{dept:"'stores'"}),{fail:true}),/JOB_CONFLICT:STORES_CLERK/);
 assert.equal(effective(clerk,"m22:approve"),"f");
});
test("the department head tick adds only the head permissions set for that job",()=>{
 run(scope()+`SELECT medicuria_identity.save_job_head_permissions('${cell}','${fac}','${checker}','NURSE_MEDICATION',ARRAY['lab:critical_ack']);`);
 assert.match(run(scope()+`SELECT medicuria_identity.save_job_head_permissions('${cell}','${fac}','${checker}','NURSE_MEDICATION',ARRAY['not:a_permission']);`,{fail:true}),/UNKNOWN_PERMISSION/);
 const other=randomUUID(),h=randomUUID(),n=randomUUID();
 run(scope()+propose(n,other,"NURSE_MEDICATION"));run(scope()+decide(n));
 assert.equal(effective(other,"lab:critical_ack"),"f","no tick, no head permission");
 const head=randomUUID();
 run(scope()+propose(h,head,"NURSE_MEDICATION",{head:true}));run(scope()+decide(h));
 assert.equal(effective(head,"lab:critical_ack"),"t");
});
test("ending an assignment removes its permissions at once; ending the last one switches the grant off",()=>{
 run(scope()+`SELECT medicuria_identity.end_assignment('${a2}','${cell}','${fac}','${maker}');`);
 assert.equal(effective(nurse,"note.write"),"f");assert.equal(effective(nurse,"medication:administer"),"t");
 run(scope()+`SELECT medicuria_identity.end_assignment('${a1}','${cell}','${fac}','${maker}');`);
 assert.match(grant(nurse),/^false\|/);assert.equal(effective(nurse,"medication:administer"),"f");
 assert.match(run(owner+`DELETE FROM medicuria_identity.staff_assignments WHERE assignment_id='${a1}';`,{fail:true}),/./,"history cannot be deleted");
});
test("an assignment that has run out stops giving access, and nobody can end or refresh their own",()=>{
 const p=randomUUID();
 run(scope()+propose(a3,p,"DOCTOR",{until:"now()+interval '2 seconds'"}));run(scope()+decide(a3));
 assert.equal(effective(p,"note.write"),"t");
 run("SELECT pg_sleep(2.2);");
 assert.equal(effective(p,"note.write"),"f","the grant's own end time closes it without anyone acting");
 run(scope()+`SELECT medicuria_identity.refresh_assignment_grant('${cell}','${fac}','${p}','${checker}');`);
 assert.match(grant(p),/^false\|/);
 const s=randomUUID();
 run(owner+`INSERT INTO medicuria_identity.admin_authorities VALUES('${cell}','${fac}','${p}',true,true,true,true,now()+interval '1 day');`);
 run(scope()+propose(s,p,"DOCTOR"));run(scope()+decide(s));
 assert.match(run(scope()+`SELECT medicuria_identity.end_assignment('${s}','${cell}','${fac}','${p}');`,{fail:true}),/SELF_GRANT_FORBIDDEN/);
 assert.match(run(scope()+`SELECT medicuria_identity.refresh_assignment_grant('${cell}','${fac}','${p}','${p}');`,{fail:true}),/SELF_GRANT_FORBIDDEN/);
});
test("whoever holds a job, or is proposed for it, can take rights away from it but not add one",()=>{
 const boss=randomUUID(),mine=randomUUID(),wait=randomUUID();
 run(owner+`INSERT INTO medicuria_identity.admin_authorities VALUES('${cell}','${fac}','${boss}',true,true,true,true,now()+interval '1 day');`);
 const save=(by,code,perms,{active=true,expected}={})=>scope()+`SELECT medicuria_identity.save_role_profile('${cell}','${fac}','${by}','${code}',
  ${expected??`(SELECT version FROM medicuria_identity.role_profiles WHERE profile_code='${code}')`},'CLINICAL','Job ${code}','Poste ${code}',ARRAY['clinical'],string_to_array('${perms}',','),${active});`;
 const heads=(by,code,perms)=>scope()+`SELECT medicuria_identity.save_job_head_permissions('${cell}','${fac}','${by}','${code}',string_to_array('${perms}',','));`;
 run(save(checker,"JOB_OWN","patient:read,lab:read",{expected:0}));
 run(save(boss,"JOB_OWN","patient:read,lab:read,facility:view")); // not their job yet
 run(scope()+propose(mine,boss,"JOB_OWN"));
 assert.match(run(save(boss,"JOB_OWN","patient:read,lab:read,facility:view,lab:verify"),{fail:true}),/OWN_JOB_RIGHT_FORBIDDEN/,"already while the assignment waits");
 run(scope()+decide(mine));
 assert.match(run(save(boss,"JOB_OWN","patient:read,lab:read,facility:view,lab:verify"),{fail:true}),/OWN_JOB_RIGHT_FORBIDDEN/);
 assert.match(run(save(boss,"JOB_OWN","patient:read,lab:verify"),{fail:true}),/OWN_JOB_RIGHT_FORBIDDEN/,"one right exchanged for another");
 assert.match(run(heads(boss,"JOB_OWN","lab:verify"),{fail:true}),/OWN_JOB_RIGHT_FORBIDDEN/);
 run(save(boss,"JOB_OWN","patient:read,lab:read"));
 assert.match(run(save(boss,"JOB_OWN","patient:read,lab:read,facility:view"),{fail:true}),/OWN_JOB_RIGHT_FORBIDDEN/,"nor one they took away");
 run(save(boss,"JOB_OWN","patient:read,lab:read",{active:false}));
 assert.match(run(save(boss,"JOB_OWN","patient:read,lab:read"),{fail:true}),/OWN_JOB_RIGHT_FORBIDDEN/,"switching it on again");
 // another administrator does all of it
 run(save(checker,"JOB_OWN","patient:read,lab:read,lab:verify"));run(heads(checker,"JOB_OWN","lab:critical_ack,lab:amend"));
 run(heads(boss,"JOB_OWN","lab:critical_ack"));
 // a copy of the job gives nothing, and nobody takes it, or decides it, for themselves
 run(save(boss,"JOB_COPY","patient:read,lab:read,lab:verify,lab:release",{expected:0}));
 assert.equal(effective(boss,"lab:release"),"f");
 assert.match(run(scope()+propose(randomUUID(),boss,"JOB_COPY",{by:boss}),{fail:true}),/SELF_GRANT_FORBIDDEN/);
 run(scope()+propose(wait,boss,"JOB_COPY"));
 assert.match(run(scope()+decide(wait,true,boss),{fail:true}),/MAKER_CHECKER_VIOLATION/);
 assert.match(run(scope()+`SELECT medicuria_identity.submit_grant_request('${randomUUID()}','${cell}','${fac}','${boss}',ARRAY['lab:release'],now(),now()+interval '1 hour',now()+interval '1 hour','${boss}');`,{fail:true}),/SELF_GRANT_FORBIDDEN/);
});
test("every step is in the audit chain",()=>{
 const kinds=run(owner+`SELECT kind||':'||count(*) FROM medicuria_identity.admin_audit WHERE request_id IN('${a1}','${a2}') GROUP BY kind ORDER BY kind;`).split("\n").filter(x=>/^GRANT_/.test(x)).join(",");
 assert.equal(kinds,"GRANT_APPROVED:2,GRANT_REQUESTED:2,GRANT_REVOKED:2");
});
