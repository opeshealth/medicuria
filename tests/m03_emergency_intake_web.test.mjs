/**
 * Registering an emergency arrival: an unknown patient is accepted without payment, only known fields are sent, and origin, session and
 * right are checked first.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {parseEmergencyIntake,writeEmergencyIntake,ARRIVAL_MODES} from "../apps/web/lib/triage-emergency-intake.mjs";
const read=p=>readFileSync(p,"utf8");
const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",
 facility="33333333-3333-4333-8333-333333333333",patient="44444444-4444-4444-8444-444444444444",
 kase="55555555-5555-4555-8555-555555555555",cmdId="77777777-7777-4777-8777-777777777777";
const env={MEDICURIA_STAFF_COOKIE_KEY:randomBytes(32).toString("hex"),MEDICURIA_TRUSTED_CELL_ORIGIN:"https://clinical.examplehospital.cm/",MEDICURIA_WEB_PUBLIC_ORIGIN:"https://staff.examplehospital.cm"};
const stamp=Date.now(),token="VerifiedOpaqueToken1234567890";
const cookie=caps=>sealStaffSession({issuer:"MEDICURIA_OIDC_VERIFIED_V1",actorId:actor,tenantId:tenant,facilityId:facility,bearer:token,issuedAt:stamp-2000,expiresAt:stamp+600000,capabilities:caps},{env,now:stamp});
const all=["triage:emergency-intake","triage:intake","patient:register"];
const good=(o={})=>({commandId:cmdId,arrivalMode:"WALK_IN",birthInformation:"UNKNOWN",language:"fr",...o});
function req(body,{caps=all,origin="https://staff.examplehospital.cm",type="application/json"}={}){
 const headers={"Content-Type":type,cookie:STAFF_COOKIE+"="+cookie(caps)+"; __Host-synq_ops_csrf="+"c".repeat(40),"x-synq-ops-csrf":"c".repeat(40)};
 if(origin)headers.origin=origin;
 return new Request("https://staff.examplehospital.cm/api/clinical/triage/emergency-intake",{method:"POST",headers,body:typeof body==="string"?body:JSON.stringify(body)});
}
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const result=(o={})=>({patientId:patient,caseId:kase,identityStatus:"PROVISIONAL",stage:"ARRIVED",revision:1,eventDigest:"a".repeat(64),replay:false,...o});
function upstream(calls,answer=json(result(),201)){
 return async(url,init)=>{calls.push({url,init});return url.endsWith("/api/v1/facility/context")?json({facilityId:facility,revision:2}):answer.clone();};
}

test("arrival modes equal the existing triage channel set and the OpenAPI contract",()=>{
 const java=read("services/clinical-core/src/main/java/org/medicuria/triage/TriageIntakeService.java");
 const set=[...java.match(/ARRIVAL_CHANNELS=Set\.of\(([^)]*)\)/)[1].matchAll(/"(\w+)"/g)].map(m=>m[1]).sort();
 assert.deepEqual([...ARRIVAL_MODES].sort(),set);
});
test("parseEmergencyIntake refuses scope, clinical and unknown members and bad values",()=>{
 assert.ok(parseEmergencyIntake(good()));
 assert.ok(parseEmergencyIntake(good({birthInformation:"ESTIMATED_AGE",estimatedAgeYears:40,legalName:"Synthetic Name"})));
 assert.ok(parseEmergencyIntake(good({birthInformation:"KNOWN",dateOfBirth:"1990-02-03"})));
 for(const extra of [{tenantId:tenant},{facilityId:facility},{actorId:actor},{patientId:patient},{acuity:"RED"},{priority:1},{disposition:"OPEN"},{presentingConcern:"x"},{at:"2026-01-01T00:00:00Z"}])
  assert.equal(parseEmergencyIntake(good(extra)),null,Object.keys(extra)[0]);
 assert.ok(parseEmergencyIntake(good({arrivalMode:"AMBULANCE"})),"Ambulance is in the server channel set");
 // A way the hospital added in the control panel passes here; the service checks it against the hospital's list (V1570).
 assert.ok(parseEmergencyIntake(good({arrivalMode:"HELICOPTER"})));
 for(const bad of ["","a\nb","<b>","x".repeat(41),7])assert.equal(parseEmergencyIntake(good({arrivalMode:bad})),null,String(bad));
 assert.equal(parseEmergencyIntake(good({birthInformation:"GUESS"})),null);
 assert.equal(parseEmergencyIntake(good({language:"de"})),null);
 assert.equal(parseEmergencyIntake(good({commandId:"x"})),null);
 assert.equal(parseEmergencyIntake(good({commandId:"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa".toUpperCase()})),null);
 assert.equal(parseEmergencyIntake(good({estimatedAgeYears:131})),null);
 assert.equal(parseEmergencyIntake(good({estimatedAgeYears:1.5})),null);
 assert.equal(parseEmergencyIntake(good({dateOfBirth:"1990-13-45"})),null);
 assert.equal(parseEmergencyIntake(good({legalName:"x".repeat(201)})),null);
 assert.equal(parseEmergencyIntake({arrivalMode:"WALK_IN",birthInformation:"UNKNOWN",language:"en"}),null);
 assert.equal(parseEmergencyIntake([]),null);assert.equal(parseEmergencyIntake(null),null);
});
test("fails closed with cell_not_integrated when no trusted cell is configured",async()=>{
 const r=await writeEmergencyIntake(req(good()),{env:{...env,MEDICURIA_TRUSTED_CELL_ORIGIN:undefined},fetcher:async()=>{throw new Error("must not fetch");}});
 assert.equal(r.status,503);assert.equal((await r.json()).code,"cell_not_integrated");
});
test("origin, size, content type, session and capabilities are enforced before any upstream write",async()=>{
 const calls=[];const o={env,fetcher:upstream(calls)};
 assert.equal((await writeEmergencyIntake(req(good(),{origin:null}),o)).status,403);
 assert.equal((await writeEmergencyIntake(req(good(),{origin:"https://evil.example"}),o)).status,403);
 assert.equal((await writeEmergencyIntake(req(good(),{type:"text/plain"}),o)).status,415);
 assert.equal((await writeEmergencyIntake(req("{not json"),o)).status,400);
 assert.equal((await writeEmergencyIntake(req(good({language:"x".repeat(5000)})),o)).status,400);
 const noAuth=new Request("https://staff.examplehospital.cm/x",{method:"POST",headers:{origin:"https://staff.examplehospital.cm","Content-Type":"application/json",cookie:"__Host-synq_ops_csrf="+"c".repeat(40),"x-synq-ops-csrf":"c".repeat(40)},body:JSON.stringify(good())});
 assert.equal((await writeEmergencyIntake(noAuth,o)).status,401);
 for(const caps of [["triage:intake","patient:register"],["triage:emergency-intake","patient:register"],["triage:emergency-intake","triage:intake"]])
  assert.equal((await writeEmergencyIntake(req(good(),{caps}),o)).status,404,caps.join());
 assert.ok(!calls.some(c=>c.init.method==="POST"),"nothing reached the clinical cell");
});
test("a valid request is forwarded with only the whitelisted body and the staff bearer, and the answer is re-validated",async()=>{
 const calls=[];
 const r=await writeEmergencyIntake(req(good()),{env,fetcher:upstream(calls)});
 assert.equal(r.status,200);const out=await r.json();
 assert.equal(out.patientId,patient);assert.equal(out.caseId,kase);assert.equal(out.facilityId,facility);assert.equal(out.identityStatus,"PROVISIONAL");
 assert.ok(!("eventDigest" in out),"digest is not sent to the browser");
 const post=calls.find(c=>c.init.method==="POST");
 assert.equal(post.url,"https://clinical.examplehospital.cm/api/v1/triage/emergency-intake");
 assert.equal(post.init.headers.Authorization,"Bearer "+token);
 assert.deepEqual(Object.keys(JSON.parse(post.init.body)).sort(),["arrivalMode","birthInformation","commandId","language"]);
 const replay=await writeEmergencyIntake(req(good()),{env,fetcher:upstream([],json(result({replay:true}),200))});
 assert.equal(replay.status,200);assert.equal((await replay.json()).replay,true);
 for(const bad of [result({identityStatus:"VERIFIED"}),result({stage:"ASSESSED"}),result({revision:0}),result({eventDigest:"zz"}),result({patientId:"x"}),{...result(),acuity:"RED"}]){
  const x=await writeEmergencyIntake(req(good()),{env,fetcher:upstream([],json(bad,201))});
  assert.equal(x.status,503,JSON.stringify(bad));
 }
 for(const [up,want] of [[400,400],[401,401],[403,404],[404,404],[409,503],[422,422],[500,503]]){
  const x=await writeEmergencyIntake(req(good()),{env,fetcher:upstream([],json({code:"x"},up))});
  assert.equal(x.status,want,String(up));
 }
});
test("emergency arrival accepts unknown identity without finance and forwards only consistent birth information",async()=>{
 const calls=[];
 const response=await writeEmergencyIntake(req(good()),{env,fetcher:upstream(calls)});
 assert.equal(response.status,200);
 assert.equal(calls.filter(c=>c.init.method==="POST").length,1);
 assert.equal(calls.some(c=>/billing|invoices|payments|insurance/.test(c.url)),false);
 for(const fields of [{birthInformation:"KNOWN"},{birthInformation:"ESTIMATED_AGE"},{estimatedAgeYears:0},{dateOfBirth:"2000-01-01"},{birthInformation:"ESTIMATED_AGE",estimatedAgeYears:5,dateOfBirth:"2020-01-01"},{birthInformation:"KNOWN",dateOfBirth:"2023-02-29"},{paymentStatus:"paid"},{emergencyBypass:true}]){
  const writes=[];
  assert.equal((await writeEmergencyIntake(req(good(fields)),{env,fetcher:upstream(writes)})).status,400);
  assert.deepEqual(writes,[]);
 }
 assert.ok(parseEmergencyIntake(good({birthInformation:"KNOWN",dateOfBirth:"2024-02-29"})));
 assert.ok(parseEmergencyIntake(good({birthInformation:"ESTIMATED_AGE",estimatedAgeYears:0})));
});
test("the route file is POST-only and the M03-S02 screen is a bedside intake with no dead controls or engineering wording",()=>{
 const route=read("apps/web/app/api/clinical/triage/emergency-intake/route.ts");
 assert.ok(route.includes("export async function POST")&&!route.includes("export async function GET")&&route.includes("force-dynamic"));
 const page=read("apps/web/app/workforce/clinical/[screenId]/page.tsx");
 assert.ok(page.includes('screenId==="M03-S02"')&&page.includes("<EmergencyIntakeWorkbench/>"));
 const canon=JSON.parse(read("registers/canonical-screens.json")).screen_register;
 assert.ok(canon.some(s=>s.id==="M03-S02"&&s.name==="Emergency intake"));
 const ui=read("apps/web/components/triage/EmergencyIntakeWorkbench.tsx");
 for(const marker of ["Français",'aria-live="polite"','role="status"',"htmlFor=","lang={lang}","/api/clinical/triage/emergency-intake","uuidV4()","Admission en urgence",
  'submit:"Register emergency arrival"',"Enregistrer l’arrivée en urgence",'screenPath("M03-S03")',"resultRef.current?.focus()","errorRef.current?.focus()","styles.primary"]) assert.ok(ui.includes(marker),marker);
 assert.ok(!/synthetic|certified|engineering|demo|not integrated|pas encore intégré/i.test(ui),"no engineering or demo wording on a production screen");
 assert.ok(!/disabled aria-disabled|ei-disp|openEncounter|ei-blocked/.test(ui),"no dead encounter or disposition controls");
 assert.equal((ui.match(/className=\{styles\.primary\}/g)||[]).length,1,"exactly one primary button");
 assert.ok(ui.includes("ARRIVAL=[\"WALK_IN\",\"AMBULANCE\",\"APPOINTMENT\",\"REFERRAL\",\"TRANSFER\",\"PRIVATE_VEHICLE\",\"POLICE\",\"OTHER\"]"));
 assert.ok(!/acuity\s*:|priority\s*:|tenantId|facilityId|actorId|disposition\s*:|presentingConcern|localStorage/i.test(ui)&&!/ambulanceWhy/.test(ui),"no acuity, scope, invented fields or storage; drawn Ambulance is a real, enabled arrival mode");
 const css=read("apps/web/components/triage/EmergencyIntakeWorkbench.module.css");
 assert.ok(css.includes("min-height:var(--control-height-touch)")&&/@media\(max-width:700px\)/.test(css),"48px bedside controls and a phone layout");
});

test("synthetic display and strict opaque-session mode cannot acknowledge an uncommitted emergency arrival",async()=>{
 for(const mode of [{MEDICURIA_DEMO_LOGIN:"true",MEDICURIA_OPS_OIDC_ISSUER:"https://oidc-synthetic.test",MEDICURIA_TRUSTED_CELL_ORIGIN:undefined},{MEDICURIA_REQUIRE_OPAQUE_STAFF_SESSION:"1"}]){
  let attempts=0;
  const r=await writeEmergencyIntake(req(good()),{env:{...env,...mode},fetcher:async()=>{attempts++;throw Error("unavailable");}});
  assert.equal(r.status,503);assert.equal(attempts,0);assert.equal((await r.json()).patientId,undefined);
 }
});
