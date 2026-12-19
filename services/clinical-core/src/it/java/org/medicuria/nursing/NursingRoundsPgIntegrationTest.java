package org.medicuria.nursing;

import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/**
 * V600-V602 (+ R600-R602) on a REAL PostgreSQL 18.6 as the restricted runtime role, synthetic data only: a task repeated
 * every 4 hours, a round skipped with a reason (the next round still comes), the list of every round with who did it,
 * comments now accepted by the ledger, the effect check refused for an unknown dose, and the nurse death report with
 * its outbox event and audit row, idempotent by command id.
 */
final class NursingRoundsPgIntegrationTest {
 private static void ready(){org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static NursingFixture fixture()throws java.sql.SQLException{ready();return new NursingFixture();}
 private static final Set<String> HEAD=Set.of("bed:read","nursing_task:read","nursing_task:create","nursing_task:assign");
 private static final Set<String> NURSE=Set.of("bed:read","nursing_task:read","nursing_task:perform","medication:administer","medication:read");

 @Test void roundsEveryFourHoursCanBeSkippedAndAreAllListed()throws Exception{
  var f=fixture();var st=f.admitted();var head=f.who(HEAD);var nurse=f.who(NURSE);f.shifts.put(nurse.actorId());
  f.activate("RND-1",60,false,false,null);
  var in=new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("RND-1"),"synthetic round","ROUTINE",f.now.plusSeconds(600),null,null,nurse.actorId(),"EVERY_4H",3);
  var first=f.tasks(head).create(head,UUID.randomUUID(),in,f.now);
  assertEquals("ASSIGNED",first.status());
  refused("invalid_task",()->f.tasks(head).create(head,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("RND-1"),"synthetic","ROUTINE",f.now.plusSeconds(600),null,null,nurse.actorId(),"HOURLY",3),f.now));
  // round 1 done
  f.tasks(nurse).perform(nurse,UUID.randomUUID(),first.taskId(),first.version(),null,f.now);
  @SuppressWarnings("unchecked") var r1=(List<Map<String,Object>>)f.tasks(nurse).rounds(nurse,first.taskId()).get("rounds");
  assertEquals(2,r1.size());assertEquals("PERFORMED",r1.get(0).get("status"));assertEquals(nurse.actorId().toString(),r1.get(0).get("doneBy"));
  UUID second=UUID.fromString((String)r1.get(1).get("taskId"));
  assertEquals(java.time.Duration.ofHours(4),java.time.Duration.between(java.time.Instant.parse((String)r1.get(0).get("dueAt")),java.time.Instant.parse((String)r1.get(1).get("dueAt"))));
  // comments are accepted by the ledger CHECK (V600)
  f.tasks(nurse).addComment(nurse,UUID.randomUUID(),second,"synthetic comment",f.now);
  // round 2 skipped with a reason; replay is harmless; round 3 still comes
  long v=((Number)f.tasks(nurse).get(nurse,second).get("version")).longValue();
  UUID skip=UUID.randomUUID();
  assertEquals("NOT_DONE",f.tasks(nurse).skipRound(nurse,skip,second,v,"PATIENT_ASLEEP","synthetic note",f.now).status());
  assertTrue(f.tasks(nurse).skipRound(nurse,skip,second,v,"PATIENT_ASLEEP","synthetic note",f.now).replayed());
  @SuppressWarnings("unchecked") var r2=(List<Map<String,Object>>)f.tasks(nurse).rounds(nurse,second).get("rounds");
  assertEquals(3,r2.size());assertEquals(Boolean.TRUE,r2.get(1).get("skipped"));assertEquals("PATIENT_ASLEEP",r2.get(1).get("reasonCode"));assertEquals(Boolean.FALSE,r2.get(0).get("skipped"));
  assertEquals(1L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='nursing_task.round_skipped'",second));
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_audit_chain WHERE aggregate_id=? AND operation='nursing_task.round_skipped'",second));
  // a one-off task cannot skip a round; another nurse cannot skip someone else's round
  var once=f.tasks(head).create(head,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("RND-1"),"synthetic once","ROUTINE",f.now.plusSeconds(600),null,null,nurse.actorId()),f.now);
  refused("not_repeating",()->f.tasks(nurse).skipRound(nurse,UUID.randomUUID(),once.taskId(),once.version(),"PATIENT_ASLEEP",null,f.now));
  var other=f.who(NURSE);f.shifts.put(other.actorId());
  UUID third=UUID.fromString((String)r2.get(2).get("taskId"));long v3=((Number)f.tasks(nurse).get(nurse,third).get("version")).longValue();
  refused("not_assignee",()->f.tasks(other).skipRound(other,UUID.randomUUID(),third,v3,"PATIENT_ASLEEP",null,f.now));
 }

 @Test void effectCheckNeedsARealAdministeredDose()throws Exception{
  var f=fixture();var nurse=f.who(NURSE);
  var svc=new DoseEffectCheckJdbc(f.scoped(nurse)::open,NursingFixture.AUTH);
  refused("not_found",()->svc.record(nurse,UUID.randomUUID(),UUID.randomUUID(),"HELPED",null,f.now));
  refused("permission_denied",()->new DoseEffectCheckJdbc(f.scoped(f.who(Set.of("nursing_task:read")))::open,NursingFixture.AUTH).record(f.who(Set.of("nursing_task:read")),UUID.randomUUID(),UUID.randomUUID(),"HELPED",null,f.now));
  @SuppressWarnings("unchecked") var none=(List<Object>)svc.list(nurse,UUID.randomUUID()).get("items");
  assertTrue(none.isEmpty());
 }

 @Test void aNurseReportsADeathToTheDoctorOnce()throws Exception{
  var f=fixture();var st=f.admitted();var nurse=f.who(NURSE);
  var svc=new NurseDeathReportJdbc(f.scoped(nurse)::open,NursingFixture.AUTH);
  UUID cmd=UUID.randomUUID();
  var in=new NurseDeathReportJdbc.Report(st.patient(),f.now.minusSeconds(300),"synthetic observations","Synthetic colleague");
  var r=svc.report(nurse,cmd,in,f.now);
  assertFalse(r.replayed());assertTrue(svc.report(nurse,cmd,in,f.now).replayed());
  refused("command_id_reused",()->svc.report(nurse,cmd,new NurseDeathReportJdbc.Report(st.patient(),f.now.minusSeconds(300),"other synthetic","Synthetic colleague"),f.now));
  assertEquals(1L,f.count("SELECT count(*) FROM nurse_death_reports WHERE report_id=?",r.reportId()));
  assertEquals(1L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='nursing_death.reported'",r.reportId()));
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_audit_chain WHERE aggregate_id=? AND operation='nursing_death.reported'",r.reportId()));
  // append-only, even for the owner
  assertThrows(java.sql.SQLException.class,()->f.execAdmin("UPDATE nurse_death_reports SET observations='x' WHERE report_id=?",r.reportId()));
 }
}
