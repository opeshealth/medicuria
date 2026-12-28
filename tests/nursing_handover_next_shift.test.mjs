// Launch test, 28 December 2026: a nurse hands over to the next shift of the ward, without naming a person (V1642).
import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const W="apps/web/",N="services/clinical-core/src/main/java/org/medicuria/nursing/",DB="services/clinical-core/db/";
const sql=read(DB+"migration/V1642__m10_handover_to_the_next_shift_of_the_ward.sql"),rights=read(DB+"runtime-authority/R1642__m10_handover_to_the_ward_runtime_scope.sql");
const java=read(N+"NursingHandoverJdbc.java");

test("the request names a person or a ward, never both: the body, the lost-reply search and the refusals",async()=>{
 const {handoverBody,handoverReceiver}=await import("../"+W+"lib/nursing/carry-out.mjs");
 const {openHandoverLike}=await import("../"+W+"lib/nursing/lost-reply.mjs");
 const {handoverRefusal}=await import("../"+W+"components/nursing/handover-records.mjs");
 const note={patientId:"P1",s:"s",b:"b",a:"a",r:"r",td:"",pd:"",lvText:"Stable"},w={lvLabel:"Condition",todoLabel:"To do",waitLabel:"Waiting for",shiftLabel:"Shift",generalLabel:"General"};
 const toWard=handoverBody(note,{receiver:"",receiverWard:"WARD-1",shift:"Day to Night",general:""},w);
 assert.equal(toWard.ok,true);assert.equal(toWard.body.receiverWardId,"ward-1");assert.equal("receiverId" in toWard.body,false);
 const toNurse=handoverBody(note,{receiver:"NURSE-1",shift:"",general:""},w);
 assert.equal(toNurse.body.receiverId,"nurse-1");assert.equal("receiverWardId" in toNurse.body,false);
 assert.deepEqual(handoverReceiver({receiver:"x",receiverWard:"W"}),{receiverWardId:"w"});
 // after a lost answer the open handover of the stay is the one just written only when the receiver is the same kind and the same one
 const open={status:"SUBMITTED",receiverId:null,receiverWardId:"ward-1",situation:"s",background:"b",assessment:"a",recommendation:toWard.body.recommendation};
 assert.equal(openHandoverLike([open],toWard.body),open);
 assert.equal(openHandoverLike([{...open,receiverWardId:"ward-2"}],toWard.body),null);
 assert.equal(openHandoverLike([open],{...toNurse.body,recommendation:toWard.body.recommendation}),null);
 for(const lang of ["en","fr"])for(const code of ["not_on_ward_shift","invalid_ward","handover_open_exists"])assert.ok(handoverRefusal(code,lang).length>20,code+" "+lang);
 assert.notEqual(handoverRefusal("not_on_ward_shift","en"),handoverRefusal("not_on_ward_shift","fr"));
 assert.equal(handoverRefusal("something_else","en"),"");
});

test("Write handover starts on the next shift of the ward; a named nurse can still be chosen",()=>{
 const s=read(W+"components/nursing/NurseWriteHandover.tsx");
 assert.match(s,/const NEXT_SHIFT="ward";/);
 assert.match(s,/useState\(kept\?\.to\?\?NEXT_SHIFT\)/);
 assert.match(s,/<option value=\{NEXT_SHIFT\} data-handover-next-shift="">\{wardName\?t\.nextShift\.replace\("\{w\}",wardName\):t\.nextShiftNoWard\}<\/option><ReceiverOptions/);
 assert.match(s,/receiver:toWard\?"":to,receiverWard:toWard\?ward:""/);
 // the choice stays usable when the staff list could not be read: the ward needs no name
 assert.doesNotMatch(s,/id="hoto"[^>]*disabled=\{staff\.phase==="failed"\}/);
 for(const k of ["nextShift","nextShiftNoWard","sentWard"])assert.equal((s.match(new RegExp("[,{]"+k+":\"","g"))??[]).length,2,k+" in English and French");
});

test("the list to accept: Accept is a filled button with its word, a ward handover is not sent back, late is said, and the sender reads who took it",()=>{
 const s=read(W+"components/nursing/NursingWorkbench.tsx");
 assert.match(s,/className=\{"button-primary "\+d2\.rowBtn\} data-handover-accept=""[\s\S]{0,260}?><Check aria-hidden="true"\/>\{t\.accept\}<\/button>/);
 assert.match(s,/\{toWard\(h\)\?null:<button type="button" className=\{"button-secondary "\+d2\.rowBtn\} disabled=\{busy\} onClick=\{\(\)=>setSendBack/);
 assert.match(s,/\{toWard\(hoOpen\)\?null:<button type="button" disabled=\{busy\} onClick=\{\(\)=>setSendBack/);
 assert.match(s,/data-tone=\{h\.late===true\?"urg":"info"\} data-handover-for-ward="">\{h\.late===true\?t\.hoLate:t\.hoForWard\}/);
 assert.match(s,/const takenBy=\(h:Json\)=>toWard\(h\)&&str\(h\.acceptedBy\)\?" · "\+t\.hoTakenBy\+" "\+staffName\(h\.acceptedBy\)/);
 assert.equal((s.match(/\{takenBy\(h\)\}/g)??[]).length,2,"in the list of the stay and in Sent by me");
 for(const k of ["hoForWard","hoLate","hoNextShift","hoTakenBy"])assert.equal((s.match(new RegExp(","+k+":\"","g"))??[]).length,2,k+" in English and French");
 assert.match(read(W+"lib/nursing/proxy-policy.ts"),/\(mine\|history\|myHistory\|unit\|inbox\|toWard\)/);
});

test("the database keeps exactly one receiver, the other person, and the time by which somebody should have taken it",()=>{
 assert.match(sql,/nursing_handovers_one_receiver CHECK \(num_nonnulls\(receiver_id, receiver_ward_id\) = 1\)/);
 assert.match(sql,/nursing_handover_sends_one_receiver CHECK \(num_nonnulls\(receiver_id, receiver_ward_id\) = 1\)/);
 assert.match(sql,/nursing_handovers_accepted_by_another CHECK \(status <> 'ACKNOWLEDGED' OR decided_by <> sender_id\)/);
 assert.match(sql,/nursing_handovers_ward_never_refused CHECK \(status <> 'REJECTED' OR receiver_id IS NOT NULL\)/);
 assert.match(sql,/ward_unaccepted_minutes integer NOT NULL DEFAULT 60\n CONSTRAINT nursing_handover_settings_ward_unaccepted_minutes CHECK \(ward_unaccepted_minutes BETWEEN 5 AND 1440\)/);
 assert.match(sql,/NEW\.accept_due_at := NEW\.submitted_at \+ make_interval\(mins => public\.nursing_ward_handover_minutes\(NEW\.tenant_id, NEW\.facility_id\)\)/);
 // the content guard covers the two new columns on both sides
 assert.equal((sql.match(/\.send_id,(NEW|OLD)\.receiver_ward_id,(NEW|OLD)\.accept_due_at\)/g)??[]).length,2);
 assert.match(sql,/^-- Apply R1642 straight after this file/m);
 assert.match(sql,/ALTER TABLE nursing_handover_late_flags FORCE ROW LEVEL SECURITY/);
 assert.match(rights,/GRANT EXECUTE ON FUNCTION nursing_ward_handover_minutes\(uuid, uuid\) TO medicuria_clinical_runtime/);
 assert.match(rights,/aggregate_type='nursing_handover' AND event_type='nursing_handover\.late'/);
 const undo=read(DB+"undo/U1642__m10_handover_to_the_next_shift_of_the_ward.sql");
 assert.match(undo,/handovers given to a ward exist and are kept/);
 const lock=JSON.parse(read("registers/migration-sha256-lock.json"));
 assert.ok(JSON.stringify(lock).includes("V1642__m10_handover_to_the_next_shift_of_the_ward.sql"));
});

test("the service: one nurse of the ward takes it, never its sender; it is not refused; late ones are told once",()=>{
 assert.match(java,/if\(\(receiver==null\)==\(receiverWard==null\)\|\|sbar==null/);
 assert.match(java,/if\(a\.actorId\(\)\.equals\(h\.sender\(\)\)\)throw new Refused\("maker_checker_violation"\);\n    if\(h\.receiverWard\(\)!=null\)\{/);
 assert.match(java,/if\(!"ACKNOWLEDGED"\.equals\(to\)\)throw new Refused\("not_designated_receiver"\);\n     if\(!onWard\(c,a,h\.receiverWard\(\),now\)\)throw new Refused\("not_on_ward_shift"\);/);
 assert.match(java,/WardShiftReads\.running\(c,a\.tenantId\(\),a\.facilityId\(\),ward,null,now\)/);
 assert.match(java,/receiver_ward_id IS NOT NULL AND status='SUBMITTED' AND sender_id<>\?/);
 assert.match(java,/m\.put\("acceptedBy",taken\?r\.getString\(13\):null\);m\.put\("acceptedAt"/);
 // the late flag and its event are written with the audit row, in one transaction, and a second sweep finds nothing
 const late=java.slice(java.indexOf("public List<UUID> flagLate"));
 assert.match(late,/NursingDb\.need\(a,"nursing_task:escalate"\)/);
 assert.match(late,/NOT EXISTS \(SELECT 1 FROM nursing_handover_late_flags f/);
 assert.ok(late.indexOf("INSERT INTO nursing_handover_late_flags")<late.indexOf("NursingDb.outbox(c,a,\"nursing_handover\",h.id(),1,LATE"));
 assert.match(read(N+"NursingReminderSweepWorker.java"),/\.flagLate\(a,BATCH,clock\.instant\(\)\)/);
 const relay=read(N+"NursingTaskReminderRelay.java");
 assert.match(relay,/Set\.of\("nursing_task","nursing_handover"\),Set\.of\(NursingTaskReminders\.EVENT,ESCALATED,NursingHandoverJdbc\.LATE\)/);
 assert.match(relay,/Handover not accepted \/ Transmission non accept/);
 const http=read(N+"NursingHttpHandler.java");
 assert.match(http,/"not_designated_receiver","not_on_ward_shift","not_sender"/);
 assert.match(http,/if\(\(body\.get\("receiverId"\)==null\)==\(body\.get\("receiverWardId"\)==null\)\)throw new IllegalArgumentException\("receiver"\);/);
 // the to-do list, the questions and the stability of a ward handover belong to the nurse who took it
 assert.match(read(N+"NursingHandoverExtrasJdbc.java"),/COALESCE\(receiver_id,CASE WHEN status='ACKNOWLEDGED' THEN decided_by END\)/);
});

test("the contract and the setting say the same",()=>{
 const api=JSON.parse(read("contracts/openapi/medicuria-m10-nursing-v1.json")).paths,b="/api/v1/clinical/nursing/";
 const body=api[b+"encounters/{encounterId}/handovers"].post.requestBody.content["application/json"].schema;
 assert.equal(body.required.includes("receiverId"),false);assert.deepEqual(body.oneOf,[{required:["receiverId"]},{required:["receiverWardId"]}]);
 assert.equal(body.properties.receiverWardId.format,"uuid");
 const set=api[b+"handover-settings"].post.requestBody.content["application/json"].schema;
 assert.deepEqual(set.properties.wardUnacceptedMinutes,{type:"integer",minimum:5,maximum:1440});
 assert.match(api[b+"my-handovers"].get.summary,/forMyWard/);
 const entry=JSON.parse(read("registers/facility-settings.d/nursing-ward-handover.json"))[0];
 assert.equal(entry.key,"m10.handover.wardUnacceptedMinutes");assert.equal(entry.default,60);assert.equal(entry.min,5);assert.equal(entry.max,1440);
 assert.equal(entry.web.write.versionFrom,"version");assert.equal(entry.web.write.fields[0].name,"wardUnacceptedMinutes");
 assert.ok(entry.labelFr&&entry.helpFr);
});
