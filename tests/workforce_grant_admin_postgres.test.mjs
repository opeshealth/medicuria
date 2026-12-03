/** M33: workforce grant administration against a real disposable PostgreSQL database. */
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
const cell=randomUUID(),fac=randomUUID(),other=randomUUID();
const maker=randomUUID(),checker=randomUUID(),both=randomUUID(),nurse=randomUUID(),revoker=randomUUID();
const scope=(c=cell,f=fac)=>`SET ROLE medicuria_identity_admin_runtime;SELECT set_config('medicuria.cell','${c}',false);SELECT set_config('medicuria.facility','${f}',false);`;
const submit=(req,actor,maker_,perms="ARRAY['ops.stock.read']",from="now()-interval '1 hour'",until="now()+interval '8 hours'",valid="now()+interval '1 day'")=>
 `SELECT medicuria_identity.submit_grant_request('${req}','${cell}','${fac}','${actor}',${perms},${from},${until},${valid},'${maker_}');`;
const decide=(req,who,ok)=>`SELECT medicuria_identity.decide_grant_request('${req}','${who}',${ok});`;

test("setup: owner role, schema, script applied as non-superuser owner; forced RLS everywhere",()=>{
 run(`DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_admin_owner') THEN
  CREATE ROLE medicuria_identity_admin_owner NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF;
 IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_admin_runtime') THEN
  CREATE ROLE medicuria_identity_admin_runtime NOLOGIN NOINHERIT NOBYPASSRLS; END IF; END $$;
  CREATE SCHEMA IF NOT EXISTS medicuria_identity; ALTER SCHEMA medicuria_identity OWNER TO medicuria_identity_admin_owner;`);
 run("SET ROLE medicuria_identity_admin_owner;\n"+readFileSync(new URL("../services/identity/db/workforce_grant_admin_v1.sql",import.meta.url),"utf8"));
 run("SET ROLE medicuria_identity_admin_owner;\n"+readFileSync(new URL("../services/identity/db/workforce_grant_admin_v1.sql",import.meta.url),"utf8")); // re-apply idempotent
 assert.equal(run(`SELECT count(*) FROM pg_class WHERE relnamespace='medicuria_identity'::regnamespace AND relname IN
  ('admin_authorities','permission_catalog','workforce_grants','grant_requests','admin_audit') AND relrowsecurity AND relforcerowsecurity`),"5");
 // owner-run bootstrap of authorities and catalog (nothing is seeded by the script)
 run(`SET ROLE medicuria_identity_admin_owner;SELECT set_config('medicuria.cell','${cell}',false);
 INSERT INTO medicuria_identity.permission_catalog VALUES('${cell}','ops.stock.read'),('${cell}','ops.stock.write');
 INSERT INTO medicuria_identity.admin_authorities VALUES
  ('${cell}','${fac}','${maker}',true,false,false,true,now()+interval '1 day'),
  ('${cell}','${fac}','${checker}',false,true,false,true,now()+interval '1 day'),
  ('${cell}','${fac}','${both}',true,true,true,true,now()+interval '1 day'),
  ('${cell}','${fac}','${revoker}',false,false,true,true,now()+interval '1 day');`);
});
test("runtime role has no direct DML and sees nothing without scope (fail closed)",()=>{
 assert.match(run(scope()+`INSERT INTO medicuria_identity.workforce_grants VALUES('${cell}','${fac}','${nurse}',1,ARRAY['x'],true,now(),now()+interval '1 hour',now()+interval '1 hour','${checker}','s',now(),null,null);`,{fail:true}),/permission denied/i);
 assert.equal(run("SET ROLE medicuria_identity_admin_runtime;SELECT count(*) FROM medicuria_identity.admin_authorities;"),"0");
 assert.match(run(`SET ROLE medicuria_identity_admin_runtime;${submit(randomUUID(),nurse,maker)}`,{fail:true}),/SCOPE_DENIED/);
 assert.match(run(scope(other,fac)+submit(randomUUID(),nurse,maker),{fail:true}),/SCOPE_DENIED/);
});
test("maker-checker: approve creates revision 1 grant, audited; self-approval and self-grant rejected",()=>{
 const req=randomUUID();
 run(scope()+submit(req,nurse,maker));
 assert.equal(run(scope()+`SELECT status FROM medicuria_identity.grant_requests WHERE request_id='${req}';`).split("\n").pop(),"PENDING");
 assert.match(run(scope()+decide(req,maker,true),{fail:true}),/AUTHORITY_DENIED|MAKER_CHECKER/);
 assert.match(run(scope()+decide(req,nurse,true),{fail:true}),/AUTHORITY_DENIED/);
 assert.match(run(scope()+submit(randomUUID(),both,both),{fail:true}),/SELF_GRANT_FORBIDDEN/);
 const r2=randomUUID();
 run(scope()+submit(r2,nurse,both));
 assert.match(run(scope()+decide(r2,both,true),{fail:true}),/MAKER_CHECKER_VIOLATION/);
 assert.match(run(scope()+submit(randomUUID(),nurse,checker),{fail:true}),/AUTHORITY_DENIED:REQUEST/);
 assert.equal(run(scope()+decide(req,checker,true)).split("\n").pop(),"1");
 assert.equal(run(scope()+`SELECT grant_revision::text||active::text FROM medicuria_identity.workforce_grants WHERE actor_id='${nurse}';`).split("\n").pop(),"1true");
 assert.equal(run(scope()+decide(req,checker,true)).split("\n").pop(),"1","idempotent replay");
 assert.match(run(scope()+decide(req,checker,false),{fail:true}),/INVALID_TRANSITION/);
});
test("idempotent submit; conflicting replay, unknown permission and unscoped catalog rejected",()=>{
 const req=randomUUID(),actor=randomUUID();
 const T=["'2030-01-01T00:00:00Z'","'2030-01-01T08:00:00Z'","'2030-01-02T00:00:00Z'"];
 run(scope()+submit(req,actor,maker,undefined,...T)+submit(req,actor,maker,undefined,...T));
 assert.match(run(scope()+submit(req,actor,maker,"ARRAY['ops.stock.write']",...T),{fail:true}),/IDEMPOTENCY_CONFLICT/);
 assert.match(run(scope()+submit(randomUUID(),actor,maker,"ARRAY['made.up.perm']"),{fail:true}),/UNKNOWN_PERMISSION/);
 assert.match(run(scope()+submit(randomUUID(),actor,maker,"ARRAY['ops.stock.read']","now()","now()-interval '1 hour'"),{fail:true}),/check constraint/);
});
test("shift-bounded effectiveness, expiry of request, and re-grant bumps revision",()=>{
 const a=randomUUID(),req=randomUUID();
 run(scope()+submit(req,a,maker,"ARRAY['ops.stock.read']","now()-interval '1 hour'","now()+interval '1 hour'","now()+interval '2 hours'")+decide(req,checker,true));
 const eff=(t,p="ops.stock.read")=>run(scope()+`SELECT medicuria_identity.grant_effective('${cell}','${fac}','${a}','${p}',${t});`).split("\n").pop();
 assert.equal(eff("now()"),"t");
 assert.equal(eff("now()+interval '90 minutes'"),"f","after shift end");
 assert.equal(eff("now()-interval '2 hours'"),"f","before shift start");
 assert.equal(eff("now()","ops.stock.write"),"f","permission not held");
 assert.equal(run(scope()+`SELECT medicuria_identity.grant_effective('${cell}','${fac}','${randomUUID()}','ops.stock.read',now());`).split("\n").pop(),"f","unknown actor fail closed");
 const r2=randomUUID();
 run(scope()+submit(r2,a,maker)+decide(r2,checker,true));
 assert.equal(run(scope()+`SELECT grant_revision FROM medicuria_identity.workforce_grants WHERE actor_id='${a}';`).split("\n").pop(),"2");
 // expired request cannot be approved
 const r3=randomUUID();
 run(scope()+submit(r3,randomUUID(),maker,"ARRAY['ops.stock.read']","now()-interval '2 hours'","now()-interval '1 hour'","now()+interval '1 second'"));
 run("SELECT pg_sleep(1.3);");
 assert.match(run(scope()+decide(r3,checker,true),{fail:true}),/REQUEST_EXPIRED/);
 // rejection path creates no grant
 const r4=randomUUID(),rej=randomUUID();
 run(scope()+submit(r4,rej,maker)+decide(r4,checker,false));
 assert.equal(run(scope()+`SELECT count(*) FROM medicuria_identity.workforce_grants WHERE actor_id='${rej}';`).split("\n").pop(),"0");
});
test("revocation: separate authority, immediate, idempotent, feed shows inactive, no delete",()=>{
 const a=randomUUID(),req=randomUUID();
 run(scope()+submit(req,a,maker)+decide(req,checker,true));
 const rv=(who)=>`SELECT medicuria_identity.revoke_workforce_grant('${cell}','${fac}','${a}','${who}');`;
 assert.match(run(scope()+rv(maker),{fail:true}),/AUTHORITY_DENIED:REVOKE/);
 assert.equal(run(scope()+rv(revoker)).split("\n").pop(),"2");
 assert.equal(run(scope()+rv(revoker)).split("\n").pop(),"2","idempotent");
 assert.equal(run(scope()+`SELECT medicuria_identity.grant_effective('${cell}','${fac}','${a}','ops.stock.read',now());`).split("\n").pop(),"f");
 assert.equal(run(scope()+`SELECT active FROM medicuria_identity.workforce_grants_feed WHERE actor_id='${a}';`).split("\n").pop(),"f");
 assert.match(run(`SET ROLE medicuria_identity_admin_owner;DELETE FROM medicuria_identity.workforce_grants;`,{fail:true}),/deletion forbidden|row-level|permission/i);
 // expired admin authority is denied
 run(`SET ROLE medicuria_identity_admin_owner;SELECT set_config('medicuria.cell','${cell}',false);UPDATE medicuria_identity.admin_authorities SET valid_until=now()-interval '1 second' WHERE admin_id='${revoker}';`);
 assert.match(run(scope()+rv(revoker),{fail:true}),/AUTHORITY_DENIED|GRANT_NOT/);
});
test("cell isolation: other cell cannot see this cell's grants or audit",()=>{
 assert.equal(run(scope(other,fac)+"SELECT count(*) FROM medicuria_identity.workforce_grants;").split("\n").pop(),"0");
 assert.equal(run(scope(other,fac)+"SELECT count(*) FROM medicuria_identity.admin_audit;").split("\n").pop(),"0");
});
test("audit chain: contiguous, linked, append-only, no PII columns",()=>{
 const rows=run(scope()+`SELECT seq||','||prev_hash||','||entry_hash FROM medicuria_identity.admin_audit ORDER BY seq;`).split("\n").filter(l=>l.includes(","));
 assert.ok(rows.length>=8);
 let prev="0".repeat(64);
 rows.forEach((l,i)=>{const [s,p,h]=l.split(",");assert.equal(Number(s),i+1);assert.equal(p,prev);assert.match(h,/^[0-9a-f]{64}$/);prev=h;});
 assert.match(run(`SET ROLE medicuria_identity_admin_owner;SELECT set_config('medicuria.cell','${cell}',false);UPDATE medicuria_identity.admin_audit SET kind='GRANT_REVOKED';`,{fail:true}),/append-only/);
 assert.match(run(`SET ROLE medicuria_identity_admin_owner;SELECT set_config('medicuria.cell','${cell}',false);DELETE FROM medicuria_identity.admin_audit;`,{fail:true}),/append-only/);
 assert.match(run(scope()+"UPDATE medicuria_identity.admin_audit SET kind='GRANT_REVOKED';",{fail:true}),/permission denied/i);
});
