// Source guards for the nurse's "sign and send to the doctor" screens. The behaviour itself is exercised in a browser by
// m03_sign_and_send.browser.mjs and, for the request rules, by m03_triage_handoff_lib.test.mjs and m03_sign_and_send_bff.test.mjs.
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {fill,outcomeTone,signedRowStep} from "../apps/web/lib/triage-handoff.mjs";

const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const assess=read("apps/web/components/triage/TriageAssessmentWorkspace.tsx");
const move=read("apps/web/components/triage/ConsultationAssignStep.tsx");
const signed=read("apps/web/components/triage/SignedPatients.tsx");
const queue=read("apps/web/app/workforce/clinical/TriageQueueWorkspace.tsx");

/** The EN and FR halves of the first text table of a file, as {key: sentence}. Sentences are read as the screen shows them (escapes decoded). */
function texts(src,start){
 const block=src.slice(src.indexOf(start),src.indexOf("} as const;",src.indexOf(start)));
 const half=s=>Object.fromEntries([...s.matchAll(/[{,\s]([A-Za-z0-9_]+):"((?:[^"\\]|\\.)*)"/g)].map(m=>[m[1],JSON.parse('"'+m[2]+'"')]));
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
 assert.match(assess,/if\(dirty\)\{say\("error","sign",\{key:"saveFirst"\}\);return;\}/);
 // The move form repeats the identical request; one live ticket per patient makes the repeat harmless.
 assert.match(move,/await sendToPoint\(\{patientId:row\.patientId,pointId:point\.pointId,source:"TRIAGE",triageCaseId:row\.caseId,emergency:row\.emergency===true/);
});

test("the triage queue gives each row one filled next step and shows a signed patient's place as a state",()=>{
 assert.match(queue,/const next=triageNextStep\(r,canAssess\);/);
 // Drawn row (3-nurse.html): the one filled button; starting or continuing the assessment reads "Triage".
 assert.match(queue,/const first=list\.find\(a=>a\.key===main\)/);
 assert.match(queue,/if\(next==="continue"\|\|card\)return <Link className="button-primary" href=\{caseHref\(r\)\}/);
 // One press for who may assess: a held or paused patient is not among the steps, and every single step stays in the row's panel.
 assert.match(queue,/const card=canAssess===true&&\["firstLook","enqueue","call","start"\]\.includes\(next\);/);
 assert.match(queue,/const rest=list\.filter\(a=>card\|\|a\.key!==main\);/);
 // An arrival from reception opens its triage card at once, not a row that asks for four more presses.
 assert.match(queue,/if\(canAssess!==false\)\{setPatientHandoff\(a\.patientId\);router\.push\(screenPath\("M03-S03"\)\+"\?"\+new URLSearchParams\(\{patient:a\.patientId,case:answer\.caseId\}\)/);
 assert.match(queue,/className="button-primary" onClick=\{first\.run\}/);
 // One read of the signed assessments serves the count at the top of the queue and the list at its foot.
 assert.match(queue,/const signed=useSignedCases\(phase==="ready"\);/);
 assert.match(queue,/<SignedPatients lang=\{locale==="fr"\?"fr":"en"\} canSend=\{canSend\} signed=\{signed\}\/>/);
 // Where the patient is, is a badge in words that match the doctor's screen; "sent" is never said of a patient who is only held.
 assert.match(signed,/<Badge tone="good" icon=\{CircleCheck\}>\{point\?fill\(t\.waiting,\{point\}\):t\.waitingAny\}<\/Badge>/);
 assert.match(signed,/standing\.kind==="heldPayment"\?<Badge tone="warning" icon=\{CreditCard\}>\{t\.heldPayment\}<\/Badge>/);
 assert.equal(T.signed.en.waiting,"Waiting for the doctor at {point}");
 assert.equal(T.signed.fr.waiting,"En attente du médecin\u00a0: {point}");
 assert.equal(T.signed.en.heldPayment,"Waiting for payment at the cashier");
 assert.equal(T.signed.fr.heldPayment,"En attente de paiement à la caisse");
 assert.ok(!("sent" in T.signed.en),"no \"Sent to\" wording left in the list");
 // The controls of a row: one link to send (the patient's ids stay out of the address) and one "Check again".
 assert.equal(signed.split("<PatientTaskLink ").length,2);
 assert.equal(signed.split("<button").length,2,"Check again is the only button written here; Try again is the kit's");
 assert.doesNotMatch(signed,/<Link |\?patient=|caseHref/);
});

test("the signed list offers a step only when it is known to be the right one",()=>{
 assert.equal(signedRowStep("notSent",true),"send");
 assert.equal(signedRowStep("notInQueue",true),"sendUnsure");
 assert.equal(signedRowStep(undefined,true),"check");
 for(const kind of ["waiting","withDoctor","heldPayment","heldVitals","heldTriage"])assert.equal(signedRowStep(kind,true),"none",kind);
 assert.equal(signedRowStep("notSent",false),"noRight");
 // "Nothing to do" is the fallback of the known cases only; an unread place gets "Check again".
 assert.match(signed,/step==="check"\?<button type="button" className="button-secondary" aria-busy=\{checking\|\|undefined\}/);
});

test("signed but not in a doctor's queue is never shown as a success",()=>{
 assert.equal(outcomeTone("queued"),"ok");
 for(const kind of ["none","heldPayment","heldVitals","heldTriage","unknown"])assert.equal(outcomeTone(kind),"warning",kind);
 assert.equal(outcomeTone("unknown","waiting"),"ok");
 assert.equal(outcomeTone("unknown","notInQueue"),"warning");
 assert.match(assess,/const tone=outcome\?outcomeTone\(outcome\.kind,standingNow\?\.kind\):"warning";/);
 assert.match(assess,/data-m03-outcome=\{outcome\.kind\} data-tone=\{tone\}/);
 assert.match(assess,/<p className=\{tone==="ok"\?styles\.ok:styles\.warn\} role="status">\{tone==="ok"\?<CircleCheck aria-hidden="true"\/>:<TriangleAlert aria-hidden="true"\/>\}/);
 // A place that could not be read is said, with a way to read it again; it is never left as a bare "Signed.".
 assert.match(assess,/setStanding\(found\?\?"unread"\);/);
 assert.match(assess,/\{standing==="unread"&&calm\(TriangleAlert,t\.whereUnread\)\}/);
 assert.equal(T.assess.en.whereUnread.includes("could not be checked"),true);
 // Held for payment names the cashier, on the assessment and in the list.
 assert.match(T.assess.en.outCashier,/cashier/);assert.match(T.assess.fr.outCashier,/caisse/);
});

test("the count of signed patients who are in no doctor's queue is said at the top of the triage queue",()=>{
 const top=queue.indexOf("data-m03-signed-count"),list=queue.indexOf("<SignedPatients "),table=queue.indexOf('<table className="list-rows">');
 assert.ok(top>0&&top<table&&table<list,"count above the queue, list below it");
 assert.match(queue,/signed\.read\?\.state==="failed"\?\[t\.signedFailed\]/);
 assert.match(queue,/countText\(signedNow\.notInQueue,t\.signedOut1,t\.signedOutN\)/);
 assert.match(queue,/countText\(signedNow\.unchecked,t\.signedUnchecked1,t\.signedUncheckedN\)/);
 assert.match(queue,/href=\{"#"\+SIGNED_LIST_ID\}/);
 assert.match(signed,/<h2 id=\{SIGNED_LIST_ID\} tabIndex=\{-1\}>/);
});

test("a sentence never names a patient whose name is not known or still being read",()=>{
 // Names are read when the sentence is shown; without one the sentence says "this patient".
 assert.match(assess,/const nameOf=\(id:string\)=>who\[id\]\?\.name\?\?null;/);
 assert.match(assess,/patient:nameOf\(outcome\.patientId\)\?\?t\.patientStart/);
 assert.match(assess,/fill\(t\.lostSign,\{patient:nameOf\(lost\.patientId\)\?\?t\.patientMid\}\)/);
 assert.match(assess,/label=known\?\.name\?patientLabel\(known,locale\):t\.patientMid/);
 assert.doesNotMatch(assess,/name:target\.name|outcome\.name|lostSign\.name/);
 assert.equal(T.assess.en.patientStart,"This patient");assert.equal(T.assess.fr.patientStart,"Ce patient");
 assert.doesNotMatch(move,/patient:patientLabel\(/);
});

test("messages are kept as the names of their sentences and shown beside the action they answer",()=>{
 // No translated sentence is stored in state: a change of language changes the message already on screen.
 assert.doesNotMatch(assess,/say\("(ok|error)",t\./);
 assert.match(assess,/notice\.parts\.map\(part=>part\.key==="staleStage"\?fill\(t\.staleStage,\{stage:t\.stages\[part\.stage\]\?\?t\.stageUnknown\}\):t\[part\.key\]\)/);
 for(const slot of ["begin","save","sign","page"])assert.ok(assess.includes('noticeLine("'+slot+'")'),slot);
 // "Saved" is shown in the sign card, which is where the nurse goes next.
 assert.match(assess,/say\("ok","sign",\{key:"saved"\}\);/);
 // Focus or a live alert, not both: a line that takes focus is not also an alert.
 assert.match(assess,/role=\{notice\.kind==="ok"\?"status":takesFocus\?undefined:"alert"\}/);
 assert.doesNotMatch(assess,/aria-live="polite" ref=\{noticeRef\}/);
 assert.match(queue,/const announce=\(from:"x2"\|"c"\|"t",key:string\)=>/);
 assert.doesNotMatch(queue,/announce\((x2|c|t)\.|locale==="fr"\?"Votre session/);
 assert.doesNotMatch(move,/setNotice\(\{[^}]*text:/);
});

test("a signing press with no answer keeps its own card until its own answer arrives",()=>{
 assert.match(assess,/setLostSigns\(l=>l\.some\(x=>x\.caseId===target\.caseId\)\?l:\[\.\.\.l,target\]\);return;/);
 assert.match(assess,/setLostSigns\(l=>l\.filter\(x=>x\.caseId!==target\.caseId\)\);/);
 assert.doesNotMatch(assess,/setLostSign\(null\)/);
});

test("what is saved is read back and shown above the sign button, and reads never show an older answer over a newer one",()=>{
 assert.ok(assess.indexOf("<RecordedForVisit ")<assess.indexOf('id="m03-s03-sign"'),"recorded entries come before the sign card");
 assert.match(assess,/await loadRecorded\(row\.patientId,row\.caseId\);\s+say\("ok","sign",\{key:"saved"\}\);/);
 // A record that could not be read is said, never shown as an empty record.
 assert.match(assess,/if\(recorded\.state!=="ready"\)return <StateMessage kind="unavailable" message=\{t\.recFailed\} onRetry=\{onRetry\}/);
 assert.match(assess,/<time dateTime=\{o\.takenAt\}>\{showTime\(o\.takenAt\)\}<\/time>/);
 for(const order of ["queueOrder","locateOrder","recordedOrder"])assert.ok(assess.includes("if(!"+order+".newest(turn))"),order);
 assert.match(move,/readOrder/);assert.match(signed,/readOrder/);
});

test("a disabled sign button says why, and signing waits while the consultation points are being read",()=>{
 assert.match(assess,/const pointsPending=canSend&&pointsState==="idle";/);
 assert.match(assess,/disabled=\{!!busy\|\|row\.safetyHold\|\|pointsPending\} aria-describedby=\{row\.safetyHold\?"m03-s03-sign-hold":pointsPending\?"m03-s03-sign-wait":undefined\}/);
 assert.match(assess,/\{row\.safetyHold&&<p id="m03-s03-sign-hold" className=\{styles\.warn\} role="note">/);
 assert.equal(typeof T.assess.en.holdSign,"string");assert.equal(typeof T.assess.fr.holdSign,"string");
});

// The journey's recorder could not read the answer to "Start assessment": the screen looked at the status only and left the body unread,
// so the request stayed open until the wait ended it and was then reported as failed.
test("the answer to a row's command is read in full, whatever its status",()=>{
 const send=queue.slice(queue.indexOf("async function send(row:Row"),queue.indexOf("const why:Record<string,string>"));
 assert.match(send,/const answer=await r\.text\(\)\.catch\(\(\)=>""\);/);
 assert.ok(send.indexOf("const answer=await r.text()")<send.indexOf("if(r.status===200)"),"the answer is read before the status decides what is shown");
 assert.doesNotMatch(send,/r\.json\(\)/);
});
