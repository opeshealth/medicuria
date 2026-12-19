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

/** V100 received referrals read (policy received_read).
 * Based on MEGA-600 M16: concurrency, isolation, permission and lifecycle negatives against the EXISTING referral store on a real
 * disposable PostgreSQL 18.6 as the restricted runtime role. Complements ReferralPgIntegrationTest (sequential, one cell).
 * Nothing here reimplements referrals. Synthetic data only. Some tests document confirmed gaps by current behaviour.
 */
class ReceivedReferralsIntegrationTest{
 private static final UUID CELL=UUID.fromString("16100000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("16100000-0000-4000-8000-000000000002");
 private static final UUID DEST=UUID.fromString("16100000-0000-4000-8000-000000000003");
 private static final UUID PATIENT=UUID.fromString("16100000-0000-4000-8000-000000000004");
 private static final UUID ISSUER=UUID.fromString("16100000-0000-4000-8000-000000000005");
 private static final UUID CREATOR=UUID.fromString("16100000-0000-4000-8000-000000000006");
 private static final UUID AUTHOR=UUID.fromString("16100000-0000-4000-8000-000000000007");
 private static final UUID SENDER=UUID.fromString("16100000-0000-4000-8000-000000000008");
 private static final UUID RECEIVER=UUID.fromString("16100000-0000-4000-8000-000000000009");
 private JdbcTemplate admin,runtimeJdbc;private ReferralStore store;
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
  runtimeJdbc=new JdbcTemplate(runtime);
  store=new ReferralStore(runtimeJdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_referral_runtime",e->{});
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

 @Test void theRecipientFacilitySeesOnlySentReferralsAddressedToItAndCannotChangeThem()throws Exception{
  UUID draft=id(create(null));
  UUID id=sent();
  var dest=new Actor(UUID.randomUUID(),CELL,DEST,Set.of("m16:read","m16:cancel","m16:receiving_review"));
  var rows=ReceivedReferralsApi.receivedFor(store,runtimeJdbc,dest,50);
  assertEquals(1,rows.size(),"the draft is not shown, the sent one is");
  assertEquals(id,rows.get(0).get("id"));assertEquals("RECEIVED",rows.get(0).get("direction"));assertEquals(FAC,rows.get(0).get("from_facility"));
  assertFalse(rows.stream().anyMatch(r->draft.equals(r.get("id"))));
  // the sending facility's own lists, and every write by the recipient through the existing paths, are unchanged
  assertTrue(store.list(dest,25).isEmpty());
  problem("not_found",()->store.act(dest,key(),id,"cancel",new Action(3,null)));
  // nor can the runtime role write the row from the recipient's session
  long changed=store.scoped(dest,()->(long)runtimeJdbc.update("UPDATE medicuria_referral.referrals SET status='CANCELLED',version=version+1 WHERE id=?",id));
  assertEquals(0L,changed);
  assertEquals("SENT",admin.queryForObject("SELECT status FROM medicuria_referral.referrals WHERE id=?",String.class,id));
  // the sender does not see its own referrals as received; another cell sees nothing; no read permission is refused
  assertTrue(ReceivedReferralsApi.receivedFor(store,runtimeJdbc,actor(CREATOR,"m16:read"),50).isEmpty());
  assertTrue(ReceivedReferralsApi.receivedFor(store,runtimeJdbc,new Actor(UUID.randomUUID(),UUID.randomUUID(),DEST,Set.of("m16:read")),50).isEmpty());
  problem("permission_denied",()->ReceivedReferralsApi.receivedFor(store,runtimeJdbc,new Actor(UUID.randomUUID(),CELL,DEST,Set.of("m16:create")),50));
 }
}
