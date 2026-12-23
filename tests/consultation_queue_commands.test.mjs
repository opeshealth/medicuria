// Queue actions that are safe to repeat, and the doctor's own consultations in progress (first delivery: triage → doctor's queue → consultation).
// Pure helpers shared by the consultation queue and the chart; the transport here is synthetic.
import test from "node:test";
import assert from "node:assert/strict";
import {queueCommand,sameCommand,sendQueueCommand,rowAction,ownConsultations,ticketForVisit,refusalReason,holdQueueRows,queueWait,waitWords,focusAfterAction} from "../apps/web/lib/consultation/queue-commands.mjs";
import {queueNumberText,rowIdentified} from "../apps/web/lib/consultation/patient-summary.mjs";

const ENTRY="11111111-1111-4111-8111-111111111111",PATIENT="22222222-2222-4222-8222-222222222222",VISIT="33333333-3333-4333-8333-333333333333";
const ME="4a4b4c4d-4444-4444-8444-44444444abcd",OTHER="55555555-5555-4555-8555-555555555555",COMMAND="6a6b6c6d-6666-4666-8666-66666666abcd";
const entry={entryId:ENTRY,patientId:PATIENT,state:"CALLED",revision:2};
const answer=(status,body)=>({status,json:async()=>body});
const started={entryId:ENTRY,state:"IN_CONSULTATION",revision:3,encounterId:VISIT,replay:false};
/** A transport that plays the given steps in order and records every body it was sent. */
function transport(...steps){
 const sent=[];
 return {sent,post:async body=>{sent.push(structuredClone(body));const step=steps[sent.length-1];if(!step)throw new Error("unexpected request");if(step instanceof Error)throw step;return step;}};
}

test("an action is one command: the ticket, the revision the screen read, and a command id chosen once",()=>{
 assert.deepEqual(queueCommand(entry,"START",COMMAND),{entryId:ENTRY,body:{action:"START",expectedRevision:2,commandId:COMMAND}});
 assert.deepEqual(queueCommand(entry,"REMOVE",COMMAND,"Left before being seen").body,{action:"REMOVE",expectedRevision:2,commandId:COMMAND,reason:"Left before being seen"});
 assert.deepEqual(queueCommand(entry,"COMPLETE",COMMAND,undefined,undefined,[ENTRY]).body,{action:"COMPLETE",expectedRevision:2,commandId:COMMAND,seenCriticalResults:[ENTRY]});
 assert.ok(!("seenCriticalResults" in queueCommand(entry,"COMPLETE",COMMAND,undefined,undefined,[]).body));
 assert.throws(()=>queueCommand(entry,"START","not-a-uuid"));
});

test("pressing the same action on the unchanged ticket is the same command; anything else is a new one",()=>{
 const pending=queueCommand(entry,"START",COMMAND);
 assert.ok(sameCommand(pending,entry,"START"));
 assert.ok(!sameCommand(pending,{...entry,revision:3},"START"),"the ticket changed");
 assert.ok(!sameCommand(pending,entry,"CALL"),"another action");
 assert.ok(!sameCommand(pending,{...entry,entryId:PATIENT},"START"),"another ticket");
 assert.ok(!sameCommand(queueCommand(entry,"REMOVE",COMMAND,"a"),entry,"REMOVE","b"),"another reason");
 assert.ok(!sameCommand(null,entry,"START"));
});

test("a confirmed start returns the visit clinical-core opened",async()=>{
 const t=transport(answer(200,started));
 assert.deepEqual(await sendQueueCommand(queueCommand(entry,"START",COMMAND),t.post),{kind:"done",receipt:{entryId:ENTRY,state:"IN_CONSULTATION",revision:3,encounterId:VISIT,replay:false}});
 assert.equal(t.sent.length,1);
});

test("a lost reply is retried once with the identical request, and the replayed answer counts as the first one",async()=>{
 const t=transport(new TypeError("Failed to fetch"),answer(200,{...started,replay:true}));
 const outcome=await sendQueueCommand(queueCommand(entry,"START",COMMAND),t.post);
 assert.deepEqual(outcome,{kind:"done",receipt:{entryId:ENTRY,state:"IN_CONSULTATION",revision:3,encounterId:VISIT,replay:true}});
 assert.equal(t.sent.length,2);
 assert.deepEqual(t.sent[1],t.sent[0],"same command id, same revision, same body");
 assert.equal(t.sent[0].commandId,COMMAND);
});

test("an answer that says the service did not reply (5xx, timeout) is a lost reply too",async()=>{
 for(const status of [500,502,503,504,408]){
  const t=transport(answer(status,{status,code:"consultation_unavailable"}),answer(200,started));
  assert.equal((await sendQueueCommand(queueCommand(entry,"START",COMMAND),t.post)).kind,"done",String(status));
  assert.deepEqual(t.sent[1],t.sent[0]);
 }
});

test("two lost replies leave the command to be sent again by the person, still unchanged",async()=>{
 const command=queueCommand(entry,"START",COMMAND);
 const t=transport(new TypeError("Failed to fetch"),answer(503,{status:503,code:"consultation_unavailable"}));
 assert.deepEqual(await sendQueueCommand(command,t.post),{kind:"unreachable"});
 assert.equal(t.sent.length,2,"one automatic retry, not more");
 const again=transport(answer(200,{...started,replay:true}));
 assert.equal((await sendQueueCommand(command,again.post)).kind,"done");
 assert.deepEqual(again.sent[0],t.sent[0],"Try again sends the kept command");
});

test("a changed ticket is reported as stale, without a retry",async()=>{
 const t=transport(answer(409,{status:409,code:"stale_revision"}));
 assert.deepEqual(await sendQueueCommand(queueCommand(entry,"START",COMMAND),t.post),{kind:"stale"});
 assert.equal(t.sent.length,1);
});

test("a refusal is final and keeps its code; an unreadable refusal has none",async()=>{
 for(const [status,code] of [[409,"state_conflict"],[409,"command_id_reused"],[404,"not_found"],[400,"invalid_request"],[401,"authentication_required"]]){
  const t=transport(answer(status,{status,code}));
  assert.deepEqual(await sendQueueCommand(queueCommand(entry,"START",COMMAND),t.post),{kind:"refused",status,code});
  assert.equal(t.sent.length,1);
 }
 const unreadable=transport({status:409,json:async()=>{throw new SyntaxError("not JSON");}});
 assert.deepEqual(await sendQueueCommand(queueCommand(entry,"START",COMMAND),unreadable.post),{kind:"refused",status:409,code:null});
});

test("only a receipt for this ticket at the next revision counts; a start must leave it in consultation",async()=>{
 const refused={kind:"refused",status:200,code:null};
 for(const body of [null,{...started,entryId:PATIENT},{...started,revision:2},{...started,revision:4},{...started,state:"CALLED"},"text"]){
  const t=transport(answer(200,body));
  assert.deepEqual(await sendQueueCommand(queueCommand(entry,"START",COMMAND),t.post),refused,JSON.stringify(body));
 }
 const called=transport(answer(200,{entryId:ENTRY,state:"CALLED",revision:2}));
 assert.equal((await sendQueueCommand(queueCommand({...entry,state:"WAITING",revision:1},"CALL",COMMAND),called.post)).kind,"done");
});

test("the visit on a receipt is a UUID or nothing: the chart then asks for the visit as before",async()=>{
 for(const encounterId of [null,undefined,"","not-a-uuid",7]){
  const t=transport(answer(200,{...started,encounterId}));
  const outcome=await sendQueueCommand(queueCommand(entry,"START",COMMAND),t.post);
  assert.equal(outcome.kind,"done");assert.equal(outcome.receipt.encounterId,null,JSON.stringify(encounterId));
 }
 const upper=transport(answer(200,{...started,encounterId:VISIT.toUpperCase(),replay:"yes"}));
 assert.deepEqual((await sendQueueCommand(queueCommand(entry,"START",COMMAND),upper.post)).receipt,{entryId:ENTRY,state:"IN_CONSULTATION",revision:3,encounterId:VISIT,replay:false});
});

test("one main action per ticket: call, then start, then resume for the clinician who started it",()=>{
 assert.equal(rowAction({state:"WAITING"},ME),"call");
 assert.equal(rowAction({state:"CALLED"},ME),"start");
 assert.equal(rowAction({state:"IN_CONSULTATION",startedBy:ME},ME),"resume");
 assert.equal(rowAction({state:"IN_CONSULTATION",startedBy:ME.toUpperCase()},ME),"resume");
 assert.equal(rowAction({state:"IN_CONSULTATION",startedBy:OTHER},ME),"with-other");
 // A ticket started before the starter was recorded, or a screen that does not know who is signed in, keeps the earlier behaviour.
 assert.equal(rowAction({state:"IN_CONSULTATION",startedBy:null},ME),"resume");
 assert.equal(rowAction({state:"IN_CONSULTATION"},ME),"resume");
 assert.equal(rowAction({state:"IN_CONSULTATION",startedBy:OTHER},null),"resume");
 assert.equal(rowAction({state:"COMPLETED"},ME),null);
});

test("the caller's consultations in progress are read strictly: in consultation, with a patient, the visit a UUID or empty",()=>{
 const row={entryId:ENTRY,patientId:PATIENT,encounterId:VISIT,triageCaseId:OTHER,state:"IN_CONSULTATION",revision:3,startedAt:"2026-12-12T09:00:00Z",pointNameEn:"Room 1",pointNameFr:"Salle 1",startedBy:ME};
 assert.equal(ownConsultations(null),null);
 assert.equal(ownConsultations({entries:"x"}),null);
 assert.deepEqual(ownConsultations({entries:[]}),[]);
 assert.deepEqual(ownConsultations({entries:[row]}),[{entryId:ENTRY,patientId:PATIENT,encounterId:VISIT,hasTriage:true,startedAt:"2026-12-12T09:00:00Z",pointNameEn:"Room 1",pointNameFr:"Salle 1"}]);
 assert.deepEqual(ownConsultations({entries:[{...row,encounterId:null,triageCaseId:null,startedAt:null,pointNameEn:7}]}),[{entryId:ENTRY,patientId:PATIENT,encounterId:"",hasTriage:false,startedAt:null,pointNameEn:"",pointNameFr:"Salle 1"}]);
 assert.deepEqual(ownConsultations({entries:[{...row,state:"CALLED"},{...row,patientId:"x"},{...row,entryId:null},null,"x",{...row,encounterId:"not-a-uuid"}]}),[],"anything else is left out, never guessed");
 assert.equal(ownConsultations({entries:[row,{...row,entryId:OTHER}]}).length,2);
});

test("the open visit belongs to the caller's ticket for that patient and visit, or to none",()=>{
 const own=ownConsultations({entries:[{entryId:ENTRY,patientId:PATIENT,encounterId:VISIT,state:"IN_CONSULTATION"},{entryId:OTHER,patientId:ME,encounterId:null,state:"IN_CONSULTATION"}]});
 assert.equal(ticketForVisit(own,PATIENT,VISIT)?.entryId,ENTRY);
 assert.equal(ticketForVisit(own,PATIENT.toUpperCase(),VISIT.toUpperCase())?.entryId,ENTRY);
 assert.equal(ticketForVisit(own,PATIENT,OTHER),null,"another visit of the same patient is not this consultation");
 assert.equal(ticketForVisit(own,ME,VISIT)?.entryId,OTHER,"a ticket without a visit yet matches its patient");
 assert.equal(ticketForVisit(own,OTHER,VISIT),null);
 assert.equal(ticketForVisit(null,PATIENT,VISIT),null);
 assert.equal(ticketForVisit(own,"",""),null);
});

// Review of b9c49146b, doctor's side: why an action was not recorded, rows that do not move under the hand, the waiting time, focus.
test("an action that was not recorded says why: session, not allowed, a colleague first, gone, changed, no answer",()=>{
 const mine={state:"CALLED",startedBy:null},theirs={state:"IN_CONSULTATION",startedBy:OTHER};
 assert.equal(refusalReason({kind:"done",receipt:started},mine,ME),"");
 assert.equal(refusalReason({kind:"unreachable"},mine,ME),"noReply");
 assert.equal(refusalReason({kind:"refused",status:401,code:"authentication_required"},undefined,ME),"session");
 // The web layer answers 404 for the service's 403 as well: one sentence covers both while the ticket is still listed.
 assert.equal(refusalReason({kind:"refused",status:404,code:"not_found"},mine,ME),"denied");
 assert.equal(refusalReason({kind:"refused",status:403,code:null},mine,ME),"denied");
 assert.equal(refusalReason({kind:"refused",status:404,code:"not_found"},undefined,ME),"denied","an unread queue proves nothing");
 assert.equal(refusalReason({kind:"refused",status:404,code:"not_found"},null,ME),"gone");
 // A colleague's Start changes the revision, so it usually arrives as a stale revision; the queue read after it tells which case it is.
 assert.equal(refusalReason({kind:"stale"},theirs,ME),"taken");
 assert.equal(refusalReason({kind:"refused",status:409,code:"state_conflict"},theirs,ME),"taken");
 assert.equal(refusalReason({kind:"refused",status:409,code:"in_consultation"},theirs,ME),"taken");
 assert.equal(refusalReason({kind:"stale"},null,ME),"gone");
 assert.equal(refusalReason({kind:"stale"},mine,ME),"changed");
 assert.equal(refusalReason({kind:"stale"},undefined,ME),"changed");
 assert.equal(refusalReason({kind:"stale"},{state:"IN_CONSULTATION",startedBy:ME},ME),"changed","the clinician's own consultation is not a colleague's");
 assert.equal(refusalReason({kind:"refused",status:409,code:"state_conflict"},mine,ME),"changed");
 assert.equal(refusalReason({kind:"refused",status:409,code:"command_id_reused"},mine,ME),"refused");
 assert.equal(refusalReason({kind:"refused",status:400,code:"invalid_request"},mine,ME),"refused");
 assert.equal(refusalReason({kind:"refused",status:200,code:null},mine,ME),"refused","an answer that cannot be trusted");
});

test("while the hand is in the list, a new read never inserts, removes or reorders rows; states update in place",()=>{
 const a={entryId:ENTRY,state:"WAITING",revision:1,emergency:false},b={entryId:PATIENT,state:"WAITING",revision:1,emergency:false},c={entryId:VISIT,state:"WAITING",revision:1,emergency:true};
 assert.deepEqual(holdQueueRows([a,b],[a,b]),{rows:[a,b],change:null},"nothing changed");
 // A state change of a row already shown is applied where the row is.
 const called={...a,state:"CALLED",revision:2};
 assert.deepEqual(holdQueueRows([a,b],[called,b]),{rows:[called,b],change:null});
 // An emergency arrives first in server order: it is counted, not inserted above the row under the hand.
 assert.deepEqual(holdQueueRows([a,b],[c,a,b]),{rows:[a,b],change:{added:1,emergencies:1,removed:0,moved:false}});
 // A row that left the queue stays where it was, marked; one that only changed place stays where it was.
 assert.deepEqual(holdQueueRows([a,b],[b]),{rows:[{...a,gone:true},b],change:{added:0,emergencies:0,removed:1,moved:false}});
 assert.deepEqual(holdQueueRows([a,b],[b,a]),{rows:[a,b],change:{added:0,emergencies:0,removed:0,moved:true}});
 // Held again: a marked row stays marked, and comes back unmarked if the queue holds it again.
 assert.deepEqual(holdQueueRows([{...a,gone:true},b],[b]).rows,[{...a,gone:true},b]);
 assert.deepEqual(holdQueueRows([{...a,gone:true},b],[a,b]),{rows:[a,b],change:null});
});

test("a held row that no longer belongs to the open stage stays in place and is counted as a change",()=>{
 const waiting=e=>e.state==="WAITING";
 const a={entryId:ENTRY,state:"WAITING",revision:1},b={entryId:PATIENT,state:"WAITING",revision:1},c={entryId:VISIT,state:"CALLED",revision:1},d={entryId:OTHER,state:"WAITING",revision:1};
 const called={...a,state:"CALLED",revision:2};
 // On the "Waiting" stage a colleague calls the first patient: the row keeps its place (now Called) instead of sliding the next one under the hand.
 assert.deepEqual(holdQueueRows([a,b],[called,b,c],waiting),{rows:[called,b],change:{added:0,emergencies:0,removed:1,moved:false}});
 // Only patients of the open stage count as new.
 assert.deepEqual(holdQueueRows([a,b],[a,b,c,d],waiting).change,{added:1,emergencies:0,removed:0,moved:false});
});

test("the waiting time is the server's count; a patient being seen shows since when instead of a counter",()=>{
 const now=Date.parse("2026-12-12T10:30:00Z");
 assert.deepEqual(queueWait({state:"WAITING",queuedAt:"2026-12-12T10:00:00Z",waitedMinutes:12},now),{kind:"waiting",minutes:12},"the server's minutes win over this device's clock");
 assert.deepEqual(queueWait({state:"CALLED",queuedAt:"2026-12-12T10:00:00Z",waitedMinutes:0},now),{kind:"waiting",minutes:0});
 assert.deepEqual(queueWait({state:"WAITING",queuedAt:"2026-12-12T10:00:00Z"},now),{kind:"waiting",minutes:30},"an older service that sends no count");
 assert.deepEqual(queueWait({state:"WAITING",queuedAt:"2026-12-12T11:00:00Z",waitedMinutes:null},now),{kind:"waiting",minutes:0},"a device clock that is behind never shows a negative wait");
 assert.deepEqual(queueWait({state:"WAITING",queuedAt:"x",waitedMinutes:-3},now),{kind:"waiting",minutes:null},"unknown is not shown as zero");
 assert.deepEqual(queueWait({state:"IN_CONSULTATION",queuedAt:"2026-12-12T10:00:00Z",waitedMinutes:30,startedAt:"2026-12-12T10:20:00Z"},now),{kind:"since",at:"2026-12-12T10:20:00Z"});
 assert.deepEqual(queueWait({state:"IN_CONSULTATION",queuedAt:"2026-12-12T10:00:00Z",startedAt:null},now),{kind:"since",at:null});
 assert.equal(waitWords(0),"0 min");assert.equal(waitWords(59),"59 min");assert.equal(waitWords(60),"1 h 0 min");assert.equal(waitWords(135),"2 h 15 min");
});

test("Call and Start wait for the name, unless the row already shows the day's queue number",()=>{
 assert.equal(queueNumberText({queueNumber:7}),"7");assert.equal(queueNumberText({queueNumber:" A-012 "}),"A-012");
 for(const none of [{queueNumber:0},{queueNumber:null},{queueNumber:""},{},null])assert.equal(queueNumberText(none),null,JSON.stringify(none));
 assert.equal(rowIdentified({queueNumber:null},true),false,"name still loading, nothing else names the patient");
 assert.equal(rowIdentified({queueNumber:7},true),true,"the queue number is what the doctor calls");
 assert.equal(rowIdentified({queueNumber:null},false),true,"the name was read, or is known to be unavailable");
});

test("after an action the focus stays on the row, or goes to the next patient when the row has left",()=>{
 const rows=[{entryId:ENTRY},{entryId:PATIENT},{entryId:VISIT}];
 assert.equal(focusAfterAction(rows,PATIENT,rows),PATIENT);
 assert.equal(focusAfterAction(rows,PATIENT,[rows[0],rows[2]]),VISIT,"the next patient");
 assert.equal(focusAfterAction(rows,VISIT,[rows[0],rows[1]]),PATIENT,"the last row left: the one before");
 assert.equal(focusAfterAction(rows,PATIENT,[rows[0],{...rows[1],gone:true},rows[2]]),VISIT,"a row marked as gone has no action to focus");
 assert.equal(focusAfterAction(rows,PATIENT,[]),null);
 assert.equal(focusAfterAction(rows,OTHER,[rows[0]]),null,"a row the list never showed has no neighbour");
});
