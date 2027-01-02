package org.medicuria.nursing;

import java.sql.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/** M10 SBAR handover with receiver acknowledgement (V083 + R083) on a REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic data only. */
final class NursingHandoverPgIntegrationTest {
 private static void ready(){org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static NursingFixture fixture()throws java.sql.SQLException{ready();return new NursingFixture();}
 private static NursingHandoverJdbc.Sbar sbar(){return new NursingHandoverJdbc.Sbar("synthetic situation","synthetic background","synthetic assessment","synthetic recommendation");}

 @Test void aHandoverIsCompleteOnlyAfterTheDesignatedReceiverAcknowledges()throws Exception{
  var f=fixture();var st=f.admitted();var sender=f.who();var receiver=f.who();var third=f.who();
  f.shifts.put(sender.actorId());f.shifts.put(receiver.actorId());f.shifts.put(third.actorId());
  f.activate("HO-1",60,false,false,null);var t=f.tasks(sender).create(sender,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("HO-1"),"synthetic","ROUTINE",f.now.plusSeconds(600)),f.now);
  var hs=f.handovers(sender);UUID cmd=UUID.randomUUID();
  var h=hs.submit(sender,cmd,st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(t.taskId()),f.now);
  assertEquals("SUBMITTED",h.status());assertFalse(h.replayed());
  assertTrue(hs.submit(sender,cmd,st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(t.taskId()),f.now).replayed());
  refused("command_id_reused",()->hs.submit(sender,cmd,st.encounter(),st.patient(),receiver.actorId(),new NursingHandoverJdbc.Sbar("other","b","a","r"),List.of(t.taskId()),f.now));
  refused("handover_open_exists",()->hs.submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now));
  assertEquals(Boolean.FALSE,hs.get(sender,h.handoverId()).get("complete"),"not complete before acknowledgement");
  assertEquals(1,f.handovers(receiver).inbox(receiver).size());assertEquals(0,f.handovers(third).inbox(third).size());
  // maker-checker: the sender can never acknowledge; nobody but the designated receiver can
  refused("maker_checker_violation",()->hs.acknowledge(sender,UUID.randomUUID(),h.handoverId(),f.now));
  refused("not_designated_receiver",()->f.handovers(third).acknowledge(third,UUID.randomUUID(),h.handoverId(),f.now));
  var noRole=f.who(Set.of("nursing_handover:read"));
  refused("permission_denied",()->f.handovers(noRole).acknowledge(noRole,UUID.randomUUID(),h.handoverId(),f.now));
  UUID ack=UUID.randomUUID();var rs=f.handovers(receiver);var done=rs.acknowledge(receiver,ack,h.handoverId(),f.now);
  assertEquals("ACKNOWLEDGED",done.status());assertTrue(rs.acknowledge(receiver,ack,h.handoverId(),f.now).replayed());
  refused("already_decided",()->rs.acknowledge(receiver,UUID.randomUUID(),h.handoverId(),f.now));
  refused("already_decided",()->hs.withdraw(sender,UUID.randomUUID(),h.handoverId(),"TOO_LATE",f.now));
  refused("command_id_reused",()->rs.reject(receiver,ack,h.handoverId(),"WRONG_KIND",f.now));
  var got=rs.get(receiver,h.handoverId());assertEquals(Boolean.TRUE,got.get("complete"));assertEquals(receiver.actorId().toString(),got.get("decidedBy"));assertEquals(List.of(t.taskId().toString()),got.get("outstandingTaskIds"));
  assertNotNull(f.str("SELECT decision_shift_id::text FROM nursing_handovers WHERE handover_id=?",h.handoverId()));
  assertEquals(NursingFixture.AUTH,f.str("SELECT decision_authorization_ref FROM nursing_handovers WHERE handover_id=?",h.handoverId()));
  assertEquals(2L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type IN ('nursing_handover.submitted','nursing_handover.acknowledged')",h.handoverId()));
  // a new handover is possible once the previous one is decided; rejection and withdrawal are explicit, reasoned
  var h2=hs.submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now);
  refused("invalid_reason",()->rs.reject(receiver,UUID.randomUUID(),h2.handoverId(),"nope",f.now));
  assertEquals("REJECTED",rs.reject(receiver,UUID.randomUUID(),h2.handoverId(),"INCOMPLETE_INFORMATION",f.now).status());
  var h3=hs.submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now);
  assertEquals("WITHDRAWN",hs.withdraw(sender,UUID.randomUUID(),h3.handoverId(),"WRONG_RECEIVER",f.now).status());
  assertEquals(3,hs.forEncounter(sender,st.encounter()).size());
 }

 /** V1500: nobody waits for a sender and a receiver who have gone home. A colleague withdraws the handover with a reason and hands the patient over again. */
 @Test void aColleagueWithdrawsAnOpenHandoverAndHandsThePatientOver()throws Exception{
  var f=fixture();var st=f.admitted();var sender=f.who();var receiver=f.who();var colleague=f.who();
  f.shifts.put(sender.actorId());f.shifts.put(receiver.actorId());f.shifts.put(colleague.actorId());
  var h=f.handovers(sender).submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now);
  var cs=f.handovers(colleague);
  refused("handover_open_exists",()->cs.submit(colleague,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now));
  refused("not_designated_receiver",()->cs.acknowledge(colleague,UUID.randomUUID(),h.handoverId(),f.now));
  var reader=f.who(Set.of("nursing_handover:read"));
  refused("permission_denied",()->f.handovers(reader).withdraw(reader,UUID.randomUUID(),h.handoverId(),"HANDOVER_SUPERSEDED",f.now));
  // the hospital that wants the sender only: refused by the service, and by the database for a caller that does not ask the rule
  f.handoverWithdrawnByColleague(false);
  refused("not_sender",()->cs.withdraw(colleague,UUID.randomUUID(),h.handoverId(),"HANDOVER_SUPERSEDED",f.now));
  try(Connection c=NursingFixture.admin();PreparedStatement p=c.prepareStatement("UPDATE nursing_handovers SET status='WITHDRAWN',decision_command_id=gen_random_uuid(),decided_by=?,decided_at=now(),decision_reason_code='HANDOVER_SUPERSEDED',decision_authorization_ref='SYNTHETIC-TEST' WHERE handover_id=?")){
   p.setObject(1,colleague.actorId());p.setObject(2,h.handoverId());
   assertEquals("23514",assertThrows(SQLException.class,p::executeUpdate).getSQLState());
  }
  f.handoverWithdrawnByColleague(true);
  UUID cmd=UUID.randomUUID();
  assertEquals("WITHDRAWN",cs.withdraw(colleague,cmd,h.handoverId(),"HANDOVER_SUPERSEDED",f.now).status());
  assertTrue(cs.withdraw(colleague,cmd,h.handoverId(),"HANDOVER_SUPERSEDED",f.now).replayed());
  var kept=cs.get(colleague,h.handoverId());assertEquals(colleague.actorId().toString(),kept.get("decidedBy"));assertEquals("HANDOVER_SUPERSEDED",kept.get("decisionReasonCode"));assertEquals(sender.actorId().toString(),kept.get("senderId"));
  assertEquals(1L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='nursing_handover.withdrawn'",h.handoverId()));
  assertEquals("SUBMITTED",cs.submit(colleague,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now).status());
 }

 /** Without a list the doses nobody recorded go with the handover, of one patient and of a whole ward; a list, even an empty one, is kept as sent. */
 @Test void theDosesStillToBeGivenGoWithTheHandover()throws Exception{
  var f=fixture();var st=f.admitted();var sender=f.who();var receiver=f.who();f.shifts.put(sender.actorId());f.shifts.put(receiver.actorId());
  UUID order=UUID.randomUUID(),soon=UUID.randomUUID(),later=UUID.randomUUID(),stoppedOrder=UUID.randomUUID(),stopped=UUID.randomUUID();
  try(Connection c=NursingFixture.admin()){try(Statement s=c.createStatement()){s.execute("SET session_replication_role=replica");}
   for(var o:List.of(order,stoppedOrder))try(PreparedStatement s=c.prepareStatement("INSERT INTO medication_orders(tenant_id,facility_id,order_id,patient_id,encounter_id,prescriber_id,current_version,status,created_at,updated_at) VALUES(?,?,?,?,?,?,1,?,now(),now())")){
    s.setObject(1,f.tenant);s.setObject(2,f.fac);s.setObject(3,o);s.setObject(4,st.patient());s.setObject(5,st.encounter());s.setObject(6,UUID.randomUUID());s.setString(7,o==order?"AUTHORIZED":"DISCONTINUED");s.executeUpdate();}
   for(var d:List.of(List.of(later,order,8),List.of(soon,order,2),List.of(stopped,stoppedOrder,1)))try(PreparedStatement s=c.prepareStatement("INSERT INTO medication_order_doses(tenant_id,facility_id,dose_id,order_id,order_version,patient_id,scheduled_at,command_id,issued_by,issued_at,authorization_ref) VALUES(?,?,?,?,1,?,now()+make_interval(hours=>?),?,?,now(),?)")){
    s.setObject(1,f.tenant);s.setObject(2,f.fac);s.setObject(3,d.get(0));s.setObject(4,d.get(1));s.setObject(5,st.patient());s.setObject(6,d.get(2));s.setObject(7,UUID.randomUUID());s.setObject(8,UUID.randomUUID());s.setString(9,NursingFixture.AUTH);s.executeUpdate();}}
  var hs=f.handovers(sender);var open=List.of(soon.toString(),later.toString()).stream().sorted().toList();UUID cmd=UUID.randomUUID();
  var h=hs.submit(sender,cmd,st.encounter(),st.patient(),receiver.actorId(),sbar(),null,null,f.now);
  assertEquals(open,hs.get(sender,h.handoverId()).get("dueDoseIds"));
  assertTrue(hs.submit(sender,cmd,st.encounter(),st.patient(),receiver.actorId(),sbar(),null,null,f.now).replayed(),"a retry makes no second handover");
  hs.withdraw(sender,UUID.randomUUID(),h.handoverId(),"WRONG_RECEIVER",f.now);
  var none=hs.submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),List.of(),f.now);
  assertEquals(List.of(),hs.get(sender,none.handoverId()).get("dueDoseIds"));hs.withdraw(sender,UUID.randomUUID(),none.handoverId(),"WRONG_RECEIVER",f.now);
  hs.submitWard(sender,UUID.randomUUID(),st.ward(),receiver.actorId(),null,null,sbar(),null,List.of(),null,List.of(),List.of(),f.now);
  assertEquals(open,f.handovers(receiver).inbox(receiver).getFirst().get("dueDoseIds"),"the ward handover names them too");
 }

 private static NursingHandoverJdbc.WardPatient wardWords(UUID encounter,UUID patient){
  return new NursingHandoverJdbc.WardPatient(encounter,patient,null,"synthetic words",null,null,"synthetic next step",null,null,null);
 }
 /** A whole ward: one press hands over every patient who is not waiting already, and one press of the receiver accepts them all, with each one's tasks. */
 @Test void aWardOfSeveralPatientsIsHandedOverAndAccepted()throws Exception{
  var f=fixture();var st=f.admitted();var st2=f.admittedTo(st.ward());var waiting=f.admittedTo(st.ward());
  var sender=f.who();var receiver=f.who();f.shifts.put(sender.actorId());f.shifts.put(receiver.actorId());
  var hs=f.handovers(sender);var rs=f.handovers(receiver);f.activate("HO-W",60,false,false,null);
  List<UUID> tasks=new ArrayList<>();
  for(var s:List.of(st,st2))tasks.add(f.tasks(sender).create(sender,UUID.randomUUID(),new NursingTaskJdbc.Create(s.encounter(),s.patient(),null,f.cat("HO-W"),"synthetic","ROUTINE",f.now.plusSeconds(600)),f.now).taskId());
  for(UUID t:tasks)f.tasks(sender).assign(sender,UUID.randomUUID(),t,sender.actorId(),1,f.now);
  hs.submit(sender,UUID.randomUUID(),waiting.encounter(),waiting.patient(),receiver.actorId(),sbar(),List.of(),f.now);
  UUID cmd=UUID.randomUUID();
  // The nurse also wrote for the patient who already waits and for one who left the bed meanwhile: both are named with the reason.
  UUID goneStay=UUID.randomUUID(),gone=UUID.randomUUID();
  var wrote=List.of(wardWords(waiting.encounter(),waiting.patient()),wardWords(goneStay,gone));
  var w=hs.submitWard(sender,cmd,st.ward(),receiver.actorId(),null,null,sbar(),null,List.of(),null,List.of(),wrote,f.now);
  var expected=java.util.Set.of(new NursingHandoverJdbc.LeftOut(waiting.encounter(),waiting.patient(),"HANDOVER_OPEN"),new NursingHandoverJdbc.LeftOut(goneStay,gone,"NOT_IN_BED"));
  assertEquals(2,w.leftOut().size());assertEquals(expected,java.util.Set.copyOf(w.leftOut()));
  assertEquals(2,w.patientCount(),"the patient who already waits for the receiver is left out");
  assertEquals(2L,f.count("SELECT count(*) FROM nursing_handovers WHERE ward_batch_id=?",w.batchId()));
  var again=hs.submitWard(sender,cmd,st.ward(),receiver.actorId(),null,null,sbar(),null,List.of(),null,List.of(),wrote,f.now);
  assertEquals(expected,java.util.Set.copyOf(again.leftOut()),"a retry after a lost answer names them too");
  assertTrue(again.replayed());assertEquals(w.batchId(),again.batchId());
  refused("handover_open_exists",()->hs.submitWard(sender,UUID.randomUUID(),st.ward(),receiver.actorId(),null,null,sbar(),null,List.of(),null,List.of(),List.of(),f.now));
  UUID ack=UUID.randomUUID();
  assertEquals("ACKNOWLEDGED",rs.ackWard(receiver,ack,w.batchId(),f.now).status());
  assertTrue(rs.ackWard(receiver,ack,w.batchId(),f.now).replayed());
  refused("already_decided",()->rs.ackWard(receiver,UUID.randomUUID(),w.batchId(),f.now));
  assertEquals(2L,f.count("SELECT count(*) FROM nursing_handovers WHERE ward_batch_id=? AND status='ACKNOWLEDGED'",w.batchId()));
  for(UUID t:tasks)assertEquals(receiver.actorId().toString(),f.str("SELECT assigned_to::text FROM nursing_tasks WHERE task_id=?",t));
  assertEquals(1,rs.inbox(receiver).size(),"the handover sent before stays open");
 }

 /** V1240: without a published shift, or when the roster cannot be read, the handover goes on and says that the shift was not verified. */
 @Test void aHandoverGoesOnWithoutAPublishedShift()throws Exception{
  var f=fixture();var st=f.admitted();var sender=f.who();var receiver=f.who();var hs=f.handovers(sender);var rs=f.handovers(receiver);
  f.shifts.put(sender.actorId());f.activate("HO-3",60,false,false,null);
  var t=f.tasks(sender).create(sender,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("HO-3"),"synthetic","ROUTINE",f.now.plusSeconds(600)),f.now);
  f.shifts.onShift.clear();
  var h=hs.submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(t.taskId()),f.now);
  assertEquals(Boolean.FALSE,hs.get(sender,h.handoverId()).get("senderShiftVerified"));assertNull(hs.get(sender,h.handoverId()).get("receiverShiftVerified"),"nobody has accepted it yet");
  refused("maker_checker_violation",()->hs.acknowledge(sender,UUID.randomUUID(),h.handoverId(),f.now));
  f.shifts.stale=true;
  assertEquals("ACKNOWLEDGED",rs.acknowledge(receiver,UUID.randomUUID(),h.handoverId(),f.now).status());
  assertEquals(Boolean.FALSE,rs.get(receiver,h.handoverId()).get("receiverShiftVerified"));
  assertNull(f.str("SELECT decision_shift_id::text FROM nursing_handovers WHERE handover_id=?",h.handoverId()));
 }

 @Test void validationAndReferenceIntegrity()throws Exception{
  var f=fixture();var st=f.admitted();var st2=f.admitted();var sender=f.who();var receiver=f.who();f.shifts.put(sender.actorId());f.shifts.put(receiver.actorId());
  var hs=f.handovers(sender);
  refused("maker_checker_violation",()->hs.submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),sender.actorId(),sbar(),List.of(),f.now));
  refused("invalid_handover",()->hs.submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),new NursingHandoverJdbc.Sbar(" ","b","a","r"),List.of(),f.now));
  refused("invalid_handover",()->hs.submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),new NursingHandoverJdbc.Sbar("s","b","a","x".repeat(1001)),List.of(),f.now));
  UUID dup=UUID.randomUUID();
  refused("invalid_handover",()->hs.submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(dup,dup),f.now));
  refused("invalid_task_reference",()->hs.submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(UUID.randomUUID()),f.now));
  f.activate("HO-2",60,false,false,null);
  var other=f.tasks(sender).create(sender,UUID.randomUUID(),new NursingTaskJdbc.Create(st2.encounter(),st2.patient(),null,f.cat("HO-2"),"x","ROUTINE",f.now.plusSeconds(60)),f.now);
  refused("invalid_task_reference",()->hs.submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(other.taskId()),f.now));
  refused("encounter_not_in_bed",()->hs.submit(sender,UUID.randomUUID(),UUID.randomUUID(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now));
  var readOnly=f.who(Set.of("nursing_handover:read"));
  refused("permission_denied",()->f.handovers(readOnly).submit(readOnly,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now));
  assertEquals(0L,f.count("SELECT count(*) FROM nursing_handovers WHERE encounter_id=?",st.encounter()),"refusals left nothing behind");
 }

 @Test void idorAcrossFacilitiesAndTenants()throws Exception{
  var f=fixture();var st=f.admitted();var sender=f.who();var receiver=f.who();f.shifts.put(sender.actorId());f.shifts.put(receiver.actorId());
  var h=f.handovers(sender).submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now);
  for(var other:List.of(f.who(f.tenant,f.fac2,NursingFixture.ALL),f.who(f.tenant2,f.fac3,NursingFixture.ALL))){
   f.shifts.put(other.actorId());
   refused("not_found",()->f.handovers(other).get(other,h.handoverId()));
   refused("not_found",()->f.handovers(other).acknowledge(other,UUID.randomUUID(),h.handoverId(),f.now));
   refused("not_found",()->f.handovers(other).withdraw(other,UUID.randomUUID(),h.handoverId(),"NOT_MINE",f.now));
   assertTrue(f.handovers(other).forEncounter(other,st.encounter()).isEmpty());
  }
  // a copy of the receiver's identity in ANOTHER facility is not the receiver here
  var impostor=new org.medicuria.security.TrustedAccessContext(f.tenant,f.fac2,receiver.actorId(),NursingFixture.ALL,Set.of());
  refused("not_found",()->f.handovers(impostor).acknowledge(impostor,UUID.randomUUID(),h.handoverId(),f.now));
  assertEquals("SUBMITTED",f.str("SELECT status FROM nursing_handovers WHERE handover_id=?",h.handoverId()));
 }

 @Test void acknowledgementRacesAdmitExactlyOneDecision()throws Exception{
  var f=fixture();var st=f.admitted();var sender=f.who();var receiver=f.who();f.shifts.put(sender.actorId());f.shifts.put(receiver.actorId());
  var h=f.handovers(sender).submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now);
  int n=8;var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<String>> fs=new ArrayList<>();
  for(int i=0;i<n;i++){final int k=i;fs.add(pool.submit(()->{go.await();try{
    if(k==0)f.handovers(sender).withdraw(sender,UUID.randomUUID(),h.handoverId(),"RACE_WITHDRAW",f.now);
    else if(k==1)f.handovers(receiver).reject(receiver,UUID.randomUUID(),h.handoverId(),"RACE_REJECT",f.now);
    else f.handovers(receiver).acknowledge(receiver,UUID.randomUUID(),h.handoverId(),f.now);
    return "won";}catch(NursingDb.Refused e){return e.code();}}));}
  go.countDown();int won=0;Set<String> losers=new TreeSet<>();for(var x:fs){String r=x.get(60,TimeUnit.SECONDS);if(r.equals("won"))won++;else losers.add(r);}pool.shutdown();
  assertEquals(1,won,"exactly one decision is recorded");assertEquals(Set.of("already_decided"),losers);
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_handovers WHERE handover_id=? AND status<>'SUBMITTED' AND decision_command_id IS NOT NULL",h.handoverId()));
  assertEquals(1L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND aggregate_revision=2",h.handoverId()),"one decision event only");
  // the same receiver double-clicking with the SAME command id (response lost) is a replay, not an error
  var h2=f.handovers(sender).submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now.plusSeconds(1));
  UUID ack=UUID.randomUUID();var pool2=Executors.newFixedThreadPool(4);var go2=new CountDownLatch(1);List<Future<NursingHandoverJdbc.Result>> rs=new ArrayList<>();
  for(int i=0;i<4;i++)rs.add(pool2.submit(()->{go2.await();return f.handovers(receiver).acknowledge(receiver,ack,h2.handoverId(),f.now);}));
  go2.countDown();int replays=0;for(var x:rs){var r=x.get(60,TimeUnit.SECONDS);assertEquals("ACKNOWLEDGED",r.status());if(r.replayed())replays++;}pool2.shutdown();
  assertEquals(3,replays);
 }

 /** V1385: with the rule off, the sender and the receiver need a published shift; taking back one's own handover never does. */
 @Test void theHospitalMayAskForAPublishedShift()throws Exception{
  var f=fixture();var st=f.admitted();var sender=f.who();var receiver=f.who();var hs=f.handovers(sender);var rs=f.handovers(receiver);
  f.handoverWithoutShift(false);
  UUID cmd=UUID.randomUUID();
  refused("handover_needs_shift",()->hs.submit(sender,cmd,st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now));
  f.shifts.stale=true;refused("shift_authority_unavailable",()->hs.submit(sender,cmd,st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now));f.shifts.stale=false;
  f.shifts.put(sender.actorId());
  var h=hs.submit(sender,cmd,st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now);
  f.shifts.onShift.clear();
  assertTrue(hs.submit(sender,cmd,st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now).replayed(),"the same request sent again after the shift ended is answered, not refused");
  refused("handover_needs_shift",()->rs.acknowledge(receiver,UUID.randomUUID(),h.handoverId(),f.now));
  refused("handover_needs_shift",()->rs.reject(receiver,UUID.randomUUID(),h.handoverId(),"NOT_READY",f.now));
  assertEquals("WITHDRAWN",hs.withdraw(sender,UUID.randomUUID(),h.handoverId(),"WRONG_RECEIVER",f.now).status());
  // Allowed again: the next handover carries the rule of its own moment.
  f.handoverWithoutShift(true);
  var open=hs.submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now);
  assertEquals("NOT_ON_ROSTER true",f.str("SELECT sender_shift_check||' '||sender_unverified_allowed FROM nursing_handovers WHERE handover_id=?",open.handoverId()));
  f.handoverWithoutShift(false);f.shifts.put(receiver.actorId());
  assertEquals("ACKNOWLEDGED",rs.acknowledge(receiver,UUID.randomUUID(),open.handoverId(),f.now).status(),"a later change of the rule does not undo what was sent");
 }
 /** V1385: whom HR has stopped is refused at every step, with the rule on or off, by the service and by the database. */
 @Test void aNurseWhomHrHasStoppedIsAlwaysRefused()throws Exception{
  var f=fixture();var st=f.admitted();var sender=f.who();var receiver=f.who();var hs=f.handovers(sender);var rs=f.handovers(receiver);
  f.shifts.put(sender.actorId());f.shifts.put(receiver.actorId());
  var h=hs.submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now);
  f.shifts.withheld.add(sender.actorId());f.shifts.withheld.add(receiver.actorId());
  var other=f.admittedTo(st.ward());
  for(boolean allowed:new boolean[]{true,false}){
   if(!allowed)f.handoverWithoutShift(false);
   refused("withheld_by_hr",()->hs.submit(sender,UUID.randomUUID(),other.encounter(),other.patient(),receiver.actorId(),sbar(),List.of(),f.now));
   refused("withheld_by_hr",()->hs.submitWard(sender,UUID.randomUUID(),st.ward(),receiver.actorId(),null,null,sbar(),null,List.of(),null,List.of(),List.of(),f.now));
   refused("withheld_by_hr",()->hs.withdraw(sender,UUID.randomUUID(),h.handoverId(),"WRONG_RECEIVER",f.now));
   refused("withheld_by_hr",()->rs.acknowledge(receiver,UUID.randomUUID(),h.handoverId(),f.now));
   refused("withheld_by_hr",()->rs.reject(receiver,UUID.randomUUID(),h.handoverId(),"NOT_READY",f.now));
  }
  f.handoverWithoutShift(true);
  try(Connection c=NursingFixture.runtime()){
   String decide="UPDATE nursing_handovers SET status='ACKNOWLEDGED',decided_by=receiver_id,decided_at=now(),decision_command_id=gen_random_uuid(),decision_authorization_ref='SYN-TEST-AUTH-0001',decision_shift_check=";
   for(String answer:List.of("'WITHHELD'","'WITHHELD',decision_shift_id=gen_random_uuid()","'VERIFIED'")){
    c.setAutoCommit(false);org.medicuria.facility.ScopedDbTransaction.bind(c,receiver);
    var e=assertThrows(SQLException.class,()->{try(Statement s=c.createStatement()){s.execute(decide+answer);}},answer);
    assertEquals("23514",e.getSQLState(),answer);c.rollback();
   }
  }
  assertEquals("SUBMITTED",f.str("SELECT status FROM nursing_handovers WHERE handover_id=?",h.handoverId()));
 }

 @Test void theDatabaseEnforcesSenderNotReceiverWhateverTheServiceDoes()throws Exception{
  var f=fixture();var st=f.admitted();var sender=f.who();var receiver=f.who();f.shifts.put(sender.actorId());f.shifts.put(receiver.actorId());
  var h=f.handovers(sender).submit(sender,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),sbar(),List.of(),f.now);
  try(Connection c=NursingFixture.runtime()){
   c.setAutoCommit(false);org.medicuria.facility.ScopedDbTransaction.bind(c,sender);
   // sender == receiver at insert
   assertThrows(SQLException.class,()->{try(PreparedStatement s=c.prepareStatement("INSERT INTO nursing_handovers (tenant_id,facility_id,handover_id,command_id,patient_id,encounter_id,sender_id,receiver_id,sender_shift_id,situation,background,assessment,recommendation,status,authorization_ref,submitted_at) VALUES (?,?,gen_random_uuid(),gen_random_uuid(),?,?,?,?,gen_random_uuid(),'s','b','a','r','SUBMITTED','SYN-TEST-AUTH-0001',now())")){
    s.setObject(1,f.tenant);s.setObject(2,f.fac);s.setObject(3,st.patient());s.setObject(4,UUID.randomUUID());s.setObject(5,sender.actorId());s.setObject(6,sender.actorId());s.executeUpdate();}});
   c.rollback();org.medicuria.facility.ScopedDbTransaction.bind(c,sender);
   // the sender acknowledging its own handover (forged update), content rewrite, delete
   for(String sql:List.of("UPDATE nursing_handovers SET status='ACKNOWLEDGED',decided_by=sender_id,decided_at=now(),decision_command_id=gen_random_uuid(),decision_shift_id=gen_random_uuid(),decision_authorization_ref='SYN-TEST-AUTH-0001'",
     "UPDATE nursing_handovers SET situation='rewritten'","DELETE FROM nursing_handovers")){
    assertThrows(SQLException.class,()->{try(Statement s=c.createStatement()){s.execute(sql);}},sql);
    c.rollback();org.medicuria.facility.ScopedDbTransaction.bind(c,sender);
   }
  }
  assertEquals("SUBMITTED",f.str("SELECT status FROM nursing_handovers WHERE handover_id=?",h.handoverId()));
  assertEquals("synthetic situation",f.str("SELECT situation FROM nursing_handovers WHERE handover_id=?",h.handoverId()));
 }

 /** A change of the escalation hours leaves one audit row, with the person and the command that leads to the version; a refused change leaves none. */
 @Test void aChangeOfTheEscalationHoursIsInTheAudit()throws Exception{
  var f=fixture();var admin=f.who(Set.of("clinical:workflow_rules"));UUID done=UUID.randomUUID(),late=UUID.randomUUID();
  assertEquals(1L,f.handovers(admin).changeSettings(admin,done,0L,6,"WARD_PRACTICE",f.now).get("version"));
  refused("version_conflict",()->f.handovers(admin).changeSettings(admin,late,0L,8,"WARD_PRACTICE",f.now));
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_audit_chain WHERE command_id=? AND actor_id=? AND operation='nursing_handover.settings_changed' AND aggregate_id=?",done,admin.actorId(),f.fac));
  assertEquals("6 WARD_PRACTICE",f.str("SELECT s.unaccepted_escalation_hours||' '||s.reason_code FROM nursing_handover_settings s JOIN nursing_audit_chain a USING (tenant_id,facility_id,command_id) WHERE command_id=?",done));
  assertEquals(0L,f.count("SELECT count(*) FROM nursing_audit_chain WHERE command_id=?",late));
 }

 /** Reception certification: a handover note (Reception "Handover" page) is invisible to, and cannot be acknowledged from, another facility or tenant. */
 @Test void handoverNotesAreRefusedAcrossFacilitiesAndTenants()throws Exception{
  var f=fixture();var sender=f.who();var receiver=f.who();
  var note=f.handovers(sender).createNote(sender,UUID.randomUUID(),"NURSE",receiver.actorId(),null,"synthetic desk handover note",f.now);
  UUID noteId=UUID.fromString((String)note.get("noteId"));
  assertTrue(f.handovers(receiver).listNotes(receiver,"inbox",50).stream().anyMatch(n->noteId.toString().equals(n.get("noteId"))),"the addressee sees it at home");
  var impostor=new org.medicuria.security.TrustedAccessContext(f.tenant,f.fac2,receiver.actorId(),NursingFixture.ALL,Set.of());
  for(var other:List.of(impostor,f.who(f.tenant2,f.fac3,NursingFixture.ALL))){
   for(String scope:List.of("inbox","unit","mine"))
    assertTrue(f.handovers(other).listNotes(other,scope,100).stream().noneMatch(n->noteId.toString().equals(n.get("noteId"))),"another facility lists nothing ("+scope+")");
   refused("not_found",()->f.handovers(other).ackNote(other,UUID.randomUUID(),noteId,f.now));
  }
  assertEquals("OPEN",f.str("SELECT status FROM nursing_handover_notes WHERE note_id=?",noteId),"nothing changed");
 }
}
