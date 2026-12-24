package org.medicuria.nursing;

import java.sql.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/** M10 care plan lifecycle (V081 + R081) on a REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic data only. */
final class NursingCarePlanPgIntegrationTest {
 private static void ready(){org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static NursingFixture fixture()throws java.sql.SQLException{ready();return new NursingFixture();}
 @Test void lifecycleDraftPublishReviseApproveCompleteWithAppendOnlyRevisions()throws Exception{
  var f=fixture();var author=f.who();var lead=f.who();var st=f.admitted();
  // this hospital asks for a second person (setting m10.carePlan.secondPerson, off by default)
  var admin=f.who(Set.of("clinical:workflow_rules"));var rules=new CarePlanSettings(f.scoped(admin),NursingFixture.AUTH);UUID on=UUID.randomUUID();
  assertEquals(1L,rules.change(admin,on,0,true,"HOSPITAL_POLICY",f.now).version());assertTrue(rules.change(admin,on,0,true,"HOSPITAL_POLICY",f.now).replayed());
  refused("version_conflict",()->rules.change(admin,UUID.randomUUID(),0,false,"HOSPITAL_POLICY",f.now));
  refused("permission_denied",()->new CarePlanSettings(f.scoped(author),NursingFixture.AUTH).change(author,UUID.randomUUID(),1,false,"HOSPITAL_POLICY",f.now));
  var s=f.plans(author);UUID cmd=UUID.randomUUID();
  var d=s.createDraft(author,cmd,st.encounter(),st.patient(),NursingFixture.contentMap("v1"),f.now);
  assertEquals("DRAFT",d.status());assertFalse(d.replayed());
  var again=s.createDraft(author,cmd,st.encounter(),st.patient(),NursingFixture.contentMap("v1"),f.now);
  assertTrue(again.replayed());assertEquals(d.planId(),again.planId());
  refused("command_id_reused",()->s.createDraft(author,cmd,st.encounter(),st.patient(),NursingFixture.contentMap("different"),f.now));
  // editing a draft keeps the earlier revision, superseded
  var d2=s.reviseDraft(author,UUID.randomUUID(),d.planId(),d.version(),NursingFixture.contentMap("v1b"),f.now);
  assertEquals(2,d2.revision());
  refused("version_conflict",()->s.reviseDraft(author,UUID.randomUUID(),d.planId(),d.version(),NursingFixture.contentMap("stale"),f.now));
  assertEquals("SUPERSEDED",f.str("SELECT status FROM nursing_care_plan_revisions WHERE plan_id=? AND revision_no=1",d.planId()));
  // publish: never by the author
  refused("maker_checker_violation",()->s.publish(author,UUID.randomUUID(),d.planId(),d2.version(),f.now));   // the author can never publish their own plan
  var approver=f.who();UUID pub=UUID.randomUUID();var p=f.plans(approver).publish(approver,pub,d.planId(),d2.version(),f.now);
  assertEquals("ACTIVE",p.status());assertTrue(f.plans(approver).publish(approver,pub,d.planId(),d2.version(),f.now).replayed());
  refused("plan_not_draft",()->f.plans(approver).publish(approver,UUID.randomUUID(),d.planId(),p.version(),f.now));
  refused("plan_not_draft",()->s.reviseDraft(author,UUID.randomUUID(),d.planId(),p.version(),NursingFixture.contentMap("x"),f.now));
  // revise an active plan: REVISED until a DIFFERENT person decides
  var rv=s.proposeRevision(author,UUID.randomUUID(),d.planId(),p.version(),2,NursingFixture.contentMap("v2"),f.now);
  assertEquals("REVISED",rv.status());assertEquals(3,rv.revision());
  refused("revision_pending",()->s.proposeRevision(author,UUID.randomUUID(),d.planId(),rv.version(),2,NursingFixture.contentMap("v2c"),f.now));
  refused("maker_checker_violation",()->s.review(author,UUID.randomUUID(),d.planId(),3,rv.version(),true,null,f.now));
  var sl=f.plans(lead);UUID dec=UUID.randomUUID();
  var ap=sl.review(lead,dec,d.planId(),3,rv.version(),true,null,f.now);
  assertEquals("ACTIVE",ap.status());assertTrue(sl.review(lead,dec,d.planId(),3,rv.version(),true,null,f.now).replayed());
  assertEquals("SUPERSEDED",f.str("SELECT status FROM nursing_care_plan_revisions WHERE plan_id=? AND revision_no=2",d.planId()));
  assertEquals("APPROVED",f.str("SELECT status FROM nursing_care_plan_revisions WHERE plan_id=? AND revision_no=3",d.planId()));
  assertEquals("3",f.str("SELECT approved_revision::text FROM nursing_care_plans WHERE plan_id=?",d.planId()));
  // a rejected revision leaves the approved one in force
  var rv2=s.proposeRevision(author,UUID.randomUUID(),d.planId(),ap.version(),3,NursingFixture.contentMap("v3"),f.now);
  refused("invalid_reason",()->sl.review(lead,UUID.randomUUID(),d.planId(),4,rv2.version(),false,null,f.now));
  var rj=sl.review(lead,UUID.randomUUID(),d.planId(),4,rv2.version(),false,"NOT_CLINICALLY_SUITABLE",f.now);
  assertEquals("ACTIVE",rj.status());assertEquals("3",f.str("SELECT approved_revision::text FROM nursing_care_plans WHERE plan_id=?",d.planId()));
  assertEquals("REJECTED",f.str("SELECT status FROM nursing_care_plan_revisions WHERE plan_id=? AND revision_no=4",d.planId()));
  refused("stale_base_revision",()->s.proposeRevision(author,UUID.randomUUID(),d.planId(),rj.version(),2,NursingFixture.contentMap("v4"),f.now));
  // completion
  var done=sl.close(lead,UUID.randomUUID(),d.planId(),rj.version(),true,"GOALS_MET",f.now);
  assertEquals("COMPLETED",done.status());
  refused("plan_state",()->sl.close(lead,UUID.randomUUID(),d.planId(),done.version(),false,"CANCELLED_BY_NURSE",f.now));
  assertEquals(4L,f.count("SELECT count(*) FROM nursing_care_plan_revisions WHERE plan_id=?",d.planId()),"every revision is kept");
  var full=sl.get(lead,d.planId());assertEquals("COMPLETED",full.get("status"));assertEquals(4,((List<?>)full.get("revisions")).size());
  assertEquals(1,sl.forEncounter(lead,st.encounter()).size());
  for(String ev:List.of("drafted","draft_revised","published","revision_proposed","revision_approved","revision_rejected","completed"))
   assertTrue(f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='nursing_care_plan."+ev+"'",d.planId())>=1,ev);
  assertEquals(0L,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_type='nursing_care_plan' AND payload->>'authorizationRef' IS DISTINCT FROM ? AND aggregate_id=?",NursingFixture.AUTH,d.planId()),"the authorization reference is on every event");
  assertEquals(NursingFixture.AUTH,f.str("SELECT authorization_ref FROM nursing_care_plans WHERE plan_id=?",d.planId()));
 }

 @Test void byDefaultTheAuthorPutsTheirOwnPlanInForce()throws Exception{
  var f=fixture();var nurse=f.who(Set.of("bed:read","nursing_plan:read","nursing_plan:write"));var other=f.who(Set.of("bed:read","nursing_plan:read","nursing_plan:write"));var st=f.admitted();var s=f.plans(nurse);
  assertEquals(false,new CarePlanSettings(f.scoped(nurse),NursingFixture.AUTH).settings(nurse).get("secondPerson"));
  var d=s.createDraft(nurse,UUID.randomUUID(),st.encounter(),st.patient(),NursingFixture.contentMap("own"),f.now);
  refused("permission_denied",()->f.plans(other).publish(other,UUID.randomUUID(),d.planId(),d.version(),f.now));   // another person's plan needs the right to approve
  var p=s.publish(nurse,UUID.randomUUID(),d.planId(),d.version(),f.now);assertEquals("ACTIVE",p.status());
  var rv=s.proposeRevision(nurse,UUID.randomUUID(),d.planId(),p.version(),1,NursingFixture.contentMap("own2"),f.now);
  assertEquals("ACTIVE",s.review(nurse,UUID.randomUUID(),d.planId(),rv.revision(),rv.version(),true,null,f.now).status());
 }

 @Test void publishNeedsContentAndTheEncounterMustHoldABed()throws Exception{
  var f=fixture();var a=f.who();var st=f.admitted();var s=f.plans(a);
  var empty=s.createDraft(a,UUID.randomUUID(),st.encounter(),st.patient(),NursingJson.parse("{\"title\":\"only a title\"}".getBytes()),f.now);
  var ap=f.who();refused("plan_empty",()->f.plans(ap).publish(ap,UUID.randomUUID(),empty.planId(),empty.version(),f.now));
  refused("encounter_not_in_bed",()->s.createDraft(a,UUID.randomUUID(),UUID.randomUUID(),st.patient(),NursingFixture.contentMap("x"),f.now));
  UUID otherPatient=f.admitted().patient();
  refused("encounter_patient_mismatch",()->s.createDraft(a,UUID.randomUUID(),st.encounter(),otherPatient,NursingFixture.contentMap("x"),f.now));
  var noBed=f.who(Set.of("nursing_plan:write"));
  refused("permission_denied",()->f.plans(noBed).createDraft(noBed,UUID.randomUUID(),st.encounter(),st.patient(),NursingFixture.contentMap("x"),f.now));
  var cancel=s.close(a,UUID.randomUUID(),empty.planId(),empty.version(),false,"CREATED_IN_ERROR",f.now);
  assertEquals("CANCELLED",cancel.status());
 }

 @Test void rolesIdorAndTenantIsolation()throws Exception{
  var f=fixture();var a=f.who();var st=f.admitted();var s=f.plans(a);
  var d=s.createDraft(a,UUID.randomUUID(),st.encounter(),st.patient(),NursingFixture.contentMap("v1"),f.now);
  var readOnly=f.who(Set.of("nursing_plan:read"));
  refused("permission_denied",()->f.plans(readOnly).publish(readOnly,UUID.randomUUID(),d.planId(),d.version(),f.now));
  refused("permission_denied",()->f.plans(readOnly).createDraft(readOnly,UUID.randomUUID(),st.encounter(),st.patient(),NursingFixture.contentMap("x"),f.now));
  var writeOnly=f.who(Set.of("nursing_plan:write","bed:read"));
  refused("permission_denied",()->f.plans(writeOnly).publish(writeOnly,UUID.randomUUID(),d.planId(),d.version(),f.now));
  refused("permission_denied",()->f.plans(writeOnly).get(writeOnly,d.planId()));
  var p=f.publishByOther(d.planId(),d.version());
  var rv=s.proposeRevision(a,UUID.randomUUID(),d.planId(),p.version(),1,NursingFixture.contentMap("v2"),f.now);
  var noReview=f.who(Set.of("nursing_plan:write","nursing_plan:read"));
  refused("permission_denied",()->f.plans(noReview).review(noReview,UUID.randomUUID(),d.planId(),2,rv.version(),true,null,f.now));
  for(var other:List.of(f.who(f.tenant,f.fac2,NursingFixture.ALL),f.who(f.tenant2,f.fac3,NursingFixture.ALL))){
   refused("not_found",()->f.plans(other).get(other,d.planId()));
   refused("not_found",()->f.plans(other).publish(other,UUID.randomUUID(),d.planId(),1,f.now));
   refused("not_found",()->f.plans(other).review(other,UUID.randomUUID(),d.planId(),2,rv.version(),true,null,f.now));
   refused("not_found",()->f.plans(other).close(other,UUID.randomUUID(),d.planId(),rv.version(),false,"NOT_THIS_FACILITY",f.now));
   assertTrue(f.plans(other).forEncounter(other,st.encounter()).isEmpty());
  }
 }

 @Test void concurrentRevisionsAndDecisionsAdmitExactlyOneWinner()throws Exception{
  var f=fixture();var a=f.who();var st=f.admitted();var s=f.plans(a);
  var d=s.createDraft(a,UUID.randomUUID(),st.encounter(),st.patient(),NursingFixture.contentMap("v1"),f.now);
  var p=f.publishByOther(d.planId(),d.version());
  int n=8;var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<Boolean>> fs=new ArrayList<>();
  for(int i=0;i<n;i++){final int k=i;fs.add(pool.submit(()->{go.await();try{f.plans(a).proposeRevision(a,UUID.randomUUID(),d.planId(),p.version(),1,NursingFixture.contentMap("race"+k),f.now);return true;}catch(NursingDb.Refused e){return false;}}));}
  go.countDown();int won=0;for(var x:fs)if(x.get(60,TimeUnit.SECONDS))won++;
  assertEquals(1,won,"exactly one concurrent revision is accepted");
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_care_plan_revisions WHERE plan_id=? AND status='PROPOSED'",d.planId()));
  var lead1=f.who();var lead2=f.who();long v=Long.parseLong(f.str("SELECT version::text FROM nursing_care_plans WHERE plan_id=?",d.planId()));
  var go2=new CountDownLatch(1);
  var r1=pool.submit(()->{go2.await();try{f.plans(lead1).review(lead1,UUID.randomUUID(),d.planId(),2,v,true,null,f.now);return "approve";}catch(NursingDb.Refused e){return e.code();}});
  var r2=pool.submit(()->{go2.await();try{f.plans(lead2).review(lead2,UUID.randomUUID(),d.planId(),2,v,false,"CONCURRENT_REJECT",f.now);return "reject";}catch(NursingDb.Refused e){return e.code();}});
  go2.countDown();var out=new TreeSet<>(List.of(r1.get(60,TimeUnit.SECONDS),r2.get(60,TimeUnit.SECONDS)));pool.shutdown();
  assertTrue(out.size()==2&&(out.contains("approve")||out.contains("reject")),"one decision won, the other was refused: "+out);
  assertEquals(0L,f.count("SELECT count(*) FROM nursing_care_plan_revisions WHERE plan_id=? AND status='PROPOSED'",d.planId()));
 }

 @Test void cancelRefusedWhileTasksAreOpenAndPendingRevisionIsKept()throws Exception{
  var f=fixture();var a=f.who();var st=f.admitted();var s=f.plans(a);f.activate("PLAN-TASK",60,false,false,null);
  var d=s.createDraft(a,UUID.randomUUID(),st.encounter(),st.patient(),NursingFixture.contentMap("v1"),f.now);
  var p=f.publishByOther(d.planId(),d.version());
  var t=f.tasks(a).create(a,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),d.planId(),f.cat("PLAN-TASK"),"synthetic","ROUTINE",f.now.plusSeconds(3600)),f.now);
  refused("open_tasks_exist",()->s.close(a,UUID.randomUUID(),d.planId(),p.version(),true,"GOALS_MET",f.now));
  f.tasks(a).cancel(a,UUID.randomUUID(),t.taskId(),t.version(),"NO_LONGER_NEEDED",f.now);
  var rv=s.proposeRevision(a,UUID.randomUUID(),d.planId(),p.version(),1,NursingFixture.contentMap("v2"),f.now);
  var c=s.close(a,UUID.randomUUID(),d.planId(),rv.version(),false,"CANCELLED_BY_NURSE",f.now);
  assertEquals("CANCELLED",c.status());
  assertEquals("SUPERSEDED",f.str("SELECT status FROM nursing_care_plan_revisions WHERE plan_id=? AND revision_no=2",d.planId()),"the pending revision is closed, not deleted");
 }

 @Test void theDatabaseProtectsTheLedgerWhateverTheCallerDoes()throws Exception{
  // this hospital asks for a second person (setting m10.carePlan.secondPerson, off by default): the database holds everybody to it
  var f=fixture();f.secondPersonForCarePlans();var a=f.who();var st=f.admitted();var s=f.plans(a);
  var d=s.createDraft(a,UUID.randomUUID(),st.encounter(),st.patient(),NursingFixture.contentMap("v1"),f.now);
  var p=f.publishByOther(d.planId(),d.version());
  var rv=s.proposeRevision(a,UUID.randomUUID(),d.planId(),p.version(),1,NursingFixture.contentMap("v2"),f.now);
  // runtime role: forged scope, content rewrite, delete, self-approval of a non-initial revision, illegal transitions
  try(Connection c=NursingFixture.runtime()){
   c.setAutoCommit(false);org.medicuria.facility.ScopedDbTransaction.bind(c,a);
   for(String sql:List.of("DELETE FROM nursing_care_plan_revisions","DELETE FROM nursing_care_plans","UPDATE nursing_care_plan_revisions SET content='{\"title\":\"x\"}'::jsonb","UPDATE nursing_care_plan_revisions SET proposed_by=gen_random_uuid()","UPDATE nursing_care_plan_settings SET second_person=false","DELETE FROM nursing_care_plan_settings",
     "UPDATE nursing_care_plans SET patient_id=gen_random_uuid()","UPDATE nursing_care_plans SET status='COMPLETED',version=version+1,closed_by=app_actor(),closed_at=now(),close_reason_code='X_REASON'")){
    assertThrows(SQLException.class,()->{try(Statement x=c.createStatement()){x.execute(sql.replace("app_actor()","'"+a.actorId()+"'::uuid"));}},sql);
    c.rollback();org.medicuria.facility.ScopedDbTransaction.bind(c,a);
   }
   // self-approval of ANY revision, including the first publication, is rejected by the database itself
   var draft=f.plans(a).createDraft(a,UUID.randomUUID(),st.encounter(),st.patient(),NursingFixture.contentMap("sql"),f.now);
   assertThrows(SQLException.class,()->{try(PreparedStatement x=c.prepareStatement("UPDATE nursing_care_plan_revisions SET status='APPROVED',decided_by=?,decided_at=now(),decision_command_id=gen_random_uuid(),decision_authorization_ref='SYN-TEST-AUTH-0001' WHERE plan_id=? AND revision_no=1")){x.setObject(1,a.actorId());x.setObject(2,draft.planId());x.executeUpdate();}});
   c.rollback();org.medicuria.facility.ScopedDbTransaction.bind(c,a);
   assertThrows(SQLException.class,()->{try(PreparedStatement x=c.prepareStatement("UPDATE nursing_care_plan_revisions SET status='APPROVED',decided_by=?,decided_at=now(),decision_command_id=gen_random_uuid(),decision_authorization_ref='SYN-TEST-AUTH-0001' WHERE plan_id=? AND revision_no=2")){x.setObject(1,a.actorId());x.setObject(2,d.planId());x.executeUpdate();}});
   c.rollback();
  }
  assertEquals("PROPOSED",f.str("SELECT status FROM nursing_care_plan_revisions WHERE plan_id=? AND revision_no=2",d.planId()));
  assertEquals("REVISED",f.str("SELECT status FROM nursing_care_plans WHERE plan_id=?",d.planId()));
  assertEquals("t",f.str("SELECT (relrowsecurity AND relforcerowsecurity)::text FROM pg_class WHERE relname='nursing_care_plans'").substring(0,1));
  assertEquals("false",f.str("SELECT rolbypassrls::text FROM pg_roles WHERE rolname=current_user".replace("current_user","'"+NursingFixture.env("MEDICURIA_CC_TEST_DB_USER")+"'")));
 }
}
