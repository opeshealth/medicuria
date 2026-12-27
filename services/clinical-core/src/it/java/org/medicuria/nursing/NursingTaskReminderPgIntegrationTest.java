package org.medicuria.nursing;

import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/**
 * V613/R613 and V614/R614 on a REAL PostgreSQL 18.6 as the restricted runtime role, synthetic data only: a doctor gives a task to a colleague, the
 * reminder sweep reminds the assignee once (ledger, audit and outbox in one transaction, set once, honours the facility lead-time setting), the lead
 * time is a versioned setting only an administrator changes, and the own-activity read shows the caller's own actions and never another person's.
 */
final class NursingTaskReminderPgIntegrationTest {
 private static void ready(){org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static final Set<String> DOCTOR=Set.of("bed:read","nursing_task:read","nursing_task:create","nursing_task:assign","nursing_task:perform");
 private static final Set<String> SWEEPER=Set.of(NursingTaskReminders.SWEEP);
 private static final Set<String> ADMIN=Set.of(NursingTaskReminders.CHANGE);
 private static NursingTaskReminders reminders(NursingFixture f,org.medicuria.security.TrustedAccessContext a){return new NursingTaskReminders(f.scoped(a)::open,NursingFixture.AUTH);}

 @Test void theAssigneeIsRemindedOnceWhenTheLeadTimeIsReached()throws Exception{
  ready();var f=new NursingFixture();var st=f.admitted();var doctor=f.who(DOCTOR);var colleague=f.who(DOCTOR);var sweeper=f.who(SWEEPER);
  f.shifts.put(colleague.actorId());f.activate("REM-1",60,false,false,null);
  var soon=f.tasks(doctor).create(doctor,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("REM-1"),"synthetic soon","ROUTINE",f.now.plusSeconds(600),null,null,colleague.actorId()),f.now);
  var later=f.tasks(doctor).create(doctor,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("REM-1"),"synthetic later","ROUTINE",f.now.plusSeconds(7200),null,null,colleague.actorId()),f.now);
  // the doctor follows what they gave; the colleague sees it as theirs
  assertEquals(2,((List<?>)f.tasks(doctor).assignedByMe(doctor,null,50).get("tasks")).size());
  assertEquals(2,((List<?>)f.tasks(colleague).worklist(colleague,"open",null,null,colleague.actorId(),null,50).get("tasks")).size());
  // default lead 15 minutes: only the task due in 10 minutes is reminded
  assertEquals(15,reminders(f,sweeper).settings(sweeper).get("leadMinutes"));
  assertEquals(List.of(soon.taskId()),reminders(f,sweeper).remindDue(sweeper,50,f.now));
  assertEquals(List.of(),reminders(f,sweeper).remindDue(sweeper,50,f.now),"a reminder is sent once");
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_task_events WHERE task_id=? AND event_type='REMINDED' AND target_actor_id=?",soon.taskId(),colleague.actorId()));
  assertEquals(1L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='nursing_task.reminder_due' AND payload->>'recipientId'=?",soon.taskId(),colleague.actorId().toString()));
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_audit_chain WHERE aggregate_id=? AND operation='nursing_task.reminder_due'",soon.taskId()));
  assertEquals(0L,f.count("SELECT count(*) FROM clinical_outbox WHERE event_type='nursing_task.reminder_due' AND payload::text ILIKE '%synthetic%'"),"the event is PHI-free");
  // the administrator widens the lead time to 3 hours: the later task is reminded on the next sweep
  var admin=f.who(ADMIN);UUID cmd=UUID.randomUUID();
  refused("permission_denied",()->reminders(f,doctor).change(doctor,UUID.randomUUID(),0L,180,"WARD_PRACTICE",f.now));
  refused("invalid_settings",()->reminders(f,admin).change(admin,UUID.randomUUID(),0L,0,"WARD_PRACTICE",f.now));
  assertEquals(1L,reminders(f,admin).change(admin,cmd,0L,180,"WARD_PRACTICE",f.now).version());
  assertTrue(reminders(f,admin).change(admin,cmd,0L,180,"WARD_PRACTICE",f.now).replayed(),"a retry after a lost answer is a replay");
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_audit_chain WHERE command_id=? AND actor_id=? AND operation='nursing_task.reminder_settings_changed'",cmd,admin.actorId()),"one audit row, none for the retry");
  refused("version_conflict",()->reminders(f,admin).change(admin,UUID.randomUUID(),0L,30,"WARD_PRACTICE",f.now));
  assertEquals(List.of(later.taskId()),reminders(f,sweeper).remindDue(sweeper,50,f.now));
  // nobody without the sweep right runs it; the database keeps the reminder set once and the settings append-only
  refused("permission_denied",()->reminders(f,doctor).remindDue(doctor,50,f.now));
  var e=assertThrows(java.sql.SQLException.class,()->f.execAdmin("UPDATE nursing_tasks SET reminded_at=NULL,version=version+1 WHERE task_id=?",soon.taskId()));
  assertEquals("23514",e.getSQLState());
  var e2=assertThrows(java.sql.SQLException.class,()->f.execAdmin("UPDATE nursing_task_reminder_settings SET lead_minutes=5"));
  assertEquals("23514",e2.getSQLState());
 }

 /** The people a task's escalation names. */
 private static Set<String> told(NursingFixture f,UUID task)throws Exception{
  String all=f.str("SELECT string_agg(x,',') FROM clinical_outbox o,jsonb_array_elements_text(o.payload->'recipientIds') x WHERE o.aggregate_id=? AND o.event_type='nursing_task.escalation_required'",task);
  return all==null?Set.of():Set.of(all.split(","));
 }
 @Test void theTimerTellsTheHeadNurseOnDutyOrElseTheWardAndTheGiverOnce()throws Exception{
  ready();var f=new NursingFixture();var st=f.admitted();var giver=f.who(DOCTOR);var nurse=f.who(DOCTOR);
  var head=f.who(Set.of("bed:read",org.medicuria.facility.NurseShiftAssignmentJdbc.MANAGE));
  var timer=f.who(Set.of(NursingTaskReminders.SWEEP,"nursing_task:escalate"));
  f.activate("ESC-1",0,true,false,0);
  var plan=new org.medicuria.facility.NurseShiftAssignmentJdbc(f.scoped(head));
  plan.assign(head,st.ward(),new org.medicuria.facility.NurseShiftAssignmentJdbc.Assign(UUID.randomUUID(),nurse.actorId(),null,f.now.minusSeconds(3600),f.now.plusSeconds(3600)),f.now);
  java.util.function.Supplier<UUID> late=()->f.tasks(giver).create(giver,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("ESC-1"),"synthetic late","ROUTINE",f.now.minusSeconds(120),null,null,null),f.now).taskId();
  java.util.function.Supplier<List<UUID>> round=()->NursingReminderSweepWorker.round(timer,f.scoped(timer),f.shifts,NursingFixture.AUTH,java.time.Clock.systemUTC());
  // the head nurse is at home: the nurse of the ward and the doctor who gave the task
  UUID first=late.get();
  assertEquals(List.of(first),round.get());assertEquals(List.of(),round.get(),"once, not every minute");
  assertEquals(Set.of(nurse.actorId().toString(),giver.actorId().toString()),told(f,first));
  // the roster cannot be read: nobody is left out
  f.shifts.stale=true;UUID second=late.get();assertEquals(List.of(second),round.get());
  assertEquals(Set.of(nurse.actorId().toString(),giver.actorId().toString()),told(f,second));
  // the head nurse is on duty: only they are told
  f.shifts.stale=false;f.shifts.put(head.actorId());UUID third=late.get();assertEquals(List.of(third),round.get());
  assertEquals(Set.of(head.actorId().toString()),told(f,third));
  assertEquals(3L,f.count("SELECT count(*) FROM clinical_outbox WHERE event_type='nursing_task.escalation_required' AND tenant_id=?",f.tenant));
 }

 @Test void ownActivityShowsOnlyTheCallersOwnActions()throws Exception{
  ready();var f=new NursingFixture();var st=f.admitted();var doctor=f.who(DOCTOR);var other=f.who(DOCTOR);
  f.shifts.put(other.actorId());f.activate("ACT-1",60,false,false,null);
  var t=f.tasks(doctor).create(doctor,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("ACT-1"),"synthetic","ROUTINE",f.now.plusSeconds(600),null,null,other.actorId()),f.now);
  @SuppressWarnings("unchecked") var mine=(List<Map<String,Object>>)new org.medicuria.audit.OwnActivityJdbc(f.scoped(doctor)::open).mine(doctor,null,50).get("items");
  assertFalse(mine.isEmpty());
  assertTrue(mine.stream().anyMatch(m->t.taskId().toString().equals(m.get("recordId"))&&st.patient().toString().equals(m.get("patientId"))&&"nursing_task.created".equals(m.get("operation"))));
  @SuppressWarnings("unchecked") var theirs=(List<Map<String,Object>>)new org.medicuria.audit.OwnActivityJdbc(f.scoped(other)::open).mine(other,null,50).get("items");
  assertTrue(theirs.isEmpty(),"another person's trail is never read");
  var elsewhere=f.who(f.tenant,f.fac2,DOCTOR);
  assertTrue(((List<?>)new org.medicuria.audit.OwnActivityJdbc(f.scoped(elsewhere)::open).mine(elsewhere,null,50).get("items")).isEmpty());
  assertThrows(IllegalArgumentException.class,()->new org.medicuria.audit.OwnActivityJdbc(f.scoped(doctor)::open).mine(doctor,null,0));
 }
}
