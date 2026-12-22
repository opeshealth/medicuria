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
 * MEGA-600 M16: concurrency, isolation, permission and lifecycle negatives against the EXISTING referral store on a real
 * disposable PostgreSQL 18.6 as the restricted runtime role. Complements ReferralPgIntegrationTest (sequential, one cell).
 * Nothing here reimplements referrals. Synthetic data only. Some tests document confirmed gaps by current behaviour.
 */
class ReferralConcurrencyIsolationIntegrationTest{
 private static final UUID CELL=UUID.fromString("16100000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("16100000-0000-4000-8000-000000000002");
 private static final UUID DEST=UUID.fromString("16100000-0000-4000-8000-000000000003");
 private static final UUID PATIENT=UUID.fromString("16100000-0000-4000-8000-000000000004");
 private static final UUID ISSUER=UUID.fromString("16100000-0000-4000-8000-000000000005");
 private static final UUID CREATOR=UUID.fromString("16100000-0000-4000-8000-000000000006");
 private static final UUID AUTHOR=UUID.fromString("16100000-0000-4000-8000-000000000007");
 private static final UUID SENDER=UUID.fromString("16100000-0000-4000-8000-000000000008");
 private static final UUID RECEIVER=UUID.fromString("16100000-0000-4000-8000-000000000009");
 private JdbcTemplate admin;private ReferralStore store;
 private static UUID key(){return UUID.randomUUID();}
 private static Map<String,Object> body(Reply r){@SuppressWarnings("unchecked")Map<String,Object> x=(Map<String,Object>)r.body();return x;}
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 private Actor actor(UUID id,String...permissions){return new Actor(id,CELL,FAC,Set.of(permissions));}
 private DriverManagerDataSource ds(String user,String password){return new DriverManagerDataSource(System.getenv("MEDICURIA_M16_TEST_JDBC_URL"),user,password);}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M16_PG_TEST")));
  var adminDb=ds(System.getenv("MEDICURIA_M16_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M16_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_referral_runtime') "+
   "THEN CREATE ROLE medicuria_referral_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm16-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_referral CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement()){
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
 private Reply create(UUID reasonSuffix){
  return store.create(actor(CREATOR,"m16:create"),key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW","b".repeat(64),proof(PATIENT,"PATIENT_CONSENT",null,DEST),"ROUTINE",ReferralTestData.deadline(),List.of()));
 }
 private String permissionFor(String name){
  return switch(name){case "authorize"->"m16:authorize";case "send"->"m16:send";case "accept","reject"->"m16:receiving_review";case "transfer"->"m16:transfer";case "attend"->"m16:attend";case "close"->"m16:close";default->"m16:cancel";};
 }
 private Reply act(UUID user,UUID referral,long version,String name,UUID proof){return store.act(actor(user,permissionFor(name)),key(),referral,name,ReferralTestData.action(name,version,proof));}
 private UUID sent(){UUID id=id(create(null));act(AUTHOR,id,1,"authorize",null);act(SENDER,id,2,"send",null);return id;}
 private static void problem(String code,org.junit.jupiter.api.function.Executable e){assertEquals(code,assertThrows(Problem.class,e).code);}
 private long count(String sql,Object...args){return admin.queryForObject(sql,Long.class,args);}

 @Test void concurrentDecisionsOnOneSentReferralAdmitExactlyOneWinner()throws Exception{
  UUID id=sent();int n=8;var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<String>> out=new ArrayList<>();
  for(int i=0;i<n;i++){
   String op=i%2==0?"accept":"reject";UUID who=UUID.randomUUID();UUID p=proof(PATIENT,"RECEIVING_DECISION",id,DEST);
   out.add(pool.submit(()->{go.await();try{act(who,id,3,op,p);return "ok";}catch(Problem e){return e.code;}catch(DataAccessException e){return "conflict";}}));
  }
  go.countDown();int ok=0;Set<String> losers=new HashSet<>();for(var f:out){String r=f.get(60,TimeUnit.SECONDS);if(r.equals("ok"))ok++;else losers.add(r);}pool.shutdown();
  assertEquals(1,ok,"exactly one decision wins: "+losers);
  assertTrue(Set.of("stale_version","invalid_transition","conflict").containsAll(losers),"losers are conflicts, not server errors: "+losers);
  assertEquals(1L,count("SELECT count(*) FROM medicuria_referral.transition_events WHERE referral_id=? AND to_status IN('ACCEPTED','REJECTED')",id));
  assertEquals(count("SELECT count(*) FROM medicuria_referral.audit_events"),count("SELECT count(*) FROM medicuria_referral.outbox"));
 }

 @Test void concurrentCreatesWithOneIdempotencyKeyYieldOneReferral()throws Exception{
  UUID consent=proof(PATIENT,"PATIENT_CONSENT",null,DEST);UUID key=key();
  var req=new Request(PATIENT,DEST,"SPECIALIST_REVIEW","d".repeat(64),consent,"ROUTINE",ReferralTestData.deadline(),List.of());
  var pool=Executors.newFixedThreadPool(6);var go=new CountDownLatch(1);List<Future<UUID>> out=new ArrayList<>();
  for(int i=0;i<6;i++)out.add(pool.submit(()->{go.await();return id(store.create(actor(CREATOR,"m16:create"),key,req));}));
  go.countDown();Set<UUID> ids=new HashSet<>();for(var f:out)ids.add(f.get(60,TimeUnit.SECONDS));pool.shutdown();
  assertEquals(1,ids.size(),"every concurrent attempt resolves to the same referral");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_referral.referrals"));
 }

 @Test void everyActionNeedsItsOwnPermissionAndOnlyTheNamedActionsExist()throws Exception{
  UUID id=id(create(null));
  problem("permission_denied",()->store.act(actor(AUTHOR,"m16:send"),key(),id,"authorize",new Action(1,null)));
  problem("permission_denied",()->store.act(actor(AUTHOR,"m16:create"),key(),id,"cancel",new Action(1,null)));
  problem("permission_denied",()->store.create(actor(CREATOR,"m16:read"),key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW","b".repeat(64),UUID.randomUUID(),"ROUTINE",ReferralTestData.deadline(),List.of())));
  problem("permission_denied",()->store.list(actor(CREATOR,"m16:create"),10));
  problem("permission_denied",()->store.transitions(actor(CREATOR,"m16:create"),id,10));
  problem("invalid_action",()->store.act(actor(AUTHOR,"m16:authorize"),key(),id,"resurrect",new Action(1,null)));
  problem("permission_denied",()->store.act(actor(AUTHOR,"m16:authorize"),key(),id,"withdraw",new Action(1,null,"SENT_IN_ERROR")));
  problem("invalid_version",()->store.act(actor(AUTHOR,"m16:authorize"),key(),id,"authorize",new Action(0,null)));
  problem("invalid_limit",()->store.list(actor(CREATOR,"m16:read"),0));
  problem("invalid_limit",()->store.list(actor(CREATOR,"m16:read"),101));
  assertEquals("DRAFT",admin.queryForObject("SELECT status FROM medicuria_referral.referrals WHERE id=?",String.class,id));
 }

 @Test void terminalAndOutOfOrderTransitionsAreRefusedAndEveryStepNeedsADifferentPerson()throws Exception{
  ReferralTestData.switchOn(admin,CELL,FAC,"referral_second_person");
  UUID id=id(create(null));
  problem("invalid_transition",()->act(SENDER,id,1,"send",null));
  problem("invalid_transition",()->act(AUTHOR,id,1,"close",null));
  problem("independent_checker_required",()->act(CREATOR,id,1,"authorize",null));
  act(AUTHOR,id,1,"authorize",null);
  problem("independent_checker_required",()->act(AUTHOR,id,2,"send",null));
  act(SENDER,id,2,"send",null);
  problem("invalid_transition",()->act(AUTHOR,id,3,"cancel",null));
  UUID decision=proof(PATIENT,"RECEIVING_DECISION",id,DEST);
  act(RECEIVER,id,3,"reject",decision);
  problem("invalid_transition",()->act(RECEIVER,id,4,"accept",proof(PATIENT,"RECEIVING_DECISION",id,DEST)));
  problem("invalid_transition",()->act(AUTHOR,id,4,"cancel",null));
  assertEquals("REJECTED",admin.queryForObject("SELECT status FROM medicuria_referral.referrals WHERE id=?",String.class,id));
  UUID draft=id(create(null));act(AUTHOR,draft,1,"cancel",null);
  problem("invalid_transition",()->act(AUTHOR,draft,2,"authorize",null));
 }

 @Test void anotherFacilityAndAnotherCellSeeAndTouchNothing()throws Exception{
  UUID id=sent();
  var otherFacility=new Actor(UUID.randomUUID(),CELL,DEST,Set.of("m16:read","m16:receiving_review","m16:cancel"));
  var otherCell=new Actor(UUID.randomUUID(),UUID.randomUUID(),FAC,Set.of("m16:read","m16:receiving_review","m16:cancel"));
  for(Actor stranger:List.of(otherFacility,otherCell)){
   assertTrue(store.list(stranger,25).isEmpty());
   problem("not_found",()->store.transitions(stranger,id,10));
   problem("not_found",()->store.act(stranger,key(),id,"cancel",new Action(3,null)));
  }
  assertEquals("SENT",admin.queryForObject("SELECT status FROM medicuria_referral.referrals WHERE id=?",String.class,id));
 }

 @Test void proofsOfAnotherPatientOrRecipientOrKindCannotAuthoriseADecision()throws Exception{
  UUID id=sent();
  problem("evidence_unavailable",()->act(RECEIVER,id,3,"accept",proof(UUID.randomUUID(),"RECEIVING_DECISION",id,DEST)));
  problem("evidence_unavailable",()->act(RECEIVER,id,3,"accept",proof(PATIENT,"RECEIVING_DECISION",id,UUID.randomUUID())));
  problem("evidence_unavailable",()->act(RECEIVER,id,3,"accept",proof(PATIENT,"HANDOVER_RECEIPT",id,DEST)));
  problem("evidence_unavailable",()->act(RECEIVER,id,3,"accept",proof(PATIENT,"RECEIVING_DECISION",UUID.randomUUID(),DEST)));
  problem("evidence_unavailable",()->act(RECEIVER,id,3,"accept",null));
  assertEquals("SENT",admin.queryForObject("SELECT status FROM medicuria_referral.referrals WHERE id=?",String.class,id));
  assertEquals(3L,count("SELECT count(*) FROM medicuria_referral.transition_events WHERE referral_id=?",id),"refused decisions left no history");
 }

 @Test void cursorPagesWalkEveryReferralOnceInStableOrderAndRefuseForgedCursors()throws Exception{
  List<String> made=new ArrayList<>();for(int i=0;i<7;i++)made.add(id(create(null)).toString());
  List<String> seen=new ArrayList<>();String cursor=null;int pages=0;
  do{
   var page=store.page(actor(CREATOR,"m16:read"),3,cursor);
   @SuppressWarnings("unchecked") var items=(List<Map<String,Object>>)page.get("items");
   assertTrue(items.size()<=3);items.forEach(r->seen.add(String.valueOf(r.get("id"))));
   cursor=(String)page.get("nextCursor");pages++;
  }while(cursor!=null&&pages<10);
  assertEquals(3,pages);assertEquals(7,seen.size());assertEquals(7,new HashSet<>(seen).size(),"no referral twice");
  assertEquals(new HashSet<>(made),new HashSet<>(seen));
  assertEquals(seen,store.list(actor(CREATOR,"m16:read"),100).stream().map(r->String.valueOf(r.get("id"))).toList(),"same order as the plain list");
  String foreign=(String)store.page(actor(CREATOR,"m16:read"),3,null).get("nextCursor");
  var strangerCell=new Actor(CREATOR,UUID.randomUUID(),FAC,Set.of("m16:read"));
  @SuppressWarnings("unchecked") var none=(List<Map<String,Object>>)store.page(strangerCell,3,foreign).get("items");
  assertTrue(none.isEmpty(),"a cursor is only a position and exposes nothing across cells");
  problem("invalid_cursor",()->store.page(actor(CREATOR,"m16:read"),3,"%%%not-base64%%%"));
  problem("invalid_cursor",()->store.page(actor(CREATOR,"m16:read"),3,"AAAAAAAAAAAAAAAAAAAAAAAA"));
  problem("permission_denied",()->store.page(actor(CREATOR,"m16:create"),3,null));
  problem("invalid_limit",()->store.page(actor(CREATOR,"m16:read"),0,null));
  problem("invalid_limit",()->store.page(actor(CREATOR,"m16:read"),101,null));
 }

 @Test void invalidReferralsAreRefusedAtTheBoundary()throws Exception{
  UUID consent=proof(PATIENT,"PATIENT_CONSENT",null,DEST);
  problem("invalid_referral",()->store.create(actor(CREATOR,"m16:create"),key(),new Request(PATIENT,FAC,"SPECIALIST_REVIEW","b".repeat(64),consent,"ROUTINE",ReferralTestData.deadline(),List.of())));
  problem("invalid_referral",()->store.create(actor(CREATOR,"m16:create"),key(),new Request(null,DEST,"SPECIALIST_REVIEW","b".repeat(64),consent,"ROUTINE",ReferralTestData.deadline(),List.of())));
  // V567: a missing consent proof is refused only where the hospital asks for one.
  ReferralTestData.switchOn(admin,CELL,FAC,"referral_consent_required");
  problem("evidence_unavailable",()->store.create(actor(CREATOR,"m16:create"),key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW","b".repeat(64),null,"ROUTINE",ReferralTestData.deadline(),List.of())));
  assertThrows(Problem.class,()->store.create(actor(CREATOR,"m16:create"),key(),new Request(PATIENT,DEST,"lower case!","b".repeat(64),consent,"ROUTINE",ReferralTestData.deadline(),List.of())));
  assertThrows(Problem.class,()->store.create(actor(CREATOR,"m16:create"),key(),new Request(PATIENT,DEST,"SPECIALIST_REVIEW","not-a-hash",consent,"ROUTINE",ReferralTestData.deadline(),List.of())));
  problem("idempotency_key_required",()->store.create(actor(CREATOR,"m16:create"),null,new Request(PATIENT,DEST,"SPECIALIST_REVIEW","b".repeat(64),consent,"ROUTINE",ReferralTestData.deadline(),List.of())));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_referral.referrals"));
 }

 /** Documents CURRENT behaviour that confirms gaps: duplicates are allowed, lineage has no reason text, and rows are not masked. */
 @Test void confirmedGapsDuplicatesReasonsAndPatientSafeMasking()throws Exception{
  UUID a=id(create(null)),b=id(create(null));
  assertNotEquals(a,b,"two active referrals for the same patient, recipient and reason are both accepted (no duplicate prevention)");
  assertEquals(2L,count("SELECT count(*) FROM medicuria_referral.referrals WHERE patient_ref=? AND recipient_facility=? AND status='DRAFT'",PATIENT,DEST));
  var row=store.list(actor(CREATOR,"m16:read"),10).get(0);
  assertTrue(row.containsKey("patient_ref")&&row.containsKey("recipient_facility"),"the staff list returns raw patient and recipient identifiers; no masked patient-safe view exists");
  assertTrue(admin.queryForList("SELECT column_name FROM information_schema.columns WHERE table_schema='medicuria_referral' AND table_name='transition_events'",String.class).stream().anyMatch(c->c.equals("reason_code")),"V003 closes the reason gap: the transition history can store a reason code (optional for cancel, required for withdraw, reject and reopen; V004 enforces it)");
  assertTrue(admin.queryForList("SELECT column_name FROM information_schema.columns WHERE table_schema='medicuria_referral' AND table_name='referrals'",String.class).stream().noneMatch(c->c.contains("encounter")||c.contains("appointment")),"a referral carries no encounter or appointment link");
 }
}
