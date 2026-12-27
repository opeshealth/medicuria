package org.medicuria.scheduling;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.scheduling.SchedulingApplication.*;
import static org.medicuria.scheduling.SchedulingStore.*;

/** V573 on a real PostgreSQL as the restricted runtime role: booked appointments left without their doctor, and the one message to reception. Synthetic data only. */
class StaffGapsIntegrationTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),doctor=UUID.randomUUID(),patient=UUID.randomUUID();
 private final Actor desk=new Actor(UUID.randomUUID(),cell,fac,Set.of("m02:read","m02:read_patient","m02:resource_write","m02:facility_settings","m02:slot_publish")),
  worker=new Actor(UUID.randomUUID(),cell,fac,Set.of("m02:roster_ingest"));
 private JdbcTemplate admin,run;private SchedulingStore store;private StaffGaps gaps;
 private static UUID key(){return UUID.randomUUID();}
 private static UUID id(Reply r){return UUID.fromString((String)((Map<?,?>)r.body()).get("id"));}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M02_PG_TEST")));
  String url=System.getenv("MEDICURIA_M02_TEST_JDBC_URL");
  var root=new DriverManagerDataSource(url,System.getenv("MEDICURIA_M02_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M02_TEST_ADMIN_PASSWORD"));admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_schedule_runtime') THEN CREATE ROLE medicuria_schedule_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm02-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_schedule CASCADE");
  try(Connection c=root.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt(p->Integer.parseInt(p.getFileName().toString().replaceAll("^[VR](\\d+).*","$1")))).toList())s.execute(Files.readString(f));}
  var runtime=new DriverManagerDataSource(url,"medicuria_schedule_runtime","m02-ci-only");run=new JdbcTemplate(runtime);
  store=new SchedulingStore(run,JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_schedule_runtime");
  gaps=new StaffGaps(store,run);
 }
 private UUID clinic(){UUID r=id(store.resource(desk,key(),new Resource("CLINIC_"+key().toString().substring(0,8).toUpperCase(),"CLINIC")));store.setStaffResource(desk,key(),new StaffResource(doctor,r,true,0L));return r;}
 /** A booked appointment written past the booking rules: this test is about the doctor, not about the proof. */
 private UUID booked(UUID clinic,Instant at){
  UUID slot=id(store.slot(desk,key(),new Slot(clinic,at,at.plusSeconds(1800)))),a=key();
  admin.execute((Connection c)->{try(Statement s=c.createStatement()){
   s.execute("SET session_replication_role=replica");
   s.execute("INSERT INTO medicuria_schedule.appointments(id,cell_id,facility_id,patient_ref,proof_id,slot_id,status,creator_id,last_actor) VALUES('"+a+"','"+cell+"','"+fac+"','"+patient+"','"+key()+"','"+slot+"','CONFIRMED','"+desk.id()+"','"+desk.id()+"')");
   s.execute("SET session_replication_role=origin");}return null;});
  return a;
 }
 private Map<String,Object> shift(UUID shift,Instant from,Instant to){return Map.of("actor_id",doctor.toString(),"shift_id",shift.toString(),"starts_at",from.toString(),"ends_at",to.toString());}
 private Map<String,Object> feed(List<?> shifts,List<?> absences,List<?> stopped){
  Map<String,Object> f=new HashMap<>(Map.of("generatedAt",Instant.now().toString(),"horizonMinutes",44640,"validForSeconds",300,"source","M24_PUBLISHED_ROSTER","carriesPermissions",false,"shifts",shifts,"withheld",List.of()));
  if(absences!=null)f.put("absences",absences);if(stopped!=null)f.put("notAllowedToWork",stopped);
  return f;
 }
 private int pass(Map<String,Object> feed){store.syncPublishedRoster(worker,feed);return gaps.after(worker,feed);}
 private List<?> listed(){return ((List<?>)gaps.list(desk).get("items")).stream().map(x->((Map<?,?>)x).get("id").toString()).toList();}
 private int notices(){return admin.queryForObject("SELECT count(*) FROM medicuria_schedule.desk_notices",Integer.class);}
 private String status(UUID a){return admin.queryForObject("SELECT status FROM medicuria_schedule.appointments WHERE id=?",String.class,a);}

 @Test void aShiftTakenBackGivesTheListAndOneMessageAndCancelsNothing(){
  Instant at=Instant.now().plus(Duration.ofDays(9)).truncatedTo(java.time.temporal.ChronoUnit.HOURS);
  UUID clinic=clinic(),first=booked(clinic,at),second=booked(clinic,at.plusSeconds(3600)),s=key();
  var on=feed(List.of(shift(s,at.minusSeconds(3600),at.plusSeconds(4*3600))),List.of(),List.of());
  assertEquals(0,pass(on));assertEquals(List.of(),listed());
  assertEquals(2,pass(feed(List.of(),List.of(),List.of())),"both are new");
  assertEquals(List.of(first.toString(),second.toString()),listed());
  assertEquals(0,pass(feed(List.of(),List.of(),List.of())),"the next pass says nothing again");
  assertEquals(1,notices(),"one message for the whole change");assertEquals("CONFIRMED",status(first));
  // The same shift is given again: the list is empty and the clinic is covered.
  assertEquals(0,pass(on));assertEquals(List.of(),listed());
  assertEquals("permission_denied",assertThrows(Denied.class,()->gaps.list(worker)).code);
  assertEquals("permission_denied",assertThrows(Denied.class,()->gaps.after(desk,on)).code);
  assertEquals(List.of(),((Map<?,?>)gaps.list(new Actor(desk.id(),cell,key(),desk.grants()))).get("items"),"another hospital sees nothing");
 }
 @Test void leaveAndSuspensionCountOnTheirDaysAndAMissingPartOfTheFeedChangesNothing(){
  Instant at=Instant.now().plus(Duration.ofDays(5)).truncatedTo(java.time.temporal.ChronoUnit.DAYS).plusSeconds(12*3600);LocalDate day=LocalDate.ofInstant(at,ZoneOffset.UTC);
  UUID clinic=clinic(),a=booked(clinic,at);
  var elsewhen=Map.of("leave_id",key().toString(),"actor_id",doctor.toString(),"from_date",day.plusDays(1).toString(),"to_date",day.plusDays(3).toString());
  assertEquals(0,pass(feed(List.of(),List.of(elsewhen),List.of())),"leave on other days does not touch it");
  var leave=Map.of("leave_id",key().toString(),"actor_id",doctor.toString(),"from_date",day.toString(),"to_date",day.toString());
  assertEquals(1,pass(feed(List.of(),List.of(leave),List.of())));assertEquals(List.of(a.toString()),listed());
  assertEquals(0,pass(feed(List.of(),null,null)));assertEquals(1,listed().size(),"an older HR service that sends no absences ends none");
  assertEquals(0,pass(feed(List.of(),List.of(),List.of())));assertEquals(List.of(),listed(),"leave cancelled: the doctor is back");
  assertEquals(0,pass(feed(List.of(),List.of(),List.of(Map.of("actor_id",doctor.toString())))),"told once already");assertEquals(1,listed().size(),"but it is on the list again");
  assertEquals("roster_feed_invalid",assertThrows(Denied.class,()->gaps.after(worker,feed(List.of(),List.of(Map.of("leave_id","x")),List.of()))).code);
  assertEquals(1,listed().size(),"an unreadable feed changes nothing");
 }
 @Test void theMessageIsSentOnceAndTriedAgainAfterAFailure()throws Exception{
  Instant at=Instant.now().plus(Duration.ofDays(3));booked(clinic(),at);
  pass(feed(List.of(),List.of(),List.of(Map.of("actor_id",doctor.toString()))));
  List<Map<String,Object>> sent=new ArrayList<>();var answer=new DeskNotices.Answer[]{DeskNotices.Answer.UNREACHABLE};
  var out=new DeskNotices(store,run,(f,m)->{sent.add(m);return answer[0];});
  assertEquals(0,out.send(worker));assertEquals(0,out.send(worker),"it waits before the next try");assertEquals(1,sent.size());
  admin.update("UPDATE medicuria_schedule.desk_notices SET next_attempt_at=clock_timestamp()");answer[0]=DeskNotices.Answer.DELIVERED;
  assertEquals(1,out.send(worker));assertEquals(0,out.send(worker));
  assertEquals(sent.get(0).get("commandId"),sent.get(1).get("commandId"),"the same message, not a second one");
  assertEquals("role:JOB_RECEPTIONIST",sent.get(1).get("recipientRef"));assertFalse(sent.get(1).toString().contains(patient.toString()));
 }
 @Test void aMergeCheckGivesNumbersOnlyToItsOwnRight(){
  booked(clinic(),Instant.now().plus(Duration.ofDays(2)));
  var api=new MergeCheckApi(store,run,Clock.systemUTC());
  assertEquals(Map.of("APPOINTMENT",1L,"WAITING_PLACE",0L),api.counts(new Actor(key(),cell,fac,Set.of(MergeCheckApi.RIGHT)),patient));
  assertEquals("permission_denied",assertThrows(Denied.class,()->api.counts(desk,patient)).code);
 }
}
