package org.medicuria.scheduling;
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
import static org.medicuria.scheduling.SchedulingApplication.*;
import static org.medicuria.scheduling.SchedulingStore.*;

/**
 * M02 production extensions (V004): bounded availability projection and set-once appointment links to the M04 encounter / M16 referral.
 * Real disposable PostgreSQL 18.6 as the restricted runtime role. Synthetic data only.
 */
class SchedulingLinksAvailabilityIntegrationTest{
 private static final UUID CELL=UUID.fromString("02200000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("02200000-0000-4000-8000-000000000002");
 private static final UUID OTHER_FAC=UUID.fromString("02200000-0000-4000-8000-0000000000a2");
 private static final UUID ACTOR=UUID.fromString("02200000-0000-4000-8000-000000000003");
 private static final UUID ISSUER=UUID.fromString("02200000-0000-4000-8000-000000000004");
 private static final UUID PATIENT=UUID.fromString("02200000-0000-4000-8000-000000000005");
 private SchedulingStore store;private JdbcTemplate admin;
 private static UUID key(){return UUID.randomUUID();}
 private Actor actor(String...permissions){return new Actor(ACTOR,CELL,FAC,Set.of(permissions));}
 private Actor stranger(String...permissions){return new Actor(UUID.randomUUID(),CELL,OTHER_FAC,Set.of(permissions));}
 private DriverManagerDataSource ds(String user,String password){return new DriverManagerDataSource(System.getenv("MEDICURIA_M02_TEST_JDBC_URL"),user,password);}
 private static Map<String,Object> body(Reply r){@SuppressWarnings("unchecked") var b=(Map<String,Object>)r.body();return b;}
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 private Instant future(long seconds){return Instant.now().plusSeconds(seconds);}
 @BeforeEach void setup()throws Exception{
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
 private UUID resource(){return id(store.resource(actor("m02:resource_write"),key(),new Resource("ROOM_"+key().toString().substring(0,8).toUpperCase(),"ROOM")));}
 private UUID slot(UUID res,int offset){return id(store.slot(actor("m02:slot_publish"),key(),new Slot(res,future(offset),future(offset+1800))));}
 private UUID proof(){
  UUID id=key();
  admin.update("INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) "+
   "VALUES(?,?,?,?,'synthetic-patient-issuer',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '3 hours')",id,CELL,FAC,PATIENT,ISSUER);
  return id;
 }
 private UUID booked(UUID slot){return id(store.book(actor("m02:book"),key(),new Booking(PATIENT,proof(),slot)));}
 private void advance(UUID appt,long version,String action,String permission){store.appointmentAction(actor(permission),key(),appt,action,new Version(version));}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(Denied.class,e).code);}
 private long count(String sql,Object...args){return admin.queryForObject(sql,Long.class,args);}

 @Test void availabilityListsOnlyOpenFutureUnbookedSlotsInABoundedWindowAndFreesCancelledOnes()throws Exception{
  UUID res=resource();UUID s1=slot(res,3600),s2=slot(res,7200),s3=slot(res,10800),far=slot(res,40*86400);
  UUID blocked=slot(res,14400);admin.update("UPDATE medicuria_schedule.slots SET status='BLOCKED' WHERE id=?",blocked);
  UUID appt=booked(s2);
  var window=store.availability(actor("m02:read"),res,Instant.now(),future(7*86400),50);
  @SuppressWarnings("unchecked") var slots=(List<Map<String,Object>>)window.get("slots");
  assertEquals(List.of(s1.toString(),s3.toString()),slots.stream().map(m->(String)m.get("slotId")).toList(),"booked, blocked and out-of-window slots are excluded, earliest first");
  assertEquals(1,((List<?>)store.availability(actor("m02:read"),res,Instant.now(),future(7*86400),1).get("slots")).size(),"limit applies");
  store.appointmentAction(actor("m02:cancel"),key(),appt,"cancel",new Version(1));
  assertEquals(3,((List<?>)store.availability(actor("m02:read"),res,Instant.now(),future(7*86400),50).get("slots")).size(),"a cancelled appointment frees its slot");
  code("invalid_window",()->store.availability(actor("m02:read"),res,future(100),future(50),10));
  code("invalid_window",()->store.availability(actor("m02:read"),res,Instant.now(),future(90*86400),10));
  code("invalid_window",()->store.availability(actor("m02:read"),res,Instant.now(),future(86400),101));
  code("permission_denied",()->store.availability(actor("m02:book"),res,Instant.now(),future(86400),10));
  admin.update("UPDATE medicuria_schedule.resources SET status='SUSPENDED' WHERE id=?",res);
  code("resource_not_active",()->store.availability(actor("m02:read"),res,Instant.now(),future(86400),10));
  code("not_found",()->store.availability(stranger("m02:read"),res,Instant.now(),future(86400),10));
 }

 /** Showing free times or shifts must not wait while somebody books or changes the same clinic. */
 @Test void freeTimesAndShiftsAreShownWhileTheResourceIsLocked()throws Exception{
  UUID res=resource(),s1=slot(res,3600);
  try(Connection writer=admin.getDataSource().getConnection();var lock=writer.prepareStatement("SELECT 1 FROM medicuria_schedule.resources WHERE id=? FOR UPDATE")){
   writer.setAutoCommit(false);lock.setObject(1,res);assertTrue(lock.executeQuery().next());
   var free=assertTimeoutPreemptively(Duration.ofSeconds(10),()->store.availability(actor("m02:read"),res,Instant.now(),future(86400),50));
   assertEquals(List.of(s1.toString()),((List<?>)free.get("slots")).stream().map(m->((Map<?,?>)m).get("slotId")).toList());
   assertNotNull(assertTimeoutPreemptively(Duration.ofSeconds(10),()->store.shifts(actor("m02:read"),res,Instant.now(),future(86400),50)));
   writer.rollback();
  }
 }

 @SuppressWarnings("unchecked")
 @Test void dayWindowListsAppointmentsEarliestFirstWithPatientLinkageOnlyForReadPatient()throws Exception{
  UUID res=resource();UUID late=booked(slot(res,7200)),early=booked(slot(res,3600));booked(slot(res,40*3600));
  Instant from=Instant.now();var window=store.day(actor("m02:read","m02:read_patient"),from,from.plusSeconds(36*3600),50);
  var items=(List<Map<String,Object>>)window.get("items");
  var mine=items.stream().filter(m->List.of(early.toString(),late.toString()).contains(m.get("appointmentId"))).toList();
  assertEquals(List.of(early.toString(),late.toString()),mine.stream().map(m->m.get("appointmentId")).toList(),"earliest slot first; the slot outside the window is not listed");
  assertEquals(PATIENT.toString(),mine.get(0).get("patientRef"));
  assertEquals(Boolean.FALSE,window.get("truncated"));
  var minimal=(List<Map<String,Object>>)store.day(actor("m02:read"),from,from.plusSeconds(36*3600),50).get("items");
  assertTrue(minimal.stream().noneMatch(m->m.containsKey("patientRef")),"patient linkage is minimum-necessary");
  assertEquals(Boolean.TRUE,store.day(actor("m02:read"),from,from.plusSeconds(36*3600),1).get("truncated"));
  code("invalid_window",()->store.day(actor("m02:read"),future(100),future(50),10));
  code("invalid_window",()->store.day(actor("m02:read"),Instant.now(),future(37*3600),10));
  code("invalid_window",()->store.day(actor("m02:read"),Instant.now(),future(3600),101));
  code("permission_denied",()->store.day(actor("m02:book"),Instant.now(),future(3600),10));
  assertTrue(((List<?>)store.day(stranger("m02:read"),from,from.plusSeconds(36*3600),50).get("items")).stream()
   .noneMatch(m->List.of(early.toString(),late.toString()).contains(((Map<?,?>)m).get("appointmentId"))),"another facility sees nothing");
 }
 /** The patient portal reads what the desk moved or cancelled: one row for each booking, with its present time and state. */
 @SuppressWarnings("unchecked")
 @Test void movedAndCancelledBookingsAreListedOnceWithTheirPresentState(){
  UUID res=resource(),later=slot(res,10800);UUID moved=booked(slot(res,3600)),gone=booked(slot(res,7200));booked(slot(res,14400));
  var reader=actor("m02:read_patient");
  assertEquals(List.of(),store.appointmentChanges(reader,null,200).get("items"),"a new booking is no change");
  store.reschedule(actor("m02:book"),key(),moved,new Move(1,later,null));
  store.appointmentAction(actor("m02:cancel"),key(),gone,"cancel",new Version(1));
  var items=(List<Map<String,Object>>)store.appointmentChanges(reader,null,200).get("items");
  assertEquals(Set.of(moved.toString(),gone.toString()),new HashSet<>(items.stream().map(m->m.get("appointmentId")).toList()));assertEquals(2,items.size());
  var m=items.stream().filter(x->x.get("appointmentId").equals(moved.toString())).findFirst().orElseThrow();
  assertEquals(admin.queryForObject("SELECT starts_at FROM medicuria_schedule.slots WHERE id=?",Timestamp.class,later).toInstant().toString(),m.get("startsAt"));
  assertEquals(PATIENT.toString(),m.get("patientRef"));assertEquals(items,store.appointmentChanges(reader,null,200).get("items"),"read again: the same change ids");
  store.appointmentAction(actor("m02:cancel"),key(),moved,"cancel",new Version(2));
  var first=store.appointmentChanges(reader,null,1);assertEquals(Boolean.TRUE,first.get("hasMore"));
  var one=((List<Map<String,Object>>)first.get("items")).getFirst();
  var two=((List<Map<String,Object>>)store.appointmentChanges(reader,UUID.fromString((String)one.get("appointmentId")),1).get("items")).getFirst();
  assertNotEquals(one.get("appointmentId"),two.get("appointmentId"));assertEquals("CANCELLED",one.get("status"));assertEquals("CANCELLED",two.get("status"));
  assertEquals(List.of(),store.appointmentChanges(stranger("m02:read_patient"),null,200).get("items"));
  code("permission_denied",()->store.appointmentChanges(actor("m02:read"),null,200));code("invalid_limit",()->store.appointmentChanges(reader,null,201));
 }
 @SuppressWarnings("unchecked")
 @Test void patientAppointmentsListOnlyThatPatientInThisFacilityNewestFirst()throws Exception{
  UUID res=resource();UUID early=booked(slot(res,3600)),late=booked(slot(res,7200));
  var page=store.patientAppointments(actor("m02:read","m02:read_patient"),PATIENT,50);
  var ids=((List<Map<String,Object>>)page.get("items")).stream().map(m->m.get("appointmentId")).toList();
  assertTrue(ids.indexOf(late.toString())>=0&&ids.indexOf(late.toString())<ids.indexOf(early.toString()),"newest slot first");
  assertEquals(Boolean.TRUE,store.patientAppointments(actor("m02:read","m02:read_patient"),PATIENT,1).get("hasMore"));
  assertTrue(((List<?>)store.patientAppointments(actor("m02:read","m02:read_patient"),UUID.randomUUID(),50).get("items")).isEmpty(),"another patient sees nothing");
  assertTrue(((List<?>)store.patientAppointments(stranger("m02:read","m02:read_patient"),PATIENT,50).get("items")).isEmpty(),"another facility sees nothing");
  code("permission_denied",()->store.patientAppointments(actor("m02:read"),PATIENT,10));
  code("invalid_request",()->store.patientAppointments(actor("m02:read_patient"),PATIENT,101));
 }
 @Test void linksAreSetOnceImmutableAndRequireArrivalForAnEncounter()throws Exception{
  UUID res=resource(),s=slot(res,3600);UUID appt=booked(s);UUID enc=UUID.randomUUID(),ref=UUID.randomUUID();var who=actor("m02:link","m02:read");
  code("permission_denied",()->store.link(actor("m02:read"),key(),appt,new LinkRequest(null,ref)));
  code("invalid_link",()->store.link(who,key(),appt,new LinkRequest(null,null)));
  code("encounter_requires_arrival",()->store.link(who,key(),appt,new LinkRequest(enc,null)));
  code("not_found",()->store.links(who,appt));
  assertEquals(201,store.link(who,key(),appt,new LinkRequest(null,ref)).status(),"a referral link needs no arrival");
  code("already_linked",()->store.link(who,key(),appt,new LinkRequest(enc,null)));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_schedule.appointment_links SET encounter_ref=? WHERE appointment_id=?",enc,appt));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_schedule.appointment_links WHERE appointment_id=?",appt));
  assertEquals(ref.toString(),store.links(who,appt).get("referralRef"));
  UUID second=booked(slot(res,9000));
  advance(second,1,"confirm","m02:confirm");advance(second,2,"arrive","m02:arrive");
  assertEquals(201,store.link(who,key(),second,new LinkRequest(enc,null)).status(),"an arrived appointment can be bound to its encounter");
  assertEquals(enc.toString(),store.links(who,second).get("encounterRef"));
  UUID cancelled=booked(slot(res,12000));store.appointmentAction(actor("m02:cancel"),key(),cancelled,"cancel",new Version(1));
  code("appointment_closed",()->store.link(who,key(),cancelled,new LinkRequest(null,ref)));
  assertEquals(count("SELECT count(*) FROM medicuria_schedule.audit_events"),count("SELECT count(*) FROM medicuria_schedule.outbox"),"every link has its audit and outbox row");
  assertEquals(2L,count("SELECT count(*) FROM medicuria_schedule.audit_events WHERE action='LINKED'"));
 }

 /** m02.doctor.mayManageAppointments off stops doctors, not a patient who gives up their own booking in the portal. */
 @Test void aPatientMayGiveUpABookingWhenDoctorsMayNotManageAppointments(){
  UUID res=resource(),a=booked(slot(res,3600)),b=booked(slot(res,7200)),c=booked(slot(res,10800));
  advance(a,1,"confirm","m02:confirm");
  store.setDoctorAppointments(actor("m02:facility_settings"),key(),new ReceptionPublishSettings("OFF","HOSPITAL_POLICY",0L));
  Actor portal=actor("m02:read","m02:read_patient","m02:cancel"),doctor=actor("m02:read","m02:book","m02:confirm","m02:cancel","m02:no_show","m02:fulfil");
  // A doctor stays refused, also with the patient's reason; the portal's connection is refused for any other reason and any other step.
  code("doctor_appointments_off",()->store.appointmentAction(doctor,key(),b,"cancel",new Closure(1,"PATIENT_REQUEST")));
  code("doctor_appointments_off",()->store.appointmentAction(portal,key(),b,"cancel",new Closure(1,null)));
  code("permission_denied",()->store.appointmentAction(portal,key(),b,"confirm",new Closure(1,null)));
  assertEquals("CANCELLED",body(store.appointmentAction(portal,key(),a,"cancel",new Closure(2,"PATIENT_REQUEST"))).get("status"));
  // The front desk is never affected by the setting.
  assertEquals("CANCELLED",body(store.appointmentAction(actor("m02:book","m02:arrive","m02:cancel"),key(),c,"cancel",new Closure(1,null))).get("status"));
 }

 @Test void concurrentLinkAttemptsAdmitExactlyOneAndStrangersSeeNothing()throws Exception{
  UUID res=resource();UUID appt=booked(slot(res,3600));var who=actor("m02:link");int n=6;var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<Boolean>> fs=new ArrayList<>();
  for(int i=0;i<n;i++)fs.add(pool.submit(()->{go.await();try{store.link(who,key(),appt,new LinkRequest(null,UUID.randomUUID()));return true;}catch(Denied|DataAccessException e){return false;}}));
  go.countDown();int ok=0;for(var f:fs)if(f.get(60,TimeUnit.SECONDS))ok++;pool.shutdown();
  assertEquals(1,ok);assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointment_links WHERE appointment_id=?",appt));
  code("not_found",()->store.link(stranger("m02:link"),key(),appt,new LinkRequest(null,UUID.randomUUID())));
  code("not_found",()->store.links(stranger("m02:read"),appt));
  UUID k=key();var again=stranger("m02:link");
  assertEquals(0L,count("SELECT count(*) FROM medicuria_schedule.appointment_links WHERE facility_id=?",OTHER_FAC));
 }
}
