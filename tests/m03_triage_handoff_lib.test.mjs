// Nurse side of the first delivery (triage → doctor's queue): the pure rules the triage screens share.
// One command per intent resent unchanged after a lost reply, what the answer to "sign and send" means, which consultation point is
// offered first, the answers to "send to a consultation point", and the one next step of a triage queue row.
import test from "node:test";
import assert from "node:assert/strict";
import {commandLedger,sendTriageSteps,lostReply,readHandoff,defaultPoint,arrivalPoint,sendToPoint,sendRefusal,signRefusal,staleChange,triageNextStep,signedPlacement,fill,
 readOrder,readHandoffState,signedStanding,signedRowStep,signedCounts,outcomeTone,moveAction,bringStep,recordedVitals,countText} from "../apps/web/lib/triage-handoff.mjs";

const CASE="55555555-5555-4555-8555-555555555555",POINT="aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",OTHER="bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",PATIENT="44444444-4444-4444-8444-444444444444";
const ids=()=>{let n=0;return ()=>"00000000-0000-4000-8000-"+String(++n).padStart(12,"0");};
const reply=(status,body)=>({status,json:async()=>body});
const digest="a".repeat(64);
/** A transport that answers from a script: a function per call, or "drop" for a request whose reply never arrives. */
function transport(script){
 const sent=[];
 return {sent,post:async text=>{sent.push(text);const next=script.shift();if(next==="drop")throw new TypeError("network");return typeof next==="function"?next(JSON.parse(text)):next;}};
}

test("a lost reply is a failed request, a timeout or a gateway answer; a refusal is an answer",()=>{
 for(const s of [0,408,500,502,503,504])assert.equal(lostReply(s),true,String(s));
 for(const s of [200,201,202,400,401,404,409,412,422])assert.equal(lostReply(s),false,String(s));
});

test("sign and send: the request after a lost reply is byte-identical and its replayed answer is success",async()=>{
 const ledger=commandLedger(ids());
 const steps=[{action:"ASSESSMENT_ATTEST",extra:{reference:POINT}}];
 const first=transport(["drop","drop"]);
 const lost=await sendTriageSteps({ledger,caseId:CASE,revision:7,screen:"M03-S03",steps,post:first.post});
 assert.equal(lost.kind,"unreachable");
 assert.equal(first.sent.length,2,"one automatic retry");
 assert.equal(first.sent[0],first.sent[1],"the automatic retry repeats the request unchanged");
 // The nurse presses again after the queue was re-read at a newer revision: the kept request is sent, not a rebuilt one.
 const again=transport([reply(200,{revision:8,eventDigest:digest,replay:true,handoff:{outcome:"QUEUED",pointId:POINT}})]);
 const done=await sendTriageSteps({ledger,caseId:CASE,revision:8,screen:"M03-S03",steps,post:again.post});
 assert.equal(again.sent[0],first.sent[0],"same commandId, same expectedRevision, same body");
 assert.deepEqual(JSON.parse(again.sent[0]),{commandId:"00000000-0000-4000-8000-000000000001",screen:"M03-S03",expectedRevision:7,action:"ASSESSMENT_ATTEST",reference:POINT});
 assert.equal(done.kind,"done");
 assert.equal(done.receipts[0].replay,true);
 assert.deepEqual(readHandoff(done.receipts[0]),{kind:"queued",pointId:POINT});
 assert.equal(ledger.size(),0,"an answered command is settled");
});

test("a new press after an answer is a new command; a changed choice is a different intent",async()=>{
 const ledger=commandLedger(ids());
 const t=transport([reply(409,{status:409,code:"state_conflict"}),reply(200,{revision:8,eventDigest:digest,replay:false})]);
 const refused=await sendTriageSteps({ledger,caseId:CASE,revision:7,screen:"M03-S03",steps:[{action:"ASSESSMENT_ATTEST",extra:{reference:POINT}}],post:t.post});
 assert.deepEqual({kind:refused.kind,status:refused.status,code:refused.code},{kind:"refused",status:409,code:"state_conflict"});
 await sendTriageSteps({ledger,caseId:CASE,revision:7,screen:"M03-S03",steps:[{action:"ASSESSMENT_ATTEST",extra:{reference:OTHER}}],post:t.post});
 assert.notEqual(JSON.parse(t.sent[0]).commandId,JSON.parse(t.sent[1]).commandId);
});

test("saving vital signs: the step whose reply was lost is resent first and unchanged, then the rest continue from its revision",async()=>{
 const ledger=commandLedger(ids());
 const hr={id:"11111111-1111-4111-8111-111111111111",code:"HEART_RATE",value:"88",unit:"/min",takenAt:"2026-12-12T08:41:00.000Z"};
 const temp={id:"22222222-2222-4222-8222-222222222222",code:"BODY_TEMPERATURE",value:"37.2",unit:"°C",takenAt:"2026-12-12T08:41:00.000Z"};
 const steps=[{action:"ASSESSMENT_NARRATIVE",extra:{text:"Cough"}},{action:"OBSERVATION_RECORD",extra:{observation:hr}},{action:"OBSERVATION_RECORD",extra:{observation:temp}}];
 const done=[];
 const first=transport([reply(200,{revision:4,eventDigest:digest,replay:false}),"drop","drop"]);
 const lost=await sendTriageSteps({ledger,caseId:CASE,revision:3,screen:"M03-S03",steps,post:first.post,onStepDone:s=>done.push(s.action)});
 assert.deepEqual({kind:lost.kind,sent:lost.sent},{kind:"unreachable",sent:1});
 assert.deepEqual(done,["ASSESSMENT_NARRATIVE"]);
 // The heart rate was recorded although its reply was lost: the case is now at revision 5. The screen re-read it and the nurse saves again.
 const second=transport([reply(200,{revision:5,eventDigest:digest,replay:true}),body=>reply(200,{revision:body.expectedRevision+1,eventDigest:digest,replay:false})]);
 const retry=await sendTriageSteps({ledger,caseId:CASE,revision:5,screen:"M03-S03",steps:steps.slice(1).reverse(),post:second.post});
 assert.equal(second.sent[0],first.sent[1],"the kept heart-rate request goes first, unchanged");
 assert.equal(JSON.parse(second.sent[0]).expectedRevision,4);
 assert.equal(JSON.parse(second.sent[1]).expectedRevision,5,"the next step uses the revision the replay returned");
 assert.deepEqual({kind:retry.kind,revision:retry.revision,sent:retry.sent},{kind:"done",revision:6,sent:2});
});

test("a replay never lowers the revision the next step is fenced on",async()=>{
 const ledger=commandLedger(ids());
 const a={action:"ASSESSMENT_NARRATIVE",extra:{text:"A"}};
 await sendTriageSteps({ledger,caseId:CASE,revision:3,screen:"M03-S03",steps:[a],post:transport(["drop","drop"]).post});
 const t=transport([reply(200,{revision:4,eventDigest:digest,replay:true}),body=>reply(200,{revision:body.expectedRevision+1,eventDigest:digest,replay:false})]);
 const r=await sendTriageSteps({ledger,caseId:CASE,revision:9,screen:"M03-S03",steps:[a,{action:"ASSESSMENT_NARRATIVE",extra:{text:"B"}}],post:t.post});
 assert.equal(JSON.parse(t.sent[1]).expectedRevision,9);
 assert.equal(r.revision,10);
});

test("412 stale revision is an answer: nothing is resent, and the next press is a new command",async()=>{
 const ledger=commandLedger(ids());
 const t=transport([reply(412,{status:412,code:"stale_revision"})]);
 const stale=await sendTriageSteps({ledger,caseId:CASE,revision:7,screen:"M03-S03",steps:[{action:"ASSESSMENT_ATTEST",extra:{reference:POINT}}],post:t.post});
 assert.equal(stale.kind,"stale");
 assert.equal(t.sent.length,1,"no silent resend");
 assert.equal(ledger.size(),0);
 assert.equal(staleChange({stage:"ASSESSING",revision:7},null),"gone");
 assert.equal(staleChange({stage:"ASSESSING",revision:7},{stage:"ASSESSED",revision:8}),"stage");
 assert.equal(staleChange({stage:"ASSESSING",revision:7},{stage:"ASSESSING",revision:9}),"edited");
});

test("a 200 that cannot be read keeps the command for an identical retry",async()=>{
 const ledger=commandLedger(ids());
 const t=transport([reply(200,null),reply(200,{nope:true})]);
 const r=await sendTriageSteps({ledger,caseId:CASE,revision:2,screen:"M03-S03",steps:[{action:"ASSESSMENT_BEGIN"}],post:t.post});
 assert.equal(r.kind,"unreachable");assert.equal(ledger.size(),1);
});

test("forgetting a case drops only that case's unanswered commands",async()=>{
 const ledger=commandLedger(ids());
 for(const c of [CASE,PATIENT])await sendTriageSteps({ledger,caseId:c,revision:1,screen:"M03-S03",steps:[{action:"ASSESSMENT_BEGIN"}],post:transport(["drop","drop"]).post});
 ledger.forget(CASE);
 assert.equal(ledger.size(),1);
});

test("the answer to signing says where the patient is; an absent or unreadable handoff is never read as sent",()=>{
 assert.deepEqual(readHandoff({handoff:{outcome:"QUEUED",pointId:POINT}}),{kind:"queued",pointId:POINT});
 assert.deepEqual(readHandoff({handoff:{outcome:"HELD",pointId:POINT,waitingReason:"AWAITING_PAYMENT"}}),{kind:"heldPayment",pointId:POINT});
 assert.deepEqual(readHandoff({handoff:{outcome:"HELD",pointId:POINT,waitingReason:"AWAITING_VITALS"}}),{kind:"heldVitals",pointId:POINT});
 assert.deepEqual(readHandoff({handoff:{outcome:"HELD",pointId:POINT,waitingReason:"AWAITING_TRIAGE"}}),{kind:"heldTriage",pointId:POINT});
 assert.deepEqual(readHandoff({handoff:{outcome:"NONE",pointId:null}}),{kind:"none",pointId:null});
 for(const bad of [{},{handoff:null},{handoff:{outcome:"QUEUED",pointId:null}},{handoff:{outcome:"HELD",pointId:POINT}},{handoff:{outcome:"HELD",pointId:POINT,waitingReason:"SOMETHING"}},{handoff:{outcome:"SENT",pointId:POINT}},null])
  assert.deepEqual(readHandoff(bad),{kind:"unknown",pointId:null},JSON.stringify(bad));
});

test("the consultation point offered first: the arrival ticket's point, else the only active point, else none",()=>{
 const p=(pointId,active=true)=>({pointId,active,nameEn:"Room",nameFr:"Salle",staff:[{role:"DOCTOR"}]});
 assert.equal(defaultPoint([p(POINT),p(OTHER)],OTHER),OTHER);
 assert.equal(defaultPoint([p(POINT)],null),POINT);
 assert.equal(defaultPoint([p(POINT),p(OTHER)],null),"");
 assert.equal(defaultPoint([p(POINT),p(OTHER,false)],OTHER),POINT,"a closed point is never preselected; the only open one is");
 assert.equal(defaultPoint([],POINT),"");
 const arrivals=[{patientId:PATIENT,pointId:POINT,state:"REGISTERED",recordedAt:"2026-12-12T08:00:00Z"},{patientId:PATIENT,pointId:OTHER,state:"CANCELLED",recordedAt:"2026-12-12T09:00:00Z"},{patientId:null,pointId:OTHER,state:"AWAITING_IDENTITY",recordedAt:"2026-12-12T09:30:00Z"}];
 assert.equal(arrivalPoint(arrivals,PATIENT),POINT,"a cancelled ticket names no point");
 assert.equal(arrivalPoint(arrivals,CASE),null);
 assert.equal(arrivalPoint(null,PATIENT),null);
});

test("send to a consultation point: each answer has one meaning, and a lost reply resends the identical body",async()=>{
 const body={patientId:PATIENT,pointId:POINT,source:"TRIAGE",triageCaseId:CASE,emergency:false};
 const kind=async(...script)=>(await sendToPoint(body,transport(script).post)).kind;
 assert.equal(await kind(reply(201,{entryId:CASE,created:true,state:"WAITING"})),"queued");
 assert.equal(await kind(reply(200,{entryId:CASE,created:false,state:"WAITING",moved:true})),"moved");
 assert.equal(await kind(reply(200,{entryId:CASE,created:false,state:"WAITING"})),"already");
 assert.equal(await kind(reply(200,{entryId:CASE,created:false,state:"IN_CONSULTATION"})),"inConsultation");
 assert.equal(await kind(reply(202,{entryId:null,created:false,state:"AWAITING_PAYMENT"})),"heldPayment");
 assert.equal(await kind(reply(202,{entryId:null,created:false,state:"AWAITING_VITALS"})),"heldVitals");
 assert.equal(await kind(reply(202,{entryId:null,created:false,state:"AWAITING_TRIAGE"})),"heldTriage");
 assert.equal(await kind("drop","drop"),"unreachable");
 const t=transport(["drop",reply(200,{entryId:CASE,created:false,state:"WAITING"})]);
 assert.equal((await sendToPoint(body,t.post)).kind,"already","the first request was recorded: the repeat finds the ticket and duplicates nothing");
 assert.equal(t.sent[0],t.sent[1]);
 const refused=await sendToPoint(body,transport([reply(409,{status:409,code:"in_consultation"})]).post);
 assert.deepEqual(refused,{kind:"refused",reason:"inConsultation"});
});

test("refusals are told apart by status and code",()=>{
 assert.equal(sendRefusal(409,"in_consultation"),"inConsultation");
 assert.equal(sendRefusal(409,"already_consulted"),"alreadyConsulted");
 assert.equal(sendRefusal(409,"point_inactive"),"pointClosed");
 assert.equal(sendRefusal(422,"invalid_request"),"pointClosed");
 assert.equal(sendRefusal(401,null),"signin");
 assert.equal(sendRefusal(404,"not_found"),"denied");
 assert.equal(sendRefusal(409,"conflict"),"refused");
 assert.equal(signRefusal(422,true),"pointClosed","with a consultation point, the only thing left to refuse is the point");
 assert.equal(signRefusal(422,false),"e422");
 assert.equal(signRefusal(404,true),"e404");
 assert.equal(signRefusal(409,true),"e409");
 assert.equal(signRefusal(401,true),"e401");
 assert.equal(signRefusal(400,false),"e422");
});

test("each triage queue row has one next step",()=>{
 const row=o=>({stage:"ARRIVED",firstLook:null,emergency:false,safetyHold:false,paused:false,...o});
 assert.equal(triageNextStep(row({}),true),"firstLook");
 assert.equal(triageNextStep(row({}),false),"enqueue","a role that cannot assess goes straight to the queue step");
 assert.equal(triageNextStep(row({firstLook:"NO_EMERGENCY_SIGNS"}),true),"enqueue");
 assert.equal(triageNextStep(row({stage:"WAITING"}),true),"firstLook","a routine call is refused without a first look");
 assert.equal(triageNextStep(row({stage:"WAITING",emergency:true}),true),"call");
 assert.equal(triageNextStep(row({stage:"WAITING",firstLook:"NO_EMERGENCY_SIGNS"}),true),"call");
 assert.equal(triageNextStep(row({stage:"CALLED"}),true),"start");
 assert.equal(triageNextStep(row({stage:"CALLED"}),false),"none");
 assert.equal(triageNextStep(row({stage:"ASSESSING"}),true),"continue");
 assert.equal(triageNextStep(row({stage:"WAITING",safetyHold:true}),true),"held");
 assert.equal(triageNextStep(row({stage:"ASSESSED"}),true),"none");
});

test("a signed case is shown where it is: sent to a point, with the doctor, or not sent yet",()=>{
 const e=(state,o={})=>({triageCaseId:CASE,pointId:POINT,pointNameEn:"Room 1",pointNameFr:"Salle 1",state,...o});
 assert.deepEqual(signedPlacement(CASE,[e("WAITING")]),{kind:"sent",pointId:POINT,nameEn:"Room 1",nameFr:"Salle 1"});
 assert.equal(signedPlacement(CASE,[e("CALLED")]).kind,"sent");
 assert.equal(signedPlacement(CASE,[e("IN_CONSULTATION")]).kind,"withDoctor");
 assert.deepEqual(signedPlacement(CASE,[e("WAITING",{triageCaseId:PATIENT})]),{kind:"notSent"});
 assert.deepEqual(signedPlacement(CASE,[]),{kind:"notSent"});
});

test("sentences name the patient and the point",()=>{
 assert.equal(fill("Signed. {patient} is now waiting for {point}.",{patient:"Awa N.",point:"Room 1"}),"Signed. Awa N. is now waiting for Room 1.");
 assert.equal(fill("{point}: {point}",{point:"A"}),"A: A");
});

test("only the newest read started may be shown: an older answer that arrives late is dropped",()=>{
 const order=readOrder();
 const first=order.start(),second=order.start();
 assert.equal(order.newest(first),false,"the older read lost its turn when the newer one started");
 assert.equal(order.newest(second),true);
 const third=order.start();
 assert.equal(order.newest(second),false);
 assert.equal(order.newest(third),true);
 assert.notEqual(readOrder().start(),undefined,"each list numbers its own reads");
});

test("the handoff read says queued with the ticket's state, held with what is awaited, or none; anything else is not read",()=>{
 assert.deepEqual(readHandoffState({handoff:{outcome:"QUEUED",pointId:POINT},ticketState:"WAITING"}),{kind:"queued",pointId:POINT,ticket:"WAITING"});
 assert.deepEqual(readHandoffState({handoff:{outcome:"QUEUED",pointId:POINT},ticketState:"IN_CONSULTATION"}),{kind:"queued",pointId:POINT,ticket:"IN_CONSULTATION"});
 assert.deepEqual(readHandoffState({handoff:{outcome:"HELD",pointId:POINT,waitingReason:"AWAITING_PAYMENT"},ticketState:null}),{kind:"heldPayment",pointId:POINT});
 assert.deepEqual(readHandoffState({handoff:{outcome:"HELD",pointId:POINT,waitingReason:"AWAITING_VITALS"},ticketState:null}),{kind:"heldVitals",pointId:POINT});
 assert.deepEqual(readHandoffState({handoff:{outcome:"NONE",pointId:null},ticketState:null}),{kind:"none"});
 for(const bad of [null,{},{handoff:{outcome:"QUEUED",pointId:POINT}},{handoff:{outcome:"QUEUED",pointId:POINT},ticketState:null},{handoff:{outcome:"QUEUED",pointId:POINT},ticketState:"DONE"},
  {handoff:{outcome:"HELD",pointId:POINT,waitingReason:"AWAITING_PAYMENT"},ticketState:"WAITING"},{handoff:{outcome:"NONE",pointId:null},ticketState:"WAITING"},{handoff:{outcome:"HELD",pointId:POINT},ticketState:null}])
  assert.equal(readHandoffState(bad),null,JSON.stringify(bad));
});

test("where a signed patient stands: a live ticket first, then the handoff read; held for payment is never shown as not sent",()=>{
 const points=[{pointId:POINT,nameEn:"Room 1",nameFr:"Salle 1"},{pointId:OTHER,nameEn:"Room 2",nameFr:"Salle 2"}];
 const ticket={kind:"sent",pointId:POINT,nameEn:"Room 1",nameFr:"Salle 1"};
 assert.deepEqual(signedStanding(ticket,null,points),{kind:"waiting",pointId:POINT,nameEn:"Room 1",nameFr:"Salle 1"});
 assert.equal(signedStanding({...ticket,kind:"withDoctor"},{kind:"none"},points).kind,"withDoctor","a live ticket found for the case is where the patient is");
 // The patient's one live ticket may have been opened for another case (an arrival ticket): only the handoff read finds it.
 assert.deepEqual(signedStanding({kind:"notSent"},{kind:"queued",pointId:OTHER,ticket:"CALLED"},points),{kind:"waiting",pointId:OTHER,nameEn:"Room 2",nameFr:"Salle 2"});
 assert.equal(signedStanding({kind:"notSent"},{kind:"queued",pointId:OTHER,ticket:"IN_CONSULTATION"},points).kind,"withDoctor");
 assert.deepEqual(signedStanding({kind:"notSent"},{kind:"heldPayment",pointId:POINT},points),{kind:"heldPayment",pointId:POINT,nameEn:"Room 1",nameFr:"Salle 1"});
 assert.deepEqual(signedStanding(undefined,{kind:"heldPayment",pointId:POINT},points),{kind:"heldPayment",pointId:POINT,nameEn:"Room 1",nameFr:"Salle 1"},"the handoff read alone is enough");
 assert.deepEqual(signedStanding({kind:"notSent"},{kind:"none"},points),{kind:"notSent"});
 // No live ticket and no handoff read: never sent and held cannot be told apart, and the screen must not choose one.
 assert.deepEqual(signedStanding({kind:"notSent"},null,points),{kind:"notInQueue"});
 assert.equal(signedStanding(undefined,null,points),undefined,"nothing read: nothing is said");
 assert.deepEqual(signedStanding({kind:"notSent"},{kind:"heldTriage",pointId:PATIENT},points),{kind:"heldTriage",pointId:PATIENT,nameEn:"",nameFr:""},"a point that is not in the list has no name to show");
});

test("the next step of a signed patient's row: send only when it is known to be needed, check again when the place is not known",()=>{
 assert.equal(signedRowStep(undefined,true),"check","an unread place offers the read again, never 'nothing to do'");
 assert.equal(signedRowStep(undefined,false),"check");
 assert.equal(signedRowStep("notSent",true),"send");
 assert.equal(signedRowStep("notInQueue",true),"sendUnsure","without the handoff read the action stays, but is not the filled one");
 assert.equal(signedRowStep("notSent",false),"noRight","a role that may not send is not told there is nothing to do");
 assert.equal(signedRowStep("notInQueue",false),"noRight");
 for(const kind of ["waiting","withDoctor","heldPayment","heldVitals","heldTriage"])assert.equal(signedRowStep(kind,true),"none",kind);
});

test("the count above the triage queue: signed patients in no doctor's queue, and those whose place could not be checked",()=>{
 const rows=[{caseId:"a"},{caseId:"b"},{caseId:"c"},{caseId:"d"},{caseId:"e"}];
 assert.deepEqual(signedCounts(rows,{a:{kind:"notSent"},b:{kind:"notInQueue"},c:{kind:"heldPayment"},d:{kind:"waiting"}}),{notInQueue:2,unchecked:1});
 assert.deepEqual(signedCounts([],{}),{notInQueue:0,unchecked:0});
 assert.equal(countText(1,"{n} patient waits.","{n} patients wait."),"1 patient waits.");
 assert.equal(countText(3,"{n} patient waits.","{n} patients wait."),"3 patients wait.");
});

test("green after signing only when the patient is in a doctor's queue",()=>{
 assert.equal(outcomeTone("queued",undefined),"ok");
 assert.equal(outcomeTone("unknown","waiting"),"ok","found in a queue by reading it");
 assert.equal(outcomeTone("unknown","withDoctor"),"ok");
 for(const kind of ["none","heldPayment","heldVitals","heldTriage"])assert.equal(outcomeTone(kind,undefined),"warning",kind);
 for(const standing of [undefined,"notSent","notInQueue","heldPayment"])assert.equal(outcomeTone("unknown",standing),"warning",String(standing));
});

test("the move form's button says what it will do, and nothing specific before a patient is chosen",()=>{
 assert.equal(moveAction(false,undefined),"choose");
 assert.equal(moveAction(true,"waiting"),"move");
 for(const kind of [undefined,"notSent","notInQueue","heldPayment"])assert.equal(moveAction(true,kind),"send",String(kind));
});

test("bringing a signed patient into the move form: read the list again, then say so when the patient is not in it",()=>{
 const wanted={caseId:CASE,token:5};
 assert.equal(bringStep({wanted:null,appliedToken:0,inList:false,ready:true,loads:3,askedAt:null}),"none");
 assert.equal(bringStep({wanted,appliedToken:5,inList:true,ready:true,loads:3,askedAt:null}),"none","brought in once per press");
 assert.equal(bringStep({wanted,appliedToken:0,inList:true,ready:true,loads:3,askedAt:null}),"apply");
 assert.equal(bringStep({wanted,appliedToken:0,inList:false,ready:true,loads:3,askedAt:null}),"read","the list on screen may be older than the signature");
 assert.equal(bringStep({wanted,appliedToken:0,inList:false,ready:true,loads:3,askedAt:3}),"wait");
 assert.equal(bringStep({wanted,appliedToken:0,inList:false,ready:false,loads:4,askedAt:3}),"wait","a list that could not be read is not proof the patient is missing");
 assert.equal(bringStep({wanted,appliedToken:0,inList:false,ready:true,loads:4,askedAt:3}),"absent","read again and still not there: the nurse is told");
});

test("recorded vital signs: the latest value of each sign, with earlier and corrected values kept behind it",()=>{
 const o=(id,code,value,takenAt,links={})=>({id,code,value,unit:"/min",takenAt,replaces:null,replacedBy:null,...links});
 const list=[o("1","HEART_RATE","188","2026-12-12T08:41:00Z",{replacedBy:"2"}),o("2","HEART_RATE","88","2026-12-12T08:41:00Z",{replaces:"1"}),o("3","SPO2_ROOM_AIR","97","2026-12-12T08:41:00Z"),
  o("4","HEART_RATE","92","2026-12-12T09:10:00Z"),o("5","SPO2_ON_OXYGEN","99","2026-12-12T09:10:00Z")];
 const signs=recordedVitals(list);
 assert.deepEqual(signs.map(s=>s.sign),["HEART_RATE","SPO2"],"saturation on room air and on oxygen are one sign");
 const hr=signs[0];
 assert.equal(hr.latest.id,"4");
 assert.deepEqual(hr.earlier.map(e=>[e.id,e.corrected]),[["2",false],["1",true]],"newest first; a corrected value is marked");
 assert.equal(signs[1].latest.code,"SPO2_ON_OXYGEN");
 assert.deepEqual(signs[1].earlier.map(e=>e.id),["3"]);
 // Two values taken at the same minute: the later entry is the latest.
 assert.equal(recordedVitals([o("a","HEART_RATE","80","2026-12-12T08:00:00Z"),o("b","HEART_RATE","84","2026-12-12T08:00:00Z")])[0].latest.id,"b");
 assert.deepEqual(recordedVitals([]),[]);
 assert.deepEqual(recordedVitals(null),[]);
});

// Review of pull request 620: after the doctor finishes, the case still reads "signed" in triage. It must not be shown or counted as "never sent".
test("a patient the doctor has finished with is told apart from a patient who was never sent",()=>{
 const points=[{pointId:POINT,nameEn:"Room 1",nameFr:"Salle 1"}];
 assert.deepEqual(readHandoff({handoff:{outcome:"CONSULTED",pointId:POINT}}),{kind:"consulted",pointId:POINT});
 assert.deepEqual(readHandoff({handoff:{outcome:"CONSULTED",pointId:null}}),{kind:"unknown",pointId:null});
 assert.deepEqual(readHandoffState({handoff:{outcome:"CONSULTED",pointId:POINT},ticketState:null}),{kind:"consulted",pointId:POINT});
 assert.equal(readHandoffState({handoff:{outcome:"CONSULTED",pointId:POINT},ticketState:"WAITING"}),null);
 const standing=signedStanding({kind:"notSent"},{kind:"consulted",pointId:POINT},points);
 assert.deepEqual(standing,{kind:"consulted",pointId:POINT,nameEn:"Room 1",nameFr:"Salle 1"});
 // nothing to send, whoever is asking, and it is not counted among the patients in no doctor's queue
 assert.equal(signedRowStep("consulted",true),"none");
 assert.equal(signedRowStep("consulted",false),"none");
 assert.deepEqual(signedCounts([{caseId:"a"},{caseId:"b"}],{a:{kind:"consulted"},b:{kind:"notSent"}}),{notInQueue:1,unchecked:0});
 // a live ticket still comes first: the patient was sent again for the same case only if the service allowed it
 assert.equal(signedStanding({kind:"sent",pointId:POINT,nameEn:"Room 1",nameFr:"Salle 1"},{kind:"consulted",pointId:POINT},points).kind,"waiting");
 // the sentence after signing is not a warning
 assert.equal(outcomeTone("consulted",undefined),"ok");
 assert.equal(outcomeTone("unknown","consulted"),"ok");
});
