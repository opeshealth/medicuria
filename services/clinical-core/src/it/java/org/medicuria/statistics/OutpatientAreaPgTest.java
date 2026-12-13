package org.medicuria.statistics;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** Outpatient figures on a REAL PostgreSQL, read as the restricted runtime role bound to one facility. Synthetic patients and points only. */
final class OutpatientAreaPgTest {
 private static final LocalDate DAY=LocalDate.of(2026,3,10);
 private final SafetyPgFixture f=new SafetyPgFixture();
 private final UUID staff=UUID.randomUUID();
 private TrustedAccessContext reader;
 private UUID opd1,opd2;

 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  reader=f.who(Set.of("statistics:read"));
  opd1=point(f.fac,"OPD1");opd2=point(f.fac,"OPD2");
 }
 private static Timestamp at(String time){return Timestamp.from(Instant.parse("2026-03-10T"+time+":00Z"));}
 private static Timestamp ts(String instant){return Timestamp.from(Instant.parse(instant));}
 private UUID point(UUID facility,String code)throws SQLException{
  UUID id=UUID.randomUUID();String token=(UUID.randomUUID().toString()+UUID.randomUUID()).replace("-","").substring(0,43);
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO consultation_points(tenant_id,facility_id,point_id,command_id,code,name_en,name_fr,qr_token,created_by,created_at,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    f.tenant,facility,id,UUID.randomUUID(),code,"Synthetic point","Point synthétique",token,staff,at("06:00"),staff,at("06:00"));
  }
  return id;
 }
 /** A patient homed at the facility with demographics; registeredAt null means no registration audit row is written. */
 private UUID patient(UUID facility,String sex,LocalDate dob,Integer estimatedAge,Timestamp registeredAt)throws SQLException{
  UUID p=f.patient(f.tenant,facility);
  String birth=dob!=null?"KNOWN":estimatedAge!=null?"ESTIMATED_AGE":"UNKNOWN";
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language,recorded_at,administrative_sex) VALUES(?,?,?,?,?,?,?,?,?,?)",
    f.tenant,p,facility,"SYNTHETIC-NAME-"+p,dob,estimatedAge,birth,"fr",registeredAt==null?ts("2026-01-05T09:00:00Z"):registeredAt,sex);
   if(registeredAt!=null)SafetyPgFixture.exec(c,"INSERT INTO patient_registration_audit(tenant_id,facility_id,event_id,actor_id,patient_id,correlation_id,recorded_at,operation) VALUES(?,?,?,?,?,?,?,'patient:register:provisional')",
    f.tenant,facility,UUID.randomUUID(),staff,p,UUID.randomUUID(),registeredAt);
  }
  return p;
 }
 private void entry(UUID facility,UUID patient,UUID point,String source,String state,Timestamp queued,Timestamp started,Timestamp ended,String endReason)throws SQLException{
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,state,emergency,queued_at,started_at,ended_at,end_reason,created_by,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,false,?,?,?,?,?,?,?)",
    f.tenant,facility,UUID.randomUUID(),patient,point,source,state,queued,started,ended,endReason,staff,staff,queued);
  }
 }
 private String compute(LocalDate from,LocalDate to)throws Exception{return compute(new OutpatientArea(),from,to);}
 private String compute(OutpatientArea area,LocalDate from,LocalDate to)throws Exception{
  StatPeriod period=new StatPeriod(from,to,ZoneOffset.UTC,Instant.now());
  return f.inTx(reader,c->area.compute(c,period)).toJson();
 }
 private static StatisticsAreas.Settings settings(String newVisitRule,int leftBeforeSeenHours){
  return new StatisticsAreas.Settings(newVisitRule,leftBeforeSeenHours,24,48,"ICD-10",List.of("O80"),List.of("O"));
 }
 /** A completed consultation linked to an encounter (null = no link). */
 private void completed(UUID patient,UUID point,UUID encounter,String queued)throws SQLException{
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,state,encounter_id,emergency,queued_at,started_at,ended_at,created_by,updated_by,updated_at) VALUES(?,?,?,?,?,'REGISTRATION','COMPLETED',?,false,?,?,?,?,?,?)",
    f.tenant,f.fac,UUID.randomUUID(),patient,point,encounter,at(queued),at(queued),at(queued),staff,staff,at(queued));
  }
 }
 private void audit(UUID facility,UUID entry,String action,Timestamp when)throws SQLException{
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO consultation_audit(tenant_id,facility_id,audit_id,subject_id,action,actor_id,reason,occurred_at) VALUES(?,?,?,?,?,?,?,?)",
    f.tenant,facility,UUID.randomUUID(),entry,action,staff,"Synthetic free text typed by staff",when);
  }
 }
 /** The reason of a not-captured entry, or null when the key is not listed as not captured (an indicator of the same key does not count). */
 private static String gap(String json,String key){
  var m=java.util.regex.Pattern.compile("\\{\"key\":\""+java.util.regex.Pattern.quote(key)+"\",\"en\":\"[^\"]*\",\"fr\":\"[^\"]*\",\"reason\":\"([A-Z_]+)\"\\}").matcher(json);
  return m.find()?m.group(1):null;
 }
 private static void row(String json,String indicator,String breakdown,String value){
  String expected="{\"indicator\":\""+indicator+"\",\"breakdown\":{"+breakdown+"},\"value\":\""+value+"\",";
  assertTrue(json.contains(expected),()->"missing "+expected+" in "+json);
 }
 private static void noRow(String json,String indicator,String breakdown){
  assertFalse(json.contains("{\"indicator\":\""+indicator+"\",\"breakdown\":{"+breakdown+"},"),()->"unexpected "+indicator+" "+breakdown+" in "+json);
 }
 private static long quality(String json,String key){
  int i=json.indexOf("{\"key\":\""+key+"\"");assertTrue(i>=0,()->"no quality entry "+key+" in "+json);
  int j=json.indexOf("\"count\":",i);return Long.parseLong(json.substring(j+8,json.indexOf('}',j)));
 }

 @Test void patientWhoRegistersAndLeavesBeforeConsultationIsOneVisitAndNoCompletedConsultation()throws Exception{
  UUID p=patient(f.fac,"female",LocalDate.of(1990,1,1),null,at("07:50"));
  entry(f.fac,p,opd1,"REGISTRATION","REMOVED",at("08:00"),null,at("08:40"),"Synthetic free text typed by staff");
  String json=compute(DAY,DAY);
  row(json,"outpatient.registrations","","1");
  row(json,"outpatient.people_attending","","1");
  row(json,"outpatient.visits_queued","","1");
  row(json,"outpatient.consultations_started","","0");
  row(json,"outpatient.consultations_completed","","0");
  row(json,"outpatient.removed_before_consultation","","1");
  row(json,"outpatient.removed_redirected","","0");
  row(json,"outpatient.wait_observations","","0");
  assertTrue(json.contains("{\"indicator\":\"outpatient.wait_median_minutes\",\"breakdown\":{},\"value\":null,\"numerator\":null,\"denominator\":null,\"status\":\"UNDEFINED\"}"),json);
  row(json,"outpatient.left_before_being_seen","","1");
  row(json,"outpatient.left_before_being_seen","\"category\":\"REMOVED_BEFORE_CONSULTATION\"","1");
  assertNull(gap(json,"outpatient.left_before_being_seen"),"left before being seen is now counted");
  assertEquals("RESTRICTED_SOURCE",gap(json,"outpatient.arrival_channel"));
  assertFalse(json.contains(p.toString()),"a patient identifier left the service");
  assertFalse(json.contains("SYNTHETIC-NAME")||json.contains("Synthetic free text"),"a name or staff free text left the service");
 }

 @Test void countsPeopleVisitsConsultationsAndWaitsForTheBoundFacilityAndPeriodOnly()throws Exception{
  UUID a=patient(f.fac,"female",LocalDate.of(1990,1,1),null,at("07:50"));
  UUID b=patient(f.fac,"male",null,3,at("08:50"));
  UUID c=patient(f.fac,null,null,null,null);
  entry(f.fac,a,opd1,"REGISTRATION","REMOVED",at("08:00"),null,at("08:40"),"left");
  entry(f.fac,b,opd1,"SCAN","COMPLETED",at("09:00"),at("09:20"),at("09:50"),null);
  entry(f.fac,c,opd2,"TRIAGE","COMPLETED",at("10:00"),at("10:40"),at("11:00"),null);
  entry(f.fac,c,opd1,"TRIAGE","COMPLETED",at("12:00"),null,at("12:30"),null);
  entry(f.fac,b,opd2,"SCAN","IN_CONSULTATION",at("13:00"),at("13:05"),null,null);
  // Outside the period and outside the facility: never counted.
  entry(f.fac,a,opd1,"SCAN","COMPLETED",ts("2026-03-09T09:00:00Z"),ts("2026-03-09T09:10:00Z"),ts("2026-03-09T09:30:00Z"),null);
  UUID elsewhere=patient(f.fac2,"male",LocalDate.of(1980,5,5),null,at("08:00"));
  entry(f.fac2,elsewhere,point(f.fac2,"OPD1"),"SCAN","COMPLETED",at("09:00"),at("09:05"),at("09:30"),null);

  String json=compute(DAY,DAY);
  row(json,"outpatient.registrations","","2");
  row(json,"outpatient.registrations","\"sex\":\"female\"","1");
  row(json,"outpatient.registrations","\"sex\":\"male\"","1");
  row(json,"outpatient.registrations","\"ageBand\":\"25-49\"","1");
  row(json,"outpatient.registrations","\"ageBand\":\"1-4\"","1");
  row(json,"outpatient.people_attending","","3");
  row(json,"outpatient.people_attending","\"clinic\":\"OPD1\"","3");
  row(json,"outpatient.people_attending","\"clinic\":\"OPD2\"","2");
  // Two sexes only: c has no recorded sex, so c is in no sex row and is the "sex not recorded" figure (female 1 + male 1 + 1 = 3).
  row(json,"outpatient.people_attending","\"sex\":\"female\"","1");row(json,"outpatient.people_attending","\"sex\":\"male\"","1");
  noRow(json,"outpatient.people_attending","\"sex\":\"unknown\"");noRow(json,"outpatient.people_attending","\"sex\":\"other\"");
  assertEquals(1,quality(json,"outpatient.people_attending_sex_not_recorded"));
  row(json,"outpatient.people_attending","\"ageBand\":\"unknown\"","1");
  row(json,"outpatient.visits_queued","","5");
  row(json,"outpatient.visits_queued","\"clinic\":\"OPD1\"","3");
  row(json,"outpatient.visits_queued","\"clinic\":\"OPD2\"","2");
  row(json,"outpatient.visits_queued","\"category\":\"REGISTRATION\"","1");
  row(json,"outpatient.visits_queued","\"category\":\"SCAN\"","2");
  row(json,"outpatient.visits_queued","\"category\":\"TRIAGE\"","2");
  row(json,"outpatient.visits_queued","\"sex\":\"male\"","2");
  row(json,"outpatient.visits_queued","\"sex\":\"female\"","1");
  assertEquals(2,quality(json,"outpatient.visits_queued_sex_not_recorded"),"female 1 + male 2 + not recorded 2 = 5 visits");
  row(json,"outpatient.consultations_started","","3");
  row(json,"outpatient.consultations_completed","","3");
  row(json,"outpatient.consultations_completed","\"clinic\":\"OPD1\"","2");
  row(json,"outpatient.removed_before_consultation","","1");
  noRow(json,"outpatient.removed_before_consultation","\"clinic\":\"OPD2\"");
  row(json,"outpatient.wait_observations","","3");
  row(json,"outpatient.wait_missing_timestamp","","1");
  row(json,"outpatient.wait_median_minutes","","20.0");
  assertTrue(json.contains("{\"indicator\":\"outpatient.wait_mean_minutes\",\"breakdown\":{},\"value\":\"21.7\",\"numerator\":\"65.0\",\"denominator\":\"3\",\"status\":\"OBSERVED\"}"),json);
  row(json,"outpatient.wait_median_minutes","\"clinic\":\"OPD2\"","22.5");
  assertEquals(1,quality(json,"outpatient.completed_without_start"));
  assertEquals(1,quality(json,"outpatient.started_never_ended"));
  assertEquals(0,quality(json,"outpatient.registration_sex_not_recorded"));
  assertEquals(0,quality(json,"outpatient.registration_no_age"));
  for(UUID id:List.of(a,b,c,opd1,opd2))assertFalse(json.contains(id.toString()),"an identifier left the service");
 }

 @Test void redirectedEntriesAndIncompleteRegistrationsAreReportedSeparately()throws Exception{
  // Registered with no sex recorded (the emergency or quick-entry path): an empty value, never a third sex.
  UUID p=patient(f.fac,null,null,null,at("07:00"));
  entry(f.fac,p,opd1,"TRIAGE","REMOVED",at("08:00"),null,at("08:15"),"destination changed");
  entry(f.fac,p,opd2,"TRIAGE","WAITING",at("08:15"),null,null,null);
  String json=compute(DAY,DAY);
  row(json,"outpatient.people_attending","","1");
  row(json,"outpatient.visits_queued","","2");
  row(json,"outpatient.removed_before_consultation","","1");
  row(json,"outpatient.removed_redirected","","1");
  row(json,"outpatient.registrations","","1");
  for(String sx:List.of("female","male","unknown","other"))noRow(json,"outpatient.registrations","\"sex\":\""+sx+"\"");
  row(json,"outpatient.registrations","\"ageBand\":\"unknown\"","1");
  assertEquals(1,quality(json,"outpatient.registration_sex_not_recorded"),"a registration with no recorded sex is counted as not recorded");
  assertEquals(1,quality(json,"outpatient.people_attending_sex_not_recorded"));
  assertEquals(2,quality(json,"outpatient.visits_queued_sex_not_recorded"));
  assertEquals(1,quality(json,"outpatient.registration_no_age"));
 }

 @Test void theFirstVisitOfTheCalendarYearIsNewEveryLaterOneIsAReturnAndARedirectionIsNotAVisit()throws Exception{
  UUID a=patient(f.fac,"female",LocalDate.of(1990,1,1),null,null),b=patient(f.fac,"male",LocalDate.of(1985,1,1),null,null),c=patient(f.fac,"male",null,null,null);
  // a: seen last year, then twice on the day. b: already seen this year. c: sent on by triage, which is one attendance.
  entry(f.fac,a,opd1,"SCAN","COMPLETED",ts("2025-11-03T09:00:00Z"),ts("2025-11-03T09:10:00Z"),ts("2025-11-03T09:30:00Z"),null);
  entry(f.fac,a,opd1,"SCAN","COMPLETED",at("08:00"),at("08:10"),at("08:30"),null);
  entry(f.fac,a,opd2,"SCAN","COMPLETED",at("12:00"),at("12:10"),at("12:30"),null);
  entry(f.fac,b,opd1,"SCAN","COMPLETED",ts("2026-02-01T09:00:00Z"),ts("2026-02-01T09:10:00Z"),ts("2026-02-01T09:30:00Z"),null);
  entry(f.fac,b,opd1,"SCAN","COMPLETED",at("09:00"),at("09:10"),at("09:30"),null);
  entry(f.fac,c,opd1,"TRIAGE","REMOVED",at("08:00"),null,at("08:15"),"destination changed");
  entry(f.fac,c,opd2,"TRIAGE","COMPLETED",at("08:15"),at("08:40"),at("09:00"),null);

  String json=compute(DAY,DAY);
  row(json,"outpatient.visits_queued","","5");
  row(json,"outpatient.new_visits","","2");
  row(json,"outpatient.new_visits","\"clinic\":\"OPD1\"","1");
  row(json,"outpatient.new_visits","\"clinic\":\"OPD2\"","1");
  row(json,"outpatient.new_visits","\"sex\":\"female\"","1");
  row(json,"outpatient.return_visits","","2");
  row(json,"outpatient.return_visits","\"clinic\":\"OPD1\"","1");
  row(json,"outpatient.return_visits","\"sex\":\"male\"","1");
  assertNull(gap(json,"outpatient.new_versus_return_visits"));
  // The rule is the facility's: counted from the first visit ever recorded, only c is new.
  String ever=compute(new OutpatientArea(settings("EVER",24)),DAY,DAY);
  row(ever,"outpatient.new_visits","","1");
  row(ever,"outpatient.return_visits","","3");
 }

 @Test void leftBeforeBeingSeenIsARemovalWithoutConsultationOrAnEntryStillWaitingWhenTheLimitRanOut()throws Exception{
  UUID removed=patient(f.fac,"female",null,null,null),redirected=patient(f.fac,"male",null,null,null),lapsed=patient(f.fac,"male",null,null,null),
   waiting=patient(f.fac,"female",null,null,null),seen=patient(f.fac,"female",null,null,null);
  entry(f.fac,removed,opd1,"SCAN","REMOVED",at("08:00"),null,at("08:40"),"Synthetic free text typed by staff");
  entry(f.fac,redirected,opd1,"TRIAGE","REMOVED",at("08:00"),null,at("08:15"),"destination changed");
  // Queued the day before at 10:00: the 24-hour limit ran out on the day at 10:00.
  entry(f.fac,lapsed,opd1,"SCAN","WAITING",ts("2026-03-09T10:00:00Z"),null,null,null);
  // Queued on the day at 09:00: the limit runs out the day after.
  entry(f.fac,waiting,opd2,"SCAN","WAITING",at("09:00"),null,null,null);
  // Removed after the consultation had started: the patient was seen.
  entry(f.fac,seen,opd1,"SCAN","REMOVED",at("09:00"),at("09:10"),at("09:20"),"Synthetic free text typed by staff");

  String json=compute(DAY,DAY);
  row(json,"outpatient.left_before_being_seen","","2");
  row(json,"outpatient.left_before_being_seen","\"category\":\"REMOVED_BEFORE_CONSULTATION\"","1");
  row(json,"outpatient.left_before_being_seen","\"category\":\"STILL_WAITING_PAST_LIMIT\"","1");
  row(json,"outpatient.left_before_being_seen","\"clinic\":\"OPD1\"","2");
  noRow(json,"outpatient.left_before_being_seen","\"clinic\":\"OPD2\"");
  assertFalse(json.contains("Synthetic free text"),"the reason typed for a removal is never read");
  // With a 48-hour limit neither waiting entry has run out on the day.
  String longer=compute(new OutpatientArea(settings("CALENDAR_YEAR",48)),DAY,DAY);
  row(longer,"outpatient.left_before_being_seen","","1");
  row(longer,"outpatient.left_before_being_seen","\"category\":\"STILL_WAITING_PAST_LIMIT\"","0");
 }

 @Test void completedConsultationsAreSplitByTheOutcomeRecordedForTheSameEncounter()throws Exception{
  UUID admitted=UUID.randomUUID(),home=UUID.randomUUID(),open=UUID.randomUUID(),ward=UUID.randomUUID(),bed=UUID.randomUUID(),checker=UUID.randomUUID();
  UUID p1=patient(f.fac,"female",null,null,null),p2=patient(f.fac,"male",null,null,null),p3=patient(f.fac,"male",null,null,null),p4=patient(f.fac,"female",null,null,null);
  completed(p1,opd1,admitted,"08:00");completed(p2,opd1,home,"09:00");completed(p3,opd1,open,"10:00");completed(p4,opd1,null,"11:00");
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at) VALUES(?,?,?,'MED','Synthetic ward','ACTIVE',1,?)",f.tenant,f.fac,ward,at("06:00"));
   SafetyPgFixture.exec(c,"INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,revision,created_at) VALUES(?,?,?,?,'B1','IN_SERVICE',1,?)",f.tenant,f.fac,bed,ward,at("06:00"));
   SafetyPgFixture.exec(c,"INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,?,?,?,?,?,?,?)",
    f.tenant,f.fac,UUID.randomUUID(),UUID.randomUUID(),bed,admitted,p1,at("08:30"),staff);
   SafetyPgFixture.exec(c,"INSERT INTO encounter_outcomes(tenant_id,facility_id,outcome_id,encounter_id,patient_id,outcome,reason,status,propose_command_id,proposed_by,proposed_at,confirm_command_id,confirmed_by,confirmed_at) VALUES(?,?,?,?,?,'DISCHARGED','synthetic','CONFIRMED',?,?,?,?,?,?)",
    f.tenant,f.fac,UUID.randomUUID(),home,p2,UUID.randomUUID(),staff,at("09:30"),UUID.randomUUID(),checker,at("09:30"));
  }
  String json=compute(DAY,DAY);
  row(json,"outpatient.visit_outcomes","","4");
  row(json,"outpatient.visit_outcomes","\"outcome\":\"ADMITTED\"","1");
  row(json,"outpatient.visit_outcomes","\"outcome\":\"DISCHARGED\"","1");
  row(json,"outpatient.visit_outcomes","\"outcome\":\"NOT_RECORDED\"","2");
  row(json,"outpatient.visit_outcomes","\"outcome\":\"DECEASED\"","0");
  row(json,"outpatient.visit_outcomes","\"outcome\":\"LEFT_AGAINST_ADVICE\"","0");
  assertEquals(1,quality(json,"outpatient.completed_without_encounter_link"));
  assertNull(gap(json,"outpatient.disposition"));
  assertEquals("NO_SOURCE_FIELD",gap(json,"outpatient.referred_to_another_facility"));
  for(UUID id:List.of(admitted,home,open,p1,p2))assertFalse(json.contains(id.toString()),"an identifier left the service");
 }

 @Test void callsAndUnansweredCallsAreCountsOnlyAndTheAuditItselfStaysClosed()throws Exception{
  UUID one=UUID.randomUUID(),two=UUID.randomUUID();
  audit(f.fac,one,"queue.call",at("08:00"));audit(f.fac,one,"queue.no_answer",at("08:02"));audit(f.fac,one,"queue.call",at("08:10"));audit(f.fac,one,"queue.no_answer",at("08:12"));
  audit(f.fac,two,"queue.call",at("09:00"));audit(f.fac,two,"queue.no_answer",at("09:02"));audit(f.fac,two,"queue.added",at("08:50"));
  // Another day and another facility: never counted.
  audit(f.fac,two,"queue.no_answer",ts("2026-03-09T09:00:00Z"));audit(f.fac2,UUID.randomUUID(),"queue.no_answer",at("09:00"));

  String json=compute(DAY,DAY);
  row(json,"outpatient.calls","","3");
  row(json,"outpatient.no_answer_calls","","3");
  row(json,"outpatient.visits_with_no_answer_call","","2");
  assertNull(gap(json,"outpatient.no_answer_calls"));
  assertFalse(json.contains("Synthetic free text")||json.contains(one.toString()),"no reason and no entry identifier leaves the function");
  // The runtime role still cannot read the audit: only the counts-only function of V455 answers.
  SQLException closed=assertThrows(SQLException.class,()->f.inTx(reader,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT count(*) FROM consultation_audit");ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}
  }));
  assertEquals("42501",closed.getSQLState());
  // A period too short to be a reporting day is refused, and so is an unbound session.
  SQLException narrow=assertThrows(SQLException.class,()->f.inTx(reader,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT * FROM public.m03_consultation_call_statistics_counts(?::timestamptz,?::timestamptz)")){
    s.setTimestamp(1,at("08:00"));s.setTimestamp(2,at("08:05"));try(ResultSet r=s.executeQuery()){return r.next();}
   }
  }));
  assertEquals("22023",narrow.getSQLState());
  try(Connection c=SafetyPgFixture.runtime();PreparedStatement s=c.prepareStatement("SELECT * FROM public.m03_consultation_call_statistics_counts(?::timestamptz,?::timestamptz)")){
   s.setTimestamp(1,at("00:00"));s.setTimestamp(2,ts("2026-03-11T00:00:00Z"));
   SQLException unbound=assertThrows(SQLException.class,()->{try(ResultSet r=s.executeQuery()){r.next();}});
   assertEquals("42501",unbound.getSQLState());
  }
 }

 @Test void anEmptyPeriodReportsRealZeros()throws Exception{
  String json=compute(LocalDate.of(2026,2,1),LocalDate.of(2026,2,2));
  for(String k:List.of("new_visits","return_visits","left_before_being_seen","visit_outcomes"))row(json,"outpatient."+k,"","0");
  for(String k:List.of("registrations","people_attending","visits_queued","consultations_started","consultations_completed","removed_before_consultation","wait_observations","wait_missing_timestamp"))
   row(json,"outpatient."+k,"","0");
  assertTrue(json.contains("{\"indicator\":\"outpatient.wait_mean_minutes\",\"breakdown\":{},\"value\":null,\"numerator\":\"0\",\"denominator\":\"0\",\"status\":\"UNDEFINED\"}"),json);
 }
}
