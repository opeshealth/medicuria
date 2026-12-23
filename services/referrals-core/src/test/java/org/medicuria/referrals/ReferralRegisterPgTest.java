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
 private JdbcTemplate admin;private ReferralRegisterStore reg;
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
  var store=new ReferralStore(new JdbcTemplate(rt),JsonMapper.builder().build(),new DataSourceTransactionManager(rt),Clock.systemUTC(),"medicuria_referral_runtime",e->{});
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
 @Test void receiverAcknowledgementNeedsAnotherPerson(){
  Reply c=reg.create(who(NURSE,FAC),UUID.randomUUID(),new ReferralRegisterStore.CreateRequest("rhandover",
   Map.of("f0","REC-1","f1","Ambulance","f2","Fall risk","f4","Ward B"),null,null,null));
  reg.step(who(NURSE,FAC),UUID.randomUUID(),id(c),new ReferralRegisterStore.StepRequest(1,"a0",null));
  assertEquals("independent_checker_required",assertThrows(Problem.class,()->reg.step(who(NURSE,FAC),UUID.randomUUID(),id(c),new ReferralRegisterStore.StepRequest(2,"a1","received"))).code);
  reg.step(who(RECEIVER,FAC),UUID.randomUUID(),id(c),new ReferralRegisterStore.StepRequest(2,"a1","received"));
  assertEquals(2,reg.steps(who(RECEIVER,FAC),id(c)).size());
 }
}
