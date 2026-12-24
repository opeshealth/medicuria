package org.medicuria.referrals;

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
import static org.medicuria.referrals.ReferralApplication.*;
import static org.medicuria.referrals.ReferralStore.*;

/** V500 drawn referral registers on a REAL PostgreSQL as the restricted runtime role with FORCE RLS. Synthetic test data only. */
class ReferralRegisterPgTest{
 private static final UUID CELL=UUID.fromString("16000000-0000-4000-8000-000000000011");
 private static final UUID FAC=UUID.fromString("16000000-0000-4000-8000-000000000012");
 private static final UUID OTHER=UUID.fromString("16000000-0000-4000-8000-000000000013");
 private static final UUID NURSE=UUID.fromString("16000000-0000-4000-8000-0000000000d1");
 private static final UUID RECEIVER=UUID.fromString("16000000-0000-4000-8000-0000000000d2");
 private JdbcTemplate admin;private ReferralRegisterStore reg;private ReferralStore store;private JdbcTemplate runtime;
 private static Actor who(UUID id,UUID fac){return new Actor(id,CELL,fac,PERMISSIONS);}
 @SuppressWarnings("unchecked") private static UUID id(Reply r){return UUID.fromString((String)((Map<String,Object>)r.body()).get("id"));}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M16_PG_TEST")));
  String url=System.getenv("MEDICURIA_M16_TEST_JDBC_URL");
  var adminDb=new DriverManagerDataSource(url,System.getenv("MEDICURIA_M16_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M16_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_referral_runtime') "+
   "THEN CREATE ROLE medicuria_referral_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm16-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_referral CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(f));
  }
  var rt=new DriverManagerDataSource(url,"medicuria_referral_runtime","m16-ci-only");
  store=new ReferralStore(new JdbcTemplate(rt),JsonMapper.builder().build(),new DataSourceTransactionManager(rt),Clock.systemUTC(),"medicuria_referral_runtime",e->{});
  runtime=new JdbcTemplate(rt);
  reg=new ReferralRegisterStore(store,new JdbcTemplate(rt),JsonMapper.builder().build(),false);
 }
 @Test void preparedReferralIsSignedAndItsSendingHeldForApproval(){
  UUID key=UUID.randomUUID();
  var req=new ReferralRegisterStore.CreateRequest("rprep",Map.of("f0","REC-1","f1","Regional hospital","f2","Surgery","f3","Summary","f4","Fluids","f5","Patient consent"),null,null,null);
  Reply c=reg.create(who(NURSE,FAC),key,req);
  assertEquals(id(c),id(reg.create(who(NURSE,FAC),key,req)),"a retry makes no duplicate");
  reg.step(who(NURSE,FAC),UUID.randomUUID(),id(c),new ReferralRegisterStore.StepRequest(1,"a0",null));
  reg.step(who(NURSE,FAC),UUID.randomUUID(),id(c),new ReferralRegisterStore.StepRequest(2,"a1",null));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_referral.outbox WHERE event_type='m16.register.outward_held'",Integer.class));
  assertTrue(reg.list(who(NURSE,OTHER),"rprep",50).isEmpty(),"another facility sees nothing");
 }
 @Test void aDoctorSignsTheirOwnReferralFormAndNobodyElses(){
  Set<String> rights=Set.of("m16:read","m16:create","m16:send");
  Actor doctor=new Actor(NURSE,CELL,FAC,rights),colleague=new Actor(RECEIVER,CELL,FAC,rights);
  var form=new ReferralRegisterStore.CreateRequest("rprep",Map.of("f0","REC-1","f1","Regional hospital","f2","Surgery","f3","Summary","f4","Fluids","f5","Patient consent"),null,null,null);
  Reply c=reg.create(doctor,UUID.randomUUID(),form);
  assertEquals("permission_denied",assertThrows(Problem.class,()->reg.step(colleague,UUID.randomUUID(),id(c),new ReferralRegisterStore.StepRequest(1,"a0",null))).code);
  assertEquals("PENDING",body(reg.step(doctor,UUID.randomUUID(),id(c),new ReferralRegisterStore.StepRequest(1,"a0",null))).get("status"));
  assertTrue(String.valueOf(body(c).get("created_at")).endsWith("Z"),"the time says its zone");
 }
 @SuppressWarnings("unchecked") private static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 @Test void aReceivingHospitalIsNamedOnceAndKeptByTheAdministrator(){
  Actor doctor=new Actor(NURSE,CELL,FAC,Set.of("m16:read","m16:create"));UUID key=UUID.randomUUID();
  var laquintinie=new ReferralRegisterStore.Hospital(null,"Laquintinie Hospital","Douala","+237 233 42 00 00",null,null);
  Reply made=reg.addHospital(doctor,key,laquintinie);
  assertEquals(201,made.status());
  assertEquals(body(made).get("hospitalId"),body(reg.addHospital(doctor,key,laquintinie)).get("hospitalId"),"a retry makes no duplicate");
  Reply again=reg.addHospital(doctor,UUID.randomUUID(),new ReferralRegisterStore.Hospital(null,"laquintinie hospital","douala",null,null,null));
  assertEquals(200,again.status());assertEquals(body(made).get("hospitalId"),body(again).get("hospitalId"),"the same name and town is the same hospital");
  UUID hospital=UUID.fromString((String)body(made).get("hospitalId"));
  var hidden=new ReferralRegisterStore.Hospital(null,"Laquintinie Hospital","Douala","",false,1L);
  assertEquals("permission_denied",assertThrows(Problem.class,()->reg.changeHospital(doctor,UUID.randomUUID(),hospital,hidden)).code);
  assertEquals(false,body(reg.changeHospital(who(RECEIVER,FAC),UUID.randomUUID(),hospital,hidden)).get("active"));
  assertEquals("stale_version",assertThrows(Problem.class,()->reg.changeHospital(who(RECEIVER,FAC),UUID.randomUUID(),hospital,hidden)).code);
  assertEquals("invalid_request",assertThrows(Problem.class,()->reg.addHospital(doctor,UUID.randomUUID(),new ReferralRegisterStore.Hospital(FAC,"This hospital","",null,null,null))).code);
  assertEquals(1,reg.hospitals(doctor).size());
  assertTrue(reg.hospitals(who(NURSE,OTHER)).isEmpty(),"another facility sees nothing");
 }
 /** A transport desk that gives one fixed answer, and an inbox that keeps what it is told. */
 private static final class Desk implements RegisterReminderRelay.Inbox{
  int answer;final List<Map<String,Object>> told=new ArrayList<>();
  Desk(int answer){this.answer=answer;}
  @Override public RegisterReminderRelay.Answer post(UUID facility,Map<String,Object> body,UUID key){told.add(body);return new RegisterReminderRelay.Answer(201,null);}
  @Override public RegisterReminderRelay.Answer transportRequest(UUID facility,Map<String,Object> body,UUID key){return new RegisterReminderRelay.Answer(answer,null);}
 }
 private RegisterReminderRelay relay(Desk desk,Clock clock){
  return new RegisterReminderRelay(store,reg,runtime,desk,new RegisterReminderRelay.Settings(UUID.randomUUID(),List.of(new RegisterReminderRelay.Scope(CELL,FAC)),
   2,java.time.Duration.ZERO,java.time.Duration.ofSeconds(60),25),java.time.Duration.ofMinutes(15),clock);
 }
 private UUID departure(){
  return id(reg.create(who(NURSE,FAC),UUID.randomUUID(),new ReferralRegisterStore.CreateRequest("rhandover",Map.of("f0","REC-1","f1","Ambulance","f2","Fall risk","f4","Ward B"),null,null,null)));
 }
 private Object ambulance(){return reg.list(who(NURSE,FAC),"rhandover",50).getFirst().get("transport_state");}
 @Test void aRefusedAmbulanceRequestIsShownOnTheCaseAndToldToTheManagementOnce(){
  UUID c=departure();Desk desk=new Desk(400);var relay=relay(desk,Clock.systemUTC());
  assertEquals("PENDING",ambulance());
  relay.runOnce();assertEquals("PENDING",ambulance());assertTrue(desk.told.isEmpty(),"it is still tried");
  relay.runOnce();assertEquals("DEAD_LETTERED",ambulance());
  relay.runOnce();
  assertEquals(1,desk.told.size(),"one fault, one message");
  Map<?,?> fields=(Map<?,?>)desk.told.getFirst().get("fields");
  assertEquals("role:HOSPITAL_MANAGEMENT",fields.get("recipientRef"));assertEquals("m16:register/"+c,fields.get("escalationRef"));
 }
 @Test void aMissingRightNeverUsesUpTheAttemptsAndIsToldWhenItLasts(){
  departure();Desk desk=new Desk(403);var relay=relay(desk,Clock.systemUTC());
  for(int i=0;i<5;i++)relay.runOnce();
  assertEquals("PENDING",ambulance());assertTrue(desk.told.isEmpty());
  var later=relay(desk,Clock.offset(Clock.systemUTC(),java.time.Duration.ofMinutes(16)));later.runOnce();
  assertEquals(1,desk.told.size(),"after the time of the setting a person is told");
  desk.answer=201;later.runOnce();
  assertEquals("DELIVERED",ambulance(),"once the right is given the same request goes through");
 }
 @Test void aCaseWithoutTransportSaysNothingAboutIt(){
  reg.create(who(NURSE,FAC),UUID.randomUUID(),new ReferralRegisterStore.CreateRequest("rprep",Map.of("f0","REC-1","f1","Regional hospital","f2","Surgery","f3","Summary","f4","Fluids","f5","Patient consent"),null,null,null));
  assertNull(reg.list(who(NURSE,FAC),"rprep",50).getFirst().get("transport_state"));
 }
 @Test void receiverAcknowledgementNeedsAnotherPerson(){
  Reply c=reg.create(who(NURSE,FAC),UUID.randomUUID(),new ReferralRegisterStore.CreateRequest("rhandover",
   Map.of("f0","REC-1","f1","Ambulance","f2","Fall risk","f4","Ward B"),null,null,null));
  reg.step(who(NURSE,FAC),UUID.randomUUID(),id(c),new ReferralRegisterStore.StepRequest(1,"a0",null));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->reg.step(who(NURSE,FAC),UUID.randomUUID(),id(c),new ReferralRegisterStore.StepRequest(2,"a1","received"))).code);
  reg.step(who(RECEIVER,FAC),UUID.randomUUID(),id(c),new ReferralRegisterStore.StepRequest(2,"a1","received"));
  assertEquals(2,reg.steps(who(RECEIVER,FAC),id(c)).size());
 }
}
