package org.medicuria.scheduling;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.scheduling.SchedulingApplication.*;
import static org.medicuria.scheduling.SchedulingStore.*;

/**
 * A clinic time cut into visits (launch test R13): one entry with the length of each visit makes every time of the clinic, one patient each; a clinic
 * published twice makes nothing twice; one visit takes one booking, and the database refuses the second. The cut itself needs no database.
 * Real disposable PostgreSQL 18.6 as the restricted runtime role (MEDICURIA_M02_PG_TEST=1). Synthetic data only.
 */
class SchedulingVisitSlotsIntegrationTest{
 private static final UUID CELL=UUID.fromString("02310000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("02310000-0000-4000-8000-000000000002");
 private static final UUID ACTOR=UUID.fromString("02310000-0000-4000-8000-000000000003");
 private static final UUID ISSUER=UUID.fromString("02310000-0000-4000-8000-000000000004");
 private static final UUID PATIENT=UUID.fromString("02310000-0000-4000-8000-000000000005");
 private static final UUID OTHER_PATIENT=UUID.fromString("02310000-0000-4000-8000-000000000006");
 private SchedulingStore store;private JdbcTemplate admin;
 private static UUID key(){return UUID.randomUUID();}
 private Actor actor(String...permissions){return new Actor(ACTOR,CELL,FAC,Set.of(permissions));}
 private DriverManagerDataSource ds(String user,String password){return new DriverManagerDataSource(System.getenv("MEDICURIA_M02_TEST_JDBC_URL"),user,password);}
 private static Map<String,Object> body(Reply r){@SuppressWarnings("unchecked") var b=(Map<String,Object>)r.body();return b;}
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> slots(Map<String,Object> answer){return (List<Map<String,Object>>)answer.get("slots");}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(Denied.class,e).code);}
 /** Tomorrow at 08:00 UTC: always still to come. */
 private static Instant tomorrowAt8(){return Instant.now().truncatedTo(ChronoUnit.DAYS).plus(1,ChronoUnit.DAYS).plus(8,ChronoUnit.HOURS);}
 private void database()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M02_PG_TEST")));
  var root=ds(System.getenv("MEDICURIA_M02_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M02_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_schedule_runtime') "+
   "THEN CREATE ROLE medicuria_schedule_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm02-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_schedule CASCADE");
  try(Connection c=root.getConnection();Statement s=c.createStatement()){
   try(var files=Files.list(Path.of("db","migration"))){for(Path file:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt(p->Integer.parseInt(p.getFileName().toString().replaceAll("^[VR](\\d+).*","$1")))).toList())s.execute(Files.readString(file));}
  }
  var runtime=ds("medicuria_schedule_runtime","m02-ci-only");
  store=new SchedulingStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_schedule_runtime");
 }
 private UUID resource(){
  return UUID.fromString((String)body(store.resource(actor("m02:resource_write"),key(),new Resource("CLINIC_"+key().toString().substring(0,8).toUpperCase(),"CLINIC",null,null,null))).get("id"));
 }
 private UUID proof(UUID patient){
  UUID id=key();
  admin.update("INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) "+
   "VALUES(?,?,?,?,'synthetic-patient-issuer',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '3 hours')",id,CELL,FAC,patient,ISSUER);
  return id;
 }

 @Test void aWindowIsCutIntoVisitsAndAShortRestIsLeftOut(){
  Instant from=Instant.parse("2027-01-05T08:00:00Z");
  assertEquals(1,SchedulingStore.visits(from,from.plus(4,ChronoUnit.HOURS),null).size());
  List<Instant[]> quarter=SchedulingStore.visits(from,from.plus(4,ChronoUnit.HOURS),15);
  assertEquals(16,quarter.size());assertEquals(from,quarter.getFirst()[0]);assertEquals(from.plus(15,ChronoUnit.MINUTES),quarter.getFirst()[1]);
  assertEquals(from.plus(4,ChronoUnit.HOURS),quarter.getLast()[1]);
  assertEquals(2,SchedulingStore.visits(from,from.plus(50,ChronoUnit.MINUTES),20).size());   // 10 minutes are left: no shorter visit is made
  code("invalid_visit_minutes",()->SchedulingStore.visits(from,from.plus(10,ChronoUnit.MINUTES),15));
  code("invalid_visit_minutes",()->SchedulingStore.visits(from,from.plus(1,ChronoUnit.HOURS),4));
  code("invalid_visit_minutes",()->SchedulingStore.visits(from,from.plus(1,ChronoUnit.HOURS),241));
 }

 @Test void oneEntryMakesEveryVisitOfTheClinicAndASecondEntryMakesNothingTwice()throws Exception{
  database();UUID res=resource();Instant from=tomorrowAt8();
  var first=body(store.slot(actor("m02:slot_publish"),key(),new Slot(res,from,from.plus(4,ChronoUnit.HOURS),15)));
  assertEquals(16,first.get("slotsCreated"));assertEquals(0,first.get("slotsSkipped"));assertNotNull(first.get("id"));
  assertEquals(16,slots(store.availability(actor("m02:read"),res,from,from.plus(4,ChronoUnit.HOURS),100)).size());
  // Each visit has its audit line, as a slot published alone has.
  assertEquals(16,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.audit_events WHERE cell_id=? AND aggregate_type='slot' AND action='PUBLISH'",Integer.class,CELL));
  // The same clinic again, one hour longer: only the new hour is made.
  var again=body(store.slot(actor("m02:slot_publish"),key(),new Slot(res,from,from.plus(5,ChronoUnit.HOURS),15)));
  assertEquals(4,again.get("slotsCreated"));assertEquals(16,again.get("slotsSkipped"));
  var nothing=body(store.slot(actor("m02:slot_publish"),key(),new Slot(res,from,from.plus(5,ChronoUnit.HOURS),15)));
  assertEquals(0,nothing.get("slotsCreated"));assertNull(nothing.get("id"));
  // A repeated request (the same key) answers what was recorded and makes nothing.
  UUID same=key();Slot more=new Slot(res,from.plus(6,ChronoUnit.HOURS),from.plus(7,ChronoUnit.HOURS),30);
  assertEquals(body(store.slot(actor("m02:slot_publish"),same,more)),body(store.slot(actor("m02:slot_publish"),same,more)));
  assertEquals(22,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.slots WHERE cell_id=? AND resource_id=?",Integer.class,CELL,res));
  code("invalid_visit_minutes",()->store.slot(actor("m02:slot_publish"),key(),new Slot(res,from.plus(8,ChronoUnit.HOURS),from.plus(8,ChronoUnit.HOURS).plus(10,ChronoUnit.MINUTES),15)));
  code("permission_denied",()->store.slot(actor("m02:read"),key(),new Slot(res,from.plus(9,ChronoUnit.HOURS),from.plus(10,ChronoUnit.HOURS),15)));
 }

 @Test void oneVisitTakesOnePatientAndTheSecondBookingIsRefused()throws Exception{
  database();UUID res=resource();Instant from=tomorrowAt8();
  store.slot(actor("m02:slot_publish"),key(),new Slot(res,from,from.plus(1,ChronoUnit.HOURS),30));
  var free=slots(store.availability(actor("m02:read"),res,from,from.plus(1,ChronoUnit.HOURS),100));
  assertEquals(2,free.size());UUID visit=UUID.fromString(String.valueOf(free.getFirst().get("slotId")));
  assertEquals(201,store.book(actor("m02:book"),key(),new Booking(PATIENT,proof(PATIENT),visit,null,null,"Synthetic first visit")).status());
  assertThrows(Exception.class,()->store.book(actor("m02:book"),key(),new Booking(OTHER_PATIENT,proof(OTHER_PATIENT),visit,null,null,"Synthetic second visit")));
  // The database holds the rule by itself: one live appointment per visit.
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.appointments WHERE cell_id=? AND slot_id=? AND status IN('REQUESTED','CONFIRMED','ARRIVED')",Integer.class,CELL,visit));
  // The day now offers one free time, and the other visit can still be booked.
  assertEquals(1,slots(store.availability(actor("m02:read"),res,from,from.plus(1,ChronoUnit.HOURS),100)).size());
 }

 @Test void aWeeklyRuleCutsEveryDayIntoVisits()throws Exception{
  database();UUID res=resource();LocalDate start=LocalDate.now(ZoneId.of("Africa/Douala")).plusDays(1);
  var rule=body(store.recurrence(actor("m02:slot_publish"),key(),new Recurrence(res,"08:00",120,List.of(1,2,3,4,5,6,7),start,start.plusDays(1),20)));
  assertEquals(12,rule.get("slotsCreated"));   // two days, six visits of 20 minutes each
  var whole=body(store.recurrence(actor("m02:slot_publish"),key(),new Recurrence(res,"14:00",120,List.of(1,2,3,4,5,6,7),start,start.plusDays(1))));
  assertEquals(2,whole.get("slotsCreated"));   // without a visit length: one slot a day, as before
  code("invalid_visit_minutes",()->store.recurrence(actor("m02:slot_publish"),key(),new Recurrence(res,"18:00",10,List.of(1,2,3,4,5,6,7),start,start.plusDays(1),15)));
 }
}
