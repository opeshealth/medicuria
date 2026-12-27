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
 * M02 production extensions V005-V007: facility time zone + recurrence (UTC persistence), multi-resource co-booking, roster read model and
 * fail-closed qualification coverage, minimum-necessary projection, fail-closed override / reminder / proxy ports, and the fenced outbox dispatcher.
 * Real disposable PostgreSQL 18.6 as the restricted runtime role. Synthetic data only.
 */
class SchedulingProductionExtensionsIntegrationTest{
 private static final UUID CELL=UUID.fromString("02400000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("02400000-0000-4000-8000-000000000002");
 private static final UUID OTHER_FAC=UUID.fromString("02400000-0000-4000-8000-0000000000a2");
 private static final UUID ACTOR=UUID.fromString("02400000-0000-4000-8000-000000000003");
 private static final UUID ISSUER=UUID.fromString("02400000-0000-4000-8000-000000000004");
 private static final UUID PATIENT=UUID.fromString("02400000-0000-4000-8000-000000000005");
 private SchedulingStore store;private JdbcTemplate admin;private DriverManagerDataSource dispatcherDs;
 private static UUID key(){return UUID.randomUUID();}
 private Actor actor(String...permissions){return new Actor(ACTOR,CELL,FAC,Set.of(permissions));}
 private Actor stranger(String...permissions){return new Actor(UUID.randomUUID(),CELL,OTHER_FAC,Set.of(permissions));}
 private DriverManagerDataSource ds(String user,String password){return new DriverManagerDataSource(System.getenv("MEDICURIA_M02_TEST_JDBC_URL"),user,password);}
 private static Map<String,Object> body(Reply r){@SuppressWarnings("unchecked") var b=(Map<String,Object>)r.body();return b;}
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 private Instant future(long seconds){return Instant.now().plusSeconds(seconds);}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(Denied.class,e).code);}
private static void code(String expected,org.junit.jupiter.api.function.Executable e,String why){assertEquals(expected,assertThrows(Denied.class,e,why).code,why);}
 private long count(String sql,Object...args){return admin.queryForObject(sql,Long.class,args);}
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
  var runtime=ds("medicuria_schedule_runtime","m02-ci-only");
  store=newStore(Clock.systemUTC(),SchedulingPorts.DENY_OVERRIDE,SchedulingPorts.NO_REMINDER_CHANNEL,SchedulingPorts.DENY_PROXY);
  dispatcherDs=ds("medicuria_schedule_dispatcher","m02-dispatch-ci");
 }
 private SchedulingStore newStore(Clock clock,SchedulingPorts.OverrideGovernance o,SchedulingPorts.ReminderChannel r,SchedulingPorts.ConsentPort c){
  var runtime=ds("medicuria_schedule_runtime","m02-ci-only");
  return new SchedulingStore(new JdbcTemplate(runtime),JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),clock,"medicuria_schedule_runtime",o,r,c);
 }
 private UUID resource(String type){return id(store.resource(actor("m02:resource_write"),key(),new Resource("R_"+key().toString().substring(0,8).toUpperCase(),type)));}
 private UUID slot(UUID res,long startOffset,long endOffset){return id(store.slot(actor("m02:slot_publish"),key(),new Slot(res,future(startOffset),future(endOffset))));}
 private UUID proof(){
  UUID id=key();
  admin.update("INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) "+
   "VALUES(?,?,?,?,'synthetic-patient-issuer',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '3 hours')",id,CELL,FAC,PATIENT,ISSUER);
  return id;
 }
 private UUID booked(UUID slot){return id(store.book(actor("m02:book"),key(),new Booking(PATIENT,proof(),slot)));}

 // ---------------------------------------------------------------- time zone and recurrence
 @Test void recurrenceExpandsInTheFacilityZoneWithDstCorrectUtcPersistenceAndIsIdempotent()throws Exception{
  var fixed=newStore(Clock.fixed(Instant.parse("2027-03-01T00:00:00Z"),ZoneOffset.UTC),SchedulingPorts.DENY_OVERRIDE,SchedulingPorts.NO_REMINDER_CHANNEL,SchedulingPorts.DENY_PROXY);
  UUID res=id(fixed.resource(actor("m02:resource_write"),key(),new Resource("CLINIC_A","CLINIC")));
  var rule=new Recurrence(res,"09:00",30,List.of(1,2,3,4,5,6,7),java.time.LocalDate.parse("2027-03-12"),java.time.LocalDate.parse("2027-03-16"));
  code("permission_denied",()->fixed.setFacility(actor("m02:read"),key(),new FacilitySettings("America/Toronto",null)));
  code("invalid_time_zone",()->fixed.setFacility(actor("m02:facility_settings"),key(),new FacilitySettings("Mars/Olympus",null)));
  code("invalid_time_zone",()->fixed.setFacility(actor("m02:facility_settings"),key(),new FacilitySettings("+02:00",null)));
  assertEquals(false,fixed.facility(actor("m02:read")).get("configured"));
  // A hospital that has saved no zone works in the zone given at installation; a series is published, 09:00 in Douala (UTC+1).
  assertEquals("Africa/Douala",fixed.facility(actor("m02:read")).get("defaultTimeZone"));
  UUID early=id(fixed.resource(actor("m02:resource_write"),key(),new Resource("CLINIC_B","CLINIC")));
  var oneDay=new Recurrence(early,"09:00",30,List.of(1,2,3,4,5,6,7),rule.validFrom(),rule.validFrom());
  assertEquals("Africa/Douala",body(fixed.recurrence(actor("m02:slot_publish"),key(),oneDay)).get("timeZone"));
  assertEquals("2027-03-12T08:00",admin.queryForObject("SELECT to_char(starts_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI') FROM medicuria_schedule.slots WHERE resource_id=?",String.class,early));
  assertEquals(201,fixed.setFacility(actor("m02:facility_settings"),key(),new FacilitySettings("America/Toronto",null)).status());
  code("stale_version",()->fixed.setFacility(actor("m02:facility_settings"),key(),new FacilitySettings("America/Toronto",null)));
  assertEquals("America/Toronto",fixed.facility(actor("m02:read")).get("timeZone"));
  UUID k=key();
  var first=fixed.recurrence(actor("m02:slot_publish"),k,rule);
  assertEquals(201,first.status());assertEquals(5,body(first).get("slotsCreated"));assertEquals(0,body(first).get("slotsSkipped"));
  var replay=fixed.recurrence(actor("m02:slot_publish"),k,rule);
  assertEquals(body(first),body(replay),"same key replays the stored response");
  assertEquals(5L,count("SELECT count(*) FROM medicuria_schedule.slots WHERE resource_id=?",res));
  // 09:00 local: EST (UTC-5) on 12 March 2027, EDT (UTC-4) from 14 March 2027
  List<String> utc=admin.queryForList("SELECT to_char(starts_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI') FROM medicuria_schedule.slots WHERE resource_id=? ORDER BY starts_at",String.class,res);
  assertEquals(List.of("2027-03-12T14:00","2027-03-13T14:00","2027-03-14T13:00","2027-03-15T13:00","2027-03-16T13:00"),utc);
  var again=fixed.recurrence(actor("m02:slot_publish"),key(),rule);
  assertEquals(0,body(again).get("slotsCreated"));assertEquals(5,body(again).get("slotsSkipped"),"overlapping slots are skipped, not duplicated");
  assertEquals(5L,count("SELECT count(*) FROM medicuria_schedule.slots WHERE resource_id=?",res));
  assertEquals(count("SELECT count(*) FROM medicuria_schedule.audit_events"),count("SELECT count(*) FROM medicuria_schedule.outbox"));
  code("invalid_recurrence",()->fixed.recurrence(actor("m02:slot_publish"),key(),new Recurrence(res,"09:00",30,List.of(8),rule.validFrom(),rule.validUntil())));
  code("invalid_recurrence",()->fixed.recurrence(actor("m02:slot_publish"),key(),new Recurrence(res,"25:00",30,List.of(1),rule.validFrom(),rule.validUntil())));
  code("invalid_recurrence",()->fixed.recurrence(actor("m02:slot_publish"),key(),new Recurrence(res,"09:00",30,List.of(1,1),rule.validFrom(),rule.validUntil())));
  code("invalid_recurrence",()->fixed.recurrence(actor("m02:slot_publish"),key(),new Recurrence(res,"09:00",30,List.of(1),rule.validFrom(),rule.validFrom().plusDays(200))));
  code("not_found",()->fixed.recurrence(new Actor(UUID.randomUUID(),CELL,OTHER_FAC,Set.of("m02:slot_publish")),key(),rule));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_schedule.recurrence_rules SET duration_minutes=60"));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_schedule.facility_settings WHERE facility_id=?",OTHER_FAC));
 }

 // ---------------------------------------------------------------- multi-resource booking
 @Test void aCoBookedRoomIsHeldAtomicallyReleasedOnCancelAndInvisibleToAvailability()throws Exception{
  UUID provider=resource("PROVIDER"),room=resource("ROOM");
  UUID pSlot=slot(provider,3600,5400),rSlot=slot(room,3000,6000);
  var who=actor("m02:book");
  code("invalid_booking",()->store.book(who,key(),new Booking(PATIENT,proof(),pSlot,List.of(pSlot),null)));
  code("invalid_booking",()->store.book(who,key(),new Booking(PATIENT,proof(),pSlot,Arrays.asList(rSlot,null),null)));
  UUID tooShort=slot(resource("ROOM"),3700,4000);
  code("invalid_booking",()->store.book(who,key(),new Booking(PATIENT,proof(),pSlot,List.of(tooShort),null)),"a held slot must cover the primary window");
  UUID sameResource=slot(provider,9000,10000);
  code("invalid_booking",()->store.book(who,key(),new Booking(PATIENT,proof(),pSlot,List.of(sameResource),null)));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_schedule.appointments"),"every refusal booked nothing");
  var reply=store.book(who,key(),new Booking(PATIENT,proof(),pSlot,List.of(rSlot),null));
  assertEquals(201,reply.status());UUID appt=id(reply);
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointment_extra_slots WHERE appointment_id=? AND released_at IS NULL",appt));
  code("slot_not_open",()->store.book(who,key(),new Booking(PATIENT,proof(),rSlot)),"a held room slot cannot be booked alone");
  UUID other=resource("PROVIDER");UUID oSlot=slot(other,3600,5400);
  code("slot_not_open",()->store.book(who,key(),new Booking(PATIENT,proof(),oSlot,List.of(rSlot),null)),"nor co-booked twice");
  @SuppressWarnings("unchecked") var open=(List<Map<String,Object>>)store.availability(actor("m02:read"),room,Instant.now(),future(86400),50).get("slots");
  assertFalse(open.stream().anyMatch(m->rSlot.toString().equals(m.get("slotId"))),"held slot is not offered");
  code("companion_slot_unavailable",()->store.reschedule(who,key(),appt,new Move(1,slot(provider,20000,21000))));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_schedule.appointment_extra_slots"));
  assertEquals(200,store.appointmentAction(actor("m02:cancel"),key(),appt,"cancel",new Version(1)).status());
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointment_extra_slots WHERE appointment_id=? AND released_at IS NOT NULL",appt));
  assertEquals(201,store.book(who,key(),new Booking(PATIENT,proof(),oSlot,List.of(rSlot),null)).status(),"cancelling released the room");
  assertEquals(count("SELECT count(*) FROM medicuria_schedule.audit_events"),count("SELECT count(*) FROM medicuria_schedule.outbox"));
 }

 @Test void movePreservesCompanionCoverageRetryAndHistory(){
  UUID provider=resource("PROVIDER"),room=resource("ROOM"),equipment=resource("EQUIPMENT");
  UUID first=slot(provider,4000,4600),second=slot(provider,8000,8600);
  UUID oldRoom=slot(room,3800,4800),newRoom=slot(room,7800,8800),equipmentSlot=slot(equipment,3600,9000);
  Actor scheduler=actor("m02:book");
  UUID appt=id(store.book(scheduler,key(),new Booking(PATIENT,proof(),first,List.of(oldRoom,equipmentSlot),null)));
  UUID busy=booked(newRoom);
  code("companion_slot_unavailable",()->store.reschedule(scheduler,key(),appt,new Move(1,second)));
  code("not_found",()->store.reschedule(stranger("m02:book"),key(),appt,new Move(1,second)));
  String holds="SELECT count(*) FROM medicuria_schedule.appointment_extra_slots WHERE appointment_id=? AND slot_id=?";
  assertEquals(1L,count(holds+" AND released_at IS NULL",appt,oldRoom));
  assertEquals(0L,count(holds,appt,newRoom));
  store.appointmentAction(actor("m02:cancel"),key(),busy,"cancel",new Version(1));
  UUID retry=key();
  assertEquals(200,store.reschedule(scheduler,retry,appt,new Move(1,second)).status());
  assertEquals(200,store.reschedule(scheduler,retry,appt,new Move(1,second)).status());
  code("stale_version",()->store.reschedule(scheduler,key(),appt,new Move(1,first)));
  assertEquals(1L,count(holds+" AND released_at IS NOT NULL",appt,oldRoom));
  assertEquals(1L,count(holds+" AND released_at IS NULL",appt,newRoom));
  assertEquals(200,store.reschedule(scheduler,key(),appt,new Move(2,first)).status());
  assertEquals(2L,count(holds,appt,oldRoom));
  assertEquals(1L,count(holds+" AND released_at IS NULL",appt,oldRoom));
  assertEquals(1L,count(holds+" AND released_at IS NOT NULL",appt,newRoom));
  assertEquals(1L,count(holds,appt,equipmentSlot));
  assertEquals(1L,count(holds+" AND released_at IS NULL",appt,equipmentSlot));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_schedule.audit_events WHERE aggregate_id=? AND action='RESCHEDULE'",appt));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_schedule.outbox WHERE aggregate_id=? AND event_type='m02.appointment.RESCHEDULE'",appt));
 }
 @Test void twoConcurrentMovesCannotAcquireTheSameCompanionSlot()throws Exception{
  UUID room=resource("ROOM"),firstProvider=resource("PROVIDER"),secondProvider=resource("PROVIDER");
  UUID left=slot(firstProvider,4000,4600),right=slot(secondProvider,8000,8600);
  UUID oldLeft=slot(room,3800,4800),oldRight=slot(room,7800,8800),newRoom=slot(room,11800,12800);
  UUID leftTarget=slot(firstProvider,12000,12600),rightTarget=slot(secondProvider,12000,12600);
  Actor scheduler=actor("m02:book");
  UUID a=id(store.book(scheduler,key(),new Booking(PATIENT,proof(),left,List.of(oldLeft),null)));
  UUID b=id(store.book(scheduler,key(),new Booking(PATIENT,proof(),right,List.of(oldRight),null)));
  var start=new java.util.concurrent.CountDownLatch(1);
  try(var pool=java.util.concurrent.Executors.newFixedThreadPool(2)){
   List<java.util.concurrent.Future<Boolean>> results=new ArrayList<>();
   for(var move:List.of(List.of(a,leftTarget),List.of(b,rightTarget)))results.add(pool.submit(()->{
    start.await();
    try{store.reschedule(scheduler,key(),move.get(0),new Move(1,move.get(1)));return true;}
    catch(Denied ex){assertEquals("slot_not_open",ex.code);return false;}
   }));
   start.countDown();assertNotEquals(results.get(0).get(15,java.util.concurrent.TimeUnit.SECONDS),results.get(1).get(15,java.util.concurrent.TimeUnit.SECONDS));
  }
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointment_extra_slots WHERE slot_id=? AND released_at IS NULL",newRoom));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_schedule.appointment_extra_slots WHERE released_at IS NULL"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointments WHERE version=2"));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.audit_events WHERE action='RESCHEDULE'"));
 }
 @Test void proofSelectionRequiresIndependentLiveEvidenceAndExactPurposeGrants(){
  UUID proof=proof();var request=new PatientSelection(proof,"BOOK");
  Actor scheduler=actor("m02:book","m02:read_patient");
  assertEquals(Map.of("patientRef",PATIENT),store.selectPatient(scheduler,request));
  code("permission_denied",()->store.selectPatient(actor("m02:book"),request));
  code("permission_denied",()->store.selectPatient(actor("m02:read_patient"),request));
  code("permission_denied",()->store.selectPatient(scheduler,new PatientSelection(proof,"WAITLIST")));
  assertEquals(Map.of("patientRef",PATIENT),store.selectPatient(actor("m02:waitlist","m02:read_patient"),new PatientSelection(proof,"WAITLIST")));
  code("invalid_purpose",()->store.selectPatient(scheduler,new PatientSelection(proof,"REGISTRY")));
  code("evidence_unavailable",()->store.selectPatient(stranger("m02:read_patient","m02:book"),request));
  code("evidence_unavailable",()->store.selectPatient(new Actor(ACTOR,key(),FAC,scheduler.grants()),request));
  code("evidence_unavailable",()->store.selectPatient(new Actor(ISSUER,CELL,FAC,scheduler.grants()),request));
  code("evidence_unavailable",()->store.selectPatient(scheduler,new PatientSelection(key(),"BOOK")));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_schedule.audit_events WHERE aggregate_type='patient_selection' AND aggregate_id=?",proof));
  admin.update("UPDATE medicuria_schedule.patient_proofs SET revoked_at=clock_timestamp() WHERE proof_id=?",proof);
  code("evidence_unavailable",()->store.selectPatient(scheduler,request));
  code("evidence_unavailable",()->store.book(scheduler,key(),new Booking(PATIENT,proof,slot(resource("ROOM"),4000,4600))));
 }
 @Test void concurrentCoBookingsOfOneRoomSlotAdmitExactlyOne()throws Exception{
  UUID room=resource("ROOM");UUID rSlot=slot(room,3000,6000);int n=6;
  List<UUID> slots=new ArrayList<>();for(int i=0;i<n;i++)slots.add(slot(resource("PROVIDER"),3600,5400));
  List<UUID> proofs=new ArrayList<>();for(int i=0;i<n;i++)proofs.add(proof());
  var pool=Executors.newFixedThreadPool(n);var go=new CountDownLatch(1);List<Future<Boolean>> fs=new ArrayList<>();
  for(int i=0;i<n;i++){final int j=i;fs.add(pool.submit(()->{go.await();
   try{store.book(actor("m02:book"),key(),new Booking(PATIENT,proofs.get(j),slots.get(j),List.of(rSlot),null));return true;}
   catch(Denied|DataAccessException e){return false;}}));}
  go.countDown();int ok=0;for(var f:fs)if(f.get(60,TimeUnit.SECONDS))ok++;pool.shutdown();
  assertEquals(1,ok);
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointment_extra_slots WHERE slot_id=? AND released_at IS NULL",rSlot));
 }

 // ---------------------------------------------------------------- roster read model
 @Test void aRosterRequiredResourceIsBookableOnlyUnderAQualifiedUnrevokedShiftAndFeedIsIdempotent()throws Exception{
  UUID res=id(store.resource(actor("m02:resource_write"),key(),new Resource("PROV_RN","PROVIDER",true,"RN")));
  UUID s=slot(res,3600,5400);UUID staff=key();UUID event=key();
  var feed=actor("m02:roster_ingest","m02:read");
  code("roster_unavailable",()->store.book(actor("m02:book"),key(),new Booking(PATIENT,proof(),s)),"no feed data means no booking (fail closed)");
  assertTrue(((List<?>)store.availability(actor("m02:read"),res,Instant.now(),future(86400),10).get("slots")).isEmpty(),"uncovered slots are not offered");
  code("permission_denied",()->store.ingestShift(actor("m02:book"),key(),new RosterShift(res,staff,future(3000),future(6000),List.of("RN"),"hr.roster",event)));
  code("invalid_shift",()->store.ingestShift(feed,key(),new RosterShift(res,staff,future(3000),future(6000),List.of("rn;DROP"),"hr.roster",event)));
  code("invalid_shift",()->store.ingestShift(feed,key(),new RosterShift(res,staff,future(6000),future(3000),List.of("RN"),"hr.roster",event)));
  var wrongQualification=store.ingestShift(feed,key(),new RosterShift(res,staff,future(3000),future(6000),List.of("HCA"),"hr.roster",key()));
  assertEquals(201,wrongQualification.status());
  code("roster_unavailable",()->store.book(actor("m02:book"),key(),new Booking(PATIENT,proof(),s)),"wrong qualification does not cover");
  var shift=store.ingestShift(feed,key(),new RosterShift(res,staff,future(3000),future(6000),List.of("RN","BLS"),"hr.roster",event));
  assertEquals(201,shift.status());
  var duplicate=store.ingestShift(feed,key(),new RosterShift(res,staff,future(3000),future(6000),List.of("RN","BLS"),"hr.roster",event));
  assertEquals(200,duplicate.status());assertEquals("DUPLICATE",body(duplicate).get("status"));assertEquals(id(shift).toString(),body(duplicate).get("id"));
  assertEquals(2L,count("SELECT count(*) FROM medicuria_schedule.roster_shifts"),"a redelivered event creates nothing");
  assertEquals(1,((List<?>)store.availability(actor("m02:read"),res,Instant.now(),future(86400),10).get("slots")).size());
  @SuppressWarnings("unchecked") var listed=(List<Map<String,Object>>)store.shifts(feed,res,Instant.now(),future(86400),10).get("shifts");
  assertEquals(2,listed.size());
  UUID appt=booked(s);UUID edge=slot(res,5400,5900);
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointments WHERE id=?",appt));
  code("not_found",()->store.ingestShift(stranger("m02:roster_ingest"),key(),new RosterShift(res,staff,future(3000),future(6000),List.of("RN"),"hr.roster",key())));
  code("not_found",()->store.revokeShift(stranger("m02:roster_ingest"),key(),id(shift)));
  assertEquals(200,store.revokeShift(feed,key(),id(shift)).status());
  code("invalid_transition",()->store.revokeShift(feed,key(),id(shift)));
  UUID later=edge;
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_schedule.roster_shifts SET staff_ref=gen_random_uuid()"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_schedule.roster_shifts"));
  code("roster_unavailable",()->store.book(actor("m02:book"),key(),new Booking(PATIENT,proof(),later)));
  assertEquals(count("SELECT count(*) FROM medicuria_schedule.audit_events"),count("SELECT count(*) FROM medicuria_schedule.outbox"));
 }

 // ---------------------------------------------------------------- minimum-necessary projection
 @Test void listsAndPagesOmitPatientAndStaffIdentifiersUnlessReadPatientIsGranted()throws Exception{
  UUID res=resource("ROOM");UUID appt=booked(slot(res,3600,5400));
  store.waitlist(actor("m02:waitlist"),key(),new Wait(PATIENT,proof(),res));
  for(String table:List.of("appointments","waitlist")){
   var plain=store.list(actor("m02:read"),table,10).get(0);
   for(String hidden:List.of("patient_ref","proof_id","creator_id","last_actor","created_by","updated_by"))assertFalse(plain.containsKey(hidden),table+"."+hidden);
   assertTrue(plain.containsKey("status")&&plain.containsKey("version")&&plain.containsKey("id"));
   var privileged=store.list(actor("m02:read","m02:read_patient"),table,10).get(0);
   assertEquals(PATIENT,privileged.get("patient_ref"),table);
  }
  @SuppressWarnings("unchecked") var paged=(List<Map<String,Object>>)store.page(actor("m02:read"),"appointments",10,null).get("items");
  assertFalse(paged.get(0).containsKey("patient_ref"));
  assertFalse(store.list(actor("m02:read"),"resources",10).get(0).containsKey("created_by"));
  code("permission_denied",()->store.list(actor("m02:read_patient"),"appointments",10));
 }

 @Test @SuppressWarnings("unchecked") void theReceptionDayListIsScopedOrderedBoundedAndHidesThePatientWithoutReadPatient()throws Exception{
  UUID res=resource("CLINIC");
  UUID late=booked(slot(res,7200,9000)),early=booked(slot(res,3600,5400)),outside=booked(slot(res,90000,91800));
  store.appointmentAction(actor("m02:confirm"),key(),early,"confirm",new Version(1));
  Instant from=Instant.now(),to=from.plusSeconds(4*3600);
  var day=store.day(actor("m02:read"),from,to,10);
  var items=(List<Map<String,Object>>)day.get("items");
  assertEquals(List.of(early.toString(),late.toString()),items.stream().map(m->m.get("appointmentId")).toList(),"earliest slot first, the next-day booking excluded");
  assertFalse(items.get(0).containsKey("patientRef"));
  assertEquals(2L,day.get("total"));assertEquals(Map.of("CONFIRMED",1L,"REQUESTED",1L),day.get("statusCounts"));assertEquals(false,day.get("hasMore"));
  // Bookings by service: every service, no top-N cut; open bookings from the window start on, the next-day one included.
  assertEquals(false,day.get("bookedByServiceLimited"));
  assertTrue(((Map<String,Object>)day.get("bookedByService")).values().stream().mapToLong(v->(Long)v).sum()>=3,String.valueOf(day.get("bookedByService")));
  var withPatient=(List<Map<String,Object>>)store.day(actor("m02:read","m02:read_patient"),from,to,1).get("items");
  assertEquals(1,withPatient.size());assertEquals(PATIENT.toString(),withPatient.get(0).get("patientRef"));
  assertEquals(true,store.day(actor("m02:read"),from,to,1).get("hasMore"));
  assertEquals(0L,store.day(new Actor(ACTOR,CELL,OTHER_FAC,Set.of("m02:read")),from,to,10).get("total"),"another facility sees nothing");
  code("permission_denied",()->store.day(actor("m02:book"),from,to,10));
  code("invalid_window",()->store.day(actor("m02:read"),from,from.plusSeconds(37*3600),10));
  code("invalid_window",()->store.day(actor("m02:read"),to,from,10));
  code("invalid_window",()->store.day(actor("m02:read"),from,to,101));
  assertNotNull(outside);
 }

 // ---------------------------------------------------------------- fail-closed ports
 @Test void overrideReminderAndProxyAreRefusedUntilGovernanceChannelAndConsentAreConnected()throws Exception{
  UUID res=resource("ROOM");UUID appt=booked(slot(res,3600,5400));
  code("permission_denied",()->store.override(actor("m02:book"),key(),appt,new OverrideRequest("CLINICAL_URGENCY",1)));
  code("invalid_override",()->store.override(actor("m02:override_request"),key(),appt,new OverrideRequest("lower case",1)));
  code("override_governance_unavailable",()->store.override(actor("m02:override_request"),key(),appt,new OverrideRequest("CLINICAL_URGENCY",1)));
  code("stale_version",()->store.override(actor("m02:override_request"),key(),appt,new OverrideRequest("CLINICAL_URGENCY",9)));
  code("reminder_channel_unavailable",()->store.reminder(actor("m02:remind"),key(),appt),"a requested appointment may be reminded too, but no channel is connected");
  store.appointmentAction(actor("m02:confirm"),key(),appt,"confirm",new Version(1));
  code("permission_denied",()->store.reminder(actor("m02:book"),key(),appt));
  code("reminder_channel_unavailable",()->store.reminder(actor("m02:remind"),key(),appt));
  UUID proxy=key();
  code("proxy_consent_unavailable",()->store.book(actor("m02:book"),key(),new Booking(PATIENT,proof(),slot(res,9000,9600),null,proxy)));
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.appointments"),"no refusal created or changed an appointment");
  assertEquals(0L,count("SELECT count(*) FROM medicuria_schedule.audit_events WHERE action IN('OVERRIDE_AUTHORIZED','REMINDER_REQUESTED')"));

  List<Object> seen=new ArrayList<>();
  var open=newStore(Clock.systemUTC(),(a,id,reason)->seen.add(reason),(a,r)->seen.add(r),(a,patient,p)->seen.add(p));
  assertEquals(200,open.override(actor("m02:override_request"),key(),appt,new OverrideRequest("CLINICAL_URGENCY",2)).status());
  assertEquals(200,open.reminder(actor("m02:remind"),key(),appt).status());
  assertEquals(201,open.book(actor("m02:book"),key(),new Booking(PATIENT,proof(),slot(res,12000,12600),null,proxy)).status());
  assertEquals(3,seen.size());
  var request=(SchedulingPorts.ReminderRequest)seen.get(1);
  assertEquals(appt,request.appointmentId());
  assertEquals(List.of("appointmentId","startsAtUtc","facilityTimeZone","cell","facility"),Arrays.stream(SchedulingPorts.ReminderRequest.class.getRecordComponents()).map(c->c.getName()).toList(),
   "the M37 reminder contract carries no patient identity");
  assertEquals(1L,count("SELECT count(*) FROM medicuria_schedule.audit_events WHERE action='OVERRIDE_AUTHORIZED'"));
 }

 // ---------------------------------------------------------------- outbox dispatcher
 private SchedulingOutboxDispatcher dispatcher(int maxAttempts){
  return new SchedulingOutboxDispatcher(()->{Connection c=dispatcherDs.getConnection();c.setAutoCommit(false);return c;},maxAttempts,Duration.ofSeconds(1),Duration.ofSeconds(8));
 }
 @Test void theDispatcherDeliversEachEventOnceFencesStaleWorkersBacksOffAndDeadLetters()throws Exception{
  UUID res=resource("ROOM");booked(slot(res,3600,5400));
  long events=count("SELECT count(*) FROM medicuria_schedule.outbox");assertTrue(events>=3);
  var d=dispatcher(2);List<UUID> delivered=new ArrayList<>();Instant now=Instant.now();
  var run=d.runOnce(key(),now,100,60,e->delivered.add(e.outboxId()));
  assertEquals(events,run.delivered());assertEquals(0,run.failed());assertEquals(events,new HashSet<>(delivered).size());
  assertEquals(0,d.runOnce(key(),now,100,60,e->fail("already delivered")).delivered(),"delivered events are final");
  assertEquals(events,count("SELECT count(*) FROM medicuria_schedule.outbox_dispatch WHERE delivered_at IS NOT NULL"));
  // failures: retried with backoff, then dead-lettered, never faked as delivered
  booked(slot(res,20000,21000));
  var failing=dispatcher(2);
  var r1=failing.runOnce(key(),now,100,60,e->{throw new IllegalStateException("sink down");});
  assertEquals(2,r1.failed());assertEquals(0,r1.deadLettered(),"first failure only schedules a retry");
  assertEquals(0,failing.runOnce(key(),now,100,60,e->fail("not due yet")).delivered(),"backoff holds the retry back");
  var r2=failing.runOnce(key(),now.plusSeconds(30),100,60,e->{throw new IllegalStateException("still down");});
  assertEquals(2,r2.deadLettered());
  assertEquals(2L,count("SELECT count(*) FROM medicuria_schedule.outbox_dispatch WHERE dead_lettered_at IS NOT NULL AND delivered_at IS NULL"));
  assertEquals(0,failing.runOnce(key(),now.plusSeconds(120),100,60,e->fail("dead")).delivered());
  // fencing: a lapsed lease is taken over; the slow worker cannot acknowledge
  booked(slot(res,30000,31000));
  UUID slow=key(),fast=key();
  var staleClaims=d.claim(slow,now,10,5);assertFalse(staleClaims.isEmpty());
  var takeover=d.claim(fast,now.plusSeconds(10),10,60);assertEquals(staleClaims.size(),takeover.size());
  assertTrue(takeover.get(0).fence()>staleClaims.get(0).fence());
  assertFalse(d.markDelivered(staleClaims.get(0),now.plusSeconds(11)),"stale holder");
  assertTrue(d.markDelivered(takeover.get(0),now.plusSeconds(11)));
  // concurrent dispatchers never claim the same event twice
  for(int i=0;i<4;i++)booked(slot(res,40000+i*2000,41000+i*2000));
  var pool=Executors.newFixedThreadPool(4);var go=new CountDownLatch(1);List<Future<List<SchedulingOutboxDispatcher.Claim>>> fs=new ArrayList<>();
  for(int i=0;i<4;i++)fs.add(pool.submit(()->{go.await();return dispatcher(3).claim(key(),Instant.now().plusSeconds(500),100,60);}));
  go.countDown();Set<UUID> claimed=new HashSet<>();int total=0;
  for(var f:fs)for(var c:f.get(60,TimeUnit.SECONDS)){total++;claimed.add(c.event().outboxId());}
  pool.shutdown();assertEquals(total,claimed.size(),"SKIP LOCKED: each event is claimed by one dispatcher");
 }

 @Test void dispatcherAndRuntimeRolesHaveOnlyTheirOwnAuthority()throws Exception{
  UUID res=resource("ROOM");booked(slot(res,3600,5400));dispatcher(2).claim(key(),Instant.now(),10,60);
  try(Connection c=dispatcherDs.getConnection();Statement st=c.createStatement()){
   assertThrows(SQLException.class,()->st.execute("UPDATE medicuria_schedule.outbox SET payload='{}'::jsonb"),"event content is immutable and not updatable");
   assertThrows(SQLException.class,()->st.execute("INSERT INTO medicuria_schedule.resources(id,cell_id,facility_id,resource_code,resource_type,created_by) VALUES(gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'X_X','ROOM',gen_random_uuid())"));
   assertThrows(SQLException.class,()->st.execute("SELECT 1 FROM medicuria_schedule.patient_proofs LIMIT 1"));
   assertThrows(SQLException.class,()->st.execute("DELETE FROM medicuria_schedule.outbox_dispatch"));
   assertThrows(SQLException.class,()->st.execute("UPDATE medicuria_schedule.outbox_dispatch SET outbox_id=gen_random_uuid()"));
  }
  var runtime=ds("medicuria_schedule_runtime","m02-ci-only");
  try(Connection c=runtime.getConnection();Statement st=c.createStatement()){
   assertThrows(SQLException.class,()->st.execute("SELECT 1 FROM medicuria_schedule.outbox_dispatch LIMIT 1"),"the request path cannot touch dispatch state");
  }
 }
}
