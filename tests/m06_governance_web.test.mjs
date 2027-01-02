/**
 * Rules and quarantine of observations: the same operations as clinical-core, no default limits, clear refusal reasons, and a missing
 * answer is never shown as normal.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {HANDOFFS,INTERPRETATIONS,handoffText,interpretationText,OBSERVATION_REASONS,observationReason} from "../apps/web/lib/observations/source-reasons.mjs";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {parseObservationCommand,writeObservationCommand,OBSERVATION_COMMANDS} from "../apps/web/lib/longitudinal-observation-commands.mjs";
import {listStandardLimits,parsePolicyProposal,parsePolicyDecision,parseResolution,listPolicies,proposePolicy,decidePolicy,listQuarantine,resolveQuarantine,listAlerts,changeAlert,parseAlertChange,facilitySettings,parseSettings,deviceVerification,parseDeviceVerification,parseDeviceApprovalMode} from "../apps/web/lib/observation-governance.mjs";
const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",
 facility="33333333-3333-4333-8333-333333333333",patient="44444444-4444-4444-8444-444444444444",
 encounter="55555555-5555-4555-8555-555555555555",obsId="66666666-6666-4666-8666-666666666666",
 cmdId="77777777-7777-4777-8777-777777777777",policyId="88888888-8888-4888-8888-888888888888",quarId="99999999-9999-4999-8999-999999999999";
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
const policy={policyId,kind:"CRITICAL",code:"X-CODE",unit:"u",version:1,lower:"1",upper:null,maxAgeSeconds:null,maxFutureSkewSeconds:null,sourceRef:"Local guideline ref",status:"PROPOSED",proposedBy:actor,reviewedBy:null};
const held={quarantineId:quarId,patientId:patient,encounterId:null,operation:"observation.capture_numeric",code:"X-CODE",unit:"u",reason:"IMPLAUSIBLE_VALUE",status:"OPEN",at:"2026-11-08T10:00:00Z"};
function upstream(calls,route){
 return async(url,init)=>{
  calls.push({url,init});
  if(url.endsWith("/api/v1/facility/context"))return json({facilityId:facility,revision:2});
  if(url.endsWith("/api/v1/patients/"+patient))return json({patientId:patient,identityStatus:"verified",revision:1});
  return route(url,init);
 };
}
const writes=calls=>calls.filter(c=>c.init.method==="POST");
const obs=(operation="observation.capture_numeric",inputs={observationId:obsId,code:"X-CODE",unit:"u",value:"1.5",measuredAt:"2026-11-08T10:00:00Z"})=>({commandId:cmdId,expectedRevision:3,operation,inputs});
const obsUrl=web+"/api/clinical/longitudinal/"+patient+"/"+encounter+"/observation-commands";
const ocaps=["patient:view","observation.write"];

test("observation allow-list matches ObservationActions argument lists for each exposed operation",()=>{
 const java=readFileSync("services/clinical-core/src/main/java/org/medicuria/longitudinal/ObservationActions.java","utf8");
 for(const [op,spec] of Object.entries(OBSERVATION_COMMANDS)){
  const m=java.match(new RegExp('case "'+op.replace(".","\\.")+'" -> validateExact\\(args((?:,"[A-Za-z]+")*)\\)'));
  assert.ok(m,op);
  assert.deepEqual([...spec.in].sort(),[...m[1].matchAll(/"([A-Za-z]+)"/g)].map(x=>x[1]).sort(),op);
 }
 assert.ok(!("observation.verify" in OBSERVATION_COMMANDS),"verification is not a capture-screen operation");
});
test("parseObservationCommand refuses scope fields, extras, bad ids/times, oversize and unknown operations",()=>{
 assert.ok(parseObservationCommand(obs()));
 assert.equal(parseObservationCommand({...obs(),tenantId:tenant}),null);
 assert.equal(parseObservationCommand({...obs(),facilityId:facility}),null);
 assert.equal(parseObservationCommand(obs("observation.capture_numeric",{observationId:obsId,code:"c",unit:"u",value:"1",measuredAt:"2026-11-08T10:00:00Z",authorId:actor})),null);
 assert.equal(parseObservationCommand(obs("observation.capture_numeric",{observationId:obsId,code:"c",unit:"u",value:"1",measuredAt:"yesterday"})),null);
 assert.equal(parseObservationCommand(obs("observation.capture_numeric",{observationId:"nope",code:"c",unit:"u",value:"1",measuredAt:"2026-11-08T10:00:00Z"})),null);
 assert.equal(parseObservationCommand(obs("observation.capture_text",{observationId:obsId,code:"c",unit:"u",value:"x".repeat(257),measuredAt:"2026-11-08T10:00:00Z"})),null);
 assert.equal(parseObservationCommand(obs("observation.verify",{observationId:obsId})),null);
 assert.equal(parseObservationCommand(obs("constructor",{})),null);
 assert.equal(parseObservationCommand({...obs(),expectedRevision:-1}),null);
 assert.equal(parseObservationCommand([]),null);
 // optional device on a capture (device-reading hold, V1061): accepted on captures only, bounded
 const cap={observationId:obsId,code:"c",unit:"u",value:"1",measuredAt:"2026-11-08T10:00:00Z"};
 assert.equal(parseObservationCommand(obs("observation.capture_numeric",{...cap,device:"MONITOR-7"})).inputs.device,"MONITOR-7");
 assert.equal(parseObservationCommand(obs("observation.capture_numeric",{...cap,device:"x".repeat(129)})),null);
 assert.equal(parseObservationCommand(obs("observation.record_context",{observationId:obsId,context:"x",device:"MONITOR-7"})),null);
 const java=readFileSync("services/clinical-core/src/main/java/org/medicuria/longitudinal/ObservationActions.java","utf8");
 assert.match(java,/CAPTURE_WITH_DEVICE/);
});
test("observation command fails closed without a cell, enforces origin, type and capability before any write",async()=>{
 const noCell=await writeObservationCommand(mk(obsUrl,{body:obs(),caps:ocaps}),patient,encounter,{env:{...env,MEDICURIA_TRUSTED_CELL_ORIGIN:undefined},fetcher:async()=>{throw new Error("must not fetch");}});
 assert.equal(noCell.status,503);assert.equal((await noCell.json()).code,"cell_not_integrated");
 const calls=[],o={env,fetcher:upstream(calls,()=>json({revision:4,auditDigest:"a".repeat(64),replay:false}))};
 assert.equal((await writeObservationCommand(mk(obsUrl,{body:obs(),caps:ocaps,origin:null}),patient,encounter,o)).status,403);
 assert.equal((await writeObservationCommand(mk(obsUrl,{body:obs(),caps:ocaps,origin:"https://evil.example"}),patient,encounter,o)).status,403);
 assert.equal((await writeObservationCommand(mk(obsUrl,{body:obs(),caps:ocaps,type:"text/plain"}),patient,encounter,o)).status,415);
 assert.equal((await writeObservationCommand(mk(obsUrl,{body:"{bad",caps:ocaps}),patient,encounter,o)).status,400);
 assert.equal((await writeObservationCommand(mk(obsUrl,{body:obs(),caps:ocaps}),"bad",encounter,o)).status,400);
 assert.equal((await writeObservationCommand(mk(obsUrl,{body:obs(),caps:["patient:view"]}),patient,encounter,o)).status,404);
 assert.equal((await writeObservationCommand(mk(obsUrl,{body:obs(),caps:["observation.write"]}),patient,encounter,o)).status,404);
 const noAuth=new Request(obsUrl,{method:"POST",headers:{origin:web,"Content-Type":"application/json",cookie:"__Host-synq_ops_csrf="+"c".repeat(40),"x-synq-ops-csrf":"c".repeat(40)},body:JSON.stringify(obs())});
 assert.equal((await writeObservationCommand(noAuth,patient,encounter,o)).status,401);
 assert.equal(writes(calls).length,0);
});
test("a valid capture is forwarded with only the whitelisted body; quarantine/refusal surface as 409/422 without detail",async()=>{
 const calls=[];
 const r=await writeObservationCommand(mk(obsUrl,{body:obs(),caps:ocaps}),patient,encounter,{env,fetcher:upstream(calls,()=>json({revision:4,auditDigest:"a".repeat(64),replay:false}))});
 assert.equal(r.status,200);assert.equal((await r.json()).revision,4);
 const post=writes(calls)[0];
 assert.equal(post.url,"https://clinical.examplehospital.cm/api/v1/clinical/patients/"+patient+"/encounters/"+encounter+"/commands");
 assert.equal(post.init.headers.Authorization,"Bearer "+token);
 assert.deepEqual(Object.keys(JSON.parse(post.init.body)).sort(),["commandId","expectedRevision","inputs","operation"]);
 for(const [up,want] of [[409,409],[422,422],[500,503]]){
  const x=await writeObservationCommand(mk(obsUrl,{body:obs(),caps:ocaps}),patient,encounter,{env,fetcher:upstream([],()=>json({status:up,code:"secret_detail"},up))});
  assert.equal(x.status,want);assert.ok(!(await x.text()).includes("secret_detail"));
 }
 const bad=await writeObservationCommand(mk(obsUrl,{body:obs(),caps:ocaps}),patient,encounter,{env,fetcher:upstream([],()=>json({revision:0,auditDigest:"zz",replay:false}))});
 assert.equal(bad.status,503);
});

test("a listed source reason reaches the browser with its status; an unlisted, oversized or malformed one does not",async()=>{
 const send=reply=>writeObservationCommand(mk(obsUrl,{body:obs(),caps:ocaps}),patient,encounter,{env,fetcher:upstream([],reply)});
 for(const [status,code] of [[422,"device_not_associated_with_patient"],[422,"unknown_unit"],[409,"observation_quarantined"]]){
  const r=await send(()=>json({status,code},status));
  assert.equal(r.status,status);assert.deepEqual(await r.json(),{status,code});
 }
 const kept=await send(()=>json({status:409,code:"observation_set_held",observationIds:[obsId]},409));
 assert.equal(kept.status,409);assert.deepEqual(await kept.json(),{status:409,code:"observation_set_held",observationIds:[obsId]},"the form learns which reading waits");
 assert.deepEqual(await (await send(()=>json({code:"observation_set_held",observationIds:["patient name"]},409))).json(),{status:409,code:"observation_set_held"},"only ids are passed on");
 const big=await send(()=>json({code:"unknown_code",pad:"x".repeat(2000)},422));assert.equal((await big.json()).code,"refused");
 const broken=await send(()=>new Response("{",{status:503,headers:{"content-type":"application/json","cache-control":"no-store"}}));assert.equal((await broken.json()).code,"clinical_command_unavailable");
 for(const r of Object.values(OBSERVATION_REASONS))assert.ok(r.en&&r.fr&&r.en!==r.fr);
 assert.match(await observationReason(json({code:"unknown_unit"},422),"fr"),/unité/);
 assert.equal(await observationReason(json({code:"toString"},422),"en"),"");
});

const pUrl=web+"/api/clinical/observation-governance/policies";
const proposal=(over={})=>({commandId:cmdId,kind:"CRITICAL",code:"X-CODE",unit:"u",lower:"1.5",sourceRef:"Local guideline ref",...over});
test("policy proposal parser: typed decimals as strings, no defaults, no scope, exact kinds",()=>{
 assert.ok(parsePolicyProposal(proposal()));
 assert.ok(parsePolicyProposal(JSON.parse(JSON.stringify(proposal({kind:"STALENESS",lower:undefined,maxAgeSeconds:60,maxFutureSkewSeconds:5})))));
 for(const bad of [proposal({lower:1.5}),proposal({lower:"1e3"}),proposal({kind:"CUSTOM"}),proposal({tenantId:tenant}),proposal({actorId:actor}),proposal({sourceRef:"x"}),
   proposal({code:"a b"}),proposal({maxAgeSeconds:-1}),proposal({populationNote:"y".repeat(201)}),proposal({unit:" u"}),{...proposal(),commandId:"x"},{kind:"CRITICAL"},[]])
  assert.equal(parsePolicyProposal(bad),null,JSON.stringify(bad));
 assert.equal(parsePolicyDecision("activate",{}) !== null,true);
 assert.equal(parsePolicyDecision("reject",{}),null);
 assert.ok(parsePolicyDecision("reject",{note:"reason text"}));
 assert.equal(parsePolicyDecision("retire",{note:"x"}),null);
 assert.equal(parsePolicyDecision("delete",{}),null);
 assert.equal(parsePolicyDecision("constructor",{}),null);
 assert.ok(parseResolution({release:true,resolutionCode:"REVIEWED_OK"}));
 for(const bad of [{release:"true",resolutionCode:"REVIEWED_OK"},{release:true,resolutionCode:"lower"},{release:true},{release:true,resolutionCode:"ABC",extra:1}])assert.equal(parseResolution(bad),null);
});
test("policy and quarantine routes: fail closed, origin/type/size, role denial, no upstream write before checks",async()=>{
 const none={env:{...env,MEDICURIA_TRUSTED_CELL_ORIGIN:undefined},fetcher:async()=>{throw new Error("must not fetch");}};
 const caps=["observation:policy_propose","observation:policy_review","observation:policy_read","observation:quarantine_read","observation:quarantine_resolve"];
 for(const r of [await proposePolicy(mk(pUrl,{body:proposal(),caps}),none),await listPolicies(mk(pUrl+"?code=X-CODE",{method:"GET",caps}),none),
   await listQuarantine(mk(web+"/q",{method:"GET",caps}),none),await resolveQuarantine(mk(web+"/q",{body:{release:true,resolutionCode:"ABC"},caps}),quarId,none),
   await decidePolicy(mk(web+"/p",{body:{},caps}),policyId,"activate",none)]){
  assert.equal(r.status,503);assert.equal((await r.json()).code,"cell_not_integrated");
 }
 const calls=[],o={env,fetcher:upstream(calls,()=>json({policyId,status:"PROPOSED",replay:false}))};
 assert.equal((await proposePolicy(mk(pUrl,{body:proposal(),caps,origin:null}),o)).status,403);
 assert.equal((await proposePolicy(mk(pUrl,{body:proposal(),caps,origin:"https://evil.example"}),o)).status,403);
 assert.equal((await proposePolicy(mk(pUrl,{body:proposal(),caps,type:"text/plain"}),o)).status,415);
 assert.equal((await proposePolicy(mk(pUrl,{body:"{bad",caps}),o)).status,400);
 assert.equal((await proposePolicy(mk(pUrl,{body:proposal({sourceRef:"z".repeat(5000)}),caps}),o)).status,400);
 assert.equal((await proposePolicy(mk(pUrl,{body:proposal(),caps:["observation:policy_review"]}),o)).status,404,"reviewer-only role cannot propose");
 assert.equal((await decidePolicy(mk(web+"/p",{body:{},caps:["observation:policy_propose"]}),policyId,"activate",o)).status,404,"proposer-only role cannot activate");
 assert.equal((await resolveQuarantine(mk(web+"/q",{body:{release:true,resolutionCode:"ABC"},caps:["observation:quarantine_read"]}),quarId,o)).status,404);
 assert.equal((await listQuarantine(mk(web+"/q",{method:"GET",caps:["observation:policy_read"]}),o)).status,404);
 assert.equal((await decidePolicy(mk(web+"/p",{body:{},caps}),"nope","activate",o)).status,400);
 assert.equal((await decidePolicy(mk(web+"/p",{body:{},caps}),policyId,"purge",o)).status,400);
 assert.equal((await listPolicies(mk(pUrl+"?code=a%20b",{method:"GET",caps}),o)).status,400);
 assert.equal((await listPolicies(mk(pUrl+"?code=ok&x=1",{method:"GET",caps}),o)).status,400);
 assert.equal((await listQuarantine(mk(web+"/q?limit=500",{method:"GET",caps}),o)).status,400);
 assert.equal((await listQuarantine(mk(web+"/q?afterId=nope",{method:"GET",caps}),o)).status,400);
 assert.equal(writes(calls).length,0);
});
test("policy and quarantine happy paths forward only whitelisted bodies; maker-checker refusals map to 409",async()=>{
 const caps=["observation:policy_propose","observation:policy_review","observation:policy_read","observation:quarantine_read","observation:quarantine_resolve"];
 let calls=[];
 let r=await proposePolicy(mk(pUrl,{body:proposal(),caps}),{env,fetcher:upstream(calls,()=>json({policyId,status:"PROPOSED",replay:false},201))});
 assert.equal(r.status,200);assert.equal((await r.json()).policyId,policyId);
 const post=writes(calls)[0];
 assert.equal(post.url,"https://clinical.examplehospital.cm/api/v1/clinical/observation-policies");
 assert.deepEqual(JSON.parse(post.init.body),proposal());
 calls=[];
 r=await decidePolicy(mk(web+"/p",{body:{note:"approved by second reader"},caps}),policyId,"activate",{env,fetcher:upstream(calls,()=>json({status:"ACTIVE"}))});
 assert.equal(r.status,200);assert.equal(writes(calls)[0].url.endsWith("/observation-policies/"+policyId+"/activate"),true);
 r=await decidePolicy(mk(web+"/p",{body:{},caps}),policyId,"activate",{env,fetcher:upstream([],()=>json({status:409,code:"maker_checker"},409))});
 assert.equal(r.status,409);assert.ok(!(await r.text()).includes("maker_checker"));
 r=await decidePolicy(mk(web+"/p",{body:{},caps}),policyId,"retire",{env,fetcher:upstream([],()=>json({status:"ACTIVE"}))});
 assert.equal(r.status,503,"a status that does not match the action is refused");
 r=await listPolicies(mk(pUrl+"?code=X-CODE",{method:"GET",caps}),{env,fetcher:upstream([],()=>json({policies:[{...policy,lower:"1E+1"}]}))});
 assert.equal(r.status,200);assert.equal((await r.json()).policies.length,1);
 r=await listPolicies(mk(pUrl+"?code=X-CODE",{method:"GET",caps}),{env,fetcher:upstream([],()=>json({policies:[{...policy,extra:1}]}))});
 assert.equal(r.status,503);
 r=await listQuarantine(mk(web+"/q?limit=10",{method:"GET",caps}),{env,fetcher:upstream(calls=[],()=>json({items:[held],nextCursor:null}))});
 assert.equal(r.status,200);assert.equal((await r.json()).items[0].quarantineId,quarId);
 assert.ok(calls.at(-1).url.endsWith("/observation-quarantine?limit=10"));
 r=await listQuarantine(mk(web+"/q",{method:"GET",caps}),{env,fetcher:upstream([],()=>json({items:[{...held,payload:"sealed"}],nextCursor:null}))});
 assert.equal(r.status,503,"unexpected fields (for example a payload) are refused");
 r=await resolveQuarantine(mk(web+"/q",{body:{release:false,resolutionCode:"DISCARD_REVIEWED"},caps}),quarId,{env,fetcher:upstream(calls=[],()=>json({status:"DISCARDED"}))});
 assert.equal(r.status,200);assert.deepEqual(JSON.parse(writes(calls)[0].init.body),{release:false,resolutionCode:"DISCARD_REVIEWED"});
 r=await resolveQuarantine(mk(web+"/q",{body:{release:true,resolutionCode:"ABC"},caps}),quarId,{env,fetcher:upstream([],()=>json({status:422,code:"x"},422))});
 assert.equal(r.status,422);
});
test("screens M06-S01/S02/S03 use the existing canonical routes with live regions, EN/FR, and no thresholds or scope",()=>{
 const page=readFileSync("apps/web/app/workforce/clinical/[screenId]/page.tsx","utf8");
 assert.ok(page.includes('screenId==="M06-S01"')&&page.includes("<ObservationCapture/>")&&page.includes("<QuarantineQueue/>")&&page.includes("<PolicyReview/>"));
 const cap=readFileSync("apps/web/components/observations/ObservationCapture.tsx","utf8");
 const gov=readFileSync("apps/web/components/observations/ObservationGovernance.tsx","utf8");
 for(const src of [cap,gov]){
  for(const m of ['aria-live="polite"','role="status"',"Français","lang={lang}","uuidV4()"])assert.ok(src.includes(m),m);
  assert.ok(!/tenantId|facilityId|actorId|localStorage|sessionStorage/.test(src));
  assert.ok(!/(?:lower|upper|min|max|threshold)\s*[:=]\s*-?\d/i.test(src.replace(/maxLength=\{\d+\}/g,"")),"no hardcoded numeric clinical bound");
 }
 assert.ok(cap.includes("expectedRevision:rev")&&cap.includes("denied"));
 assert.ok(gov.includes("denied")&&gov.includes("conflict"));
 assert.ok(readFileSync("apps/web/lib/clinical-cell.mjs","utf8").includes("passthroughStatuses"));
});

const alertId="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const alert={alertId,patientId:patient,encounterId:encounter,observationId:obsId,kind:"CRITICAL",reason:null,direction:"HIGH",recipientId:null,route:"ON_DUTY_TEAM",raisedAt:"2026-12-03T10:00:00Z",handoff:"PENDING",handoffAt:null,escalatedAt:null,
 acknowledgedBy:null,acknowledgedAt:null,actionBy:null,actionAt:null,actionCode:null,actionNoteId:null,resolved:false,version:1};
test("a missing interpretation or handover answer is never shown as normal or alerted",()=>{
 for(const v of [undefined,null,"NORMAL","constructor"]){assert.equal(interpretationText(v,"en"),INTERPRETATIONS.UNAVAILABLE.en);assert.equal(handoffText(v,"fr"),HANDOFFS.PENDING.fr);}
 for(const r of [...Object.values(INTERPRETATIONS),...Object.values(HANDOFFS)])assert.ok(r.en&&r.fr&&r.en!==r.fr);
});
test("the alert list is strict, and a resolved flag that the record does not support is refused",async()=>{
 const run=(rows,query="",caps=["observation:alert_read"])=>{const calls=[];return listAlerts(mk(web+"/api/clinical/observation-governance/alerts"+query,{method:"GET",caps}),{env,now:stamp,fetcher:upstream(calls,async()=>json({items:rows,nextCursor:null}))}).then(r=>({r,calls}));};
 const good=await run([alert]);assert.equal(good.r.status,200);assert.deepEqual((await good.r.json()).items,[alert]);
 for(const bad of [{...alert,resolved:true},{...alert,acknowledgedBy:actor,resolved:true},{...alert,acknowledgedBy:actor,actionBy:actor,resolved:false},{...alert,handoff:"SEEN"},{...alert,value:"1"}])
  assert.equal((await run([bad])).r.status,503);
 assert.equal((await run([alert],"",["observation.read"])).r.status,404,"the worklist needs its own permission");
 assert.equal((await run([alert],"?observationId="+obsId,["observation.read"])).r.status,200);
 assert.equal((await run([alert],"?observationId="+cmdId,["observation.read"])).r.status,503,"another measurement's alert is refused");
 const limits=v=>listAlerts(mk(web+"/api/clinical/observation-governance/alerts?limit=1",{method:"GET",caps:["observation:alert_read"]}),{env,now:stamp,fetcher:upstream([],async()=>json({items:[],nextCursor:null,criticalLimitsSet:v}))});
 assert.equal((await (await limits(false)).json()).criticalLimitsSet,false,"no critical limit in force is passed on");
 assert.equal((await limits("no")).status,503);
 for(const q of ["?observationId="+obsId+"&limit=5","?limit=0","?patient="+patient])assert.equal((await run([alert],q)).r.status,400);
});
test("acknowledgement and action are separate closed commands",async()=>{
 const base={commandId:cmdId,version:1};
 assert.ok(parseAlertChange("acknowledge",base));assert.equal(parseAlertChange("acknowledge",{...base,actionCode:"CARE_CHANGED"}),null);
 assert.equal(parseAlertChange("action",base),null);assert.ok(parseAlertChange("action",{...base,actionCode:"CARE_CHANGED",noteId:obsId}));assert.equal(parseAlertChange("resolve",base),null);assert.equal(parseAlertChange("constructor",base),null);
 const run=(action,body,caps,answer)=>{const calls=[];return changeAlert(mk(web+"/api/clinical/observation-governance/alerts/"+alertId+"/"+action,{body,caps}),alertId,action,{env,now:stamp,fetcher:upstream(calls,async()=>answer)}).then(r=>({r,calls}));};
 const acked={...alert,acknowledgedBy:actor,acknowledgedAt:"2026-12-03T10:01:00Z",version:2};
 const ok=await run("acknowledge",base,["observation:alert_acknowledge"],json(acked));
 assert.equal(ok.r.status,200);assert.equal((await ok.r.json()).alert.resolved,false,"acknowledged only: still open");
 assert.equal((await run("action",{...base,actionCode:"CARE_CHANGED"},["observation:alert_acknowledge"],json(acked))).r.status,404);
 const own=await run("acknowledge",base,["observation:alert_acknowledge"],json({status:409,code:"acknowledger_is_recorder"},409));
 assert.equal(own.r.status,409);assert.equal((await own.r.json()).code,"acknowledger_is_recorder");
});
test("the alert worklist is on an existing screen, in both languages",()=>{
 const page=readFileSync("apps/web/app/workforce/clinical/[screenId]/page.tsx","utf8");
 // The screen now shows its parts as tabs (TabbedScreenStack); the alert worklist is still mounted on M06-S02 beside the measurements.
 assert.match(page,/M06-S02"\)return <><ScreenHeading screenId=\{screenId\}\/><TabbedScreenStack tabs=\{\[\s*\{id:"trends"[^\n]*<LongitudinalReadWorkspace screenId="M06-S02"\/>\},\s*\{id:"alerts"[^\n]*content:<AlertWorklist\/>\}/);
 const src=readFileSync("apps/web/components/observations/ObservationGovernance.tsx","utf8"),dict=src.slice(src.indexOf("const at={"),src.indexOf("const ACTIONS="));
 const keys=s=>[...s.matchAll(/(?:^|[,{]\s*|\n\s*)([A-Za-z_]+):"/g)].map(m=>m[1]).sort();
 const cut=dict.indexOf(" fr:{");assert.deepEqual(keys(dict.slice(0,cut)),keys(dict.slice(cut)));
});

test("the facility settings are bounded, versioned and need their own permission",async()=>{
 const values={onDutyRole:"WARD_TEAM_A",alertTemplate:"M06_CRITICAL_OBSERVATION",reminderMinutes:20,retryMaxSeconds:60},body={commandId:cmdId,version:0,...values};
 assert.ok(parseSettings(body));assert.ok(parseSettings({...body,scanMaxAgeSeconds:30}));
 for(const bad of [{reminderMinutes:0},{reminderMinutes:241},{retryMaxSeconds:9},{scanMaxAgeSeconds:901},{onDutyRole:"x"},{witness:false},{version:-1}])assert.equal(parseSettings({...body,...bad}),null);
 const saved={version:1,...values,scanMaxAgeSeconds:null,changedBy:actor,changedAt:"2026-12-03T10:00:00Z"},calls=[];
 const run=(caps,answer=json(saved))=>facilitySettings(mk(web+"/api/clinical/observation-governance/settings",{body,caps}),{env,now:stamp,fetcher:upstream(calls,async()=>answer)});
 const ok=await run(["observation:settings_manage"]);assert.equal(ok.status,200);assert.deepEqual((await ok.json()).settings,saved);
 assert.equal((await run(["observation:policy_review"])).status,404);
 assert.equal((await run(["observation:settings_manage"],json({status:409,code:"stale_version"},409))).status,409);
 assert.equal((await run(["observation:settings_manage"],json({...saved,reminderMinutes:0}))).status,503);
});

test("device readings must be verified: a reasoned, versioned setting, default off, changed only by settings managers",async()=>{
 const body={commandId:cmdId,version:0,required:true,reason:"Monitors not yet calibrated"};
 assert.ok(parseDeviceVerification(body));
 for(const bad of [{required:"yes"},{reason:"x"},{reason:"x".repeat(513)},{version:-1},{extra:1}])assert.equal(parseDeviceVerification({...body,...bad}),null);
 const saved={version:1,required:true,reason:body.reason,changedBy:actor,changedAt:"2026-12-19T10:00:00Z",secondPerson:false,modeVersion:0,pending:null},calls=[];
 const run=(caps,answer=json(saved),req=mk(web+"/api/clinical/observation-governance/device-verification",{body,caps}))=>deviceVerification(req,{env,now:stamp,fetcher:upstream(calls,async()=>answer)});
 const ok=await run(["observation:settings_manage"]);assert.equal(ok.status,200);assert.deepEqual((await ok.json()).setting,saved);
 assert.ok(calls.some(c=>String(c.url).endsWith("/api/v1/clinical/observation-device-verification")&&c.init?.method==="POST"));
 assert.equal((await run(["observation.read"])).status,404);
 assert.equal((await run(["observation:settings_manage"],json({status:409,code:"stale_version"},409))).status,409);
 assert.equal((await run(["observation:settings_manage"],json({...saved,required:"on"}))).status,503);
 const def={version:0,required:false,reason:null,changedBy:null,changedAt:null,secondPerson:false,modeVersion:0,pending:null};
 assert.equal((await run(["observation:settings_manage"],json(def),mk(web+"/api/clinical/observation-governance/device-verification",{method:"GET",caps:["observation:settings_manage"]}))).status,200,"who may change it may read it");
 const read=await run(["observation.read"],json(def),mk(web+"/api/clinical/observation-governance/device-verification",{method:"GET",caps:["observation.read"]}));
 assert.equal(read.status,200);assert.equal((await read.json()).setting.required,false);
});

test("the device-reading rule: second-person mode (default off) and approve/reject of the open proposal go to their own routes",async()=>{
 const prop="abababab-abab-4bab-8bab-abababababab";
 assert.ok(parseDeviceApprovalMode({commandId:cmdId,version:0,secondPerson:true,reason:"Hospital policy"}));
 assert.equal(parseDeviceApprovalMode({commandId:cmdId,version:0,secondPerson:1,reason:"Hospital policy"}),null);
 const state={version:1,required:false,reason:"r",changedBy:actor,changedAt:"2026-12-19T10:00:00Z",secondPerson:true,modeVersion:1,pending:{proposalId:prop,required:true,reason:"calibration",proposedBy:actor,proposedAt:"2026-12-19T10:00:00Z"}};
 let calls=[];
 let r=await deviceVerification(mk(web+"/api/clinical/observation-governance/device-verification/mode",{body:{commandId:cmdId,version:0,secondPerson:true,reason:"Hospital policy"},caps:["observation:settings_manage"]}),{env,now:stamp,fetcher:upstream(calls,async()=>json(state))},"mode");
 assert.equal(r.status,200);assert.ok(calls.some(c=>String(c.url).endsWith("/observation-device-verification/mode")));
 // A wish that waits for a second person must not read as "saved", nor as "not saved".
 r=await deviceVerification(mk(web+"/x",{body:{commandId:cmdId,version:1,secondPerson:false,reason:"Hospital policy"},caps:["observation:settings_manage"]}),{env,now:stamp,fetcher:upstream([],async()=>json(state,202))},"mode");
 assert.equal(r.status,202);
 calls=[];
 r=await deviceVerification(mk(web+"/x",{body:{},caps:["observation:settings_manage"]}),{env,now:stamp,fetcher:upstream(calls,async()=>json({status:409,code:"maker_checker"},409))},{proposalId:prop,decision:"approve"});
 assert.equal(r.status,409);assert.ok(calls.some(c=>String(c.url).endsWith("/proposals/"+prop+"/approve")));
 r=await deviceVerification(mk(web+"/x",{body:{},caps:["observation:settings_manage"]}),{env,now:stamp,fetcher:upstream([],async()=>json(state))},{proposalId:prop,decision:"delete"});
 assert.equal(r.status,404);
});

test("the proposals that wait are read without knowing a code; two questions at once are refused",async()=>{
 const calls=[],caps=["observation:policy_read"],o={env,fetcher:upstream(calls,()=>json({policies:[policy]}))};
 const get=q=>listPolicies(mk(web+"/api/clinical/observation-governance/policies"+q,{method:"GET",caps}),o);
 const r=await get("?status=PROPOSED");
 assert.equal(r.status,200);assert.equal((await r.json()).policies.length,1);
 assert.ok(calls.at(-1).url.endsWith("/api/v1/clinical/observation-policies?status=PROPOSED"));
 for(const q of ["","?status=ACTIVE","?status=PROPOSED&code=X-CODE","?code=X-CODE&code=Y"])assert.equal((await get(q)).status,400,q);
 // An answer with anything already decided is not shown as waiting.
 const wrong=await listPolicies(mk(web+"/api/clinical/observation-governance/policies?status=PROPOSED",{method:"GET",caps}),{env,fetcher:upstream([],()=>json({policies:[{...policy,status:"ACTIVE"}]}))});
 assert.equal(wrong.status,503);
 const ui=readFileSync("apps/web/components/observations/ObservationGovernance.tsx","utf8");
 assert.match(ui,/policies\?status=PROPOSED/);assert.match(ui,/table\(x\.waiting,waiting\)/);
});
/** Published limits are offered with their source and never as limits in force; every offered line is one the proposal form accepts. */
test("standard vital limits: read with the right to read rules, and a line without a known source is refused",async()=>{
 const file=JSON.parse(readFileSync(new URL("../services/clinical-core/src/main/resources/observation/standard-vital-limits.json",import.meta.url),"utf8"));
 const refs=Object.fromEntries(file.sources.map(s=>[s.id,s.sourceRef])),sources=file.sources.map(({id:_,...s})=>s),limits=file.limits.map(({source,...l})=>({...l,sourceRef:refs[source]}));
 const ask=(body,caps=["observation:policy_read"],calls=[])=>listStandardLimits(mk(web+"/api/clinical/observation-governance/critical-limits/standard",{method:"GET",caps}),{env,now:stamp,fetcher:upstream(calls,async()=>json(body))});
 const r=await ask({limits,sources});assert.equal(r.status,200);assert.equal((await r.json()).limits.length,limits.length);
 assert.equal((await ask({limits,sources},["observation.read"])).status,404,"without the right the page says: not found");
 assert.equal((await ask({limits:[{...limits[0],sourceRef:"Nobody"}],sources})).status,503);
 for(const l of limits)assert.ok(parsePolicyProposal({commandId:cmdId,kind:"CRITICAL",code:l.code,unit:l.unit,sourceRef:l.sourceRef,...(l.lower===null?{}:{lower:l.lower}),...(l.upper===null?{}:{upper:l.upper}),...(l.ageFromMonths===null?{}:{ageFromMonths:l.ageFromMonths,ageToMonths:l.ageToMonths})}),l.code);
 const page=readFileSync(new URL("../apps/web/components/observations/ObservationGovernance.tsx",import.meta.url),"utf8");
 assert.match(page,/Not in force: no alert is raised with them yet/);assert.match(page,/Pas en vigueur/);
});
