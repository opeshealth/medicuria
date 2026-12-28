package org.medicuria.scheduling;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.scheduling.SchedulingApplication.*;
import static org.medicuria.scheduling.SchedulingStore.*;

/**
 * Hospital setting m02.reception.mayPublishSlots (V564/V566, owner decision 20 Dec 2026). Default ON, stamped version 0. OFF: a reception user
 * holding only m02:book cannot publish a clinic slot. ON: the same user may, and the slot is stamped published_by_reception with the setting
 * version; the database trigger refuses a reception stamp whose version is not ON, so the rule cannot be bypassed from SQL.
 * Another facility is unaffected. Real disposable PostgreSQL as the restricted runtime role; synthetic data only.
 */
class SchedulingReceptionPublishSettingIntegrationTest{
 private static final UUID CELL=UUID.fromString("02400000-0000-4000-8000-000000000101");
 private static final UUID FAC=UUID.fromString("02400000-0000-4000-8000-000000000102");
 private static final UUID OTHER_FAC=UUID.fromString("02400000-0000-4000-8000-0000000001a2");
 private static final UUID ADMIN=UUID.fromString("02400000-0000-4000-8000-000000000103");
 private static final UUID REGISTRAR=UUID.fromString("02400000-0000-4000-8000-000000000104");
 private SchedulingStore store;private JdbcTemplate admin;private JdbcTemplate runtime;
 private static UUID key(){return UUID.randomUUID();}
 private static Map<String,Object> body(Reply r){@SuppressWarnings("unchecked") var b=(Map<String,Object>)r.body();return b;}
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(Denied.class,e).code);}
 private DriverManagerDataSource ds(String user,String password){return new DriverManagerDataSource(System.getenv("MEDICURIA_M02_TEST_JDBC_URL"),user,password);}
 private final Actor settingsAdmin=new Actor(ADMIN,CELL,FAC,Set.of("m02:facility_settings","m02:read"));
 /** The registrar persona: books, never holds m02:slot_publish (pilot_roles_catalog separation-of-duty test). */
 private final Actor registrar=new Actor(REGISTRAR,CELL,FAC,Set.of("m02:book","m02:arrive","m02:read"));
 private final Actor otherRegistrar=new Actor(REGISTRAR,CELL,OTHER_FAC,Set.of("m02:book","m02:arrive","m02:read"));
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M02_PG_TEST")));
  var root=ds(System.getenv("MEDICURIA_M02_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M02_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_schedule_runtime') "+
   "THEN CREATE ROLE medicuria_schedule_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm02-ci-only';END IF;END $$");
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_schedule_dispatcher') "+
   "THEN CREATE ROLE medicuria_schedule_dispatcher LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm02-dispatch-ci';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_schedule CASCADE");
  try(Connection c=root.getConnection();Statement s=c.createStatement()){
   try(var files=Files.list(Path.of("db","migration"))){for(Path file:files.filter(p->p.toString().endsWith(".sql")).sorted(java.util.Comparator.comparingInt(p->Integer.parseInt(p.getFileName().toString().replaceAll("^[VR](\\d+).*","$1")))).toList())s.execute(Files.readString(file));}
  }
  var rt=ds("medicuria_schedule_runtime","m02-ci-only");
  runtime=new JdbcTemplate(rt);
  store=new SchedulingStore(runtime,JsonMapper.builder().build(),new DataSourceTransactionManager(rt),Clock.systemUTC(),"medicuria_schedule_runtime",
   SchedulingPorts.DENY_OVERRIDE,SchedulingPorts.NO_REMINDER_CHANNEL,SchedulingPorts.DENY_PROXY);
 }
 private UUID resource(UUID facility){
  return id(store.resource(new Actor(ADMIN,CELL,facility,Set.of("m02:resource_write")),key(),new Resource("R_"+key().toString().substring(0,8).toUpperCase(),"CLINIC")));
 }
 private Slot slotIn(UUID res,long hours){return new Slot(res,Instant.now().plusSeconds(hours*3600),Instant.now().plusSeconds(hours*3600+1800));}

 /** The administrator's settings right reads the settings of this service, and no appointment or follow-up. */
 @Test void theSettingsRightAloneReadsTheSettingsAndNoAppointment(){
  Actor only=new Actor(ADMIN,CELL,FAC,Set.of("m02:facility_settings"));
  assertEquals("ON",store.receptionPublish(only).get("mode"));assertEquals("ON",store.doctorAppointments(only).get("mode"));
  assertNotNull(store.facility(only));assertNotNull(store.staffResources(only));
  code("permission_denied",()->store.history(only,UUID.randomUUID(),10));
  code("permission_denied",()->store.receptionPublish(new Actor(ADMIN,CELL,FAC,Set.of("m02:waitlist"))));
 }

 @Test void onByDefaultThenOnAllowsAndStampsThenOffRefusesAndOtherFacilityIsUnaffected(){
  UUID res=resource(FAC),otherRes=resource(OTHER_FAC);
  // Never configured = ON as drawn: the registrar publishes and the slot is stamped with version 0 (installation default).
  assertEquals("ON",store.receptionPublish(registrar).get("mode"));
  assertEquals(true,store.receptionPublish(registrar).get("viewerMayPublish"));
  UUID first=id(store.slot(registrar,key(),slotIn(res,2)));
  assertEquals(0L,admin.queryForObject("SELECT reception_setting_version FROM medicuria_schedule.slots WHERE id=?",Long.class,first));
  // Someone holding neither the publish nor the booking permission is still refused.
  code("permission_denied",()->store.slot(new Actor(REGISTRAR,CELL,FAC,Set.of("m02:read")),key(),slotIn(res,2)));
  // A doctor books (m02:book) but does not work the front desk (m02:arrive): the reception setting gives them nothing.
  Actor doctor=new Actor(REGISTRAR,CELL,FAC,Set.of("m02:book","m02:read"));
  code("permission_denied",()->store.slot(doctor,key(),slotIn(res,2)));
  assertEquals(false,store.receptionPublish(doctor).get("viewerMayPublish"));assertEquals(false,store.receptionPublish(doctor).get("viewerMayBlock"));
  // Only m02:facility_settings may change it, with a reason from the list and the right version.
  code("permission_denied",()->store.setReceptionPublish(registrar,key(),new ReceptionPublishSettings("ON","HOSPITAL_POLICY",0L)));
  code("invalid_setting",()->store.setReceptionPublish(settingsAdmin,key(),new ReceptionPublishSettings("MAYBE","HOSPITAL_POLICY",0L)));
  UUID k=key();
  assertEquals(201,store.setReceptionPublish(settingsAdmin,k,new ReceptionPublishSettings("ON","STAFFING",0L)).status());
  assertEquals(201,store.setReceptionPublish(settingsAdmin,k,new ReceptionPublishSettings("ON","STAFFING",0L)).status(),"a retry after a lost reply replays, no new version");
  code("stale_version",()->store.setReceptionPublish(settingsAdmin,key(),new ReceptionPublishSettings("ON","STAFFING",0L)));
  assertEquals(true,store.receptionPublish(registrar).get("viewerMayPublish"));
  // ON: the registrar publishes; the row is stamped with the setting version 1.
  UUID slot=id(store.slot(registrar,key(),slotIn(res,3)));
  var row=admin.queryForMap("SELECT published_by_reception,reception_setting_version FROM medicuria_schedule.slots WHERE id=?",slot);
  assertEquals(true,row.get("published_by_reception"));assertEquals(1L,((Number)row.get("reception_setting_version")).longValue());
  // OFF again (version 2): refused; history keeps both versions; audit records each change.
  assertEquals(200,store.setReceptionPublish(settingsAdmin,key(),new ReceptionPublishSettings("OFF","SAFETY_REVIEW",1L)).status());
  code("permission_denied",()->store.slot(registrar,key(),slotIn(res,4)));
  // Another facility keeps its own (default ON) setting while this one is OFF.
  assertEquals("ON",store.receptionPublish(otherRegistrar).get("mode"));
  assertEquals(201,store.slot(otherRegistrar,key(),slotIn(otherRes,2)).status());
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.reception_publish_setting_versions WHERE facility_id=?",Long.class,FAC));
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.audit_events WHERE facility_id=? AND action LIKE 'RECEPTION_PUBLISH_%'",Long.class,FAC));
  // A scheduler with m02:slot_publish is never stamped and never affected by the setting.
  UUID sched=id(store.slot(new Actor(ADMIN,CELL,FAC,Set.of("m02:slot_publish")),key(),slotIn(res,5)));
  assertEquals(false,admin.queryForObject("SELECT published_by_reception FROM medicuria_schedule.slots WHERE id=?",Boolean.class,sched));
 }

 /** The waiting list page offers a step only to who holds its permission. */
 @Test void theWaitingListStepsFollowTheViewersPermissions(){
  var supervisor=store.receptionPublish(new Actor(ADMIN,CELL,FAC,Set.of("m02:read","m02:slot_block")));
  var coordinator=store.receptionPublish(new Actor(ADMIN,CELL,FAC,Set.of("m02:read","m02:offer","m02:waitlist","m02:waitlist_accept")));
  for(String step:new String[]{"viewerMayOffer","viewerMayAccept","viewerMayWaitlist"}){
   assertEquals(false,supervisor.get(step),step);assertEquals(true,coordinator.get(step),step);
  }
 }

 /** The receptionist's job holds the planner's m02:slot_publish as well: the setting still decides, for one slot, a repeat, and blocking. */
 @Test void theReceptionistJobWithThePlannersRightFollowsTheSettingAndThePlannerAndTheHeadDoNot(){
  UUID res=resource(FAC);
  Set<String> desk=Set.of("m02:read","m02:book","m02:arrive","m02:no_show","m02:fulfil","m02:slot_publish");
  Actor job=new Actor(REGISTRAR,CELL,FAC,desk);
  var more=new HashSet<>(desk);more.add("m02:slot_block");Actor head=new Actor(REGISTRAR,CELL,FAC,Set.copyOf(more));
  Actor planner=new Actor(ADMIN,CELL,FAC,Set.of("m02:read","m02:book","m02:arrive","m02:slot_publish"));
  // Default ON: as before, and the slot now says that reception published it.
  UUID slot=id(store.slot(job,key(),slotIn(res,2)));
  assertEquals(0L,admin.queryForObject("SELECT reception_setting_version FROM medicuria_schedule.slots WHERE id=?",Long.class,slot));
  assertEquals(true,store.receptionPublish(job).get("viewerMayPublish"));assertEquals(true,store.receptionPublish(job).get("viewerMayBlock"));
  store.setReceptionPublish(settingsAdmin,key(),new ReceptionPublishSettings("OFF","HOSPITAL_POLICY",0L));
  code("permission_denied",()->store.slot(job,key(),slotIn(res,3)));
  code("permission_denied",()->store.blockSlot(job,key(),slot,new Block(1,"OTHER_ADMINISTRATIVE")));
  assertEquals(false,store.receptionPublish(job).get("viewerMayPublish"));assertEquals(false,store.receptionPublish(job).get("viewerMayBlock"));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.slots WHERE facility_id=?",Integer.class,FAC));
  // Somebody can still open slots: the planner, and the head of reception.
  assertEquals(201,store.slot(planner,key(),slotIn(res,4)).status());assertEquals(true,store.receptionPublish(planner).get("viewerMayPublish"));
  assertEquals(201,store.slot(head,key(),slotIn(res,5)).status());assertEquals(true,store.receptionPublish(head).get("viewerMayPublish"));
  store.setReceptionPublish(settingsAdmin,key(),new ReceptionPublishSettings("ON","HOSPITAL_POLICY",1L));
  UUID again=id(store.slot(job,key(),slotIn(res,6)));
  assertEquals(2L,admin.queryForObject("SELECT reception_setting_version FROM medicuria_schedule.slots WHERE id=?",Long.class,again));
 }

 /** V567: block and reopen follow the same setting as publishing, in Java and in the database. */
 @Test void receptionBlocksAndReopensOnlyWhileTheSettingIsOn(){
  UUID res=resource(FAC);Actor supervisor=new Actor(ADMIN,CELL,FAC,Set.of("m02:slot_block"));
  UUID slot=id(store.slot(registrar,key(),slotIn(res,2)));
  assertEquals(true,store.receptionPublish(registrar).get("viewerMayBlock"));
  assertEquals("BLOCKED",body(store.blockSlot(registrar,key(),slot,new Block(1,"OTHER_ADMINISTRATIVE"))).get("status"));
  var stamp=admin.queryForMap("SELECT reception_block_setting_version AS v,reception_block_slot_version AS s FROM medicuria_schedule.slots WHERE id=?",slot);
  assertEquals(0L,((Number)stamp.get("v")).longValue());assertEquals(2L,((Number)stamp.get("s")).longValue());
  assertEquals("OPEN",body(store.unblockSlot(registrar,key(),slot,new Version(2))).get("status"));
  store.setReceptionPublish(settingsAdmin,key(),new ReceptionPublishSettings("OFF","HOSPITAL_POLICY",0L));
  assertEquals(false,store.receptionPublish(registrar).get("viewerMayBlock"));
  code("permission_denied",()->store.blockSlot(registrar,key(),slot,new Block(3,"OTHER_ADMINISTRATIVE")));
  code("permission_denied",()->store.blockSlot(new Actor(REGISTRAR,CELL,FAC,Set.of("m02:read")),key(),slot,new Block(3,"OTHER_ADMINISTRATIVE")));
  // Straight SQL with a reception stamp: refused for the default stamp, for the OFF version and for a stamp of another slot version.
  for(long version:new long[]{0,1})assertThrows(DataAccessException.class,()->admin.update(
   "UPDATE medicuria_schedule.slots SET status='BLOCKED',version=version+1,reception_block_setting_version=?,reception_block_slot_version=4 WHERE id=?",version,slot));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_schedule.slots SET status='BLOCKED',version=version+1,reception_block_setting_version=1,reception_block_slot_version=9 WHERE id=?",slot));
  // The previous version of the service leaves an older stamp in place, and a supervisor is never affected by the setting.
  assertEquals(1,admin.update("UPDATE medicuria_schedule.slots SET status='BLOCKED',block_reason='MAINTENANCE',version=version+1 WHERE id=?",slot));
  assertEquals("OPEN",body(store.unblockSlot(supervisor,key(),slot,new Version(4))).get("status"));
  assertNull(admin.queryForObject("SELECT reception_block_slot_version FROM medicuria_schedule.slots WHERE id=?",Long.class,slot));
 }

 @Test void theDatabaseRefusesAReceptionStampWhenTheStampedVersionIsNotOnAndTheStampIsImmutable(){
  UUID res=resource(FAC);
  store.setReceptionPublish(settingsAdmin,key(),new ReceptionPublishSettings("OFF","HOSPITAL_POLICY",0L));
  // Straight SQL as the runtime role, bypassing Java: the V564 trigger refuses a reception stamp on an OFF version.
  Instant at=Instant.now().plusSeconds(7200);
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_schedule.slots(id,cell_id,facility_id,resource_id,starts_at,ends_at,created_by,published_by_reception,reception_setting_version) VALUES(?,?,?,?,?,?,?,true,1)",
   key(),CELL,FAC,res,Timestamp.from(at),Timestamp.from(at.plusSeconds(600)),REGISTRAR));
  // The installation-default stamp (0) is refused too once the hospital has configured the setting (V566).
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_schedule.slots(id,cell_id,facility_id,resource_id,starts_at,ends_at,created_by,published_by_reception,reception_setting_version) VALUES(?,?,?,?,?,?,?,true,0)",
   key(),CELL,FAC,res,Timestamp.from(at),Timestamp.from(at.plusSeconds(600)),REGISTRAR));
  assertThrows(DataAccessException.class,()->admin.update("INSERT INTO medicuria_schedule.slots(id,cell_id,facility_id,resource_id,starts_at,ends_at,created_by,published_by_reception) VALUES(?,?,?,?,?,?,?,true)",
   key(),CELL,FAC,res,Timestamp.from(at),Timestamp.from(at.plusSeconds(600)),REGISTRAR),"a reception stamp needs a version");
  store.setReceptionPublish(settingsAdmin,key(),new ReceptionPublishSettings("ON","HOSPITAL_POLICY",1L));
  UUID slot=id(store.slot(registrar,key(),slotIn(res,6)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_schedule.slots SET published_by_reception=false,reception_setting_version=NULL WHERE id=?",slot));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_schedule.reception_publish_setting_versions WHERE facility_id=?",FAC));
 }
}
