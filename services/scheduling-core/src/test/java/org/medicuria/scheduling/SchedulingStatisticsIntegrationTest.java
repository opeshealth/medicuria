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
import org.medicuria.scheduling.SchedulingStatisticsReport.Refusal;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.scheduling.SchedulingApplication.*;
import static org.medicuria.scheduling.SchedulingStore.*;

/**
 * Hospital statistician figures for appointments against real disposable PostgreSQL 18.6 as the restricted runtime role. Synthetic data only.
 * Slots can only be published in the future, so the slots here are tomorrow's and "after the slot ended" is reached by moving the statistics clock forward.
 */
class SchedulingStatisticsIntegrationTest{
 private static final UUID CELL=UUID.fromString("02500000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("02500000-0000-4000-8000-000000000002");
 private static final UUID OTHER_FAC=UUID.fromString("02500000-0000-4000-8000-0000000000a2");
 private static final UUID ACTOR=UUID.fromString("02500000-0000-4000-8000-000000000003");
 private static final UUID ISSUER=UUID.fromString("02500000-0000-4000-8000-000000000004");
 private static final UUID PATIENT=UUID.fromString("02500000-0000-4000-8000-000000000005");
 private static final String A="appointments.";
 private SchedulingStore store;private JdbcTemplate admin,runtimeJdbc;
 private Instant base;private LocalDate today;
 private static UUID key(){return UUID.randomUUID();}
 private Actor actor(String...permissions){return new Actor(ACTOR,CELL,FAC,Set.of(permissions));}
 private DriverManagerDataSource ds(String user,String password){return new DriverManagerDataSource(System.getenv("MEDICURIA_M02_TEST_JDBC_URL"),user,password);}
 private static Map<String,Object> body(Reply r){@SuppressWarnings("unchecked") var b=(Map<String,Object>)r.body();return b;}
 private static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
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
  runtimeJdbc=new JdbcTemplate(runtime);
  store=new SchedulingStore(runtimeJdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(runtime),Clock.systemUTC(),"medicuria_schedule_runtime");
  today=LocalDate.now(ZoneOffset.UTC);
  base=today.plusDays(1).atTime(9,0).toInstant(ZoneOffset.UTC); // tomorrow 09:00 UTC: every slot below is on tomorrow's date
 }
 private SchedulingStatistics statistics(Duration ahead){return new SchedulingStatistics(store,runtimeJdbc,Clock.offset(Clock.systemUTC(),ahead));}
 private UUID resource(String code,String type){return id(store.resource(actor("m02:resource_write"),key(),new Resource(code,type)));}
 private UUID slot(UUID res,int hour){return id(store.slot(actor("m02:slot_publish"),key(),new Slot(res,base.plusSeconds(hour*3600L),base.plusSeconds(hour*3600L+1800))));}
 private UUID proof(){
  UUID id=key();
  admin.update("INSERT INTO medicuria_schedule.patient_proofs(proof_id,cell_id,facility_id,patient_ref,issuer,approved_by,valid_from,valid_until) "+
   "VALUES(?,?,?,?,'synthetic-patient-issuer',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '3 hours')",id,CELL,FAC,PATIENT,ISSUER);
  return id;
 }
 private UUID booked(UUID slot){return id(store.book(actor("m02:book"),key(),new Booking(PATIENT,proof(),slot)));}
 private void act(UUID appointment,String action,long version,String reason){
  String permission=switch(action){case "confirm"->"m02:confirm";case "arrive"->"m02:arrive";case "fulfil"->"m02:fulfil";case "cancel"->"m02:cancel";default->"m02:no_show";};
  assertEquals(200,store.appointmentAction(actor(permission),key(),appointment,action,new Closure(version,reason)).status());
 }
 /** Clinic: one each requested, confirmed, arrived, fulfilled, missed. Room: two cancelled, one with a recorded reason. */
 private void scenario(){
  UUID clinic=resource("CLINIC_GEN","CLINIC"),room=resource("ROOM_X","ROOM");
  booked(slot(clinic,0));
  act(booked(slot(clinic,1)),"confirm",1,null);
  UUID arrived=booked(slot(clinic,2));act(arrived,"confirm",1,null);act(arrived,"arrive",2,null);
  UUID fulfilled=booked(slot(clinic,3));act(fulfilled,"confirm",1,null);act(fulfilled,"arrive",2,null);act(fulfilled,"fulfil",3,null);
  UUID missed=booked(slot(clinic,4));act(missed,"confirm",1,null);act(missed,"no-show",2,"NO_CONTACT");
  act(booked(slot(room,0)),"cancel",1,"PATIENT_REQUEST");
  act(booked(slot(room,1)),"cancel",1,null);
 }
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> rows(Map<String,Object> doc){return (List<Map<String,Object>>)doc.get("rows");}
 private static Map<String,Object> row(Map<String,Object> doc,String indicator,String...breakdown){
  Map<String,String> by=SchedulingStatisticsReport.by(breakdown);
  var found=rows(doc).stream().filter(r->(A+indicator).equals(r.get("indicator"))&&by.equals(r.get("breakdown"))).toList();
  assertEquals(1,found.size(),indicator+" "+by);
  return found.get(0);
 }
 private static String value(Map<String,Object> doc,String indicator,String...breakdown){
  var r=row(doc,indicator,breakdown);
  assertEquals("OBSERVED",r.get("status"),indicator);
  return (String)r.get("value");
 }
 @SuppressWarnings("unchecked") private static long quality(Map<String,Object> doc){
  var q=(List<Map<String,Object>>)doc.get("quality");
  assertEquals(1,q.size());assertEquals(A+"not_closed_24h_after_slot",q.get(0).get("key"));
  return (Long)q.get(0).get("count");
 }
 private Map<String,Object> report(Duration ahead,LocalDate from,LocalDate to){
  return statistics(ahead).report(actor("m02:statistics_read"),"appointments",from.toString(),to.toString(),"UTC");
 }

 @Test void appointmentsAreCountedByStatusClinicResourceTypeAndDate(){
  scenario();
  String tomorrow=today.plusDays(1).toString();
  Map<String,Object> doc=report(Duration.ZERO,today,today.plusDays(2));
  assertEquals("appointments",doc.get("area"));assertEquals(today.toString(),doc.get("from"));assertEquals("UTC",doc.get("zone"));

  assertEquals("7",value(doc,"booked"));assertEquals("1",value(doc,"confirmed"));assertEquals("1",value(doc,"arrived"));assertEquals("1",value(doc,"fulfilled"));
  assertEquals("2",value(doc,"cancelled"));assertEquals("1",value(doc,"missed"));assertEquals("0",value(doc,"open_after_slot_end"),"no slot has ended yet");
  assertEquals("5",value(doc,"booked","clinic","CLINIC_GEN"));assertEquals("0",value(doc,"cancelled","clinic","CLINIC_GEN"));assertEquals("1",value(doc,"missed","clinic","CLINIC_GEN"));
  assertEquals("2",value(doc,"booked","category","ROOM"));assertEquals("2",value(doc,"cancelled","category","ROOM"));
  assertEquals("7",value(doc,"booked","date",tomorrow));assertEquals("0",value(doc,"booked","date",today.toString()));assertEquals("0",value(doc,"booked","date",today.plusDays(2).toString()));
  assertEquals("1",value(doc,"cancelled_by_reason"));assertEquals("1",value(doc,"cancelled_by_reason","category","PATIENT_REQUEST"));
  assertTrue(rows(doc).stream().noneMatch(r->(A+"cancelled_by_reason").equals(r.get("indicator"))&&"NO_CONTACT".equals(((Map<?,?>)r.get("breakdown")).get("category"))),"a no-show reason is not a cancellation reason");
  assertEquals("1",value(doc,"missed_by_reason"));assertEquals("1",value(doc,"missed_by_reason","category","NO_CONTACT"));
  assertTrue(rows(doc).stream().noneMatch(r->(A+"missed_by_reason").equals(r.get("indicator"))&&"PATIENT_REQUEST".equals(((Map<?,?>)r.get("breakdown")).get("category"))),"a cancellation reason is not a no-show reason");

  var rate=row(doc,"no_show_rate");
  assertEquals("33.33",rate.get("value"));assertEquals("1",rate.get("numerator"));assertEquals("3",rate.get("denominator"));assertEquals("OBSERVED",rate.get("status"));
  assertEquals("33.33",row(doc,"no_show_rate","clinic","CLINIC_GEN").get("value"));
  var undefined=row(doc,"no_show_rate","category","ROOM");
  assertNull(undefined.get("value"));assertEquals("UNDEFINED",undefined.get("status"));assertEquals("0",undefined.get("numerator"));assertEquals("0",undefined.get("denominator"));
  assertEquals("UNDEFINED",row(doc,"no_show_rate","date",today.toString()).get("status"));
  assertEquals(0,quality(doc));

  @SuppressWarnings("unchecked") var notCaptured=(List<Map<String,Object>>)doc.get("notCaptured");
  assertEquals(List.of("appointments.walk_ins","appointments.by_age_band","appointments.by_sex"),notCaptured.stream().map(n->n.get("key")).toList());
  assertTrue(notCaptured.stream().allMatch(n->"NO_SOURCE_FIELD".equals(n.get("reason"))));

  String text=JsonMapper.builder().build().writeValueAsString(doc);
  for(UUID leak:List.of(PATIENT,ACTOR,ISSUER))assertFalse(text.contains(leak.toString()),"aggregates only");
  assertFalse(text.contains("patientRef"));
 }

 @Test void theWaitFromBookingToVisitCountsOnlyAttendedAppointmentsAndIsUndefinedWithoutOne(){
  scenario();
  Map<String,Object> doc=report(Duration.ZERO,today,today.plusDays(2));
  assertEquals("2",value(doc,"booking_to_visit_observations"),"the arrived and the fulfilled appointment; requested, confirmed, cancelled and missed are not visits");
  assertEquals("2",value(doc,"booking_to_visit_observations","clinic","CLINIC_GEN"));
  for(String statistic:List.of("booking_to_visit_mean_days","booking_to_visit_median_days")){
   var total=row(doc,statistic);
   assertEquals("OBSERVED",total.get("status"));assertEquals("2",total.get("denominator"));
   // booked now for tomorrow 11:00 and 12:00 UTC: more than 11 hours and less than two days ahead
   var days=new java.math.BigDecimal((String)total.get("value"));
   assertTrue(days.compareTo(new java.math.BigDecimal("0.45"))>0&&days.compareTo(new java.math.BigDecimal("2"))<0,statistic+" "+days);
   assertEquals(total.get("value"),row(doc,statistic,"clinic","CLINIC_GEN").get("value"));
  }
  assertTrue(rows(doc).stream().noneMatch(r->((String)r.get("indicator")).startsWith(A+"booking_to_visit")&&((Map<?,?>)r.get("breakdown")).containsKey("category")),"no visit in the room");
  Map<String,Object> before=report(Duration.ZERO,today.minusDays(5),today);
  assertEquals("0",value(before,"booking_to_visit_observations"));
  var none=row(before,"booking_to_visit_mean_days");
  assertEquals("UNDEFINED",none.get("status"),"no visit: the wait is undefined, not zero");assertNull(none.get("value"));assertEquals("0",none.get("denominator"));
  assertEquals("UNDEFINED",row(before,"booking_to_visit_median_days").get("status"));
 }

 @Test void movedAppointmentsAndTheWaitingListAreCounted(){
  UUID clinic=resource("CLINIC_GEN","CLINIC");
  UUID moved=booked(slot(clinic,0));
  assertEquals(200,store.reschedule(actor("m02:book"),key(),moved,new Move(1,slot(clinic,5))).status());
  booked(slot(clinic,1));
  for(int i=0;i<2;i++)admin.update("INSERT INTO medicuria_schedule.waitlist(id,cell_id,facility_id,patient_ref,proof_id,resource_id,created_by,updated_by) VALUES(?,?,?,?,?,?,?,?)",
   key(),CELL,FAC,PATIENT,proof(),clinic,ACTOR,ACTOR);
  Map<String,Object> doc=report(Duration.ZERO,today,today.plusDays(2));
  assertEquals("1",value(doc,"rescheduled"),"one move; a booking is not a move");
  assertEquals("2",value(doc,"booked"),"a moved appointment is still one appointment");
  assertEquals("2",value(doc,"waitlist_added"));assertEquals("2",value(doc,"waitlist_added","status","WAITING"));
  assertEquals("2",value(doc,"waitlist_waiting"));
  Map<String,Object> earlier=report(Duration.ZERO,today.minusDays(9),today.minusDays(2));
  assertEquals("0",value(earlier,"rescheduled"),"a move is counted in the period it was recorded in");
  assertEquals("0",value(earlier,"waitlist_added"));
  assertEquals("2",value(earlier,"waitlist_waiting"),"the open waiting list does not depend on the period");
  var elsewhere=new Actor(ACTOR,CELL,OTHER_FAC,Set.of("m02:statistics_read"));
  Map<String,Object> away=statistics(Duration.ZERO).report(elsewhere,"appointments",today.toString(),today.plusDays(2).toString(),"UTC");
  assertEquals("0",value(away,"rescheduled"));assertEquals("0",value(away,"waitlist_added"));assertEquals("0",value(away,"waitlist_waiting"));
 }

 @Test void openAppointmentsAppearOnceTheirSlotHasEndedAndTheQualityCountNeedsAFullDay(){
  scenario();
  // just after the last slot of tomorrow: three are still open, none for more than 24 hours
  Duration afterSlots=Duration.between(Instant.now(),base.plusSeconds(6*3600));
  Map<String,Object> soon=report(afterSlots,today,today.plusDays(2));
  assertEquals("3",value(soon,"open_after_slot_end"),"requested, confirmed and arrived");
  assertEquals("3",value(soon,"open_after_slot_end","clinic","CLINIC_GEN"));assertEquals("0",value(soon,"open_after_slot_end","category","ROOM"));
  assertEquals(0,quality(soon));
  Map<String,Object> later=report(Duration.ofDays(4),today,today.plusDays(2));
  assertEquals("3",value(later,"open_after_slot_end"));
  assertEquals(2,quality(later),"requested and confirmed; an arrived appointment is not counted here");
  assertEquals(2,quality(report(Duration.ofDays(4),today.plusDays(10),today.plusDays(10))),"the quality count does not depend on the period");
 }

 @Test void theDateBreakdownStopsAfter31DaysAndAnotherPeriodSeesNothing(){
  scenario();
  Map<String,Object> month=report(Duration.ZERO,today,today.plusDays(30));
  assertEquals(31,rows(month).stream().filter(r->(A+"booked").equals(r.get("indicator"))&&((Map<?,?>)r.get("breakdown")).containsKey("date")).count());
  Map<String,Object> longer=report(Duration.ZERO,today,today.plusDays(31));
  assertEquals("7",value(longer,"booked"));
  assertTrue(rows(longer).stream().noneMatch(r->((Map<?,?>)r.get("breakdown")).containsKey("date")),"no date rows beyond 31 days");
  Map<String,Object> before=report(Duration.ZERO,today.minusDays(5),today);
  assertEquals("0",value(before,"booked"));assertEquals("UNDEFINED",row(before,"no_show_rate").get("status"));
  // the day boundary follows the requested zone. Tokyo (UTC+9): 09:00-13:00 UTC tomorrow is 18:00-22:00 tomorrow.
  Map<String,Object> tokyo=statistics(Duration.ZERO).report(actor("m02:statistics_read"),"appointments",today.plusDays(1).toString(),today.plusDays(1).toString(),"Asia/Tokyo");
  assertEquals("7",value(tokyo,"booked"));
  // Honolulu (UTC-10): the two 09:00 UTC slots start at 23:00 the day before, the other five on the day itself.
  Map<String,Object> honolulu=statistics(Duration.ZERO).report(actor("m02:statistics_read"),"appointments",today.toString(),today.plusDays(1).toString(),"Pacific/Honolulu");
  assertEquals("7",value(honolulu,"booked"));
  assertEquals("2",value(honolulu,"booked","date",today.toString()));assertEquals("5",value(honolulu,"booked","date",today.plusDays(1).toString()));
 }

 @Test void onlyTheStatisticsGrantOfTheSameFacilitySeesAggregates(){
  scenario();
  var stats=statistics(Duration.ZERO);
  String from=today.toString(),to=today.plusDays(2).toString();
  for(String other:new String[]{"m02:read","m02:read_patient","m02:book"})
   assertEquals("permission_denied",assertThrows(Denied.class,()->stats.report(actor(other),"appointments",from,to,"UTC")).code,other);
  assertEquals("permission_denied",assertThrows(Denied.class,()->stats.areas(actor("m02:read"))).code);
  assertEquals(List.of("appointments"),stats.areas(actor("m02:statistics_read")));
  assertTrue(PERMISSIONS.contains("m02:statistics_read"));
  assertEquals("permission_denied",assertThrows(Denied.class,()->store.list(actor("m02:statistics_read"),"appointments",10)).code,"the statistics grant reads no appointment rows");

  Refusal unknown=assertThrows(Refusal.class,()->stats.report(actor("m02:statistics_read"),"pharmacy",from,to,"UTC"));
  assertEquals("unknown_area",unknown.code());assertEquals(404,unknown.status());
  Refusal period=assertThrows(Refusal.class,()->stats.report(actor("m02:statistics_read"),"appointments",to,from,"UTC"));
  assertEquals("invalid_period",period.code());assertEquals(400,period.status());
  assertEquals("invalid_period",assertThrows(Refusal.class,()->stats.report(actor("m02:statistics_read"),"appointments",null,null,null)).code());
  Refusal zone=assertThrows(Refusal.class,()->stats.report(actor("m02:statistics_read"),"appointments",from,to,"Mars/Olympus"));
  assertEquals("invalid_zone",zone.code());assertEquals(400,zone.status());

  var elsewhere=new Actor(ACTOR,CELL,OTHER_FAC,Set.of("m02:statistics_read"));
  Map<String,Object> empty=stats.report(elsewhere,"appointments",from,to,"UTC");
  assertEquals("0",value(empty,"booked"));
  assertTrue(rows(empty).stream().noneMatch(r->((Map<?,?>)r.get("breakdown")).containsKey("clinic")||((Map<?,?>)r.get("breakdown")).containsKey("category")),"another facility sees none of this facility's clinics");
 }
}
