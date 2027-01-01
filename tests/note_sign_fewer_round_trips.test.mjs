// Signing a note took 5 to 10 seconds on the hospital's system (launch test of 28 December 2026): no slow step, only many calls one after the
// other. The steps of one form now travel in one call that checks the person, the disclosure decision and the patient once, in the same order;
// the revision is read ahead of the press; "Signed" is said when the service answers. No check is dropped and nothing is kept between calls.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {randomBytes} from "node:crypto";
import {sealStaffSession,STAFF_COOKIE} from "../apps/web/lib/clinical-session.mjs";
import {parseNoteCommandSequence,writeNoteCommand,writeNoteCommandSequence,NOTE_SEQUENCE_MAX} from "../apps/web/lib/longitudinal-note-commands.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const actor="11111111-1111-4111-8111-111111111111",tenant="22222222-2222-4222-8222-222222222222",facility="33333333-3333-4333-8333-333333333333",
 patient="44444444-4444-4444-8444-444444444444",encounter="55555555-5555-4555-8555-555555555555",noteId="66666666-6666-4666-8666-666666666666";
const id=n=>"7777777"+n+"-7777-4777-8777-777777777777";
const env={MEDICURIA_STAFF_COOKIE_KEY:randomBytes(32).toString("hex"),MEDICURIA_TRUSTED_CELL_ORIGIN:"https://clinical.examplehospital.cm/",MEDICURIA_WEB_PUBLIC_ORIGIN:"https://staff.examplehospital.cm"};
const stamp=Date.now(),token="VerifiedOpaqueToken1234567890";
const cookie=caps=>sealStaffSession({issuer:"MEDICURIA_OIDC_VERIFIED_V1",actorId:actor,tenantId:tenant,facilityId:facility,bearer:token,issuedAt:stamp-2000,expiresAt:stamp+600000,capabilities:caps},{env,now:stamp});
const four=(from=3)=>[["note.create_draft",{noteId}],["note.title_draft",{noteId,title:"Nursing note"}],["note.write_draft",{noteId,body:"Synthetic text"}],["note.sign",{noteId}]]
 .map(([operation,inputs],i)=>({commandId:id(i),expectedRevision:from+i,operation,inputs}));
function req(body,{caps=["patient:view","note.write","note.sign"],csrf=true,path="command-sequence"}={}){
 const headers={"Content-Type":"application/json",origin:"https://staff.examplehospital.cm",cookie:STAFF_COOKIE+"="+cookie(caps)+"; __Host-synq_ops_csrf="+"c".repeat(40),...(csrf?{"x-synq-ops-csrf":"c".repeat(40)}:{})};
 return new Request("https://staff.examplehospital.cm/api/clinical/longitudinal/"+patient+"/"+encounter+"/"+path,{method:"POST",headers,body:JSON.stringify(body)});
}
const json=(v,s=200)=>new Response(JSON.stringify(v),{status:s,headers:{"Content-Type":"application/json","Cache-Control":"no-store"}});
/** clinical-core as the web sees it: every call is written down in order; a command answers with the next revision unless `refuse` names its step. */
function upstream(calls,{refuse=null,disclosure=true,patientStatus=200}={}){
 let commands=0;
 return async(url,init)=>{
  const path=new URL(url).pathname;calls.push(path.replace(/[0-9a-f-]{36}/g,"*"));
  if(path==="/api/v1/facility/context")return json({facilityId:facility,revision:2});
  if(path==="/api/v1/security/encounter-disclosure")return disclosure?json({actorId:actor,tenantId:tenant,facilityId:facility,patientId:patient,encounterId:encounter,resource:"note.read",decision:"ALLOW",revision:1,expiresAt:Date.now()+30000}):json({},403);
  if(path==="/api/v1/patients/"+patient)return patientStatus===200?json({patientId:patient,identityStatus:"verified",revision:1}):json({},patientStatus);
  const sent=JSON.parse(init.body),step=commands++;
  if(refuse&&refuse.step===step)return json({code:refuse.code??"refused"},refuse.status);
  return json({revision:sent.expectedRevision+1,auditDigest:"a".repeat(64),replay:false});
 };
}
const COMMAND="/api/v1/clinical/patients/*/encounters/*/commands";

test("a sequence is one to four commands, each at the revision the one before leaves, with different ids",()=>{
 assert.equal(NOTE_SEQUENCE_MAX,4);
 assert.equal(parseNoteCommandSequence({commands:four()}).length,4);
 assert.equal(parseNoteCommandSequence({commands:[]}),null);
 assert.equal(parseNoteCommandSequence({commands:[...four(),{...four()[3],commandId:id(9),expectedRevision:7}]}),null);
 assert.equal(parseNoteCommandSequence({commands:four(),tenantId:tenant}),null);
 assert.equal(parseNoteCommandSequence({commands:four().map(c=>({...c,expectedRevision:3}))}),null,"the same revision twice");
 assert.equal(parseNoteCommandSequence({commands:four().map(c=>({...c,commandId:id(0)}))}),null,"the same id twice");
 assert.equal(parseNoteCommandSequence({commands:[{...four()[0],actorId:actor}]}),null);
 assert.equal(parseNoteCommandSequence(four()),null);
});
test("create, title, text and sign in one call: 7 calls to clinical-core one after the other instead of 16, in the order of the gates",async()=>{
 const calls=[];
 const r=await writeNoteCommandSequence(req({commands:four()}),patient,encounter,{env:{...env,MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE:"1"},fetcher:upstream(calls)});
 assert.equal(r.status,200);
 const b=await r.json();
 assert.deepEqual(b.steps.map(s=>[s.operation,s.revision]),[["note.create_draft",4],["note.title_draft",5],["note.write_draft",6],["note.sign",7]]);
 assert.equal(b.stopped,null);
 // The facility read travels with the session; then the disclosure decision, only then the patient, only then the commands.
 assert.deepEqual(calls,["/api/v1/facility/context","/api/v1/security/encounter-disclosure","/api/v1/patients/*",COMMAND,COMMAND,COMMAND,COMMAND]);
 // The same four steps as four calls of the browser: the three gates are passed four times.
 const single=[];
 for(const c of four()){const one=await writeNoteCommand(req(c,{path:"commands"}),patient,encounter,{env:{...env,MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE:"1"},fetcher:upstream(single)});assert.equal(one.status,200);}
 assert.equal(single.length,16);
});
test("a refused disclosure or an unknown patient stops the call before the patient is read and before anything is written",async()=>{
 let calls=[];
 let r=await writeNoteCommandSequence(req({commands:four()}),patient,encounter,{env:{...env,MEDICURIA_REQUIRE_ENCOUNTER_DISCLOSURE:"1"},fetcher:upstream(calls,{disclosure:false})});
 assert.equal(r.status,404);assert.deepEqual(calls,["/api/v1/facility/context","/api/v1/security/encounter-disclosure"]);
 calls=[];
 r=await writeNoteCommandSequence(req({commands:four()}),patient,encounter,{env,fetcher:upstream(calls,{patientStatus:404})});
 assert.equal(r.status,404);assert.ok(!calls.includes(COMMAND));
});
test("the sequence stops at the first refused step: what was saved is said, the refusal is said with its step, nothing after it is sent",async()=>{
 const calls=[];
 const r=await writeNoteCommandSequence(req({commands:four()}),patient,encounter,{env,fetcher:upstream(calls,{refuse:{step:1,status:409}})});
 const b=await r.json();
 assert.equal(r.status,200);assert.equal(b.steps.length,1);assert.deepEqual(b.stopped,{step:1,status:409,code:"state_conflict"});
 assert.equal(calls.filter(c=>c===COMMAND).length,2);
});
test("a person without the right to sign has the text saved and the signature refused, as with single calls",async()=>{
 const calls=[];
 const r=await writeNoteCommandSequence(req({commands:four()},{caps:["patient:view","note.write"]}),patient,encounter,{env,fetcher:upstream(calls)});
 const b=await r.json();
 assert.equal(b.steps.length,3);assert.deepEqual(b.stopped,{step:3,status:404,code:"not_found"});
 assert.equal(calls.filter(c=>c===COMMAND).length,3,"the signature is never sent");
 // Without the right to write notes nothing at all is sent.
 const none=[];
 const refused=await writeNoteCommandSequence(req({commands:four()},{caps:["patient:view","note.sign"]}),patient,encounter,{env,fetcher:upstream(none)});
 assert.equal(refused.status,404);assert.deepEqual(none,[]);
});
test("the signer's missing authority keeps its own name, and the request gates are those of a single command",async()=>{
 const r=await writeNoteCommandSequence(req({commands:four()}),patient,encounter,{env,fetcher:upstream([],{refuse:{step:3,status:409,code:"signing_authority_missing"}})});
 assert.deepEqual((await r.json()).stopped,{step:3,status:403,code:"signing_authority_missing"});
 const calls=[];
 assert.equal((await writeNoteCommandSequence(req({commands:four()},{csrf:false}),patient,encounter,{env,fetcher:upstream(calls)})).status,403);
 assert.equal((await writeNoteCommandSequence(req({commands:four()}),patient,encounter,{env:{...env,MEDICURIA_WEB_PUBLIC_ORIGIN:"https://other.examplehospital.cm"},fetcher:upstream(calls)})).status,403);
 assert.equal((await writeNoteCommandSequence(req({commands:"x"}),patient,encounter,{env,fetcher:upstream(calls)})).status,400);
 assert.deepEqual(calls,[]);
});
test("nothing is kept between calls, and the order disclosure, patient, command stands in the source",()=>{
 const src=read("apps/web/lib/longitudinal-note-commands.mjs");
 const open=src.slice(src.indexOf("async function openVisit"),src.indexOf("async function sendCommand"));
 assert.ok(open.indexOf("await admission(")<open.indexOf("await authorizeEncounterDisclosure(")&&open.indexOf("await authorizeEncounterDisclosure(")<open.indexOf('"/api/v1/patients/"'));
 assert.doesNotMatch(src,/new Map\(|new WeakMap\(|globalThis|Promise\.all/);
 assert.match(read("apps/web/app/api/clinical/longitudinal/[patientId]/[encounterId]/command-sequence/route.ts"),/writeNoteCommandSequence\(request,patientId,encounterId\)/);
});
test("the nurse's form sends its steps in one call and reads the revision ahead of the press",()=>{
 const src=read("apps/web/components/clinical-documents/NurseDocumentCreate.tsx");
 assert.match(src,/base\+"\/command-sequence"/);
 assert.doesNotMatch(src,/base\+"\/commands"/);
 assert.match(src,/const ahead=useRef/);
 // Out of date at the press: read again and sent once more, only when nothing was written.
 assert.match(src,/if\(readAhead&&end\.status===409&&!end\.moved\)\{afterStep\(cmd,409,uuidV4\);continue;\}/);
 assert.match(src,/if\(busy\|\|under\.current\)return;/);
});
test("signing an opened draft is one call at the press; a revision that went out of date is read again once",()=>{
 const src=read("apps/web/components/clinical-documents/SignOwnDraft.tsx");
 assert.match(src,/const ahead=useRef<number\|null>\(null\)/);
 assert.match(src,/if\(readAhead&&r\.status===409\)continue;/);
 assert.match(src,/if\(r\.status===200\)\{next=t\.signed;onSigned\(\);return;\}/);
});
test("the note page says Signed when the service answers and reads the note again behind it; a read that fails never takes the word back",()=>{
 const src=read("apps/web/components/notes/NoteWorkbench.tsx");
 assert.match(src,/const SIGNATURES=\["note\.sign","note\.sign_amendment","note\.cosign"\];/);
 const at=src.indexOf("if(SIGNATURES.includes(operation)){"),block=src.slice(at,src.indexOf("const refreshed=await readNote(target,kept);"));
 assert.ok(at>0);
 assert.match(block,/setMessage\(x\.signed\);setPhase\("ready"\);\n\s*void readNote\(target,kept,undefined,true\)/);
 assert.doesNotMatch(block,/await readNote/);
 assert.match(block,/setUnread\(true\);setMessage\(x\.signed\+" "\+x\.refresh\)/);
 // The quiet read changes no phase on a failure; the other steps still wait for their read, and the buttons stay closed until the note was read.
 assert.match(src,/const failed=\(p:Phase\)=>\{if\(!quiet\)setPhase\(p\);return false;\};/);
 assert.match(src,/disabled=\{busy\|\|acceptedReadbackPending\.current\|\|!loadedCurrent\|\|!ok\}/);
 assert.match(src,/signed:"Signed\."/);assert.match(src,/signed:"Signé\."/);
});
test("clinical-core reads the rights once per request and checks the history without searching a list for every event",()=>{
 const admit=read("services/clinical-core/src/main/java/org/medicuria/security/TrustedSessionAdmission.java");
 assert.match(admit,/public interface FencedPrivilegeSource extends PrivilegeSource,SessionEpochFence \{\}/);
 assert.match(admit,/if\(!\(epochFence==privileges&&privileges instanceof FencedPrivilegeSource\)&&!epochFence\.current\(c,serverNow\)\)return Optional\.empty\(\);/);
 assert.match(read("services/clinical-core/src/main/java/org/medicuria/testdeployment/SyntheticRoster.java"),/implements TrustedSessionAdmission\.FencedPrivilegeSource,/);
 const core=read("services/clinical-core/src/main/java/org/medicuria/longitudinal/ClinicalCaseCore.java");
 assert.match(core,/Set<Event> sent=new HashSet<>\(state\.outbox\);/);assert.doesNotMatch(core,/state\.outbox\.contains\(/);
});
