package org.medicuria.nursing;

import java.sql.*;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/** M10 handover to-do items, questions and stability per shift (V610-V612 + R610-R612) on a REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic data only. */
final class NursingHandoverExtrasPgIntegrationTest {
 private static void ready(){org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static NursingHandoverJdbc.Sbar sbar(){return new NursingHandoverJdbc.Sbar("synthetic situation","synthetic background","synthetic assessment","synthetic recommendation");}
 private static NursingHandoverExtrasJdbc extras(NursingFixture f,org.medicuria.security.TrustedAccessContext a){return new NursingHandoverExtrasJdbc(f.scoped(a)::open,NursingFixture.AUTH);}
 private record Setup(NursingFixture f,NursingFixture.Stay st,org.medicuria.security.TrustedAccessContext sender,org.medicuria.security.TrustedAccessContext receiver,org.medicuria.security.TrustedAccessContext third,UUID ho){}
 private static Setup setup()throws Exception{
  ready();var f=new NursingFixture();var st=f.admitted();var s=f.who();var r=f.who();var t=f.who();
  f.shifts.put(s.actorId());f.shifts.put(r.actorId());f.shifts.put(t.actorId());
  var h=f.handovers(s).submit(s,UUID.randomUUID(),st.encounter(),st.patient(),r.actorId(),sbar(),List.of(),f.now);
  return new Setup(f,st,s,r,t,h.handoverId());
 }

 @Test void toDoItemsAreAddedByEitherPartyAndTickedOnlyByTheReceiver()throws Exception{
  var x=setup();var f=x.f();
  UUID cmd=UUID.randomUUID();
  var added=extras(f,x.sender()).addTodo(x.sender(),cmd,x.ho(),"  Recheck potassium at 22:00 ",f.now);
  assertFalse(added.replayed());assertEquals("Recheck potassium at 22:00",added.row().get("text"));assertEquals(Boolean.FALSE,added.row().get("done"));
  assertTrue(extras(f,x.sender()).addTodo(x.sender(),cmd,x.ho(),"Recheck potassium at 22:00",f.now).replayed(),"a retry after a lost reply makes no duplicate");
  refused("command_id_reused",()->extras(f,x.sender()).addTodo(x.sender(),cmd,x.ho(),"other text",f.now));
  extras(f,x.receiver()).addTodo(x.receiver(),UUID.randomUUID(),x.ho(),"Call family",f.now);
  refused("not_designated_receiver",()->extras(f,x.third()).addTodo(x.third(),UUID.randomUUID(),x.ho(),"not mine",f.now));
  refused("invalid_handover",()->extras(f,x.sender()).addTodo(x.sender(),UUID.randomUUID(),x.ho(),"   ",f.now));
  refused("invalid_handover",()->extras(f,x.sender()).addTodo(x.sender(),UUID.randomUUID(),x.ho(),"x".repeat(501),f.now));
  assertEquals(2,extras(f,x.third()).todos(x.third(),x.ho()).size());
  UUID todo=UUID.fromString((String)added.row().get("todoId"));
  refused("maker_checker_violation",()->extras(f,x.sender()).tickTodo(x.sender(),UUID.randomUUID(),x.ho(),todo,f.now));
  refused("not_designated_receiver",()->extras(f,x.third()).tickTodo(x.third(),UUID.randomUUID(),x.ho(),todo,f.now));
  refused("not_found",()->extras(f,x.receiver()).tickTodo(x.receiver(),UUID.randomUUID(),UUID.randomUUID(),todo,f.now));
  UUID tick=UUID.randomUUID();
  var done=extras(f,x.receiver()).tickTodo(x.receiver(),tick,x.ho(),todo,f.now);
  assertEquals(Boolean.TRUE,done.row().get("done"));assertEquals(x.receiver().actorId().toString(),done.row().get("doneBy"));
  assertTrue(extras(f,x.receiver()).tickTodo(x.receiver(),tick,x.ho(),todo,f.now).replayed());
  refused("already_decided",()->extras(f,x.receiver()).tickTodo(x.receiver(),UUID.randomUUID(),x.ho(),todo,f.now));
  var readOnly=f.who(Set.of("nursing_handover:read"));
  refused("permission_denied",()->extras(f,readOnly).addTodo(readOnly,UUID.randomUUID(),x.ho(),"x",f.now));
  assertEquals(3L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='nursing_handover_todo'"+" AND (aggregate_id=? OR event_type='nursing_handover_todo.added') AND tenant_id=?",todo,f.tenant));
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_audit_chain WHERE aggregate_id=? AND operation='nursing_handover_todo.done'",todo),"audit in the same transaction");
 }

 @Test void theReceiverAsksAndOnlyTheSenderAnswersOnce()throws Exception{
  var x=setup();var f=x.f();
  refused("not_designated_receiver",()->extras(f,x.sender()).ask(x.sender(),UUID.randomUUID(),x.ho(),"why?",f.now));
  refused("not_designated_receiver",()->extras(f,x.third()).ask(x.third(),UUID.randomUUID(),x.ho(),"why?",f.now));
  UUID cmd=UUID.randomUUID();
  var q=extras(f,x.receiver()).ask(x.receiver(),cmd,x.ho(),"Was the 18:00 dose given?",f.now);
  assertEquals("OPEN",q.row().get("status"));
  assertTrue(extras(f,x.receiver()).ask(x.receiver(),cmd,x.ho(),"Was the 18:00 dose given?",f.now).replayed());
  UUID qid=UUID.fromString((String)q.row().get("questionId"));
  refused("not_sender",()->extras(f,x.receiver()).answer(x.receiver(),UUID.randomUUID(),x.ho(),qid,"yes",f.now));
  refused("not_sender",()->extras(f,x.third()).answer(x.third(),UUID.randomUUID(),x.ho(),qid,"yes",f.now));
  UUID ans=UUID.randomUUID();
  var a=extras(f,x.sender()).answer(x.sender(),ans,x.ho(),qid,"Yes, at 18:05",f.now);
  assertEquals("ANSWERED",a.row().get("status"));assertEquals("Yes, at 18:05",a.row().get("answer"));
  assertTrue(extras(f,x.sender()).answer(x.sender(),ans,x.ho(),qid,"Yes, at 18:05",f.now).replayed());
  refused("command_id_reused",()->extras(f,x.sender()).answer(x.sender(),ans,x.ho(),qid,"changed",f.now));
  refused("already_decided",()->extras(f,x.sender()).answer(x.sender(),UUID.randomUUID(),x.ho(),qid,"again",f.now));
  var list=extras(f,x.receiver()).questions(x.receiver(),x.ho());
  assertEquals(1,list.size());assertEquals("Yes, at 18:05",list.get(0).get("answer"));
 }

 @Test void stabilityIsAppendOnlyAndFeedsTheUnstableList()throws Exception{
  var x=setup();var f=x.f();
  refused("invalid_handover",()->extras(f,x.sender()).recordStability(x.sender(),UUID.randomUUID(),x.ho(),"CRITICAL",null,null,f.now));
  refused("not_designated_receiver",()->extras(f,x.third()).recordStability(x.third(),UUID.randomUUID(),x.ho(),"UNSTABLE",null,null,f.now));
  UUID cmd=UUID.randomUUID();
  var m1=extras(f,x.sender()).recordStability(x.sender(),cmd,x.ho(),"unstable","Night","BP falling",f.now);
  assertEquals("UNSTABLE",m1.row().get("stability"));assertEquals(x.st().patient().toString(),m1.row().get("patientId"));
  assertTrue(extras(f,x.sender()).recordStability(x.sender(),cmd,x.ho(),"UNSTABLE","Night","BP falling",f.now).replayed());
  var mine=extras(f,x.receiver()).unstable(x.receiver(),"mine");
  assertEquals(1,mine.size());assertEquals(x.st().patient().toString(),mine.get(0).get("patientId"));
  assertTrue(extras(f,x.third()).unstable(x.third(),"mine").isEmpty(),"mine = handovers the caller sent or receives");
  assertEquals(1,extras(f,x.third()).unstable(x.third(),"unit").size());
  refused("invalid_filter",()->extras(f,x.third()).unstable(x.third(),"everything"));
  extras(f,x.receiver()).recordStability(x.receiver(),UUID.randomUUID(),x.ho(),"STABLE","Night",null,f.now.plusSeconds(60));
  assertTrue(extras(f,x.receiver()).unstable(x.receiver(),"unit").isEmpty(),"the newest judgement is current");
  assertEquals(2,extras(f,x.receiver()).stability(x.receiver(),x.ho()).size());
  // another facility sees nothing
  var other=f.who(f.tenant,f.fac2,NursingFixture.ALL);
  refused("not_found",()->extras(f,other).stability(other,x.ho()));
  refused("not_found",()->extras(f,other).addTodo(other,UUID.randomUUID(),x.ho(),"x",f.now));
  assertTrue(extras(f,other).unstable(other,"unit").isEmpty());
 }

 @Test void theDatabaseEnforcesTheRulesWhateverTheServiceDoes()throws Exception{
  var x=setup();var f=x.f();
  var t=extras(f,x.sender()).addTodo(x.sender(),UUID.randomUUID(),x.ho(),"synthetic",f.now);
  var q=extras(f,x.receiver()).ask(x.receiver(),UUID.randomUUID(),x.ho(),"synthetic?",f.now);
  extras(f,x.sender()).recordStability(x.sender(),UUID.randomUUID(),x.ho(),"WATCH",null,null,f.now);
  try(Connection c=NursingFixture.runtime()){
   c.setAutoCommit(false);
   for(String sql:List.of(
     "UPDATE nursing_handover_todo_items SET done=true,done_by=added_by,done_at=now(),done_command_id=gen_random_uuid(),done_authorization_ref='SYN-TEST-AUTH-0001'",
     "UPDATE nursing_handover_todo_items SET body='rewritten'","DELETE FROM nursing_handover_todo_items",
     "UPDATE nursing_handover_questions SET answer='self',answered_by=asked_by,answered_at=now(),answer_command_id=gen_random_uuid(),answer_authorization_ref='SYN-TEST-AUTH-0001'",
     "DELETE FROM nursing_handover_questions","UPDATE nursing_handover_stability_marks SET stability='STABLE'","DELETE FROM nursing_handover_stability_marks")){
    org.medicuria.facility.ScopedDbTransaction.bind(c,x.sender());
    assertThrows(SQLException.class,()->{try(Statement s=c.createStatement()){if(s.executeUpdate(sql)==0)throw new SQLException("no row touched");}},sql);
    c.rollback();
   }
   // the receiver asking as the sender's identity at insert, refused by the database guard
   org.medicuria.facility.ScopedDbTransaction.bind(c,x.sender());
   assertThrows(SQLException.class,()->{try(PreparedStatement s=c.prepareStatement("INSERT INTO nursing_handover_questions (tenant_id,facility_id,question_id,command_id,handover_id,asked_by,question,asked_at,authorization_ref) VALUES (?,?,gen_random_uuid(),gen_random_uuid(),?,?,'q',now(),'SYN-TEST-AUTH-0001')")){
    s.setObject(1,f.tenant);s.setObject(2,f.fac);s.setObject(3,x.ho());s.setObject(4,x.sender().actorId());s.executeUpdate();}});
   c.rollback();
  }
  assertEquals("synthetic",f.str("SELECT body FROM nursing_handover_todo_items WHERE todo_id=?::uuid",t.row().get("todoId")));
  assertNull(f.str("SELECT answer FROM nursing_handover_questions WHERE question_id=?::uuid",q.row().get("questionId")));
 }
}
