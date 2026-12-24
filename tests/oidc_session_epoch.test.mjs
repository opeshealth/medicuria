/**
 * After a person's account was recovered, sessions opened before that moment stop working; when the moment cannot be read, access is
 * refused.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {randomBytes} from "node:crypto";
import {reauthorizeClinicalStaffRequest,revokeStaffRequestSession,readOpaqueTicketCookie,
 clearStaffTicketCookieOptions,StaffReauthorizationError} from "../apps/web/lib/oidc-session-reauthorization.mjs";
import {sessionEpochChannel} from "../apps/web/lib/identity-and-access/session-epoch-channel.mjs";
import {STAFF_TICKET_COOKIE} from "../apps/web/lib/opaque-staff-session.mjs";
import {createPostgresStaffSessionStore,SESSION_INSERT_SQL,SESSION_READ_SQL,
 SESSION_REVOKE_SQL} from "../apps/web/lib/postgres-staff-session-store.mjs";
const now=Date.parse("2026-11-05T21:50:00Z"),nowSec=Math.floor(now/1000);
const issuer="https://auth.medicuria.org/realms/hospital",clientId="medicuria-staff";
const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",
 facility="33333333-3333-4333-8333-333333333333",shift="44444444-4444-4444-8444-444444444444";
const env={MEDICURIA_CELL_ID:"55555555-5555-4555-8555-555555555555",MEDICURIA_EXPECTED_FACILITY_ID:facility,
 MEDICURIA_STAFF_TOKEN_WRAP_KEY:randomBytes(32).toString("hex")};
const record={
 actorId:actor,tenantId:tenant,facilityId:facility,shiftId:shift,
 role:"nurse",subject:"66666666-6666-4666-8666-666666666666",revision:17,
 capabilities:["facility:view","patient:view"],bearer:"aaa.bbb.ccc",
 issuedAt:now,expiresAt:now+300000
};
const introspectionConfig={issuer,clientId,
 clientSecret:"TestVaultSecret-"+ "Z".repeat(40),apiAudience:"medicuria-clinical-core",
 introspectionEndpoint:issuer+"/protocol/openid-connect/token/introspect"};
const workforceConfig={issuer,workforceOrigin:"https://workforce.medicuria-clinical.org/",
 expectedTenantId:tenant,expectedFacilityId:facility};
const dto={actorId:actor,tenantId:tenant,facilityId:facility,shiftId:shift,role:"nurse",
 subject:record.subject,issuer,status:"ACTIVE",revision:17,
 shiftStartsAt:"2026-11-05T18:00:00Z",shiftEndsAt:"2026-11-06T02:00:00Z",
 capabilities:record.capabilities};
const json=data=>new Response(JSON.stringify(data),{status:200,headers:{
 "Content-Type":"application/json","Cache-Control":"no-store"}});
function backend({active=true,grant={}}={}){
 const calls=[];
 const fetcher=async url=>{
  calls.push(url);
  if(url===introspectionConfig.introspectionEndpoint)return json({
   active,sub:record.subject,client_id:clientId,iss:issuer,
   exp:nowSec+300,aud:introspectionConfig.apiAudience,token_type:"Bearer"
  });
  if(url==="https://workforce.medicuria-clinical.org/internal/v1/staff/grants/active")
   return json({...dto,...grant});
  throw Error("Unexpected source");
 };
 return {calls,fetcher};
}
function sessionDb(){
 const rows=new Map();
 const client={query:async(sql,args)=>{
  if(sql===SESSION_INSERT_SQL){
   rows.set(args[0],{sealed_record:args[1],expires_at:new Date(args[2])});
   return {rowCount:1,rows:[]};
  }
  if(sql===SESSION_READ_SQL){
   const row=rows.get(args[0]);
   return row?{rowCount:1,rows:[row]}:{rowCount:0,rows:[]};
  }
  if(sql===SESSION_REVOKE_SQL){
   const existed=rows.delete(args[0]);return {rowCount:Number(existed),rows:[]};
  }
  throw Error("unapproved DB command");
 }};
 return createPostgresStaffSessionStore(client,{env,now:()=>now});
}
const req=ref=>new Request("https://staff.medicuria.org/workforce/workspace/facility-role-and-shift-selection",
 {headers:{Cookie:STAFF_TICKET_COOKIE+"="+ref}});
const call=(ref,store,fx)=>reauthorizeClinicalStaffRequest(req(ref),{
 sessionStore:store,nowMs:now,introspectionConfig,workforceConfig,fetcher:fx
});
const reject=fn=>assert.rejects(fn,StaffReauthorizationError);

// Drawing 22, G-S02: account recovery signs out the person's other sessions ("sessions valid after", staff-signin V405).
const epoch=after=>({validAfter:async s=>{assert.equal(s,record.subject);return after;}});
const callE=(ref,store,fx,sessionEpoch)=>reauthorizeClinicalStaffRequest(req(ref),{
 sessionStore:store,nowMs:now,introspectionConfig,workforceConfig,fetcher:fx,sessionEpoch});

test("drawing 22: a session issued before the person's account recovery is refused",async()=>{
 const store=sessionDb(),ref=await store.issue(record),source=backend();
 await reject(()=>callE(ref,store,source.fetcher,epoch(record.issuedAt+1)));
 assert.equal(source.calls.length,0);
});
test("drawing 22: sessions issued at or after the recovery, or with no recovery, keep working",async()=>{
 for(const after of [null,record.issuedAt,record.issuedAt-60000]){
  const store=sessionDb(),ref=await store.issue(record),source=backend();
  const a=await callE(ref,store,source.fetcher,epoch(after));
  assert.equal(a.actorId,actor);
 }
});
test("drawing 22: an unreadable recovery stamp fails closed",async()=>{
 const store=sessionDb(),ref=await store.issue(record),source=backend();
 await reject(()=>callE(ref,store,source.fetcher,{validAfter:async()=>{throw new Error("down");}}));
});
test("drawing 22: channel asks staff-signin with the back-channel secret and validates the answer",async()=>{
 const secret="S".repeat(40),seen=[];
 const env={MEDICURIA_STAFF_SIGNIN_INTERNAL_URL:"http://staff-signin:8095/",MEDICURIA_STAFF_SIGNIN_UNLOCK_SECRET:secret};
 const answer=body=>async(url,init)=>{seen.push([url,init.headers.Authorization]);return new Response(body,{status:200});};
 assert.equal(sessionEpochChannel({},answer("{}")),null);
 assert.equal(await sessionEpochChannel(env,answer('{"validAfter":1700000000000}')).validAfter(record.subject),1700000000000);
 assert.deepEqual(seen[0],["http://staff-signin:8095/internal/sessions-valid-after?user_ref="+record.subject,"Bearer "+secret]);
 assert.equal(await sessionEpochChannel(env,answer('{"validAfter":null}')).validAfter(record.subject),null);
 assert.equal(await sessionEpochChannel(env,answer("{}")).validAfter("staff-identity-001"),null);
 await assert.rejects(()=>sessionEpochChannel(env,answer('{"validAfter":"x"}')).validAfter(record.subject));
 await assert.rejects(()=>sessionEpochChannel(env,async()=>new Response("",{status:401})).validAfter(record.subject));
});
