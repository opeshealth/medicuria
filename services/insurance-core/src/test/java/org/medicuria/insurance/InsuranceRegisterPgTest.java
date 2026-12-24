package org.medicuria.insurance;

import java.nio.file.*;
import java.sql.*;
import java.time.Clock;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.insurance.InsuranceApplication.*;
import static org.medicuria.insurance.InsuranceStore.*;

/** V537 drawn registers on a REAL PostgreSQL as the restricted runtime role with FORCE RLS. Synthetic test data only. */
class InsuranceRegisterPgTest{
 private static final UUID CELL=UUID.fromString("20000000-0000-4000-8000-000000000011");
 private static final UUID FAC=UUID.fromString("20000000-0000-4000-8000-000000000012");
 private static final UUID OTHER_FAC=UUID.fromString("20000000-0000-4000-8000-000000000013");
 private static final UUID CLERK=UUID.fromString("20000000-0000-4000-8000-0000000000c1");
 private static final UUID PEER=UUID.fromString("20000000-0000-4000-8000-0000000000c2");
 private JdbcTemplate admin;private InsuranceRegisterStore reg;private InsuranceStore store;private JdbcTemplate runtime;
 private static Actor who(UUID id,UUID fac){return new Actor(id,CELL,fac,PERMISSIONS);}
 private static Actor who(UUID id){return who(id,FAC);}
 @SuppressWarnings("unchecked") private static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M20_PG_TEST")));
  String url=System.getenv("MEDICURIA_M20_TEST_JDBC_URL");
  var adminDb=new DriverManagerDataSource(url,System.getenv("MEDICURIA_M20_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M20_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_insurance_runtime') THEN CREATE ROLE medicuria_insurance_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm20-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_insurance CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt((Path p)->Integer.parseInt(p.getFileName().toString().replaceAll("^V(\\d+)__.*$","$1")))).toList())s.execute(Files.readString(f));
  }
  var rt=new DriverManagerDataSource(url,"medicuria_insurance_runtime","m20-ci-only");
  store=new InsuranceStore(new JdbcTemplate(rt),JsonMapper.builder().build(),new DataSourceTransactionManager(rt),Clock.systemUTC(),"medicuria_insurance_runtime",
   new BillingLedgerPort.Unavailable(),new PayerGateway.Unconfigured());
  runtime=new JdbcTemplate(rt);
  reg=new InsuranceRegisterStore(store,new JdbcTemplate(rt),JsonMapper.builder().build(),false);
 }
 /** Needs no database: a screen can only place a moment that names its zone. */
 static class Moments{
  @Test void aRegisterTimeNamesItsZone(){
   assertEquals("2026-12-23T09:15:00Z",InsuranceRegisterStore.moment(Timestamp.from(java.time.Instant.parse("2026-12-23T09:15:00Z"))));
   assertNull(InsuranceRegisterStore.moment(null));
  }
 }
 /** A reminder the inbox refuses for good is told to the management once; a missing right uses up no attempt. */
 @Test void aRefusedReminderIsToldOnceAndAMissingRightIsNot(){
  UUID c=id(preauth(UUID.randomUUID())),r=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_insurance.register_reminders(id,cell_id,facility_id,case_id,case_version,setting_key,limit_value) SELECT ?,cell_id,facility_id,id,1,'payer_chase_days',1 FROM medicuria_insurance.register_cases WHERE id=?",r,c);
  Map<String,Object> scope=admin.queryForMap("SELECT cell_id,facility_id FROM medicuria_insurance.register_cases WHERE id=?",c);
  int[] answer={403};List<Map<String,Object>> told=new ArrayList<>();
  RegisterReminderRelay.Inbox inbox=(facility,body,key)->{
   if(String.valueOf(body).contains(RegisterFaults.TITLE)){told.add(body);return new RegisterReminderRelay.Answer(201,null);}
   return new RegisterReminderRelay.Answer(answer[0],null);
  };
  var relay=new RegisterReminderRelay(store,reg,runtime,inbox,new RegisterReminderRelay.Settings(UUID.randomUUID(),
   List.of(new RegisterReminderRelay.Scope((UUID)scope.get("cell_id"),(UUID)scope.get("facility_id"))),2,java.time.Duration.ZERO,java.time.Duration.ofSeconds(60),25),Clock.systemUTC());
  for(int i=0;i<4;i++)relay.runOnce();
  assertEquals("PENDING",admin.queryForObject("SELECT state FROM medicuria_insurance.register_reminders WHERE id=?",String.class,r));
  assertTrue(told.isEmpty());
  answer[0]=400;for(int i=0;i<4;i++)relay.runOnce();
  assertEquals("DEAD_LETTERED",admin.queryForObject("SELECT state FROM medicuria_insurance.register_reminders WHERE id=?",String.class,r));
  assertEquals(1,told.size());
 }
 private Reply preauth(UUID key){
  return reg.create(who(CLERK),key,new InsuranceRegisterStore.CreateRequest("preauth",
   Map.of("f0","REC-1","f1","Synthetic payer","f2","Scan","f3","Pain","f4","150","f5","2026-12-30"),null,15000L,"XTS"));
 }
 @Test void preauthRequestIsRecordedOnceSentHeldAndListedAsAuthorization(){
  UUID key=UUID.randomUUID();
  Reply first=preauth(key),again=preauth(key);
  assertEquals(201,first.status());assertEquals(id(first),id(again));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.register_cases",Integer.class));
  reg.step(who(CLERK),UUID.randomUUID(),id(first),new InsuranceRegisterStore.StepRequest(1,"a0",null));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.outbox WHERE event_type='m20.register.outward_held' AND payload->>'transmit'='false'",Integer.class));
  var auths=reg.preauthorisations(who(PEER),25);
  assertEquals("SUBMITTED",auths.getFirst().get("status"));assertEquals(15000L,((Number)auths.getFirst().get("estimate_minor")).longValue());
  assertTrue(reg.preauthorisations(who(PEER,OTHER_FAC),25).isEmpty(),"another facility sees nothing");
  assertEquals("reason_required",assertThrows(Problem.class,()->reg.step(who(PEER),UUID.randomUUID(),id(first),new InsuranceRegisterStore.StepRequest(2,"a1",null))).code);
  reg.step(who(PEER),UUID.randomUUID(),id(first),new InsuranceRegisterStore.StepRequest(2,"a1","Payer letter 12"));
  assertEquals("invalid_transition",assertThrows(Problem.class,()->reg.step(who(PEER),UUID.randomUUID(),id(first),new InsuranceRegisterStore.StepRequest(3,"a2","x y z"))).code);
 }
 private Map<String,Object> only(String screen){var l=reg.list(who(PEER),screen,25);assertEquals(1,l.size());return l.getFirst();}
 @Test void theAnswerOnTrackingCarriesTheLimitAndMovesTheRequest(){
  Reply p=preauth(UUID.randomUUID());reg.step(who(CLERK),UUID.randomUUID(),id(p),new InsuranceRegisterStore.StepRequest(1,"a0",null));
  UUID t=UUID.fromString((String)only("tracking").get("id")),key=UUID.randomUUID();
  var yes=new InsuranceRegisterStore.StepRequest(1,"a1","Payer letter 12","APPROVED",9000L,"XTS");
  reg.step(who(PEER),key,t,yes);reg.step(who(PEER),key,t,yes);
  assertEquals("DONE",only("tracking").get("status"));assertEquals("OK",only("preauth").get("status"));
  assertEquals(9000L,((Number)reg.preauthorisations(who(PEER),25).getFirst().get("approved_minor")).longValue());
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.register_steps WHERE screen='preauth' AND step='a1' AND note='Payer letter 12'",Integer.class));
  assertThrows(Exception.class,()->admin.update("UPDATE medicuria_insurance.register_cases SET amount_minor=1,version=version+1 WHERE screen='tracking'"));
 }
 @Test void anAnswerOnTheRequestClosesItsTracking(){
  Reply p=preauth(UUID.randomUUID());reg.step(who(CLERK),UUID.randomUUID(),id(p),new InsuranceRegisterStore.StepRequest(1,"a0",null));
  assertEquals("invalid_amount",assertThrows(Problem.class,()->reg.step(who(PEER),UUID.randomUUID(),id(p),new InsuranceRegisterStore.StepRequest(2,"a2","No cover","REFUSED",5L,"XTS"))).code);
  reg.step(who(PEER),UUID.randomUUID(),id(p),new InsuranceRegisterStore.StepRequest(2,"a2","No cover"));
  assertEquals("DONE",only("tracking").get("status"));assertEquals("REJECTED",only("preauth").get("status"));
 }
 @Test void aSubmissionFollowsTheClaimItsNumberNames(){
  Reply c=reg.create(who(CLERK),UUID.randomUUID(),new InsuranceRegisterStore.CreateRequest("claims",
   Map.of("f0","REC-1","f1","P","f2","ENC-1","f3","A09","f4","Consult 1","f5","50"),UUID.fromString("20000000-0000-4000-8000-0000000000a1"),5000L,"XTS"));
  Reply s=reg.create(who(CLERK),UUID.randomUUID(),new InsuranceRegisterStore.CreateRequest("submissions",Map.of("f0",id(c).toString().substring(0,8).toUpperCase(),"f1","1","f2","2026-12-24"),null,null,null));
  assertEquals(id(c).toString(),body(s).get("source_case"));assertEquals("20000000-0000-4000-8000-0000000000a1",body(s).get("patient_ref"));
 }
 @Test void secondPersonStepRefusesTheCreatorAndThePreviousActor(){
  Reply c=reg.create(who(CLERK),UUID.randomUUID(),new InsuranceRegisterStore.CreateRequest("claims",
   Map.of("f0","REC-1","f1","P","f2","ENC-1","f3","A09","f4","Consult 1","f5","50"),null,5000L,"XTS"));
  reg.step(who(PEER),UUID.randomUUID(),id(c),new InsuranceRegisterStore.StepRequest(1,"a0",null));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->reg.step(who(CLERK),UUID.randomUUID(),id(c),new InsuranceRegisterStore.StepRequest(2,"a1",null))).code);
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->reg.step(who(PEER),UUID.randomUUID(),id(c),new InsuranceRegisterStore.StepRequest(2,"a1",null))).code);
  UUID third=UUID.fromString("20000000-0000-4000-8000-0000000000c3");
  reg.step(who(third),UUID.randomUUID(),id(c),new InsuranceRegisterStore.StepRequest(2,"a1",null));
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_insurance.register_steps",Integer.class));
  assertThrows(Exception.class,()->admin.update("UPDATE medicuria_insurance.register_steps SET note='x'"));
 }
 @Test void missingRequiredFieldAndStaleVersionAreRefused(){
  assertEquals("field_required_f5",assertThrows(Problem.class,()->reg.create(who(CLERK),UUID.randomUUID(),
   new InsuranceRegisterStore.CreateRequest("eligibility",Map.of("f0","a","f1","b","f2","c","f3","d","f4","2026-01-01"),null,null,null))).code);
  Reply r=preauth(UUID.randomUUID());
  assertEquals("stale_version",assertThrows(Problem.class,()->reg.step(who(CLERK),UUID.randomUUID(),id(r),new InsuranceRegisterStore.StepRequest(5,"a0",null))).code);
 }
}
