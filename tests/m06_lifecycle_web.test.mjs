import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {parseLifecycleCommand,writeLifecycleCommand,LIFECYCLE_COMMANDS,CORRECTION_REASON_KEY} from "../apps/web/lib/longitudinal-observation-lifecycle.mjs";
import {OBSERVATION_COMMANDS} from "../apps/web/lib/longitudinal-observation-commands.mjs";
import {parseReentry,reenterQuarantine,listQuarantine} from "../apps/web/lib/observation-governance.mjs";

// Synthetic identifiers only. No patient data.
const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",
 facility="33333333-3333-4333-8333-333333333333",patient="44444444-4444-4444-8444-444444444444",
 encounter="55555555-5555-4555-8555-555555555555",obsId="66666666-6666-4666-8666-666666666666",
 priorId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",cmdId="77777777-7777-4777-8777-777777777777",quarId="99999999-9999-4999-8999-999999999999";
const env={MEDICURIA_STAFF_COOKIE_KEY:randomBytes(32).toString("hex"),MEDICURIA_TRUSTED_CELL_ORIGIN:"https://clinical.examplehospital.cm/",MEDICURIA_WEB_PUBLIC_ORIGIN:"https://staff.examplehospital.cm"};
const web="https://staff.examplehospital.cm",stamp=Date.now(),token="VerifiedOpaqueToken1234567890";
const cookie=caps=>sealStaffSession({issuer:"MEDICURIA_OIDC_VERIFIED_V1",actorId:actor,tenantId:tenant,facilityId:facility,bearer:token,issuedAt:stamp-2000,expiresAt:stamp+600000,capabilities:caps},{env,now:stamp});
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const mk=(url,{method="POST",body,caps,origin=web,type="application/json"}={})=>{
 const headers={cookie:STAFF_COOKIE+"="+cookie(caps)+"; __Host-synq_ops_csrf="+"c".repeat(40),"x-synq-ops-csrf":"c".repeat(40)};
 if(origin&&method==="POST")headers.origin=origin;
 if(method==="POST")headers["Content-Type"]=type;
 return new Request(url,{method,headers,...(body===undefined?{}:{body:typeof body==="string"?body:JSON.stringify(body)})});
};
function upstream(calls,route){
 return async(url,init)=>{
  calls.push({url,init});
  if(url.endsWith("/api/v1/facility/context"))return json({facilityId:facility,revision:2});
  if(url.endsWith("/api/v1/patients/"+patient))return json({patientId:patient,identityStatus:"verified",revision:1});
  return route(url,init);
 };
}
const writes=calls=>calls.filter(c=>c.init&&c.init.method==="POST");
const cmd=(operation,inputs)=>({commandId:cmdId,expectedRevision:4,operation,inputs});
const url=web+"/api/clinical/longitudinal/"+patient+"/"+encounter+"/observation-lifecycle";
const digest="a".repeat(64);
const good=()=>json({revision:5,auditDigest:digest,replay:false});

test("lifecycle allow-list matches the argument lists of the existing ObservationActions operations",()=>{
 const java=readFileSync("services/clinical-core/src/main/java/org/medicuria/longitudinal/ObservationActions.java","utf8");
 for(const [op,spec] of Object.entries(LIFECYCLE_COMMANDS)){
  const m=java.match(new RegExp('case "'+op.replace(".","\\.")+'" -> validateExact\\(args((?:,"[A-Za-z]+")*)\\)'));
  assert.ok(m,op+" must exist backend-side");
  assert.deepEqual([...spec.in].sort(),[...m[1].matchAll(/"([A-Za-z]+)"/g)].map(x=>x[1]).sort(),op);
 }
 for(const op of Object.keys(LIFECYCLE_COMMANDS))assert.ok(!(op in OBSERVATION_COMMANDS)||op==="observation.attach_source"||op==="observation.request_verification",op+" is not on the capture route");
 for(const op of ["observation.verify","observation.reject","observation.verify_correction","observation.invalidate"])assert.ok(!(op in OBSERVATION_COMMANDS),"the capture route cannot verify or invalidate");
 // the extra capability named here is the one the aggregate requires for that operation
 for(const [op,spec] of Object.entries(LIFECYCLE_COMMANDS)){
  if(!spec.extra)continue;
  const line=java.split("\n").find(l=>l.includes('case "'+op+'" -> {'))??"";
  const block=java.slice(java.indexOf('case "'+op+'" -> {'),java.indexOf('case "',java.indexOf('case "'+op+'" -> {')+10));
  assert.ok(block.includes('a.require("'+spec.extra+'")'),op+" requires "+spec.extra+(line?"":" (block)"));
 }
});
test("parseLifecycleCommand refuses scope fields, extras, bad ids, free metadata keys, dishonest sources and self-referencing corrections",()=>{
 const v=cmd("observation.verify",{observationId:obsId});
 assert.ok(parseLifecycleCommand(v));
 assert.equal(parseLifecycleCommand({...v,tenantId:tenant}),null);
 assert.equal(parseLifecycleCommand({...v,verifierId:actor}),null);
 assert.equal(parseLifecycleCommand(cmd("observation.verify",{observationId:obsId,verifier:actor})),null,"the verifier is the session, never a field");
 assert.equal(parseLifecycleCommand(cmd("observation.verify",{observationId:"nope"})),null);
 assert.equal(parseLifecycleCommand(cmd("observation.verify",{observationId:priorId.toUpperCase()})),null);
 assert.equal(parseLifecycleCommand(cmd("observation.reject",{observationId:obsId})),null,"a rejection needs a reason");
 assert.equal(parseLifecycleCommand(cmd("observation.reject",{observationId:obsId,reason:" padded "})),null);
 assert.equal(parseLifecycleCommand(cmd("observation.reject",{observationId:obsId,reason:"x".repeat(513)})),null);
 assert.ok(parseLifecycleCommand(cmd("observation.reject",{observationId:obsId,reason:"transcription error"})));
 assert.equal(parseLifecycleCommand(cmd("observation.add_metadata",{observationId:obsId,key:"evidence-source",metadata:"DEVICE_VERIFIED"})),null,"provenance cannot be forged through metadata");
 assert.equal(parseLifecycleCommand(cmd("observation.add_metadata",{observationId:obsId,key:"system:recheck-requested",metadata:"x"})),null);
 assert.ok(parseLifecycleCommand(cmd("observation.add_metadata",{observationId:obsId,key:CORRECTION_REASON_KEY,metadata:"wrong arm"})));
 assert.equal(parseLifecycleCommand(cmd("observation.attach_source",{observationId:obsId,source:"DEVICE_VERIFIED"})),null,"a correction screen cannot claim a device source");
 assert.ok(parseLifecycleCommand(cmd("observation.attach_source",{observationId:obsId,source:"MANUAL_ENTRY"})));
 const corr={observationId:obsId,priorId,code:"c",unit:"u",value:"1",measuredAt:"2026-11-08T10:00:00Z"};
 assert.ok(parseLifecycleCommand(cmd("observation.capture_correction",corr)));
 assert.equal(parseLifecycleCommand(cmd("observation.capture_correction",{...corr,priorId:obsId})),null,"a correction cannot replace itself");
 assert.equal(parseLifecycleCommand(cmd("observation.capture_correction",{...corr,measuredAt:"yesterday"})),null);
 assert.equal(parseLifecycleCommand(cmd("observation.capture_correction",{...corr,priorId:undefined})),null);
 assert.equal(parseLifecycleCommand(cmd("observation.purge",{observationId:obsId})),null);
 assert.equal(parseLifecycleCommand(cmd("constructor",{})),null);
 assert.equal(parseLifecycleCommand({...v,expectedRevision:-1}),null);
 assert.equal(parseLifecycleCommand([]),null);
});
test("lifecycle command fails closed without a cell, origin, media type, session or the operation's capability, before any write",async()=>{
 const body=cmd("observation.verify",{observationId:obsId});
 const guardFetch=async()=>{throw new Error("must not fetch");};
 const caps=["patient:view","observation.write","observation.verify"];
 assert.equal((await writeLifecycleCommand(mk(url,{body,caps}),patient,encounter,{env:{...env,MEDICURIA_TRUSTED_CELL_ORIGIN:undefined},fetcher:guardFetch})).status,503);
 assert.equal((await writeLifecycleCommand(mk(url,{body,caps,origin:"https://evil.example"}),patient,encounter,{env,fetcher:guardFetch})).status,403);
 assert.equal((await writeLifecycleCommand(mk(url,{body,caps,type:"text/plain"}),patient,encounter,{env,fetcher:guardFetch})).status,415);
 assert.equal((await writeLifecycleCommand(mk(url,{body:"{",caps}),patient,encounter,{env,fetcher:guardFetch})).status,400);
 assert.equal((await writeLifecycleCommand(mk(url,{body,caps}),"not-a-uuid",encounter,{env,fetcher:guardFetch})).status,400);
 assert.equal((await writeLifecycleCommand(new Request(url,{method:"POST",headers:{origin:web,"Content-Type":"application/json",cookie:"__Host-synq_ops_csrf="+"c".repeat(40),"x-synq-ops-csrf":"c".repeat(40)},body:JSON.stringify(body)}),patient,encounter,{env,fetcher:guardFetch})).status,401);
 // wrong role: observation.write without observation.verify cannot verify, reject or verify a correction; without observation.invalidate cannot invalidate
 const calls=[];const f=upstream(calls,()=>good());
 for(const [op,inputs] of [["observation.verify",{observationId:obsId}],["observation.reject",{observationId:obsId,reason:"r"}],["observation.verify_correction",{observationId:obsId}]])
  assert.equal((await writeLifecycleCommand(mk(url,{body:cmd(op,inputs),caps:["patient:view","observation.write"]}),patient,encounter,{env,fetcher:f})).status,404,op);
 assert.equal((await writeLifecycleCommand(mk(url,{body:cmd("observation.invalidate",{observationId:obsId,reason:"r"}),caps:["patient:view","observation.write","observation.verify"]}),patient,encounter,{env,fetcher:f})).status,404);
 assert.equal((await writeLifecycleCommand(mk(url,{body,caps:["observation.verify"]}),patient,encounter,{env,fetcher:f})).status,404,"observation.write is also required");
 assert.equal(writes(calls).length,0,"nothing was sent upstream by a refused request");
});
test("lifecycle happy paths forward only the whitelisted body to the commands endpoint and map refusals without leaking codes",async()=>{
 const calls=[];
 let r=await writeLifecycleCommand(mk(url,{body:cmd("observation.verify",{observationId:obsId}),caps:["patient:view","observation.write","observation.verify"]}),patient,encounter,{env,fetcher:upstream(calls,()=>good())});
 assert.equal(r.status,200);
 const b=await r.json();assert.equal(b.revision,5);assert.equal(b.operation,"observation.verify");assert.equal(b.facilityId,facility);
 const post=writes(calls)[0];
 assert.equal(post.url,"https://clinical.examplehospital.cm/api/v1/clinical/patients/"+patient+"/encounters/"+encounter+"/commands");
 assert.deepEqual(JSON.parse(post.init.body),cmd("observation.verify",{observationId:obsId}));
 assert.ok(!post.init.body.includes(actor)&&!post.init.body.includes(tenant),"no scope in the forwarded body");
 r=await writeLifecycleCommand(mk(url,{body:cmd("observation.verify",{observationId:obsId}),caps:["patient:view","observation.write","observation.verify"]}),patient,encounter,{env,fetcher:upstream([],()=>json({status:409,code:"state_conflict"},409))});
 assert.equal(r.status,409);assert.ok(!(await r.text()).includes("state_conflict"));
 r=await writeLifecycleCommand(mk(url,{body:cmd("observation.invalidate",{observationId:obsId,reason:"entered on the wrong patient"}),caps:["patient:view","observation.write","observation.invalidate"]}),patient,encounter,{env,fetcher:upstream([],()=>json({status:422,code:"x"},422))});
 assert.equal(r.status,422);
 r=await writeLifecycleCommand(mk(url,{body:cmd("observation.verify",{observationId:obsId}),caps:["patient:view","observation.write","observation.verify"]}),patient,encounter,{env,fetcher:upstream([],()=>json({revision:5,auditDigest:digest,replay:false,extra:1}))});
 assert.equal(r.status,503,"an unexpected upstream shape is refused");
 r=await writeLifecycleCommand(mk(url,{body:cmd("observation.verify",{observationId:obsId}),caps:["patient:view","observation.write","observation.verify"]}),patient,encounter,{env,fetcher:upstream([],()=>json({},503))});
 assert.equal(r.status,503);
});
test("quarantine re-entry BFF: only the case revision from the browser, capability gated, strict upstream shape",async()=>{
 assert.deepEqual(parseReentry({expectedRevision:3}),{expectedRevision:3});
 assert.equal(parseReentry({expectedRevision:3,value:"12"}),null,"the browser can supply no value");
 assert.equal(parseReentry({expectedRevision:-1}),null);
 assert.equal(parseReentry({expectedRevision:1.5}),null);
 assert.equal(parseReentry({}),null);
 const q=web+"/api/clinical/observation-governance/quarantine/"+quarId+"/reenter";
 const caps=["observation:quarantine_reenter","observation:quarantine_read"];
 const nofetch=async()=>{throw new Error("must not fetch");};
 assert.equal((await reenterQuarantine(mk(q,{body:{expectedRevision:3},caps}),"nope",{env,fetcher:nofetch})).status,400);
 assert.equal((await reenterQuarantine(mk(q,{body:{expectedRevision:3,value:"1"},caps}),quarId,{env,fetcher:nofetch})).status,400);
 assert.equal((await reenterQuarantine(mk(q,{body:{expectedRevision:3},caps,origin:"https://evil.example"}),quarId,{env,fetcher:nofetch})).status,403);
 assert.equal((await reenterQuarantine(mk(q,{body:{expectedRevision:3},caps:["observation:quarantine_resolve","observation:quarantine_read"]}),quarId,{env,fetcher:nofetch})).status,404,"the resolver role cannot re-enter");
 const calls=[];
 let r=await reenterQuarantine(mk(q,{body:{expectedRevision:3},caps}),quarId,{env,fetcher:upstream(calls,()=>good())});
 assert.equal(r.status,200);assert.equal((await r.json()).revision,5);
 assert.ok(writes(calls)[0].url.endsWith("/api/v1/clinical/observation-quarantine/"+quarId+"/reenter"));
 assert.deepEqual(JSON.parse(writes(calls)[0].init.body),{expectedRevision:3});
 r=await reenterQuarantine(mk(q,{body:{expectedRevision:3},caps}),quarId,{env,fetcher:upstream([],()=>json({status:409,code:"already_reentered"},409))});
 assert.equal(r.status,409);assert.ok(!(await r.text()).includes("already_reentered"));
 r=await reenterQuarantine(mk(q,{body:{expectedRevision:3},caps}),quarId,{env,fetcher:upstream([],()=>json({revision:5}))});
 assert.equal(r.status,503);
 // listing the released queue passes only the whitelisted state
 const lc=[];
 r=await listQuarantine(mk(web+"/q?state=released&limit=10",{method:"GET",caps}),{env,fetcher:upstream(lc,()=>json({items:[],nextCursor:null}))});
 assert.equal(r.status,200);assert.ok(lc.at(-1).url.endsWith("/observation-quarantine?limit=10&state=released"));
 assert.equal((await listQuarantine(mk(web+"/q?state=everything",{method:"GET",caps}),{env,fetcher:nofetch})).status,400);
});
test("M06-S03 and M06-S05 mount the lifecycle panels on the existing canonical routes, EN/FR, live region, no scope or thresholds",()=>{
 const page=readFileSync("apps/web/app/workforce/clinical/[screenId]/page.tsx","utf8");
 assert.ok(page.includes('screenId==="M06-S03"')&&page.includes('<ObservationWorkspace screenId="M06-S03"/>')&&page.includes("<PolicyReview/>"));
 assert.ok(page.includes('screenId==="M06-S05"')&&page.includes('<ObservationWorkspace screenId="M06-S05"/>'));
 assert.ok(!/app\/workforce\/clinical\/M06/.test(page),"no duplicate screen route");
 const workspace=readFileSync("apps/web/components/observations/ObservationWorkspace.tsx","utf8");
 assert.ok(workspace.includes("<ObservationVerification {...pane}/>")&&workspace.includes("<ObservationCorrection {...pane}/>"));
 const src=readFileSync("apps/web/components/observations/ObservationLifecycle.tsx","utf8");
 for(const m of ['aria-live="polite"','role="status"',"Français","lang={lang}","crypto.randomUUID()","expectedRevision:rev","observation-lifecycle","data-real-screen-id=\"M06-S03\"","data-real-screen-id=\"M06-S05\""])assert.ok(src.includes(m),m);
 assert.ok(!/tenantId|facilityId|actorId|localStorage|sessionStorage|authorId|verifierId/.test(src));
 assert.ok(!/(?:lower|upper|min|max|threshold)\s*[:=]\s*-?\d/i.test(src.replace(/maxLength=\{\d+\}/g,"")),"no hardcoded numeric clinical bound");
 assert.ok(src.includes("observation.verify")&&src.includes("observation.reject")&&src.includes("observation.capture_correction")&&src.includes("observation.verify_correction")&&src.includes("observation.invalidate"));
 const gov=readFileSync("apps/web/components/observations/ObservationGovernance.tsx","utf8");
 assert.ok(gov.includes("/reenter")&&gov.includes("state=released")&&gov.includes("expectedRevision"));
 const route=readFileSync("apps/web/app/api/clinical/longitudinal/[patientId]/[encounterId]/observation-lifecycle/route.ts","utf8");
 assert.ok(route.includes("export async function POST")&&!route.includes("export async function GET"));
});

test("with encounter disclosure required, a lifecycle command asks for an observation.read decision and goes through when allowed",async()=>{
 const calls=[];
 const fetcher=upstream(calls,(u,init)=>{
  if(!u.endsWith("/api/v1/security/encounter-disclosure"))return good();
  const body=JSON.parse(init.body);
  return json({actorId:actor,tenantId:tenant,facilityId:facility,patientId:patient,encounterId:encounter,resource:body.resource,decision:"ALLOW",revision:1,expiresAt:Date.now()+30000});
 });
 const request=mk(url,{body:cmd("observation.verify",{observationId:obsId}),caps:["patient:view","observation.write","observation.verify"]});
 const response=await writeLifecycleCommand(request,patient,encounter,{env:{...env,MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE:"1"},fetcher});
 assert.equal(response.status,200);
 assert.equal(JSON.parse(calls.find(c=>c.url.endsWith("/encounter-disclosure")).init.body).resource,"observation.read");
});
