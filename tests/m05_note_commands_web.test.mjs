/**
 * Writing and signing clinical notes: the same 24 operations as clinical-core, checked origin, session and right, and refusals without
 * detail.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {parseNoteCommand,writeNoteCommand,NOTE_COMMANDS} from "../apps/web/lib/longitudinal-note-commands.mjs";
import {validateLongitudinalSource} from "../apps/web/lib/longitudinal-cell.mjs";
const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",
 facility="33333333-3333-4333-8333-333333333333",patient="44444444-4444-4444-8444-444444444444",
 encounter="55555555-5555-4555-8555-555555555555",noteId="66666666-6666-4666-8666-666666666666",
 cmdId="77777777-7777-4777-8777-777777777777";
const env={MEDICURIA_STAFF_COOKIE_KEY:randomBytes(32).toString("hex"),MEDICURIA_TRUSTED_CELL_ORIGIN:"https://clinical.examplehospital.cm/",MEDICURIA_WEB_PUBLIC_ORIGIN:"https://staff.examplehospital.cm"};
const stamp=Date.now(),token="VerifiedOpaqueToken1234567890";
const cookie=caps=>sealStaffSession({issuer:"MEDICURIA_OIDC_VERIFIED_V1",actorId:actor,tenantId:tenant,facilityId:facility,bearer:token,issuedAt:stamp-2000,expiresAt:stamp+600000,capabilities:caps},{env,now:stamp});
const all=["patient:view","note.write","note.sign"];
const cmd=(operation="note.write_draft",inputs={noteId,body:"Synthetic text"})=>({commandId:cmdId,expectedRevision:3,operation,inputs});
function req(body,{caps=all,origin="https://staff.examplehospital.cm",type="application/json"}={}){
 const headers={"Content-Type":type,cookie:STAFF_COOKIE+"="+cookie(caps)+"; __Host-synq_ops_csrf="+"c".repeat(40),"x-synq-ops-csrf":"c".repeat(40)};
 if(origin)headers.origin=origin;
 return new Request("https://staff.examplehospital.cm/api/clinical/longitudinal/"+patient+"/"+encounter+"/commands",{method:"POST",headers,body:typeof body==="string"?body:JSON.stringify(body)});
}
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
function upstream(calls,result={revision:4,auditDigest:"a".repeat(64),replay:false}){
 return async(url,init)=>{
  calls.push({url,init});
  if(url.endsWith("/api/v1/facility/context"))return json({facilityId:facility,revision:2});
  if(url.endsWith("/api/v1/patients/"+patient))return json({patientId:patient,identityStatus:"verified",revision:1});
  return json(result);
 };
}
test("allowlist matches the 24 NoteActions operations exactly",()=>{
 const java=readFileSync("services/clinical-core/src/main/java/org/medicuria/longitudinal/NoteActions.java","utf8");
 const ops=[...java.matchAll(/case "(note\.[a-z_]+)" -> validateExact\(args((?:,"[A-Za-z]+")*)\)/g)];
 assert.equal(ops.length,24);assert.equal(Object.keys(NOTE_COMMANDS).length,24);
 for(const m of ops){
  const want=[...m[2].matchAll(/"([A-Za-z]+)"/g)].map(x=>x[1]).sort();
  assert.deepEqual([...NOTE_COMMANDS[m[1]].in].sort(),want,m[1]);
 }
});
test("parseNoteCommand refuses scope fields, extras, bad ids, oversize and unknown operations",()=>{
 assert.ok(parseNoteCommand(cmd()));
 assert.equal(parseNoteCommand({...cmd(),tenantId:tenant}),null);
 assert.equal(parseNoteCommand({...cmd(),actorId:actor}),null);
 assert.equal(parseNoteCommand(cmd("note.write_draft",{noteId,body:"x",authorId:actor})),null);
 assert.equal(parseNoteCommand(cmd("note.write_draft",{noteId,body:"x",at:"2026-01-01T00:00:00Z"})),null);
 assert.equal(parseNoteCommand(cmd("note.write_draft",{noteId})),null);
 assert.equal(parseNoteCommand(cmd("note.write_draft",{noteId:"nope",body:"x"})),null);
 assert.equal(parseNoteCommand(cmd("note.write_draft",{noteId,body:"x".repeat(8193)})),null);
 assert.equal(parseNoteCommand(cmd("note.write_draft",{noteId,body:""})),null);
 assert.equal(parseNoteCommand(cmd("observation.capture_numeric",{noteId})),null);
 assert.equal(parseNoteCommand(cmd("constructor",{})),null);
 assert.equal(parseNoteCommand(cmd("note.mark_confidential",{noteId,confidential:"yes"})),null);
 assert.equal(parseNoteCommand({...cmd(),expectedRevision:-1}),null);
 assert.equal(parseNoteCommand({...cmd(),expectedRevision:1.5}),null);
 assert.equal(parseNoteCommand({...cmd(),commandId:"x"}),null);
 assert.equal(parseNoteCommand([]),null);
});
test("fails closed when the clinical cell is not configured",async()=>{
 const r=await writeNoteCommand(req(cmd()),patient,encounter,{env:{...env,MEDICURIA_TRUSTED_CELL_ORIGIN:undefined},fetcher:async()=>{throw new Error("must not fetch");}});
 assert.equal(r.status,503);assert.equal((await r.json()).code,"cell_not_integrated");
});
test("origin, content type, authentication and capabilities are enforced before any upstream write",async()=>{
 const calls=[];const o={env,fetcher:upstream(calls)};
 assert.equal((await writeNoteCommand(req(cmd(),{origin:null}),patient,encounter,o)).status,403);
 assert.equal((await writeNoteCommand(req(cmd(),{origin:"https://evil.example"}),patient,encounter,o)).status,403);
 assert.equal((await writeNoteCommand(req(cmd(),{type:"text/plain"}),patient,encounter,o)).status,415);
 assert.equal((await writeNoteCommand(req("{not json"),patient,encounter,o)).status,400);
 assert.equal((await writeNoteCommand(req(cmd()),"bad",encounter,o)).status,400);
 const noAuth=new Request("https://staff.examplehospital.cm/x",{method:"POST",headers:{origin:"https://staff.examplehospital.cm","Content-Type":"application/json",cookie:"__Host-synq_ops_csrf="+"c".repeat(40),"x-synq-ops-csrf":"c".repeat(40)},body:JSON.stringify(cmd())});
 assert.equal((await writeNoteCommand(noAuth,patient,encounter,o)).status,401);
 assert.equal((await writeNoteCommand(req(cmd(),{caps:["patient:view"]}),patient,encounter,o)).status,404);
 assert.equal((await writeNoteCommand(req(cmd("note.sign",{noteId}),{caps:["patient:view","note.write"]}),patient,encounter,o)).status,404);
 assert.equal((await writeNoteCommand(req(cmd("note.entered_in_error",{noteId,reason:"x"})),patient,encounter,o)).status,404);
 assert.ok(!calls.some(c=>c.init.method==="POST"),"no command reached the clinical cell");
});
test("a valid command is forwarded with only the whitelisted body and the staff bearer",async()=>{
 const calls=[];
 const r=await writeNoteCommand(req(cmd()),patient,encounter,{env,fetcher:upstream(calls)});
 assert.equal(r.status,200);
 const out=await r.json();
 assert.equal(out.revision,4);assert.equal(out.facilityId,facility);assert.equal(out.replay,false);
 const post=calls.find(c=>c.init.method==="POST");
 assert.equal(post.url,"https://clinical.examplehospital.cm/api/v1/clinical/patients/"+patient+"/encounters/"+encounter+"/commands");
 assert.equal(post.init.headers.Authorization,"Bearer "+token);
 assert.deepEqual(Object.keys(JSON.parse(post.init.body)).sort(),["commandId","expectedRevision","inputs","operation"]);
});
test("a malformed or oversize upstream answer is refused and upstream refusals never leak detail",async()=>{
 for(const bad of [{revision:0,auditDigest:"a".repeat(64),replay:false},{revision:2,auditDigest:"zz",replay:false},{revision:2,auditDigest:"a".repeat(64),replay:false,extra:1}]){
  const r=await writeNoteCommand(req(cmd()),patient,encounter,{env,fetcher:upstream([],bad)});
  assert.equal(r.status,503);
 }
 const conflict=async(url)=>url.endsWith("/commands")?json({status:409,code:"state_conflict"},409):upstream([])(url,{});
 const r=await writeNoteCommand(req(cmd()),patient,encounter,{env,fetcher:async(url,i)=>url.endsWith("/commands")?json({status:409},409):upstream([])(url,i)});
 assert.equal(r.status,409);assert.equal((await r.json()).code,"state_conflict");assert.ok(conflict);
});
test("a signature refused for the signer's own right says so and is not taken for somebody else's note",async()=>{
 const refuse=body=>async(url,i)=>url.endsWith("/commands")?json(body,409):upstream([])(url,i);
 const sign=body=>writeNoteCommand(req(cmd("note.sign",{noteId})),patient,encounter,{env,fetcher:refuse(body)});
 const r=await sign({status:409,code:"signing_authority_missing"});
 assert.equal(r.status,403);assert.equal((await r.json()).code,"signing_authority_missing");
 // Any other code stays the plain conflict it was.
 const other=await sign({status:409,code:"something_else"});assert.equal(other.status,409);assert.equal((await other.json()).code,"state_conflict");
 // The note workbench keeps the note open: the code is read before the branch that closes it.
 const ui=readFileSync("apps/web/components/notes/NoteWorkbench.tsx","utf8"),send=ui.slice(ui.indexOf('fetch(base+"/commands"'));
 assert.ok(send.indexOf('setPhase("unsigned")')>0&&send.indexOf('setPhase("unsigned")')<send.indexOf("scrubDenied(r.status)"));
});
test("screens M05-S02/S04/S05 route to the note workbench on the existing canonical routes",()=>{
 const page=readFileSync("apps/web/app/workforce/clinical/[screenId]/page.tsx","utf8");
 const ui=readFileSync("apps/web/components/notes/NoteWorkbench.tsx","utf8");
 assert.ok(page.includes('new Set(["M05-S02","M05-S04","M05-S05"])')&&page.includes("<NoteWorkbench"));
 for(const m of ['aria-live="polite"','role="status"',"Français","lang={lang}","uuidV4()","expectedRevision:revision"])assert.ok(ui.includes(m),m);
 assert.ok(!/tenantId|facilityId|actorId|localStorage/.test(ui));
});
test("note read validation requires bounded, well-formed sections",()=>{
 const note={id:noteId,status:"DRAFT",author:actor,title:"t",body:"b",confidential:false,signer:null,signedAt:null,cosignPending:false,sections:{plan:"synthetic"}};
 const ok=(n)=>validateLongitudinalSource("note",n,{},{memberId:noteId});
 assert.equal(ok(note),true);assert.equal(ok({...note,sections:{}}),true);
 const {sections:_gone,...withoutSections}=note;assert.equal(ok(withoutSections),false);
 for(const bad of [{signer:"x"},{signedAt:"yesterday"},{cosignPending:null}])assert.equal(ok({...note,...bad}),false,JSON.stringify(bad));
 const {cosignPending:_c,...withoutCosign}=note;assert.equal(ok(withoutCosign),false);
 const index=parent=>validateLongitudinalSource("note-index",{notes:[{id:noteId,status:"SIGNED",title:"t",confidential:false,parent}],nextId:null},{limit:50},{});
 assert.ok(index(null)&&index(actor));assert.ok(!index("x")&&!index(undefined));
 for(const sections of [null,[],"x",{plan:1},{plan:""},{plan:"x".repeat(4097)},{["k".repeat(81)]:"x"},Object.fromEntries(Array.from({length:17},(_,i)=>["s"+i,"x"]))])
  assert.equal(ok({...note,sections}),false,JSON.stringify(sections).slice(0,40));
});
test("M05-S01 hands off to the note editor without identifiers in the URL",()=>{
 const ws=readFileSync("apps/web/components/encounters/EncounterOverview.tsx","utf8");
 const ui=readFileSync("apps/web/components/notes/NoteWorkbench.tsx","utf8");
 assert.ok(ws.includes("useM05NavigationHandoff(")&&ws.includes("onWriteNote={sendNoteContext}"),"the consultation workspace carries the visit to the note editor");
 assert.ok(!/M05-S02[?]/.test(ws),"no query string on the hand-off link");
 assert.ok(ui.includes("takeContext()"));
 assert.doesNotMatch(ws,/sessionStorage\.setItem/);
 const handoff=readFileSync("apps/web/lib/clinical-notes-and-diagnoses/task-context.ts","utf8");assert.doesNotMatch(handoff,/sessionStorage\.(?:getItem|setItem)/);
});
test("M05-S02 edits the four specified sections through set_section and remove_section and can start a draft",()=>{
 const ui=readFileSync("apps/web/components/notes/NoteWorkbench.tsx","utf8");
 for(const m of ['["history","examination","assessment","plan"]','"note.set_section"','"note.remove_section"','"note.create_draft"',"Examination","Examen"])assert.ok(ui.includes(m),m);
});
test("M05-S04 shows active diagnoses and never reports none for a failed read",()=>{
 const ui=readFileSync("apps/web/components/notes/NoteWorkbench.tsx","utf8");
 assert.ok(ui.includes('bff<{diagnoses:Diagnosis[]}>("diagnoses","GET","lineage/"'));
 assert.ok(ui.includes('d.status==="ACTIVE"'));
 assert.ok(ui.includes('dx.state==="ok"&&active.length===0'),"the empty message needs a successful read");
 assert.ok(ui.includes("not a statement that none exist")&&ui.includes("ne signifie pas"));
 assert.ok(!/dangerouslySetInnerHTML|innerHTML/.test(ui));
});
