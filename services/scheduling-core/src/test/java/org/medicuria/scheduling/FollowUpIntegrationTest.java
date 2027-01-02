package org.medicuria.scheduling;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.scheduling.SchedulingApplication.*;

/** V100 doctor follow-ups against PostgreSQL as the restricted runtime role with FORCE RLS. Synthetic data only. */
class FollowUpIntegrationTest{
 static final UUID CELL=UUID.randomUUID(),FAC=UUID.randomUUID(),OTHER_FAC=UUID.randomUUID(),DOCTOR=UUID.randomUUID(),DOCTOR2=UUID.randomUUID(),
  DESK=UUID.randomUUID(),PATIENT=UUID.randomUUID();
 JdbcTemplate admin;FollowUpStore follow;final LocalDate today=LocalDate.of(2026,12,19);
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M02_PG_TEST")));
  var root=new DriverManagerDataSource(System.getenv("MEDICURIA_M02_TEST_JDBC_URL"),System.getenv("MEDICURIA_M02_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M02_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_schedule_runtime') THEN CREATE ROLE medicuria_schedule_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm02-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_schedule CASCADE");
  try(Connection c=root.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt(p->Integer.parseInt(p.getFileName().toString().replaceAll("^[VR](\\d+).*","$1")))).toList())s.execute(Files.readString(f));
  }
  var ds=new DriverManagerDataSource(System.getenv("MEDICURIA_M02_TEST_JDBC_URL"),"medicuria_schedule_runtime","m02-ci-only");
  var jdbc=new JdbcTemplate(ds);var json=JsonMapper.builder().build();
  var store=new SchedulingStore(jdbc,json,new DataSourceTransactionManager(ds),Clock.systemUTC(),"medicuria_schedule_runtime");
  follow=new FollowUpStore(store,jdbc,json);
 }
 static Actor as(UUID who,UUID fac,String...grants){return new Actor(who,CELL,fac,Set.of(grants));}
 @SuppressWarnings("unchecked") static Map<String,Object> body(SchedulingStore.Reply r){return (Map<String,Object>)r.body();}

 @Test void doctorAsksRetryIsIdempotentListShowsWhereItStandsAndCloses(){
  var doc=as(DOCTOR,FAC,"m02:waitlist");UUID key=UUID.randomUUID();
  var req=new FollowUpStore.NewFollowUp(PATIENT,today.plusDays(14),"Review blood pressure","+237 6 99 00 00 00");
  var first=follow.create(doc,key,req,today);assertEquals(201,first.status());
  var again=follow.create(doc,key,req,today);
  assertEquals(body(first).get("followUpId").toString(),body(again).get("followUpId").toString(),"a retry makes no second follow-up");
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.follow_ups",Long.class));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.audit_events WHERE aggregate_type='follow_up'",Long.class));
  String payload=admin.queryForObject("SELECT string_agg(payload::text,' ') FROM medicuria_schedule.outbox WHERE event_type LIKE 'm02.follow_up.%'",String.class);
  assertFalse(payload.contains("blood pressure")||payload.contains("6 99 00 00 00")||payload.contains("699000000")||payload.contains(PATIENT.toString()),"no reason, phone or patient in the event");
  assertThrows(Denied.class,()->follow.create(doc,key,new FollowUpStore.NewFollowUp(PATIENT,today.plusDays(7),"Other","+237 600000000"),today));
  var list=follow.list(doc,null,null,50,today);
  assertEquals(1,list.size());assertEquals("Review blood pressure",list.get(0).get("reason"));assertEquals("+237 6 99 00 00 00",list.get(0).get("contactPhone"));
  assertEquals("DUE",list.get(0).get("stands"));
  assertEquals("MISSED",follow.list(doc,null,null,50,today.plusDays(30)).get(0).get("stands"));
  // another doctor without m02:read does not see it; the desk with m02:read does; another facility sees nothing
  assertEquals(0,follow.list(as(DOCTOR2,FAC,"m02:waitlist"),null,null,50,today).size());
  assertEquals(1,follow.list(as(DESK,FAC,"m02:read"),null,null,50,today).size());
  assertEquals(0,follow.list(as(DESK,OTHER_FAC,"m02:read"),null,null,50,today).size());
  UUID id=UUID.fromString(body(first).get("followUpId").toString());
  assertThrows(Denied.class,()->follow.change(as(DOCTOR2,FAC,"m02:waitlist"),UUID.randomUUID(),id,new FollowUpStore.Change("DONE",1,null),today),"not the requester");
  assertThrows(Denied.class,()->follow.change(doc,UUID.randomUUID(),id,new FollowUpStore.Change("DONE",5,null),today),"stale version");
  var done=follow.change(doc,UUID.randomUUID(),id,new FollowUpStore.Change("DONE",1,null),today);
  assertEquals("DONE",body(done).get("status"));
  assertThrows(Denied.class,()->follow.change(doc,UUID.randomUUID(),id,new FollowUpStore.Change("CANCEL",2,null),today),"closed stays closed");
  assertThrows(Exception.class,()->admin.update("DELETE FROM medicuria_schedule.follow_ups"));
 }
 @Test void onePatientsFollowUpsShowEveryDoctorsWithTheOverdueFirst(){
  UUID patient=UUID.randomUUID();
  var doc=as(DOCTOR,FAC,"m02:waitlist");
  follow.create(doc,UUID.randomUUID(),new FollowUpStore.NewFollowUp(patient,today.plusDays(9),"Later",null),today);
  var closed=follow.create(doc,UUID.randomUUID(),new FollowUpStore.NewFollowUp(patient,today,"Closed",null),today);
  follow.change(doc,UUID.randomUUID(),UUID.fromString(body(closed).get("followUpId").toString()),new FollowUpStore.Change("DONE",1,null),today);
  follow.create(doc,UUID.randomUUID(),new FollowUpStore.NewFollowUp(patient,today.plusDays(1),"Soon",null),today);
  follow.create(doc,UUID.randomUUID(),new FollowUpStore.NewFollowUp(UUID.randomUUID(),today,"Somebody else",null),today);
  var reader=as(DOCTOR2,FAC,"m02:waitlist","m02:read_patient");
  var seen=follow.list(reader,null,null,50,today.plusDays(5),patient);
  assertEquals(List.of("Soon","Later","Closed"),seen.stream().map(r->r.get("reason")).toList(),"nobody booked them: first, by due day; the closed one last");
  assertEquals("MISSED",seen.get(0).get("stands"),"overdue");
  assertEquals("Soon",follow.list(reader,null,null,1,today.plusDays(5),patient).get(0).get("reason"),"the limit keeps the overdue one");
  assertEquals(0,follow.list(as(DOCTOR2,FAC,"m02:waitlist"),null,null,50,today,patient).size(),"without the right to read the patient: only one's own");
  assertEquals(0,follow.list(reader,null,null,200,today).size(),"the right to read one patient does not open the whole list");
 }
 @Test void wrongRoleAndBadInputAreRefused(){
  assertThrows(Denied.class,()->follow.create(as(DESK,FAC,"m02:read"),UUID.randomUUID(),new FollowUpStore.NewFollowUp(PATIENT,today,"Why","+237600000000"),today));
  var doc=as(DOCTOR,FAC,"m02:waitlist");
  assertThrows(Denied.class,()->follow.create(doc,UUID.randomUUID(),new FollowUpStore.NewFollowUp(PATIENT,today,"Why","call me"),today));
  assertThrows(Denied.class,()->follow.create(doc,UUID.randomUUID(),new FollowUpStore.NewFollowUp(PATIENT,today,"",null),today));
  assertThrows(Denied.class,()->follow.list(as(DESK,FAC,"m02:book"),null,null,50,today));
 }
}
