// Source guards for the nurse's "sign and send to the doctor" screens. The behaviour itself is exercised in a browser by
// m03_sign_and_send.browser.mjs and, for the request rules, by m03_triage_handoff_lib.test.mjs and m03_sign_and_send_bff.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fill} from "../apps/web/lib/triage-handoff.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const assess=read("apps/web/components/triage/TriageAssessmentWorkspace.tsx");
const move=read("apps/web/components/triage/ConsultationAssignStep.tsx");
const signed=read("apps/web/components/triage/SignedPatients.tsx");
const queue=read("apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx");

/** The EN and FR halves of the first text table of a file, as {key: sentence}. */
function texts(src,start){
 const block=src.slice(src.indexOf(start),src.indexOf("} as const;"));
 const half=s=>Object.fromEntries([...s.matchAll(/[{,\s]([A-Za-z0-9_]+):"((?:[^"\\]|\\.)*)"/g)].map(m=>[m[1],m[2]]));
 return {en:half(block.slice(block.indexOf(" en:{"),block.indexOf(" fr:{"))),fr:half(block.slice(block.indexOf(" fr:{")))};
}
const T={assess:texts(assess,"export const ASSESSMENT_TEXT"),move:texts(move,"const TEXT={"),signed:texts(signed,"const TEXT={")};

test("every sentence of the three screens exists in English and in French, with the same blanks to fill",()=>{
 for(const [name,t] of Object.entries(T)){
  assert.deepEqual(Object.keys(t.en).sort(),Object.keys(t.fr).sort(),name+": same keys");
  assert.ok(Object.keys(t.en).length>10,name+": the table was read");
  const blanks=s=>[...s.matchAll(/\{[a-z]+\}/g)].map(m=>m[0]).sort();
  for(const k of Object.keys(t.en))assert.deepEqual(blanks(t.fr[k]),blanks(t.en[k]),name+"."+k+": same blanks");
 }
});

test("the outcome of signing is said in the agreed words, naming the patient and the consultation point",()=>{
 const en=T.assess.en,fr=T.assess.fr,who={patient:"Awa N.",point:"Room 2"};
 assert.equal(fill(en.outQueued,who),"Signed. Awa N. is now waiting for Room 2.");
 assert.equal(fill(en.outHeldPayment,who),"Signed. Awa N. will appear in Room 2's queue when payment is confirmed.");
 assert.equal(en.outNone,"Signed. Not sent to a doctor yet.");
 assert.equal(en.outUnknown,"Signed.");
 assert.equal(fill(fr.outQueued,who),"Signé. Awa N. est maintenant en attente pour Room 2.");
 assert.equal(fill(fr.outHeldPayment,who),"Signé. Awa N. apparaîtra dans la file de Room 2 dès que le paiement sera confirmé.");
 assert.equal(fr.outNone,"Signé. Pas encore envoyé à un médecin.");
 assert.equal(fr.outUnknown,"Signé.");
 for(const k of ["outHeldVitals","outHeldTriage"])for(const t of [en,fr])assert.match(t[k],/\{patient\}.*\{point\}/);
 assert.equal(en.signSend,"Sign and send to the doctor");
 assert.equal(en.sign,"Sign assessment");
 assert.equal(en.backToQueue,"Back to the triage queue");
});

test("refusals are said the same way on both screens, in English and in French",()=>{
 assert.equal(T.move.en.inConsultation,"Already with the doctor.");
 assert.equal(T.move.en.alreadyConsulted,"This visit has already been seen by a doctor.");
 assert.equal(T.move.fr.inConsultation,"Déjà avec le médecin.");
 assert.equal(T.move.fr.alreadyConsulted,"Cette visite a déjà été vue par un médecin.");
 for(const t of [T.move,T.assess]){
  assert.equal(t.en.pointClosed,"That consultation point is closed. Choose another.");
  assert.equal(t.fr.pointClosed,"Ce point de consultation est fermé. Choisissez-en un autre.");
 }
});

test("the screens take the right to send from the queue read and never work it out themselves",()=>{
 assert.match(assess,/setCanSend\(v\.canSendToConsultation===true\)/);
 assert.match(queue,/setCanSend\(raw\.canSendToConsultation===true\)/);
 for(const src of [assess,move,signed,queue])assert.doesNotMatch(src,/triage:(queue|handover)|capabilities/);
 // Payment and the emergency rule are the service's: no screen compares a payment state to decide where the patient goes.
 for(const src of [assess,move,signed])assert.doesNotMatch(src,/paymentState|EMERGENCY_BYPASS|paymentCleared/);
});

test("signing names the point only as the command's reference, and every command goes through the one kept-request sender",()=>{
 assert.match(assess,/action:"ASSESSMENT_ATTEST",\.\.\.\(target\.pointId\?\{extra:\{reference:target\.pointId\}\}:\{\}\)/);
 assert.match(assess,/sendTriageSteps<\(keyof Form\)\[\]>\(\{ledger,caseId:target\.caseId,revision:target\.revision,screen:SCREEN,steps,post:post\(target\)/);
 // One sender: the screen builds no command body and no command id of its own.
 assert.equal(assess.split("/api/clinical/triage/commands/").length,2);
 assert.doesNotMatch(assess,/JSON\.stringify\(\{commandId/);
 assert.match(assess,/commandLedger\(\(\)=>uuidV4\(\)\)/);
 // Entries still in the form are never left out of a signature.
 assert.match(assess,/if\(dirty\)\{say\("error",t\.saveFirst\);return;\}/);
 // The move form repeats the identical request; one live ticket per patient makes the repeat harmless.
 assert.match(move,/await sendToPoint\(\{patientId:row\.patientId,pointId:point\.pointId,source:"TRIAGE",triageCaseId:row\.caseId,emergency:row\.emergency===true/);
});

test("the triage queue gives each row one filled next step and shows a signed patient's place as a state",()=>{
 assert.match(queue,/const next=triageNextStep\(r,canAssess\);/);
 assert.match(queue,/className=\{a\.key===main\?"button-primary":"button-secondary"\}/);
 assert.match(queue,/\{next==="continue"&&<Link className="button-primary" href=\{caseHref\(r\)\}/);
 assert.match(queue,/<SignedPatients lang=\{locale==="fr"\?"fr":"en"\} canSend=\{canSend\}\/>/);
 // "Sent to …" is a badge; the only control in the list is the link for a patient who is in no queue.
 assert.match(signed,/<Badge tone="good" icon=\{CircleCheck\}>\{fill\(t\.sent,\{point:name\}\)\}<\/Badge>/);
 assert.equal(signed.split("<Link ").length,2);
 assert.doesNotMatch(signed,/<button/);
 assert.equal(T.signed.en.sent,"Sent to {point}");
 assert.equal(T.signed.fr.sent,"Envoyé à {point}");
});
