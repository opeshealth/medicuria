package org.medicuria.scheduling;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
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
 * Reception appointment panel and clinic slots (V563): location, reason and reminderState on appointment reads and pages,
 * the patient filter on the appointments page (past and future), and practitionerId on the slots page.
 * Real disposable PostgreSQL 18.6 as the restricted runtime role (MEDICURIA_M02_PG_TEST=1). Synthetic data only.
 */
class SchedulingReceptionFieldsIntegrationTest{
 private static final UUID CELL=UUID.fromString("02300000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("02300000-0000-4000-8000-000000000002");
 private static final UUID ACTOR=UUID.fromString("02300000-0000-4000-8000-000000000003");
 private static final UUID ISSUER=UUID.fromString("02300000-0000-4000-8000-000000000004");
 private static final UUID PATIENT=UUID.fromString("02300000-0000-4000-8000-000000000005");
 private static final UUID OTHER_PATIENT=UUID.fromString("02300000-0000-4000-8000-000000000006");
 private static final UUID DOCTOR=UUID.fromString("02300000-0000-4000-8000-000000000007");
 private SchedulingStore store;private JdbcTemplate admin;
 private static UUID key(){return UUID.randomUUID();}
 private Actor actor(String...permissions){return new Actor(ACTOR,CELL,FAC,Set.of(permissions));}
 private DriverManagerDataSource ds(String user,String password){return new DriverManagerDataSource(System.getenv("MEDICURIA_M02_TEST_JDBC_URL"),user,password);}
 private static Map<String,Object> body(Reply r){@SuppressWarnings("unchecked") var b=(Map<String,Object>)r.body();return b;}
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> items(Map<String,Object> page){return (List<Map<String,Object>>)page.get("items");}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(Denied.class,e).code);}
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
 /** A resource with a location (V563). */
 private UUID resource(String location){
  return id(store.resource(actor("m02:resource_write"),key(),new Resource("CLINIC_"+key().toString().substring(0,8).toUpperCase(),"CLINIC",null,null,location)));
 }
 private UUID slot(UUID res,long offset){return id(store.slot(actor("m02:slot_publish"),key(),new Slot(res,Instant.now().plusSeconds(offset),Instant.now().plusSeconds(offset+1800))));}
 private UUID proof(UUID patient){
  UUID id=key();
  admin.update("INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) "+
   "VALUES(?,?,?,?,'synthetic-patient-issuer',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '3 hours')",id,CELL,FAC,patient,ISSUER);
  return id;
 }
 private UUID book(UUID patient,UUID slot,String reason){
  return id(store.book(actor("m02:book"),key(),new Booking(patient,proof(patient),slot,null,null,reason)));
 }

 @Test void appointmentReadCarriesLocationReasonAndReminderState(){
  UUID res=resource("Block B, ground floor, room 4");
  UUID appt=book(PATIENT,slot(res,7200),"  Follow-up of blood pressure  ");
  var withPatient=store.appointment(actor("m02:read","m02:read_patient"),appt);
  assertEquals("Block B, ground floor, room 4",withPatient.get("location"));
  assertEquals("Follow-up of blood pressure",withPatient.get("reason"),"reason is trimmed");
  assertEquals("NONE",withPatient.get("reminderState"));
  var plain=store.appointment(actor("m02:read"),appt);
  assertFalse(plain.containsKey("reason"),"reason is patient-told text: only with m02:read_patient");
  assertEquals("Block B, ground floor, room 4",plain.get("location"));
  // A reminder handed to the channel is audited as REMINDER_REQUESTED; the state is derived from that audit row.
  admin.update("INSERT INTO medicuria_schedule.audit_events(id,cell_id,facility_id,aggregate_type,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,'appointment',?,'REMINDER_REQUESTED',1,?,?)",
   key(),CELL,FAC,appt,ACTOR,key());
  assertEquals("REQUESTED",store.appointment(actor("m02:read"),appt).get("reminderState"));
 }

 @Test void appointmentPageCarriesFieldsAndFiltersByPatientIncludingFuture(){
  UUID res=resource("Outpatients 2");
  UUID soon=book(PATIENT,slot(res,3600),"Cough");
  UUID later=book(PATIENT,slot(res,40L*86400),null);
  UUID other=book(OTHER_PATIENT,slot(res,7200),"Headache");
  var reader=actor("m02:read","m02:read_patient");
  var page=store.page(reader,"appointments",25,null,PATIENT);
  var ids=items(page).stream().map(m->m.get("id").toString()).toList();
  assertTrue(ids.contains(soon.toString())&&ids.contains(later.toString()),"past and far-future appointments of the patient are both listed");
  assertFalse(ids.contains(other.toString()),"another patient's appointment is filtered out");
  var row=items(page).stream().filter(m->m.get("id").toString().equals(soon.toString())).findFirst().orElseThrow();
  assertEquals("Outpatients 2",row.get("location"));
  assertEquals("Cough",row.get("reason"));
  assertEquals("NONE",row.get("reminderState"));
  // Without the patient grant the filter is refused and reason is stripped from the unfiltered page.
  code("permission_denied",()->store.page(actor("m02:read"),"appointments",25,null,PATIENT));
  code("invalid_collection",()->store.page(reader,"slots",25,null,PATIENT));
  var plain=items(store.page(actor("m02:read"),"appointments",25,null));
  assertTrue(plain.stream().noneMatch(m->m.containsKey("reason")||m.containsKey("patient_ref")));
  assertTrue(plain.stream().allMatch(m->m.containsKey("location")&&m.containsKey("reminderState")));
  // The from/to window honours the filter too, and its total counts only that patient.
  var window=store.appointmentRange(reader,"appointments",Instant.now(),Instant.now().plusSeconds(86400),25,null,PATIENT);
  assertEquals(1L,window.get("total"));
  assertEquals(soon.toString(),items(window).get(0).get("id").toString());
  assertEquals("Outpatients 2",items(window).get(0).get("location"));
 }

 /** The desk sees the nearest slots first and all of them, however many later ones are published. */
 @Test void slotsOfAWindowAreReadEarliestFirstWithACursor(){
  UUID res=resource("Outpatients 5");
  UUID far=slot(res,20L*86400),third=slot(res,10800),first=slot(res,3600),second=slot(res,7200),outside=slot(res,40L*86400);
  var reader=actor("m02:read");
  Instant from=Instant.now(),to=from.plusSeconds(30L*86400);
  var mine=List.of(first.toString(),second.toString(),third.toString(),far.toString());
  List<String> seen=new ArrayList<>();String cursor=null;
  do{
   var part=store.slotRange(reader,from,to,2,cursor);
   for(var row:items(part)){seen.add(row.get("id").toString());assertTrue(row.containsKey("resource_code")&&row.containsKey("practitionerId"),"same columns as the page");}
   assertTrue(((Number)part.get("total")).longValue()>=4);
   cursor=(String)part.get("nextCursor");
  }while(cursor!=null);
  assertEquals(mine,seen.stream().filter(mine::contains).toList());
  assertFalse(seen.contains(outside.toString()));
  assertEquals(seen.size(),new HashSet<>(seen).size(),"no slot is listed twice");
  code("invalid_window",()->store.slotRange(reader,from,from.plusSeconds(33L*86400),25,null));
  code("invalid_window",()->store.slotRange(reader,to,from,25,null));
  code("invalid_cursor",()->store.slotRange(reader,from,to,25,"bm90LWEtcmVhbC1jdXJzb3I"));
  code("permission_denied",()->store.slotRange(actor("m02:book"),from,to,25,null));
 }

 @Test void reasonAndLocationBoundsAreChecked(){
  UUID res=resource(null);
  code("invalid_booking",()->store.book(actor("m02:book"),key(),new Booking(PATIENT,proof(PATIENT),slot(res,3600),null,null,"x")));
  code("invalid_resource",()->store.resource(actor("m02:resource_write"),key(),new Resource("LOC_TOO_LONG","ROOM",null,null,"y".repeat(121))));
  UUID appt=book(PATIENT,slot(res,7200),"   ");
  var read=store.appointment(actor("m02:read","m02:read_patient"),appt);
  assertNull(read.get("reason"),"blank reason is stored as nothing");
  assertNull(read.get("location"));
 }

 /** V567: a resource is named in both languages when created or later, and every read that shows it carries the names. */
 @Test void resourceNamesAreReturnedByEveryReadAndEditable(){
  var writer=actor("m02:resource_write");var reader=actor("m02:read","m02:read_patient");
  UUID res=id(store.resource(writer,key(),new Resource("GENERAL_MEDICINE","CLINIC",null,null,null,"General medicine"," Médecine générale ")));
  UUID s=slot(res,3600);UUID appt=book(PATIENT,s,"Cough");
  UUID w=id(store.waitlist(actor("m02:waitlist"),key(),new Wait(PATIENT,proof(PATIENT),res)));
  for(var row:List.of(items(store.page(reader,"appointments",25,null)).get(0),items(store.page(reader,"slots",25,null)).get(0),items(store.page(reader,"waitlist",25,null)).get(0),
    store.record(reader,"slots",s),store.record(reader,"waitlist",w))){
   assertEquals("GENERAL_MEDICINE",row.get("resource_code"));
   assertEquals("General medicine",row.get("resource_name_en"));assertEquals("Médecine générale",row.get("resource_name_fr"));
  }
  assertEquals("General medicine",store.appointment(reader,appt).get("resourceNameEn"));
  var from=Instant.now().minusSeconds(60);
  var day=store.day(reader,from,from.plusSeconds(86400),50);
  assertEquals("Médecine générale",items(day).get(0).get("resourceNameFr"));assertEquals("Cough",items(day).get(0).get("reason"));
  assertEquals("General medicine",((Map<?,?>)((Map<?,?>)day.get("bookedByServiceNames")).get("GENERAL_MEDICINE")).get("en"));
  var plain=items(store.day(actor("m02:read"),from,from.plusSeconds(86400),50)).get(0);
  assertFalse(plain.containsKey("reason")||plain.containsKey("patientRef"),"the reason needs m02:read_patient");
  // Renaming: right permission, right version, audited; a blank name is removed.
  code("permission_denied",()->store.nameResource(reader,key(),res,new ResourceNames(1,"Clinic","Clinique")));
  code("stale_version",()->store.nameResource(writer,key(),res,new ResourceNames(9,"Clinic","Clinique")));
  code("invalid_resource",()->store.nameResource(writer,key(),res,new ResourceNames(1,"y".repeat(121),null)));
  assertEquals(200,store.nameResource(writer,key(),res,new ResourceNames(1,"Clinic","  ")).status());
  var named=store.record(reader,"resources",res);
  assertEquals("Clinic",named.get("name_en"));assertNull(named.get("name_fr"));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_schedule.audit_events WHERE aggregate_id=? AND action='RENAME'",Long.class,res));
 }

 /** V567: a move keeps its coded reason on the audit row, and a phone reminder is recorded without changing the appointment. */
 @Test void moveReasonAndPhoneReminderAreKeptInTheAudit(){
  UUID res=resource(null);UUID appt=book(PATIENT,slot(res,3600),null);UUID target=slot(res,7200);
  code("invalid_code",()->store.reschedule(actor("m02:book"),key(),appt,new Move(1,target,"not a code")));
  var reminded=store.reminder(actor("m02:remind"),key(),appt,new Reminder("PHONE"));
  assertEquals("REQUESTED",body(reminded).get("status"),"the real status, not CONFIRMED");assertEquals(1L,((Number)body(reminded).get("version")).longValue());
  code("invalid_reminder",()->store.reminder(actor("m02:remind"),key(),appt,new Reminder("PIGEON")));
  code("permission_denied",()->store.reminder(actor("m02:book"),key(),appt,new Reminder("PHONE")));
  assertEquals(200,store.reschedule(actor("m02:book"),key(),appt,new Move(1,target,"PATIENT_REQUEST")).status());
  @SuppressWarnings("unchecked") var events=(List<Map<String,Object>>)store.history(actor("m02:read"),appt,50).get("events");
  assertEquals("PHONE",events.stream().filter(e->"REMINDER_REQUESTED".equals(e.get("action"))).findFirst().orElseThrow().get("reason_code"));
  assertEquals("PATIENT_REQUEST",events.stream().filter(e->"RESCHEDULE".equals(e.get("action"))).findFirst().orElseThrow().get("reason_code"));
  assertEquals("REQUESTED",store.appointment(actor("m02:read"),appt).get("reminderState"));
 }

 @Test void slotsPageCarriesPractitionerFromStaffMap(){
  UUID res=resource("Room 9");
  UUID s=slot(res,3600);
  UUID bare=slot(resource(null),3600);
  admin.update("INSERT INTO medicuria_schedule.staff_resource_map(cell_id,facility_id,staff_ref,resource_id,updated_by) VALUES(?,?,?,?,?)",CELL,FAC,DOCTOR,res,ACTOR);
  var rows=items(store.page(actor("m02:read"),"slots",25,null));
  var mapped=rows.stream().filter(m->m.get("id").toString().equals(s.toString())).findFirst().orElseThrow();
  assertEquals(DOCTOR.toString(),mapped.get("practitionerId").toString());
  var unmapped=rows.stream().filter(m->m.get("id").toString().equals(bare.toString())).findFirst().orElseThrow();
  assertTrue(unmapped.containsKey("practitionerId"));
  assertNull(unmapped.get("practitionerId"));
 }
}
