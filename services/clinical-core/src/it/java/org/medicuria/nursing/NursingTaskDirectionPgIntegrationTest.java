package org.medicuria.nursing;

import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/**
 * V496/V497 (+ R496/R497) on a REAL PostgreSQL 18.6 as the restricted runtime role, synthetic data only: the head of department or an
 * administrator directs tasks to a named nurse (patient or ward level, instructions, due, priority), the nurse accepts and records the
 * outcome, the assigner reads the status; a handover moves the sender's open tasks to the receiving nurse on acknowledgement.
 */
final class NursingTaskDirectionPgIntegrationTest {
 private static void ready(){org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static NursingFixture fixture()throws java.sql.SQLException{ready();return new NursingFixture();}
 private static final Set<String> HEAD=Set.of("bed:read","nursing_task:read","nursing_task:create","nursing_task:assign");
 private static final Set<String> ADMIN=Set.of("bed:read","nursing_task:ward_assign");
 private static final Set<String> NURSE=Set.of("bed:read","nursing_task:read","nursing_task:perform","nursing_handover:read","nursing_handover:submit","nursing_handover:acknowledge");
 private static NursingHandoverJdbc.Sbar sbar(){return new NursingHandoverJdbc.Sbar("synthetic situation","synthetic background","synthetic assessment","synthetic recommendation");}

 @Test void theHeadOfDepartmentAssignsThenTheNurseAcceptsAndRecordsTheOutcome()throws Exception{
  var f=fixture();var st=f.admitted();var head=f.who(HEAD);var nurse=f.who(NURSE);var other=f.who(NURSE);
  f.shifts.put(nurse.actorId());f.shifts.put(other.actorId());
  f.activate("DIR-1",60,false,false,null);
  UUID cmd=UUID.randomUUID();
  var in=new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("DIR-1"),"synthetic task","URGENT",f.now.plusSeconds(900),null,"synthetic instructions",nurse.actorId());
  var r=f.tasks(head).create(head,cmd,in,f.now);
  assertEquals("ASSIGNED",r.status());assertEquals(2L,r.version());
  assertTrue(f.tasks(head).create(head,cmd,in,f.now).replayed(),"one command id per intent: a retry is a replay");
  var mine=f.tasks(nurse).worklist(nurse,"open",null,null,nurse.actorId(),null,50);
  @SuppressWarnings("unchecked") var rows=(List<Map<String,Object>>)mine.get("tasks");
  assertEquals(1,rows.size());assertEquals("synthetic instructions",rows.get(0).get("instructions"));assertNull(rows.get(0).get("acceptedBy"));
  // only the assignee accepts, once
  refused("not_assignee",()->f.tasks(other).accept(other,UUID.randomUUID(),r.taskId(),2,f.now));
  UUID acc=UUID.randomUUID();
  assertEquals(3L,f.tasks(nurse).accept(nurse,acc,r.taskId(),2,f.now).version());
  assertTrue(f.tasks(nurse).accept(nurse,acc,r.taskId(),2,f.now).replayed());
  refused("already_accepted",()->f.tasks(nurse).accept(nurse,UUID.randomUUID(),r.taskId(),3,f.now));
  // the assigner sees the status of what they assigned
  @SuppressWarnings("unchecked") var by=(List<Map<String,Object>>)f.tasks(head).assignedByMe(head,null,50).get("tasks");
  assertEquals(1,by.size());assertEquals(nurse.actorId().toString(),by.get(0).get("acceptedBy"));assertEquals(head.actorId().toString(),by.get(0).get("assignedBy"));
  // reassigning to another nurse clears the acceptance
  assertEquals(4L,f.tasks(head).assign(head,UUID.randomUUID(),r.taskId(),other.actorId(),3,f.now).version());
  assertNull(f.tasks(head).get(head,r.taskId()).get("acceptedBy"));
  f.tasks(other).accept(other,UUID.randomUUID(),r.taskId(),4,f.now);
  assertEquals("NOT_DONE",f.tasks(other).notDone(other,UUID.randomUUID(),r.taskId(),5,"PATIENT_DECLINED",null,f.now).status());
  @SuppressWarnings("unchecked") var after=(List<Map<String,Object>>)f.tasks(head).assignedByMe(head,null,50).get("tasks");
  assertEquals("NOT_DONE",after.get(0).get("status"));assertEquals("PATIENT_DECLINED",after.get(0).get("exceptionReasonCode"));
  assertEquals(2L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='nursing_task.accepted'",r.taskId()));
  assertEquals(2L,f.count("SELECT count(*) FROM nursing_task_events WHERE task_id=? AND event_type='ACCEPTED'",r.taskId()));
  assertEquals(2L,f.count("SELECT count(*) FROM nursing_audit_chain WHERE aggregate_id=? AND operation='nursing_task.accepted'",r.taskId()));
  // a nurse without assign cannot direct a task; where the hospital asks for a shift, the head cannot assign someone off shift
  f.taskWithoutShift(false);
  refused("permission_denied",()->f.tasks(nurse).create(nurse,UUID.randomUUID(),in,f.now));
  var offShift=f.who(NURSE);
  refused("assignee_not_on_shift",()->f.tasks(head).create(head,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("DIR-1"),"synthetic","ROUTINE",f.now.plusSeconds(60),null,null,offShift.actorId()),f.now));
  assertEquals(0L,f.count("SELECT count(*) FROM nursing_tasks WHERE task_id<>? AND encounter_id=?",r.taskId(),st.encounter()),"a refused assignment leaves no half-made task");
 }

 @Test void anAdministratorDirectsWardTasksOnlyWithoutPatientData()throws Exception{
  var f=fixture();var st=f.admitted();var admin=f.who(ADMIN);var nurse=f.who(NURSE);f.shifts.put(nurse.actorId());
  f.activate("WARD-1",0,false,false,null);
  var ward=new NursingTaskJdbc.Create(null,null,null,f.cat("WARD-1"),"synthetic ward task","ROUTINE",f.now.plusSeconds(600),st.ward(),"synthetic instructions",nurse.actorId());
  var r=f.tasks(admin).create(admin,UUID.randomUUID(),ward,f.now);
  assertEquals("ASSIGNED",r.status());
  // the ward list holds both the stays' tasks and the ward-level tasks
  @SuppressWarnings("unchecked") var wl=(List<Map<String,Object>>)f.tasks(nurse).worklist(nurse,"open",st.ward(),null,null,null,50).get("tasks");
  assertTrue(wl.stream().anyMatch(t->r.taskId().toString().equals(t.get("taskId"))&&t.get("patientId")==null));
  // a ward-task director never reaches patient tasks, task lists or unknown wards
  refused("permission_denied",()->f.tasks(admin).create(admin,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("WARD-1"),"synthetic","ROUTINE",f.now.plusSeconds(60)),f.now));
  refused("permission_denied",()->f.tasks(admin).worklist(admin,"open",st.ward(),null,null,null,50));
  refused("invalid_ward",()->f.tasks(admin).create(admin,UUID.randomUUID(),new NursingTaskJdbc.Create(null,null,null,f.cat("WARD-1"),"synthetic","ROUTINE",f.now.plusSeconds(60),UUID.randomUUID(),null,null),f.now));
  refused("invalid_task",()->f.tasks(admin).create(admin,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),null,null,f.cat("WARD-1"),"synthetic","ROUTINE",f.now.plusSeconds(60),st.ward(),null,null),f.now));
  assertEquals(1,((List<?>)f.tasks(admin).assignedByMe(admin,null,50).get("tasks")).size());
  // the database refuses a task with neither patient nor ward, and changing a ward task's definition
  var e=assertThrows(java.sql.SQLException.class,()->f.execAdmin("UPDATE nursing_tasks SET instructions='changed',version=version+1 WHERE task_id=?",r.taskId()));
  assertEquals("23514",e.getSQLState());
 }

 /** V1159: reception starts, finishes and reopens its own department tasks, and never a nurse's. */
 @Test void theReceptionDeskWorksOnItsOwnDepartmentTasksOnly()throws Exception{
  var f=fixture();var st=f.admitted();var head=f.who(HEAD);
  var desk=f.who(Set.of("nursing_task:desk_perform"));var colleague=f.who(Set.of("nursing_task:desk_perform"));
  var withBeds=f.who(Set.of("nursing_task:desk_perform","bed:read"));
  f.shifts.put(desk.actorId());f.shifts.put(withBeds.actorId());
  f.activate("DESK-1",0,false,false,null);f.activate("CARE-1",0,false,false,null);f.activate("CARE-V",0,false,true,null);
  var care=f.tasks(head).create(head,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("DESK-1"),"synthetic care","ROUTINE",f.now.plusSeconds(600)),f.now);
  var nursing=f.tasks(head).create(head,UUID.randomUUID(),wardTask(f,st,"CARE-1"),f.now);
  // before the hospital names reception's ward and kind, only a task the receptionist added is theirs
  var added=f.tasks(withBeds).create(withBeds,UUID.randomUUID(),wardTask(f,st,"DESK-1"),f.now);
  assertEquals("PLANNED",added.status());
  refused("not_desk_task",()->f.tasks(desk).accept(desk,UUID.randomUUID(),added.taskId(),1,f.now));
  refused("not_desk_task",()->f.tasks(withBeds).create(withBeds,UUID.randomUUID(),wardTask(f,st,"CARE-V"),f.now));
  assertEquals(3L,f.tasks(withBeds).accept(withBeds,UUID.randomUUID(),added.taskId(),1,f.now).version());
  assertTrue(((List<?>)f.tasks(desk).deskTasks(desk,null,50).get("tasks")).isEmpty());
  // named: the ward and the kind together are reception's department, and no bed:read is needed for it
  var admin=f.who(Set.of(org.medicuria.registration.ReceptionSettings.CHANGE));
  f.execAdmin("INSERT INTO patient_reception_settings(tenant_id,facility_id,version,point_blocks,point_floors,point_departments,default_registration_language,default_task_ward,default_task_kind,command_id,reason_code,changed_by,changed_at)"
   +" VALUES(?,?,1,'A|A|A','G|Ground|Rez','O|Out|Ext','fr',?,'DESK-1',?,'HOSPITAL_POLICY',?,now())",f.tenant,f.fac,st.ward().toString(),UUID.randomUUID(),admin.actorId());
  var t=f.tasks(colleague).create(colleague,UUID.randomUUID(),wardTask(f,st,"DESK-1"),f.now);
  refused("not_desk_task",()->f.tasks(colleague).create(colleague,UUID.randomUUID(),wardTask(f,st,"CARE-1"),f.now));
  @SuppressWarnings("unchecked") var open=(List<Map<String,Object>>)f.tasks(desk).deskTasks(desk,null,50).get("tasks");
  assertEquals(List.of(t.taskId().toString()),open.stream().map(r->(String)r.get("taskId")).toList(),"no patient task and no other kind");
  // never a patient's task, nor a nursing task of the same ward
  refused("not_desk_task",()->f.tasks(desk).accept(desk,UUID.randomUUID(),care.taskId(),1,f.now));
  refused("not_desk_task",()->f.tasks(desk).accept(desk,UUID.randomUUID(),nursing.taskId(),1,f.now));
  // where the hospital asks for it, Start needs a published shift; then it assigns and accepts in one transaction; a retry is a replay
  f.taskWithoutShift(false);
  refused("not_on_shift",()->f.tasks(colleague).accept(colleague,UUID.randomUUID(),t.taskId(),1,f.now));
  UUID start=UUID.randomUUID();
  assertEquals(3L,f.tasks(desk).accept(desk,start,t.taskId(),1,f.now).version());
  assertTrue(f.tasks(desk).accept(desk,start,t.taskId(),1,f.now).replayed());
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_task_events WHERE task_id=? AND event_type='ASSIGNED'",t.taskId()));
  assertEquals(1L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='nursing_task.accepted'",t.taskId()));
  f.shifts.put(colleague.actorId());
  refused("not_assignee",()->f.tasks(colleague).perform(colleague,UUID.randomUUID(),t.taskId(),3,null,f.now));
  assertEquals("PERFORMED",f.tasks(desk).perform(desk,UUID.randomUUID(),t.taskId(),3,null,f.now).status());
  refused("not_assignee",()->f.tasks(colleague).reopen(colleague,UUID.randomUUID(),t.taskId(),4,"not mine",f.now));
  // Reopen: To do again (the acceptance is cleared with the outcome), and it can be started again
  assertEquals(5L,f.tasks(desk).reopen(desk,UUID.randomUUID(),t.taskId(),4,"ticked by mistake",f.now).version());
  assertNull(f.str("SELECT accepted_by::text FROM nursing_tasks WHERE task_id=?",t.taskId()));
  assertEquals(6L,f.tasks(desk).accept(desk,UUID.randomUUID(),t.taskId(),5,f.now).version());
  // outside a reopen the acceptance still cannot be taken back
  assertThrows(java.sql.SQLException.class,()->f.execAdmin("UPDATE nursing_tasks SET accepted_by=NULL,accepted_at=NULL,version=version+1 WHERE task_id=?",t.taskId()));
 }
 private static NursingTaskJdbc.Create wardTask(NursingFixture f,NursingFixture.Stay st,String kind){return new NursingTaskJdbc.Create(null,null,null,f.cat(kind),"synthetic desk task","ROUTINE",f.now.plusSeconds(600),st.ward(),null,null);}

 @Test void acknowledgingAHandoverMovesTheSendersOpenTasksToTheReceiver()throws Exception{
  var f=fixture();var st=f.admitted();var head=f.who(HEAD);var sender=f.who(NURSE);var receiver=f.who(NURSE);var third=f.who(NURSE);
  f.shifts.put(sender.actorId());f.shifts.put(receiver.actorId());f.shifts.put(third.actorId());
  f.activate("HO-MOVE",60,false,false,null);
  var mineT=f.tasks(head).create(head,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("HO-MOVE"),"synthetic","ROUTINE",f.now.plusSeconds(600),null,null,sender.actorId()),f.now);
  var otherT=f.tasks(head).create(head,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("HO-MOVE"),"synthetic","ROUTINE",f.now.plusSeconds(600),null,null,third.actorId()),f.now);
  var h=f.handovers(sender).submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(mineT.taskId(),otherT.taskId()),List.of(),f.now);
  refused("invalid_dose_reference",()->f.handovers(sender).submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),List.of(UUID.randomUUID()),f.now));
  UUID ack=UUID.randomUUID();
  var done=f.handovers(receiver).acknowledge(receiver,ack,h.handoverId(),f.now);
  assertEquals(List.of(mineT.taskId().toString()),done.transferredTaskIds(),"only the sender's open task moves");
  assertEquals(done.transferredTaskIds(),f.handovers(receiver).acknowledge(receiver,ack,h.handoverId(),f.now).transferredTaskIds(),"a replay reports the same move");
  var moved=f.tasks(head).get(head,mineT.taskId());
  assertEquals(receiver.actorId().toString(),moved.get("assignedTo"));assertEquals(receiver.actorId().toString(),moved.get("acceptedBy"));assertEquals(h.handoverId().toString(),moved.get("handoverId"));
  assertEquals(head.actorId().toString(),moved.get("assignedBy"),"the assigner keeps seeing the task");
  assertEquals(third.actorId().toString(),f.tasks(head).get(head,otherT.taskId()).get("assignedTo"));
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_task_events WHERE task_id=? AND event_type='HANDED_OVER'",mineT.taskId()));
  assertEquals(1L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='nursing_task.handed_over'",mineT.taskId()));
  assertEquals(List.of(mineT.taskId().toString()),f.handovers(receiver).get(receiver,h.handoverId()).get("transferredTaskIds"));
 }
 /** The drawn handover pages name no tasks: the sender's own open tasks must not stay with a nurse who has gone home. */
 @Test void aHandoverThatNamesNoTasksStillMovesTheSendersOpenTasks()throws Exception{
  var f=fixture();var st=f.admitted();var head=f.who(HEAD);var sender=f.who(NURSE);var receiver=f.who(NURSE);var third=f.who(NURSE);
  f.shifts.put(sender.actorId());f.shifts.put(receiver.actorId());f.shifts.put(third.actorId());
  f.activate("HO-OPEN",60,false,false,null);
  java.util.function.Function<UUID,UUID> task=to->f.tasks(head).create(head,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("HO-OPEN"),"synthetic","ROUTINE",f.now.plusSeconds(600),null,null,to),f.now).taskId();
  UUID mine=task.apply(sender.actorId()),others=task.apply(third.actorId()),cmd=UUID.randomUUID();
  var h=f.handovers(sender).submit(sender,cmd,st.encounter(),st.patient(),receiver.actorId(),sbar(),null,List.of(),f.now);
  assertEquals(List.of(mine.toString()),f.handovers(receiver).get(receiver,h.handoverId()).get("outstandingTaskIds"));
  // a task given to the sender meanwhile does not turn the retry into another handover
  task.apply(sender.actorId());
  assertTrue(f.handovers(sender).submit(sender,cmd,st.encounter(),st.patient(),receiver.actorId(),sbar(),null,List.of(),f.now).replayed());
  assertEquals(List.of(mine.toString()),f.handovers(receiver).acknowledge(receiver,UUID.randomUUID(),h.handoverId(),f.now).transferredTaskIds());
  assertEquals(third.actorId().toString(),f.tasks(head).get(head,others).get("assignedTo"));
  // an empty list is the sender's choice
  var none=f.handovers(sender).submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),List.of(),f.now);
  assertEquals(List.of(),f.handovers(receiver).get(receiver,none.handoverId()).get("outstandingTaskIds"));
 }
}
