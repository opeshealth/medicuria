/**
 * The clinical session: tenant, facility, person and rights come only from the service's answer, and opening a visit is refused without a
 * session, the CSRF proof or the right.
 * Needs no database, browser or running service.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {createExchangedSessionResolver,exchangeSessionConfigured} from "../apps/web/lib/staff-session-resolver.mjs";
import {writeEncounterProvisioning} from "../apps/web/lib/encounter-provisioning.mjs";

const SESSION="s".repeat(100),CELL="https://cell.hospital.internal";
const env={MEDICURIA_OPS_OIDC_ISSUER:"https://issuer.hospital.internal",MEDICURIA_OPS_OIDC_CLIENT_ID:"web",MEDICURIA_OPS_OIDC_CLIENT_SECRET:"x".repeat(32),MEDICURIA_CLINICAL_OIDC_AUDIENCE:"aud-clinical",MEDICURIA_WEB_PUBLIC_ORIGIN:"https://web.hospital.internal",MEDICURIA_TRUSTED_CELL_ORIGIN:CELL};
const ids={actorId:"11111111-1111-4111-8111-111111111111",tenantId:"22222222-2222-4222-8222-222222222222",facilityId:"33333333-3333-4333-8333-333333333333"};
const PATIENT="44444444-4444-4444-8444-444444444444",ENCOUNTER="55555555-5555-4555-8555-555555555555";
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const request=(headers={})=>new Request("https://web.hospital.internal/x",{method:"POST",headers:{cookie:`__Host-synq_ops_access=${SESSION}; __Host-synq_ops_csrf=${"c".repeat(40)}`,origin:env.MEDICURIA_WEB_PUBLIC_ORIGIN,"x-synq-ops-csrf":"c".repeat(40),...headers}});
const exchange=async()=>({ok:true,token:"t".repeat(40)});
function fakeCell(session={...ids,capabilities:["patient:view","encounter.provision"]},status=200){
 const calls=[];
 const fetcher=async(url,init)=>{
  calls.push({url:String(url),init});
  if(String(url).endsWith("/.well-known/openid-configuration"))return json({issuer:env.MEDICURIA_OPS_OIDC_ISSUER,token_endpoint:env.MEDICURIA_OPS_OIDC_ISSUER+"/token"});
  if(String(url).endsWith("/token"))return json({access_token:"t".repeat(40),issued_token_type:"urn:ietf:params:oauth:token-type:access_token",token_type:"Bearer",expires_in:900});
  if(String(url).endsWith("/api/v1/security/session"))return json(session,status);
  if(String(url).endsWith("/api/v1/facility/context"))return json({facilityId:ids.facilityId,revision:1});
  if(String(url).endsWith("/provision"))return json({provisioned:true},201);
  return json({},404);
 };
 return {fetcher,calls};
}
test("needs the complete configuration",()=>{
 assert.equal(exchangeSessionConfigured(env),true);
 for(const k of ["MEDICURIA_OPS_OIDC_ISSUER","MEDICURIA_OPS_OIDC_CLIENT_SECRET","MEDICURIA_CLINICAL_OIDC_AUDIENCE"])assert.equal(exchangeSessionConfigured({...env,[k]:""}),false);
});
test("session scope comes only from the service answer",async()=>{
 const {fetcher}=fakeCell();
 const s=await createExchangedSessionResolver({env,origin:CELL,fetcher,exchange})(request({"x-tenant-id":"attacker"}));
 assert.equal(s.tenantId,ids.tenantId);assert.equal(s.bearer,"t".repeat(40));
});
test("refuses a missing cookie, a refusing service and a malformed session",async()=>{
 const {fetcher}=fakeCell();
 const noCookie=new Request("https://web.hospital.internal/x");
 await assert.rejects(createExchangedSessionResolver({env,origin:CELL,fetcher,exchange})(noCookie));
 await assert.rejects(createExchangedSessionResolver({env,origin:CELL,fetcher:fakeCell(undefined,401).fetcher,exchange})(request()));
 await assert.rejects(createExchangedSessionResolver({env,origin:CELL,fetcher:fakeCell({...ids,capabilities:[],extra:1}).fetcher,exchange})(request()));
 await assert.rejects(createExchangedSessionResolver({env,origin:CELL,fetcher,exchange:async()=>({ok:false,status:403,error:"service_access_denied"})})(request()));
});
const provision=(req,fetcher,e=env)=>writeEncounterProvisioning(req,PATIENT,ENCOUNTER,{env:e,fetcher});
test("provisions through the production command path with an empty body",async()=>{
 const {fetcher,calls}=fakeCell();
 const r=await provision(request(),fetcher);
 assert.equal(r.status,200);
 const c=calls.find(x=>x.url.endsWith("/provision"));
 assert.equal(c.url,CELL+`/api/v1/clinical/patients/${PATIENT}/encounters/${ENCOUNTER}/provision`);
 assert.equal(c.init.method,"POST");assert.equal(c.init.headers["Content-Type"],undefined);assert.equal(c.init.body,undefined);
});
test("refuses a cross-origin request, a missing CSRF token and a session without the capability",async()=>{
 const {fetcher,calls}=fakeCell();
 assert.equal((await provision(request({origin:"https://evil.example"}),fetcher)).status,403);
 assert.equal((await provision(request({"x-synq-ops-csrf":"d".repeat(40)}),fetcher)).status,403);
 assert.equal(calls.length,0);
 const noCap=fakeCell({...ids,capabilities:["patient:view"]});
 assert.equal((await provision(request(),noCap.fetcher)).status,404);
 assert.equal(noCap.calls.some(x=>x.url.endsWith("/provision")),false);
});
test("fails closed without a usable cell origin",async()=>{
 const {fetcher}=fakeCell();
 const r=await provision(request(),fetcher,{...env,MEDICURIA_TRUSTED_CELL_ORIGIN:"http://cell.test:1"});
 assert.equal(r.status,503);
 assert.equal((await provision(request(),fetcher,{...env,MEDICURIA_WEB_PUBLIC_ORIGIN:""})).status,503);
});
test("an unconfigured session never reaches provisioning",async()=>{
 const {fetcher,calls}=fakeCell();
 const r=await provision(request(),fetcher,{...env,MEDICURIA_OPS_OIDC_CLIENT_SECRET:""});
 assert.equal(r.status,401);
 assert.equal(calls.some(x=>x.url.endsWith("/provision")),false);
});
