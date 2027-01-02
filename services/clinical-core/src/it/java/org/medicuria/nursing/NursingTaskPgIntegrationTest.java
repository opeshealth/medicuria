package org.medicuria.nursing;

import java.sql.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/** M10 governed policies and inpatient tasks (V080/V082 + R080/R082) on a REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic data only. */
final class NursingTaskPgIntegrationTest {
 private static void ready(){org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static NursingFixture fixture()throws java.sql.SQLException{ready();return new NursingFixture();}
 private NursingTaskJdbc.Create make(NursingFixture f,NursingFixture.Stay st,String code,long dueOffsetSeconds){
  return new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat(code),"synthetic task",  "ROUTINE",f.now.plusSeconds(dueOffsetSeconds));
 }

 @Test void policiesAreEmptyByDefaultMakerCheckerAndImmutable()throws Exception{
  var f=fixture();var st=f.admitted();var a=f.who();
  assertTrue(f.policies(a).list(a).isEmpty(),"no policy is shipped");
  refused("no_active_policy",()->f.tasks(a).create(a,UUID.randomUUID(),make(f,st,"NO-POLICY",3600),f.now));
  var maker=f.who(Set.of("nursing_policy:propose","nursing_policy:read","nursing_policy:review"));
  var pp=f.policies(maker);UUID cmd=UUID.randomUUID();
  var prop=new NursingPolicyJdbc.Proposal(NursingFixture.SYS,"POL-1",120,true,true,300,"SYNTHETIC-SOURCE");
  var r=pp.propose(maker,cmd,prop,f.now);assertFalse(r.replayed());
  assertTrue(pp.propose(maker,cmd,prop,f.now).replayed());
  refused("command_id_reused",()->pp.propose(maker,cmd,new NursingPolicyJdbc.Proposal(NursingFixture.SYS,"POL-1",999,true,true,300,"SYNTHETIC-SOURCE"),f.now));
  refused("proposal_pending",()->pp.propose(maker,UUID.randomUUID(),prop,f.now));
  refused("maker_checker_violation",()->pp.review(maker,r.policyId(),true,null,f.now));
  refused("no_active_policy",()->f.tasks(a).create(a,UUID.randomUUID(),make(f,st,"POL-1",3600),f.now));
  for(var bad:List.of(new NursingPolicyJdbc.Proposal(NursingFixture.SYS,"POL-2",60,true,false,null,"SRC-SYNTH"),new NursingPolicyJdbc.Proposal(NursingFixture.SYS,"POL-2",60,false,false,30,"SRC-SYNTH"),
     new NursingPolicyJdbc.Proposal("not a uri","POL-2",60,false,false,null,"SRC-SYNTH"),new NursingPolicyJdbc.Proposal(NursingFixture.SYS,"POL-2",-1,false,false,null,"SRC-SYNTH"),new NursingPolicyJdbc.Proposal(NursingFixture.SYS,"POL-2",60,false,false,null,"x")))
   refused("invalid_policy",()->pp.propose(maker,UUID.randomUUID(),bad,f.now));
  var checker=f.who(Set.of("nursing_policy:review"));
  var noRole=f.who(Set.of("nursing_policy:read"));
  refused("permission_denied",()->f.policies(noRole).review(noRole,r.policyId(),true,null,f.now));
  f.policies(checker).review(checker,r.policyId(),true,null,f.now);
  assertEquals("ACTIVE",f.str("SELECT status FROM nursing_task_policies WHERE policy_id=?",r.policyId()));
  assertNotNull(f.tasks(a).create(a,UUID.randomUUID(),make(f,st,"POL-1",3600),f.now).taskId());
  // a new version replaces the active one atomically; the old one is retired, never edited
  var v2=pp.propose(maker,UUID.randomUUID(),new NursingPolicyJdbc.Proposal(NursingFixture.SYS,"POL-1",60,false,false,null,"SYNTHETIC-SOURCE-2"),f.now);
  f.policies(checker).review(checker,v2.policyId(),true,null,f.now);
  assertEquals("RETIRED",f.str("SELECT status FROM nursing_task_policies WHERE policy_id=?",r.policyId()));
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_task_policies WHERE category_code='POL-1' AND status='ACTIVE' AND tenant_id=?",f.tenant));
  refused("invalid_note",()->f.policies(checker).review(checker,pp.propose(maker,UUID.randomUUID(),new NursingPolicyJdbc.Proposal(NursingFixture.SYS,"POL-3",1,false,false,null,"SRC-SYNTH"),f.now).policyId(),false,null,f.now));
  // the database itself: content immutable, no delete, a forged self-review is refused
  try(Connection c=NursingFixture.runtime()){
   c.setAutoCommit(false);org.medicuria.facility.ScopedDbTransaction.bind(c,maker);
   for(String sql:List.of("UPDATE nursing_task_policies SET grace_seconds=1","DELETE FROM nursing_task_policies"))
    assertThrows(SQLException.class,()->{try(Statement s=c.createStatement()){s.execute(sql);}},sql);
   c.rollback();
  }
  assertEquals(0L,f.count("SELECT count(*) FROM nursing_task_policies WHERE reviewed_by=proposed_by AND tenant_id=?",f.tenant));
 }

 @Test void ambiguousPublishedShiftsLeaveNoAssignmentAndARepairedFeedAllowsRetry()throws Exception{
  var f=fixture();var stay=f.admitted();var lead=f.who();var nurse=f.who();
  f.activate("T-SHIFT",60,false,false,null);f.taskWithoutShift(false);
  var task=f.tasks(lead).create(lead,UUID.randomUUID(),make(f,stay,"T-SHIFT",3600),f.now);
  UUID command=UUID.randomUUID();
  var first=new ShiftAuthority.Shift(nurse.actorId(),UUID.randomUUID(),f.now.minusSeconds(60),f.now.plusSeconds(60));
  var second=new ShiftAuthority.Shift(nurse.actorId(),UUID.randomUUID(),f.now,f.now.plusSeconds(120));
  var beds=new org.medicuria.facility.BedOccupancyJdbc(f.scoped(lead));
  var ambiguous=new NursingTaskJdbc(f.scoped(lead),f.ctx(lead),NursingFixture.publishedFeed(f.now,first,second),beds,NursingFixture.AUTH);
  refused("shift_authority_unavailable",()->ambiguous.assign(lead,command,task.taskId(),nurse.actorId(),task.version(),f.now));
  assertEquals("PLANNED",f.str("SELECT status FROM nursing_tasks WHERE task_id=?",task.taskId()));
  assertEquals(0,f.count("SELECT count(*) FROM nursing_task_events WHERE command_id=?",command));
  var corrected=new NursingTaskJdbc(f.scoped(lead),f.ctx(lead),NursingFixture.publishedFeed(f.now,second),beds,NursingFixture.AUTH);
  assertEquals("ASSIGNED",corrected.assign(lead,command,task.taskId(),nurse.actorId(),task.version(),f.now).status());
  assertTrue(corrected.assign(lead,command,task.taskId(),nurse.actorId(),task.version(),f.now).replayed());
  assertEquals(second.shiftId().toString(),f.str("SELECT shift_id FROM nursing_task_events WHERE command_id=?",command));
  assertEquals(1,f.count("SELECT count(*) FROM nursing_task_events WHERE command_id=?",command));
 }
 /** V1147 reopen: PERFORMED -> ASSIGNED with a required reason, idempotent, ledgered and outboxed; other states and verified tasks refused. */
 @Test void performedTaskReopensWithReasonAndOnlyFromPerformed()throws Exception{
  var f=fixture();var st=f.admitted();var lead=f.who();var nurse=f.who();var checker=f.who();
  f.activate("T-PLAIN",60,false,false,null);f.activate("T-VERIFY",60,false,true,null);
  f.shifts.put(nurse.actorId());f.shifts.put(checker.actorId());
  var tl=f.tasks(lead);var tn=f.tasks(nurse);
  var t=tl.create(lead,UUID.randomUUID(),make(f,st,"T-PLAIN",3600),f.now);
  var as=tl.assign(lead,UUID.randomUUID(),t.taskId(),nurse.actorId(),t.version(),f.now);
  // an open task cannot be reopened
  refused("task_state",()->tn.reopen(nurse,UUID.randomUUID(),t.taskId(),as.version(),"ticked by mistake",f.now));
  var pf=tn.perform(nurse,UUID.randomUUID(),t.taskId(),as.version(),"synthetic outcome",f.now);
  // the reason is required and not blank
  refused("invalid_reason",()->tn.reopen(nurse,UUID.randomUUID(),t.taskId(),pf.version(),"   ",f.now));
  refused("invalid_reason",()->tn.reopen(nurse,UUID.randomUUID(),t.taskId(),pf.version(),null,f.now));
  refused("version_conflict",()->tn.reopen(nurse,UUID.randomUUID(),t.taskId(),pf.version()+5,"ticked by mistake",f.now));
  UUID rc=UUID.randomUUID();
  var ro=tn.reopen(nurse,rc,t.taskId(),pf.version(),"ticked by mistake",f.now);
  assertEquals("ASSIGNED",ro.status());assertEquals(pf.version()+1,ro.version());
  assertTrue(tn.reopen(nurse,rc,t.taskId(),pf.version(),"ticked by mistake",f.now).replayed(),"a retried reopen makes no duplicate");
  assertEquals(1,f.count("SELECT count(*) FROM nursing_task_events WHERE command_id=? AND event_type='REOPENED' AND note='ticked by mistake'",rc));
  assertEquals(1,f.count("SELECT count(*) FROM nursing_task_events WHERE task_id=? AND event_type='PERFORMED'",t.taskId()),"the earlier outcome stays on the ledger");
  assertEquals("ASSIGNED",f.str("SELECT status FROM nursing_tasks WHERE task_id=?",t.taskId()));
  assertEquals(1L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='nursing_task.reopened'",t.taskId()));
  // the reopened task can be performed again
  assertEquals("PERFORMED",tn.perform(nurse,UUID.randomUUID(),t.taskId(),ro.version(),null,f.now).status());
  // a verified (REVIEWED) task is final
  var v=tl.create(lead,UUID.randomUUID(),make(f,st,"T-VERIFY",3600),f.now);var va=tl.assign(lead,UUID.randomUUID(),v.taskId(),nurse.actorId(),v.version(),f.now);
  var vp=tn.perform(nurse,UUID.randomUUID(),v.taskId(),va.version(),null,f.now);var vv=f.tasks(checker).verify(checker,UUID.randomUUID(),v.taskId(),vp.version(),f.now);
  refused("task_state",()->tn.reopen(nurse,UUID.randomUUID(),v.taskId(),vv.version(),"too late",f.now));
 }
 /** V1153 setting m10.taskReopen.allowedBy: default author-or-supervisor; each value enforced in Java; versioned, audited, outboxed; the DB guard checks the stamp. */
 @Test void whoMayReopenIsAFacilitySettingEnforcedInJavaAndTheDatabase()throws Exception{
  var f=fixture();var st=f.admitted();var lead=f.who();var nurse=f.who();var supervisor=f.who();
  var admin=f.who(Set.of("clinical:workflow_rules"));var noRole=f.who(Set.of("nursing_task:read"));
  f.activate("T-RULE",60,false,false,null);f.shifts.put(nurse.actorId());
  var tl=f.tasks(lead);var tn=f.tasks(nurse);var ts=f.tasks(supervisor);
  var settings=new NursingTaskReopenSettings(f.scoped(admin)::open,NursingFixture.AUTH);
  assertEquals("OUTCOME_AUTHOR_OR_SUPERVISOR",settings.settings(admin).get("allowedBy"),"install default is today's behaviour");
  // the answer says whether the reader may reopen a task they marked done themselves; reception reads it too
  for(var rule:NursingTaskReopenSettings.VALUES){
   boolean on=!"DISABLED".equals(rule);
   assertEquals(on,NursingTaskReopenSettings.ownAllowed(supervisor,rule),"supervisor "+rule);
   for(var own:List.of("nursing_task:perform","nursing_task:desk_perform"))
    assertEquals(on&&!"SUPERVISOR_ONLY".equals(rule),NursingTaskReopenSettings.ownAllowed(f.who(Set.of(own)),rule),own+" "+rule);
  }
  var desk=f.who(Set.of("nursing_task:desk_perform"));
  assertEquals(true,new NursingTaskReopenSettings(f.scoped(desk)::open,NursingFixture.AUTH).settings(desk).get("mayReopenOwn"));
  refused("permission_denied",()->new NursingTaskReopenSettings(f.scoped(noRole)::open,NursingFixture.AUTH).change(noRole,UUID.randomUUID(),0L,"DISABLED","OWNER_DECISION",f.now));
  refused("invalid_settings",()->settings.change(admin,UUID.randomUUID(),0L,"ANYONE","OWNER_DECISION",f.now));
  // a performed task, ready to reopen
  java.util.function.Supplier<NursingTaskJdbc.Result> performed=()->{
   var t=tl.create(lead,UUID.randomUUID(),make(f,st,"T-RULE",3600),f.now);
   var as=tl.assign(lead,UUID.randomUUID(),t.taskId(),nurse.actorId(),t.version(),f.now);
   return tn.perform(nurse,UUID.randomUUID(),t.taskId(),as.version(),null,f.now);
  };
  // OUTCOME_AUTHOR_ONLY: a supervisor is refused, the author may
  UUID cmd=UUID.randomUUID();
  assertEquals(1L,settings.change(admin,cmd,0L,"OUTCOME_AUTHOR_ONLY","OWNER_DECISION",f.now).version());
  assertTrue(settings.change(admin,cmd,0L,"OUTCOME_AUTHOR_ONLY","OWNER_DECISION",f.now).replayed(),"a retried change makes no duplicate");
  refused("command_id_reused",()->settings.change(admin,cmd,0L,"DISABLED","OWNER_DECISION",f.now));
  refused("version_conflict",()->settings.change(admin,UUID.randomUUID(),0L,"DISABLED","OWNER_DECISION",f.now));
  assertEquals(1L,f.count("SELECT count(*) FROM clinical_outbox WHERE event_type='nursing_task.reopen_settings_changed' AND correlation_id=?",cmd));
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_audit_chain WHERE command_id=? AND operation='nursing_task.reopen_settings_changed'",cmd));
  var p1=performed.get();
  refused("permission_denied",()->ts.reopen(supervisor,UUID.randomUUID(),p1.taskId(),p1.version(),"wrong patient",f.now));
  assertEquals("ASSIGNED",tn.reopen(nurse,UUID.randomUUID(),p1.taskId(),p1.version(),"ticked by mistake",f.now).status());
  assertEquals("OUTCOME_AUTHOR_ONLY",f.str("SELECT reopen_rule FROM nursing_tasks WHERE task_id=?",p1.taskId()),"the rule applied is stamped on the row");
  // SUPERVISOR_ONLY: the author without the supervisor capability is refused
  settings.change(admin,UUID.randomUUID(),1L,"SUPERVISOR_ONLY","OWNER_DECISION",f.now);
  var p2=performed.get();
  // the same nurse (the outcome author) without the supervisor capability nursing_task:cancel
  var plainNurse=new org.medicuria.security.TrustedAccessContext(nurse.tenantId(),nurse.facilityId(),nurse.actorId(),Set.of("nursing_task:read","nursing_task:perform"),Set.of());
  refused("permission_denied",()->new NursingTaskJdbc(f.scoped(nurse),f.ctx(nurse),f.shifts,new org.medicuria.facility.BedOccupancyJdbc(f.scoped(nurse)),NursingFixture.AUTH)
   .reopen(plainNurse,UUID.randomUUID(),p2.taskId(),p2.version(),"ticked by mistake",f.now));
  assertEquals("ASSIGNED",ts.reopen(supervisor,UUID.randomUUID(),p2.taskId(),p2.version(),"wrong patient",f.now).status());
  // DISABLED: nobody, and the database refuses a forged reopen too
  settings.change(admin,UUID.randomUUID(),2L,"DISABLED","OWNER_DECISION",f.now);
  var p3=performed.get();
  refused("reopen_disabled",()->tn.reopen(nurse,UUID.randomUUID(),p3.taskId(),p3.version(),"ticked by mistake",f.now));
  try(Connection c=NursingFixture.runtime()){
   c.setAutoCommit(false);org.medicuria.facility.ScopedDbTransaction.bind(c,nurse);
   assertThrows(SQLException.class,()->{try(PreparedStatement s=c.prepareStatement("UPDATE nursing_tasks SET status='ASSIGNED',outcome_by=NULL,outcome_at=NULL,outcome_shift_id=NULL,outcome_note=NULL,reopen_rule='OUTCOME_AUTHOR_ONLY',version=version+1 WHERE task_id=?")){s.setObject(1,p3.taskId());s.executeUpdate();}});
   c.rollback();
  }
  assertEquals("PERFORMED",f.str("SELECT status FROM nursing_tasks WHERE task_id=?",p3.taskId()));
  assertEquals(3L,(Long)settings.settings(admin).get("version"));
 }
 /** V1660: who checks a finished task is a setting; the row says when one person did both. */
 @Test void theHospitalMayLetTheNurseCheckTheirOwnTask()throws Exception{
  var f=fixture();var st=f.admitted();var nurse=f.who();var tn=f.tasks(nurse);f.activate("SP-VERIFY",60,false,true,null);f.shifts.put(nurse.actorId());
  var t=tn.create(nurse,UUID.randomUUID(),make(f,st,"SP-VERIFY",3600),f.now);var as=tn.assign(nurse,UUID.randomUUID(),t.taskId(),nurse.actorId(),t.version(),f.now);
  var pf=tn.perform(nurse,UUID.randomUUID(),t.taskId(),as.version(),null,f.now);
  refused("independent_verification_required",()->tn.verify(nurse,UUID.randomUUID(),t.taskId(),pf.version(),f.now));
  f.taskCheckedByAnother(false);
  assertEquals("REVIEWED",tn.verify(nurse,UUID.randomUUID(),t.taskId(),pf.version(),f.now).status());
  assertEquals("t",f.str("SELECT single_person_check FROM nursing_tasks WHERE task_id=?",t.taskId()));
 }
 /** V1455: as installed, an empty or unreadable roster stops no task. The shift is recorded as soon as there is one. */
 @Test void withoutARosterANurseTakesAndFinishesATask()throws Exception{
  var f=fixture();var st=f.admitted();var nurse=f.who();var checker=f.who();var tn=f.tasks(nurse);
  f.activate("NR-VERIFY",60,false,true,null);f.activate("NR-PLAIN",60,false,false,null);
  // taken by the nurse, accepted and done, with nobody on the roster
  var t=tn.create(nurse,UUID.randomUUID(),make(f,st,"NR-VERIFY",3600),f.now);
  var as=tn.assign(nurse,UUID.randomUUID(),t.taskId(),nurse.actorId(),t.version(),f.now);
  var ac=tn.accept(nurse,UUID.randomUUID(),t.taskId(),as.version(),f.now);
  UUID done=UUID.randomUUID();var pf=tn.perform(nurse,done,t.taskId(),ac.version(),null,f.now);assertEquals("PERFORMED",pf.status());
  assertTrue(tn.perform(nurse,done,t.taskId(),ac.version(),null,f.now).replayed());
  String row="SELECT concat_ws('|',assignment_shift_id,assignment_shift_check,assignment_unverified_allowed,outcome_shift_id,outcome_shift_check,outcome_unverified_allowed) FROM nursing_tasks WHERE task_id=?";
  assertEquals("NOT_ON_ROSTER|t|NOT_ON_ROSTER|t",f.str(row,t.taskId()),"no shift is invented and the row says why there is none");
  // the second person is not the roster's business
  refused("independent_verification_required",()->tn.verify(nurse,UUID.randomUUID(),t.taskId(),pf.version(),f.now));
  assertEquals("REVIEWED",f.tasks(checker).verify(checker,UUID.randomUUID(),t.taskId(),pf.version(),f.now).status());
  // the roster cannot be read
  f.shifts.stale=true;
  var u=tn.create(nurse,UUID.randomUUID(),make(f,st,"NR-PLAIN",3600),f.now);var ua=tn.assign(nurse,UUID.randomUUID(),u.taskId(),nurse.actorId(),u.version(),f.now);
  assertEquals("NOT_DONE",tn.notDone(nurse,UUID.randomUUID(),u.taskId(),ua.version(),"PATIENT_UNAVAILABLE",null,f.now).status());
  assertEquals("ROSTER_UNREADABLE|t|ROSTER_UNREADABLE|t",f.str(row,u.taskId()));
  // published meanwhile: the outcome carries the shift, the earlier assignment stays as it was
  f.shifts.stale=false;
  var p=tn.create(nurse,UUID.randomUUID(),make(f,st,"NR-PLAIN",3600),f.now);var pa=tn.assign(nurse,UUID.randomUUID(),p.taskId(),nurse.actorId(),p.version(),f.now);
  UUID shift=f.shifts.put(nurse.actorId());
  assertEquals("PERFORMED",tn.perform(nurse,UUID.randomUUID(),p.taskId(),pa.version(),null,f.now).status());
  assertEquals("NOT_ON_ROSTER|t|"+shift+"|VERIFIED|t",f.str(row,p.taskId()));
  // whom HR has stopped is refused although the rule is on
  var q=tn.create(nurse,UUID.randomUUID(),make(f,st,"NR-PLAIN",3600),f.now);var qa=tn.assign(nurse,UUID.randomUUID(),q.taskId(),nurse.actorId(),q.version(),f.now);
  f.shifts.withheld.add(nurse.actorId());
  refused("withheld_by_hr",()->tn.perform(nurse,UUID.randomUUID(),q.taskId(),qa.version(),null,f.now));
  refused("assignee_not_on_shift",()->f.tasks(checker).assign(checker,UUID.randomUUID(),q.taskId(),nurse.actorId(),qa.version(),f.now));
 }
 /** V1455: the hospital asks for a published shift. The service and the database refuse, and a series begun earlier still goes on. */
 @Test void aHospitalThatAsksForAShiftRefusesTheTaskWithoutOne()throws Exception{
  var f=fixture();var st=f.admitted();var nurse=f.who();var receiver=f.who();var checker=f.who();var tn=f.tasks(nurse);
  f.activate("RS-1",60,false,true,null);
  var create=new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("RS-1"),"synthetic","ROUTINE",f.now.plusSeconds(3600),null,null,nurse.actorId(),"DAILY",3);
  var t=tn.create(nurse,UUID.randomUUID(),create,f.now);assertEquals("ASSIGNED",t.status());
  f.taskWithoutShift(false);
  refused("not_on_shift",()->tn.perform(nurse,UUID.randomUUID(),t.taskId(),t.version(),null,f.now));
  refused("not_on_shift",()->tn.notDone(nurse,UUID.randomUUID(),t.taskId(),t.version(),"PATIENT_UNAVAILABLE",null,f.now));
  refused("not_on_shift",()->tn.skipRound(nurse,UUID.randomUUID(),t.taskId(),t.version(),"PATIENT_UNAVAILABLE",null,f.now));
  refused("assignee_not_on_shift",()->tn.assign(nurse,UUID.randomUUID(),t.taskId(),nurse.actorId(),t.version(),f.now));
  f.shifts.stale=true;refused("shift_authority_unavailable",()->tn.perform(nurse,UUID.randomUUID(),t.taskId(),t.version(),null,f.now));f.shifts.stale=false;
  // the database refuses the same outcome when it is written past the service
  var e=assertThrows(SQLException.class,()->f.execAdmin("UPDATE nursing_tasks SET status='PERFORMED',outcome_by=assigned_to,outcome_at=now(),outcome_shift_check='NOT_ON_ROSTER',outcome_unverified_allowed=true,version=version+1 WHERE task_id=?",t.taskId()));
  assertEquals("23514",e.getSQLState());
  UUID shift=f.shifts.put(nurse.actorId());
  var pf=tn.perform(nurse,UUID.randomUUID(),t.taskId(),t.version(),null,f.now);assertEquals("PERFORMED",pf.status());
  assertEquals(shift.toString(),f.str("SELECT assignment_shift_id::text FROM nursing_tasks WHERE series_id=? AND repeat_index=2",t.taskId()),"the next round carries the shift that is now known");
  refused("not_on_shift",()->f.tasks(checker).verify(checker,UUID.randomUUID(),t.taskId(),pf.version(),f.now));
  // a handover follows its own rule: accepted without a shift, it still moves the open task
  UUID next=UUID.fromString(f.str("SELECT task_id::text FROM nursing_tasks WHERE series_id=? AND repeat_index=2",t.taskId()));
  var h=f.handovers(nurse).submit(nurse,UUID.randomUUID(),st.encounter(),st.patient(),receiver.actorId(),new NursingHandoverJdbc.Sbar("s","b","a","r"),List.of(next),f.now);
  assertEquals(List.of(next.toString()),f.handovers(receiver).acknowledge(receiver,UUID.randomUUID(),h.handoverId(),f.now).transferredTaskIds());
  assertNull(f.str("SELECT assignment_shift_id::text FROM nursing_tasks WHERE task_id=?",next),"the sender's shift is not the receiver's");
 }
 /** One round that could not be done leaves the later rounds on the nurse's list; only "Stop repeating" and a cancelled task end them. */
 @Test void aRoundThatCouldNotBeDoneDoesNotEndTheOthers()throws Exception{
  var f=fixture();var st=f.admitted();var nurse=f.who();var tn=f.tasks(nurse);f.shifts.put(nurse.actorId());
  f.activate("RS-2",60,false,false,null);
  var t=tn.create(nurse,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("RS-2"),"synthetic","ROUTINE",f.now.plusSeconds(3600),null,null,nurse.actorId(),"DAILY",3),f.now);
  UUID cmd=UUID.randomUUID();
  assertEquals("NOT_DONE",tn.notDone(nurse,cmd,t.taskId(),t.version(),"PATIENT_UNAVAILABLE",null,f.now).status());
  assertTrue(tn.notDone(nurse,cmd,t.taskId(),t.version(),"PATIENT_UNAVAILABLE",null,f.now).replayed());
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_tasks WHERE series_id=? AND repeat_index=2 AND status='ASSIGNED'",t.taskId()));
 }
 @Test void taskLifecycleAssignmentShiftAndOutcomeByTheAssigneeOnly()throws Exception{
  var f=fixture();var st=f.admitted();var lead=f.who();var nurse=f.who();var other=f.who();var checker=f.who();
  f.activate("T-VERIFY",60,false,true,null);f.activate("T-PLAIN",60,false,false,null);
  var tl=f.tasks(lead);UUID create=UUID.randomUUID();
  var t=tl.create(lead,create,make(f,st,"T-VERIFY",3600),f.now);assertEquals("PLANNED",t.status());
  assertTrue(tl.create(lead,create,make(f,st,"T-VERIFY",3600),f.now).replayed());
  refused("command_id_reused",()->tl.create(lead,create,make(f,st,"T-PLAIN",3600),f.now));
  refused("invalid_task",()->tl.create(lead,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("T-PLAIN"),"x","URGENTISH",f.now),f.now));
  // this hospital asks for a published shift: assignment needs the assignee on one
  f.taskWithoutShift(false);
  refused("assignee_not_on_shift",()->tl.assign(lead,UUID.randomUUID(),t.taskId(),nurse.actorId(),t.version(),f.now));
  f.shifts.put(nurse.actorId());f.shifts.put(other.actorId());f.shifts.put(checker.actorId());
  UUID ac=UUID.randomUUID();var as=tl.assign(lead,ac,t.taskId(),nurse.actorId(),t.version(),f.now);assertEquals("ASSIGNED",as.status());
  assertTrue(tl.assign(lead,ac,t.taskId(),nurse.actorId(),t.version(),f.now).replayed());
  refused("version_conflict",()->tl.assign(lead,UUID.randomUUID(),t.taskId(),other.actorId(),t.version(),f.now));
  var re=tl.assign(lead,UUID.randomUUID(),t.taskId(),nurse.actorId(),as.version(),f.now);assertEquals(as.version()+1,re.version(),"re-assignment is allowed and ledgered");
  // only the assignee records the outcome; and only while on shift
  var tn=f.tasks(nurse);var to=f.tasks(other);
  refused("not_assignee",()->to.perform(other,UUID.randomUUID(),t.taskId(),re.version(),null,f.now));
  f.shifts.onShift.remove(nurse.actorId());
  refused("not_on_shift",()->tn.perform(nurse,UUID.randomUUID(),t.taskId(),re.version(),null,f.now));
  f.shifts.put(nurse.actorId());
  f.shifts.stale=true;
  refused("shift_authority_unavailable",()->tn.perform(nurse,UUID.randomUUID(),t.taskId(),re.version(),null,f.now));
  refused("shift_authority_unavailable",()->tl.assign(lead,UUID.randomUUID(),t.taskId(),nurse.actorId(),re.version(),f.now));
  f.shifts.stale=false;
  UUID pc=UUID.randomUUID();var pf=tn.perform(nurse,pc,t.taskId(),re.version(),"synthetic outcome",f.now);assertEquals("PERFORMED",pf.status());
  assertTrue(tn.perform(nurse,pc,t.taskId(),re.version(),"synthetic outcome",f.now).replayed());
  refused("task_state",()->tn.perform(nurse,UUID.randomUUID(),t.taskId(),pf.version(),null,f.now));
  refused("command_id_reused",()->tn.cancel(nurse,pc,t.taskId(),pf.version(),"WRONG_KIND",f.now));
  // independent verification where marked: not the performer, and the policy mark is what makes it exist
  refused("independent_verification_required",()->tn.verify(nurse,UUID.randomUUID(),t.taskId(),pf.version(),f.now));
  UUID vc=UUID.randomUUID();var tc=f.tasks(checker);var v=tc.verify(checker,vc,t.taskId(),pf.version(),f.now);assertEquals("REVIEWED",v.status());assertTrue(tc.verify(checker,vc,t.taskId(),pf.version(),f.now).replayed());
  var p2=tl.create(lead,UUID.randomUUID(),make(f,st,"T-PLAIN",3600),f.now);var a2=tl.assign(lead,UUID.randomUUID(),p2.taskId(),nurse.actorId(),p2.version(),f.now);var d2=tn.perform(nurse,UUID.randomUUID(),p2.taskId(),a2.version(),null,f.now);
  refused("verification_not_required",()->tc.verify(checker,UUID.randomUUID(),p2.taskId(),d2.version(),f.now));
  // exception path
  var p3=tl.create(lead,UUID.randomUUID(),make(f,st,"T-PLAIN",3600),f.now);var a3=tl.assign(lead,UUID.randomUUID(),p3.taskId(),nurse.actorId(),p3.version(),f.now);
  refused("invalid_reason",()->tn.notDone(nurse,UUID.randomUUID(),p3.taskId(),a3.version(),"lower case",null,f.now));
  assertEquals("NOT_DONE",tn.notDone(nurse,UUID.randomUUID(),p3.taskId(),a3.version(),"PATIENT_UNAVAILABLE",null,f.now).status());
  // ledger: every step with actor, shift and authorization reference, append-only
  var full=tl.get(lead,t.taskId());var ev=(List<?>)full.get("events");
  assertEquals(List.of("CREATED","ASSIGNED","REASSIGNED","PERFORMED","VERIFIED"),ev.stream().map(e->((Map<?,?>)e).get("type")).toList());
  assertEquals(0L,f.count("SELECT count(*) FROM nursing_task_events WHERE authorization_ref<>?",NursingFixture.AUTH));
  assertEquals(nurse.actorId().toString(),f.str("SELECT outcome_by::text FROM nursing_tasks WHERE task_id=?",t.taskId()));
  assertNotNull(f.str("SELECT outcome_shift_id::text FROM nursing_tasks WHERE task_id=?",t.taskId()));
  try(Connection c=NursingFixture.runtime()){
   c.setAutoCommit(false);org.medicuria.facility.ScopedDbTransaction.bind(c,lead);
   for(String sql:List.of("UPDATE nursing_task_events SET reason_code='X_REASON'","DELETE FROM nursing_task_events","DELETE FROM nursing_tasks","UPDATE nursing_tasks SET description='rewritten'","UPDATE nursing_tasks SET grace_seconds=999999"))
    assertThrows(SQLException.class,()->{try(Statement s=c.createStatement()){s.execute(sql);}},sql);
   c.rollback();
  }
  // the database refuses a verifier equal to the performer and a performer other than the assignee, whatever the service does
  var pf2=tl.create(lead,UUID.randomUUID(),make(f,st,"T-VERIFY",3600),f.now);var af2=tl.assign(lead,UUID.randomUUID(),pf2.taskId(),nurse.actorId(),pf2.version(),f.now);var dn2=tn.perform(nurse,UUID.randomUUID(),pf2.taskId(),af2.version(),null,f.now);
  try(Connection c=NursingFixture.runtime()){
   c.setAutoCommit(false);org.medicuria.facility.ScopedDbTransaction.bind(c,nurse);
   assertThrows(SQLException.class,()->{try(PreparedStatement s=c.prepareStatement("UPDATE nursing_tasks SET status='REVIEWED',verified_by=outcome_by,verified_at=now(),version=version+1 WHERE task_id=?")){s.setObject(1,pf2.taskId());s.executeUpdate();}});
   c.rollback();
  }
  assertEquals("PERFORMED",f.str("SELECT status FROM nursing_tasks WHERE task_id=?",pf2.taskId()));
  assertEquals(dn2.version(),Long.parseLong(f.str("SELECT version::text FROM nursing_tasks WHERE task_id=?",pf2.taskId())));
 }

 @Test void overdueIsComputedOnTheDatabaseClockFromTheSnapshottedPolicyAndPolicyChangesDoNotRewriteHistory()throws Exception{
  var f=fixture();var st=f.admitted();var a=f.who();
  f.activate("OD-1",600,false,false,null);
  var s=f.tasks(a);
  var late=s.create(a,UUID.randomUUID(),make(f,st,"OD-1",-3600),f.now);          // due an hour ago, grace 10 minutes: overdue
  var inGrace=s.create(a,UUID.randomUUID(),make(f,st,"OD-1",-300),f.now);          // due 5 minutes ago, inside the grace window
  var future=s.create(a,UUID.randomUUID(),make(f,st,"OD-1",3600),f.now);
  Map<String,Map<?,?>> byId=new HashMap<>();
  for(Object o:(List<?>)s.worklist(a,"open",null,st.encounter(),null,null,50).get("tasks"))byId.put((String)((Map<?,?>)o).get("taskId"),(Map<?,?>)o);
  assertEquals(true,byId.get(late.taskId().toString()).get("overdue"));assertTrue(((Number)byId.get(late.taskId().toString()).get("overdueSeconds")).longValue()>=2900);
  assertEquals(false,byId.get(inGrace.taskId().toString()).get("overdue"));assertEquals(false,byId.get(future.taskId().toString()).get("overdue"));
  assertEquals(0L,f.count("SELECT count(*) FROM information_schema.columns WHERE table_name='nursing_tasks' AND column_name ILIKE '%overdue%'"),"overdue is not a stored column");
  // retire the policy: existing tasks keep their snapshot; new ones are refused
  var checker=f.who(Set.of("nursing_policy:review"));
  UUID pid=UUID.fromString(f.str("SELECT policy_id::text FROM nursing_task_policies WHERE category_code='OD-1' AND status='ACTIVE' AND tenant_id=?",f.tenant));
  f.policies(checker).retire(checker,pid,f.now);
  refused("no_active_policy",()->s.create(a,UUID.randomUUID(),make(f,st,"OD-1",100),f.now));
  assertEquals(600,Integer.parseInt(f.str("SELECT grace_seconds::text FROM nursing_tasks WHERE task_id=?",late.taskId())));
  // worklist paging is stable and bounded
  var p1=s.worklist(a,"open",null,st.encounter(),null,null,2);var ids1=((List<?>)p1.get("tasks")).stream().map(o->(String)((Map<?,?>)o).get("taskId")).toList();
  assertEquals(2,ids1.size());assertNotNull(p1.get("nextAfter"));
  var p2=s.worklist(a,"open",null,st.encounter(),null,UUID.fromString((String)p1.get("nextAfter")),2);
  assertEquals(1,((List<?>)p2.get("tasks")).size());assertNull(p2.get("nextAfter"));
  refused("invalid_filter",()->s.worklist(a,"open",null,st.encounter(),null,null,101));
  refused("filter_required",()->s.worklist(a,"all",null,null,null,null,10));
  // ward view goes through the M04 read contract only
  var st2=f.admittedTo(st.ward());
  f.activate("OD-2",0,false,false,null);
  var w2=s.create(a,UUID.randomUUID(),make(f,st2,"OD-2",-10),f.now);
  var ward=s.worklist(a,"open",st.ward(),null,null,null,100);
  assertEquals(4,((List<?>)ward.get("tasks")).size(),"tasks of both encounters of the ward");
  var noBed=f.who(Set.of("nursing_task:read"));
  refused("permission_denied",()->f.tasks(noBed).worklist(noBed,"open",st.ward(),null,null,null,10));
  assertNotNull(w2);
 }

 @Test void overdueCriticalTasksEscalateOnceThroughTheOutboxWithoutPhi()throws Exception{
  var f=fixture();var st=f.admitted();var a=f.who();
  f.activate("CRIT-1",0,true,false,0);f.activate("NONCRIT-1",0,false,false,null);
  var s=f.tasks(a);
  var crit=s.create(a,UUID.randomUUID(),make(f,st,"CRIT-1",-120),f.now);
  var notYet=s.create(a,UUID.randomUUID(),make(f,st,"CRIT-1",3600),f.now);
  var plain=s.create(a,UUID.randomUUID(),make(f,st,"NONCRIT-1",-120),f.now);
  int n=6;var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<List<UUID>>> fs=new ArrayList<>();
  for(int i=0;i<n;i++)fs.add(pool.submit(()->{go.await();return f.tasks(a).escalateOverdue(a,50,f.now);}));
  go.countDown();List<UUID> all=new ArrayList<>();for(var x:fs)all.addAll(x.get(60,TimeUnit.SECONDS));pool.shutdown();
  assertEquals(List.of(crit.taskId()),all,"concurrent sweeps escalate the overdue critical task exactly once");
  assertEquals(1L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='nursing_task.escalation_required'",crit.taskId()));
  assertEquals(0L,f.count("SELECT count(*) FROM clinical_outbox WHERE event_type='nursing_task.escalation_required' AND aggregate_id IN (?,?)",notYet.taskId(),plain.taskId()));
  String payload=f.str("SELECT payload::text FROM clinical_outbox WHERE aggregate_id=? AND event_type='nursing_task.escalation_required'",crit.taskId());
  assertTrue(payload.contains(NursingFixture.AUTH)&&payload.contains("CRIT-1")&&!payload.contains(st.patient().toString())&&!payload.contains(st.encounter().toString()),"PHI-free payload: "+payload);
  assertNotNull(f.str("SELECT escalated_at::text FROM nursing_tasks WHERE task_id=?",crit.taskId()));
  assertTrue(f.tasks(a).escalateOverdue(a,50,f.now).isEmpty(),"set once");
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_task_events WHERE task_id=? AND event_type='ESCALATED'",crit.taskId()));
  var noRole=f.who(Set.of("nursing_task:read"));
  refused("permission_denied",()->f.tasks(noRole).escalateOverdue(noRole,10,f.now));
  refused("invalid_limit",()->s.escalateOverdue(a,0,f.now));
 }

 /** Old tasks nobody closed and tasks of patients who have left never fill the urgent alerts; the limit is the hospital's setting (V1502). */
 @Test void oldTasksAndTasksOfAnEndedStayAreNotAnnounced()throws Exception{
  var f=fixture();var st=f.admitted();var gone=f.admittedTo(st.ward());var a=f.who();
  f.activate("CRIT-2",0,true,false,0);var s=f.tasks(a);
  var fresh=s.create(a,UUID.randomUUID(),make(f,st,"CRIT-2",-120),f.now);
  var old=s.create(a,UUID.randomUUID(),make(f,st,"CRIT-2",-25*3600),f.now);
  var left=s.create(a,UUID.randomUUID(),make(f,gone,"CRIT-2",-120),f.now);
  // As in the hospital: the death is recorded first, then the bed is freed (V1321).
  f.execAdmin("INSERT INTO death_confirmations(tenant_id,facility_id,confirmation_id,encounter_id,patient_id,command_id,identity_confirmed,examined_by_confirmer,no_signs_of_life,cause_direct,manner_code,witness_name,content_digest,confirmed_by,confirmed_at) VALUES(?,?,?,?,?,?,true,true,true,'Synthetic cause','NATURAL','Synthetic witness',?,?,clock_timestamp())",
   f.tenant,f.fac,UUID.randomUUID(),gone.encounter(),gone.patient(),UUID.randomUUID(),"0".repeat(64),UUID.randomUUID());
  f.execAdmin("UPDATE bed_assignments SET release_command_id=?,released_at=clock_timestamp(),released_by=?,release_reason='DECEASED' WHERE encounter_id=?",UUID.randomUUID(),UUID.randomUUID(),gone.encounter());
  assertEquals(List.of(fresh.taskId()),s.escalateOverdue(a,50,f.now),"only the task of today and of a patient who is here");
  assertEquals(2L,f.count("SELECT count(*) FROM nursing_tasks WHERE task_id IN (?,?) AND escalated_at IS NULL AND status IN ('PLANNED','ASSIGNED')",old.taskId(),left.taskId()),"they stay open on the lists");
  // The hospital allows two days: the older task is announced, the one of the ended stay still not.
  var admin=f.who(Set.of(NursingTaskReminders.CHANGE));var settings=new NursingTaskReminders(f.scoped(admin)::open,NursingFixture.AUTH);
  assertEquals(24,settings.settings(admin).get("overdueAlertHours"));
  UUID cmd=UUID.randomUUID();
  refused("invalid_settings",()->settings.change(admin,UUID.randomUUID(),0L,15,0,"HOSPITAL_POLICY",f.now));
  refused("invalid_settings",()->settings.change(admin,UUID.randomUUID(),0L,15,721,"HOSPITAL_POLICY",f.now));
  assertEquals(1L,settings.change(admin,cmd,0L,15,48,"HOSPITAL_POLICY",f.now).version());
  assertTrue(settings.change(admin,cmd,0L,15,48,"HOSPITAL_POLICY",f.now).replayed());
  refused("command_id_reused",()->settings.change(admin,cmd,0L,15,72,"HOSPITAL_POLICY",f.now));
  // A change of the reminder time alone keeps the hospital's limit.
  settings.change(admin,UUID.randomUUID(),1L,30,"HOSPITAL_POLICY",f.now);
  assertEquals(48,settings.settings(admin).get("overdueAlertHours"));
  assertEquals(List.of(old.taskId()),s.escalateOverdue(a,50,f.now));
  assertEquals(List.of(),s.escalateOverdue(a,50,f.now));
 }

 @Test void completionAndAssignmentRacesAdmitExactlyOneOutcome()throws Exception{
  var f=fixture();var st=f.admitted();var lead=f.who();var nurse=f.who();f.shifts.put(nurse.actorId());
  f.activate("RACE-1",60,false,false,null);
  var t=f.tasks(lead).create(lead,UUID.randomUUID(),make(f,st,"RACE-1",3600),f.now);
  var as=f.tasks(lead).assign(lead,UUID.randomUUID(),t.taskId(),nurse.actorId(),t.version(),f.now);
  int n=8;var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<String>> fs=new ArrayList<>();
  for(int i=0;i<n;i++){final int k=i;fs.add(pool.submit(()->{go.await();try{
    if(k%2==0)f.tasks(nurse).perform(nurse,UUID.randomUUID(),t.taskId(),as.version(),null,f.now);
    else f.tasks(nurse).notDone(nurse,UUID.randomUUID(),t.taskId(),as.version(),"RACE_REASON",null,f.now);
    return "won";}catch(NursingDb.Refused e){return e.code();}}));}
  go.countDown();int won=0;Set<String> losers=new TreeSet<>();for(var x:fs){String r=x.get(60,TimeUnit.SECONDS);if(r.equals("won"))won++;else losers.add(r);}pool.shutdown();
  assertEquals(1,won,"exactly one outcome is recorded");
  assertTrue(Set.of("task_state","version_conflict").containsAll(losers),"losers get a stable refusal: "+losers);
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_task_events WHERE task_id=? AND event_type IN ('PERFORMED','NOT_DONE')",t.taskId()));
  // replaying the winning command id after the race is idempotent, a different command is refused
  var ev=f.str("SELECT command_id::text FROM nursing_task_events WHERE task_id=? AND event_type IN ('PERFORMED','NOT_DONE')",t.taskId());
  String type=f.str("SELECT event_type FROM nursing_task_events WHERE task_id=? AND event_type IN ('PERFORMED','NOT_DONE')",t.taskId());
  if(type.equals("PERFORMED"))assertTrue(f.tasks(nurse).perform(nurse,UUID.fromString(ev),t.taskId(),as.version(),null,f.now).replayed());
  // concurrent re-assignment to two different nurses with the same version: one wins
  var lead2=f.who();var n1=f.who();var n2=f.who();f.shifts.put(n1.actorId());f.shifts.put(n2.actorId());
  var t2=f.tasks(lead).create(lead,UUID.randomUUID(),make(f,st,"RACE-1",3600),f.now);
  var pool2=Executors.newFixedThreadPool(2);var go2=new CountDownLatch(1);
  var r1=pool2.submit(()->{go2.await();try{f.tasks(lead).assign(lead,UUID.randomUUID(),t2.taskId(),n1.actorId(),t2.version(),f.now);return "ok";}catch(NursingDb.Refused e){return e.code();}});
  var r2=pool2.submit(()->{go2.await();try{f.tasks(lead2).assign(lead2,UUID.randomUUID(),t2.taskId(),n2.actorId(),t2.version(),f.now);return "ok";}catch(NursingDb.Refused e){return e.code();}});
  go2.countDown();var res=new TreeSet<>(List.of(r1.get(60,TimeUnit.SECONDS),r2.get(60,TimeUnit.SECONDS)));pool2.shutdown();
  assertEquals(new TreeSet<>(List.of("ok","version_conflict")),res);
  assertNull(f.str("SELECT nursing_audit_chain_first_break(?,?)::text",f.tenant,f.fac),"concurrent commands never fork or break the audit chain");
  assertEquals(f.count("SELECT count(*) FROM nursing_audit_chain WHERE tenant_id=?",f.tenant),f.count("SELECT max(seq) FROM nursing_audit_chain WHERE tenant_id=?",f.tenant),"gapless sequence");
  try(Connection c=NursingFixture.runtime()){
   c.setAutoCommit(false);org.medicuria.facility.ScopedDbTransaction.bind(c,lead);
   for(String sql:List.of("UPDATE nursing_audit_chain SET operation='nursing_task.forged'","DELETE FROM nursing_audit_chain","INSERT INTO nursing_audit_chain (tenant_id,facility_id,seq,event_id,actor_id,operation,aggregate_type,aggregate_id,authorization_ref,occurred_at,prev_hash,entry_hash) VALUES (gen_random_uuid(),gen_random_uuid(),1,gen_random_uuid(),gen_random_uuid(),'nursing_task.x','t',gen_random_uuid(),'SYN-TEST-AUTH-0001',now(),repeat('a',64),repeat('b',64))"))
    assertThrows(SQLException.class,()->{try(Statement s=c.createStatement()){s.execute(sql);}},sql);
   c.rollback();
  }
  // a tampered row is detected by the verifier (admin simulates a privileged tamper, trigger disabled for the test only)
  f.execAdmin("ALTER TABLE nursing_audit_chain DISABLE TRIGGER nursing_audit_chain_immutable");
  try{
   f.execAdmin("UPDATE nursing_audit_chain SET operation='nursing_task.tampered' WHERE tenant_id=? AND seq=2",f.tenant);
   assertEquals("2",f.str("SELECT nursing_audit_chain_first_break(?,?)::text",f.tenant,f.fac));
  }finally{f.execAdmin("ALTER TABLE nursing_audit_chain ENABLE TRIGGER nursing_audit_chain_immutable");}
 }

 @Test void isolationRolesAndPlanLinkage()throws Exception{
  var f=fixture();var st=f.admitted();var a=f.who();f.activate("ISO-1",60,false,false,null);
  var t=f.tasks(a).create(a,UUID.randomUUID(),make(f,st,"ISO-1",3600),f.now);
  for(var other:List.of(f.who(f.tenant,f.fac2,NursingFixture.ALL),f.who(f.tenant2,f.fac3,NursingFixture.ALL))){
   f.shifts.put(other.actorId());
   refused("not_found",()->f.tasks(other).get(other,t.taskId()));
   refused("not_found",()->f.tasks(other).cancel(other,UUID.randomUUID(),t.taskId(),t.version(),"NOT_MY_FACILITY",f.now));
   refused("not_found",()->f.tasks(other).perform(other,UUID.randomUUID(),t.taskId(),t.version(),null,f.now));
   assertTrue(((List<?>)f.tasks(other).worklist(other,"open",null,st.encounter(),null,null,10).get("tasks")).isEmpty());
   refused("encounter_not_in_bed",()->f.tasks(other).create(other,UUID.randomUUID(),make(f,st,"ISO-1",100),f.now));
  }
  var readOnly=f.who(Set.of("nursing_task:read"));
  for(Runnable r:List.<Runnable>of(()->f.tasks(readOnly).create(readOnly,UUID.randomUUID(),make(f,st,"ISO-1",1),f.now),()->f.tasks(readOnly).assign(readOnly,UUID.randomUUID(),t.taskId(),UUID.randomUUID(),1,f.now),
    ()->f.tasks(readOnly).cancel(readOnly,UUID.randomUUID(),t.taskId(),1,"NOT_ALLOWED",f.now),()->f.tasks(readOnly).verify(readOnly,UUID.randomUUID(),t.taskId(),1,f.now)))refused("permission_denied",r);
  // a task may only point at an ACTIVE plan of the SAME encounter and patient
  var p=f.plans(a);var d=p.createDraft(a,UUID.randomUUID(),st.encounter(),st.patient(),NursingFixture.contentMap("v1"),f.now);
  var draftLink=new NursingTaskJdbc.Create(st.encounter(),st.patient(),d.planId(),f.cat("ISO-1"),"x","ROUTINE",f.now.plusSeconds(60));
  refused("invalid_care_plan",()->f.tasks(a).create(a,UUID.randomUUID(),draftLink,f.now));
  f.publishByOther(d.planId(),d.version());
  assertNotNull(f.tasks(a).create(a,UUID.randomUUID(),draftLink,f.now).taskId());
  var st2=f.admitted();
  refused("invalid_care_plan",()->f.tasks(a).create(a,UUID.randomUUID(),new NursingTaskJdbc.Create(st2.encounter(),st2.patient(),d.planId(),f.cat("ISO-1"),"x","ROUTINE",f.now.plusSeconds(60)),f.now));
  refused("encounter_not_in_bed",()->f.tasks(a).create(a,UUID.randomUUID(),new NursingTaskJdbc.Create(UUID.randomUUID(),st.patient(),null,f.cat("ISO-1"),"x","ROUTINE",f.now.plusSeconds(60)),f.now));
 }
}
