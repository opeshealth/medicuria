import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {queueCallsUpstream,readDisplay,callText,speechText,toAnnounce,readPatientStatus} from "../apps/web/lib/queue-calls/queue-calls.mjs";
import {upstream as consultationUpstream} from "../apps/web/lib/consultation-bff.mjs";
import {isAllowed} from "../apps/web/lib/patient-portal/patient-policy.ts";

const point="aaaaaaaa-1111-4111-8111-bbbbbbbbbbbb",patient="22222222-2222-4222-8222-222222222222",call="33333333-3333-4333-8333-333333333333";

test("the calling BFF reaches only its fixed read paths",()=>{
 assert.equal(queueCallsUpstream("GET",["display",point],""),"/api/v1/triage/queue-calls/display/"+point);
 assert.equal(queueCallsUpstream("GET",["patients",patient],""),"/api/v1/triage/queue-calls/patients/"+patient);
 assert.equal(queueCallsUpstream("GET",["subjects",call,"history"],""),"/api/v1/triage/queue-calls/subjects/"+call+"/history");
 assert.equal(queueCallsUpstream("GET",["points"],""),"/api/v1/triage/queue-calls/points");
 assert.equal(queueCallsUpstream("POST",["display",point],""),null);
 assert.equal(queueCallsUpstream("GET",["display",point],"x=1"),null);
 assert.equal(queueCallsUpstream("GET",["display",point.toUpperCase()],""),null);
 assert.equal(queueCallsUpstream("GET",["display","not-a-uuid"],""),null);
 assert.equal(queueCallsUpstream("GET",["display",point,"more"],""),null);
 assert.equal(queueCallsUpstream("GET",["points",point,"door"],""),null);
 assert.equal(queueCallsUpstream("GET",["subjects",call],""),null);
});

test("the door of a point is written through the guarded consultation BFF only",()=>{
 assert.equal(consultationUpstream("POST",["points",point,"door"],""),"/api/v1/triage/queue-calls/points/"+point+"/door");
 assert.equal(consultationUpstream("POST",["points",point,"door"],"x=1"),null);
 assert.equal(consultationUpstream("GET",["points",point,"door"],""),null);
 assert.equal(consultationUpstream("POST",["points",point.toUpperCase(),"door"],""),null);
 // The existing point actions are unchanged.
 assert.equal(consultationUpstream("POST",["points",point,"qr-token"],""),"/api/v1/triage/consultation-points/"+point+"/qr-token");
});

const board={point:{pointId:point,nameEn:"Consultation 1",nameFr:"Consultation 1",door:"3B",active:true},
 called:[{callId:call,queueNumber:12,door:"3B",outcome:"CALLED",stage:"CONSULTATION",calledAt:"2026-12-09T08:00:00Z"}],waiting:[13,14],waitingWithoutNumber:1};

test("the display keeps numbers and doors and drops anything else",()=>{
 const withExtra={...board,called:[{...board.called[0],patientId:patient,name:"Someone"}],point:{...board.point,qrToken:"x".repeat(43)}};
 const v=readDisplay(withExtra);
 assert.deepEqual(Object.keys(v.called[0]).sort(),["callId","calledAt","door","outcome","queueNumber","stage"]);
 assert.equal(JSON.stringify(v).includes(patient),false);
 assert.equal(JSON.stringify(v).includes("Someone"),false);
 assert.equal("qrToken" in v.point,false);
 assert.deepEqual(v.waiting,[13,14]);
 assert.equal(v.waitingWithoutNumber,1);
});

test("a malformed display answer is unusable, never a partial board",()=>{
 assert.equal(readDisplay(null),null);
 assert.equal(readDisplay({...board,called:[{...board.called[0],queueNumber:0}]}),null);
 assert.equal(readDisplay({...board,called:[{...board.called[0],door:"<b>"}]}),null);
 assert.equal(readDisplay({...board,called:[{...board.called[0],outcome:"NO_ANSWER"}]}),null);
 assert.equal(readDisplay({...board,waiting:["13"]}),null);
 assert.equal(readDisplay({...board,point:{...board.point,pointId:"x"}}),null);
});

test("the patient is told the number and the door in their language, and no door is ever assumed",()=>{
 assert.equal(callText("en",{queueNumber:12,door:"3B"}),"Queue number 12, please go to door 3B.");
 assert.equal(callText("fr",{queueNumber:12,door:"3B"}),"Numéro 12, veuillez vous rendre à la porte 3B.");
 assert.equal(callText("en",{queueNumber:12,door:null}),"Queue number 12, please come forward.");
 assert.equal(callText("fr",{queueNumber:null,door:"4"}),"Veuillez vous rendre à la porte 4.");
 assert.equal(callText("en",{queueNumber:null,door:"<x>"}),"Please come forward.");
 assert.equal(speechText("en",{queueNumber:12,door:"3B"}),"Number 12. Queue number 12, please go to door 3B.");
 assert.equal(speechText("fr",{queueNumber:12,door:"3B"}),"Numéro 12. Numéro 12, veuillez vous rendre à la porte 3B.");
 // A call without a number is never spoken on the public display.
 assert.equal(speechText("en",{queueNumber:null,door:"3B"}),"");
});

test("the first read of the board is silent; each later call is announced once, oldest first",()=>{
 const seen=new Set();
 assert.deepEqual(toAnnounce(seen,board.called,true),[]);
 assert.deepEqual(toAnnounce(seen,board.called,false),[]);
 const a={...board.called[0],callId:"44444444-4444-4444-8444-444444444444",calledAt:"2026-12-09T08:05:00Z"};
 const b={...board.called[0],callId:"55555555-5555-4555-8555-555555555555",calledAt:"2026-12-09T08:04:00Z"};
 assert.deepEqual(toAnnounce(seen,[a,b,...board.called],false).map(c=>c.callId),[b.callId,a.callId]);
 assert.deepEqual(toAnnounce(seen,[a,b],false),[]);
});

test("the portal status keeps only a number, a door and the call time",()=>{
 assert.deepEqual(readPatientStatus({queueNumber:12,call:null}),{queueNumber:12,call:null});
 assert.deepEqual(readPatientStatus({queueNumber:12,call:{queueNumber:12,door:"3B",outcome:"RECALLED",stage:"TRIAGE",calledAt:"2026-12-09T08:00:00Z",patientId:patient}}),
  {queueNumber:12,call:{queueNumber:12,door:"3B",outcome:"RECALLED",stage:"TRIAGE",calledAt:"2026-12-09T08:00:00Z"}});
 assert.equal(readPatientStatus({queueNumber:12,call:{outcome:"NO_ANSWER",calledAt:"2026-12-09T08:00:00Z"}}),null);
 assert.equal(readPatientStatus("x"),null);
});

test("the patient portal may read its queue status and nothing new is writable",()=>{
 assert.equal(isAllowed("GET","queue-status"),true);
 assert.equal(isAllowed("POST","queue-status"),false);
});

test("the waiting-room display never renders a name or a patient id",()=>{
 const source=readFileSync(new URL("../apps/web/components/queue-display/QueueDisplay.tsx",import.meta.url),"utf8");
 assert.equal(/patientId|displayName|patientLabel/.test(source),false);
 assert.match(source,/speechSynthesis/);
});
