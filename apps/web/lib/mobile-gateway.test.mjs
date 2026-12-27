/**
 * The way of the phone apps to the services: the phone's own token is never passed on, and unknown services, tricky addresses and large
 * bodies are refused.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {createMobileGateway,GATEWAY_SERVICES} from "./mobile-gateway.mjs";

const TOKEN="a".repeat(40)+"."+"b".repeat(40)+"."+"c".repeat(40);
const env={MEDICURIA_CLINICAL_API_ORIGIN:"https://clinical.internal",MEDICURIA_OPS_API_ORIGIN:"https://ops.internal"};
function gateway({claims={sub:"u1"},bearer={ok:true,token:"svc-token"},upstream}={}){
 const calls=[];
 const g=createMobileGateway({
  env,
  verify:async t=>t===TOKEN?claims:null,
  exchange:async(t,service)=>{calls.push(["exchange",service]);return bearer;},
  fetcher:async(url,init)=>{calls.push(["fetch",url,init]);return upstream?upstream(url,init):new Response(JSON.stringify({ok:1}),{status:200,headers:{"Content-Type":"application/json","Set-Cookie":"x=1"}});}
 });
 return {g,calls};
}
const req=(path,{method="GET",auth=`Bearer ${TOKEN}`,headers={},body}={})=>new Request("https://app.medicuria.com"+path,{method,headers:{...(auth?{Authorization:auth}:{}),...headers},body});

test("forwards a signed-in request with the service token, never the phone token",async()=>{
 const {g,calls}=gateway();
 const r=await g(req("/api/mobile/v1/clinical/triage/facility-queue?view=worklist"),["clinical","triage","facility-queue"]);
 assert.equal(r.status,200);
 const [,url,init]=calls.find(c=>c[0]==="fetch");
 assert.equal(url,"https://clinical.internal/api/v1/triage/facility-queue?view=worklist");
 assert.equal(init.headers.get("Authorization"),"Bearer svc-token");
 assert.equal(r.headers.get("Set-Cookie"),null);
 assert.equal(r.headers.get("Cache-Control"),"no-store");
});
test("refuses a missing or invalid phone token before any exchange",async()=>{
 for(const auth of [null,"Bearer nope","Basic abc"]){
  const {g,calls}=gateway();
  const r=await g(req("/api/mobile/v1/clinical/triage/x",{auth}),["clinical","triage","x"]);
  assert.equal(r.status,401);assert.equal(calls.length,0);
 }
});
test("refuses unknown services and the services the phone already reaches directly",async()=>{
 for(const s of ["offline","fleet","nope"]){
  const {g}=gateway();
  assert.equal((await g(req(`/api/mobile/v1/${s}/x`),[s,"x"])).status,404);
 }
 assert.ok(GATEWAY_SERVICES.includes("clinical"));
});
test("refuses dot segments and escaped separators",async()=>{
 for(const p of [["clinical","..","admin"],["clinical","a%2Fb"],["clinical","."],["clinical","a\\b"]]){
  const {g,calls}=gateway();
  assert.equal((await g(req("/api/mobile/v1/x"),p)).status,400);assert.equal(calls.length,0);
 }
});
test("passes the issuer's refusal through as the same status",async()=>{
 const {g,calls}=gateway({bearer:{ok:false,status:403,error:"service_access_denied"}});
 const r=await g(req("/api/mobile/v1/clinical/x"),["clinical","x"]);
 assert.equal(r.status,403);assert.deepEqual(await r.json(),{error:"service_access_denied"});
 assert.ok(!calls.some(c=>c[0]==="fetch"));
});
test("refuses a service with no configured origin",async()=>{
 const {g}=gateway();
 assert.equal((await g(req("/api/mobile/v1/pharmacy/queue"),["pharmacy","queue"])).status,503);
});
test("forwards only allowed request headers and the body of a write",async()=>{
 const {g,calls}=gateway();
 await g(req("/api/mobile/v1/operations/M19/billing/payments",{method:"POST",body:'{"a":1}',headers:{"Content-Type":"application/json","Idempotency-Key":"k1","Cookie":"s=1","X-Forwarded-For":"1.2.3.4"}}),["operations","M19","billing","payments"]);
 const [,,init]=calls.find(c=>c[0]==="fetch");
 assert.equal(init.method,"POST");assert.equal(init.headers.get("Idempotency-Key"),"k1");
 assert.equal(init.headers.get("Cookie"),null);assert.equal(init.headers.get("X-Forwarded-For"),null);
 assert.equal(new TextDecoder().decode(init.body),'{"a":1}');
});
test("a kept entry goes out only with the token of the person and the hospital that made it",async()=>{
 const claims={sub:"u1",medicuria_cell:"c1",medicuria_facility:"f1"};
 const send=async headers=>{const {g,calls}=gateway({claims});const r=await g(req("/api/mobile/v1/clinical/x",{method:"POST",body:"{}",headers}),["clinical","x"]);return [r.status,(await r.json()).error,calls.length];};
 assert.deepEqual(await send({"X-Medicuria-Entry-Author":"u2","X-Medicuria-Entry-Scope":"c1/f1"}),[403,"entry_author_mismatch",0]);
 assert.deepEqual(await send({"X-Medicuria-Entry-Author":"u1","X-Medicuria-Entry-Scope":"c1/f2"}),[403,"entry_scope_mismatch",0]);
 assert.deepEqual(await send({"X-Medicuria-Entry-Author":""}),[403,"entry_author_mismatch",0]);
 assert.equal((await send({"X-Medicuria-Entry-Author":"U1","X-Medicuria-Entry-Scope":"c1/f1"}))[0],200);
 assert.equal((await send({}))[0],200);
});
test("a list keeps its comma and no other encoded character is opened",async()=>{
 const sent=async query=>{const {g,calls}=gateway();await g(req("/api/mobile/v1/clinical/staff/names?"+query),["clinical","staff","names"]);return calls.find(c=>c[0]==="fetch")[1].split("?").slice(1).join("?");};
 assert.equal(await sent("ids=a%2Cb%2cc"),"ids=a,b,c");
 for(const kept of ["ids=a,b","q=a%26admin%3D1","q=a%23b","q=a%0D%0AHost%3Ax","q=%252C","q=%2F%2e%2e%2F","q=a%3Bb","q=a+b%20c"])assert.equal(await sent(kept),kept);
});
test("refuses a body over the limit",async()=>{
 const {g}=gateway();
 const r=await g(req("/api/mobile/v1/clinical/x",{method:"POST",body:"x".repeat(1_048_577),headers:{"Content-Type":"application/json"}}),["clinical","x"]);
 assert.equal(r.status,413);
});
test("answers 502 when the service cannot be reached",async()=>{
 const {g}=gateway({upstream:()=>{throw new Error("down");}});
 assert.equal((await g(req("/api/mobile/v1/clinical/x"),["clinical","x"])).status,502);
});
test("keys that cannot be read are not a bad sign-in: 503, so the phone tries again and stays signed in",async()=>{
 const g=createMobileGateway({env,verify:async()=>{throw new Error("jwks_unavailable");},exchange:async()=>({ok:true,token:"svc"}),fetcher:async()=>new Response("{}")});
 const r=await g(req("/api/mobile/v1/clinical/x"),["clinical","x"]);
 assert.equal(r.status,503);assert.deepEqual(await r.json(),{error:"identity_unavailable"});
});
test("tells the phone which modules are switched off, with an answer and with a refusal, and never to somebody who is not signed in",async()=>{
 const make=(off,bearer={ok:true,token:"svc"})=>createMobileGateway({env,verify:async t=>t===TOKEN?{sub:"u1"}:null,exchange:async()=>bearer,switchedOff:off,fetcher:async()=>new Response("{}",{status:200})});
 const ask=async(g,o)=>(await g(req("/api/mobile/v1/clinical/triage/facility-queue",o),["clinical","triage","facility-queue"])).headers.get("X-Medicuria-Modules-Off");
 assert.equal(await ask(make(async()=>["M24","M29"])),"M24,M29");
 assert.equal(await ask(make(async()=>[])),"none");
 assert.equal(await ask(make(async()=>["M24"],{ok:false,status:403,error:"permission_denied"})),"M24");
 assert.equal(await ask(make(async()=>["M24"]),{auth:null}),null);
 assert.equal(await ask(make(async()=>{throw new Error("unknown");})),null);
});
