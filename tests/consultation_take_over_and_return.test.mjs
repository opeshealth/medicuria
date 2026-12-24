/**
 * Taking over a colleague's consultation, sending a patient to another point and receiving a patient who comes back: the steps are
 * offered to the right person and the hospital's own limits apply.
 * Needs no database, browser or running service.
 */
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {queueCommand,refusalReason,sameCommand} from "../apps/web/lib/consultation/queue-commands.mjs";
import {upstream} from "../apps/web/lib/consultation-bff.mjs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
const ID="11111111-1111-4111-8111-111111111111",P="22222222-2222-4222-8222-222222222222",E={entryId:ID,revision:3};

test("sending a patient on names the point, and another point is another command",()=>{
 const c=queueCommand(E,"SEND_TO",ID,undefined,P);
 assert.deepEqual(c.body,{action:"SEND_TO",expectedRevision:3,commandId:ID,pointId:P});
 assert.ok(sameCommand(c,E,"SEND_TO",undefined,P));
 assert.ok(!sameCommand(c,E,"SEND_TO",undefined,ID));
 assert.equal(queueCommand(E,"CALL",ID).body.pointId,undefined);
});
test("a consultation a colleague has started is said as such",()=>{
 assert.equal(refusalReason({kind:"refused",status:409,code:"started_by_colleague"},{state:"IN_CONSULTATION",startedBy:P},ID),"taken");
});
test("a patient who is back has one fixed address, for POST only",()=>{
 assert.equal(upstream("POST",["queue","returns"],""),"/api/v1/triage/consultation-queue/returns");
 assert.equal(upstream("GET",["queue","returns"],""),null);
 assert.equal(upstream("POST",["queue","returns"],"x=1"),null);
});
test("the queue offers the steps to the right person, in both languages",()=>{
 const queue=read("apps/web/components/triage/ConsultationQueue.tsx"),steps=read("apps/web/components/triage/QueueSteps.tsx");
 assert.match(queue,/main==="with-other"&&<RowButton[^\n]*step:"TAKE_OVER"/);
 assert.match(queue,/main==="resume"&&<RowButton[^\n]*step:"SEND_TO"/);
 assert.match(queue,/main!=="with-other"&&<RowButton[^\n]*\{t\.remove\}/);
 for(const words of ["Take over","Reprendre à mon compte","Patient is back","Le patient est revenu"])assert.ok(steps.includes(words),words);
 assert.match(read("apps/web/components/triage/SignedPatients.tsx"),/kind==="consulted"&&canSend\?<PatientBackButton/);
});
test("the database keeps the hospital's limit and the three new receipts",()=>{
 const sql=read("services/clinical-core/db/migration/V1238__m03_consultation_take_over_return_and_time_limit.sql");
 assert.match(sql,/open_ticket_hours integer NOT NULL DEFAULT 24 CHECK \(open_ticket_hours BETWEEN 1 AND 168\)/);
 for(const a of ["TAKE_OVER","RETURN","SEND_TO"])assert.ok(sql.includes("'"+a+"'"),a);
 assert.match(read("registers/facility-settings.d/doctor-home.json"),/m03\.consultation\.openTicketHours/);
});
test("reception reads a patient's earlier consultations at one fixed address, GET only",()=>{
 assert.equal(upstream("GET",["queue","earlier-visits",P],""),"/api/v1/triage/consultation-queue/earlier-visits/"+P);
 assert.equal(upstream("GET",["queue","earlier-visits"],""),null);
 assert.equal(upstream("GET",["queue","earlier-visits","x"],""),null);
 assert.equal(upstream("GET",["queue","earlier-visits",P],"x=1"),null);
 assert.equal(upstream("POST",["queue","earlier-visits",P],""),null);
 assert.match(read("apps/web/components/dashboards/office/ReceptionPages.tsx"),/data-reception-use-follow-up/);
});
test("the follow-up days and the end of a visit are the hospital's settings",()=>{
 const sql=read("services/clinical-core/db/migration/V1340__m03_follow_up_window_and_visit_end.sql"),register=read("registers/facility-settings.d/doctor-home.json");
 assert.match(sql,/follow_up_days integer NOT NULL DEFAULT 15 CHECK \(follow_up_days BETWEEN 0 AND 90\)/);
 assert.match(sql,/close_visit_at_finish boolean NOT NULL DEFAULT false/);
 for(const k of ["followUpDays","closeVisitAtFinish"])assert.ok(register.includes("m03.consultation."+k),k);
 // A visit whose test has no result, or whose patient is admitted, stays open.
 const opener=read("services/clinical-core/src/main/java/org/medicuria/longitudinal/ConsultationVisitOpener.java");
 assert.match(opener,/s\.admissionRequested\(\)\|\|s\.admissionApproved\(\)\|\|awaitsResult\(/);
});
