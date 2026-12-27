package org.medicuria.referrals;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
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
 * Referrals against a real database: evidence, consent, the right recipient, late answers and hospital isolation. Needs
 * a PostgreSQL 18 admin login in the MEDICURIA_M16_TEST_* variables and MEDICURIA_M16_PG_TEST=1; skipped without them.
 */
class ReferralPgIntegrationTest{
 private static final UUID CELL=UUID.fromString("16000000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("16000000-0000-4000-8000-000000000002");
 private static final UUID DEST=UUID.fromString("16000000-0000-4000-8000-000000000003");
 private static final UUID PATIENT=UUID.fromString("16000000-0000-4000-8000-000000000004");
 private static final UUID ISSUER=UUID.fromString("16000000-0000-4000-8000-000000000005");
 private static final UUID CREATOR=UUID.fromString("16000000-0000-4000-8000-000000000006");
 private static final UUID AUTHOR=UUID.fromString("16000000-0000-4000-8000-000000000007");
 private static final UUID SENDER=UUID.fromString("16000000-0000-4000-8000-000000000008");
 private static final UUID RECEIVER=UUID.fromString("16000000-0000-4000-8000-000000000009");
 private static final UUID TRANSFER=UUID.fromString("16000000-0000-4000-8000-000000000010");
 private static final UUID ATTEND=UUID.fromString("16000000-0000-4000-8000-000000000011");
 private static final UUID CLOSER=UUID.fromString("16000000-0000-4000-8000-000000000012");
 private JdbcTemplate admin;private ReferralStore store;
 private static UUID key(){return UUID.randomUUID();}
 private static Map<String,Object> body(Reply r){
  @SuppressWarnings("unchecked")Map<String,Object> x=(Map<String,Object>)r.body();return x;
 }
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 private Actor actor(UUID id,String permission){return new Actor(id,CELL,FAC,Set.of(permission));}
 private DriverManagerDataSource ds(String user,String password){
  return new DriverManagerDataSource(System.getenv("MEDICURIA_M16_TEST_JDBC_URL"),user,password);
 }
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M16_PG_TEST")));
  var adminDb=ds(System.getenv("MEDICURIA_M16_TEST_ADMIN_USER"),
      System.getenv("MEDICURIA_M16_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_referral_runtime') "+
   "THEN CREATE ROLE medicuria_referral_runtime LOGIN NOINHERIT NOSUPERUSER "+
   "NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm16-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_referral CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement()){
   try(var files=Files.list(Path.of("db","migration"))){for(Path file:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(file));}
  }
  var runtime=ds("medicuria_referral_runtime","m16-ci-only");
  store=new ReferralStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),
   new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_referral_runtime",e->{});
 }
 private UUID proof(UUID ref,String kind,UUID referral,UUID receiver){
  UUID id=key();
  admin.update("INSERT INTO medicuria_referral.authority_proofs "+
   "(proof_id,cell_id,facility_id,patient_ref,referral_id,recipient_facility,kind,"+
   "external_actor,issuer,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,?,?,?,clock_timestamp()-interval '5 minutes',"+
   "clock_timestamp()+interval '5 hours',repeat('a',64))",
   id,CELL,FAC,ref,referral,receiver,kind,ISSUER,"synthetic-independent-issuer");
  return id;
 }
 private Reply create(UUID patient,UUID dest,UUID consent){
  return store.create(actor(CREATOR,"m16:create"),key(),
   new Request(patient,dest,"SPECIALIST_REVIEW","b".repeat(64),consent,"ROUTINE",ReferralTestData.deadline(),List.of()));
 }
 private Reply action(UUID user,UUID referral,long version,String name,UUID proof){
  String permission=switch(name){
   case "authorize"->"m16:authorize";case "send"->"m16:send";
   case "accept","reject"->"m16:receiving_review";case "transfer"->"m16:transfer";
   case "attend"->"m16:attend";case "close"->"m16:close";default->"m16:cancel";
  };
  return store.act(actor(user,permission),key(),referral,name,ReferralTestData.action(name,version,proof));
 }
 @Test void referralNeedsRealScopeEvidenceAndCannotBeReassigned(){
  ReferralTestData.switchOn(admin,CELL,FAC,"referral_second_person");
  UUID consent=proof(PATIENT,"PATIENT_CONSENT",null,DEST);
  var created=create(PATIENT,DEST,consent);
  UUID id=id(created);
  assertEquals("DRAFT",body(created).get("status"));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->
   action(CREATOR,id,1,"authorize",null)).code);
  var auth=action(AUTHOR,id,1,"authorize",null);
  assertEquals("AUTHORIZED",body(auth).get("status"));
  assertEquals("stale_version",assertThrows(Problem.class,()->
   action(SENDER,id,1,"send",null)).code);
  action(SENDER,id,2,"send",null);
  assertEquals("evidence_unavailable",assertThrows(Problem.class,()->
   action(RECEIVER,id,3,"accept",UUID.randomUUID())).code);
  UUID wrong=proof(UUID.randomUUID(),"RECEIVING_DECISION",id,DEST);
  assertEquals("evidence_unavailable",assertThrows(Problem.class,()->
   action(RECEIVER,id,3,"accept",wrong)).code);
  UUID receive=proof(PATIENT,"RECEIVING_DECISION",id,DEST);
  var accepted=action(RECEIVER,id,3,"accept",receive);
  assertEquals("ACCEPTED",body(accepted).get("status"));
  UUID handover=proof(PATIENT,"HANDOVER_RECEIPT",id,DEST);
  var transfer=action(TRANSFER,id,4,"transfer",handover);
  assertEquals("TRANSFERRED",body(transfer).get("status"));
  UUID followup=proof(PATIENT,"FOLLOWUP_VERIFICATION",id,DEST);
  var attended=action(ATTEND,id,5,"attend",followup);
  assertEquals("ATTENDED",body(attended).get("status"));
  var closed=action(CLOSER,id,6,"close",null);
  assertEquals("CLOSED",body(closed).get("status"));
  assertEquals(7,store.transitions(actor(CREATOR,"m16:read"),id,25).size());
  assertEquals(7,admin.queryForObject("SELECT count(*) FROM medicuria_referral.audit_events",Integer.class));
  assertEquals(7,admin.queryForObject("SELECT count(*) FROM medicuria_referral.outbox",Integer.class));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_referral.referrals SET recipient_facility=? WHERE id=?",key(),id));
  assertThrows(DataAccessException.class,()->admin.update(
   "DELETE FROM medicuria_referral.transition_events WHERE referral_id=?",id));
 }
 /** V567: by default the doctor who wrote a referral sends it alone, without a consent proof, and never gains anybody else's referral. */
 @Test void theDoctorSendsTheirOwnReferralAloneByDefault(){
  Actor doctor=new Actor(CREATOR,CELL,FAC,Set.of("m16:create","m16:send")),other=new Actor(AUTHOR,CELL,FAC,Set.of("m16:create","m16:send"));
  UUID id=id(create(PATIENT,DEST,null));
  assertEquals("permission_denied",assertThrows(Problem.class,()->store.act(other,key(),id,"authorize",new Action(1,null))).code);
  store.act(doctor,key(),id,"authorize",new Action(1,null));
  assertEquals("SENT",body(store.act(doctor,key(),id,"send",new Action(2,null))).get("status"));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_referral.referrals WHERE id=? AND authorize_second_person IS FALSE AND send_second_person IS FALSE AND consent_required IS FALSE",Integer.class,id));
  UUID later=id(create(PATIENT,DEST,null));
  ReferralTestData.switchOn(admin,CELL,FAC,"referral_second_person");ReferralTestData.switchOn(admin,CELL,FAC,"referral_consent_required");
  assertEquals("permission_denied",assertThrows(Problem.class,()->store.act(doctor,key(),later,"authorize",new Action(1,null))).code);
  assertEquals("evidence_unavailable",assertThrows(Problem.class,()->action(AUTHOR,later,1,"authorize",null)).code);
  assertEquals("evidence_unavailable",assertThrows(Problem.class,()->create(PATIENT,DEST,null)).code);
 }
 /** V569: a hospital without Medicuria gives no proof; the doctor writes its reply and closes on it. A hospital that uses Medicuria keeps the proofs. */
 @Test void theReplyOfAnOutsideHospitalIsWrittenAndClosesTheReferral(){
  Actor doctor=new Actor(CREATOR,CELL,FAC,Set.of("m16:create","m16:send","m16:close","m16:read"));
  UUID id=id(create(PATIENT,DEST,null));
  store.act(doctor,key(),id,"authorize",new Action(1,null));store.act(doctor,key(),id,"send",new Action(2,null));
  assertEquals(true,store.detail(doctor,id).get("recipientOutside"));
  assertEquals("outside_reply_required",assertThrows(Problem.class,()->store.act(doctor,key(),id,"close-outside",new Action(3,null))).code);
  assertEquals("message_required",assertThrows(Problem.class,()->store.notice(doctor,key(),id,new NoticeRequest("OUTSIDE_REPLY"," ",null,"PATIENT_SEEN",null))).code);
  UUID command=key();var said=new NoticeRequest("OUTSIDE_REPLY","Seen in clinic, control in a month",null,"PATIENT_SEEN",null);
  assertEquals(201,store.notice(doctor,command,id,said).status());store.notice(doctor,command,id,said);
  assertEquals(1,store.notices(doctor,id).size(),"a retry writes no second reply");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_referral.referrals SET status='CLOSED',version=version+1,closed_at=now(),closed_by=?,closed_on_reply=? WHERE id=?",CREATOR,key(),id),"the database asks for a real reply");
  assertEquals("CLOSED",body(store.act(doctor,key(),id,"close-outside",new Action(3,null))).get("status"));
  assertEquals("PATIENT_SEEN",store.detail(doctor,id).get("lastTransitionReason"));
  UUID other=id(create(PATIENT,DEST,null));
  store.act(doctor,key(),other,"authorize",new Action(1,null));store.act(doctor,key(),other,"send",new Action(2,null));
  admin.update("INSERT INTO medicuria_referral.receiving_hospitals(cell_id,facility_id,hospital_id,name,on_medicuria,created_by,updated_by) VALUES(?,?,?,'Synthetic hospital',true,?,?)",CELL,FAC,DEST,CREATOR,CREATOR);
  assertEquals("hospital_on_medicuria",assertThrows(Problem.class,()->store.notice(doctor,key(),other,said)).code);
  assertEquals("hospital_on_medicuria",assertThrows(Problem.class,()->store.act(doctor,key(),other,"close-outside",new Action(3,null))).code);
 }
 @Test void authorizeAndSendRequireAnM32Decision(){
  UUID consent=proof(PATIENT,"PATIENT_CONSENT",null,DEST);
  UUID id=UUID.fromString((String)body(create(PATIENT,DEST,consent)).get("id"));
  for(String denial:List.of("consent_denied","consent_unavailable","consent_not_configured")){
   var runtime=ds("medicuria_referral_runtime","m16-ci-only");
   var refusing=new ReferralStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),
    "medicuria_referral_runtime",e->{throw new org.medicuria.privacyclient.PrivacyGate.Denied(denial);});
   assertEquals(denial,assertThrows(Problem.class,()->refusing.act(actor(AUTHOR,"m16:authorize"),key(),id,"authorize",new Action(1,null))).code);
  }
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_referral.referrals WHERE id=? AND status<>'DRAFT'",Integer.class,id));
 }
 @Test void wrongRecipientAndRevokedConsentFailClosed(){
  ReferralTestData.switchOn(admin,CELL,FAC,"referral_consent_required");
  UUID wrong=proof(PATIENT,"PATIENT_CONSENT",null,UUID.randomUUID());
  assertEquals("evidence_unavailable",assertThrows(Problem.class,()->create(PATIENT,DEST,wrong)).code);
  UUID consent=proof(PATIENT,"PATIENT_CONSENT",null,DEST);
  Reply draft=create(PATIENT,DEST,consent);
  admin.update("UPDATE medicuria_referral.authority_proofs SET revoked_at=clock_timestamp() "+
    "WHERE proof_id=?",consent);
  assertEquals("evidence_unavailable",assertThrows(Problem.class,()->
   action(AUTHOR,id(draft),1,"authorize",null)).code);
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_referral.authority_proofs SET revoked_at=NULL WHERE proof_id=?",consent));
 }
 @Test void reconciliationFencesLateWritesAndSeparatesActors() throws Exception {
  UUID consent=proof(PATIENT,"PATIENT_CONSENT",null,DEST);
  Request req=new Request(PATIENT,DEST,"ORTHOPEDIC_CONSULT","c".repeat(64),consent,"ROUTINE",ReferralTestData.deadline(),List.of());
  Actor creator=actor(CREATOR,"m16:create"), reader=actor(CREATOR,"m16:read");
  UUID command=key();
  var first=store.create(creator,command,req);
  assertEquals(Map.of("outcome","recorded"),store.reconcileCommand(reader,command));
  assertEquals(id(first),id(store.create(creator,command,req)));
  assertEquals(Map.of("outcome","retired"),store.reconcileCommand(actor(AUTHOR,"m16:read"),command));
  UUID unused=key();
  assertEquals(Map.of("outcome","retired"),store.reconcileCommand(reader,unused));
  assertEquals(Map.of("outcome","retired"),store.reconcileCommand(reader,unused));
  assertEquals("idempotency_collision",assertThrows(Problem.class,()->store.create(creator,unused,req)).code);
  assertThrows(Problem.class,()->store.reconcileCommand(creator,command));
  UUID racing=key();
  var start=new java.util.concurrent.CountDownLatch(1);
  try(var workers=java.util.concurrent.Executors.newFixedThreadPool(2)){
   var original=workers.submit(()->{start.await();try{store.create(creator,racing,req);return "recorded";}
    catch(Problem problem){if(!"idempotency_collision".equals(problem.code))throw problem;return "retired";}});
   var reconcile=workers.submit(()->{start.await();return store.reconcileCommand(reader,racing).get("outcome");});
   start.countDown();
   assertEquals(original.get(10,java.util.concurrent.TimeUnit.SECONDS),reconcile.get(10,java.util.concurrent.TimeUnit.SECONDS));
  }
 }
 @Test void isolationIdempotencyAndDatabaseForgeryDenials(){
  UUID consent=proof(PATIENT,"PATIENT_CONSENT",null,DEST);
  UUID key=key();
  Request req=new Request(PATIENT,DEST,"ORTHOPEDIC_CONSULT","c".repeat(64),consent,"ROUTINE",ReferralTestData.deadline(),List.of());
  Actor creator=actor(CREATOR,"m16:create");
  var first=store.create(creator,key,req);
  var replay=store.create(creator,key,req);
  assertEquals(id(first),id(replay));
  assertEquals("idempotency_collision",assertThrows(Problem.class,()->
   store.create(creator,key,new Request(PATIENT,DEST,"OTHER","c".repeat(64),consent,"ROUTINE",ReferralTestData.deadline(),List.of()))).code);
  var foreign=new Actor(CREATOR,CELL,UUID.randomUUID(),Set.of("m16:read"));
  assertTrue(store.list(foreign,10).isEmpty());
  assertEquals(0,new JdbcTemplate(ds("medicuria_referral_runtime","m16-ci-only"))
   .queryForObject("SELECT count(*) FROM medicuria_referral.referrals",Integer.class));
  assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_referral.referrals SET status='AUTHORIZED',version=2,authorized_by=? WHERE id=?",
   AUTHOR,id(first)));
  // V006 added the evidence request ledger and its two-person settings; V007 added statistics_settings; V500-V503 added the drawn
  // register screens, transitions, cases, steps, setting changes and reminders; V563 added referral_notices and V564 register_handoffs, V568 receiving_hospitals (all FORCE RLS).
  assertEquals(22,admin.queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n "+
    "ON n.oid=c.relnamespace WHERE n.nspname='medicuria_referral' AND c.relkind='r' "+
    "AND c.relrowsecurity AND c.relforcerowsecurity",Integer.class));
  assertFalse(admin.queryForObject("SELECT has_table_privilege("+
   "'medicuria_referral_runtime','medicuria_referral.authority_proofs','INSERT')",Boolean.class));
 }
}
