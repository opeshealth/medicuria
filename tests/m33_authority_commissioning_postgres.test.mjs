/**
 * Two-person commissioning of the M33 authority tables and of the M24 gate witness, and the preflight of the web M33 logins.
 * Requires MEDICURIA_POSTGRES_INTEGRATION=1, a disposable PostgreSQL superuser in PG* env, and `pg`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,readdirSync} from "node:fs";
import {randomUUID,generateKeyPairSync} from "node:crypto";
import pg from "pg";
import {handleGrantAdmin} from "../apps/web/lib/identity-and-access/grant-admin-http.mjs";
import {createGrantAdminService} from "../apps/web/lib/identity-and-access/grant-admin-service.mjs";
import {main as webCheck} from "../services/identity/sync/m33_web_check.mjs";
if(process.env.MEDICURIA_POSTGRES_INTEGRATION!=="1")throw Error("Requires disposable PostgreSQL integration DB");
const cfg={host:process.env.PGHOST||"127.0.0.1",port:Number(process.env.PGPORT||5432),user:process.env.PGUSER||"postgres",
 password:process.env.PGPASSWORD||"test-only-never-use-production",database:process.env.PGDATABASE||"medicuria_oidc_test"};
const PW="commissioning-test-only";
const file=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const cell=randomUUID(),fac=randomUUID();
const maker=randomUUID(),checker=randomUUID();
let root;
const run=async sql=>{const r=await root.query(sql);await root.query("RESET ROLE;RESET medicuria.cell;RESET medicuria.facility");return Array.isArray(r)?r.at(-1):r;};
/** One operator: a personal login, SET ROLE, scope, one call, commit. */
const as=async(login,role,sql,args=[],scope=[cell,fac])=>{
 const c=new pg.Client({...cfg,user:login,password:PW});
 await c.connect();
 try{
  await c.query("BEGIN");
  await c.query("SET LOCAL ROLE "+role);
  await c.query("SELECT set_config('medicuria.cell',$1,true),set_config('medicuria.facility',$2,true)",scope);
  const r=await c.query(sql,args);
  await c.query("COMMIT");
  return r.rows;
 }finally{await c.end();}
};
const ID="medicuria_identity_commissioner",HR="medicuria_hr_commissioner";
const propose=(login,kind,payload,{id=randomUUID(),person="Ada Operator",scope}={})=>
 as(login,ID,"SELECT medicuria_identity.propose_authority($1,$2,$3,$4,$5,$6,$7) AS id",[id,cell,fac,kind,payload,"first commissioning",person],scope).then(r=>r[0].id);
const decide=(login,id,{confirm=true,person="Ben Operator"}={})=>
 as(login,ID,"SELECT medicuria_identity.decide_authority($1,$2,$3,$4,$5) AS s",[id,cell,fac,confirm,person]).then(r=>r[0].s);
const until=h=>new Date(Date.now()+h*3600e3).toISOString();
const admin=(person,over={})=>({person,request:false,approve:false,revoke:false,active:true,validUntil:until(24*90),...over});
const commission=async(kind,payload)=>{const id=await propose("m33c_op_a",kind,payload);assert.equal(await decide("m33c_op_b",id),"CONFIRMED");return id;};

test("setup: scripts apply twice as a non-superuser owner and seed nothing",async()=>{
 const first=new pg.Client(cfg);await first.connect();
 cfg.database="m33c_"+randomUUID().slice(0,8); // own database: other tests in the job install the same schema under other owners
 await first.query("CREATE DATABASE "+cfg.database);await first.end();
 root=new pg.Client(cfg);await root.connect();
 await run(`DO $$ DECLARE r text; BEGIN
  FOREACH r IN ARRAY ARRAY['medicuria_identity_admin_owner','medicuria_identity_admin_runtime','medicuria_identity_m33_screens_runtime','medicuria_identity_break_glass_runtime','${ID}','${HR}'] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r) THEN EXECUTE format('CREATE ROLE %I NOLOGIN NOINHERIT NOBYPASSRLS',r); END IF; END LOOP;
  FOREACH r IN ARRAY ARRAY['m33c_op_a','m33c_op_b','m33c_web_admin','m33c_web_screens','medicuria_hr_runtime'] LOOP
   IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=r) THEN EXECUTE format('CREATE ROLE %I LOGIN NOINHERIT NOBYPASSRLS',r); END IF;
   EXECUTE format('ALTER ROLE %I PASSWORD ''${PW}''',r); END LOOP;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_hr_migrator') THEN CREATE ROLE medicuria_hr_migrator LOGIN NOINHERIT BYPASSRLS; END IF; END $$;
 GRANT ${ID},${HR} TO m33c_op_a,m33c_op_b WITH ADMIN FALSE,INHERIT FALSE,SET TRUE;
 GRANT medicuria_identity_admin_runtime TO m33c_web_admin WITH ADMIN FALSE,INHERIT FALSE,SET TRUE;
 GRANT medicuria_identity_m33_screens_runtime,medicuria_identity_break_glass_runtime TO m33c_web_screens WITH ADMIN FALSE,INHERIT FALSE,SET TRUE;
 CREATE SCHEMA medicuria_identity AUTHORIZATION medicuria_identity_admin_owner;`);
 await assert.rejects(run("SET ROLE medicuria_identity_admin_owner;"+file("services/identity/db/authority_commissioning_v1.sql")),/workforce_grant_admin_v1/);
 await root.query("ROLLBACK;RESET ROLE");
 await run(file("services/identity/db/staff_sessions_v1.sql"));
 for(const f of ["workforce_grant_admin_v1","workforce_grant_revocation_reason_v1","break_glass_v1","break_glass_audit_reader_v1","m33_screens_v1","authority_commissioning_v1","authority_commissioning_v1"])
  await run("SET ROLE medicuria_identity_admin_owner;"+file(`services/identity/db/${f}.sql`));
 for(const t of ["admin_authorities","m33_authorities","bg_authorities","bg_eligible_permissions","permission_catalog","m33_role_catalog","authority_commissionings"])
  assert.equal((await run(`SELECT count(*)::int AS n FROM medicuria_identity.${t}`)).rows[0].n,0,t);
});
test.after(()=>root?.end());

test("the first administrators need two logins and two named people, and then M33 approval works",async()=>{
 const id=await propose("m33c_op_a","GRANT_ADMIN",admin(maker,{request:true}));
 assert.equal((await run("SELECT count(*)::int AS n FROM medicuria_identity.admin_authorities")).rows[0].n,0,"a proposal writes no authority");
 await assert.rejects(decide("m33c_op_a",id),/SECOND_PERSON_REQUIRED/);
 await assert.rejects(decide("m33c_op_b",id,{person:" ada operator "}),/SECOND_PERSON_REQUIRED/);
 assert.equal(await decide("m33c_op_b",id),"CONFIRMED");
 assert.equal(await decide("m33c_op_b",id),"CONFIRMED","identical replay");
 await assert.rejects(decide("m33c_op_b",id,{confirm:false}),/COMMISSIONING_FINAL/);
 await commission("GRANT_ADMIN",admin(checker,{approve:true,revoke:true}));
 await commission("PERMISSION",{code:"ops.stock.read",active:true});
 const pool=new pg.Pool({...cfg,user:"m33c_web_admin",password:PW,max:2});
 try{
  const call=(who,method,segments,extra)=>handleGrantAdmin({method,segments,identity:{adminId:who,cell,facility:fac},service:createGrantAdminService({pool}),...extra});
  const key=randomUUID(),body={actorId:randomUUID(),permissions:["ops.stock.read"],shiftFrom:until(-1),shiftUntil:until(8),validUntil:until(8)};
  assert.equal((await call(maker,"POST",["requests"],{body,idempotencyKey:key})).status,201);
  assert.notEqual((await call(maker,"POST",["requests",key,"decision"],{body:{decision:"approve"}})).status,200);
  assert.equal((await call(checker,"POST",["requests",key,"decision"],{body:{decision:"approve"}})).status,200);
 }finally{await pool.end();}
});

test("nobody can hold both sides of a pair, and payloads, scope and replays are strict",async()=>{
 const p=randomUUID();
 const screens={person:p,onboard:false,verify:false,requestPrivilege:false,approvePrivilege:false,revokeSession:false,active:true,validUntil:until(24)};
 const glass={person:p,request:false,review:false,active:true,validUntil:until(24)};
 for(const [k,v] of [["GRANT_ADMIN",admin(p,{request:true,approve:true})],["SCREENS_ADMIN",{...screens,onboard:true,verify:true}],
  ["SCREENS_ADMIN",{...screens,requestPrivilege:true,approvePrivilege:true}],["BREAK_GLASS_AUTHORITY",{...glass,request:true,review:true}]])
  await assert.rejects(propose("m33c_op_a",k,v),/SEPARATION_OF_DUTY/);
 await assert.rejects(propose("m33c_op_a","GRANT_ADMIN",{...admin(p),extra:1}),/INVALID_PAYLOAD_KEYS/);
 await assert.rejects(propose("m33c_op_a","GRANT_ADMIN",admin(p,{request:"true"})),/INVALID_PAYLOAD_VALUE/);
 await assert.rejects(propose("m33c_op_a","GRANT_ADMIN",admin(p,{request:null})),/INVALID_PAYLOAD_VALUE/);
 await assert.rejects(propose("m33c_op_a","GRANT_ADMIN",admin(p,{validUntil:until(24*401)})),/INVALID_VALIDITY/);
 await assert.rejects(propose("m33c_op_a","GRANT_ADMIN",admin(p),{scope:[cell,randomUUID()]}),/SCOPE_DENIED/);
 await assert.rejects(propose("m33c_op_a","OTHER",{}),/INVALID_PAYLOAD_KEYS/);
 const id=randomUUID(),v=admin(p,{request:true});
 await propose("m33c_op_a","GRANT_ADMIN",v,{id});
 assert.equal(await propose("m33c_op_a","GRANT_ADMIN",v,{id}),id);
 await assert.rejects(propose("m33c_op_a","GRANT_ADMIN",{...v,revoke:true},{id}),/IDEMPOTENCY_CONFLICT/);
 assert.equal(await decide("m33c_op_b",id,{confirm:false}),"REJECTED");
 assert.equal((await run(`SELECT count(*)::int AS n FROM medicuria_identity.admin_authorities WHERE admin_id='${p}'`)).rows[0].n,0);
 const old=randomUUID();
 await run(`INSERT INTO medicuria_identity.authority_commissionings(commissioning_id,cell_id,facility_id,kind,payload,reason,proposed_login,proposed_person,proposed_at)
  VALUES('${old}','${cell}','${fac}','ROLE_CODE','{"code":"nurse.old"}','first commissioning','m33c_op_a','Ada Operator',now()-interval '25 hours')`);
 await assert.rejects(decide("m33c_op_b",old),/PROPOSAL_EXPIRED/);
});

test("the other kinds are written, an authority can be withdrawn, and the record is append-only",async()=>{
 const p=randomUUID();
 await commission("SCREENS_ADMIN",{person:p,onboard:true,verify:false,requestPrivilege:false,approvePrivilege:true,revokeSession:true,active:true,validUntil:until(24)});
 await commission("BREAK_GLASS_AUTHORITY",{person:p,request:false,review:true,active:true,validUntil:until(24)});
 await commission("BREAK_GLASS_PERMISSION",{code:"patient.summary.read",active:true});
 await commission("BREAK_GLASS_REVIEW_SHIFT",{shift:randomUUID(),from:until(0),until:until(8)});
 await commission("ROLE_CODE",{code:"nurse.ward"});
 await commission("PROCEDURE_CODE",{code:"proc.alpha"});
 await commission("GRANT_ADMIN",admin(checker,{active:false}));
 const one=async sql=>(await run(sql)).rows[0].n;
 assert.equal(await one(`SELECT count(*)::int AS n FROM medicuria_identity.m33_authorities WHERE admin_id='${p}' AND can_onboard AND can_approve_privilege AND NOT can_verify`),1);
 assert.equal(await one(`SELECT count(*)::int AS n FROM medicuria_identity.bg_authorities WHERE actor_id='${p}' AND can_review AND NOT can_request`),1);
 assert.equal(await one(`SELECT (SELECT count(*) FROM medicuria_identity.bg_eligible_permissions)::int+(SELECT count(*) FROM medicuria_identity.bg_review_shifts)::int
  +(SELECT count(*) FROM medicuria_identity.m33_role_catalog)::int+(SELECT count(*) FROM medicuria_identity.m33_procedure_catalog)::int AS n`),4);
 assert.equal(await one(`SELECT count(*)::int AS n FROM medicuria_identity.admin_authorities WHERE admin_id='${checker}' AND active`),0);
 assert.equal(await one(`SELECT count(*)::int AS n FROM (SELECT prev_hash,lag(entry_hash,1,repeat('0',64)::bpchar) OVER(ORDER BY seq) AS want FROM medicuria_identity.authority_commissioning_audit) x WHERE prev_hash<>want`),0);
 for(const sql of ["DELETE FROM medicuria_identity.authority_commissioning_audit","UPDATE medicuria_identity.authority_commissionings SET reason='changed later'","DELETE FROM medicuria_identity.authority_commissionings"])
  await assert.rejects(run(sql));
 for(const sql of ["INSERT INTO medicuria_identity.admin_authorities SELECT * FROM medicuria_identity.admin_authorities","UPDATE medicuria_identity.authority_commissionings SET status='CONFIRMED'","SELECT * FROM medicuria_identity.admin_authorities"])
  await assert.rejects(as("m33c_op_a",ID,sql),/permission denied/);
 assert.equal((await as("m33c_op_a",ID,"SELECT 1 FROM medicuria_identity.authority_commissionings",[],[randomUUID(),fac])).length,0,"other cell");
});

test("M24 gate witness: two people, one facility, valid origin and key only",async()=>{
 const dir="services/hr-payroll-core/db/migration";
 await run("CREATE SCHEMA IF NOT EXISTS public; GRANT CREATE ON DATABASE \""+cfg.database+"\" TO medicuria_hr_migrator");
 for(const f of readdirSync(new URL("../"+dir,import.meta.url)).filter(f=>/^V00[1-4]__/.test(f)).sort())await run("SET ROLE medicuria_hr_migrator;"+file(dir+"/"+f));
 for(let i=0;i<2;i++)await run("SET ROLE medicuria_hr_migrator;"+file("deploy/production/commissioning/m24_gate_authority.sql"));
 const key=generateKeyPairSync("ed25519").publicKey.export({type:"spki",format:"der"}).toString("base64");
 const gate=(login,origin,k,person="Ada Operator",id=randomUUID())=>as(login,HR,"SELECT medicuria_hr_commissioning.propose_gate($1,$2,$3,$4,$5) AS id",[id,origin,k,"gate commissioning",person]).then(r=>r[0].id);
 const settle=(login,id,person="Ben Operator",scope)=>as(login,HR,"SELECT medicuria_hr_commissioning.decide_gate($1,true,$2) AS s",[id,person],scope).then(r=>r[0].s);
 for(const [o,k] of [["http://gate.test",key],["https://gate.test/",key],["https://gate.test","AAAA"]])await assert.rejects(gate("m33c_op_a",o,k),/check constraint/);
 const id=await gate("m33c_op_a","https://gate.test:8443",key);
 await assert.rejects(settle("m33c_op_a",id),/SECOND_PERSON_REQUIRED/);
 await assert.rejects(settle("m33c_op_b",id,"ADA OPERATOR"),/SECOND_PERSON_REQUIRED/);
 await assert.rejects(settle("m33c_op_b",id,"Ben Operator",[cell,randomUUID()]),/COMMISSIONING_NOT_FOUND/);
 assert.equal(await settle("m33c_op_b",id),"CONFIRMED");
 await assert.rejects(settle("m33c_op_b",id),/COMMISSIONING_FINAL/);
 const seen=await as("medicuria_hr_runtime","medicuria_hr_runtime","SELECT witness_origin,signing_public_key FROM medicuria_hr.gate_authorities");
 assert.deepEqual(seen,[{witness_origin:"https://gate.test:8443",signing_public_key:key}]);
 await assert.rejects(as("m33c_op_a",HR,"DELETE FROM medicuria_hr_commissioning.gate_proposals"),/permission denied/);
 await assert.rejects(as("m33c_op_a",HR,"SELECT 1 FROM medicuria_hr.gate_authorities"),/permission denied/);
 await assert.rejects(run("DELETE FROM medicuria_hr_commissioning.gate_proposals"),/deletion forbidden/);
});

test("preflight of the two web M33 logins is strict and prints no secret",async()=>{
 const url=u=>`postgres://${u}:${PW}@${cfg.host}:${cfg.port}/${cfg.database}`;
 const env={MEDICURIA_IDENTITY_ADMIN_DATABASE_URL:url("m33c_web_admin"),MEDICURIA_IDENTITY_M33_SCREENS_DATABASE_URL:url("m33c_web_screens")};
 const check=async(over={},opt={ssl:false})=>{const lines=[];const exit=await webCheck({...env,...over},{...opt,log:m=>lines.push(m)});return {exit,codes:lines.map(l=>l.code),text:JSON.stringify(lines)};};
 assert.deepEqual((await check()).codes,[undefined,undefined]);
 assert.equal((await check()).exit,0);
 assert.deepEqual((await check({MEDICURIA_IDENTITY_ADMIN_DATABASE_URL:url("m33c_web_screens")})).codes,["login_not_restricted",undefined,"distinct_logins_required"]);
 assert.deepEqual((await check({MEDICURIA_IDENTITY_ADMIN_DATABASE_URL:url("m33c_web_admin")+"?sslmode=disable"})).codes,["not_configured",undefined]);
 const tls=await check({},{});
 assert.deepEqual([tls.exit,...tls.codes],[1,"unavailable","unavailable"],"a server without verified TLS is refused");
 assert.ok(!tls.text.includes(PW)&&!tls.text.includes(cfg.host));
 await run("GRANT medicuria_identity_admin_runtime TO m33c_web_screens WITH INHERIT FALSE,SET TRUE");
 try{assert.equal((await check()).codes[1],"login_not_restricted");}finally{await run("REVOKE medicuria_identity_admin_runtime FROM m33c_web_screens");}
});
