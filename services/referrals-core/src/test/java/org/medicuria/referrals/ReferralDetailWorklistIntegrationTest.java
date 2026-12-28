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
class ReferralDetailWorklistIntegrationTest{
 private static final UUID CELL=UUID.fromString("16300000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("16300000-0000-4000-8000-000000000002");
 private static final UUID FAC_OTHER=UUID.fromString("16300000-0000-4000-8000-00000000000a");
 private static final UUID DEST=UUID.fromString("16300000-0000-4000-8000-000000000003");
 private static final UUID PATIENT=UUID.fromString("16300000-0000-4000-8000-000000000004");
 private static final UUID ISSUER=UUID.fromString("16300000-0000-4000-8000-000000000005");
 private static final UUID CREATOR=UUID.fromString("16300000-0000-4000-8000-000000000006");
 private static final UUID AUTHOR=UUID.fromString("16300000-0000-4000-8000-000000000007");
 private static final UUID SENDER=UUID.fromString("16300000-0000-4000-8000-000000000008");
 private static final UUID NURSE=UUID.fromString("16300000-0000-4000-8000-00000000000b");
 private static final UUID CHARGE=UUID.fromString("16300000-0000-4000-8000-00000000000c");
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

 @SuppressWarnings("unchecked")
 @Test void detailHistoryReasonAndStatusFilterAreScopedAndFailClosed(){
  UUID id=sent();
  var reader=actor(CREATOR,"m16:read");
  store.act(actor(CREATOR,"m16:withdraw"),key(),id,"withdraw",new Action(3,null,"SENT_IN_ERROR"));
  var d=store.detail(reader,id);
  assertEquals("WITHDRAWN",d.get("status"));assertEquals("SENT_IN_ERROR",d.get("lastTransitionReason"));
  assertEquals(0L,((Number)d.get("openEscalations")).longValue());assertNull(d.get("link"));
  assertFalse(d.containsKey("consent_proof_id"),"proof ids are not exposed");
  var h=store.transitions(reader,id,10);
  assertEquals("SENT_IN_ERROR",h.get(0).get("reason_code"),"withdraw reason is readable in history");
  problem("permission_denied",()->store.detail(actor(CREATOR,"m16:create"),id));
  problem("not_found",()->store.detail(reader,UUID.randomUUID()));
  problem("not_found",()->store.detail(actorAt(FAC_OTHER,CREATOR,"m16:read"),id));
 }
 /** The history must not wait while somebody decides on the referral. */
 @Test void historyIsShownWhileTheReferralIsLocked()throws Exception{
  UUID id=sent();
  try(Connection writer=admin.getDataSource().getConnection();var lock=writer.prepareStatement("SELECT 1 FROM medicuria_referral.referrals WHERE id=? FOR UPDATE")){
   writer.setAutoCommit(false);lock.setObject(1,id);assertTrue(lock.executeQuery().next());
   var h=assertTimeoutPreemptively(Duration.ofSeconds(10),()->store.transitions(actor(CREATOR,"m16:read"),id,10));
   assertEquals("SENT",h.get(0).get("to_status"));
   writer.rollback();
  }
 }
 @Test void statusFilterAppliesToListAndPage(){
  UUID a=draft(),b=authorized();
  var reader=actor(CREATOR,"m16:read");
  var drafts=store.list(reader,25,"DRAFT");
  assertEquals(1,drafts.size());assertEquals(a,drafts.get(0).get("id"));
  assertEquals(2,store.list(reader,25,null).size());
  var page=(List<Map<String,Object>>)store.page(reader,1,null,"AUTHORIZED").get("items");
  assertEquals(1,page.size());assertEquals(b,page.get(0).get("id"));
  problem("invalid_status",()->store.list(reader,25,"BOGUS'; --"));
  problem("invalid_status",()->store.page(reader,25,null,"bogus"));
  String patient=String.valueOf(page.get(0).get("patient_ref"));
  var ofPatient=(List<Map<String,Object>>)store.page(reader,100,null,null,patient).get("items");
  assertTrue(ofPatient.size()>=1&&ofPatient.stream().allMatch(r->patient.equals(String.valueOf(r.get("patient_ref")))));
  assertEquals(List.of(),store.page(reader,100,null,null,UUID.randomUUID().toString()).get("items"));
  problem("invalid_patient",()->store.page(reader,25,null,null,"x' OR 1=1"));
  assertEquals(0,store.list(actorAt(FAC_OTHER,CREATOR,"m16:read"),25,"DRAFT").size());
 }
}
