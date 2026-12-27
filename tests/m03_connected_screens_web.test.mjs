/**
 * The triage screens against clinical-core: the same actions and rights as the Java code, strict bodies, clear refusal reasons, and
 * priority labels only from the hospital's approved policy.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {TRIAGE_ACTIONS,parseTriageCommand,writeTriageCommand,readQueueAnnotations,readActiveAcuityLabels,verifyAnnotationResult} from "../apps/web/lib/triage-connected.mjs";
const read=p=>readFileSync(p,"utf8");
const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",facility="33333333-3333-4333-8333-333333333333",
 patient="44444444-4444-4444-8444-444444444444",kase="55555555-5555-4555-8555-555555555555",cmdId="77777777-7777-4777-8777-777777777777",obsId="88888888-8888-4888-8888-888888888888",
 policyId="99999999-9999-4999-8999-999999999999";
const env={MEDICURIA_STAFF_COOKIE_KEY:randomBytes(32).toString("hex"),MEDICURIA_TRUSTED_CELL_ORIGIN:"https://clinical.examplehospital.cm/",MEDICURIA_WEB_PUBLIC_ORIGIN:"https://staff.examplehospital.cm"};
const stamp=Date.now(),token="VerifiedOpaqueToken1234567890";
const cookie=caps=>sealStaffSession({issuer:"MEDICURIA_OIDC_VERIFIED_V1",actorId:actor,tenantId:tenant,facilityId:facility,bearer:token,issuedAt:stamp-2000,expiresAt:stamp+600000,capabilities:caps},{env,now:stamp});
const ALL=["triage:read","triage:assess","triage:sign","triage:prioritize","triage:handover","triage:receive"];
function req(body,{caps=ALL,origin="https://staff.examplehospital.cm",type="application/json"}={}){
 const headers={"Content-Type":type,cookie:STAFF_COOKIE+"="+cookie(caps)+"; __Host-synq_ops_csrf="+"c".repeat(40),"x-synq-ops-csrf":"c".repeat(40)};if(origin)headers.origin=origin;
 return new Request("https://staff.examplehospital.cm/api/clinical/triage/x",{method:"POST",headers,body:typeof body==="string"?body:JSON.stringify(body)});
}
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
function upstream(calls,answer){return async(url,init)=>{calls.push({url,init});return url.endsWith("/api/v1/facility/context")?json({facilityId:facility,revision:2}):answer.clone();};}
const cmd=(o={})=>({screen:"M03-S03",commandId:cmdId,expectedRevision:3,action:"ASSESSMENT_BEGIN",...o});
const ann=(o={})=>({caseId:kase,stage:"PRIORITIZED",revision:9,arrivedAt:"2026-01-01T00:00:00Z",waitSeconds:12,priority:{code:"SYN-A",rank:1,labelEn:"Synthetic A",labelFr:"Synthetique A"},reassessmentDueAt:"2026-01-01T00:10:00Z",overdue:false,...o});

test("every command action mirrors the Java capability map and carries no clinical value",()=>{
 const java=read("services/clinical-core/src/main/java/org/medicuria/triage/TriageAuthenticatedCommandGateway.java");
 for(const [action,spec] of Object.entries(TRIAGE_ACTIONS)){
  const m=new RegExp('((?:"[A-Z_]+",?\\s*)+)->\\s*"(triage:[a-z]+)"').exec(java.slice(java.indexOf("capability(String action)")));
  assert.ok(m);
  const line=java.split("\n").find(l=>l.includes('"'+action+'"')&&l.includes("-> \"triage:"));
  assert.ok(line,action);assert.ok(line.includes('-> "'+spec.cap+'"'),action+" capability");
 }
 assert.ok(!Object.keys(TRIAGE_ACTIONS).some(a=>/^(QUEUE_(?!ENQUEUE$|CALL$|PATIENT_UNAVAILABLE$)|SAFETY|ESCALATION_(?!RAISED$)|TRIAGE_CLOSED|ARRIVAL(?!_REASON$))/.test(a)),"only the S01-S05 screen actions are exposed");
});
test("parseTriageCommand refuses scope, time, other-screen actions and malformed members",()=>{
 assert.ok(parseTriageCommand(cmd()));
 assert.ok(parseTriageCommand(cmd({action:"OBSERVATION_RECORD",observation:{id:obsId,code:"syn-obs",value:"1",unit:"syn-unit",takenAt:"2026-01-01T00:00:00Z"}})));
 assert.ok(parseTriageCommand(cmd({screen:"M03-S04",action:"REASSESSMENT_REQUESTED",rationale:"reason"})));
 assert.ok(parseTriageCommand(cmd({action:"ESCALATION_RAISED",rationale:"NEWS2 7"})));
 assert.equal(parseTriageCommand(cmd({action:"ESCALATION_RAISED"})),null,"an escalation needs its reason");
 assert.ok(parseTriageCommand(cmd({screen:"M03-S05",action:"CLINICIAN_ASSIGNMENT",reference:actor})));
 for(const extra of [{tenantId:tenant},{facilityId:facility},{actorId:actor},{patientId:patient},{at:"2026-01-01T00:00:00Z"},{appointment:patient},{text:"x"},{reference:actor}])
  assert.equal(parseTriageCommand(cmd(extra)),null,Object.keys(extra)[0]);
 assert.equal(parseTriageCommand(cmd({action:"QUEUE_CALL"})),null,"queue commands belong to S01");
 assert.equal(parseTriageCommand(cmd({action:"__proto__"})),null);
 assert.equal(parseTriageCommand(cmd({screen:"M03-S05",action:"CLINICIAN_PRIORITY_SET",text:"x"})),null,"wrong screen");
 assert.equal(parseTriageCommand(cmd({screen:"M03-S01",action:"OBSERVATION_RECORD"})),null);
 assert.equal(parseTriageCommand(cmd({screen:"M03-S09"})),null);
 assert.equal(parseTriageCommand(cmd({action:"CLINICIAN_PRIORITY_SET",text:"x".repeat(65)})),null,"label code bound");
 assert.equal(parseTriageCommand(cmd({action:"CLINICIAN_PRIORITY_SET"})),null,"text required");
 assert.equal(parseTriageCommand(cmd({expectedRevision:0})),null);
 assert.equal(parseTriageCommand(cmd({expectedRevision:1.5})),null);
 assert.equal(parseTriageCommand(cmd({commandId:"x"})),null);
 assert.equal(parseTriageCommand(cmd({commandId:"AAAAAAAA-AAAA-4AAA-8AAA-AAAAAAAAAAAA"})),null);
 assert.equal(parseTriageCommand(cmd({screen:"M03-S04",action:"REASSESSMENT_REQUESTED"})),null,"rationale required");
 assert.equal(parseTriageCommand(cmd({action:"OBSERVATION_RECORD",observation:{id:obsId,code:"c",value:"1",unit:"u",takenAt:"yesterday"}})),null);
 assert.equal(parseTriageCommand(cmd({action:"OBSERVATION_RECORD",observation:{id:obsId,code:"c",value:"1",unit:"u",takenAt:"2026-01-01T00:00:00Z",recordedBy:actor}})),null,"recorder comes from the session");
 assert.equal(parseTriageCommand(cmd({screen:"M03-S05",action:"CLINICIAN_ASSIGNMENT",reference:"not-a-uuid"})),null);
 assert.equal(parseTriageCommand([]),null);assert.equal(parseTriageCommand(null),null);
});
test("commands fail closed without a trusted cell and enforce origin, type, session and the per-action capability before any upstream write",async()=>{
 const none=await writeTriageCommand(req(cmd()),patient,kase,{env:{...env,MEDICURIA_TRUSTED_CELL_ORIGIN:undefined},fetcher:async()=>{throw new Error("must not fetch");}});
 assert.equal(none.status,503);assert.equal((await none.json()).code,"cell_not_integrated");
 const calls=[];const o={env,fetcher:upstream(calls,json({revision:4,eventDigest:"a".repeat(64),replay:false}))};
 assert.equal((await writeTriageCommand(req(cmd(),{origin:null}),patient,kase,o)).status,403);
 assert.equal((await writeTriageCommand(req(cmd(),{type:"text/plain"}),patient,kase,o)).status,415);
 assert.equal((await writeTriageCommand(req("{bad"),patient,kase,o)).status,400);
 assert.equal((await writeTriageCommand(req(cmd()),"x",kase,o)).status,400);
 const noAuth=new Request("https://staff.examplehospital.cm/x",{method:"POST",headers:{origin:"https://staff.examplehospital.cm","Content-Type":"application/json",cookie:"__Host-synq_ops_csrf="+"c".repeat(40),"x-synq-ops-csrf":"c".repeat(40)},body:JSON.stringify(cmd())});
 assert.equal((await writeTriageCommand(noAuth,patient,kase,o)).status,401);
 assert.equal((await writeTriageCommand(req(cmd(),{caps:["triage:read"]}),patient,kase,o)).status,404,"assess capability required");
 assert.equal((await writeTriageCommand(req(cmd({action:"ASSESSMENT_ATTEST"}),{caps:["triage:read","triage:assess"]}),patient,kase,o)).status,404,"sign capability required");
 assert.equal((await writeTriageCommand(req(cmd({action:"CLINICIAN_PRIORITY_SET",text:"SYN-A"}),{caps:["triage:assess","triage:sign"]}),patient,kase,o)).status,404);
 assert.ok(!calls.some(c=>c.init.method==="POST"),"nothing reached the clinical cell");
});
test("a valid command is forwarded with the allowlisted body and staff bearer; the answer is revalidated; conflicts map to explicit codes",async()=>{
 const calls=[];
 const r=await writeTriageCommand(req(cmd({action:"CLINICIAN_PRIORITY_SET",text:"SYN-A"})),patient,kase,{env,fetcher:upstream(calls,json({revision:4,eventDigest:"a".repeat(64),replay:false}))});
 assert.equal(r.status,200);const out=await r.json();assert.equal(out.revision,4);assert.equal(out.replay,false);
 const post=calls.find(c=>c.init.method==="POST");
 assert.equal(post.url,"https://clinical.examplehospital.cm/api/v1/triage/patients/"+patient+"/cases/"+kase+"/commands");
 assert.equal(post.init.headers.Authorization,"Bearer "+token);
 assert.deepEqual(Object.keys(JSON.parse(post.init.body)).sort(),["action","commandId","expectedRevision","text"],"no screen, scope or time member goes upstream");
 for(const [bad] of [[{revision:0,eventDigest:"a".repeat(64),replay:false}],[{revision:4,eventDigest:"zz",replay:false}],[{revision:4,eventDigest:"a".repeat(64),replay:false,acuity:"x"}]])
  assert.equal((await writeTriageCommand(req(cmd()),patient,kase,{env,fetcher:upstream([],json(bad))})).status,503);
 for(const [up,want,code] of [[409,409,"state_conflict"],[412,412,"stale_revision"],[422,422,"invalid_request"],[401,401],[403,404],[404,404],[500,503]]){
  const x=await writeTriageCommand(req(cmd()),patient,kase,{env,fetcher:upstream([],json({code:"x"},up))});
  assert.equal(x.status,want,String(up));if(code)assert.equal((await x.json()).code,code);
 }
});
test("M03-S01 routine call: first look, payment check and call are strict, and the refusal reason reaches the nurse",async()=>{
 const s1=(o)=>parseTriageCommand(cmd({screen:"M03-S01",...o}));
 assert.ok(s1({action:"QUEUE_CALL"}));assert.ok(s1({action:"PAYMENT_CHECK"}));assert.ok(s1({action:"QUEUE_ENQUEUE",reference:actor}));
 assert.ok(s1({action:"FIRST_LOOK",text:"NO_EMERGENCY_SIGNS"}));assert.ok(s1({action:"FIRST_LOOK",text:"NO_EMERGENCY_SIGNS",rationale:"withdrawn"}));assert.ok(s1({action:"FIRST_LOOK",text:"EMERGENCY",rationale:"chest pain"}));
 assert.equal(s1({action:"FIRST_LOOK",text:"EMERGENCY"}),null,"an emergency needs a reason");assert.equal(s1({action:"FIRST_LOOK",text:"MAYBE",rationale:"x"}),null);
 assert.equal(s1({action:"QUEUE_CALL",paymentState:"PAID"}),null,"the browser never states a payment");
 const caps=["triage:read","triage:queue"];
 for(const code of ["first_look_required","payment_not_cleared","payment_clearance_unavailable"]){
  const r=await writeTriageCommand(req(cmd({screen:"M03-S01",action:"QUEUE_CALL"}),{caps}),patient,kase,{env,fetcher:upstream([],json({status:409,code},409))});
  assert.equal(r.status,409);assert.equal((await r.json()).code,code);
 }
 const page=read("apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx");
 const block=l=>page.slice(page.indexOf("\n "+l+":{emergency:")).split("\n }")[0].split(/\n [a-z]{2}:\{(?!emergency)/)[0];
 const keys=s=>[...s.slice(0,s.indexOf("EXEMPT:")+8).matchAll(/(?:[{,]|\n  )([A-Za-z_]+):"/g)].map(m=>m[1]).sort();
 assert.ok(keys(block("en")).length>25);assert.deepEqual(keys(block("en")),keys(block("fr")),"EN and FR have the same texts");
});
test("annotations: explicit case ids only, strict response validation, overdue route selected by a flag",async()=>{
 const calls=[];const ok1=json({policy:{policyId,version:1},cases:[ann()]});
 const r=await readQueueAnnotations(req({caseIds:[kase]}),patient,{env,fetcher:upstream(calls,ok1)});
 assert.equal(r.status,200);assert.equal((await r.json()).cases[0].priority.code,"SYN-A");
 assert.ok(calls.some(c=>c.url.endsWith("/api/v1/triage/patients/"+patient+"/queue-annotations")));
 const c2=[];await readQueueAnnotations(req({caseIds:[kase],overdueOnly:true}),patient,{env,fetcher:upstream(c2,ok1)});
 assert.ok(c2.some(c=>c.url.endsWith("/overdue-reassessments")));
 assert.deepEqual(JSON.parse(c2.find(c=>c.init.method==="POST").init.body),{caseIds:[kase]});
 const o={env,fetcher:upstream([],ok1)};
 for(const bad of [{},{caseIds:[]},{caseIds:["x"]},{caseIds:[kase,kase]},{caseIds:[kase],tenantId:tenant},{caseIds:[kase],overdueOnly:"yes"},{caseIds:Array.from({length:51},(_,i)=>"00000000-0000-4000-8000-"+String(i).padStart(12,"0"))}])
  assert.equal((await readQueueAnnotations(req(bad),patient,o)).status,400,JSON.stringify(bad).slice(0,60));
 assert.equal((await readQueueAnnotations(req({caseIds:[kase]},{caps:["triage:assess"]}),patient,o)).status,404);
 assert.equal((await readQueueAnnotations(req({caseIds:[kase]},{origin:"https://evil.example"}),patient,o)).status,403);
 const ids=[kase];
 assert.ok(verifyAnnotationResult({policy:null,cases:[ann({priority:null,reassessmentDueAt:null,waitSeconds:null})]},ids));
 for(const bad of [{policy:null,cases:[ann({caseId:patient})]},{policy:null,cases:[ann({stage:"X"})]},{policy:null,cases:[ann({waitSeconds:-1})]},{policy:null,cases:[{...ann(),extra:1}]},{policy:{policyId,version:0},cases:[]},{cases:[]},{policy:null,cases:[ann({priority:{code:"A"}})]}])
  assert.equal(verifyAnnotationResult(bad,ids),false,JSON.stringify(bad).slice(0,70));
 assert.equal((await readQueueAnnotations(req({caseIds:[kase]}),patient,{env,fetcher:upstream([],json({policy:null,cases:[{...ann(),tenantId:tenant}]}))})).status,503);
});
test("active acuity labels come from the governed policy only; nothing is defaulted",async()=>{
 const get=()=>new Request("https://staff.examplehospital.cm/api/clinical/triage/acuity-labels",{headers:{cookie:STAFF_COOKIE+"="+cookie(["triage:prioritize"])}});
 const none=await readActiveAcuityLabels(get(),{env,fetcher:upstream([],json({active:null,versions:[]}))});
 assert.equal(none.status,200);assert.deepEqual(await none.json(),{active:null});
 const some=await readActiveAcuityLabels(get(),{env,fetcher:upstream([],json({active:{policyId,version:2,labels:[{code:"SYN-A",rank:1,labelEn:"Synthetic A",labelFr:"Synthetique A",reassessAfterSeconds:60}]},versions:[{policyId,version:2,status:"ACTIVE"}]}))});
 const body=await some.json();assert.equal(body.active.labels.length,1);assert.equal(body.active.labels[0].reassessAfterSeconds,60,"the reassessment time of the policy is shown on the emergency settings");assert.ok(!("versions" in body));
 assert.equal((await readActiveAcuityLabels(get(),{env,fetcher:upstream([],json({active:{policyId:"x",version:1,labels:[]}}))})).status,503);
 const noCap=new Request("https://staff.examplehospital.cm/x",{headers:{cookie:STAFF_COOKIE+"="+cookie(["triage:read"])}});
 assert.equal((await readActiveAcuityLabels(noCap,{env,fetcher:upstream([],json({active:null}))})).status,404);
 const src=read("apps/web/lib/triage-connected.mjs");
 assert.ok(!/["'](red|orange|yellow|green|blue|immediate|emergent|urgent)["']/i.test(src),"no built-in scale");
});
test("routes are method-limited and the screens are wired on the existing canonical routes with EN/FR, live regions and labelled controls",()=>{
 const cmdRoute=read("apps/web/app/api/clinical/triage/commands/[patientId]/[caseId]/route.ts");
 const annRoute=read("apps/web/app/api/clinical/triage/annotations/[patientId]/route.ts");
 const labRoute=read("apps/web/app/api/clinical/triage/acuity-labels/route.ts");
 for(const r of [cmdRoute,annRoute])assert.ok(r.includes("export async function POST")&&!r.includes("export async function GET")&&r.includes("force-dynamic"));
 assert.ok(labRoute.includes("export async function GET")&&!labRoute.includes("POST"));
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.ok(page.includes('screenId==="M03-S03")return <TriageAssessmentWorkspace/>'),"S03 mounts the nurse assessment workspace");
 assert.ok(page.includes('<TriageCommandPanel screen="M03-S04"/>')&&page.includes('<TriageCommandPanel screen="M03-S05"/>'));
 assert.ok(page.includes('M03-S01")return <TriageQueueWorkspace/>'),"S01 route unchanged");
 const canon=JSON.parse(read("registers/canonical-screens.json")).screen_register;
 for(const [id,name] of [["M03-S03","Triage assessment"],["M03-S04","Triage reassessment"],["M03-S05","Queue assignment and handover"]])assert.ok(canon.some(s=>s.id===id&&s.name===name),id);
 const ui=read("apps/web/components/triage/TriageCommandPanel.tsx");
 for(const m of ["Français",'aria-live="polite"','role="status"',"htmlFor=","lang={lang}","Record reassessment","Assign and request handover","uuidV4()","/api/clinical/triage/commands/","/api/clinical/triage/annotations/"])assert.ok(ui.includes(m),m);
 assert.ok(!/tenantId|facilityId|actorId|localStorage|sessionStorage/.test(ui),"no scope sent or stored by the browser");
 assert.ok(!/["'`](red|orange|yellow|green|blue|immediate|emergent|urgent)["'`]/i.test(ui),"no hard-coded acuity label");
 const q=read("apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx");
 assert.ok(q.includes("/api/clinical/triage/annotations/")&&q.includes("Priorité")&&q.includes("Attente"));
 const wl=read("apps/web/lib/clinical-cell.mjs");
 assert.ok(wl.includes('const triageCaseKeys=["caseId","stage","revision","station","assignee","arrivedAt","paused","safetyHold","manualEscalation"];'),"pinned worklist member set untouched");
});
test("M03-S01 queue: auto-loads and refreshes, keeps server order, hides revision and UUIDs, gates actions, cards on phones",()=>{
 const q=read("apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx");
 assert.ok(/REFRESH_MS=30_000/.test(q)&&q.includes('document.visibilityState==="visible"')&&q.includes("void load();"),"loads on open and refreshes every 30 s while visible");
 assert.ok(q.includes("showTime(lastOk)")&&q.includes("Updated")&&q.includes("Mis à jour"),"Updated time in the hospital format");
 assert.ok(q.includes('"offline"')&&q.includes("t.stale")&&q.includes("t.offline"),"stale and offline warnings");
 assert.ok(!/\.sort\(\(a,b\)=>/.test(q)&&!q.includes("localeCompare"),"no client re-sort of the server order");
 assert.ok(q.includes('unassessed:"Not yet assessed"')&&q.includes('unassessed:"Pas encore évalué"'),"unset acuity is not yet assessed");
 assert.ok(!q.includes("{x.revision}")&&!q.includes("{r.revision}")&&!/revision:"Revision"/.test(q),"revision is never displayed");
 assert.ok(q.includes("expectedRevision:row.revision"),"revision still fences commands");
 assert.ok(!/<td>\{r\.(caseId|patientId|station|assignee)\}/.test(q)&&!q.includes("Station UUID")&&!q.includes("Patient UUID"),"no UUID shown or asked for by name");
 assert.ok(q.includes("/api/registry/proxy/read/")&&!q.includes("/api/clinical/patient-lookup")&&q.includes("/api/clinical/triage/facility-queue"),"existing reads only: names from the patient registry, not the undeployed lookup");
 assert.ok(q.includes("className={q.hold}")&&q.includes('role="note"'),"safety hold is a visible banner, not colour only");
 assert.ok(q.includes("canAssess&&")&&q.includes("probeAssess"),"assessment actions only for holders of triage:assess");
 for(const f of ["t.fStation","t.fUrgency","t.fLook","t.fReassess","t.fReady"])assert.ok(q.includes(f),f);
 assert.ok(q.includes("noteRef.current?.focus()"),"focus moves to the command result");
 const css=read("apps/web/app/workforce/clinical/triage-queue.module.css");
 // Patients are always a list: one list-rows table on every screen size (stacked labelled rows on a phone), never cards.
 assert.ok(q.includes('<table className="list-rows">')&&q.includes("data-label={t.patient}")&&!q.includes("q.cards")&&!css.includes(".cards{")&&css.includes("min-height:var(--control-height)"),"a patient list and bedside controls on phones");
});

test("disconnected synthetic display has no governed policy; clinical writes still require the real cell",async()=>{
 const demo={...env,MEDICURIA_DEMO_LOGIN:"true",MEDICURIA_OPS_OIDC_ISSUER:"https://oidc-synthetic.test",MEDICURIA_TRUSTED_CELL_ORIGIN:undefined};
 const get=()=>new Request("https://staff.examplehospital.cm/x",{headers:{cookie:STAFF_COOKIE+"="+cookie(ALL)}});
 let fetched=0;const fetcher=async()=>{fetched++;throw Error("unavailable synthetic transport");};
 const isolated={env:demo,fetcher};
 assert.deepEqual(await (await readActiveAcuityLabels(get(),isolated)).json(),{active:null});
 assert.deepEqual(await (await readQueueAnnotations(req({caseIds:[kase]}),patient,isolated)).json(),{policy:null,cases:[]});
 assert.equal((await readQueueAnnotations(req({caseIds:[]}),patient,isolated)).status,400);
 assert.equal((await writeTriageCommand(req(cmd()),patient,kase,isolated)).status,503);
 assert.equal(fetched,0);
 for(const change of [{MEDICURIA_RUNTIME_MODE:"production"},{MEDICURIA_RUNTIME_MODE:"staging"},{MEDICURIA_TRUSTED_CELL_ORIGIN:"invalid"},{MEDICURIA_OIDC_ISSUER:"https://real.examplehospital.cm"}]){
  assert.notEqual((await readActiveAcuityLabels(get(),{env:{...demo,...change},fetcher})).status,200);
 }
 const configured={env:{...demo,MEDICURIA_TRUSTED_CELL_ORIGIN:env.MEDICURIA_TRUSTED_CELL_ORIGIN},fetcher};
 assert.equal((await readActiveAcuityLabels(get(),configured)).status,503);
 assert.equal((await readQueueAnnotations(req({caseIds:[kase]}),patient,configured)).status,503);
 assert.ok(fetched>=2,"a configured cell supplied neither a fallback policy nor an empty patient queue");
});

test("strict opaque mode and a failed facility match reach no triage command",async()=>{
 const calls=[];
 const fetcher=async url=>{calls.push(url);return json({facilityId:patient,revision:1});};
 const denied=await writeTriageCommand(req(cmd()),patient,kase,{env:{...env,MEDICURIA_REQUIRE_OPAQUE_STAFF_SESSION:"1"},fetcher});
 assert.equal(denied.status,503);assert.deepEqual(calls,[]);
 const mismatch=await writeTriageCommand(req(cmd()),patient,kase,{env,fetcher});
 assert.notEqual(mismatch.status,200);
 assert.deepEqual(calls,["https://clinical.examplehospital.cm/api/v1/facility/context"]);
});
