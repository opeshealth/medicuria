/**
 * Admission, bed and ward-access commands: the web server sends them to the right clinical-core path, takes tenant, facility and person
 * only from the session, and refuses a wrong origin, a missing right or a malformed body before anything is sent.
 * Needs no database, browser or running service.
 */
import assert from "node:assert/strict";
import test from "node:test";
import {writeAdtEncounterCommand,writeWardPrivilegeGrant,revokeWardPrivilegeGrant} from "../apps/web/lib/adt-commands.mjs";
import {writeEncounterProvisioning} from "../apps/web/lib/encounter-provisioning.mjs";
import {writeEncounterStateCommand} from "../apps/web/lib/encounter-state-commands.mjs";

const WEB="https://web.hospital.internal",CELL="https://cell.hospital.internal",CSRF="c".repeat(40);
const env={MEDICURIA_WEB_PUBLIC_ORIGIN:WEB,MEDICURIA_TRUSTED_CELL_ORIGIN:CELL};
const staff={actorId:"11111111-1111-4111-8111-111111111111",tenantId:"22222222-2222-4222-8222-222222222222",facilityId:"33333333-3333-4333-8333-333333333333"};
const PATIENT="4444aaaa-4444-4444-8444-444444444444",ENCOUNTER="55555555-5555-4555-8555-555555555555",WARD="66666666-6666-4666-8666-666666666666",BED="7777aaaa-7777-4777-8777-777777777777",STAFF="8888aaaa-8888-4888-8888-888888888888",COMMAND="9999aaaa-9999-4999-8999-999999999999";
const json=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
const resolver=(capabilities)=>async()=>({...staff,capabilities,bearer:"b".repeat(40),sessionExpiresAt:Date.now()+60000});
const ALL=["patient:view","encounter.write","encounter.admission.approve","encounter.provision","bed:manage"];
function cell(answer=()=>json({revision:3,auditDigest:"a".repeat(64),replay:false})){
 const calls=[];
 const fetcher=async(url,init)=>{
  const u=String(url);calls.push({url:u,init});
  if(u.endsWith("/api/v1/facility/context"))return json({facilityId:staff.facilityId,revision:1});
  return answer(u,init);
 };
 return {fetcher,calls,commands:()=>calls.filter(c=>!c.url.endsWith("/api/v1/facility/context"))};
}
function post(body,headers={}){
 return new Request(WEB+"/x",{method:"POST",body:JSON.stringify(body),headers:{origin:WEB,"content-type":"application/json",cookie:"__Host-synq_ops_csrf="+CSRF,"x-synq-ops-csrf":CSRF,...headers}});
}
const command=(operation,inputs,extra={})=>({commandId:COMMAND,expectedRevision:2,operation,inputs,...extra});
const send=(body,c,capabilities=ALL,headers)=>writeAdtEncounterCommand(post(body,headers),PATIENT,ENCOUNTER,{env,fetcher:c.fetcher,sessionResolver:resolver(capabilities)});
const grant=(body,c,capabilities=ALL,headers)=>writeWardPrivilegeGrant(post(body,headers),WARD,{env,fetcher:c.fetcher,sessionResolver:resolver(capabilities)});

for(const [operation,inputs] of [["encounter.request_admission",{reason:"synthetic admission"}],["encounter.approve_admission",{}],["encounter.propose_bed",{bedId:BED}]]){
 test(operation+" reaches the production command path with only the allowlisted members",async()=>{
  const c=cell();const r=await send(command(operation,inputs),c);
  assert.equal(r.status,200);
  const [call]=c.commands();
  assert.equal(call.url,CELL+`/api/v1/clinical/patients/${PATIENT}/encounters/${ENCOUNTER}/commands`);
  assert.deepEqual(JSON.parse(call.init.body),command(operation,inputs));
  assert.equal(call.init.headers.Authorization,"Bearer "+"b".repeat(40));
  assert.deepEqual(await r.json(),{patientId:PATIENT,encounterId:ENCOUNTER,facilityId:staff.facilityId,operation,revision:3,replay:false});
 });
}
test("an accepted doctor handover makes the receiver the doctor in charge: both commands of the page go through",async()=>{
 const rights=["patient:view","encounter.write","encounter.assign"];
 for(const operation of ["encounter.join_team","encounter.change_responsible"]){
  const c=cell(),r=await send(command(operation,{clinicianId:STAFF}),c,rights);
  assert.equal(r.status,200,operation);assert.deepEqual(JSON.parse(c.commands()[0].init.body),command(operation,{clinicianId:STAFF}));
  for(const inputs of [{},{clinicianId:"x"},{clinicianId:STAFF,facilityId:staff.facilityId}])assert.equal((await send(command(operation,inputs),cell(),rights)).status,400);
 }
 // Without the right to name a doctor nobody is put in charge.
 const c=cell();assert.notEqual((await send(command("encounter.change_responsible",{clinicianId:STAFF}),c,["patient:view","encounter.write"])).status,200);assert.equal(c.commands().length,0);
});
test("every step the doctor's pages send to this route is known to it",async()=>{
 const {readFileSync,readdirSync}=await import("node:fs"),dir=new URL("../apps/web/components/dashboards/doctor/drawn/",import.meta.url);
 const known=readFileSync(new URL("../apps/web/lib/adt-commands.mjs",import.meta.url),"utf8");let n=0;
 for(const f of readdirSync(dir).filter(x=>/\.tsx?$/.test(x)))for(const m of readFileSync(new URL(f,dir),"utf8").matchAll(/adtCommand\([^)]*?"(encounter\.[a-z_]+)"/g)){n++;assert.ok(known.includes('["'+m[1]+'"'),f+" sends "+m[1]);}
 assert.ok(n>2);
});
test("the ward's pages name the doctor of the visit while the ward has written nothing",async()=>{
 const {readFileSync}=await import("node:fs"),src=f=>readFileSync(new URL("../"+f,import.meta.url),"utf8");
 assert.match(src("services/clinical-core/src/main/java/org/medicuria/wardlist/StayDetails.java"),/if\(cur==null&&visitDoctor\.isPresent\(\)\)res\.put\("visitDoctorId"/);
 assert.match(src("apps/web/components/wards-maternity/InpatientRecord.tsx"),/d\?d\.responsibleDoctorId:sd&&sd!=="unavailable"\?sd\.visitDoctorId:null/);
 assert.match(src("apps/web/components/wards-maternity/WardsHome.tsx"),/r\.data\.details\.responsibleDoctorId:r\.data\?\.visitDoctorId/);
});
test("ward privilege grant reaches the production path and takes scope only from the session",async()=>{
 const c=cell(()=>json({grantId:COMMAND},201));
 const r=await grant({staffId:STAFF,privilege:"ADMIT"},c,["bed:manage"],{"x-facility-id":"attacker","x-tenant-id":"attacker"});
 assert.equal(r.status,200);
 const [call]=c.commands();
 assert.equal(call.url,CELL+`/api/v1/clinical/adt/wards/${WARD}/staff-grants`);
 assert.deepEqual(JSON.parse(call.init.body),{staffId:STAFF,privilege:"ADMIT"});
 assert.deepEqual(Object.keys(call.init.headers).sort(),["Accept","Authorization","Content-Type"]);
 assert.equal((await r.json()).facilityId,staff.facilityId);
});
test("a cross-origin or CSRF-less request never reaches the session or the service",async()=>{
 const body=command("encounter.approve_admission",{});
 for(const [headers,status] of [[{origin:"https://evil.example"},403],[{"x-synq-ops-csrf":"d".repeat(40)},403],[{cookie:""},403]]){
  const c=cell();assert.equal((await send(body,c,ALL,headers)).status,status);assert.equal(c.calls.length,0);
  const g=cell();assert.equal((await grant({staffId:STAFF,privilege:"ADMIT"},g,ALL,headers)).status,status);assert.equal(g.calls.length,0);
 }
});
test("an admission reason may have several lines: the doctor's page puts the condition and the plan under it",async()=>{
 const reason="synthetic reason\nCondition: Stable\nPlan: observe",c=cell();
 assert.equal((await send(command("encounter.request_admission",{reason}),c)).status,200);
 assert.ok(c.calls.some(call=>JSON.stringify(call).includes("Condition: Stable")),"the whole text goes to the service");
});
test("refuses scope members, unknown operations and malformed inputs before any upstream call",async()=>{
 const bad=[
  command("encounter.approve_admission",{},{facilityId:staff.facilityId}),
  command("encounter.approve_admission",{tenantId:staff.tenantId}),
  command("encounter.approve_admission",{reason:"x"}),
  command("encounter.request_admission",{}),
  command("encounter.request_admission",{reason:" "}),
  command("encounter.request_admission",{reason:"x".repeat(1001)}),
  command("encounter.request_admission",{reason:"a\u0007b"}),
  command("encounter.propose_bed",{bedId:"not-a-uuid"}),
  command("encounter.propose_bed",{bedId:BED.toUpperCase()}),
  command("encounter.checkin",{}),
  command("encounter.record_leave",{}),
  {...command("encounter.approve_admission",{}),expectedRevision:-1},
  {...command("encounter.approve_admission",{}),commandId:COMMAND.toUpperCase()}
 ];
 for(const b of bad){const c=cell();assert.equal((await send(b,c)).status,400,JSON.stringify(b));assert.equal(c.calls.length,0);}
 for(const b of [{staffId:STAFF},{staffId:STAFF,privilege:"SUPERUSER"},{staffId:STAFF.toUpperCase(),privilege:"ADMIT"},{staffId:STAFF,privilege:"ADMIT",wardId:WARD},{staffId:STAFF,privilege:"FLOAT_ACCESS"},{staffId:STAFF,privilege:"ADMIT",staffName:"Any name"},{staffId:STAFF,privilege:"ADMIT",roleLabel:"Nurse"},{staffId:STAFF,privilege:"ADMIT",validUntil:"tomorrow"}]){
  const c=cell();assert.equal((await grant(b,c)).status,400,JSON.stringify(b));assert.equal(c.calls.length,0);
 }
});
test("an oversized body, a wrong media type and a non-canonical path are refused",async()=>{
 const c=cell();
 assert.equal((await send(command("encounter.request_admission",{reason:"x".repeat(5000)}),c)).status,400);
 assert.equal((await send(command("encounter.approve_admission",{}),c,ALL,{"content-type":"text/plain"})).status,415);
 assert.equal((await writeAdtEncounterCommand(post(command("encounter.approve_admission",{})),PATIENT.toUpperCase(),ENCOUNTER,{env,fetcher:c.fetcher,sessionResolver:resolver(ALL)})).status,400);
 assert.equal((await writeWardPrivilegeGrant(post({staffId:STAFF,privilege:"ADMIT"}),"nope",{env,fetcher:c.fetcher,sessionResolver:resolver(ALL)})).status,400);
 assert.equal(c.calls.length,0);
});
test("each command needs its own capability",async()=>{
 const approve=cell();
 assert.equal((await send(command("encounter.approve_admission",{}),approve,["patient:view","encounter.write"])).status,404);
 assert.equal(approve.commands().length,0);
 const write=cell();
 assert.equal((await send(command("encounter.propose_bed",{bedId:BED}),write,["patient:view"])).status,404);
 assert.equal(write.commands().length,0);
 const ward=cell();
 assert.equal((await grant({staffId:STAFF,privilege:"ADMIT"},ward,["bed:read"])).status,404);
 assert.equal(ward.commands().length,0);
});
test("fails closed on missing configuration, service refusals and an unexpected answer",async()=>{
 const body=command("encounter.approve_admission",{});
 const c=cell();
 assert.equal((await writeAdtEncounterCommand(post(body),PATIENT,ENCOUNTER,{env:{...env,MEDICURIA_WEB_PUBLIC_ORIGIN:""},fetcher:c.fetcher,sessionResolver:resolver(ALL)})).status,503);
 assert.equal(c.calls.length,0);
 for(const [status,expected] of [[401,401],[403,404],[404,404],[409,409],[422,409],[500,503],[503,503]]){
  assert.equal((await send(body,cell(()=>json({},status)))).status,expected,"upstream "+status);
 }
 assert.equal((await send(body,cell(()=>json({revision:1,auditDigest:"a",replay:false,extra:1})))).status,503,"unexpected member");
 assert.equal((await grant({staffId:STAFF,privilege:"ADMIT"},cell(()=>json({grantId:"x"},201)))).status,503,"invalid grant id");
 assert.equal((await grant({staffId:STAFF,privilege:"ADMIT"},cell(()=>json({code:"grant_exists"},409)))).status,409,"a repeated grant is a conflict, not a success");
});
test("the encounter disclosure gate runs before the command when it is required",async()=>{
 const c=cell((u)=>u.endsWith("/encounter-disclosure")?json({},404):json({revision:3,auditDigest:"a".repeat(64),replay:false}));
 const r=await writeAdtEncounterCommand(post(command("encounter.approve_admission",{})),PATIENT,ENCOUNTER,{env:{...env,MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE:"1"},fetcher:c.fetcher,sessionResolver:resolver(ALL)});
 assert.equal(r.status,404);
 assert.equal(c.calls.some(x=>x.url.endsWith("/commands")),false);
});
test("a replayed command is forwarded with the same command id and reported as a replay",async()=>{
 let n=0;const c=cell(()=>json({revision:3,auditDigest:"a".repeat(64),replay:n++>0}));
 const body=command("encounter.propose_bed",{bedId:BED});
 const first=await (await send(body,c)).json(),second=await (await send(body,c)).json();
 assert.equal(first.replay,false);assert.equal(second.replay,true);assert.equal(first.revision,second.revision);
 assert.deepEqual(c.commands().map(x=>JSON.parse(x.init.body).commandId),[COMMAND,COMMAND]);
});
test("concurrent commands each resolve independently and a lost race is a conflict",async()=>{
 let winners=0;const c=cell(()=>winners++===0?json({revision:3,auditDigest:"a".repeat(64),replay:false}):json({code:"conflict"},409));
 const statuses=(await Promise.all(Array.from({length:8},()=>send(command("encounter.approve_admission",{}),c)))).map(r=>r.status).sort();
 assert.deepEqual(statuses,[200,409,409,409,409,409,409,409]);
});
// Routes from #397: replay and concurrency at the browser boundary.
const provision=(c,capabilities=ALL)=>writeEncounterProvisioning(new Request(WEB+"/x",{method:"POST",headers:{origin:WEB,cookie:"__Host-synq_ops_csrf="+CSRF,"x-synq-ops-csrf":CSRF}}),PATIENT,ENCOUNTER,{env,fetcher:c.fetcher,sessionResolver:resolver(capabilities)});
const start=(c,body)=>writeEncounterStateCommand(new Request(WEB+"/x",{method:"POST",body:JSON.stringify(body),headers:{origin:WEB,"content-type":"application/json",cookie:"__Host-synq_ops_csrf="+CSRF,"x-synq-ops-csrf":CSRF}}),PATIENT,ENCOUNTER,{env,fetcher:c.fetcher,sessionResolver:resolver(ALL)});
test("repeated provisioning is a conflict, never a second success, including under concurrency",async()=>{
 let done=false;const c=cell(()=>{if(done)return json({code:"conflict"},409);done=true;return json({provisioned:true},201);});
 const all=await Promise.all(Array.from({length:6},()=>provision(c)));
 assert.deepEqual(all.map(r=>r.status).sort(),[200,409,409,409,409,409]);
 assert.equal((await provision(c)).status,409);
 assert.equal(c.commands().every(x=>x.init.body===undefined),true,"provisioning stays empty-bodied");
});
test("encounter-commands forwards the same command id on replay",async()=>{
 let n=0;const c=cell(()=>json({revision:1,auditDigest:"a".repeat(64),replay:n++>0}));
 const body={commandId:COMMAND,expectedRevision:0,operation:"encounter.checkin",inputs:{}};
 const a=await (await start(c,body)).json(),b=await (await start(c,body)).json();
 assert.equal(a.replay,false);assert.equal(b.replay,true);assert.equal(a.revision,b.revision);
 assert.deepEqual(c.commands().map(x=>JSON.parse(x.init.body).commandId),[COMMAND,COMMAND]);
});
test("ward grant revoke calls the path the service serves (PA-01) with an empty body",async()=>{
 const c=cell(()=>json({revoked:true}));
 const req=new Request(WEB+"/x",{method:"DELETE",body:JSON.stringify({grantId:COMMAND}),headers:{origin:WEB,"content-type":"application/json",cookie:"__Host-synq_ops_csrf="+CSRF,"x-synq-ops-csrf":CSRF}});
 const r=await revokeWardPrivilegeGrant(req,WARD,{env,fetcher:c.fetcher,sessionResolver:resolver(ALL)});
 assert.equal(r.status,200);
 const [call]=c.commands();
 assert.equal(call.url,CELL+`/api/v1/clinical/adt/staff-grants/${COMMAND}/revoke`);
 assert.equal(call.init.method,"POST");
 assert.deepEqual(JSON.parse(call.init.body),{});
 assert.deepEqual(await r.json(),{wardId:WARD,grantId:COMMAND,revoked:true,facilityId:staff.facilityId});
});
