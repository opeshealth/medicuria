package org.medicuria.insurance;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.CopyOnWriteArrayList;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.insurance.InsuranceApplication.*;
import static org.medicuria.insurance.InsuranceStore.*;

/**
 * The M20 to programmes claim relay on a REAL PostgreSQL as the restricted runtime role with FORCE RLS. The programmes exchange is a test double with
 * the published answer shapes; payer rules, codes and charges are SYNTHETIC test data inserted here.
 */
class ClaimProgrammesRelayPgTest{
 private static final UUID CELL=UUID.fromString("20000000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("20000000-0000-4000-8000-000000000002");
 private static final UUID OTHER=UUID.fromString("20000000-0000-4000-8000-000000000003");
 private static final UUID ADMIN=UUID.randomUUID(),CHECKER=UUID.randomUUID(),CLERK=UUID.randomUUID(),PEER=UUID.randomUUID(),RELAY=UUID.randomUUID();
 private static final UUID PATIENT=UUID.randomUUID();
 private static final String SHA="a".repeat(64);
 private DriverManagerDataSource runtimeDs;private JdbcTemplate admin;private InsuranceStore store;
 private final List<Object[]> posted=new CopyOnWriteArrayList<>();
 private volatile ClaimProgrammesRelay.Answer answer=new ClaimProgrammesRelay.Answer(202,null);
 private volatile boolean down;
 private final BillingLedgerPort ledger=new BillingLedgerPort(){
  @Override public EncounterCharges chargesForEncounter(UUID c,UUID f,UUID e){
   return new EncounterCharges("XTS","SNAP-"+e,List.of(new Charge(UUID.nameUUIDFromBytes((e+"1").getBytes()),"LOCAL","CONSULT","Consultation",1,5000,5000)));
  }
  @Override public String postPayerSettlement(UUID c,UUID f,UUID claim,long amount,String cur,String pay,UUID cmd){return "LEDGER-"+cmd;}
 };
 private final ClaimProgrammesRelay.Exchange exchange=(cell,facility,event,key)->{
  if(down)throw new ClaimProgrammesRelay.Unavailable("PROGRAMMES_UNAVAILABLE");
  posted.add(new Object[]{cell,facility,event,key});return answer;
 };
 private static UUID key(){return UUID.randomUUID();}
 private Actor who(UUID id){return new Actor(id,CELL,FAC,PERMISSIONS);}
 @SuppressWarnings("unchecked") private static UUID id(Reply r){return UUID.fromString((String)((Map<String,Object>)r.body()).get("id"));}
 private DriverManagerDataSource ds(String user,String pw){return new DriverManagerDataSource(System.getenv("MEDICURIA_M20_TEST_JDBC_URL"),user,pw);}
 private ClaimProgrammesRelay relay(int max,List<ClaimProgrammesRelay.Scope> scopes){
  return new ClaimProgrammesRelay(store,new JdbcTemplate(runtimeDs),JsonMapper.builder().build(),exchange,
   new ClaimProgrammesRelay.Settings(RELAY,scopes,true,max,Duration.ZERO.plusMillis(1),Duration.ofMillis(1),Duration.ofSeconds(30),25),Clock.systemUTC());
 }
 private ClaimProgrammesRelay relay(int max){return relay(max,List.of(new ClaimProgrammesRelay.Scope(CELL,FAC)));}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M20_PG_TEST")));
  var adminDb=ds(System.getenv("MEDICURIA_M20_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M20_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_insurance_runtime') THEN CREATE ROLE medicuria_insurance_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm20-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_insurance CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt((Path p)->Integer.parseInt(p.getFileName().toString().replaceAll("^V(\\d+)__.*$","$1")))).toList())s.execute(Files.readString(f));
  }
  runtimeDs=ds("medicuria_insurance_runtime","m20-ci-only");
  store=new InsuranceStore(new JdbcTemplate(runtimeDs),JsonMapper.builder().build(),new DataSourceTransactionManager(runtimeDs),Clock.systemUTC(),"medicuria_insurance_runtime",ledger,
   (kind,payer,agg,sha,cmd)->"RECEIPT-"+kind+"-"+cmd);
  posted.clear();answer=new ClaimProgrammesRelay.Answer(202,null);down=false;
 }
 private UUID coverage(){
  UUID payer=id(store.createPayer(who(ADMIN),key(),"Synthetic Payer"));
  store.addRule(who(ADMIN),key(),payer,"CODE","LOCAL","CONSULT",null,null);
  store.addRule(who(ADMIN),key(),payer,"CODE","CURRENCY","XTS",null,null);
  store.setPayerStatus(who(CHECKER),key(),payer,1,"ACTIVE");
  return id(store.createCoverage(who(CLERK),key(),PATIENT,payer,"POL-1","MEM-1",null,LocalDate.now().minusDays(30),null));
 }
 private UUID eligible(UUID cov){return id(store.recordEligibility(who(CLERK),key(),cov,"RESP-1",SHA,"ELIGIBLE",LocalDate.now().minusDays(10),LocalDate.now().plusDays(60),"none",Instant.now().plusSeconds(3600)));}
 private UUID submitted(UUID cov,LocalDate serviceDate){
  UUID claim=id(store.prepareClaim(who(CLERK),key(),UUID.randomUUID(),cov,List.of(),List.of(new Evidence("EV-1",SHA)),serviceDate));
  store.validateClaim(who(CHECKER),key(),claim,1);store.submitClaim(who(PEER),key(),claim,2);
  return claim;
 }
 private Map<String,Object> row(UUID claim){return admin.queryForMap("SELECT * FROM medicuria_insurance.claim_relay WHERE claim_id=?",claim);}
 private void due(){admin.update("UPDATE medicuria_insurance.claim_relay SET next_attempt_at=now()-interval '1 second',version=version+1 WHERE state='PENDING'");}

 @Test void aSubmittedClaimIsQueuedWithItsAuditAndOutboxAndDeliveredOnceUnderItsEventId(){
  UUID cov=coverage();UUID el=eligible(cov);UUID claim=submitted(cov,LocalDate.now().minusDays(1));
  var r=row(claim);assertEquals("PENDING",r.get("state"));
  UUID event=(UUID)r.get("event_id");
  assertEquals("m20.claim.submit",admin.queryForObject("SELECT event_type FROM medicuria_insurance.outbox WHERE id=?",String.class,event),"queued with the submit outbox row");
  var res=relay(10).runOnce();
  assertEquals(1,res.delivered());assertEquals(1,posted.size());
  assertEquals(event,posted.getFirst()[3],"the outbox event id is the idempotency key");
  @SuppressWarnings("unchecked") var e=(Map<String,Object>)posted.getFirst()[2];
  assertEquals(event.toString(),e.get("eventId"));assertEquals(ClaimProgrammesRelay.DATASET,e.get("dataset"));assertEquals("upsert",e.get("operation"));assertEquals(true,e.get("synthetic"));
  @SuppressWarnings("unchecked") var p=(Map<String,Object>)e.get("payload");
  assertEquals(claim.toString(),p.get("claim_ref"));assertEquals(el.toString(),p.get("eligibility_ref"));assertEquals(FAC.toString(),p.get("provider"));
  assertEquals(LocalDate.now().minusDays(1).toString(),p.get("service_date"));assertEquals("XTS",p.get("currency"));assertEquals(1,((List<?>)p.get("lines")).size());
  assertFalse(p.containsKey("preauthorization_ref"));
  assertEquals("DELIVERED",row(claim).get("state"));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.outbox o JOIN medicuria_insurance.audit_events a ON a.id=o.id WHERE o.event_type='m20.claim.relay_delivered' AND a.command_id=? AND a.actor_id=?",Integer.class,event,RELAY));
  due();relay(10).runOnce();assertEquals(1,posted.size(),"a delivered claim is never sent again");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.claim_relay SET state='PENDING',delivered_at=NULL,version=version+1"),"delivery is forward-only");
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_insurance.claim_relay"));
 }
 @Test void aClaimWithoutServiceDateOrEligibilityIsHeldWithItsReasonAndNotSent(){
  UUID cov=coverage();
  UUID noDate=submitted(cov,null);
  relay(10).runOnce();
  assertTrue(posted.isEmpty());
  assertEquals("NOT_MAPPABLE_SERVICE_DATE",row(noDate).get("last_error"));assertEquals("PENDING",row(noDate).get("state"));assertEquals(0,row(noDate).get("attempts"));
  UUID cov2=coverage();UUID noElig=submitted(cov2,LocalDate.now());due();
  relay(10).runOnce();
  assertTrue(posted.isEmpty());assertEquals("NOT_MAPPABLE_ELIGIBILITY",row(noElig).get("last_error"));
  assertEquals("invalid_service_date",assertThrows(Problem.class,()->store.prepareClaim(who(CLERK),key(),UUID.randomUUID(),cov2,List.of(),List.of(),LocalDate.now().plusDays(1))).code);
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_insurance.claims SET service_date=current_date,version=version+1 WHERE id=?",noDate),"the service date is never changed afterwards");
 }
 @Test void outagesRetryAndRefusalsAreDeadLetteredAfterTheAttemptBudget(){
  UUID cov=coverage();eligible(cov);UUID claim=submitted(cov,LocalDate.now());
  down=true;relay(3).runOnce();due();relay(3).runOnce();
  assertEquals(0,row(claim).get("attempts"),"an outage is not a refusal");assertEquals("PROGRAMMES_UNAVAILABLE",row(claim).get("last_error"));
  down=false;answer=new ClaimProgrammesRelay.Answer(422,"invalid_payload");
  for(int i=0;i<3;i++){due();relay(3).runOnce();}
  var r=row(claim);
  assertEquals("DEAD_LETTERED",r.get("state"));assertEquals(3,r.get("attempts"));assertEquals("PROGRAMMES_INVALID_PAYLOAD",r.get("last_error"));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.outbox WHERE event_type='m20.claim.relay_dead_lettered' AND aggregate_id=?",Integer.class,claim));
  Set<Object> keys=new HashSet<>();for(var p:posted)keys.add(p[3]);assertEquals(1,keys.size(),"every attempt is the same command");
  due();relay(3).runOnce();assertEquals(3,posted.size(),"a dead letter is not retried");
 }
 @Test void theRelayOnlySeesItsConfiguredFacility(){
  UUID cov=coverage();eligible(cov);submitted(cov,LocalDate.now());
  relay(10,List.of(new ClaimProgrammesRelay.Scope(CELL,OTHER))).runOnce();
  assertTrue(posted.isEmpty(),"row security keeps another facility's claims out of reach");
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.claim_relay WHERE state='PENDING'",Integer.class));
  assertEquals(0,new JdbcTemplate(runtimeDs).queryForObject("SELECT count(*) FROM medicuria_insurance.claim_relay",Integer.class),"no scope, no rows");
 }
 @Test void settingsFailClosed(){
  assertThrows(IllegalStateException.class,()->ClaimProgrammesRelayConfig.scopes("not-a-scope"));
  assertThrows(IllegalStateException.class,()->ClaimProgrammesRelayConfig.scopes(CELL+":"+FAC+","+CELL+":"+FAC));
  assertThrows(IllegalStateException.class,()->new ClaimProgrammesRelay.Settings(RELAY,List.of(),false,10,Duration.ofSeconds(1),Duration.ofSeconds(2),Duration.ofSeconds(3),1));
  assertEquals(1,ClaimProgrammesRelayConfig.scopes(CELL+":"+FAC).size());
 }
}
