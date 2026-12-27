/**
 * M33 screens (S01/S02/S04/S06/S07+G-S09) HTTP core + service against a real disposable PostgreSQL.
 * Requires MEDICURIA_POSTGRES_INTEGRATION=1, superuser in PG* env, and `pg` (npm i --no-save pg@8.23.1).
 * No database mocks; only the P03 verifier function is injected for the identity test.
 */
import {IdentityDenied} from "../apps/web/lib/verified-oidc-session.mjs";
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {randomUUID,randomBytes} from "node:crypto";
import pg from "pg";
import {createPostgresStaffSessionStore} from "../apps/web/lib/postgres-staff-session-store.mjs";
import {requireAuditedStaffLogout} from "../apps/web/lib/audited-staff-logout.mjs";
import {revokeStaffRequestSession} from "../apps/web/lib/oidc-session-reauthorization.mjs";
import {STAFF_TICKET_COOKIE} from "../apps/web/lib/opaque-staff-session.mjs";
import {handleScreens,resolveAdminIdentity} from "../apps/web/lib/identity-and-access/screens-http.mjs";
import {createScreensService} from "../apps/web/lib/identity-and-access/screens-service.mjs";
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
const onboarder=randomUUID(),verifier=randomUUID(),privReq=randomUUID(),privApp=randomUUID(),sessAdm=randomUUID(),
 nobody=randomUUID(),subj=randomUUID(),subj2=randomUUID(),nurse=randomUUID(),bgRev=randomUUID();
const PW="m33s-test-only";
let pool;
const id=(adminId,facility=fac)=>({adminId,cell,facility});
const call=(identity,method,segments,{body,key}={})=>handleScreens({method,segments,body,idempotencyKey:key,identity,
 service:createScreensService({pool})});
const future=h=>new Date(Date.now()+h*3600e3).toISOString();
const owner=`SET ROLE medicuria_identity_m33_screens_owner;SELECT set_config('medicuria.cell','${cell}',false);`;

test("setup: both scripts applied twice as non-superuser owner; forced RLS; nothing seeded",async()=>{
 run(`DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_m33_screens_owner') THEN CREATE ROLE medicuria_identity_m33_screens_owner NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_m33_screens_runtime') THEN CREATE ROLE medicuria_identity_m33_screens_runtime NOLOGIN NOINHERIT NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_break_glass_runtime') THEN CREATE ROLE medicuria_identity_break_glass_runtime NOLOGIN NOINHERIT NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='m33s_test_login') THEN CREATE ROLE m33s_test_login LOGIN PASSWORD '${PW}' NOINHERIT NOSUPERUSER NOBYPASSRLS; END IF;
 END $$;
 CREATE SCHEMA IF NOT EXISTS medicuria_identity; ALTER SCHEMA medicuria_identity OWNER TO medicuria_identity_m33_screens_owner;
 GRANT medicuria_identity_m33_screens_runtime,medicuria_identity_break_glass_runtime TO m33s_test_login WITH INHERIT FALSE,SET TRUE;`);
 run(file("services/identity/db/staff_sessions_v1.sql"));
 for(const f of ["services/identity/db/break_glass_v1.sql","services/identity/db/break_glass_audit_reader_v1.sql","services/identity/db/m33_screens_v1.sql","services/identity/db/m33_p03_session_registry_v1.sql"]){
  run(owner+"\n"+file(f));run(owner+"\n"+file(f));
 }
 assert.equal(run(`SELECT count(*) FROM pg_class WHERE relnamespace='medicuria_identity'::regnamespace AND relname IN
  ('m33_authorities','m33_role_catalog','m33_procedure_catalog','workforce_accounts','clinical_privileges','staff_session_registry','m33_screens_audit')
  AND relrowsecurity AND relforcerowsecurity`),"7");
 assert.equal(run("SELECT count(*) FROM medicuria_identity.m33_authorities"),"0");
 assert.equal(run("SELECT count(*) FROM medicuria_identity.m33_role_catalog")+run("SELECT count(*) FROM medicuria_identity.m33_procedure_catalog"),"00");
 pool=new pg.Pool({...cfg,user:"m33s_test_login",password:PW,max:4});
 run(owner+`INSERT INTO medicuria_identity.m33_authorities VALUES
   ('${cell}','${fac}','${onboarder}',true,false,false,false,false,true,now()+interval '1 day'),
   ('${cell}','${fac}','${verifier}',false,true,false,false,false,true,now()+interval '1 day'),
   ('${cell}','${fac}','${privReq}',false,false,true,false,false,true,now()+interval '1 day'),
   ('${cell}','${fac}','${privApp}',false,false,false,true,false,true,now()+interval '1 day'),
   ('${cell}','${fac}','${sessAdm}',false,false,false,false,true,true,now()+interval '1 day');
  INSERT INTO medicuria_identity.m33_role_catalog VALUES('${cell}','nurse.ward');
  INSERT INTO medicuria_identity.m33_procedure_catalog VALUES('${cell}','proc.alpha');
  INSERT INTO medicuria_identity.bg_authorities VALUES
   ('${cell}','${fac}','${nurse}',true,false,true,now()+interval '1 day'),
   ('${cell}','${fac}','${bgRev}',false,true,true,now()+interval '1 day');
  INSERT INTO medicuria_identity.bg_eligible_permissions VALUES('${cell}','patient.summary.read');`);
});

test("runtime has no direct DML and nothing visible without scope",()=>{
 assert.match(run(`SET ROLE medicuria_identity_m33_screens_runtime;INSERT INTO medicuria_identity.workforce_accounts(account_id,cell_id,facility_id,subject_id,organization,evidence_ref,contact_ref,employment_ref,expires_at,submitted_by) VALUES(gen_random_uuid(),'${cell}','${fac}',gen_random_uuid(),'o','e','c','m',now(),gen_random_uuid());`,{fail:true}),/permission denied/i);
 assert.equal(run("SET ROLE medicuria_identity_m33_screens_runtime;SELECT count(*) FROM medicuria_identity.m33_authorities;"),"0");
});

test("identity: only a verified session yields identity; unauthenticated and unconfigured fail closed",async()=>{
 await assert.rejects(resolveAdminIdentity("",{issuer:"i",audience:"a"}),/identity_denied/);
 await assert.rejects(resolveAdminIdentity("t",{issuer:"i",audience:"a",verify:async()=>{throw new IdentityDenied("x");}}),/identity_denied/);
 // A session nobody could check is not a refused one.
 await assert.rejects(resolveAdminIdentity("t",{issuer:"i",audience:"a",verify:async()=>{throw Error("x");}}),/identity_unavailable/);
 const ok=await resolveAdminIdentity("t",{issuer:"i",audience:"a",verify:async()=>({userId:onboarder,scope:cell+"/"+fac})});
 assert.deepEqual({...ok},{adminId:onboarder,cell,facility:fac});
 assert.equal((await call(null,"GET",["accounts"])).status,401);
 assert.equal((await handleScreens({method:"GET",segments:["accounts"],identity:id(onboarder),service:null})).status,503);
 assert.equal((await call(id(onboarder),"GET",["nope"])).status,404);
 assert.equal((await call(id(onboarder),"PUT",["accounts"])).status,405);
});

test("S02 accounts: strict body, maker-checker, idempotency, catalogs fail closed, final decisions",async()=>{
 const acc=randomUUID();
 const body={subjectId:subj,organization:"Org A",evidenceRef:"ev-1",contactRef:"ct-1",employmentRef:"em-1",roles:["nurse.ward"],expiresAt:future(48)};
 assert.equal((await call(id(onboarder),"POST",["accounts"],{body:{...body,cellId:cell},key:acc})).status,400);
 assert.equal((await call(id(onboarder),"POST",["accounts"],{body:{...body,submittedBy:nobody},key:acc})).status,400);
 assert.equal((await call(id(onboarder),"POST",["accounts"],{body})).status,422,"idempotency key required");
 assert.equal((await call(id(onboarder),"POST",["accounts"],{body:{...body,expiresAt:"nope"},key:acc})).status,422);
 assert.equal((await call(id(nobody),"POST",["accounts"],{body,key:acc})).body.error,"authority_denied");
 assert.equal((await call(id(verifier),"POST",["accounts"],{body,key:acc})).body.error,"authority_denied","verifier lacks onboard");
 assert.equal((await call(id(onboarder),"POST",["accounts"],{body:{...body,roles:["ghost.role"]},key:randomUUID()})).body.error,"unknown_role");
 assert.equal((await call(id(onboarder),"POST",["accounts"],{body:{...body,subjectId:onboarder},key:randomUUID()})).body.error,"self_onboard_forbidden");
 assert.equal((await call(id(onboarder),"POST",["accounts"],{body:{...body,expiresAt:new Date(Date.now()-1000).toISOString()},key:randomUUID()})).body.error,"invalid_request");
 const r=await call(id(onboarder),"POST",["accounts"],{body,key:acc});
 assert.equal(r.status,201);assert.equal(r.body.accountId,acc);
 assert.equal((await call(id(onboarder),"POST",["accounts"],{body,key:acc})).status,201,"identical replay");
 assert.equal((await call(id(onboarder),"POST",["accounts"],{body:{...body,organization:"Other"},key:acc})).body.error,"idempotency_conflict");
 assert.equal((await call(id(onboarder),"POST",["accounts"],{body,key:randomUUID()})).status,409,"one account per subject");
 assert.equal(run(`SELECT count(*) FROM medicuria_identity.m33_screens_audit WHERE kind='ACCOUNT_SUBMITTED'`),"1","replay not double-audited");
 // verification
 const v=p=>["accounts",acc,"verify"];
 assert.equal((await call(id(onboarder),"POST",v(),{body:{decision:"approve"}})).body.error,"authority_denied");
 assert.equal((await call(id(verifier),"POST",v(),{body:{decision:"maybe"}})).status,422);
 assert.equal((await call(id(verifier),"POST",v(),{body:{decision:"approve",verifiedBy:verifier}})).status,400);
 run(owner+`INSERT INTO medicuria_identity.m33_authorities VALUES('${cell}','${fac}','${subj}',false,true,false,false,false,true,now()+interval '1 day');`);
 assert.equal((await call(id(subj),"POST",v(),{body:{decision:"approve"}})).body.error,"maker_checker_violation","subject cannot verify self");
 run(owner+`UPDATE medicuria_identity.m33_authorities SET can_verify=true WHERE admin_id='${onboarder}'`);
 assert.equal((await call(id(onboarder),"POST",v(),{body:{decision:"approve"}})).body.error,"maker_checker_violation","submitter cannot verify");
 assert.equal((await call(id(verifier,fac2),"POST",v(),{body:{decision:"approve"}})).body.error,"authority_denied","other facility");
 assert.deepEqual((await call(id(verifier),"POST",v(),{body:{decision:"approve"}})).body,{status:"ACTIVE"});
 assert.deepEqual((await call(id(verifier),"POST",v(),{body:{decision:"approve"}})).body,{status:"ACTIVE"},"replay");
 assert.equal((await call(id(verifier),"POST",v(),{body:{decision:"reject"}})).body.error,"invalid_transition","final");
 assert.equal((await call(id(verifier),"POST",["accounts",randomUUID(),"verify"],{body:{decision:"approve"}})).status,404);
 const list=(await call(id(verifier),"GET",["accounts"])).body.items;
 assert.equal(list.length,1);assert.equal(list[0].status,"ACTIVE");
 assert.equal((await call(id(verifier,fac2),"GET",["accounts"])).body.items?.length??0,0,"facility isolation");
 assert.match(run(owner+`UPDATE medicuria_identity.workforce_accounts SET organization='x'`,{fail:true}),/ACCOUNT_IMMUTABLE/);
 assert.match(run(owner+`DELETE FROM medicuria_identity.workforce_accounts`,{fail:true}),/deletion forbidden/);
 // reject path on a second subject
 const acc2=randomUUID();
 await call(id(onboarder),"POST",["accounts"],{body:{...body,subjectId:subj2,roles:[]},key:acc2});
 assert.deepEqual((await call(id(verifier),"POST",["accounts",acc2,"verify"],{body:{decision:"reject"}})).body,{status:"REJECTED"});
});

test("S04 privileges: catalog, active account, maker-checker, reject needs note, final",async()=>{
 const p=randomUUID();
 const body={subjectId:subj,procedureCode:"proc.alpha",credentialRef:"cred-1",evidenceRef:"ev-9",validFrom:future(1),validUntil:future(500)};
 assert.deepEqual((await call(id(privReq),"GET",["procedures"])).body.items,["proc.alpha"]);
 assert.equal((await call(id(privReq),"POST",["privileges"],{body:{...body,procedureCode:"proc.zzz"},key:randomUUID()})).body.error,"unknown_procedure");
 assert.equal((await call(id(privReq),"POST",["privileges"],{body:{...body,subjectId:subj2},key:randomUUID()})).body.error,"account_not_active","rejected account");
 assert.equal((await call(id(privReq),"POST",["privileges"],{body:{...body,validUntil:body.validFrom},key:randomUUID()})).status,422);
 assert.equal((await call(id(privApp),"POST",["privileges"],{body,key:randomUUID()})).body.error,"authority_denied");
 assert.equal((await call(id(privReq),"POST",["privileges"],{body,key:p})).status,201);
 assert.equal((await call(id(privReq),"POST",["privileges"],{body,key:p})).status,201,"replay");
 assert.equal((await call(id(privReq),"POST",["privileges"],{body:{...body,credentialRef:"c2"},key:p})).body.error,"idempotency_conflict");
 const d=["privileges",p,"decision"];
 assert.equal((await call(id(privReq),"POST",d,{body:{decision:"approve"}})).body.error,"authority_denied");
 run(owner+`UPDATE medicuria_identity.m33_authorities SET can_approve_privilege=true WHERE admin_id='${privReq}'`);
 assert.equal((await call(id(privReq),"POST",d,{body:{decision:"approve"}})).body.error,"maker_checker_violation");
 assert.equal((await call(id(privApp),"POST",d,{body:{decision:"reject"}})).body.error,"reason_required");
 assert.deepEqual((await call(id(privApp),"POST",d,{body:{decision:"approve"}})).body,{status:"APPROVED"});
 assert.equal((await call(id(privApp),"POST",d,{body:{decision:"reject",note:"changed mind"}})).body.error,"invalid_transition");
 const row=(await call(id(privApp),"GET",["privileges"])).body.items[0];
 assert.equal(row.status,"APPROVED");
 assert.match(run(owner+`UPDATE medicuria_identity.clinical_privileges SET procedure_code='proc.alpha',valid_until=valid_until+interval '1 day'`,{fail:true}),/PRIVILEGE_IMMUTABLE/);
});

test("S06 sessions: registry list, reason mandatory, authority, idempotent revoke, usable() fails closed",async()=>{
 const s1=randomUUID(),s2=randomUUID(),s3=randomUUID();
 assert.deepEqual((await call(id(sessAdm),"GET",["sessions"])).body.items,[],"empty registry is an empty list, not an error");
 run(owner+`INSERT INTO medicuria_identity.staff_session_registry VALUES
  ('${s1}','${cell}','${fac}','${nurse}','webauthn',now()-interval '5 minutes',now(),now()+interval '5 minutes',NULL,NULL,NULL),
  ('${s2}','${cell}','${fac2}','${nurse}',NULL,now(),now(),now()+interval '5 minutes',NULL,NULL,NULL);`);
 const list=(await call(id(sessAdm),"GET",["sessions"])).body.items;
 assert.equal(list.length,1);assert.equal(list[0].active,true);assert.equal(list[0].session_ref,s1);
 assert.equal((await call(id(nobody),"GET",["sessions"])).status,403);
 const limitTo=`SET ROLE medicuria_identity_m33_screens_runtime;SET medicuria.cell='${cell}'; SET medicuria.actor='${sessAdm}';`;
 assert.equal(run(limitTo+`SELECT count(*) FROM medicuria_identity.staff_session_registry`),"0");
 assert.equal(run(limitTo+`SET medicuria.facility='${fac}';SELECT count(*) FROM medicuria_identity.staff_session_registry`),"1");
 assert.equal(run(limitTo+`SET medicuria.facility='${fac2}';SELECT count(*) FROM medicuria_identity.staff_session_registry`),"0");
 const rv=["sessions",s1,"revoke"];
 assert.equal((await call(id(nobody),"POST",rv,{body:{reason:"compromised laptop"}})).body.error,"authority_denied");
 assert.equal((await call(id(sessAdm),"POST",rv,{body:{reason:"x"}})).status,422);
 assert.equal((await call(id(sessAdm),"POST",rv,{body:{}})).status,422);
 assert.equal((await call(id(sessAdm),"POST",["sessions",s2,"revoke"],{body:{reason:"cross facility"}})).status,404,"other facility session invisible");
 assert.equal((await call(id(sessAdm),"POST",["sessions",randomUUID(),"revoke"],{body:{reason:"unknown one"}})).status,404);
 assert.equal(run(owner+`SELECT medicuria_identity.staff_session_usable('${cell}','${fac}','${s1}')`).split("\n").pop(),"t");
 assert.equal((await call(id(sessAdm),"POST",rv,{body:{reason:"compromised laptop"}})).status,200);
 assert.equal((await call(id(sessAdm),"POST",rv,{body:{reason:"compromised laptop"}})).status,200,"idempotent");
 assert.equal(run(`SELECT count(*) FROM medicuria_identity.m33_screens_audit WHERE kind='SESSION_REVOKED'`),"1");
 assert.equal(run(owner+`SELECT medicuria_identity.staff_session_usable('${cell}','${fac}','${s1}')`).split("\n").pop(),"f");
 assert.equal(run(owner+`SELECT medicuria_identity.staff_session_usable('${cell}','${fac}','${s3}')`).split("\n").pop(),"f","unknown fails closed");
 const after=(await call(id(sessAdm),"GET",["sessions"])).body.items[0];
 assert.equal(after.active,false);assert.equal(after.revoke_reason,"compromised laptop");
 assert.match(run(owner+`UPDATE medicuria_identity.staff_session_registry SET revoked_at=NULL,revoked_by=NULL,revoke_reason=NULL WHERE session_ref='${s1}'`,{fail:true}),/REVOCATION_FINAL|check/i);
});

test("M33 session administration revokes the selected live P03 ticket across connections and restarts",async()=>{
 run(`CREATE ROLE m33_p03_ticket_login LOGIN PASSWORD '${PW}' NOINHERIT NOSUPERUSER NOBYPASSRLS;
 GRANT medicuria_staff_session_runtime TO m33_p03_ticket_login WITH INHERIT FALSE,SET TRUE;`);
 const tickets=new pg.Pool({...cfg,user:"m33_p03_ticket_login",password:PW,max:3,options:"-c role=medicuria_staff_session_runtime"});
 try{
  const env={MEDICURIA_STAFF_TOKEN_WRAP_KEY:randomBytes(32).toString("hex"),MEDICURIA_CELL_ID:cell,MEDICURIA_EXPECTED_FACILITY_ID:fac};
  const store=overrides=>createPostgresStaffSessionStore(tickets,{env:{...env,...overrides}});
  const now=Date.now(),actor=randomUUID();
  const record={actorId:actor,tenantId:randomUUID(),facilityId:fac,shiftId:randomUUID(),subject:"synthetic-staff",
   role:"nurse",revision:1,capabilities:["patient:view"],bearer:"test.only.fixture",issuedAt:now,expiresAt:now+240000};
  const sessionRows=async()=>(await call(id(sessAdm),"GET",["sessions"])).body.items.filter(row=>row.actor_id===actor);
  const first=await store().issue(record),[firstRow]=await sessionRows();
  const sibling=await store().issue(record);
  assert.equal((await sessionRows()).length,2);assert.equal(firstRow.authenticator,"P03_OIDC");
  assert.equal((await store().read(first)).actorId,actor);
  assert.equal(await store({MEDICURIA_CELL_ID:randomUUID()}).read(first),null);
  assert.equal(await store({MEDICURIA_EXPECTED_FACILITY_ID:fac2}).read(first),null);
  const action=["sessions",firstRow.session_ref,"revoke"],body={reason:"Synthetic administrator decision"};
  assert.equal((await call(id(nobody),"POST",action,{body})).status,403);
  assert.ok(await store().read(first));
  assert.equal((await call(id(sessAdm),"POST",action,{body})).status,200);
  assert.equal((await call(id(sessAdm),"POST",action,{body})).status,200);
  assert.deepEqual(await Promise.all([store().read(first),store().read(first)]),[null,null]);
  assert.equal((await store().read(sibling)).actorId,actor);
  assert.equal(await store({MEDICURIA_EXPECTED_FACILITY_ID:fac2}).revoke(sibling),false);
  assert.equal(await store().revoke(sibling),true);
  assert.equal(await store().read(sibling),null);
  assert.ok((await sessionRows()).every(row=>row.active===false));
  assert.equal(run(`SELECT count(*) FROM medicuria_identity.m33_screens_audit WHERE kind='SESSION_REVOKED' AND subject_ref='${firstRow.session_ref}'`),"1");
  await assert.rejects(tickets.query("SELECT actor_id FROM medicuria_identity.staff_session_registry"),/permission denied/i);
  // Signing out after an administrative revocation is a completed no-op. It is not a store failure and leaves the revoked row unchanged.
  const third=await store().issue(record),thirdRow=(await sessionRows()).find(row=>row.active);
  assert.equal((await call(id(sessAdm),"POST",["sessions",thirdRow.session_ref,"revoke"],{body})).status,200);
  const sessionStore=store(),audited=[];
  const logout=requireAuditedStaffLogout({logout:request=>revokeStaffRequestSession(request,{sessionStore})},sessionStore,
   {append:async event=>{audited.push(event);return {eventId:randomUUID()};}},{publicOrigin:"https://staff.medicuria.org/"});
  const request=new Request("https://staff.medicuria.org/api/auth/logout",{method:"POST",
   headers:{origin:"https://staff.medicuria.org",cookie:STAFF_TICKET_COOKIE+"="+third}});
  assert.deepEqual(await logout.logout(request),{revoked:false});
  assert.equal(audited.length,0);
  assert.equal(run(`SELECT signed_out_at IS NULL FROM medicuria_identity.staff_session_registry WHERE session_ref='${thirdRow.session_ref}'`),"t");
 }finally{await tickets.end();}
});

test("S06 every active session stays listed and revocable behind more than 200 newer sessions",async()=>{
 const busy=randomUUID(),oldest=randomUUID();
 run(owner+`INSERT INTO medicuria_identity.m33_authorities VALUES('${cell}','${busy}','${sessAdm}',false,false,false,false,true,true,now()+interval '1 day');
 INSERT INTO medicuria_identity.staff_session_registry(session_ref,cell_id,facility_id,actor_id,created_at,last_activity_at,expires_at)
  VALUES('${oldest}','${cell}','${busy}','${nurse}',now()-interval '5 minutes',now()-interval '5 minutes',now()+interval '4 minutes');
 INSERT INTO medicuria_identity.staff_session_registry(session_ref,cell_id,facility_id,actor_id,created_at,last_activity_at,expires_at)
  SELECT gen_random_uuid(),'${cell}','${busy}',gen_random_uuid(),now(),now(),now()+interval '9 minutes' FROM generate_series(1,250);
 INSERT INTO medicuria_identity.staff_session_registry(session_ref,cell_id,facility_id,actor_id,created_at,last_activity_at,expires_at,signed_out_at)
  SELECT gen_random_uuid(),'${cell}','${busy}',gen_random_uuid(),now(),now(),now()+interval '9 minutes',now() FROM generate_series(1,250);`);
 const items=(await call(id(sessAdm,busy),"GET",["sessions"])).body.items;
 assert.equal(items.filter(row=>row.active).length,251);
 assert.ok(items.some(row=>row.session_ref===oldest));
});

test("S07/G-S09 break-glass: request needs acknowledgement+eligible perms; review by different reviewer after end; final",async()=>{
 const g=randomUUID();
 const body={permissions:["patient.summary.read"],reason:"cardiac arrest, ward lead unreachable",resourceRef:"patient:"+randomUUID(),acknowledged:true};
 assert.equal((await call(id(nurse),"POST",["break-glass"],{body:{...body,resourceRef:"ward 3"},key:g})).body.error,"patient_required");
 assert.deepEqual((await call(id(nurse),"GET",["break-glass-eligible"])).body.items,["patient.summary.read"]);
 assert.equal((await call(id(nurse),"POST",["break-glass"],{body:{...body,acknowledged:false},key:g})).status,422);
 assert.equal((await call(id(nurse),"POST",["break-glass"],{body:{...body,actorId:bgRev},key:g})).status,400,"actor is never supplied by the body");
 assert.equal((await call(id(nurse),"POST",["break-glass"],{body:{...body,reason:"short"},key:g})).status,422);
 assert.equal((await call(id(nurse),"POST",["break-glass"],{body:{...body,permissions:["ops.stock.write"]},key:g})).body.error,"permission_not_eligible");
 assert.equal((await call(id(nobody),"POST",["break-glass"],{body,key:g})).body.error,"authority_denied");
 const r=await call(id(nurse),"POST",["break-glass"],{body,key:g});
 assert.equal(r.status,201);
 assert.equal((await call(id(nurse),"POST",["break-glass"],{body,key:randomUUID()})).body.error,"active_grant_exists");
 const q=(await call(id(bgRev),"GET",["break-glass"])).body.items;
 assert.equal(q.length,1);assert.equal(q[0].currently_active,true);assert.equal(q[0].review_status,"PENDING");
 const rv=["break-glass",g,"review"];
 assert.equal((await call(id(bgRev),"POST",rv,{body:{decision:"ACCEPTED"}})).body.error,"grant_still_active");
 assert.equal((await call(id(nobody),"POST",["break-glass",g,"revoke"],{body:{}})).body.error,"authority_denied");
 assert.equal((await call(id(bgRev),"POST",["break-glass",g,"revoke"],{body:{}})).status,200,"reviewer ends access");
 assert.equal((await call(id(nurse),"POST",rv,{body:{decision:"ACCEPTED"}})).body.error,"authority_denied","actor has no review authority");
 run(owner+`UPDATE medicuria_identity.bg_authorities SET can_review=true WHERE actor_id='${nurse}'`);
 assert.equal((await call(id(nurse),"POST",rv,{body:{decision:"ACCEPTED"}})).body.error,"self_review_forbidden");
 assert.equal((await call(id(bgRev),"POST",rv,{body:{decision:"ESCALATED"}})).status,422,"escalation needs note");
 assert.equal((await call(id(bgRev),"POST",rv,{body:{decision:"MAYBE"}})).status,422);
 assert.equal((await call(id(bgRev),"POST",rv,{body:{decision:"ACCEPTED",reviewer:bgRev}})).status,400);
 assert.deepEqual((await call(id(bgRev),"POST",rv,{body:{decision:"ESCALATED",note:"unclear necessity"}})).body,{status:"ESCALATED"});
 assert.equal((await call(id(bgRev),"POST",rv,{body:{decision:"ACCEPTED"}})).body.error,"invalid_transition","final");
 const after=(await call(id(bgRev),"GET",["break-glass"])).body.items[0];
 assert.equal(after.review_status,"ESCALATED");assert.equal(after.currently_active,false);
 assert.equal(after.no_review_shift_configured,true,"no shift configured is flagged, not invented");
 assert.equal(after.overdue,false,"reviewed grants are not overdue");
});

test("S07 audit reader: hash-chain verified in DB, reviewer-only, facility/cell scoped, redacted, read-only, tamper detected",async()=>{
 const rd=(who,fc=fac)=>call(id(who,fc),"GET",["break-glass-audit"]);
 const a=await rd(bgRev);
 assert.equal(a.status,200);
 assert.equal(a.body.chainOk,true);assert.equal(a.body.firstBadSeq,null);
 const kinds=a.body.entries.map(e=>e.kind).reverse();
 assert.deepEqual(kinds,["BG_REQUESTED","BG_REVOKED","BG_REVIEW_ESCALATED"]);
 assert.equal(a.body.chainLength,"3");
 assert.ok(a.body.entries.every(e=>e.link_ok===true&&e.hash_ok===true&&/^[0-9a-f]{64}$/.test(e.entry_hash)));
 assert.deepEqual(a.body.entries.map(e=>e.seq),["3","2","1"],"newest first");
 const js=JSON.stringify(a.body);
 assert.ok(!js.includes(nurse)&&!js.includes(bgRev),"full actor ids are redacted");
 assert.ok(!js.includes("cardiac")&&!js.includes("unclear necessity"),"no reason or note text");
 assert.equal(a.body.entries[2].actor_ref,nurse.slice(0,8));
 assert.equal((await rd(nobody)).body.error,"authority_denied","non-reviewer is denied");
 assert.equal((await rd(onboarder)).status,403);
 assert.equal((await call(null,"GET",["break-glass-audit"])).status,401);
 // facility isolation: a reviewer of another facility sees none of fac's entries; chain still verifies
 const rev2=randomUUID();
 run(owner+`INSERT INTO medicuria_identity.bg_authorities VALUES('${cell}','${fac2}','${rev2}',false,true,true,now()+interval '1 day')`);
 const b=await rd(rev2,fac2);
 assert.equal(b.status,200);assert.deepEqual(b.body.entries,[]);assert.equal(b.body.chainOk,true);
 // other cell sees nothing and cannot borrow our scope
 const cell2=randomUUID();
 assert.equal((await call({adminId:bgRev,cell:cell2,facility:fac},"GET",["break-glass-audit"])).body.error,"authority_denied");
 // read-only: runtime cannot write the audit
 for(const sql of ["INSERT INTO medicuria_identity.break_glass_audit SELECT * FROM medicuria_identity.break_glass_audit",
  "UPDATE medicuria_identity.break_glass_audit SET kind='BG_USED'","DELETE FROM medicuria_identity.break_glass_audit"]){
  const c=await pool.connect();
  try{await c.query("BEGIN");await c.query("SET LOCAL ROLE medicuria_identity_break_glass_runtime");
   await c.query("SELECT set_config('medicuria.cell',$1,true)",[cell]);
   await assert.rejects(c.query(sql),/permission denied/i);}finally{await c.query("ROLLBACK");c.release();}
 }
 assert.equal((await call(id(bgRev),"POST",["break-glass-audit"],{body:{}})).status,404);
 // tamper (owner, trigger disabled for the test only) must be detected, then restored
 const orig=run(owner+`SELECT entry_hash FROM medicuria_identity.break_glass_audit WHERE cell_id='${cell}' AND seq=2`).slice(-64);
 const t=(h)=>run(owner+`BEGIN;ALTER TABLE medicuria_identity.break_glass_audit DISABLE TRIGGER bg_audit_no_change;
  UPDATE medicuria_identity.break_glass_audit SET entry_hash='${h}' WHERE cell_id='${cell}' AND seq=2;
  ALTER TABLE medicuria_identity.break_glass_audit ENABLE TRIGGER bg_audit_no_change;COMMIT;`);
 t("f".repeat(64));
 const bad=await rd(bgRev);
 assert.equal(bad.body.chainOk,false);assert.equal(bad.body.firstBadSeq,"2");
 const byseq=Object.fromEntries(bad.body.entries.map(e=>[e.seq,e]));
 assert.equal(byseq["2"].hash_ok,false);assert.equal(byseq["3"].link_ok,false);assert.equal(byseq["1"].hash_ok,true);
 t(orig);
 assert.equal((await rd(bgRev)).body.chainOk,true,"restored chain verifies again");
});

test("every list read needs a fitting authority of the signed-in person, read from the real authority tables",async()=>{
 const denied=async(who,route,why)=>{const r=await call(id(who),"GET",[route]);assert.deepEqual([r.status,r.body],[403,{error:"authority_denied"}],why||route);};
 for(const route of ["accounts","roles","privileges","procedures","sessions","audit","break-glass","break-glass-eligible","break-glass-audit"])
  await denied(nobody,route);
 await denied(sessAdm,"accounts","session administration does not open the accounts");
 assert.equal((await call(id(sessAdm),"GET",["audit"])).status,200);
 await denied(verifier,"privileges","account verification does not open the privileges");
 assert.deepEqual((await call(id(verifier),"GET",["roles"])).body.items,["nurse.ward"]);
 await denied(verifier,"break-glass","a screens authority opens no emergency access");
 await denied(bgRev,"accounts","an emergency access reviewer reads no accounts");
 // An authority that has lapsed or is switched off opens nothing.
 const lapsed=randomUUID(),off=randomUUID(),requester=randomUUID();
 run(owner+`INSERT INTO medicuria_identity.m33_authorities VALUES
   ('${cell}','${fac}','${lapsed}',true,true,true,true,true,true,now()-interval '1 minute'),
   ('${cell}','${fac}','${off}',true,true,true,true,true,false,now()+interval '1 day');
  INSERT INTO medicuria_identity.bg_authorities VALUES
   ('${cell}','${fac}','${lapsed}',true,true,true,now()-interval '1 minute'),
   ('${cell}','${fac}','${off}',true,true,false,now()+interval '1 day'),
   ('${cell}','${fac}','${requester}',true,false,true,now()+interval '1 day');`);
 for(const who of [lapsed,off])for(const route of ["accounts","audit","break-glass","break-glass-eligible"])await denied(who,route);
 // A person who may only request emergency access reads their own grants, never the queue of others.
 assert.deepEqual((await call(id(requester),"GET",["break-glass"])).body.items,[],"the nurse's grant is not theirs to read");
 const g=randomUUID();
 assert.equal((await call(id(requester),"POST",["break-glass"],{key:g,
  body:{permissions:["patient.summary.read"],reason:"synthetic emergency, own grant only",resourceRef:"patient:"+randomUUID(),acknowledged:true}})).status,201);
 const own=(await call(id(requester),"GET",["break-glass"])).body.items;
 assert.deepEqual(own.map(x=>[x.grant_id,x.actor_id]),[[g,requester]]);
 assert.equal((await call(id(bgRev),"GET",["break-glass"])).body.items.length,2,"the reviewer still reads the whole queue");
 await denied(requester,"break-glass-audit","only a reviewer reads the emergency access record");
 assert.equal((await call(id(requester),"POST",["break-glass",g,"revoke"],{body:{}})).status,200,"a person can end their own emergency access");
});

test("S01 list + audit chain integrity; facility isolation of audit",async()=>{
 const audit=(await call(id(verifier),"GET",["audit"])).body.items;
 assert.ok(audit.length>=6);
 const rows=run(owner+`SELECT seq,prev_hash,entry_hash FROM medicuria_identity.m33_screens_audit WHERE cell_id='${cell}' ORDER BY seq`).split("\n").map(l=>l.split("|")).filter(a=>a.length===3);
 let prev="0".repeat(64);
 for(const [seq,p,h] of rows){assert.equal(p,prev,"chain link "+seq);prev=h;}
 assert.match(run(owner+`UPDATE medicuria_identity.m33_screens_audit SET kind='SESSION_REVOKED'`,{fail:true}),/append-only/);
 const other=await call(id(verifier,fac2),"GET",["audit"]);
 assert.deepEqual([other.status,other.body],[403,{error:"authority_denied"}],"no authority in the other facility: its history is not read");
 // With an authority there, the other facility still shows none of this facility's accounts or history.
 run(owner+`INSERT INTO medicuria_identity.m33_authorities VALUES('${cell}','${fac2}','${verifier}',false,true,false,false,false,true,now()+interval '1 day');`);
 assert.deepEqual((await call(id(verifier,fac2),"GET",["audit"])).body.items,[]);
 assert.deepEqual((await call(id(verifier,fac2),"GET",["accounts"])).body.items,[]);
 await pool.end();
});
