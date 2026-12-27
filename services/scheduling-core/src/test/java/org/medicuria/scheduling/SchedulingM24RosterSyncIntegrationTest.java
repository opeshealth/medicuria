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

/** M24 published roster to roster_shifts through the per-facility staff-to-resource mapping, on a REAL PostgreSQL 18.6 as the restricted runtime role. Synthetic data only. */
class SchedulingM24RosterSyncIntegrationTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),nurse=UUID.randomUUID(),doctor=UUID.randomUUID();
 private final Actor admin2=new Actor(UUID.randomUUID(),cell,fac,Set.of("m02:read","m02:resource_write","m02:facility_settings"));
 private final Actor worker=new Actor(UUID.randomUUID(),cell,fac,Set.of("m02:roster_ingest"));
 private JdbcTemplate admin;private SchedulingStore store;
 private static UUID key(){return UUID.randomUUID();}
 private static String code(Runnable x){return assertThrows(Denied.class,x::run).code;}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M02_PG_TEST")));
  String url=System.getenv("MEDICURIA_M02_TEST_JDBC_URL");
  var root=new DriverManagerDataSource(url,System.getenv("MEDICURIA_M02_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M02_TEST_ADMIN_PASSWORD"));admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_schedule_runtime') THEN CREATE ROLE medicuria_schedule_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm02-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_schedule CASCADE");
  try(Connection c=root.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt(p->Integer.parseInt(p.getFileName().toString().replaceAll("^[VR](\\d+).*","$1")))).toList())s.execute(Files.readString(f));}
  var runtime=new DriverManagerDataSource(url,"medicuria_schedule_runtime","m02-ci-only");
  store=new SchedulingStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_schedule_runtime");
 }
 private UUID resource(){return UUID.fromString((String)((Map<?,?>)store.resource(admin2,key(),new Resource("WARD_"+key().toString().substring(0,8).toUpperCase(),"PROVIDER",true,null)).body()).get("id"));}
 private Map<String,Object> shift(UUID staff,UUID id,Instant start,int hours){return Map.of("actor_id",staff.toString(),"shift_id",id.toString(),"starts_at",start.toString(),"ends_at",start.plusSeconds(hours*3600L).toString());}
 private Map<String,Object> feed(Instant generated,List<Map<String,Object>> shifts){
  return Map.of("generatedAt",generated.toString(),"horizonMinutes",1440,"validForSeconds",300,"source","M24_PUBLISHED_ROSTER","carriesPermissions",false,"shifts",shifts,"withheld",List.of());
 }
 private int live(UUID resource){return admin.queryForObject("SELECT count(*) FROM medicuria_schedule.roster_shifts WHERE resource_id=? AND revoked_at IS NULL AND source='m24-roster'",Integer.class,resource);}

 @Test void aPublishedShiftReachesItsMappedResourceOnceAndIsRevokedWhenNoLongerAuthorised(){
  UUID ward=resource(),theatre=resource(),s1=key(),s2=key();Instant now=Instant.now(),start=now.plusSeconds(3600);
  assertEquals("permission_denied",code(()->store.setStaffResource(worker,key(),new StaffResource(nurse,ward,true,0L))),"only a facility administrator maps staff");
  assertEquals(201,store.setStaffResource(admin2,key(),new StaffResource(nurse,ward,true,0L)).status());
  assertEquals("stale_version",code(()->store.setStaffResource(admin2,key(),new StaffResource(nurse,theatre,true,0L))));
  var feed=feed(now,List.of(shift(nurse,s1,start,8),shift(doctor,s2,start,8)));
  assertEquals("permission_denied",code(()->store.syncPublishedRoster(admin2,feed)));
  assertEquals(new RosterSync(1,0,1,0,0),store.syncPublishedRoster(worker,feed),"the unmapped doctor gives no shift");
  assertEquals(new RosterSync(0,1,1,0,0),store.syncPublishedRoster(worker,feed),"a repeat pass ingests nothing twice");
  assertEquals(1,live(ward));
  assertEquals(nurse,admin.queryForObject("SELECT staff_ref FROM medicuria_schedule.roster_shifts WHERE resource_id=?",UUID.class,ward));
  // Remapping moves the shift: the old row is revoked, the new resource gets its own.
  assertEquals(200,store.setStaffResource(admin2,key(),new StaffResource(nurse,theatre,true,1L)).status());
  assertEquals(new RosterSync(1,0,1,0,1),store.syncPublishedRoster(worker,feed(Instant.now(),List.of(shift(nurse,s1,start,8),shift(doctor,s2,start,8)))));
  assertEquals(0,live(ward));assertEquals(1,live(theatre));
  // Withheld or removed from the published roster: revoked.
  assertEquals(new RosterSync(0,0,0,0,1),store.syncPublishedRoster(worker,feed(Instant.now(),List.of())));
  assertEquals(0,live(theatre));
  assertEquals(2,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.audit_events WHERE aggregate_type='staff_map' AND aggregate_id=?",Integer.class,nurse));
  assertEquals(1,store.staffResources(admin2).size());
 }
 @Test void aFeedThatIsNotThePublishedRosterOrIsStaleChangesNothing(){
  UUID ward=resource();Instant now=Instant.now();
  store.setStaffResource(admin2,key(),new StaffResource(nurse,ward,true,0L));
  var good=new HashMap<>(feed(now,List.of(shift(nurse,key(),now.plusSeconds(600),8))));
  for(var bad:List.<Map<String,Object>>of(with(good,"source","SOMETHING_ELSE"),with(good,"carriesPermissions",true),with(good,"generatedAt",now.minusSeconds(3600).toString()),with(good,"shifts","x")))
   assertEquals("roster_feed_invalid",code(()->store.syncPublishedRoster(worker,bad)));
  assertEquals(0,live(ward));
  // A shift longer than a day, or with a malformed field, is refused on its own; the rest of the feed still counts.
  var mixed=feed(now,List.of(shift(nurse,key(),now.plusSeconds(600),30),Map.of("actor_id","x"),shift(nurse,key(),now.plusSeconds(7200),8)));
  assertEquals(new RosterSync(1,0,0,2,0),store.syncPublishedRoster(worker,mixed));
  // A switched-off mapping revokes what it had brought in.
  store.setStaffResource(admin2,key(),new StaffResource(nurse,ward,false,1L));
  assertEquals(new RosterSync(0,0,1,0,1),store.syncPublishedRoster(worker,feed(Instant.now(),List.of(shift(nurse,key(),now.plusSeconds(7200),8)))));
  assertEquals(0,live(ward));
 }
 private static Map<String,Object> with(Map<String,Object> m,String k,Object v){var c=new HashMap<>(m);c.put(k,v);return c;}
 @Test void aShiftGivenAgainOrWithOtherHoursIsLiveAgainAlsoAMonthAhead(){
  UUID ward=resource(),s=key();store.setStaffResource(admin2,key(),new StaffResource(nurse,ward,true,0L));
  Instant start=Instant.now().plus(Duration.ofDays(20)).truncatedTo(java.time.temporal.ChronoUnit.SECONDS);
  var on=with(feed(Instant.now(),List.of(shift(nurse,s,start,8))),"horizonMinutes",44640);var off=with(feed(Instant.now(),List.of()),"horizonMinutes",44640);
  assertEquals(new RosterSync(1,0,0,0,0),store.syncPublishedRoster(worker,on));
  assertEquals(new RosterSync(0,0,0,0,1),store.syncPublishedRoster(worker,off));
  assertEquals(new RosterSync(1,0,0,0,0),store.syncPublishedRoster(worker,on),"leave ended early: the shift counts again");
  assertEquals(new RosterSync(0,1,0,0,0),store.syncPublishedRoster(worker,on));assertEquals(1,live(ward));
  assertEquals(new RosterSync(1,0,0,0,1),store.syncPublishedRoster(worker,with(on,"shifts",List.of(shift(nurse,s,start,6)))),"other hours replace the old ones");assertEquals(1,live(ward));
  assertEquals("roster_feed_invalid",code(()->store.syncPublishedRoster(worker,with(on,"horizonMinutes",44641))));
  // Times finer than PostgreSQL keeps are still the same shift at the next pass.
  var fine=with(on,"shifts",List.of(shift(nurse,key(),start.plus(Duration.ofDays(1)).plusNanos(123_456_789),8)));
  store.syncPublishedRoster(worker,fine);assertEquals(new RosterSync(0,1,0,0,0),store.syncPublishedRoster(worker,fine));
 }
}
