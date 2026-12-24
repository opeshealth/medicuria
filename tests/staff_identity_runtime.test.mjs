/**
 * All parts of staff sign-in together with signed test tokens: one-use check, provider, duty roster, encrypted session, audit and
 * sign-out.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {generateKeyPairSync,sign} from "node:crypto";
import {createStaffIdentityRuntime,StaffIdentityRuntimeError} from "../apps/web/lib/staff-identity-runtime.mjs";
import {OIDC_REPLAY_RESERVE_SQL,OIDC_REPLAY_CONSUME_SQL} from "../apps/web/lib/oidc-replay-postgres.mjs";
import {SESSION_INSERT_SQL,SESSION_READ_SQL,SESSION_REVOKE_SQL} from "../apps/web/lib/postgres-staff-session-store.mjs";
import {IDENTITY_AUDIT_INSERT_SQL} from "../apps/web/lib/identity-security-audit.mjs";

const at=Date.now(),seconds=Math.floor(at/1000);
const {privateKey,publicKey}=generateKeyPairSync("rsa",{modulusLength:2048});
const issuer="https://identity.medicuria.org/realms/hospital",publicOrigin="https://staff.medicuria.org/";
const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",
 facility="33333333-3333-4333-8333-333333333333",shift="44444444-4444-4444-8444-444444444444";
const env={
 MEDICURIA_OIDC_ISSUER:issuer,
 MEDICURIA_OIDC_AUTHORIZATION_ENDPOINT:issuer+"/protocol/openid-connect/auth",
 MEDICURIA_OIDC_TOKEN_ENDPOINT:issuer+"/protocol/openid-connect/token",
 MEDICURIA_OIDC_INTROSPECTION_ENDPOINT:issuer+"/protocol/openid-connect/token/introspect",
 MEDICURIA_PUBLIC_ORIGIN:publicOrigin,MEDICURIA_WORKFORCE_ORIGIN:"https://workforce.medicuria-clinical.org/",
 MEDICURIA_OIDC_CLIENT_ID:"medicuria-staff",
 MEDICURIA_OIDC_REDIRECT_URI:"https://staff.medicuria.org/api/auth/oidc/callback",
 MEDICURIA_OIDC_CLIENT_SECRET:"VaultSecret"+ "x".repeat(50),
 MEDICURIA_OIDC_FLOW_KEY:"a".repeat(64),
 MEDICURIA_STAFF_TOKEN_WRAP_KEY:"b".repeat(64),
 MEDICURIA_IDENTITY_AUDIT_PEPPER:"c".repeat(64),
 MEDICURIA_OIDC_API_AUDIENCE:"medicuria-clinical-core",
 MEDICURIA_CELL_ID:"55555555-5555-4555-8555-555555555555",
 MEDICURIA_EXPECTED_TENANT_ID:tenant,MEDICURIA_EXPECTED_FACILITY_ID:facility,
 MEDICURIA_OIDC_JWKS_JSON:JSON.stringify({keys:[
  {...publicKey.export({format:"jwk"}),kid:"signing-key",alg:"RS256",use:"sig"}
 ]})
};
const bearer=(claims)=>{
 const b64=x=>Buffer.from(JSON.stringify(x)).toString("base64url");
 const data=b64({alg:"RS256",kid:"signing-key",typ:"JWT"})+"."+b64(claims);
 return data+"."+sign("sha256",Buffer.from(data),privateKey).toString("base64url");
};
const fmt=x=>new Date(Math.floor(x/1000)*1000).toISOString().replace(".000Z","Z");
const json=x=>new Response(JSON.stringify(x),{status:200,headers:{
 "Content-Type":"application/json","Cache-Control":"no-store"
}});
const host="https://staff.medicuria.org";
function harness({active=true,workforceFacility=facility,missingAudit=false}={}){
 const replay=new Map(),sessions=new Map(),auditRows=[],network=[],dbEvents=[];
 let nonce="";
 const replaySql={query:async(sql,args)=>{
  const key=args[0];
  if(sql===OIDC_REPLAY_RESERVE_SQL){
   if(replay.has(key))return {rowCount:0,rows:[]};
   replay.set(key,at+args[1]);return {rowCount:1,rows:[{state_key:key}]};
  }
  if(sql===OIDC_REPLAY_CONSUME_SQL){
   if(!replay.has(key)||replay.get(key)<=at)return {rowCount:0,rows:[]};
   replay.delete(key);return {rowCount:1,rows:[{state_key:key}]};
  }
  throw Error("untrusted replay SQL");
 }};
 const sessionSql={query:async(sql,args)=>{
  dbEvents.push(sql===SESSION_INSERT_SQL?"insert":sql===SESSION_READ_SQL?"read":sql===SESSION_REVOKE_SQL?"revoke":"unknown");
  if(sql===SESSION_INSERT_SQL){
   if(sessions.has(args[0]))return {rowCount:0,rows:[]};
   sessions.set(args[0],{sealed_record:args[1],expires_at:new Date(args[2])});
   return {rowCount:1,rows:[]};
  }
  if(sql===SESSION_READ_SQL){
   const row=sessions.get(args[0]);
   return row?{rowCount:1,rows:[row]}:{rowCount:0,rows:[]};
  }
  if(sql===SESSION_REVOKE_SQL){
   const deleted=sessions.delete(args[0]);return {rowCount:Number(deleted),rows:[]};
  }
  throw Error("untrusted session SQL");
 }};
 const auditSql={query:async(sql,args)=>{
  assert.equal(sql,IDENTITY_AUDIT_INSERT_SQL);
  if(missingAudit)throw Error("audit DB offline");
  auditRows.push(args);return {rowCount:1,rows:[]};
 }};
 const fetcher=async(url,init)=>{
  network.push(url);
  if(url===env.MEDICURIA_OIDC_TOKEN_ENDPOINT){
   return json({token_type:"Bearer",expires_in:300,
    id_token:bearer({iss:issuer,sub:"staff-identity-001",aud:"medicuria-staff",
     iat:seconds-5,exp:seconds+300,auth_time:seconds-20,amr:["pwd","otp"],nonce}),
    access_token:bearer({iss:issuer,sub:"staff-identity-001",aud:"medicuria-clinical-core",
     client_id:"medicuria-staff",iat:seconds-5,exp:seconds+300,
     scope:"openid facility:view patient:view"})
   });
  }
  if(url===env.MEDICURIA_OIDC_INTROSPECTION_ENDPOINT){
   return json({active,iss:issuer,sub:"staff-identity-001",aud:"medicuria-clinical-core",
    client_id:"medicuria-staff",exp:seconds+300,token_type:"Bearer"});
  }
  if(url==="https://workforce.medicuria-clinical.org/internal/v1/staff/grants/active"){
   return json({actorId:actor,tenantId:tenant,facilityId:workforceFacility,
    shiftId:shift,role:"nurse",status:"ACTIVE",issuer,subject:"staff-identity-001",
    revision:17,shiftStartsAt:fmt(at-3600000),shiftEndsAt:fmt(at+10800000),
    capabilities:["patient:view","facility:view"]});
  }
  throw Error("unexpected network endpoint");
 };
 const runtime=createStaffIdentityRuntime({env,replaySql,sessionSql,auditSql,fetcher,now:()=>at});
 async function begin(){
  const res=await runtime.http.start(new Request(host+"/api/auth/oidc/start"));
  assert.equal(res.status,303);
  const u=new URL(res.headers.get("location"));nonce=u.searchParams.get("nonce");
  const flow=res.headers.getSetCookie()[0].split(";")[0];
  const callback=host+"/api/auth/oidc/callback?state="+
   encodeURIComponent(u.searchParams.get("state"))+"&code=OpaqueAuthCode123456789012345"+
   "&iss="+encodeURIComponent(issuer);
  return {flow,callback};
 }
 return {runtime,replay,sessions,auditRows,network,begin,dbEvents};
}
test("P03-B0052 trusted runtime composes replay, signed IdP, roster, encrypted session, audit and logout",async()=>{
 const h=harness(),{flow,callback}=await h.begin();
 const done=await h.runtime.http.callback(new Request(callback,{headers:{Cookie:flow}}));
 assert.equal(done.status,303, JSON.stringify({network:h.network,sessions:h.sessions.size,audits:h.auditRows.length,replay:h.replay.size,dbEvents:h.dbEvents,headers:Object.fromEntries(done.headers)}));assert.equal(done.headers.get("location"),"/workforce");
 assert.equal(h.sessions.size,1);
 assert.equal(h.auditRows.length,1);
 assert.equal(h.auditRows[0][3],"LOGIN_GRANTED");
 assert.equal(h.auditRows[0][4],"PERMITTED");
 const s=done.headers.getSetCookie().find(x=>x.startsWith("__Host-medicuria-session="));
 assert.ok(s);
 assert.ok(!s.includes("Bearer "));
 assert.ok(!s.includes(tenant));
 const session=s.split(";")[0];
 const auth=await h.runtime.authorize(new Request(host+"/workforce",{headers:{cookie:session}}));
 assert.equal(auth.actorId,actor);assert.equal(auth.tenantId,tenant);
 assert.deepEqual(auth.capabilities,["patient:view","facility:view"]);
 const end=await h.runtime.http.logout(new Request(host+"/api/auth/logout",{
  method:"POST",headers:{cookie:session,Origin:host}
 }));
 assert.equal(end.status,204);assert.equal(h.sessions.size,0);
 assert.equal(h.auditRows.length,2);
 assert.equal(h.auditRows[1][3],"SESSION_REVOKED");
 assert.equal(h.auditRows[1][4],"PERMITTED");
 assert.equal(h.runtime.configuration.publicOrigin,publicOrigin);
 assert.equal("oidc" in h.runtime.configuration,false);
 assert.equal("clientSecret" in h.runtime.configuration,false);
});
test("P03-B0052 revoked IdP token cannot create staff cookie or audit success",async()=>{
 const h=harness({active:false}),{flow,callback}=await h.begin();
 const denied=await h.runtime.http.callback(new Request(callback,{headers:{cookie:flow}}));
 assert.equal(denied.status,401);assert.equal(h.sessions.size,0);assert.equal(h.auditRows.length,0);
});
test("P03-B0052 missing audit storage rolls back new session without returning browser credentials",async()=>{
 const h=harness({missingAudit:true}),{flow,callback}=await h.begin();
 const denied=await h.runtime.http.callback(new Request(callback,{headers:{cookie:flow}}));
 assert.equal(denied.status,401);assert.equal(h.sessions.size,0);
});
test("P03-B0052 cross-tenant facility mismatch denies login before storage",async()=>{
 const h=harness({workforceFacility:actor}),{flow,callback}=await h.begin();
 const denied=await h.runtime.http.callback(new Request(callback,{headers:{cookie:flow}}));
 assert.equal(denied.status,401);assert.equal(h.sessions.size,0);
});
test("P03-B0052 privilege separation requires three independent SQL clients",()=>{
 const db={query:async()=>({rowCount:0,rows:[]})};
 assert.throws(()=>createStaffIdentityRuntime({env,replaySql:db,sessionSql:db,auditSql:db}),StaffIdentityRuntimeError);
 assert.throws(()=>createStaffIdentityRuntime({env,replaySql:db,sessionSql:{},auditSql:{query:async()=>{}}}),StaffIdentityRuntimeError);
});
