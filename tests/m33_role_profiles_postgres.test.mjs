/** M33: standard hospital role profiles on a real disposable PostgreSQL database. */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {randomUUID} from "node:crypto";
import pg from "pg";
import {handleGrantAdmin} from "../apps/web/lib/identity-and-access/grant-admin-http.mjs";
import {createGrantAdminService} from "../apps/web/lib/identity-and-access/grant-admin-service.mjs";
if(process.env.MEDICURIA_POSTGRES_INTEGRATION!=="1")throw Error("Requires disposable PostgreSQL integration DB");
const cfg={host:process.env.PGHOST||"127.0.0.1",port:Number(process.env.PGPORT||5432),user:process.env.PGUSER||"postgres",
 password:process.env.PGPASSWORD||"test-only-never-use-production",database:process.env.PGDATABASE||"medicuria_oidc_test"};
const env={...process.env,PGHOST:cfg.host,PGPORT:String(cfg.port),PGUSER:cfg.user,PGPASSWORD:cfg.password,PGDATABASE:cfg.database};
const run=(sql,{fail=false}={})=>{
 const o=spawnSync(process.env.PSQL_BIN||"psql",["-X","-A","-t","-q","-v","ON_ERROR_STOP=1"],{input:sql,encoding:"utf8",env,timeout:60000});
 if(fail){assert.notEqual(o.status,0,"must fail: "+sql);return o.stderr;}
 assert.equal(o.status,0,(o.stderr||o.error?.message)+"\n"+sql);
 return o.stdout.split(String.fromCharCode(13)).join("").trim();
};
const script=n=>"SET ROLE medicuria_identity_admin_owner;\n"+readFileSync(new URL("../services/identity/db/"+n+".sql",import.meta.url),"utf8");
const cell=randomUUID(),other=randomUUID(),fac=randomUUID(),maker=randomUUID(),checker=randomUUID(),doctor=randomUUID();
const owner=(c=cell)=>`SET ROLE medicuria_identity_admin_owner;SELECT set_config('medicuria.cell','${c}',false),set_config('medicuria.facility','${fac}',false) \\g /dev/null\n`;
let pool;
const call=(adminId,method,segments,body,key,c=cell)=>handleGrantAdmin({method,segments,body,idempotencyKey:key,search:new URLSearchParams(),
 identity:{adminId,cell:c,facility:fac},service:createGrantAdminService({pool})});

test("setup: scripts as the owner, twice; nothing is installed until the owner asks for it",()=>{
 run(`DO $$ BEGIN
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_admin_owner') THEN CREATE ROLE medicuria_identity_admin_owner NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_identity_admin_runtime') THEN CREATE ROLE medicuria_identity_admin_runtime NOLOGIN NOINHERIT NOBYPASSRLS; END IF;
  IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='m33_profile_login') THEN CREATE ROLE m33_profile_login LOGIN PASSWORD 'm33-test-only' NOINHERIT NOSUPERUSER NOBYPASSRLS; END IF;
 END $$;
 GRANT medicuria_identity_admin_runtime TO m33_profile_login WITH INHERIT FALSE, SET TRUE;
 CREATE SCHEMA IF NOT EXISTS medicuria_identity; ALTER SCHEMA medicuria_identity OWNER TO medicuria_identity_admin_owner;`);
 for(const n of ["workforce_grant_admin_v1","workforce_grant_revocation_reason_v1","hospital_role_profiles_v1","hospital_role_profiles_v1"])run(script(n));
 assert.equal(run("SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid='medicuria_identity.role_profiles'::regclass"),"t");
 assert.equal(run("SELECT count(*) FROM medicuria_identity.role_profiles"),"0");
 assert.match(run(`SET ROLE medicuria_identity_admin_owner;SELECT medicuria_identity.install_standard_role_profiles('${cell}','${fac}','${checker}');`,{fail:true}),/SCOPE_DENIED/);
 run(owner()+`INSERT INTO medicuria_identity.admin_authorities VALUES
  ('${cell}','${fac}','${maker}',true,false,false,true,now()+interval '1 day'),('${cell}','${fac}','${checker}',false,true,false,true,now()+interval '1 day');`);
 pool=new pg.Pool({...cfg,user:"m33_profile_login",password:"m33-test-only",max:2});
});
test.after(()=>pool?.end());

test("an administrator with approval authority installs the standard profiles for the own facility",async()=>{
 assert.equal((await call(maker,"POST",["profiles","standard"],{})).status,403);
 assert.deepEqual((await call(checker,"POST",["profiles","standard"],{})).body,{added:10});
 assert.equal(run(owner()+"SELECT count(*) FROM medicuria_identity.admin_audit WHERE kind='PROFILES_INSTALLED'"),"1");
});
test("a hospital edits a profile with a version lock, a kept history and no clinical access for administrators",async()=>{
 const get=async()=>(await call(checker,"GET",["profiles"])).body.items.find(p=>p.profile_code==="AUDITOR"),p=await get();
 const body=x=>({code:"AUDITOR",expectedVersion:p.version,category:"ADMINISTRATION",nameEn:"Ward auditor",nameFr:"Auditeur de service",audiences:["audit"],permissions:["m34:read"],active:true,...x});
 assert.equal((await call(maker,"POST",["profiles"],body())).status,403);
 assert.deepEqual((await call(checker,"POST",["profiles"],body({permissions:["m34:read","lab:facility"]}))).body,{error:"administration_no_clinical"});
 assert.deepEqual((await call(checker,"POST",["profiles"],body())).body,{version:2});
 assert.deepEqual((await call(checker,"POST",["profiles"],body())).body,{error:"stale_version"});
 assert.equal((await call(checker,"POST",["profiles"],body({facility:randomUUID()}))).status,400);
 assert.equal((await get()).name_en,"Ward auditor");
 assert.equal(run(owner()+"SELECT string_agg(version||':'||(content->>'name_en'),',' ORDER BY version) FROM medicuria_identity.role_profile_versions WHERE profile_code='AUDITOR'"),"1:Auditor (audit records only),2:Ward auditor");
 assert.match(run(owner()+"UPDATE medicuria_identity.role_profile_versions SET version=9",{fail:true}),/append-only/);
});
test("the rights offered for a profile are the active ones of the catalogue",async()=>{
 const rights=(await call(checker,"GET",["rights"])).body.items;
 assert.ok(rights.includes("lab:amend"));
 run(owner()+"UPDATE medicuria_identity.permission_catalog SET active=false WHERE permission='lab:amend';");
 assert.ok(!(await call(checker,"GET",["rights"])).body.items.includes("lab:amend"));
 run(owner()+"UPDATE medicuria_identity.permission_catalog SET active=true WHERE permission='lab:amend';");
 assert.equal((await call(doctor,"GET",["rights"])).status,403);
});
test("a second installation keeps what the hospital changed",()=>{
 run(owner()+"UPDATE medicuria_identity.role_profiles SET active=false,version=version+1 WHERE profile_code='STORES_CLERK';UPDATE medicuria_identity.permission_catalog SET active=false WHERE permission='lab:amend';");
 assert.equal(run(owner()+`SELECT medicuria_identity.install_standard_role_profiles('${cell}','${fac}','${checker}');`),"0");
 assert.equal(run(owner()+"SELECT active FROM medicuria_identity.role_profiles WHERE profile_code='STORES_CLERK'"),"f");
 assert.equal(run(owner()+"SELECT active FROM medicuria_identity.permission_catalog WHERE permission='lab:amend'"),"f");
 run(owner()+"UPDATE medicuria_identity.permission_catalog SET active=true WHERE permission='lab:amend';");
});

test("an administrator profile carries no clinical access, and the database refuses one that does",async()=>{
 const items=(await call(maker,"GET",["profiles"])).body.items;
 const admin=items.filter(p=>p.category==="ADMINISTRATION");
 assert.ok(admin.length>=2);
 for(const p of admin){assert.ok(p.permissions.every(x=>/^m(33|34|35|38|40):/.test(x)),p.profile_code);assert.ok(!p.audiences.includes("clinical"));}
 for(const [aud,perms] of [["reliability","m40:health_read,lab:facility"],["reliability","patient:read"],["reliability","m37:inbox"],["clinical","m40:health_read"]])
  assert.match(run(owner()+`INSERT INTO medicuria_identity.role_profiles(cell_id,facility_id,updated_by,profile_code,category,name_en,name_fr,audiences,permissions)
   VALUES('${cell}','${fac}','${checker}','BAD_ADMIN','ADMINISTRATION','x','x',ARRAY['${aud}'],string_to_array('${perms}',','));`,{fail:true}),/administration_has_no_clinical_access/);
 assert.match(run(owner()+`INSERT INTO medicuria_identity.role_profiles(cell_id,facility_id,updated_by,profile_code,category,name_en,name_fr,audiences,permissions)
  VALUES('${cell}','${fac}','${checker}','UNKNOWN_ONE','CLINICAL','x','x',ARRAY['clinical'],ARRAY['lab:everything']);`,{fail:true}),/UNKNOWN_PERMISSION/);
 assert.match(run(owner()+"DELETE FROM medicuria_identity.role_profiles;",{fail:true}),/deletion forbidden/);
});

test("profiles follow duties: facility access, inbox and operations audience only where the role needs them",async()=>{
 const items=(await call(maker,"GET",["profiles"])).body.items,by=Object.fromEntries(items.map(p=>[p.profile_code,p]));
 assert.equal(by.STORES_CLERK.active,false);
 const holders=x=>items.filter(p=>p.permissions.includes(x)).map(p=>p.profile_code).sort();
 assert.deepEqual(holders("lab:facility"),["LAB_TECHNICIAN_FACILITY","LAB_VERIFIER_FACILITY"]);
 assert.deepEqual(holders("medication:facility"),["PHARMACIST"]);
 assert.deepEqual(holders("m37:inbox"),["DOCTOR","NURSE_MEDICATION"]);
 for(const c of holders("m37:inbox"))assert.ok(by[c].audiences.includes("operations"));
 assert.ok(!by.LAB_TECHNICIAN_FACILITY.permissions.includes("lab:verify")&&!by.LAB_VERIFIER_FACILITY.permissions.includes("lab:result_enter"),"entry and verification are separate duties");
 for(const p of items)assert.ok(p.name_en&&p.name_fr&&p.name_en!==p.name_fr);
});

test("a profile is only a proposal: the request still needs a second person, and another cell sees nothing",async()=>{
 const p=(await call(maker,"GET",["profiles"])).body.items.find(x=>x.profile_code==="DOCTOR"),key=randomUUID(),at=h=>new Date(Date.now()+h*3600e3).toISOString();
 const sent=await call(maker,"POST",["requests"],{actorId:doctor,permissions:p.permissions,shiftFrom:at(-1),shiftUntil:at(8),validUntil:at(24)},key);
 assert.equal(sent.status,201,JSON.stringify(sent.body));
 const effective=()=>run(`SET ROLE medicuria_identity_admin_owner;SELECT set_config('medicuria.cell','${cell}',false) \\g /dev/null\nSELECT medicuria_identity.grant_effective('${cell}','${fac}','${doctor}','m37:inbox',now());`);
 assert.equal(effective(),"f");
 assert.equal((await call(maker,"POST",["requests",key,"decision"],{decision:"approve"})).status,403);
 assert.equal((await call(checker,"POST",["requests",key,"decision"],{decision:"approve"})).status,200);
 assert.equal(effective(),"t");
 // No authority in the other cell: the read is refused over HTTP, and row security still shows that cell nothing underneath.
 const elsewhere=await call(maker,"GET",["profiles"],undefined,undefined,other);
 assert.equal(elsewhere.status,403);assert.equal(elsewhere.body.error,"authority_denied");
 assert.deepEqual(await createGrantAdminService({pool}).listProfiles({adminId:maker,cell:other,facility:fac}),[]);
 assert.equal((await call(null,"GET",["profiles"])).status,401);
 const c=await pool.connect();
 try{await c.query("SET ROLE medicuria_identity_admin_runtime");
  await assert.rejects(()=>c.query("UPDATE medicuria_identity.role_profiles SET active=true"),/permission denied/);
  await assert.rejects(()=>c.query("SELECT medicuria_identity.install_standard_role_profiles($1,$2,$3)",[cell,fac,checker]),/SCOPE_DENIED/);
 }finally{c.release(true);}
});
