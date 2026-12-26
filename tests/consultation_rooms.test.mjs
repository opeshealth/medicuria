import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {doctorRoomsFirst,roomLabel,roomWarning,usualRoom,withRoomStaff} from "../apps/web/lib/consultation-rooms.mjs";
import {defaultPoint} from "../apps/web/lib/triage-handoff.mjs";
const doc=[{role:"DOCTOR"}],nurse=[{role:"NURSE"}];
const room=(pointId,nameEn,staff)=>({pointId,nameEn,nameFr:nameEn,active:true,...(staff?{staff}:{})});
const er=room("e","Emergency consultation",doc),g1=room("g1","General consultation 1",nurse),r1=room("r1","General consultation room 1",doc),r2=room("r2","General consultation room 2",[]);

test("a room without a doctor comes last and is never chosen by itself, not even when the patient's ticket names it",()=>{
 assert.deepEqual(doctorRoomsFirst([er,g1,r1,r2]).map(r=>r.pointId),["e","r1","g1","r2"]);
 assert.equal(usualRoom([er,g1,r1]),"r1");
 assert.equal(usualRoom([er,g1,r1],"g1"),"r1");
 assert.equal(usualRoom([er,g1,r1],"e"),"e","a ticket for a room with a doctor is kept");
 assert.equal(usualRoom([g1,r1,er],null,true),"e","an emergency goes to the emergency room");
 assert.equal(usualRoom([er,g1]),"e","better the emergency doctor than nobody");
 assert.equal(usualRoom([g1,r2],"g1"),"");
 assert.equal(defaultPoint([g1,r1],"g1"),"r1");assert.equal(defaultPoint([g1],"g1"),"");
});
test("a room without a doctor says so, in both languages, and so does a hospital without any",()=>{
 assert.equal(roomLabel(g1,"en"),"General consultation 1 · No doctor assigned");
 assert.match(roomLabel(g1,"fr"),/Aucun médecin affecté$/);
 assert.equal(roomWarning([g1,r1],"r1","en"),"");
 assert.match(roomWarning([g1,r1],"g1","en"),/No doctor will see the patient in this room/);
 assert.match(roomWarning([g1,r2],"","en"),/No consultation room has a doctor/);
 assert.match(roomWarning([g1,r2],"g1","fr"),/Aucune salle de consultation/);
});
test("a room whose staff could not be read is not called empty",()=>{
 const x=room("x","X");
 assert.equal(roomLabel(x,"en"),"X");assert.equal(roomWarning([x],"x","en"),"");assert.equal(usualRoom([x],"x"),"x");
 assert.equal(withRoomStaff([x],[{pointId:"x",staff:nurse}])[0].staff,nurse);assert.deepEqual(withRoomStaff([x],null),[x]);
});
test("the arrival desk's list says yes or no without staff names, and names win when they are read",()=>{
 const none={...room("n","N"),doctorAssigned:false},some={...room("s","S"),doctorAssigned:true};
 assert.equal(usualRoom([none,some]),"s");assert.match(roomLabel(none,"en"),/No doctor assigned/);assert.equal(roomLabel(some,"en"),"S");
 assert.equal(roomLabel({...none,staff:doc},"en"),"N");
 const page=readFileSync(new URL("../apps/web/components/dashboards/office/ReceptionPages.tsx",import.meta.url),"utf8");
 assert.doesNotMatch(page,/pointsOf\(ctx\)\.map\(p=><option[^\n]*p\.nameFr:p\.nameEn/,"the appointment form marks the rooms too");
});
test("triage and reception both use the shared rule",()=>{
 const read=f=>readFileSync(new URL("../apps/web/components/"+f,import.meta.url),"utf8");
 for(const f of ["nursing/NurseTriage.tsx","nursing/NurseTriageAgain.tsx","triage/TriageAssessmentWorkspace.tsx","triage/ConsultationAssignStep.tsx","triage/QueueSteps.tsx","dashboards/office/ReceptionPages.tsx","consultation/ArrivalDesk.tsx"]){
  const src=read(f);assert.match(src,/doctorRoomsFirst\(/,f);assert.match(src,/roomLabel\(p,/,f);assert.match(src,/roomWarning\(/,f);}
});
