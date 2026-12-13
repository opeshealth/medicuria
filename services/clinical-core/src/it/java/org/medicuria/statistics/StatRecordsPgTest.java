package org.medicuria.statistics;

import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.regex.*;
import org.junit.jupiter.api.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/**
 * The patient records behind a figure (StatRecordsSources, StatRecordsQuery) on a REAL PostgreSQL as the restricted runtime role bound to one facility.
 * The central check is {@link #sameAsAggregate}: for every count the area publishes, the records query must find exactly that many records for the same
 * indicator, breakdown and period, so the two cannot drift apart unnoticed. Synthetic patients, wards and points only.
 */
final class StatRecordsPgTest {
 private static final ZoneId ZONE=ZoneId.of("Africa/Douala");
 private static final Pattern ROW=Pattern.compile("\\{\"indicator\":\"([^\"]+)\",\"breakdown\":\\{([^}]*)\\},\"value\":(null|\"[^\"]*\"),\"numerator\":(null|\"[^\"]*\"),\"denominator\":(null|\"[^\"]*\"),\"status\":\"([A-Z_]+)\"\\}");
 /** A quality entry of the answer: a count of records needing attention, for the whole facility. */
 private static final Pattern CHECK=Pattern.compile("\\{\"key\":\"([^\"]+)\",\"en\":\"(?:[^\"\\\\]|\\\\.)*\",\"fr\":\"(?:[^\"\\\\]|\\\\.)*\",\"count\":([0-9]+)\\}");
 private static final Pattern PAIR=Pattern.compile("\"([^\"]+)\":\"([^\"]*)\"");
 private final SafetyPgFixture f=new SafetyPgFixture();
 private final UUID staff=UUID.randomUUID(),checker=UUID.randomUUID();
 private final StatPeriod march=new StatPeriod(LocalDate.of(2026,3,1),LocalDate.of(2026,3,30),ZONE,Instant.now());
 private TrustedAccessContext detail;
 private int beds;

 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  detail=f.who(Set.of("statistics:detail"));
 }

 // ------------------------------------------------------------------ shared with the other StatRecords tests of this package

 /**
  * Computes the area, then asks the records query for every OBSERVED row whose indicator and breakdown have a row-level source, and requires the
  * same number. Returns the indicator keys that were compared so a caller can require that the comparison was not empty.
  */
 static Set<String> sameAsAggregate(BedOccupancyJdbc.Connections connections,StatArea area,StatPeriod period)throws Exception{
  String json;
  try(Connection c=connections.open()){json=area.compute(c,period).toJson();c.rollback();}
  Set<String> compared=new TreeSet<>();
  Matcher m=ROW.matcher(json);
  while(m.find()){
   if(!"OBSERVED".equals(m.group(6)))continue;
   String indicator=m.group(1);
   Map<String,String> by=new LinkedHashMap<>();
   Matcher pair=PAIR.matcher(m.group(2));
   while(pair.find())by.put(pair.group(1),pair.group(2));
   var source=StatRecordsSources.find(indicator,by.keySet());
   if(source.isEmpty())continue;
   long total;
   try(Connection c=connections.open()){total=StatRecordsQuery.read(c,source.get(),by,period,null,1).total();c.rollback();}
   String value=m.group(3).substring(1,m.group(3).length()-1);
   assertEquals(value,Long.toString(total),()->"records behind "+indicator+" "+by+" must equal the aggregate");
   compared.add(indicator);
  }
  // The quality entries are facility totals; those with a row-level source must agree too.
  Matcher q=CHECK.matcher(json);
  while(q.find()){
   String key=q.group(1);
   var source=StatRecordsSources.find(key,Set.of());
   if(source.isEmpty())continue;
   long total;
   try(Connection c=connections.open()){total=StatRecordsQuery.read(c,source.get(),Map.of(),period,null,1).total();c.rollback();}
   assertEquals(q.group(2),Long.toString(total),()->"records behind the quality entry "+key+" must equal its count");
   compared.add(key);
  }
  return compared;
 }
 /** Every page of one read, following the cursor; fails on a record returned twice. */
 static List<StatRecordsQuery.Row> everyPage(BedOccupancyJdbc.Connections connections,String indicator,Map<String,String> by,StatPeriod period,int limit)throws Exception{
  var source=StatRecordsSources.find(indicator,by.keySet()).orElseThrow(()->new AssertionError("no row-level source for "+indicator+" "+by));
  List<StatRecordsQuery.Row> rows=new ArrayList<>();Set<String> seen=new HashSet<>();String cursor=null;Long total=null;
  for(int page=0;page<200;page++){
   StatRecordsQuery.Page p;
   try(Connection c=connections.open()){p=StatRecordsQuery.read(c,source,by,period,cursor,limit);c.rollback();}
   if(total==null)total=p.total();
   assertEquals(total.longValue(),p.total(),"the total is the whole figure on every page");
   assertTrue(p.rows().size()<=limit,"a page never exceeds its limit");
   for(var r:p.rows()){assertTrue(seen.add(r.recordType()+"|"+r.recordId()),"record returned twice: "+r.recordId());rows.add(r);}
   cursor=p.nextCursor();
   if(cursor==null){assertEquals(total.longValue(),rows.size(),"all pages together are the whole figure");return rows;}
  }
  throw new AssertionError("the cursor never ended");
 }

 // ------------------------------------------------------------------ fixtures

 private Timestamp at(String local){return Timestamp.from(LocalDateTime.parse(local).atZone(ZONE).toInstant());}
 private void sql(String sql,Object...a)throws SQLException{try(Connection c=SafetyPgFixture.admin()){SafetyPgFixture.exec(c,sql,a);}}
 private static String token(){return (UUID.randomUUID().toString()+UUID.randomUUID()).replace("-","").substring(0,43);}
 private UUID point(UUID facility,String code,String name)throws SQLException{
  UUID id=UUID.randomUUID();
  sql("INSERT INTO consultation_points(tenant_id,facility_id,point_id,command_id,code,name_en,name_fr,qr_token,created_by,created_at,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
   f.tenant,facility,id,UUID.randomUUID(),code,name,"Point synthétique",token(),staff,at("2026-02-01T06:00"),staff,at("2026-02-01T06:00"));
  return id;
 }
 /** A patient homed at the facility with demographics; registered null writes no registration audit row. */
 private UUID patient(UUID facility,String name,String sex,LocalDate dob,Integer estimatedAge,String registered)throws SQLException{
  UUID p=f.patient(f.tenant,facility);
  String birth=dob!=null?"KNOWN":estimatedAge!=null?"ESTIMATED_AGE":"UNKNOWN";
  sql("INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,legal_name,date_of_birth,estimated_age_years,birth_information_status,preferred_language,recorded_at,administrative_sex) VALUES(?,?,?,?,?,?,?,?,?,?)",
   f.tenant,p,facility,name,dob,estimatedAge,birth,"fr",at(registered==null?"2026-01-05T09:00":registered),sex);
  if(registered!=null)sql("INSERT INTO patient_registration_audit(tenant_id,facility_id,event_id,actor_id,patient_id,correlation_id,recorded_at,operation) VALUES(?,?,?,?,?,?,?,'patient:register:provisional')",
   f.tenant,facility,UUID.randomUUID(),staff,p,UUID.randomUUID(),at(registered));
  return p;
 }
 private UUID adult(String name)throws SQLException{return patient(f.fac,name,"male",LocalDate.of(1990,2,3),null,null);}
 private UUID entry(UUID facility,UUID patient,UUID point,String source,String state,boolean emergency,UUID encounter,String queued,String started,String ended,String endReason)throws SQLException{
  UUID id=UUID.randomUUID();
  sql("INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,state,emergency,encounter_id,queued_at,started_at,ended_at,end_reason,created_by,updated_by,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
   f.tenant,facility,id,patient,point,source,state,emergency,encounter,at(queued),started==null?null:at(started),ended==null?null:at(ended),endReason,staff,staff,at(queued));
  return id;
 }
 private void emergencyIntake(UUID patient,String mode,String when)throws SQLException{
  sql("INSERT INTO m03_emergency_intakes(tenant_id,facility_id,command_id,patient_id,case_id,arrival_mode,request_fingerprint,registered_by,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
   f.tenant,f.fac,UUID.randomUUID(),patient,UUID.randomUUID(),mode,new byte[32],staff,at(when));
 }
 private UUID ward(String code,String name)throws SQLException{
  UUID w=UUID.randomUUID();
  sql("INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at) VALUES(?,?,?,?,?,'ACTIVE',1,?)",f.tenant,f.fac,w,code,name,at("2026-02-01T00:00"));
  return w;
 }
 private UUID bed(UUID ward)throws SQLException{
  UUID b=UUID.randomUUID();
  sql("INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,revision,created_at) VALUES(?,?,?,?,?,'IN_SERVICE',1,?)",f.tenant,f.fac,b,ward,"B"+(++beds),at("2026-02-01T00:00"));
  return b;
 }
 /** One bed stay written straight into the ledger. A move is two stays that share releaseCommand / command. released null leaves the patient in the bed. */
 private void stay(UUID bed,UUID encounter,UUID patient,UUID command,String assigned,UUID releaseCommand,String released,String reason)throws SQLException{
  if(released==null)sql("INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,?,?,?,?,?,?,?)",
   f.tenant,f.fac,UUID.randomUUID(),command,bed,encounter,patient,at(assigned),staff);
  else sql("INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by,release_command_id,released_at,released_by,release_reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
   f.tenant,f.fac,UUID.randomUUID(),command,bed,encounter,patient,at(assigned),staff,releaseCommand,at(released),staff,reason);
 }
 private void confirmed(UUID encounter,UUID patient,String outcome,String when)throws SQLException{
  sql("INSERT INTO encounter_outcomes(tenant_id,facility_id,outcome_id,encounter_id,patient_id,outcome,reason,status,propose_command_id,proposed_by,proposed_at,confirm_command_id,confirmed_by,confirmed_at) VALUES(?,?,?,?,?,?,'synthetic','CONFIRMED',?,?,?,?,?,?)",
   f.tenant,f.fac,UUID.randomUUID(),encounter,patient,outcome,UUID.randomUUID(),staff,at(when),UUID.randomUUID(),checker,at(when));
 }
 private void diagnosis(UUID encounter,UUID patient,String system,String code,String certainty,String role,String when)throws SQLException{
  sql("INSERT INTO encounter_diagnoses(tenant_id,facility_id,diagnosis_id,command_id,encounter_id,patient_id,code_system,code,display,certainty,diagnosis_role,status,source,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,?,?,'synthetic',?,?,'ACTIVE','CLINICIAN_ENTERED',?,?)",
   f.tenant,f.fac,UUID.randomUUID(),UUID.randomUUID(),encounter,patient,system,code,certainty,role,staff,at(when));
 }
 private UUID newborn(UUID mother,String sex,String when)throws SQLException{
  UUID baby=patient(f.fac,"SYNTHETIC-NEWBORN-"+UUID.randomUUID(),sex,LocalDate.of(2026,3,10),null,null);
  sql("INSERT INTO patient_provisional_reasons(tenant_id,facility_id,patient_id,reason,mother_patient_id,recorded_by,recorded_at) VALUES(?,?,?,'NEWBORN',?,?,?)",f.tenant,f.fac,baby,mother,staff,at(when));
  return baby;
 }
 private static void covers(Set<String> compared,String... indicators){
  for(String i:indicators)assertTrue(compared.contains(i),()->i+" was not compared with its aggregate; compared: "+compared);
 }
 private List<StatRecordsQuery.Row> rows(String indicator,String... keyValues)throws Exception{
  Map<String,String> by=new LinkedHashMap<>();for(int i=0;i<keyValues.length;i+=2)by.put(keyValues[i],keyValues[i+1]);
  return everyPage(f.scoped(detail),indicator,by,march,2);
 }
 private static Set<UUID> patients(List<StatRecordsQuery.Row> rows){Set<UUID> s=new HashSet<>();for(var r:rows)s.add(r.patientId());return s;}

 // ------------------------------------------------------------------ outpatient and triage

 @Test void outpatientAndEmergencyRecordsAreTheVisitsTheAggregateCounts()throws Exception{
  UUID opd1=point(f.fac,"OPD1","Synthetic general clinic"),opd2=point(f.fac,"OPD2","Synthetic child clinic");
  UUID a=patient(f.fac,"SYNTHETIC-NAME-A","female",LocalDate.of(1990,1,1),null,"2026-03-10T07:50");
  UUID b=patient(f.fac,"SYNTHETIC-NAME-B","male",null,3,"2026-03-10T08:50");
  UUID c=patient(f.fac,"SYNTHETIC-NAME-C",null,null,null,null);
  UUID removed=entry(f.fac,a,opd1,"REGISTRATION","REMOVED",false,null,"2026-03-10T08:00",null,"2026-03-10T08:40","left");
  entry(f.fac,b,opd1,"SCAN","COMPLETED",false,null,"2026-03-10T09:00","2026-03-10T09:20","2026-03-10T09:50",null);
  entry(f.fac,c,opd2,"TRIAGE","COMPLETED",true,null,"2026-03-10T10:00","2026-03-10T10:40","2026-03-10T11:00",null);
  entry(f.fac,c,opd1,"TRIAGE","COMPLETED",false,null,"2026-03-10T12:00",null,"2026-03-10T12:30",null);
  entry(f.fac,b,opd2,"SCAN","IN_CONSULTATION",true,null,"2026-03-10T13:00","2026-03-10T13:05",null,null);
  entry(f.fac,a,opd2,"TRIAGE","REMOVED",false,null,"2026-03-11T08:00",null,"2026-03-11T08:15","destination changed");
  emergencyIntake(c,"WALK_IN","2026-03-10T09:55");
  // Before the period, and at another facility: never among the records.
  entry(f.fac,a,opd1,"SCAN","COMPLETED",false,null,"2026-02-20T09:00","2026-02-20T09:10","2026-02-20T09:30",null);
  UUID elsewhere=patient(f.fac2,"SYNTHETIC-NAME-ELSEWHERE","male",LocalDate.of(1980,5,5),null,"2026-03-10T08:00");
  entry(f.fac2,elsewhere,point(f.fac2,"OPD1","Synthetic other clinic"),"SCAN","COMPLETED",true,null,"2026-03-10T09:00","2026-03-10T09:05","2026-03-10T09:30",null);

  covers(sameAsAggregate(f.scoped(detail),new OutpatientArea(),march),"outpatient.registrations","outpatient.people_attending","outpatient.visits_queued","outpatient.consultations_started",
   "outpatient.consultations_completed","outpatient.removed_before_consultation","outpatient.removed_redirected","outpatient.wait_observations","outpatient.wait_missing_timestamp",
   "outpatient.completed_without_start","outpatient.started_never_ended");
  covers(sameAsAggregate(f.scoped(detail),new TriageArea(),march),"triage.emergency_registrations","triage.emergency_queue_entries","triage.emergency_consultations_started",
   "triage.emergency_wait_observations","triage.emergency_wait_missing_timestamp");

  var queued=rows("outpatient.visits_queued");
  assertEquals(6,queued.size());
  assertEquals(Set.of(a,b,c),patients(queued));
  for(int i=1;i<queued.size();i++)assertFalse(queued.get(i).occurredAt().isBefore(queued.get(i-1).occurredAt()),"records are in time order");
  var first=queued.get(0);
  assertEquals("queue_entry",first.recordType());
  assertEquals(removed.toString(),first.recordId());
  assertEquals(at("2026-03-10T08:00").toInstant(),first.occurredAt());
  assertEquals(a,first.patientId());
  assertEquals("SYNTHETIC-NAME-A",first.patientName());
  assertEquals("female",first.sex());
  assertEquals(36,first.ageYears());
  assertEquals("Synthetic general clinic",first.place());
  assertEquals("REMOVED",first.status());
  assertNull(first.healthId(),"the Health ID is held only as an encrypted attribute and is not read here");

  assertEquals(Set.of(a,b,c),patients(rows("outpatient.visits_queued","clinic","OPD2")));
  assertEquals(Set.of(b),patients(rows("outpatient.visits_queued","clinic","OPD2","sex","male")),"two breakdown keys narrow together");
  // Two sexes only: c has no recorded sex, so c is behind no sex row; a third value selects nothing, and c's records carry sex null.
  assertTrue(rows("outpatient.visits_queued","sex","unknown").isEmpty());assertTrue(rows("outpatient.visits_queued","sex","other").isEmpty());
  assertFalse(patients(rows("outpatient.visits_queued","sex","female")).contains(c)||patients(rows("outpatient.visits_queued","sex","male")).contains(c));
  for(var r:rows("outpatient.visits_queued","ageBand","unknown"))if(r.patientId().equals(c))assertNull(r.sex(),"no recorded sex is null, never a word");
  assertEquals(Set.of(b),patients(rows("outpatient.visits_queued","ageBand","1-4")));
  var estimated=rows("outpatient.visits_queued","ageBand","1-4").get(0);
  assertEquals(3,estimated.ageYears(),"an estimated age is returned when there is no date of birth");
  assertEquals(Set.of(c),patients(rows("outpatient.visits_queued","ageBand","unknown")));
  assertNull(rows("outpatient.visits_queued","ageBand","unknown").get(0).ageYears(),"no age information stays null, never zero");

  var people=rows("outpatient.people_attending","clinic","OPD2");
  assertEquals(Set.of(a,b,c),patients(people));
  for(var r:people)assertEquals("patient",r.recordType());
  assertEquals(Set.of(a,b),patients(rows("outpatient.registrations")));
  assertEquals(Set.of(a),patients(rows("outpatient.removed_redirected")));
  assertEquals(Set.of(c),patients(rows("triage.emergency_registrations","category","WALK_IN")));
  assertEquals(Set.of(b,c),patients(rows("triage.emergency_queue_entries")));

  // The other facility sees its own visit and nothing of this one.
  var other=everyPage(f.scoped(f.who(f.tenant,f.fac2,Set.of("statistics:detail"))),"outpatient.visits_queued",Map.of(),march,50);
  assertEquals(Set.of(elsewhere),patients(other));
 }

 @Test void triageStepIndicatorsAreARestrictedSourceAndHaveNoRecords(){
  for(String k:List.of("triage.arrivals","triage.assessments_started","triage.assessments_completed","triage.priority_decisions","triage.cases_closed")){
   assertTrue(StatRecordsSources.restricted(k),k);
   assertTrue(StatRecordsSources.find(k,Set.of()).isEmpty(),k+" must have no row-level source");
  }
  assertFalse(StatRecordsSources.restricted("triage.emergency_registrations"));
 }

 // ------------------------------------------------------------------ inpatient

 @Test void inpatientRecordsAreTheBedStaysTheAggregateCounts()throws Exception{
  UUID med=ward("MED","Synthetic medical ward"),sur=ward("SUR","Synthetic surgical ward");
  UUID m1=bed(med),m2=bed(med),m3=bed(med),s1=bed(sur),s2=bed(sur);
  UUID home=adult("SYNTHETIC-HOME"),moved=adult("SYNTHETIC-MOVED"),died=adult("SYNTHETIC-DIED"),staying=adult("SYNTHETIC-STAYING"),before=adult("SYNTHETIC-BEFORE"),left=adult("SYNTHETIC-LEFT"),error=adult("SYNTHETIC-ERROR");
  UUID e1=UUID.randomUUID(),e2=UUID.randomUUID(),e3=UUID.randomUUID(),e4=UUID.randomUUID(),e5=UUID.randomUUID(),e6=UUID.randomUUID();
  // admitted and discharged home
  stay(m1,e1,home,UUID.randomUUID(),"2026-03-02T10:00",UUID.randomUUID(),"2026-03-05T10:00","DISCHARGED");confirmed(e1,home,"DISCHARGED","2026-03-05T10:00");
  // admitted to MED, moved to SUR, still there
  UUID move=UUID.randomUUID();
  stay(m2,e2,moved,UUID.randomUUID(),"2026-03-03T08:00",move,"2026-03-04T08:00","TRANSFERRED");
  stay(s1,e2,moved,move,"2026-03-04T08:00",null,null,null);
  // died in SUR
  stay(s2,e3,died,UUID.randomUUID(),"2026-03-06T09:00",UUID.randomUUID(),"2026-03-08T09:00","DECEASED");confirmed(e3,died,"DECEASED","2026-03-08T09:00");
  // in a bed since before the period, still there
  stay(m3,e4,before,UUID.randomUUID(),"2026-02-20T09:00",null,null,null);
  // left against advice: stored as DISCHARGED on the bed row, the outcome says how
  stay(m1,e5,left,UUID.randomUUID(),"2026-03-10T09:00",UUID.randomUUID(),"2026-03-11T09:00","DISCHARGED");confirmed(e5,left,"LEFT_AGAINST_ADVICE","2026-03-11T09:00");
  // a placement cancelled as an error never happened
  stay(m2,e6,error,UUID.randomUUID(),"2026-03-12T09:00",UUID.randomUUID(),"2026-03-12T09:05","ASSIGNED_IN_ERROR");

  covers(sameAsAggregate(f.scoped(detail),new InpatientArea(),march),"inpatient.opening_census","inpatient.admissions","inpatient.transfers_in","inpatient.transfers_out","inpatient.exits",
   "inpatient.closing_census","inpatient.stays_ended","inpatient.current_inpatients","inpatient.deaths",
   "inpatient.assigned_in_error","inpatient.discharge_without_outcome","inpatient.stay_open_over_60_days");

  assertEquals(Set.of(home,moved,died,left),patients(rows("inpatient.admissions")));
  assertEquals(Set.of(moved),patients(rows("inpatient.transfers_in","ward","SUR")));
  assertEquals(Set.of(moved),patients(rows("inpatient.transfers_out","ward","MED")));
  assertEquals(Set.of(before),patients(rows("inpatient.opening_census")));
  assertEquals(Set.of(moved,before),patients(rows("inpatient.closing_census")));
  assertEquals(Set.of(left),patients(rows("inpatient.exits","outcome","LEFT_AGAINST_ADVICE")));
  assertEquals(Set.of(home,left,died),patients(rows("inpatient.stays_ended")));
  var deaths=rows("inpatient.deaths","ward","SUR");
  assertEquals(1,deaths.size());
  assertEquals(died,deaths.get(0).patientId());
  assertEquals("SYNTHETIC-DIED",deaths.get(0).patientName());
  assertEquals("Synthetic surgical ward",deaths.get(0).place());
  assertEquals("DECEASED",deaths.get(0).status());
  assertEquals("bed_stay",deaths.get(0).recordType());
  assertEquals(at("2026-03-08T09:00").toInstant(),deaths.get(0).occurredAt());
  assertEquals(36,deaths.get(0).ageYears());
  assertTrue(rows("inpatient.deaths","ward","MED").isEmpty());
  for(String k:List.of("inpatient.admissions","inpatient.exits","inpatient.opening_census","inpatient.closing_census","inpatient.stays_ended"))
   assertFalse(patients(rows(k)).contains(error),"a placement assigned in error is not a record behind "+k);
  assertEquals(Set.of(error),patients(rows("inpatient.assigned_in_error")));
 }

 // ------------------------------------------------------------------ mortality, maternity, quality

 @Test void mortalityMaternityAndQualityRecordsAreTheOnesTheAggregateCounts()throws Exception{
  UUID med=ward("MED","Synthetic medical ward");
  UUID opd=point(f.fac,"OPD_ONE","Synthetic point");
  UUID out=adult("SYNTHETIC-OUT"),in=adult("SYNTHETIC-IN"),dead=patient(f.fac,"SYNTHETIC-DEAD","female",LocalDate.of(1950,6,1),null,null),uncoded=adult("SYNTHETIC-UNCODED"),mother=patient(f.fac,"SYNTHETIC-MOTHER","female",LocalDate.of(1998,4,4),null,null);
  UUID eOut=UUID.randomUUID(),eIn=UUID.randomUUID(),eDead=UUID.randomUUID(),eUncoded=UUID.randomUUID();
  // an outpatient consultation with a primary diagnosis
  entry(f.fac,out,opd,"REGISTRATION","COMPLETED",false,eOut,"2026-03-10T09:00","2026-03-10T09:10","2026-03-10T09:30",null);
  diagnosis(eOut,out,"ICD-10","B54","CONFIRMED","PRIMARY","2026-03-10T09:20");
  diagnosis(eOut,out,"LOCAL","SYN-LOCAL","SUSPECTED","SECONDARY","2026-03-10T09:21");
  // an admission with a primary diagnosis, discharged
  stay(bed(med),eIn,in,UUID.randomUUID(),"2026-03-11T09:00",UUID.randomUUID(),"2026-03-13T09:00","DISCHARGED");
  diagnosis(eIn,in,"ICD-10","J18","PROVISIONAL","PRIMARY","2026-03-11T10:00");
  confirmed(eIn,in,"DISCHARGED","2026-03-13T09:00");
  // an inpatient death with a primary diagnosis
  stay(bed(med),eDead,dead,UUID.randomUUID(),"2026-03-14T09:00",UUID.randomUUID(),"2026-03-15T09:00","DECEASED");
  diagnosis(eDead,dead,"ICD-10","I21","CONFIRMED","PRIMARY","2026-03-14T10:00");
  confirmed(eDead,dead,"DECEASED","2026-03-15T09:00");
  // a death outside a ward, with no diagnosis at all
  confirmed(eUncoded,uncoded,"DECEASED","2026-03-16T09:00");
  UUID twin1=newborn(mother,"female","2026-03-10T12:00"),twin2=newborn(mother,"male","2026-03-10T12:05"),foundling=newborn(null,null,"2026-03-12T12:00");

  covers(sameAsAggregate(f.scoped(detail),new MortalityArea(),march),"mortality.outpatient_leading_causes","mortality.admission_leading_causes","mortality.death_leading_diagnoses","mortality.deaths",
   "mortality.diagnoses_by_certainty","mortality.deaths_without_primary_diagnosis");
  covers(sameAsAggregate(f.scoped(detail),new MaternityArea(),march),"maternity.newborns_registered","maternity.women_with_newborn_registered");
  covers(sameAsAggregate(f.scoped(detail),new ClinicalQualityArea(),march),"quality.discharged_without_confirmed_outcome","quality.outcome_without_primary_diagnosis","quality.diagnoses_with_local_code",
   "quality.outcomes_awaiting_confirmation_48h","quality.newborn_without_mother_link","quality.registration_sex_not_recorded","quality.registration_no_age_information");

  assertEquals(Set.of(dead,uncoded),patients(rows("mortality.deaths")));
  assertEquals(Set.of(dead),patients(rows("mortality.deaths","category","INPATIENT")));
  assertEquals(Set.of(uncoded),patients(rows("mortality.deaths","category","OTHER")));
  assertEquals(Set.of(dead),patients(rows("mortality.deaths","ageBand","65+")));
  assertEquals(75,rows("mortality.deaths","sex","female").get(0).ageYears());
  // The rank of a ranked table is a position, not a property of a record: it is accepted and ignored.
  assertEquals(Set.of(out),patients(rows("mortality.outpatient_leading_causes","rank","1","code","B54","codeSystem","ICD-10")));
  assertEquals(Set.of(in),patients(rows("mortality.admission_leading_causes","code","J18","codeSystem","ICD-10")));
  assertEquals(Set.of(dead),patients(rows("mortality.death_leading_diagnoses")));
  assertEquals(Set.of(uncoded),patients(rows("mortality.deaths_without_primary_diagnosis")));
  assertEquals(Set.of(twin1,twin2,foundling),patients(rows("maternity.newborns_registered")));
  assertEquals(Set.of(twin2),patients(rows("maternity.newborns_registered","sex","male")));
  var women=rows("maternity.women_with_newborn_registered");
  assertEquals(1,women.size(),"twins are two babies and one woman");
  assertEquals(mother,women.get(0).patientId());
  assertEquals("SYNTHETIC-MOTHER",women.get(0).patientName());
  assertEquals(Set.of(foundling),patients(rows("quality.newborn_without_mother_link")));
  assertEquals(Set.of(uncoded),patients(rows("quality.outcome_without_primary_diagnosis")));
  assertEquals(Set.of(out),patients(rows("quality.diagnoses_with_local_code")));
 }

 // ------------------------------------------------------------------ every source

 @Test void everySourceRunsAsTheRuntimeRoleWithEachOfItsBreakdownKeys()throws Exception{
  assertTrue(StatRecordsSources.all().size()>=60,"the registry lost sources");
  for(var source:StatRecordsSources.all()){
   Map<String,String> by=new LinkedHashMap<>();
   for(String key:source.dims())by.put(key,"synthetic-no-such-value");
   for(String key:source.required())by.putIfAbsent(key,"synthetic-no-such-value");
   try(Connection c=f.scoped(detail).open()){
    try(Statement s=c.createStatement()){s.execute("SET TRANSACTION READ ONLY");}
    var all=StatRecordsQuery.read(c,source,source.required().isEmpty()?Map.of():by,march,null,5);
    assertEquals(0,all.total(),()->source.indicator()+" on an empty facility");
    assertTrue(all.rows().isEmpty());
    assertNull(all.nextCursor());
    assertEquals(0,StatRecordsQuery.read(c,source,by,march,null,5).total(),()->source.indicator()+" with every breakdown key");
    c.rollback();
   }catch(SQLException e){throw new AssertionError("source "+source.indicator()+" "+source.dims()+" failed: "+e.getSQLState()+" "+e.getMessage(),e);}
  }
 }

 @Test void theEmptyAreasAgreeWithTheirAggregatesAtZero()throws Exception{
  for(StatArea area:StatisticsAreas.all())sameAsAggregate(f.scoped(detail),area,march);
 }

 @Test void aCursorThatWasNotIssuedIsRefused()throws Exception{
  var source=StatRecordsSources.find("outpatient.visits_queued",Set.of()).orElseThrow();
  for(String bad:List.of("","@@@","AAAA","MjAyNi0wMy0xMFQwODowMDowMFo")){
   try(Connection c=f.scoped(detail).open()){
    assertThrows(IllegalArgumentException.class,()->StatRecordsQuery.read(c,source,Map.of(),march,bad,5),bad);
    c.rollback();
   }
  }
 }
}
