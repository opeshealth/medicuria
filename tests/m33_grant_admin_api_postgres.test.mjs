/**
 * M33 grant-admin HTTP core + sync feed against a real disposable PostgreSQL database.
 * Requires: MEDICURIA_POSTGRES_INTEGRATION=1, a superuser in PG* env, and the `pg` package
 * (npm install --no-save pg@8.23.1). No mocks of the database; the only stub is the
 * identity verifier function injected for resolveAdminIdentity (a signed-JWT verifier is
 * covered by existing P03 tests).
 */
import {IdentityDenied} from "../apps/web/lib/verified-oidc-session.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,readFileSync,rmSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import pg from "pg";
import {handleGrantAdmin,resolveAdminIdentity} from "../apps/web/lib/identity-and-access/grant-admin-http.mjs";
import {createGrantAdminService} from "../apps/web/lib/identity-and-access/grant-admin-service.mjs";
import {syncWorkforceGrantFeed} from "../services/identity/sync/workforce_grant_feed_sync.mjs";
import {main as syncMain,settings as syncSettings} from "../services/identity/sync/workforce_grant_sync_main.mjs";
if(process.env.MEDICURIA_POSTGRES_INTEGRATION!=="1")throw Error("Requires disposable PostgreSQL integration DB");
const cfg={host:process.env.PGHOST||"127.0.0.1",port:Number(process.env.PGPORT||5432),
 user:process.env.PGUSER||"postgres",password:process.env.PGPASSWORD||"test-only-never-use-production",
 database:process.env.PGDATABASE||"medicuria_oidc_test"};
const env={...process.env,PGHOST:cfg.host,PGPORT:String(cfg.port),PGUSER:cfg.user,PGPASSWORD:cfg.password,PGDATABASE:cfg.database};
const PSQL=process.env.PSQL_BIN||"psql";
const run=(sql,{fail=false}={})=>{
 const o=spawnSync(PSQL,["-X","-A","-t","-q","-v","ON_ERROR_STOP=1"],{input:sql,encoding:"utf8",env,timeout:60000});
 if(fail){assert.notEqual(o.status,0,"must fail: "+sql);return o.stderr;}
 assert.equal(o.status,0,(o.stderr||o.error?.message)+"\n"+sql);
 return o.stdout.split(String.fromCharCode(13)).join("").trim();
};
const file=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const cell=randomUUID(),fac=randomUUID(),fac2=randomUUID();
const maker=randomUUID(),checker=randomUUID(),both=randomUUID(),revoker=randomUUID(),nobody=randomUUID(),nurse=randomUUID(),nurse2=randomUUID();
const PW="m33-test-only";
let pool,feed,writer;
const id=(adminId,facility=fac)=>({adminId,cell,facility});
const call=(identity,method,segments,{body,key,search}={})=>handleGrantAdmin({method,segments,body,idempotencyKey:key,
 search:new URLSearchParams(search||""),identity,service:createGrantAdminService({pool})});
const T=()=>({shiftFrom:new Date(Date.now()-3600e3).toISOString(),shiftUntil:new Date(Date.now()+8*3600e3).toISOString(),
 validUntil:new Date(Date.now()+86400e3).toISOString()});

test("setup: apply identity scripts as owner, operations V001+V002 and sync authority script, login principals",async()=>{
 run(`DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_admin_owner') THEN CREATE ROLE medicuria_identity_admin_owner NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_admin_runtime') THEN CREATE ROLE medicuria_identity_admin_runtime NOLOGIN NOINHERIT NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_grant_feed_reader') THEN CREATE ROLE medicuria_identity_grant_feed_reader NOLOGIN NOINHERIT NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_operations_grant_sync') THEN CREATE ROLE medicuria_operations_grant_sync NOLOGIN NOINHERIT NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_operations_runtime') THEN CREATE ROLE medicuria_operations_runtime LOGIN PASSWORD 'ops-ci-only' NOINHERIT NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='m33_test_admin_login') THEN CREATE ROLE m33_test_admin_login LOGIN PASSWORD '${PW}' NOINHERIT NOSUPERUSER NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='m33_test_feed_login') THEN CREATE ROLE m33_test_feed_login LOGIN PASSWORD '${PW}' NOINHERIT NOSUPERUSER NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='m33_test_sync_login') THEN CREATE ROLE m33_test_sync_login LOGIN PASSWORD '${PW}' NOINHERIT NOSUPERUSER NOBYPASSRLS; END IF;
 END $$;
 GRANT medicuria_identity_admin_runtime TO m33_test_admin_login WITH INHERIT FALSE, SET TRUE;
 GRANT medicuria_identity_grant_feed_reader TO m33_test_feed_login WITH INHERIT FALSE, SET TRUE;
 GRANT medicuria_operations_grant_sync TO m33_test_sync_login WITH INHERIT FALSE, SET TRUE;
 CREATE SCHEMA IF NOT EXISTS medicuria_identity; ALTER SCHEMA medicuria_identity OWNER TO medicuria_identity_admin_owner;`);
 for(const f of ["workforce_grant_admin_v1","workforce_grant_revocation_reason_v1","workforce_grant_feed_reader_v1"])
  run("SET ROLE medicuria_identity_admin_owner;\n"+file("services/identity/db/"+f+".sql"));
 run(file("services/operations-core/db/migration/V001__seven_operations_cells.sql"));
 run(file("services/operations-core/db/migration/V002__workforce_and_operational_evidence.sql"));
 run(file("services/identity/db/operations_workforce_grants_sync_authority_v1.sql"));
 run(file("services/identity/db/operations_workforce_grants_sync_authority_v1.sql")); // idempotent re-apply
 run(`SET ROLE medicuria_identity_admin_owner;SELECT set_config('medicuria.cell','${cell}',false);
 INSERT INTO medicuria_identity.permission_catalog VALUES('${cell}','ops.stock.read'),('${cell}','ops.stock.write');
 INSERT INTO medicuria_identity.admin_authorities VALUES
  ('${cell}','${fac}','${maker}',true,false,false,true,now()+interval '1 day'),
  ('${cell}','${fac}','${checker}',false,true,false,true,now()+interval '1 day'),
  ('${cell}','${fac}','${both}',true,true,true,true,now()+interval '1 day'),
  ('${cell}','${fac}','${revoker}',false,false,true,true,now()+interval '1 day'),
  ('${cell}','${fac2}','${checker}',false,true,false,true,now()+interval '1 day');`);
 pool=new pg.Pool({...cfg,user:"m33_test_admin_login",password:PW,max:3});
 feed=new pg.Client({...cfg,user:"m33_test_feed_login",password:PW});
 writer=new pg.Client({...cfg,user:"m33_test_sync_login",password:PW});
 await feed.connect();await writer.connect();
});
test.after(async()=>{await pool?.end();await feed?.end();await writer?.end();});

test("feed shape equals operations-core V002 workforce_grants columns (name, type, order)",()=>{
 const q=(schema,rel)=>run(`SELECT string_agg(column_name||':'||data_type,',' ORDER BY ordinal_position) FROM information_schema.columns
  WHERE table_schema='${schema}' AND table_name='${rel}'`);
 assert.equal(q("medicuria_identity","workforce_grants_feed"),q("medicuria_operations","workforce_grants"));
 assert.match(q("medicuria_operations","workforce_grants"),/^cell_id:uuid,facility_id:uuid,actor_id:uuid,grant_revision:bigint,permissions:ARRAY/);
});

test("identity comes only from the verified session; absent/invalid is rejected",async()=>{
 const good=async()=>({userId:maker,scope:cell+"/"+fac});
 const i=await resolveAdminIdentity("tok",{issuer:"https://i.example",audience:"a",verify:good});
 assert.deepEqual({...i},{adminId:maker,cell,facility:fac});
 for(const verify of [async()=>{throw new IdentityDenied("identity_denied");},async()=>({userId:maker,scope:"nonsense"}),async()=>({userId:"x",scope:cell+"/"+fac})])
  await assert.rejects(()=>resolveAdminIdentity("tok",{issuer:"https://i.example",audience:"a",verify}),/identity_denied/);
 await assert.rejects(()=>resolveAdminIdentity(undefined,{issuer:"https://i.example",audience:"a",verify:good}),/identity_denied/);
 // A session nobody could check is not a refused one: the page says "try again", and nobody is signed out.
 await assert.rejects(()=>resolveAdminIdentity("tok",{issuer:"https://i.example",audience:"a",verify:async()=>{throw new Error("x");}}),e=>e.message==="identity_unavailable"&&e.status===503);
 assert.equal((await call(null,"GET",["requests"])).status,401);
 assert.equal((await call(id(maker),"GET",["nope"])).status,404);
 assert.equal((await call(id(maker),"PUT",["requests"])).status,405);
});

test("request bodies can never carry admin id or scope",async()=>{
 for(const k of ["adminId","cell","facility","scope","cellId","requested_by"]){
  const r=await call(id(maker),"POST",["requests"],{key:randomUUID(),body:{actorId:nurse,permissions:["ops.stock.read"],...T(),[k]:randomUUID()}});
  assert.equal(r.status,400,k);assert.equal(r.body.error,"forbidden_field");
 }
 assert.equal((await call(id(maker),"POST",["requests"],{key:randomUUID(),body:{actorId:nurse,permissions:["ops.stock.read"],...T(),extra:1}})).body.error,"unknown_field");
 assert.equal((await call(id(maker),"POST",["requests"],{body:{actorId:nurse,permissions:["ops.stock.read"],...T()}})).body.error,"idempotency_key_required");
 assert.equal((await call(id(maker),"POST",["grants","revoke"],{body:{actorId:nurse,reason:"x"}})).status,422);
});

test("maker-checker over HTTP core with real DB: submit, forbidden decisions, approve, idempotent",async()=>{
 const key=randomUUID();
 const body={actorId:nurse,permissions:["ops.stock.read"],...T()};
 const s=await call(id(maker),"POST",["requests"],{key,body});
 assert.equal(s.status,201);assert.equal(s.body.requestId,key);
 assert.equal((await call(id(maker),"POST",["requests"],{key,body})).status,201,"identical replay");
 assert.equal((await call(id(maker),"POST",["requests"],{key,body:{...body,permissions:["ops.stock.write"]}})).body.error,"idempotency_conflict");
 assert.equal((await call(id(nobody),"POST",["requests"],{key:randomUUID(),body})).body.error,"authority_denied");
 assert.equal((await call(id(maker),"POST",["requests"],{key:randomUUID(),body:{...body,permissions:["made.up"]}})).body.error,"unknown_permission");
 assert.equal((await call(id(both),"POST",["requests"],{key:randomUUID(),body:{...body,actorId:both}})).body.error,"self_grant_forbidden");
 const list=await call(id(checker),"GET",["requests"],{search:"status=PENDING"});
 assert.equal(list.status,200);assert.ok(list.body.items.some(x=>x.request_id===key&&x.status==="PENDING"));
 assert.equal((await call(id(checker),"GET",["requests"],{search:"status=BOGUS"})).status,422);
 // maker cannot decide; wrong facility cannot decide
 assert.equal((await call(id(maker),"POST",["requests",key,"decision"],{body:{decision:"approve"}})).body.error,"authority_denied");
 assert.equal((await call(id(checker,fac2),"POST",["requests",key,"decision"],{body:{decision:"approve"}})).body.error,"scope_denied");
 assert.equal((await call(id(checker),"POST",["requests",key,"decision"],{body:{decision:"maybe"}})).status,422);
 const ok=await call(id(checker),"POST",["requests",key,"decision"],{body:{decision:"approve"}});
 assert.deepEqual([ok.status,ok.body.grantRevision,ok.body.decision],[200,"1","APPROVED"]);
 assert.equal((await call(id(checker),"POST",["requests",key,"decision"],{body:{decision:"approve"}})).body.grantRevision,"1","replay");
 assert.equal((await call(id(checker),"POST",["requests",key,"decision"],{body:{decision:"reject"}})).body.error,"invalid_transition");
 // maker==grantee-style violation: both submits for nurse2 then self-decides
 const k2=randomUUID();
 await call(id(both),"POST",["requests"],{key:k2,body:{...body,actorId:nurse2}});
 assert.equal((await call(id(both),"POST",["requests",k2,"decision"],{body:{decision:"approve"}})).body.error,"maker_checker_violation");
 assert.equal((await call(id(checker),"POST",["requests",k2,"decision"],{body:{decision:"reject"}})).body.decision,"REJECTED");
});

test("revoke needs reason and authority; reason persisted; grants and audit lists are facility scoped",async()=>{
 const g=await call(id(revoker),"GET",["grants"]);
 const row=g.body.items.find(x=>x.actor_id===nurse);
 assert.ok(row&&row.active&&row.grant_revision==="1");
 assert.equal((await call(id(revoker),"POST",["grants","revoke"],{body:{actorId:nurse,reason:"abc"}})).body.error,"reason_required");
 assert.equal((await call(id(checker),"POST",["grants","revoke"],{body:{actorId:nurse,reason:"left the ward"}})).body.error,"authority_denied");
 assert.equal((await call(id(revoker),"POST",["grants","revoke"],{body:{actorId:randomUUID(),reason:"unknown person"}})).body.error,"grant_not_found");
 const r=await call(id(revoker),"POST",["grants","revoke"],{body:{actorId:nurse,reason:"  left the ward  "}});
 assert.deepEqual([r.status,r.body.grantRevision],[200,"2"]);
 assert.equal((await call(id(revoker),"POST",["grants","revoke"],{body:{actorId:nurse,reason:"left the ward again"}})).body.grantRevision,"2","already revoked: no second reason row");
 const after=(await call(id(revoker),"GET",["grants"])).body.items.find(x=>x.actor_id===nurse);
 assert.equal(after.active,false);assert.equal(after.revocation_reason,"left the ward");
 assert.equal(run(`SET ROLE medicuria_identity_admin_owner;SELECT set_config('medicuria.cell','${cell}',false);SELECT count(*) FROM medicuria_identity.grant_revocation_reasons;`).split("\n").pop(),"1");
 assert.match(run(`SET ROLE medicuria_identity_admin_owner;SELECT set_config('medicuria.cell','${cell}',false);UPDATE medicuria_identity.grant_revocation_reasons SET reason='tamper tamper';`,{fail:true}),/append-only/);
 const audit=(await call(id(revoker),"GET",["audit"])).body.items;
 assert.deepEqual(audit.map(a=>a.kind).filter(k=>k!=="GRANT_REQUESTED").sort(),["GRANT_APPROVED","GRANT_REJECTED","GRANT_REVOKED"]);
 for(let i=0;i<audit.length-1;i++)assert.equal(audit[i].prev_hash,audit[i+1].entry_hash,"hash chain links");
 // The revoker holds no authority in the second facility: reads are refused there, not answered with an empty list.
 for(const route of ["grants","audit","requests"]){
  const denied=await call(id(revoker,fac2),"GET",[route]);
  assert.equal(denied.status,403);assert.equal(denied.body.error,"authority_denied");
 }
 // The checker does hold an authority in the second facility and still sees nothing of the first one.
 assert.equal((await call(id(checker,fac2),"GET",["grants"])).body.items.length,0,"other facility sees nothing");
 assert.equal((await call(id(checker,fac2),"GET",["audit"])).body.items.length,0);
});

test("service fails closed: no pool, bad identity, DB unavailable maps to 503",async()=>{
 assert.throws(()=>createGrantAdminService({pool:null}),/grant_admin_not_configured/);
 const svc=createGrantAdminService({pool});
 await assert.rejects(()=>svc.listGrants({adminId:"x",cell,facility:fac}),/identity_denied/);
 const dead=new pg.Pool({...cfg,port:1,user:"m33_test_admin_login",password:PW,connectionTimeoutMillis:500});
 const r=await handleGrantAdmin({method:"GET",segments:["grants"],identity:id(maker),service:createGrantAdminService({pool:dead})});
 assert.equal(r.status,503);await dead.end();
});

test("sync feed: writer is a distinct authority, idempotent, monotonic, propagates revocation",async()=>{
 await assert.rejects(()=>syncWorkforceGrantFeed({feedClient:feed,writerClient:feed,cells:[cell]}),/distinct/);
 await assert.rejects(()=>syncWorkforceGrantFeed({feedClient:feed,writerClient:writer,cells:[]}),/explicit_cell_list/);
 await assert.rejects(()=>syncWorkforceGrantFeed({feedClient:feed,writerClient:writer,cells:["x"]}),/explicit_cell_list/);
 const opsRead=sql=>run(`SET ROLE medicuria_operations_runtime;SELECT set_config('medicuria.cell','${cell}',false);SELECT set_config('medicuria.facility','${fac}',false);${sql}`).split("\n").pop();
 assert.equal(opsRead("SELECT count(*) FROM medicuria_operations.workforce_grants;"),"0");
 const first=await syncWorkforceGrantFeed({feedClient:feed,writerClient:writer,cells:[cell]});
 assert.deepEqual(first,{read:1,applied:1,skipped:0});
 const again=await syncWorkforceGrantFeed({feedClient:feed,writerClient:writer,cells:[cell]});
 assert.deepEqual(again,{read:1,applied:0,skipped:1},"replay is a no-op");
 // after revocation (revision 2, active=false) the operations row must read inactive with revision 2
 assert.equal(opsRead(`SELECT grant_revision||':'||active FROM medicuria_operations.workforce_grants WHERE actor_id='${nurse}';`),"2:false");
 // exactness: operations row equals the feed row, including microsecond reviewed_at
 const a=run(`SET ROLE medicuria_identity_admin_owner;SELECT set_config('medicuria.cell','${cell}',false);SELECT reviewed_at::text||permissions::text||approved_by||source_ref FROM medicuria_identity.workforce_grants_feed WHERE actor_id='${nurse}';`).split("\n").pop();
 assert.equal(opsRead(`SELECT reviewed_at::text||permissions::text||approved_by||source_ref FROM medicuria_operations.workforce_grants WHERE actor_id='${nurse}';`),a);
 // stale revision never overwrites
 await writer.query("BEGIN");await writer.query("SET LOCAL ROLE medicuria_operations_grant_sync");
 await writer.query("SELECT set_config('medicuria.cell',$1,true),set_config('medicuria.facility',$2,true)",[cell,fac]);
 const stale=await writer.query(`SELECT medicuria_operations.apply_workforce_grant_feed_row($1,$2,$3,1,ARRAY['ops.stock.read'],true,now(),now()+interval '1 hour',now()+interval '1 hour',$4,'stale',now()) AS a`,[cell,fac,nurse,checker]);
 assert.equal(stale.rows[0].a,false);
 await writer.query("ROLLBACK");
 assert.equal(opsRead(`SELECT grant_revision||':'||active FROM medicuria_operations.workforce_grants WHERE actor_id='${nurse}';`),"2:false");
});

test("authority separation on the operations table: runtime stays read-only; sync is scoped, cannot delete",async()=>{
 const sc=`SELECT set_config('medicuria.cell','${cell}',false);SELECT set_config('medicuria.facility','${fac}',false);`;
 const ins=`INSERT INTO medicuria_operations.workforce_grants VALUES('${cell}','${fac}','${randomUUID()}',1,ARRAY['x'],true,now(),now()+interval '1 hour',now()+interval '1 hour','${checker}','s',now());`;
 assert.match(run(`SET ROLE medicuria_operations_runtime;${sc}${ins}`,{fail:true}),/permission denied/i);
 assert.match(run(`SET ROLE medicuria_operations_runtime;${sc}UPDATE medicuria_operations.workforce_grants SET active=true;`,{fail:true}),/permission denied/i);
 assert.match(run(`SET ROLE medicuria_operations_grant_sync;${sc}DELETE FROM medicuria_operations.workforce_grants;`,{fail:true}),/permission denied/i);
 assert.match(run(`SET ROLE medicuria_operations_grant_sync;${sc}UPDATE medicuria_operations.workforce_grants SET actor_id=gen_random_uuid();`,{fail:true}),/permission denied/i);
 assert.equal(run("SET ROLE medicuria_operations_grant_sync;SELECT count(*) FROM medicuria_operations.workforce_grants;"),"0","unscoped sync sees nothing");
 assert.match(run(`SET ROLE medicuria_operations_grant_sync;SELECT set_config('medicuria.cell','${cell}',false);SELECT set_config('medicuria.facility','${randomUUID()}',false);${ins}`,{fail:true}),/row-level security/i);
 assert.equal(run(`SELECT has_table_privilege('medicuria_operations_runtime','medicuria_operations.workforce_grants','INSERT')::text||has_table_privilege('medicuria_operations_runtime','medicuria_operations.workforce_grants','UPDATE')::text`),"falsefalse");
 // feed reader is read-only on identity
 assert.match(run(`SET ROLE medicuria_identity_grant_feed_reader;SELECT set_config('medicuria.cell','${cell}',false);DELETE FROM medicuria_identity.workforce_grants;`,{fail:true}),/permission denied/i);
});

const dir=mkdtempSync(join(tmpdir(),"m33-grant-sync-"));
test.after(()=>rmSync(dir,{recursive:true,force:true}));
writeFileSync(join(dir,"pw"),PW+"\n",{mode:0o600});
const syncEnv=(over={})=>{
 const e={MEDICURIA_GRANT_SYNC_CELLS:cell,MEDICURIA_GRANT_SYNC_INTERVAL_SECONDS:"5",MEDICURIA_GRANT_SYNC_MAX_AGE_SECONDS:"10",
  MEDICURIA_GRANT_SYNC_STATUS_FILE:join(dir,"status.json")};
 for(const [lane,user] of [["FEED","m33_test_feed_login"],["OPERATIONS","m33_test_sync_login"]])
  Object.assign(e,{["MEDICURIA_GRANT_SYNC_"+lane+"_HOST"]:cfg.host,["MEDICURIA_GRANT_SYNC_"+lane+"_PORT"]:String(cfg.port),
   ["MEDICURIA_GRANT_SYNC_"+lane+"_DATABASE"]:cfg.database,["MEDICURIA_GRANT_SYNC_"+lane+"_USER"]:user,["MEDICURIA_GRANT_SYNC_"+lane+"_PASSWORD_FILE"]:join(dir,"pw")});
 return {...e,...over};
};
/** Runs the process entry point against the disposable database, which has no TLS. */
const worker=async(mode,env=syncEnv(),seams={})=>{
 const lines=[];
 const exit=await syncMain(mode,env,{ssl:false,log:m=>lines.push(m),...seams});
 return {exit,lines,last:lines.at(-1)};
};
const opsRow=actor=>run(`SET ROLE medicuria_operations_runtime;SELECT set_config('medicuria.cell','${cell}',false);SELECT set_config('medicuria.facility','${fac}',false);
 SELECT grant_revision||':'||active FROM medicuria_operations.workforce_grants WHERE actor_id='${actor}';`).split("\n").pop();

test("grant sync worker: approval and revocation on the admin API both reach operations-core while the loop runs",async()=>{
 const person=randomUUID(),key=randomUUID();
 await call(id(maker),"POST",["requests"],{key,body:{actorId:person,permissions:["ops.stock.read"],...T()}});
 assert.equal((await call(id(checker),"POST",["requests",key,"decision"],{body:{decision:"approve"}})).status,200);
 const seen=[];
 let passes=0;
 const r=await worker("run",syncEnv(),{stopped:()=>passes>=2,sleep:async ms=>{
  assert.equal(ms,5000,"configured interval");
  seen.push(opsRow(person));
  passes++;
  if(passes===1)assert.equal((await call(id(revoker),"POST",["grants","revoke"],{body:{actorId:person,reason:"left the hospital"}})).status,200);
 }});
 assert.equal(r.exit,0);
 assert.deepEqual(seen,["1:true","2:false"]);
 assert.equal((await worker("status")).exit,0);
 assert.equal((await worker("status",syncEnv(),{clock:()=>Date.now()+11_000})).exit,1,"older than the limit");
 assert.equal((await worker("status",syncEnv({MEDICURIA_GRANT_SYNC_STATUS_FILE:join(dir,"none")}))).exit,1,"never succeeded");
 assert.equal((await worker("once")).exit,0);
});

test("grant sync worker: an unreadable feed ends the loop with exit 1 after the staleness limit, and recovery is possible before it",async()=>{
 run("REVOKE SELECT ON medicuria_identity.workforce_grants_feed FROM medicuria_identity_grant_feed_reader;");
 try{
  let now=Date.now();
  const r=await worker("run",syncEnv(),{clock:()=>now,sleep:async ms=>{now+=ms;}});
  assert.equal(r.exit,1);
  assert.deepEqual(r.lines[0],{event:"grant_sync_clinical_not_connected"},"an installation without the clinical connection says so once");
  assert.deepEqual(r.lines.slice(1).map(l=>l.code),["feed_unreadable:42501","feed_unreadable:42501","feed_unreadable:42501","feed_unreadable:42501","grant_sync_stale"]);
  assert.equal((await worker("once")).exit,1);
  assert.equal((await worker("check")).last.code,"feed_grants");
 }finally{run("GRANT SELECT ON medicuria_identity.workforce_grants_feed TO medicuria_identity_grant_feed_reader;");}
 assert.equal((await worker("once")).exit,0);
 const down=await worker("once",syncEnv({MEDICURIA_GRANT_SYNC_OPERATIONS_PORT:"1"}));
 assert.deepEqual([down.exit,down.last.code],[1,"operations_unavailable"]);
});

test("grant sync worker: a feed behind operations, for example after a restore, fails the pass but other facilities still receive revocations",async()=>{
 const person=randomUUID(),other=randomUUID();
 run(`INSERT INTO medicuria_identity.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref)
  SELECT '${cell}',f::uuid,a::uuid,1,ARRAY['ops.stock.read'],true,now(),now()+interval '1 hour',now()+interval '1 hour','${checker}','t' FROM (VALUES('${fac}','${person}'),('${fac2}','${other}')) v(f,a);`);
 assert.equal((await worker("once")).exit,0);
 run(`UPDATE medicuria_operations.workforce_grants SET grant_revision=9 WHERE actor_id='${person}';
  UPDATE medicuria_identity.workforce_grants SET active=false,grant_revision=2 WHERE actor_id='${other}';`);
 try{
  const r=await worker("once");
  assert.deepEqual([r.exit,r.last.code],[1,"feed_behind_operations"]);
  assert.equal(run(`SELECT grant_revision||':'||active FROM medicuria_operations.workforce_grants WHERE actor_id='${other}';`),"2:false");
 }finally{run(`UPDATE medicuria_operations.workforce_grants SET grant_revision=1 WHERE actor_id='${person}';`);}
 run(`INSERT INTO medicuria_operations.workforce_grants VALUES('${cell}','${fac}','${randomUUID()}',1,ARRAY['x'],true,now(),now()+interval '1 hour',now()+interval '1 hour','${checker}','seeded',now());`);
 const seeded=await worker("once");
 assert.equal(seeded.exit,0);
 assert.deepEqual(seeded.lines[0],{event:"grant_sync_rows_not_in_feed",facility:fac,rows:1});
});

test("grant sync worker: rows M33 does not know are deactivated only when switched on, never from a feed that is behind",async()=>{
 const person=randomUUID(),stray=randomUUID(),elsewhere=randomUUID(),facX=randomUUID();
 const on=syncEnv({MEDICURIA_GRANT_SYNC_DEACTIVATE_NOT_IN_FEED:"true"});
 const ops=(f,a)=>`('${cell}','${f}','${a}',3,ARRAY['x'],true,now(),now()+interval '1 hour',now()+interval '1 hour','${checker}','seeded',now())`;
 run(`INSERT INTO medicuria_identity.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref)
  VALUES('${cell}','${fac}','${person}',1,ARRAY['ops.stock.read'],true,now(),now()+interval '1 hour',now()+interval '1 hour','${checker}','t');
  INSERT INTO medicuria_operations.workforce_grants VALUES${ops(fac,stray)},${ops(facX,elsewhere)};`);
 assert.equal((await worker("once")).exit,0);
 assert.equal(opsRow(stray),"3:true","off by default");
 run(`UPDATE medicuria_operations.workforce_grants SET grant_revision=9 WHERE actor_id='${person}';`);
 try{
  assert.equal((await worker("once",on)).exit,1);
  assert.equal(opsRow(stray),"3:true","feed behind operations");
 }finally{run(`UPDATE medicuria_operations.workforce_grants SET grant_revision=1 WHERE actor_id='${person}';`);}
 const r=await worker("once",on);
 assert.equal(r.exit,0);
 assert.equal(r.lines[0].event,"grant_sync_rows_deactivated");
 assert.equal(opsRow(stray),"3:false");
 assert.equal(opsRow(person),"1:true");
 assert.equal(run(`SELECT active::text FROM medicuria_operations.workforce_grants WHERE actor_id='${elsewhere}';`),"true","a facility without any feed row is left alone");
 // This database has no job tables (job_roles_v1.sql, operations V1323), so each process says once that job holders are skipped. Nothing else is
 // reported: no row is deactivated or applied again.
 const idle=await worker("once",on);
 assert.deepEqual(idle.lines.map(({event,code,applied})=>({event,code,applied})),
  [{event:"grant_sync_job_holders_skipped",code:"42P01",applied:undefined},{event:"grant_sync_pass",code:undefined,applied:0}],"nothing left to do");
 assert.equal((await worker("once",syncEnv({MEDICURIA_GRANT_SYNC_DEACTIVATE_NOT_IN_FEED:"yes"}))).last.code,"invalid_setting:MEDICURIA_GRANT_SYNC_DEACTIVATE_NOT_IN_FEED");
});

test("grant sync worker: a seeded row with the same revision but other authority fails the pass instead of hiding the M33 decision",async()=>{
 const person=randomUUID();
 run(`INSERT INTO medicuria_operations.workforce_grants VALUES('${cell}','${fac}','${person}',1,ARRAY['x'],true,now(),now()+interval '1 hour',now()+interval '1 hour','${checker}','seeded',now());
  INSERT INTO medicuria_identity.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref)
  VALUES('${cell}','${fac}','${person}',1,ARRAY['ops.stock.read'],true,now(),now()+interval '1 hour',now()+interval '1 hour','${checker}','t');`);
 assert.deepEqual((await worker("once")).last.code,"feed_revision_conflict");
 run(`UPDATE medicuria_identity.workforce_grants SET grant_revision=2 WHERE actor_id='${person}';`);
 assert.equal((await worker("once")).exit,0);
});

test("grant sync worker: only restricted distinct logins, safe settings and verified TLS; the preflight is read-only",async()=>{
 assert.deepEqual((await worker("check")).last,{event:"grant_sync_check",ok:true});
 const code=async over=>{const r=await worker("once",syncEnv(over));assert.equal(r.exit,1);return r.last.code;};
 assert.equal(await code({MEDICURIA_GRANT_SYNC_OPERATIONS_USER:"m33_test_feed_login"}),"distinct_logins_required");
 assert.equal(await code({MEDICURIA_GRANT_SYNC_FEED_USER:"m33_test_admin_login"}),"feed_login_not_restricted");
 assert.equal(await code({MEDICURIA_GRANT_SYNC_CELLS:""}),"invalid_setting:MEDICURIA_GRANT_SYNC_CELLS");
 run("GRANT medicuria_operations_runtime TO m33_test_sync_login WITH INHERIT FALSE, SET TRUE;");
 try{assert.equal(await code({}),"operations_login_not_restricted");}finally{run("REVOKE medicuria_operations_runtime FROM m33_test_sync_login;");}
 run("GRANT INSERT ON medicuria_operations.workforce_grants TO medicuria_operations_runtime;");
 try{assert.equal((await worker("check")).last.code,"operations_grants");}finally{run("REVOKE INSERT ON medicuria_operations.workforce_grants FROM medicuria_operations_runtime;");}
 assert.deepEqual(syncSettings({}),{interval:15,maxAge:120,deactivateUnfed:false,keepSourceRef:null,statusFile:"/tmp/grant-sync-status.json"});
 for(const bad of [{MEDICURIA_GRANT_SYNC_INTERVAL_SECONDS:"4"},{MEDICURIA_GRANT_SYNC_INTERVAL_SECONDS:"301"},{MEDICURIA_GRANT_SYNC_MAX_AGE_SECONDS:"29"},
  {MEDICURIA_GRANT_SYNC_MAX_AGE_SECONDS:"901"},{MEDICURIA_GRANT_SYNC_INTERVAL_SECONDS:"x"}])assert.throws(()=>syncSettings(bad),/invalid_setting/);
 // the real process: no CA, then a server without the trusted certificate
 const spawn=over=>spawnSync(process.execPath,["services/identity/sync/workforce_grant_sync_main.mjs","once"],{cwd:new URL("..",import.meta.url),encoding:"utf8",env:{...process.env,...syncEnv(over)},timeout:30000});
 assert.match(spawn({}).stdout,/missing_setting:MEDICURIA_GRANT_SYNC_CA_FILE/);
 const refused=spawn({MEDICURIA_GRANT_SYNC_CA_FILE:join(dir,"pw")});
 assert.deepEqual([refused.status,refused.stderr],[1,""]);
 assert.match(refused.stdout,/feed_unavailable/);
 assert.ok(!refused.stdout.includes(PW)&&!refused.stdout.includes(cfg.host));
});
