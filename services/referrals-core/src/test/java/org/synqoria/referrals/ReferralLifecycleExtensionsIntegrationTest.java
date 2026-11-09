package org.synqoria.referrals;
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
import static org.synqoria.referrals.ReferralApplication.*;
import static org.synqoria.referrals.ReferralStore.*;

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
 private DriverManagerDataSource ds(String user,String password){return new DriverManagerDataSource(System.getenv("SYNQORIA_M16_TEST_JDBC_URL"),user,password);}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("SYNQORIA_M16_PG_TEST")));
  var adminDb=ds(System.getenv("SYNQORIA_M16_TEST_ADMIN_USER"),System.getenv("SYNQORIA_M16_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='synqoria_referral_runtime') "+
   "THEN CREATE ROLE synqoria_referral_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm16-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS synqoria_referral CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement()){
   for(String f:List.of("V001__m16_referral_transition_evidence.sql","V002__m16_recorded_lifecycle_guards.sql","V003__m16_links_reasons_withdraw_escalation.sql"))
    s.execute(Files.readString(Path.of("db","migration",f)));
  }
  var runtime=ds("synqoria_referral_runtime","m16-ci-only");
  store=new ReferralStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"synqoria_referral_runtime",e->{});
 }
 private UUID proof(UUID patient,String kind,UUID referral,UUID recipient){
  UUID id=key();
  admin.update("INSERT INTO synqoria_referral.authority_proofs(proof_id,cell_id,facility_id,patient_ref,referral_id,recipient_facility,kind,external_actor,issuer,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,?,clock_timestamp()-interval '5 minutes',clock_timestamp()+interval '5 hours',repeat('a',64))",id,CELL,FAC,patient,referral,recipient,kind,ISSUER,"synthetic-independent-issuer");
  return id;
 }
 private UUID draft(){
  return id(store.create(actor(CREATOR,"m16:create"),key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW","b".repeat(64),proof(PATIENT,"PATIENT_CONSENT",null,DEST))));
 }
 private UUID authorized(){UUID id=draft();store.act(actor(AUTHOR,"m16:authorize"),key(),id,"authorize",new Action(1,null));return id;}
 private UUID sent(){UUID id=authorized();store.act(actor(SENDER,"m16:send"),key(),id,"send",new Action(2,null));return id;}
 private String status(UUID id){return admin.queryForObject("SELECT status FROM synqoria_referral.referrals WHERE id=?",String.class,id);}
 private long version(UUID id){return admin.queryForObject("SELECT version FROM synqoria_referral.referrals WHERE id=?",Long.class,id);}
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
  assertEquals("SENT_IN_ERROR",admin.queryForObject("SELECT reason_code FROM synqoria_referral.transition_events WHERE referral_id=? AND to_status='WITHDRAWN'",String.class,id));
  problem("invalid_transition",()->store.act(actor(AUTHOR,"m16:authorize"),key(),id,"authorize",new Action(4,null)));
  problem("invalid_transition",()->store.act(who,key(),id,"withdraw",new Action(4,null,"SENT_IN_ERROR")));
  UUID accepted=sent();
  store.act(actor(UUID.randomUUID(),"m16:receiving_review"),key(),accepted,"accept",new Action(3,proof(PATIENT,"RECEIVING_DECISION",accepted,DEST)));
  problem("invalid_transition",()->store.act(who,key(),accepted,"withdraw",new Action(4,null,"SENT_IN_ERROR")));
  UUID early=authorized();
  assertEquals("WITHDRAWN",body(store.act(who,key(),early,"withdraw",new Action(2,null,"PATIENT_DECLINED"))).get("status"));
  UUID draft=draft();
  problem("invalid_transition",()->store.act(who,key(),draft,"withdraw",new Action(1,null,"PATIENT_DECLINED")));
 }

 @Test void theDatabaseItselfRequiresAReasonForWithdrawalAndForbidsUnauditedBypass()throws Exception{
  UUID id=sent();
  // direct SQL as the restricted role: version bump without a history/audit/outbox/reason row is refused at commit
  var runtime=ds("synqoria_referral_runtime","m16-ci-only");
  try(Connection c=runtime.getConnection()){
   c.setAutoCommit(false);
   try(Statement s=c.createStatement()){
    s.execute("SELECT set_config('synqoria.cell','"+CELL+"',true),set_config('synqoria.facility','"+FAC+"',true)");
    s.execute("UPDATE synqoria_referral.referrals SET status='WITHDRAWN',version=version+1 WHERE id='"+id+"'");
    assertThrows(SQLException.class,c::commit);
   }
  }
  assertEquals("SENT",status(id));
 }

 @Test void reasonsAreRecordedOnDecisionsAndCancellationsWhenGiven()throws Exception{
  UUID id=sent();
  store.act(actor(UUID.randomUUID(),"m16:receiving_review"),key(),id,"reject",new Action(3,proof(PATIENT,"RECEIVING_DECISION",id,DEST),"CAPACITY_UNAVAILABLE"));
  assertEquals("CAPACITY_UNAVAILABLE",admin.queryForObject("SELECT reason_code FROM synqoria_referral.transition_events WHERE referral_id=? AND to_status='REJECTED'",String.class,id));
  UUID d=draft();store.act(actor(CREATOR,"m16:cancel"),key(),d,"cancel",new Action(1,null,"ENTERED_IN_ERROR"));
  assertEquals("ENTERED_IN_ERROR",admin.queryForObject("SELECT reason_code FROM synqoria_referral.transition_events WHERE referral_id=? AND to_status='CANCELLED'",String.class,d));
  UUID legacy=draft();store.act(actor(CREATOR,"m16:cancel"),key(),legacy,"cancel",new Action(1,null));
  assertNull(admin.queryForObject("SELECT reason_code FROM synqoria_referral.transition_events WHERE referral_id=? AND to_status='CANCELLED'",String.class,legacy),"older clients stay compatible");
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
  assertThrows(DataAccessException.class,()->admin.update("UPDATE synqoria_referral.referral_links SET encounter_ref=? WHERE referral_id=?",UUID.randomUUID(),id),"links are immutable");
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM synqoria_referral.referral_links WHERE referral_id=?",id));
  UUID gone=draft();store.act(actor(CREATOR,"m16:cancel"),key(),gone,"cancel",new Action(1,null));
  problem("referral_terminal",()->store.link(who,key(),gone,new LinkRequest(enc,null)));
  assertEquals(version(id),3L,"linking does not touch the guarded referral row");
 }

 @Test void concurrentLinkAttemptsAdmitExactlyOne()throws Exception{
  UUID id=sent();var who=actor(CREATOR,"m16:link");int n=6;var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<Boolean>> fs=new ArrayList<>();
  for(int i=0;i<n;i++)fs.add(pool.submit(()->{go.await();try{store.link(who,key(),id,new LinkRequest(UUID.randomUUID(),null));return true;}catch(Problem|DataAccessException e){return false;}}));
  go.countDown();int ok=0;for(var f:fs)if(f.get(60,TimeUnit.SECONDS))ok++;pool.shutdown();
  assertEquals(1,ok);assertEquals(1L,count("SELECT count(*) FROM synqoria_referral.referral_links WHERE referral_id=?",id));
 }

 @Test void escalationNeedsAnIndependentAcknowledgementAndBypassesNothing()throws Exception{
  UUID id=sent();long before=version(id);var raise=actor(NURSE,"m16:escalate","m16:read");var ack=actor(CHARGE,"m16:escalation_ack");
  problem("permission_denied",()->store.escalate(actor(NURSE,"m16:read"),key(),id,new EscalationRequest("URGENT","CLINICAL_DETERIORATION")));
  problem("invalid_escalation",()->store.escalate(raise,key(),id,new EscalationRequest("PANIC","CLINICAL_DETERIORATION")));
  var r=store.escalate(raise,key(),id,new EscalationRequest("EMERGENCY","CLINICAL_DETERIORATION"));
  assertEquals(201,r.status());UUID eid=UUID.fromString((String)body(r).get("escalationId"));
  assertEquals("SENT",status(id));assertEquals(before,version(id),"an escalation changes neither status nor version");
  assertEquals(1L,count("SELECT count(*) FROM synqoria_referral.outbox WHERE aggregate_id=? AND event_type='m16.referral.escalated'",id));
  problem("independent_checker_required",()->store.acknowledgeEscalation(actor(NURSE,"m16:escalation_ack"),key(),eid));
  problem("permission_denied",()->store.acknowledgeEscalation(actor(CHARGE,"m16:read"),key(),eid));
  assertEquals(200,store.acknowledgeEscalation(ack,key(),eid).status());
  problem("already_acknowledged",()->store.acknowledgeEscalation(ack,key(),eid));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE synqoria_referral.referral_escalations SET reason_code='OTHER_REASON' WHERE id=?",eid),"history is immutable");
  var list=store.escalations(raise,id);assertEquals(1,list.size());assertEquals("EMERGENCY",list.get(0).get("level"));assertNotNull(list.get(0).get("acknowledged_at"));
  UUID closed=draft();store.act(actor(CREATOR,"m16:cancel"),key(),closed,"cancel",new Action(1,null));
  problem("referral_terminal",()->store.escalate(raise,key(),closed,new EscalationRequest("URGENT","CLINICAL_DETERIORATION")));
 }

 @Test void otherFacilitiesCannotLinkEscalateOrReadAnotherFacilitysReferral()throws Exception{
  UUID id=sent();var stranger=actorAt(FAC_OTHER,UUID.randomUUID(),"m16:link","m16:escalate","m16:escalation_ack","m16:read");
  problem("not_found",()->store.link(stranger,key(),id,new LinkRequest(UUID.randomUUID(),null)));
  problem("not_found",()->store.escalate(stranger,key(),id,new EscalationRequest("URGENT","CLINICAL_DETERIORATION")));
  problem("not_found",()->store.links(stranger,id));
  assertTrue(store.escalations(stranger,id).isEmpty());
  UUID eid=UUID.fromString((String)body(store.escalate(actor(NURSE,"m16:escalate"),key(),id,new EscalationRequest("URGENT","CLINICAL_DETERIORATION"))).get("escalationId"));
  problem("not_found",()->store.acknowledgeEscalation(stranger,key(),eid));
  assertEquals(0L,count("SELECT count(*) FROM synqoria_referral.referral_links WHERE referral_id=?",id));
 }

 @Test void commandIdempotencyAppliesToTheNewCommands()throws Exception{
  UUID id=sent();UUID k=key();var who=actor(NURSE,"m16:escalate");
  var first=store.escalate(who,k,id,new EscalationRequest("URGENT","CLINICAL_DETERIORATION"));
  var again=store.escalate(who,k,id,new EscalationRequest("URGENT","CLINICAL_DETERIORATION"));
  assertEquals(body(first).get("escalationId"),body(again).get("escalationId"),"replay returns the stored response");
  assertEquals(1L,count("SELECT count(*) FROM synqoria_referral.referral_escalations WHERE referral_id=?",id));
  problem("idempotency_collision",()->store.escalate(who,k,id,new EscalationRequest("EMERGENCY","CLINICAL_DETERIORATION")));
 }
}
