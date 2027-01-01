package org.medicuria.nursing;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.NurseShiftAssignmentJdbc;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/**
 * V1642 + R1642: a handover to the next shift of a ward, on a REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic data only.
 * One nurse of the ward takes it, never its sender; the others read who took it; the database keeps exactly one receiver and stamps the time
 * by which somebody should have taken it; after that time the head nurse is told once.
 */
final class NursingHandoverToWardPgIntegrationTest {
 private static NursingFixture fixture()throws SQLException{org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));return new NursingFixture();}
 private static NursingHandoverJdbc.Sbar sbar(){return new NursingHandoverJdbc.Sbar("synthetic situation","synthetic background","synthetic assessment","synthetic recommendation");}
 private static NursingHandoverJdbc.Result give(NursingFixture f,TrustedAccessContext sender,NursingFixture.Stay st,UUID command){
  return f.handovers(sender).submitToWard(sender,command,st.encounter(),st.patient(),st.ward(),sbar(),null,null,NursingHandoverJdbc.Envelope.NONE,f.now);
 }
 /** The ward manager plans a shift on the ward that runs now. */
 private static TrustedAccessContext planned(NursingFixture f,UUID ward,TrustedAccessContext nurse){
  var manager=f.who(Set.of("bed:read",NurseShiftAssignmentJdbc.MANAGE));
  new NurseShiftAssignmentJdbc(f.scoped(manager)).assign(manager,ward,new NurseShiftAssignmentJdbc.Assign(UUID.randomUUID(),nurse.actorId(),null,f.now.minusSeconds(600),f.now.plusSeconds(3600)),f.now);
  return manager;
 }

 @Test void oneNurseOfTheWardTakesItAndTheOthersReadWhoTookIt()throws Exception{
  var f=fixture();var st=f.admitted();var sender=f.who();var first=f.who();var second=f.who();var elsewhere=f.who();
  for(var n:List.of(sender,first,second,elsewhere))f.shifts.put(n.actorId());
  planned(f,st.ward(),first);planned(f,st.ward(),second);
  UUID cmd=UUID.randomUUID();var h=give(f,sender,st,cmd);
  assertEquals("SUBMITTED",h.status());assertTrue(give(f,sender,st,cmd).replayed());
  // the same command for a named nurse is another handover
  refused("command_id_reused",()->f.handovers(sender).submit(sender,cmd,st.encounter(),st.patient(),first.actorId(),sbar(),null,f.now));
  var row=f.handovers(sender).get(sender,h.handoverId());
  assertNull(row.get("receiverId"));assertEquals(st.ward().toString(),row.get("receiverWardId"));assertNotNull(row.get("acceptDueAt"));assertEquals(Boolean.FALSE,row.get("late"));assertNull(row.get("acceptedBy"));
  // at the top of the list of both nurses of the ward; not for a nurse of another ward, and never for its sender
  assertEquals(Boolean.TRUE,f.handovers(first).inbox(first,f.now).get(0).get("forMyWard"));
  assertEquals(1,f.handovers(second).inbox(second,f.now).size());
  assertEquals(0,f.handovers(elsewhere).inbox(elsewhere,f.now).size());
  assertEquals(0,f.handovers(sender).inbox(sender,f.now).size());
  refused("maker_checker_violation",()->f.handovers(sender).acknowledge(sender,UUID.randomUUID(),h.handoverId(),f.now));
  refused("not_on_ward_shift",()->f.handovers(elsewhere).acknowledge(elsewhere,UUID.randomUUID(),h.handoverId(),f.now));
  refused("not_designated_receiver",()->f.handovers(first).reject(first,UUID.randomUUID(),h.handoverId(),"INCOMPLETE_INFORMATION",f.now));
  UUID ack=UUID.randomUUID();
  assertEquals("ACKNOWLEDGED",f.handovers(first).acknowledge(first,ack,h.handoverId(),f.now).status());
  assertTrue(f.handovers(first).acknowledge(first,ack,h.handoverId(),f.now).replayed());
  refused("already_decided",()->f.handovers(second).acknowledge(second,UUID.randomUUID(),h.handoverId(),f.now));
  // the giving nurse and the other nurse of the ward read who took it
  var taken=f.handovers(sender).get(sender,h.handoverId());
  assertEquals(first.actorId().toString(),taken.get("acceptedBy"));assertNotNull(taken.get("acceptedAt"));assertEquals(Boolean.TRUE,taken.get("complete"));
  assertEquals(first.actorId().toString(),f.handovers(second).listScoped(second,"toWard",st.ward(),null,null,50).get(0).get("acceptedBy"));
  assertEquals(0,f.handovers(second).inbox(second,f.now).size());
  refused("filter_required",()->f.handovers(second).listScoped(second,"toWard",null,null,null,50));
 }

 @Test void aWardWithoutAShiftPlanKeepsNobodyOutAndAPatientOfAnotherWardIsRefused()throws Exception{
  var f=fixture();var st=f.admitted();var other=f.admitted();var sender=f.who();var next=f.who();
  f.shifts.put(sender.actorId());f.shifts.put(next.actorId());
  refused("invalid_ward",()->f.handovers(sender).submitToWard(sender,UUID.randomUUID(),st.encounter(),st.patient(),other.ward(),sbar(),null,null,NursingHandoverJdbc.Envelope.NONE,f.now));
  var h=give(f,sender,st,UUID.randomUUID());
  assertEquals(1,f.handovers(next).inbox(next,f.now).size());
  assertEquals("ACKNOWLEDGED",f.handovers(next).acknowledge(next,UUID.randomUUID(),h.handoverId(),f.now).status());
 }

 @Test void theDatabaseKeepsOneReceiverTheTimeAndTheOtherPerson()throws Exception{
  var f=fixture();var st=f.admitted();var sender=f.who();f.shifts.put(sender.actorId());
  var h=give(f,sender,st,UUID.randomUUID());
  // both receivers, or none, are refused; the time is the database's and never changes; the sender never accepts
  for(String sql:List.of("UPDATE nursing_handovers SET receiver_id=gen_random_uuid() WHERE handover_id=?","UPDATE nursing_handovers SET receiver_ward_id=NULL WHERE handover_id=?",
    "UPDATE nursing_handovers SET accept_due_at=accept_due_at+interval '1 day' WHERE handover_id=?",
    "UPDATE nursing_handovers SET status='ACKNOWLEDGED',decision_command_id=gen_random_uuid(),decided_by=sender_id,decided_at=now(),decision_authorization_ref='SYNTHETIC-TEST' WHERE handover_id=?",
    "UPDATE nursing_handovers SET status='REJECTED',decision_command_id=gen_random_uuid(),decided_by=gen_random_uuid(),decided_at=now(),decision_reason_code='INCOMPLETE_INFORMATION',decision_authorization_ref='SYNTHETIC-TEST' WHERE handover_id=?"))
   try(Connection c=NursingFixture.admin();PreparedStatement p=c.prepareStatement(sql)){p.setObject(1,h.handoverId());assertEquals("23514",assertThrows(SQLException.class,p::executeUpdate).getSQLState(),sql);}
  // default 60 minutes after it was given; the hospital changes it, and only later handovers follow
  assertEquals(3600L,f.count("SELECT extract(epoch FROM accept_due_at-submitted_at)::bigint FROM nursing_handovers WHERE handover_id=?",h.handoverId()));
  var admin=f.who(Set.of("clinical:workflow_rules"));
  var view=f.handovers(admin).settingsView(admin);assertEquals(60,view.get("wardUnacceptedMinutes"));
  refused("invalid_handover",()->f.handovers(admin).changeSettings(admin,UUID.randomUUID(),0,null,4,"HOSPITAL_POLICY",f.now));
  var changed=f.handovers(admin).changeSettings(admin,UUID.randomUUID(),0,null,20,"HOSPITAL_POLICY",f.now);
  assertEquals(20,changed.get("wardUnacceptedMinutes"));assertEquals(view.get("unacceptedEscalationHours"),changed.get("unacceptedEscalationHours"));
  var st2=f.admitted();var h2=give(f,sender,st2,UUID.randomUUID());
  assertEquals(1200L,f.count("SELECT extract(epoch FROM accept_due_at-submitted_at)::bigint FROM nursing_handovers WHERE handover_id=?",h2.handoverId()));
  assertEquals(3600L,f.count("SELECT extract(epoch FROM accept_due_at-submitted_at)::bigint FROM nursing_handovers WHERE handover_id=?",h.handoverId()));
 }

 @Test void aHandoverNobodyTookInTimeIsToldToTheHeadNurseOnce()throws Exception{
  var f=fixture();var st=f.admitted();var sender=f.who();var nurse=f.who();f.shifts.put(sender.actorId());f.shifts.put(nurse.actorId());
  var manager=planned(f,st.ward(),nurse);f.shifts.put(manager.actorId());
  // given two hours ago: the database's clock is past the stamped time
  Instant then=f.now.minusSeconds(7200);
  var h=f.handovers(sender).submitToWard(sender,UUID.randomUUID(),st.encounter(),st.patient(),st.ward(),sbar(),null,null,NursingHandoverJdbc.Envelope.NONE,then);
  assertEquals(Boolean.TRUE,f.handovers(nurse).inbox(nurse,f.now).get(0).get("late"));
  var sweep=f.who(Set.of("nursing_task:escalate"));
  var reader=f.who(Set.of("nursing_handover:read"));
  refused("permission_denied",()->f.handovers(reader).flagLate(reader,50,f.now));
  assertEquals(List.of(h.handoverId()),f.handovers(sweep).flagLate(sweep,50,f.now));
  assertEquals(List.of(),f.handovers(sweep).flagLate(sweep,50,f.now),"told once");
  assertEquals("[\""+manager.actorId()+"\"]",f.str("SELECT told::text FROM nursing_handover_late_flags WHERE handover_id=?",h.handoverId()));
  assertEquals(1L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='nursing_handover.late'",h.handoverId()));
  // still hers to take, and no longer late once taken
  assertEquals("ACKNOWLEDGED",f.handovers(nurse).acknowledge(nurse,UUID.randomUUID(),h.handoverId(),f.now).status());
  assertEquals(Boolean.FALSE,f.handovers(sender).get(sender,h.handoverId()).get("late"));
 }
}
