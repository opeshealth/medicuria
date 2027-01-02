package org.medicuria.statistics;

import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Triage and emergency figures on a REAL PostgreSQL as the restricted runtime role, including the counts-only function of V453/R453:
 * it must count for the bound facility only and must leave the triage event log unreadable facility-wide. Synthetic data only.
 */
final class TriageAreaPgTest {
 private static final LocalDate DAY=LocalDate.of(2026,3,10);
 private static final String DIGEST="a".repeat(64),ZERO="0".repeat(64);
 private final SafetyPgFixture f=new SafetyPgFixture();
 private final UUID staff=UUID.randomUUID();
 private TrustedAccessContext reader;

 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  reader=f.who(Set.of("statistics:read"));
 }
 private static Timestamp at(String time){return Timestamp.from(Instant.parse("2026-03-10T"+time+":00Z"));}
 private UUID point(String code)throws SQLException{
  UUID id=UUID.randomUUID();String token=(UUID.randomUUID().toString()+UUID.randomUUID()).replace("-","").substring(0,43);
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO consultation_points(tenant_id,facility_id,point_id,command_id,code,name_en,name_fr,qr_token,created_by,created_at,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
    f.tenant,f.fac,id,UUID.randomUUID(),code,"Synthetic point","Point synthétique",token,staff,at("06:00"),staff,at("06:00"));
  }
  return id;
 }
 private UUID patient(UUID facility,String sex,LocalDate dob)throws SQLException{
  UUID p=f.patient(f.tenant,facility);
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language,recorded_at,administrative_sex) VALUES(?,?,?,?,?,?,?,?,?,?)",
    f.tenant,p,facility,"SYNTHETIC-NAME-"+p,dob,null,dob==null?"UNKNOWN":"KNOWN","fr",at("07:00"),sex);
  }
  return p;
 }
 private void intake(UUID patient,String arrivalMode,Timestamp when)throws SQLException{
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO m03_emergency_intakes(tenant_id,facility_id,command_id,patient_id,case_id,arrival_mode,request_fingerprint,registered_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
    f.tenant,f.fac,UUID.randomUUID(),patient,UUID.randomUUID(),arrivalMode,new byte[32],staff,when);
  }
 }
 private void entry(UUID patient,UUID point,boolean emergency,String state,Timestamp queued,Timestamp started,Timestamp ended)throws SQLException{
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,state,emergency,queued_at,started_at,ended_at,created_by,updated_by,updated_at) VALUES(?,?,?,?,?,'TRIAGE',?,?,?,?,?,?,?,?)",
    f.tenant,f.fac,UUID.randomUUID(),patient,point,state,emergency,queued,started,ended,staff,staff,queued);
  }
 }
 /** A triage case with one event per operation, in order; the first must be ARRIVAL (the genesis event). The snapshot is opaque synthetic bytes. */
 private UUID triageCase(UUID facility,UUID patient,Timestamp first,String... operations)throws SQLException{
  UUID id=UUID.randomUUID();
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO medicuria_triage_secure_cases_quarantine(tenant_id,facility_id,patient_id,case_id,revision,encryption_key_id,encrypted_snapshot,state_digest,updated_at) VALUES(?,?,?,?,?,?,?,?,?)",
    f.tenant,facility,patient,id,operations.length,"kms-dev-test-01",new byte[64],DIGEST,first);
   for(int i=0;i<operations.length;i++)
    SafetyPgFixture.exec(c,"INSERT INTO medicuria_triage_secure_events_quarantine(tenant_id,facility_id,patient_id,case_id,revision,command_id,actor_digest,operation,previous_digest,state_digest,event_digest,occurred_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
     f.tenant,facility,patient,id,i+1,UUID.randomUUID(),DIGEST,operations[i],i==0?ZERO:DIGEST,DIGEST,DIGEST,Timestamp.from(first.toInstant().plusSeconds(60L*i)));
  }
  return id;
 }
 private String compute(TrustedAccessContext who)throws Exception{
  StatPeriod period=new StatPeriod(DAY,DAY,ZoneOffset.UTC,Instant.now());
  return f.inTx(who,c->new TriageArea().compute(c,period)).toJson();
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
 /** The reason of a not-captured entry, or null when the key is not listed as not captured (an indicator of the same key does not count). */
 private static String gap(String json,String key){
  var m=java.util.regex.Pattern.compile("\\{\"key\":\""+java.util.regex.Pattern.quote(key)+"\",\"en\":\"[^\"]*\",\"fr\":\"[^\"]*\",\"reason\":\"([A-Z_]+)\"\\}").matcher(json);
  return m.find()?m.group(1):null;
 }
 /** A queue entry sent by triage, with its triage case, clinician priority (null = none) and encounter (null = no link). A completed entry started when queued. */
 private void triaged(UUID patient,UUID point,UUID triageCase,String priority,UUID encounter,boolean emergency,String state,Timestamp queued,Timestamp ended,String endReason)throws SQLException{
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,state,triage_case_id,encounter_id,priority_code,emergency,queued_at,started_at,ended_at,end_reason,created_by,updated_by,updated_at)"
    +" VALUES(?,?,?,?,?,'TRIAGE',?,?,?,?,?,?,?,?,?,?,?,?)",
    f.tenant,f.fac,UUID.randomUUID(),patient,point,state,triageCase,encounter,priority,emergency,queued,"COMPLETED".equals(state)?queued:null,ended,endReason,staff,staff,queued);
  }
 }
 /** The encounter is placed in a bed of a synthetic ward. */
 private void admitted(UUID encounter,UUID patient,Timestamp when)throws SQLException{
  UUID ward=UUID.randomUUID(),bed=UUID.randomUUID();
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at) VALUES(?,?,?,?,'Synthetic ward','ACTIVE',1,?)",f.tenant,f.fac,ward,"W"+ward.toString().substring(0,6).toUpperCase(java.util.Locale.ROOT),at("06:00"));
   SafetyPgFixture.exec(c,"INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,revision,created_at) VALUES(?,?,?,?,'B1','IN_SERVICE',1,?)",f.tenant,f.fac,bed,ward,at("06:00"));
   SafetyPgFixture.exec(c,"INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,?,?,?,?,?,?,?)",
    f.tenant,f.fac,UUID.randomUUID(),UUID.randomUUID(),bed,encounter,patient,when,staff);
  }
 }
 private void died(UUID encounter,UUID patient,Timestamp when)throws SQLException{
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO encounter_outcomes(tenant_id,facility_id,outcome_id,encounter_id,patient_id,outcome,reason,status,propose_command_id,proposed_by,proposed_at,confirm_command_id,confirmed_by,confirmed_at) VALUES(?,?,?,?,?,'DECEASED','synthetic','CONFIRMED',?,?,?,?,?,?)",
    f.tenant,f.fac,UUID.randomUUID(),encounter,patient,UUID.randomUUID(),staff,when,UUID.randomUUID(),UUID.randomUUID(),when);
  }
 }

 @Test void triagedCasesByPriorityAndWhatBecameOfEmergencyVisits()throws Exception{
  UUID er=point("ER"),opd=point("OPD");
  UUID p1=patient(f.fac,"female",null),p2=patient(f.fac,"male",null),p3=patient(f.fac,"female",null),p4=patient(f.fac,"male",null),p5=patient(f.fac,"male",null);
  UUID caseA=UUID.randomUUID(),caseB=UUID.randomUUID(),caseC=UUID.randomUUID(),caseD=UUID.randomUUID(),encA=UUID.randomUUID(),encB=UUID.randomUUID(),encE=UUID.randomUUID();
  // A: first sent to OPD with no priority (the trace of a redirection, not a visit), then to ER with priority P1; the encounter is admitted.
  triaged(p1,opd,caseA,null,null,true,"REMOVED",at("08:00"),at("08:15"),"destination changed");
  triaged(p1,er,caseA,"P1",encA,true,"COMPLETED",at("08:15"),at("08:45"),null);admitted(encA,p1,at("09:00"));
  // B: P3, an emergency visit never admitted, the patient died on it.
  triaged(p2,er,caseB,"P3",encB,true,"COMPLETED",at("09:00"),at("09:30"),null);died(encB,p2,at("10:00"));
  // C: queued without a priority and still waiting for the clinician.
  triaged(p3,opd,caseC,null,null,false,"WAITING",at("10:00"),null,null);
  // D: queued the day before and still waiting: waiting now, but not a case of the period.
  triaged(p4,er,caseD,"P1",null,false,"WAITING",Timestamp.from(Instant.parse("2026-03-09T10:00:00Z")),null,null);
  // E: an emergency visit with no triage case, admitted and then dead in the ward: an admission, not a death on an emergency visit.
  triaged(p5,er,null,null,encE,true,"COMPLETED",at("11:00"),at("11:30"),null);admitted(encE,p5,at("11:40"));died(encE,p5,at("12:00"));

  String json=compute(reader);
  row(json,"triage.queued_cases_by_priority","","3");
  row(json,"triage.queued_cases_by_priority","\"priority\":\"P1\"","1");
  row(json,"triage.queued_cases_by_priority","\"priority\":\"P3\"","1");
  row(json,"triage.queued_cases_by_priority","\"priority\":\"unknown\"","1");
  row(json,"triage.waiting_for_clinician_now","","2");
  row(json,"triage.emergency_visits_admitted","","2");
  row(json,"triage.deaths_on_emergency_visits","","1");
  assertEquals(0,quality(json,"triage.emergency_visits_without_encounter_link"));
  for(UUID id:List.of(p1,p2,p3,p4,p5,caseA,caseB,caseC,caseD,encA,encB,encE))assertFalse(json.contains(id.toString()),"an identifier left the service");

  // Another facility of the tenant sees none of it.
  String elsewhere=compute(f.who(f.tenant,f.fac2,Set.of("statistics:read")));
  row(elsewhere,"triage.queued_cases_by_priority","","0");
  row(elsewhere,"triage.waiting_for_clinician_now","","0");
  row(elsewhere,"triage.emergency_visits_admitted","","0");
  row(elsewhere,"triage.deaths_on_emergency_visits","","0");
 }

 /** Brought in dead: one figure in both areas, only once confirmed, and not a death of the hospital. */
 @Test void peopleBroughtInDeadAreCountedTheSameInBothAreas()throws Exception{
  UUID arrived=patient(f.fac,"male",null),waiting=patient(f.fac,"female",null);
  UUID one=UUID.randomUUID(),two=UUID.randomUUID();
  event(arrived,one,"OUTCOME",staff,at("08:00"));event(arrived,one,"OUTCOME_CONFIRMED",UUID.randomUUID(),at("08:10"));
  event(waiting,two,"OUTCOME",staff,at("09:00"));
  StatPeriod period=new StatPeriod(DAY,DAY,ZoneOffset.UTC,Instant.now());
  String mortality=f.inTx(reader,c->new MortalityArea().compute(c,period)).toJson(),json=compute(reader);
  row(json,"triage.dead_on_arrival","","1");row(mortality,"mortality.brought_in_dead","","1");
  row(json,"triage.deaths_on_emergency_visits","","0");
  row(compute(f.who(f.tenant,f.fac2,Set.of("statistics:read"))),"triage.dead_on_arrival","","0");
 }
 private void event(UUID patient,UUID caseId,String kind,UUID who,Timestamp when)throws SQLException{
  try(Connection c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO emergency_case_events(tenant_id,facility_id,event_id,command_id,case_id,patient_id,kind,code,content_digest,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,?,'DEAD_ON_ARRIVAL',?,?,?)",
    f.tenant,f.fac,UUID.randomUUID(),UUID.randomUUID(),caseId,patient,kind,DIGEST,who,when);
  }
 }

 @Test void emergencyRegistrationsQueueEntriesAndWaitForTheBoundFacility()throws Exception{
  UUID er=point("ER");
  UUID walkIn=patient(f.fac,"female",LocalDate.of(2000,3,10)),transfer=patient(f.fac,null,null),routine=patient(f.fac,"male",LocalDate.of(1970,1,1));
  intake(walkIn,"WALK_IN",at("07:55"));intake(transfer,"TRANSFER",at("09:00"));
  entry(walkIn,er,true,"COMPLETED",at("08:00"),at("08:10"),at("08:30"));
  entry(routine,er,false,"COMPLETED",at("08:00"),at("09:00"),at("09:30"));
  String json=compute(reader);
  row(json,"triage.emergency_registrations","","2");
  row(json,"triage.emergency_registrations","\"category\":\"WALK_IN\"","1");
  row(json,"triage.emergency_registrations","\"category\":\"TRANSFER\"","1");
  row(json,"triage.emergency_registrations","\"category\":\"REFERRAL\"","0");
  row(json,"triage.emergency_registrations","\"sex\":\"female\"","1");
  // The transfer was registered in an emergency before the sex was known: in no sex row, counted as "sex not recorded" (1 + 0 + 1 = 2).
  noRow(json,"triage.emergency_registrations","\"sex\":\"male\"");noRow(json,"triage.emergency_registrations","\"sex\":\"unknown\"");
  assertEquals(1,quality(json,"triage.emergency_registrations_sex_not_recorded"));
  assertEquals(0,quality(json,"triage.emergency_queue_entries_sex_not_recorded"));
  row(json,"triage.emergency_registrations","\"ageBand\":\"25-49\"","1");
  row(json,"triage.emergency_registrations","\"ageBand\":\"unknown\"","1");
  row(json,"triage.emergency_queue_entries","","1");
  row(json,"triage.emergency_queue_entries","\"clinic\":\"ER\"","1");
  row(json,"triage.emergency_consultations_started","","1");
  row(json,"triage.emergency_wait_observations","","1");
  row(json,"triage.emergency_wait_missing_timestamp","","0");
  row(json,"triage.emergency_wait_median_minutes","","10.0");
  assertTrue(json.contains("{\"indicator\":\"triage.emergency_wait_mean_minutes\",\"breakdown\":{},\"value\":\"10.0\",\"numerator\":\"10.0\",\"denominator\":\"1\",\"status\":\"OBSERVED\"}"),json);
  assertEquals(1,quality(json,"triage.emergency_registration_never_queued"));
  assertEquals(0,quality(json,"triage.emergency_completed_without_start"));
  for(String gap:List.of("acuity_of_cases_not_queued","awaiting_triage_assessment"))assertEquals("RESTRICTED_SOURCE",gap(json,"triage."+gap),gap);
  assertEquals("NO_SOURCE_FIELD",gap(json,"triage.referred_from_emergency"));
  assertNull(gap(json,"triage.dead_on_arrival"));row(json,"triage.dead_on_arrival","","0");
  // Admission and death of emergency visits are counted now, from the encounter linked to the queue entry.
  for(String counted:List.of("emergency_visits_admitted","deaths_on_emergency_visits","queued_cases_by_priority"))assertNull(gap(json,"triage."+counted),counted);
  row(json,"triage.emergency_visits_admitted","","0");
  assertEquals(1,quality(json,"triage.emergency_visits_without_encounter_link"),"the walk-in visit has no encounter, so its outcome cannot be known");
  for(UUID id:List.of(walkIn,transfer,routine,er))assertFalse(json.contains(id.toString()),"an identifier left the service");
 }

 @Test void triageStepsAreCountedPerCaseForTheBoundFacilityAndPeriodOnly()throws Exception{
  UUID one=patient(f.fac,"female",null),two=patient(f.fac,"male",null),other=patient(f.fac2,"male",null);
  UUID first=triageCase(f.fac,one,at("08:00"),"ARRIVAL","ASSESSMENT_BEGIN","OBSERVATION_RECORD","ASSESSMENT_BEGIN","ASSESSMENT_ATTEST");
  triageCase(f.fac,two,at("09:00"),"ARRIVAL");
  triageCase(f.fac,two,Timestamp.from(Instant.parse("2026-03-09T09:00:00Z")),"ARRIVAL","ASSESSMENT_BEGIN","ASSESSMENT_ATTEST");
  triageCase(f.fac2,other,at("10:00"),"ARRIVAL","ASSESSMENT_BEGIN","ASSESSMENT_ATTEST","CLINICIAN_PRIORITY_SET");

  String json=compute(reader);
  row(json,"triage.arrivals","","2");
  row(json,"triage.assessments_started","","1");
  row(json,"triage.assessments_completed","","1");
  row(json,"triage.priority_decisions","","0");
  row(json,"triage.cases_closed","","0");
  for(UUID id:List.of(one,two,first))assertFalse(json.contains(id.toString()),"an identifier left the service");
  assertFalse(json.contains("OBSERVATION_RECORD"),"only the named triage steps may be reported");

  String elsewhere=compute(f.who(f.tenant,f.fac2,Set.of("statistics:read")));
  row(elsewhere,"triage.arrivals","","1");
  row(elsewhere,"triage.priority_decisions","","1");
 }

 @Test void theCountsFunctionDoesNotOpenTheEventLogOrAcceptAnotherScope()throws Exception{
  UUID one=patient(f.fac,"female",null);
  triageCase(f.fac,one,at("08:00"),"ARRIVAL","ASSESSMENT_BEGIN","ASSESSMENT_ATTEST");
  // Facility-wide the event log stays closed to the runtime role: the patient-scoped policy of R035 is unchanged.
  long visible=f.inTx(reader,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT count(*) FROM medicuria_triage_secure_events_quarantine");ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}
  });
  assertEquals(0,visible);
  // The function returns three columns of counts and only the named operations.
  List<String> rows=f.inTx(reader,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT * FROM public.m03_triage_statistics_counts(?::timestamptz,?::timestamptz) ORDER BY 1")){
    s.setTimestamp(1,at("00:00"));s.setTimestamp(2,Timestamp.from(Instant.parse("2026-03-11T00:00:00Z")));
    try(ResultSet r=s.executeQuery()){
     assertEquals(3,r.getMetaData().getColumnCount());
     List<String> out=new ArrayList<>();while(r.next())out.add(r.getString(1)+":"+r.getLong(2)+":"+r.getLong(3));return out;
    }
   }
  });
  assertEquals(List.of("ARRIVAL:1:1","ASSESSMENT_ATTEST:1:1","ASSESSMENT_BEGIN:1:1"),rows);
  // A period too short to be a reporting day is refused, so the count cannot be narrowed to single moments.
  SQLException narrow=assertThrows(SQLException.class,()->f.inTx(reader,c->{
   try(PreparedStatement s=c.prepareStatement("SELECT * FROM public.m03_triage_statistics_counts(?::timestamptz,?::timestamptz)")){
    s.setTimestamp(1,at("08:00"));s.setTimestamp(2,at("08:01"));try(ResultSet r=s.executeQuery()){return r.next();}
   }
  }));
  assertEquals("22023",narrow.getSQLState());
  // Without a bound tenant and facility nothing is counted.
  try(Connection c=SafetyPgFixture.runtime();PreparedStatement s=c.prepareStatement("SELECT * FROM public.m03_triage_statistics_counts(?::timestamptz,?::timestamptz)")){
   s.setTimestamp(1,at("00:00"));s.setTimestamp(2,Timestamp.from(Instant.parse("2026-03-11T00:00:00Z")));
   SQLException unbound=assertThrows(SQLException.class,()->{try(ResultSet r=s.executeQuery()){r.next();}});
   assertEquals("42501",unbound.getSQLState());
  }
  // A session bound to another tenant gets its own (empty) answer.
  TrustedAccessContext stranger=f.who(f.tenant2,f.fac3,Set.of("statistics:read"));
  try(Connection c=SafetyPgFixture.runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,stranger);
   try(PreparedStatement s=c.prepareStatement("SELECT count(*) FROM public.m03_triage_statistics_counts(?::timestamptz,?::timestamptz)")){
    s.setTimestamp(1,at("00:00"));s.setTimestamp(2,Timestamp.from(Instant.parse("2026-03-11T00:00:00Z")));
    try(ResultSet r=s.executeQuery()){r.next();assertEquals(0,r.getLong(1));}
   }
   c.rollback();
  }
 }
}
