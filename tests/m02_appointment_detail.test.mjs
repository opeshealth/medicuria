/**
 * The appointment window offers only the steps the scheduling service accepts, and asks before it cancels or moves, naming patient, time
 * and action.
 * Needs no database, browser or running service.
 */
import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {appointmentActions,needsConfirmation,takesReason,actionTitle,confirmationText,historyLabel,reminderEvents,
 durationMinutes,durationText,slotsByDay,bookingStep} from "../apps/web/components/scheduling/appointment-detail.mjs";

test("detail actions follow the transitions the scheduling service accepts",()=>{
 const store=readFileSync("services/scheduling-core/src/main/java/org/medicuria/scheduling/SchedulingStore.java","utf8");
 assert.ok(store.includes('Set.of("REQUESTED","CONFIRMED").contains(str(appt.get("status")))'),"reschedule from requested or confirmed");
 assert.deepEqual([...appointmentActions("REQUESTED")],["confirm","reschedule","cancel"]);
 assert.deepEqual([...appointmentActions("confirmed")],["arrive","reschedule","no-show","cancel"]);
 assert.deepEqual([...appointmentActions("ARRIVED")],["fulfil","cancel"]);
 for(const s of ["FULFILLED","CANCELLED","NO_SHOW","",null,"constructor"])assert.deepEqual([...appointmentActions(s)],[]);
});

test("closing and moving actions ask first; only cancel and no-show carry a reason",()=>{
 for(const a of ["cancel","no-show","fulfil","reschedule"])assert.ok(needsConfirmation(a),a);
 for(const a of ["confirm","arrive"])assert.ok(!needsConfirmation(a),a);
 assert.ok(takesReason("cancel")&&takesReason("no-show"));
 assert.ok(!takesReason("fulfil")&&!takesReason("confirm"));
 for(const a of ["confirm","arrive","no-show","fulfil","cancel","reschedule"]){assert.ok(actionTitle(a,"en"));assert.ok(actionTitle(a,"fr"));}
});

test("the confirmation names the patient, the time and the action in both languages",()=>{
 const en=confirmationText({action:"cancel",patient:"Ada Obi",when:"10/12/2026 09:00",reason:"Patient request",lang:"en"});
 assert.match(en,/Ada Obi/);assert.match(en,/09:00/);assert.match(en,/Patient request/);
 const fr=confirmationText({action:"reschedule",patient:"Ada Obi",when:"10/12 09:00",to:"11/12 10:00",lang:"fr"});
 assert.match(fr,/Déplacer/);assert.match(fr,/11\/12 10:00/);
 assert.match(confirmationText({action:"no-show",patient:"",when:"",lang:"en"}),/this patient/);
 assert.equal(confirmationText({action:"confirm",patient:"x",when:"",lang:"en"}),"");
});

test("history words and reminders come from the service's audit actions",()=>{
 assert.equal(historyLabel("REQUEST","en"),"Booked");
 assert.equal(historyLabel("RESCHEDULE","fr"),"Déplacé vers un autre créneau");
 assert.equal(historyLabel("CONFIRMED","en"),null,"status changes use the shared status words");
 assert.deepEqual(reminderEvents([{action:"REQUEST"},{action:"REMINDER_REQUESTED",version:2}]),[{action:"REMINDER_REQUESTED",version:2}]);
 assert.deepEqual(reminderEvents(null),[]);
});

test("duration is whole minutes and reads plainly",()=>{
 assert.equal(durationMinutes("2026-12-10T09:00:00Z","2026-12-10T09:45:00Z"),45);
 assert.equal(durationMinutes("2026-12-10T09:00:00Z","2026-12-10T09:00:00Z"),null);
 assert.equal(durationMinutes(undefined,"2026-12-10T09:00:00Z"),null);
 assert.equal(durationText(45,"en"),"45 min");
 assert.equal(durationText(90,"en"),"1 h 30 min");
 assert.equal(durationText(90,"fr"),"1 h 30");
 assert.equal(durationText(120,"fr"),"2 h");
 assert.equal(durationText(null,"en"),"—");
});

test("open slots group by local day in order, and the booking step follows the filled fields",()=>{
 const dayOf=iso=>iso.slice(0,10);
 const groups=slotsByDay([
  {slotId:"b",startsAt:"2026-12-11T10:00:00Z",endsAt:"2026-12-11T10:30:00Z"},
  {slotId:"a",startsAt:"2026-12-10T11:00:00Z",endsAt:"2026-12-10T11:30:00Z"},
  {slotId:"c",startsAt:"2026-12-10T09:00:00Z",endsAt:"2026-12-10T09:30:00Z"},
  {slotId:"bad",startsAt:"nope",endsAt:""}],dayOf);
 assert.deepEqual(groups.map(g=>g.day),["2026-12-10","2026-12-11"]);
 assert.deepEqual(groups[0].slots.map(s=>s.slotId),["c","a"]);
 assert.deepEqual(slotsByDay(undefined,dayOf),[]);
 assert.equal(bookingStep({patientReady:false,resourceId:"r",slotId:"s"}),1);
 assert.equal(bookingStep({patientReady:true,resourceId:"",slotId:""}),2);
 assert.equal(bookingStep({patientReady:true,resourceId:"r",slotId:""}),3);
 assert.equal(bookingStep({patientReady:true,resourceId:"r",slotId:"s"}),4);
});

test("the workbench uses the detail rules, the shared banner and asks before closing actions",()=>{
 const ui=readFileSync("apps/web/components/scheduling/SchedulingWorkbench.tsx","utf8");
 for(const needle of ["appointmentActions(","needsConfirmation(","confirmationText(","AppointmentPatientBanner","SlotDayPicker","\"/reschedule\"","historyLabel(","durationText("])
  assert.ok(ui.includes(needle),needle);
 assert.ok(!ui.includes("/reminders"),"reminder requests stay without a browser entry point");
});
