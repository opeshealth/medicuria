package org.medicuria.referrals;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.referrals.ReferralApplication.*;
import static org.medicuria.referrals.ReferralStore.*;

/**
 * M16 production extensions (V003): reason capture, WITHDRAWN, set-once encounter/appointment links, escalations with independent
 * acknowledgement. Real disposable PostgreSQL 18.6 as the restricted runtime role. Synthetic data only.
 */
class ReferralLifecycleExtensionsIntegrationTest{
 private static final UUID CELL=UUID.fromString("16200000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("16200000-0000-4000-8000-000000000002");
 private static final UUID FAC_OTHER=UUID.fromString("16200000-0000-4000-8000-00000000000a");
 private static final UUID DEST=UUID.fromString("16200000-0000-4000-8000-000000000003");
 private static final UUID PATIENT=UUID.fromString("16200000-0000-4000-8000-000000000004");
 private static final UUID ISSUER=UUID.fromString("16200000-0000-4000-8000-000000000005");
 private static final UUID CREATOR=UUID.fromString("16200000-0000-4000-8000-000000000006");
 private static final UUID AUTHOR=UUID.fromString("16200000-0000-4000-8000-000000000007");
 private static final UUID SENDER=UUID.fromString("16200000-0000-4000-8000-000000000008");
 private static final UUID NURSE=UUID.fromString("16200000-0000-4000-8000-00000000000b");
 private static final UUID CHARGE=UUID.fromString("16200000-0000-4000-8000-00000000000c");
 private JdbcTemplate admin;private ReferralStore store;
 private static UUID key(){return UUID.randomUUID();}
 private static Map<String,Object> body(Reply r){@SuppressWarnings("unchecked")Map<String,Object> x=(Map<String,Object>)r.body();return x;}
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 private Actor actor(UUID id,String...permissions){return new Actor(id,CELL,FAC,Set.of(permissions));}
 private Actor actorAt(UUID facility,UUID id,String...permissions){return new Actor(id,CELL,facility,Set.of(permissions));}
 private DriverManagerDataSource ds(String user,String password){return new DriverManagerDataSource(System.getenv("MEDICURIA_M16_TEST_JDBC_URL"),user,password);}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M16_PG_TEST")));
  var adminDb=ds(System.getenv("MEDICURIA_M16_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M16_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_referral_runtime') "+
   "THEN CREATE ROLE medicuria_referral_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm16-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_referral CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement()){
   // Every migration in order, as an installed hospital has them: the store reads tables that later ones add (referral_notices, V563).
   try(var files=Files.list(Path.of("db","migration"))){for(Path file:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(file));}
  }
  var runtime=ds("medicuria_referral_runtime","m16-ci-only");
  store=new ReferralStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_referral_runtime",e->{});
 }
 private UUID proof(UUID patient,String kind,UUID referral,UUID recipient){
  UUID id=key();
  admin.update("INSERT INTO medicuria_referral.authority_proofs(proof_id,cell_id,facility_id,patient_ref,referral_id,recipient_facility,kind,external_actor,issuer,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,?,clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '5 hours',repeat('a',64))",id,CELL,FAC,patient,referral,recipient,kind,ISSUER,"synthetic-independent-issuer");
  return id;
 }
 private UUID draft(){
  return id(store.create(actor(CREATOR,"m16:create"),key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW","b".repeat(64),proof(PATIENT,"PATIENT_CONSENT",null,DEST),"ROUTINE",ReferralTestData.deadline(),List.of())));
 }
 private UUID authorized(){UUID id=draft();store.act(actor(AUTHOR,"m16:authorize"),key(),id,"authorize",new Action(1,null));return id;}
 private UUID sent(){UUID id=authorized();store.act(actor(SENDER,"m16:send"),key(),id,"send",new Action(2,null));return id;}
 private String status(UUID id){return admin.queryForObject("SELECT status FROM medicuria_referral.referrals WHERE id=?",String.class,id);}
 private long version(UUID id){return admin.queryForObject("SELECT version FROM medicuria_referral.referrals WHERE id=?",Long.class,id);}
 private long count(String sql,Object...args){return admin.queryForObject(sql,Long.class,args);}
 private static void problem(String code,org.junit.jupiter.api.function.Executable e){assertEquals(code,assertThrows(Problem.class,e).code);}

 @Test void withdrawIsReasonedTerminalAndOnlyBeforeAnyDecision()throws Exception{
  UUID id=sent();var who=actor(CREATOR,"m16:withdraw");
  problem("reason_required",()->store.act(who,key(),id,"withdraw",new Action(3,null)));
  problem("invalid_reason_code",()->store.act(who,key(),id,"withdraw",new Action(3,null,"not a code!")));
  problem("permission_denied",()->store.act(actor(CREATOR,"m16:cancel"),key(),id,"withdraw",new Action(3,null,"SENT_IN_ERROR")));
  assertEquals("SENT",status(id),"refusals changed nothing");
  var r=store.act(who,key(),id,"withdraw",new Action(3,null,"SENT_IN_ERROR"));
  assertEquals("WITHDRAWN",body(r).get("status"));assertEquals("WITHDRAWN",status(id));
  assertEquals("SENT_IN_ERROR",admin.queryForObject("SELECT reason_code FROM medicuria_referral.transition_events WHERE referral_id=? AND to_status='WITHDRAWN'",String.class,id));
  problem("invalid_transition",()->store.act(actor(AUTHOR,"m16:authorize"),key(),id,"authorize",new Action(4,null)));
  problem("invalid_transition",()->store.act(who,key(),id,"withdraw",new Action(4,null,"SENT_IN_ERROR")));
  UUID accepted=sent();
  store.act(actor(UUID.randomUUID(),"m16:receiving_review"),key(),accepted,"accept",ReferralTestData.action("accept",3,proof(PATIENT,"RECEIVING_DECISION",accepted,DEST)));
  problem("invalid_transition",()->store.act(who,key(),accepted,"withdraw",new Action(4,null,"SENT_IN_ERROR")));
  UUID early=authorized();
  assertEquals("WITHDRAWN",body(store.act(who,key(),early,"withdraw",new Action(2,null,"PATIENT_DECLINED"))).get("status"));
  UUID draft=draft();
  problem("invalid_transition",()->store.act(who,key(),draft,"withdraw",new Action(1,null,"PATIENT_DECLINED")));
 }

 @Test void theDatabaseItselfRequiresAReasonForWithdrawalAndForbidsUnauditedBypass()throws Exception{
  UUID id=sent();
  // direct SQL as the restricted role: version bump without a history/audit/outbox/reason row is refused at commit
  var runtime=ds("medicuria_referral_runtime","m16-ci-only");
  try(Connection c=runtime.getConnection()){
   c.setAutoCommit(false);
   try(Statement s=c.createStatement()){
    s.execute("SELECT set_config('medicuria.cell','"+CELL+"',true),set_config('medicuria.facility','"+FAC+"',true)");
    s.execute("UPDATE medicuria_referral.referrals SET status='WITHDRAWN',version=version+1 WHERE id='"+id+"'");
    assertThrows(SQLException.class,c::commit);
   }
  }
  assertEquals("SENT",status(id));
 }

 @Test void reasonsAreRecordedOnDecisionsAndCancellationsWhenGiven()throws Exception{
  UUID id=sent();
  store.act(actor(UUID.randomUUID(),"m16:receiving_review"),key(),id,"reject",new Action(3,proof(PATIENT,"RECEIVING_DECISION",id,DEST),"CAPACITY_UNAVAILABLE"));
  assertEquals("CAPACITY_UNAVAILABLE",admin.queryForObject("SELECT reason_code FROM medicuria_referral.transition_events WHERE referral_id=? AND to_status='REJECTED'",String.class,id));
  UUID d=draft();store.act(actor(CREATOR,"m16:cancel"),key(),d,"cancel",new Action(1,null,"ENTERED_IN_ERROR"));
  assertEquals("ENTERED_IN_ERROR",admin.queryForObject("SELECT reason_code FROM medicuria_referral.transition_events WHERE referral_id=? AND to_status='CANCELLED'",String.class,d));
  UUID legacy=draft();store.act(actor(CREATOR,"m16:cancel"),key(),legacy,"cancel",new Action(1,null));
  assertNull(admin.queryForObject("SELECT reason_code FROM medicuria_referral.transition_events WHERE referral_id=? AND to_status='CANCELLED'",String.class,legacy),"older clients stay compatible");
  problem("invalid_reason_code",()->store.act(actor(CREATOR,"m16:cancel"),key(),draft(),"cancel",new Action(1,null,"lowercase")));
 }

 @Test void linksAreSetOnceImmutableAndRefusedOnTerminalReferrals()throws Exception{
  UUID id=sent();UUID enc=UUID.randomUUID(),appt=UUID.randomUUID();var who=actor(CREATOR,"m16:link","m16:read");
  problem("permission_denied",()->store.link(actor(CREATOR,"m16:read"),key(),id,new LinkRequest(enc,appt)));
  problem("invalid_link",()->store.link(who,key(),id,new LinkRequest(null,null)));
  problem("not_found",()->store.links(who,id));
  assertEquals(201,store.link(who,key(),id,new LinkRequest(enc,appt)).status());
  assertEquals(enc.toString(),store.links(who,id).get("encounterRef"));assertEquals(appt.toString(),store.links(who,id).get("appointmentRef"));
  problem("already_linked",()->store.link(who,key(),id,new LinkRequest(UUID.randomUUID(),null)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_referral.referral_links SET encounter_ref=? WHERE referral_id=?",UUID.randomUUID(),id),"links are immutable");
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_referral.referral_links WHERE referral_id=?",id));
  UUID gone=draft();store.act(actor(CREATOR,"m16:cancel"),key(),gone,"cancel",new Action(1,null));
  problem("referral_terminal",()->store.link(who,key(),gone,new LinkRequest(enc,null)));
  assertEquals(version(id),3L,"linking does not touch the guarded referral row");
 }

 @Test void concurrentLinkAttemptsAdmitExactlyOne()throws Exception{
  UUID id=sent();var who=actor(CREATOR,"m16:link");int n=6;var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<Boolean>> fs=new ArrayList<>();
  for(int i=0;i<n;i++)fs.add(pool.submit(()->{go.await();try{store.link(who,key(),id,new LinkRequest(UUID.randomUUID(),null));return true;}catch(Problem|DataAccessException e){return false;}}));
  go.countDown();int ok=0;for(var f:fs)if(f.get(60,TimeUnit.SECONDS))ok++;pool.shutdown();
  assertEquals(1,ok);assertEquals(1L,count("SELECT count(*) FROM medicuria_referral.referral_links WHERE referral_id=?",id));
 }

 @Test void escalationNeedsAnIndependentAcknowledgementAndBypassesNothing()throws Exception{
  UUID id=sent();long before=version(id);var raise=actor(NURSE,"m16:escalate","m16:read");var ack=actor(CHARGE,"m16:escalation_ack");
  problem("permission_denied",()->store.escalate(actor(NURSE,"m16:read"),key(),id,new EscalationRequest("URGENT","CLINICAL_DETERIORATION")));
  problem("invalid_escalation",()->store.escalate(raise,key(),id,new EscalationRequest("PANIC","CLINICAL_DETERIORATION")));
  var r=store.escalate(raise,key(),id,new EscalationRequest("EMERGENCY","CLINICAL_DETERIORATION"));
  assertEquals(201,r.status());UUID eid=UUID.fromString((String)body(r).get("escalationId"));
  assertEquals("SENT",status(id));assertEquals(before,version(id),"an escalation changes neither status nor version");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_referral.outbox WHERE aggregate_id=? AND event_type='m16.referral.escalated'",id));
  problem("independent_checker_required",()->store.acknowledgeEscalation(actor(NURSE,"m16:escalation_ack"),key(),eid));
  problem("permission_denied",()->store.acknowledgeEscalation(actor(CHARGE,"m16:read"),key(),eid));
  assertEquals(200,store.acknowledgeEscalation(ack,key(),eid).status());
  problem("already_acknowledged",()->store.acknowledgeEscalation(ack,key(),eid));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_referral.referral_escalations SET reason_code='OTHER_REASON' WHERE id=?",eid),"history is immutable");
  var list=store.escalations(raise,id);assertEquals(1,list.size());assertEquals("EMERGENCY",list.get(0).get("level"));assertNotNull(list.get(0).get("acknowledged_at"));
  UUID closed=draft();store.act(actor(CREATOR,"m16:cancel"),key(),closed,"cancel",new Action(1,null));
  problem("referral_terminal",()->store.escalate(raise,key(),closed,new EscalationRequest("URGENT","CLINICAL_DETERIORATION")));
 }

 /** V570: another person confirms an escalation until the hospital decides that one is enough; the row keeps the rule that was in force. */
 @Test void theHospitalMayLetTheSamePersonConfirmAnEscalation(){
  UUID id=sent();var both=actor(NURSE,"m16:escalate","m16:escalation_ack","m16:read");
  UUID eid=UUID.fromString((String)body(store.escalate(both,key(),id,new EscalationRequest("URGENT","CLINICAL_DETERIORATION"))).get("escalationId"));
  problem("independent_checker_required",()->store.acknowledgeEscalation(both,key(),eid));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_referral.referral_escalations SET acknowledged_by=raised_by,acknowledged_at=now(),second_person_required=false WHERE id=?",eid),"the database refuses it too, whatever stamp is sent");
  UUID change=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_referral.register_setting_changes(id,cell_id,facility_id,setting_key,value,reason,proposed_by,command_id) VALUES(?,?,?,'referral_escalation_second_person',false,'small hospital',?,?)",change,CELL,FAC,NURSE,UUID.randomUUID());
  admin.update("UPDATE medicuria_referral.register_setting_changes SET status='APPROVED',decided_by=?,decided_at=clock_timestamp() WHERE id=?",CHARGE,change);
  assertEquals(200,store.acknowledgeEscalation(both,key(),eid).status());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_referral.referral_escalations WHERE id=? AND acknowledged_by=raised_by AND second_person_required IS FALSE",eid));
 }

 @Test void otherFacilitiesCannotLinkEscalateOrReadAnotherFacilitysReferral()throws Exception{
  UUID id=sent();var stranger=actorAt(FAC_OTHER,UUID.randomUUID(),"m16:link","m16:escalate","m16:escalation_ack","m16:read");
  problem("not_found",()->store.link(stranger,key(),id,new LinkRequest(UUID.randomUUID(),null)));
  problem("not_found",()->store.escalate(stranger,key(),id,new EscalationRequest("URGENT","CLINICAL_DETERIORATION")));
  problem("not_found",()->store.links(stranger,id));
  assertTrue(store.escalations(stranger,id).isEmpty());
  UUID eid=UUID.fromString((String)body(store.escalate(actor(NURSE,"m16:escalate"),key(),id,new EscalationRequest("URGENT","CLINICAL_DETERIORATION"))).get("escalationId"));
  problem("not_found",()->store.acknowledgeEscalation(stranger,key(),eid));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_referral.referral_links WHERE referral_id=?",id));
 }

 @Test void commandIdempotencyAppliesToTheNewCommands()throws Exception{
  UUID id=sent();UUID k=key();var who=actor(NURSE,"m16:escalate");
  var first=store.escalate(who,k,id,new EscalationRequest("URGENT","CLINICAL_DETERIORATION"));
  var again=store.escalate(who,k,id,new EscalationRequest("URGENT","CLINICAL_DETERIORATION"));
  assertEquals(body(first).get("escalationId"),body(again).get("escalationId"),"replay returns the stored response");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_referral.referral_escalations WHERE referral_id=?",id));
  problem("idempotency_collision",()->store.escalate(who,k,id,new EscalationRequest("EMERGENCY","CLINICAL_DETERIORATION")));
 }
 private static final UUID RECEIVER=UUID.fromString("16200000-0000-4000-8000-00000000000d");
 private Action rejection(UUID id,long version){return ReferralTestData.action("reject",version,proof(PATIENT,"RECEIVING_DECISION",id,DEST));}
 private UUID rejected(){UUID id=sent();store.act(actor(RECEIVER,"m16:receiving_review"),key(),id,"reject",rejection(id,3));return id;}
 private String owner(UUID id){return admin.queryForObject("SELECT owner_side FROM medicuria_referral.referrals WHERE id=?",String.class,id);}

 @Test void rejectRequiresAReasonAtTheServiceAndTheDatabase()throws Exception{
  UUID id=sent();var who=actor(RECEIVER,"m16:receiving_review");
  UUID decision=proof(PATIENT,"RECEIVING_DECISION",id,DEST);
  problem("reason_required",()->store.act(who,key(),id,"reject",new Action(3,decision)));
  problem("invalid_reason_code",()->store.act(who,key(),id,"reject",new Action(3,decision,"lowercase")));
  assertEquals("SENT",status(id),"a refused rejection changes nothing");
  assertThrows(org.springframework.transaction.TransactionSystemException.class,()->new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(admin.getDataSource())).executeWithoutResult(s->{
   admin.update("INSERT INTO medicuria_referral.transition_events(id,cell_id,facility_id,referral_id,from_status,to_status,actor_id,version) VALUES(?,?,?,?,'SENT','REJECTED',?,4)",key(),CELL,FAC,id,RECEIVER);
   UUID event=key();
   admin.update("INSERT INTO medicuria_referral.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,'REJECTED',4,?,?)",event,CELL,FAC,id,RECEIVER,key());
   admin.update("INSERT INTO medicuria_referral.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,'m16.referral.REJECTED','{}'::jsonb)",event,CELL,FAC,id);
   admin.update("UPDATE medicuria_referral.referrals SET status='REJECTED',version=4,acceptance_actor=?,receiving_proof_id=?,decision='REJECTED' WHERE id=?",RECEIVER,decision,id);
  }),"the deferred trigger refuses a rejection with no recorded reason, even for the schema owner");
  assertEquals("SENT",status(id));
 }

 @Test void rejectionReturnsOwnershipAndTheReferringTeamMustActOnIt()throws Exception{
  UUID id=sent();
  assertEquals("REFERRING",owner(id));
  UUID accepted=sent();
  store.act(actor(RECEIVER,"m16:receiving_review"),key(),accepted,"accept",ReferralTestData.action("accept",3,proof(PATIENT,"RECEIVING_DECISION",accepted,DEST)));
  assertEquals("RECEIVING",owner(accepted),"acceptance gives the receiving team ownership");
  store.act(actor(RECEIVER,"m16:receiving_review"),key(),id,"reject",rejection(id,3));
  assertEquals("REJECTED",status(id));assertEquals("REFERRING",owner(id));
  var detail=store.detail(actor(CREATOR,"m16:read"),id);
  assertEquals("REFERRING",detail.get("owner_side"));assertEquals("CAPACITY_UNAVAILABLE",detail.get("lastTransitionReason"));
  problem("invalid_transition",()->store.act(actor(RECEIVER,"m16:receiving_review"),key(),id,"accept",ReferralTestData.action("accept",4,proof(PATIENT,"RECEIVING_DECISION",id,DEST))));
 }

 @Test void reopeningRestartsMakerCheckerAndCannotReuseEarlierApprovals()throws Exception{
  ReferralTestData.switchOn(admin,CELL,FAC,"referral_second_person");
  UUID id=rejected();UUID reopener=UUID.randomUUID();
  problem("reason_required",()->store.act(actor(reopener,"m16:create"),key(),id,"reopen",new Action(4,null)));
  problem("permission_denied",()->store.act(actor(reopener,"m16:read"),key(),id,"reopen",new Action(4,null,"REVISED_REQUEST")));
  assertEquals("DRAFT",body(store.act(actor(reopener,"m16:create"),key(),id,"reopen",new Action(4,null,"REVISED_REQUEST"))).get("status"));
  assertEquals("REFERRING",owner(id));
  var row=admin.queryForMap("SELECT authorized_by,sent_by,acceptance_actor,receiving_proof_id,decision,reopened_by FROM medicuria_referral.referrals WHERE id=?",id);
  for(String c:List.of("authorized_by","sent_by","acceptance_actor","receiving_proof_id","decision"))assertNull(row.get(c),c);
  assertEquals(reopener,row.get("reopened_by"));
  problem("independent_checker_required",()->store.act(actor(reopener,"m16:authorize"),key(),id,"authorize",new Action(5,null)));
  problem("independent_checker_required",()->store.act(actor(CREATOR,"m16:authorize"),key(),id,"authorize",new Action(5,null)));
  problem("invalid_transition",()->store.act(actor(SENDER,"m16:send"),key(),id,"send",new Action(5,null)));
  assertEquals("AUTHORIZED",body(store.act(actor(AUTHOR,"m16:authorize"),key(),id,"authorize",new Action(5,null))).get("status"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_referral.transition_events WHERE referral_id=? AND to_status='DRAFT' AND reason_code='REVISED_REQUEST'",id));
 }

 @Test void reopenAndWithdrawOnlyFromRejectedAndReplayIsIdempotent()throws Exception{
  UUID d=draft();
  problem("invalid_transition",()->store.act(actor(CREATOR,"m16:create"),key(),d,"reopen",new Action(1,null,"REVISED_REQUEST")));
  UUID id=rejected();UUID command=key();var who=actor(CREATOR,"m16:withdraw");
  var first=store.act(who,command,id,"withdraw",new Action(4,null,"NO_LONGER_REQUIRED"));
  assertEquals("WITHDRAWN",body(first).get("status"));
  var replay=body(store.act(who,command,id,"withdraw",new Action(4,null,"NO_LONGER_REQUIRED")));
  assertEquals("WITHDRAWN",replay.get("status"),"replay returns the recorded response");assertEquals(5L,((Number)replay.get("version")).longValue());
  assertEquals(5L,version(id));
  problem("invalid_transition",()->store.act(actor(CREATOR,"m16:create"),key(),id,"reopen",new Action(5,null,"REVISED_REQUEST")));
 }

 @Test void concurrentReopensProduceExactlyOneTransition()throws Exception{
  UUID id=rejected();var pool=java.util.concurrent.Executors.newFixedThreadPool(4);
  try{
   var calls=new ArrayList<java.util.concurrent.Callable<String>>();
   for(int i=0;i<4;i++)calls.add(()->{try{return (String)body(store.act(actor(UUID.randomUUID(),"m16:create"),key(),id,"reopen",new Action(4,null,"REVISED_REQUEST"))).get("status");}catch(Problem e){return e.code;}});
   var results=new ArrayList<String>();for(var f:pool.invokeAll(calls))results.add(f.get());
   assertEquals(1,Collections.frequency(results,"DRAFT"),results.toString());
   assertEquals(3,Collections.frequency(results,"stale_version"),results.toString());
  }finally{pool.shutdownNow();}
  assertEquals(5L,version(id));
 }

 @Test void requiredPreparationFieldsAreEnforcedAndStored()throws Exception{
  var who=actor(CREATOR,"m16:create");UUID consent=proof(PATIENT,"PATIENT_CONSENT",null,DEST);String sum="b".repeat(64);
  Instant future=Instant.now().plus(Duration.ofDays(1));
  problem("invalid_urgency",()->store.create(who,key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW",sum,consent,null,future,List.of())));
  problem("invalid_urgency",()->store.create(who,key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW",sum,consent,"SOON",future,List.of())));
  problem("invalid_response_deadline",()->store.create(who,key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW",sum,consent,"URGENT",null,List.of())));
  problem("invalid_response_deadline",()->store.create(who,key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW",sum,consent,"URGENT",Instant.now().minusSeconds(5),List.of())));
  UUID doc=key();
  problem("invalid_attachment",()->store.create(who,key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW",sum,consent,"URGENT",future,List.of(new Attachment(doc,"LAB_REPORT","short")))));
  problem("invalid_attachment",()->store.create(who,key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW",sum,consent,"URGENT",future,List.of(new Attachment(doc,"LAB_REPORT",sum),new Attachment(doc,"LAB_REPORT",sum)))));
  UUID id=id(store.create(who,key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW",sum,consent,"URGENT",future,List.of(new Attachment(doc,"LAB_REPORT",sum)))));
  var detail=store.detail(actor(CREATOR,"m16:read"),id);
  assertEquals("URGENT",detail.get("urgency"));assertNotNull(detail.get("response_deadline"));
  assertEquals(1,((List<?>)detail.get("attachments")).size());
  assertTrue(store.list(actor(CREATOR,"m16:read"),100).stream().anyMatch(r->id.equals(r.get("id"))&&"URGENT".equals(r.get("urgency"))&&r.get("response_deadline")!=null));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_referral.referral_attachments SET kind_code='OTHER_KIND' WHERE referral_id=?",id),"attachments are immutable");
 }

 @Test void stepFieldsAreRequiredAndRecordedOnTheirTransitions()throws Exception{
  UUID id=sent();var receiver=actor(RECEIVER,"m16:receiving_review");
  problem("capacity_required",()->store.act(receiver,key(),id,"accept",new Action(3,proof(PATIENT,"RECEIVING_DECISION",id,DEST))));
  store.act(receiver,key(),id,"accept",ReferralTestData.action("accept",3,proof(PATIENT,"RECEIVING_DECISION",id,DEST)));
  var mover=actor(UUID.randomUUID(),"m16:transfer");UUID handover=proof(PATIENT,"HANDOVER_RECEIPT",id,DEST);
  problem("transport_required",()->store.act(mover,key(),id,"transfer",new Action(4,handover)));
  problem("risks_required",()->store.act(mover,key(),id,"transfer",new Action(4,handover,null,null,"SYNTHETIC_TRANSPORT",null,List.of(),null)));
  problem("outstanding_results_required",()->store.act(mover,key(),id,"transfer",new Action(4,handover,null,null,"SYNTHETIC_TRANSPORT",List.of(),null,null)));
  store.act(mover,key(),id,"transfer",ReferralTestData.action("transfer",4,handover));
  store.act(actor(UUID.randomUUID(),"m16:attend"),key(),id,"attend",new Action(5,proof(PATIENT,"FOLLOWUP_VERIFICATION",id,DEST)));
  var closer=actor(UUID.randomUUID(),"m16:close");
  problem("returned_advice_required",()->store.act(closer,key(),id,"close",new Action(6,null)));
  store.act(closer,key(),id,"close",ReferralTestData.action("close",6,null));
  assertEquals("CLOSED",status(id));
  @SuppressWarnings("unchecked")var details=(List<Map<String,Object>>)store.detail(actor(CREATOR,"m16:read"),id).get("stepDetails");
  assertEquals(3,details.size());
  assertEquals(ReferralTestData.ADVICE,details.get(0).get("returned_advice_sha256"));
  assertEquals("SYNTHETIC_TRANSPORT",details.get(1).get("transport_code"));assertEquals("SYNTHETIC_RISK",details.get(1).get("risk_codes"));
  assertEquals("CAPACITY_CONFIRMED",details.get(2).get("capacity_code"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_referral.transition_details WHERE referral_id=?",id),"step data is append-only");
 }

 @Test void newTablesAreForceRlsAndCrossFacilityIsolated()throws Exception{
  for(String t:List.of("referral_attachments","transition_details")){
   assertEquals(Boolean.TRUE,admin.queryForObject("SELECT relforcerowsecurity FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_referral' AND c.relname=?",Boolean.class,t),t);
   assertEquals(0L,count("SELECT count(*) FROM information_schema.role_table_grants WHERE table_schema='medicuria_referral' AND table_name=? AND grantee='medicuria_referral_runtime' AND privilege_type IN('UPDATE','DELETE','TRUNCATE')",t),t);
  }
  UUID id=sent();
  problem("not_found",()->store.detail(actorAt(FAC_OTHER,CREATOR,"m16:read"),id));
  problem("not_found",()->store.act(actorAt(FAC_OTHER,RECEIVER,"m16:receiving_review"),key(),id,"reject",new Action(3,key(),"CAPACITY_UNAVAILABLE")));
  assertEquals("SENT",status(id));
 }
}
