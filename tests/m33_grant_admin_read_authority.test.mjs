/**
 * M33 grant administration: the list reads (requests, grants, profiles, audit) need a real
 * grant-administration authority, not just a signed-in member of staff. No database needed:
 * the HTTP core is exercised with a recording service, and the real service with a recording pool.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {IdentityDenied} from "../apps/web/lib/verified-oidc-session.mjs";
import {handleGrantAdmin,resolveAdminIdentity} from "../apps/web/lib/identity-and-access/grant-admin-http.mjs";
import {createGrantAdminService} from "../apps/web/lib/identity-and-access/grant-admin-service.mjs";
import {syntheticGrantAdminService} from "../apps/web/lib/synthetic-preview/identity-and-access.mjs";

const cell="11111111-1111-4111-8111-111111111111",facility="22222222-2222-4222-8222-222222222222";
const admin="33333333-3333-4333-8333-333333333333",nurse="44444444-4444-4444-8444-444444444444";
const READS=[["requests"],["grants"],["profiles"],["rights"],["audit"]];
const id=adminId=>({adminId,cell,facility});

function recordingService({canRead}={}){
 const calls=[];
 const list=name=>async()=>{calls.push(name);return [{name}];};
 const service={listRequests:list("listRequests"),listGrants:list("listGrants"),listProfiles:list("listProfiles"),listRights:list("listRights"),listAudit:list("listAudit")};
 if(canRead)service.canRead=async identity=>{calls.push("canRead");return canRead(identity);};
 return {service,calls};
}
const get=(identity,segments,service)=>handleGrantAdmin({method:"GET",segments,search:new URLSearchParams(),identity,service});

test("no token: identity is refused and no list is read",async()=>{
 await assert.rejects(()=>resolveAdminIdentity(undefined,{issuer:"https://i.example",audience:"a",verify:async()=>({userId:admin,scope:cell+"/"+facility})}),/identity_denied/);
 for(const segments of READS){
  const {service,calls}=recordingService({canRead:()=>true});
  const r=await get(null,segments,service);
  assert.deepEqual([r.status,r.body],[401,{error:"identity_denied"}],segments[0]);
  assert.deepEqual(calls,[]);
 }
});

test("ordinary staff with a verified session get 403 on every list and nothing is read",async()=>{
 for(const segments of READS){
  const {service,calls}=recordingService({canRead:i=>i.adminId===admin});
  const r=await get(id(nurse),segments,service);
  assert.deepEqual([r.status,r.body],[403,{error:"authority_denied"}],segments[0]);
  assert.deepEqual(calls,["canRead"],"the list itself is never queried");
 }
});

test("denied by default: a service without an authority check, or one that does not answer exactly true, reads nothing",async()=>{
 for(const canRead of [undefined,()=>undefined,()=>1,()=>"true",()=>({})]){
  const {service,calls}=recordingService({canRead});
  const r=await get(id(admin),["grants"],service);
  assert.equal(r.status,403);
  assert.ok(!calls.includes("listGrants"));
 }
 const {service}=recordingService({canRead:()=>{throw new Error("db down");}});
 assert.equal((await get(id(admin),["grants"],service)).status,503,"a failed check is not a pass");
});

test("a grant administrator gets 200 on every list",async()=>{
 for(const segments of READS){
  const {service,calls}=recordingService({canRead:i=>i.adminId===admin});
  const r=await get(id(admin),segments,service);
  assert.equal(r.status,200,segments[0]);
  assert.equal(r.body.items.length,1);
  assert.equal(calls[0],"canRead");
 }
});

test("the data service asks the database for an active, unexpired grant-administration authority of this person in this facility",async()=>{
 const pool=rows=>{
  const seen=[];
  return {seen,connect:async()=>({release(){},query:async(sql,params)=>{seen.push([String(sql),params]);return /admin_authorities/.test(sql)?{rows}:{rows:[]};}})};
 };
 const none=pool([]),some=pool([{ok:true}]);
 assert.equal(await createGrantAdminService({pool:none}).canRead(id(nurse)),false);
 assert.equal(await createGrantAdminService({pool:some}).canRead(id(admin)),true);
 const [sql,params]=some.seen.find(([s])=>/admin_authorities/.test(s));
 assert.deepEqual(params,[cell,facility,admin]);
 for(const needle of ["cell_id=$1","facility_id=$2","admin_id=$3","a.active","valid_until>clock_timestamp()","can_request","can_approve","can_revoke"])
  assert.ok(sql.includes(needle),needle);
 assert.ok(some.seen.some(([s])=>s==="SET LOCAL ROLE medicuria_identity_admin_runtime"),"restricted role, row-level security applies");
 await assert.rejects(()=>createGrantAdminService({pool:some}).canRead({adminId:"x",cell,facility}),/identity_denied/);
});

test("the in-process preview service still answers the authority question, so the preview keeps working",async()=>{
 assert.equal(await syntheticGrantAdminService().canRead(id(admin)),true);
});
test("sign-in keys that cannot be read answer 503, a refused token 401",async()=>{
 const with_=verify=>resolveAdminIdentity("t".repeat(90),{issuer:"https://i.example",audience:"a",verify});
 await assert.rejects(()=>with_(async()=>{throw new IdentityDenied("jwks_unavailable");}),e=>e.status===503&&e.code==="identity_unavailable");
 await assert.rejects(()=>with_(async()=>{throw new TypeError("fetch failed");}),e=>e.status===503);
 await assert.rejects(()=>with_(async()=>{throw new IdentityDenied("identity_denied");}),e=>e.status===401);
});
