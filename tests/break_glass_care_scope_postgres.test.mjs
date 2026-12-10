/** M33 emergency access: which patients an active grant opens for the clinical service. Real disposable PostgreSQL. */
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
const PERM="clinical:emergency-patient-access";
const cell=randomUUID(),fac=randomUUID(),otherFac=randomUUID();
const doctor=randomUUID(),doctor2=randomUUID(),doctor3=randomUUID(),reviewer=randomUUID();
const patientA=randomUUID(),patientB=randomUUID();
const file=n=>readFileSync(new URL("../services/identity/db/"+n,import.meta.url),"utf8");
const owner=`SET ROLE medicuria_identity_bg_owner;SELECT set_config('medicuria.cell','${cell}',false);`;
const bg=(f=fac)=>`SET ROLE medicuria_identity_break_glass_runtime;SELECT set_config('medicuria.cell','${cell}',false);SELECT set_config('medicuria.facility','${f}',false);`;
const reader=(f=fac)=>`SET ROLE medicuria_identity_grant_feed_reader;SELECT set_config('medicuria.cell','${cell}',false);SELECT set_config('medicuria.facility','${f}',false);`;
const req=(g,actor,perms,res)=>`SELECT medicuria_identity.request_break_glass('${g}','${cell}','${fac}','${actor}',${perms},'unconscious patient, no care team on site',${res});`;
const admit=(actor,f=fac)=>run(reader(f)+`SELECT 'P:'||x FROM medicuria_identity.break_glass_admit_patients('${cell}','${f}','${actor}','req-1') x;`).split("\n").filter(x=>x.startsWith("P:")).map(x=>x.slice(2));
const uses=g=>run(owner+`SELECT outcome||':'||count(*) FROM medicuria_identity.break_glass_uses WHERE grant_id='${g}' GROUP BY outcome ORDER BY outcome;`).split("\n").filter(x=>/^(ALLOWED|DENIED):/.test(x)).join(",");
const g1=randomUUID(),g2=randomUUID(),g3=randomUUID();

test("setup",()=>{
 run(`DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_bg_owner') THEN CREATE ROLE medicuria_identity_bg_owner NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_break_glass_runtime') THEN CREATE ROLE medicuria_identity_break_glass_runtime NOLOGIN NOINHERIT NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_grant_feed_reader') THEN CREATE ROLE medicuria_identity_grant_feed_reader NOLOGIN NOINHERIT NOBYPASSRLS; END IF; END $$;
  CREATE SCHEMA IF NOT EXISTS medicuria_identity; ALTER SCHEMA medicuria_identity OWNER TO medicuria_identity_bg_owner;
  GRANT USAGE ON SCHEMA medicuria_identity TO medicuria_identity_grant_feed_reader;`);
 run("SET ROLE medicuria_identity_bg_owner;\n"+file("break_glass_v1.sql"));
 run("SET ROLE medicuria_identity_bg_owner;\n"+file("break_glass_care_scope_v1.sql"));
 run("SET ROLE medicuria_identity_bg_owner;\n"+file("break_glass_care_scope_v1.sql")); // idempotent
 run(owner+`INSERT INTO medicuria_identity.bg_eligible_permissions VALUES('${cell}','${PERM}'),('${cell}','patient.summary.read') ON CONFLICT DO NOTHING;
  INSERT INTO medicuria_identity.bg_authorities VALUES
   ('${cell}','${fac}','${doctor}',true,false,true,now()+interval '1 day'),
   ('${cell}','${fac}','${doctor2}',true,false,true,now()+interval '1 day'),
   ('${cell}','${fac}','${doctor3}',true,false,true,now()+interval '1 day'),
   ('${cell}','${fac}','${reviewer}',false,true,true,now()+interval '1 day');`);
});
test("no grant opens nothing; the reader cannot read the grant tables or request a grant",()=>{
 assert.deepEqual(admit(doctor),[]);
 assert.match(run(reader()+"SELECT count(*) FROM medicuria_identity.break_glass_grants;",{fail:true}),/permission denied/);
 assert.match(run(reader()+req(randomUUID(),doctor,`ARRAY['${PERM}']`,`'patient:${patientA}'`),{fail:true}),/permission denied/);
});
test("an active grant opens exactly its one patient, for its actor, at its facility",()=>{
 run(bg()+req(g1,doctor,`ARRAY['${PERM}']`,`'patient:${patientA}'`));
 assert.deepEqual(admit(doctor),[patientA]);
 assert.deepEqual(admit(doctor2),[],"another person gets nothing");
 assert.match(run(reader(otherFac)+`SELECT medicuria_identity.break_glass_admit_patients('${cell}','${fac}','${doctor}');`,{fail:true}),/SCOPE_DENIED/);
 assert.deepEqual(admit(doctor,otherFac),[],"another facility gets nothing");
 assert.ok(!admit(doctor).includes(patientB));
});
test("activity under a grant is recorded once per minute, not per request",()=>{
 admit(doctor);admit(doctor);
 assert.equal(uses(g1),"ALLOWED:1");
 assert.equal(run(owner+`SELECT count(*) FROM medicuria_identity.break_glass_audit WHERE grant_id='${g1}' AND kind='BG_USED';`).split("\n").pop(),"1");
});
test("a grant without the emergency permission, or not bound to one patient, opens no patient",()=>{
 run(bg()+req(g2,doctor2,"ARRAY['patient.summary.read']",`'patient:${patientB}'`));
 assert.deepEqual(admit(doctor2),[]);
 run(bg()+req(g3,doctor3,`ARRAY['${PERM}']`,"NULL"));
 assert.deepEqual(admit(doctor3),[],"an unbound grant opens no patient");
 run(bg()+`SELECT medicuria_identity.revoke_break_glass('${g3}','${cell}','${fac}','${doctor3}');`);
});
test("ending the grant closes the patient at once",()=>{
 run(bg()+`SELECT medicuria_identity.revoke_break_glass('${g1}','${cell}','${fac}','${doctor}');`);
 assert.deepEqual(admit(doctor),[]);
});
test("an expired grant opens nothing",()=>{
 const g=randomUUID();
 // A grant cannot be back-dated through the functions, so place an expired one as the owner with the guard off for this row only.
 run(owner+`INSERT INTO medicuria_identity.break_glass_grants(grant_id,cell_id,facility_id,actor_id,permissions,resource_ref,reason,granted_at,expires_at)
  VALUES('${g}','${cell}','${fac}','${doctor}',ARRAY['${PERM}'],'patient:${patientA}','expired grant for test',now()-interval '31 minutes',now()-interval '1 minute');`);
 assert.deepEqual(admit(doctor),[]);
 assert.equal(uses(g),"");
});
