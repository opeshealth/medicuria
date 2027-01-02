package org.medicuria.statistics;

import java.math.BigDecimal;
import java.sql.*;
import java.time.*;
import java.util.*;
import java.util.regex.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;

/** Hospital statistician areas "mortality", "maternity" and "quality" on a REAL PostgreSQL as the restricted runtime role (row-level security applies). Synthetic data only.
 *  Results are read through the contract JSON (docs/statistics/STATISTICS_CONTRACT.md field order); json() is the single place that depends on how StatResult exposes it. */
final class MortalityAreaPgTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),ward=UUID.randomUUID(),point=UUID.randomUUID(),staff=UUID.randomUUID(),checker=UUID.randomUUID();
 private final ZoneId zone=ZoneId.of("Africa/Douala");
 private final Instant cutoff=Instant.now();
 private final LocalDate to=LocalDate.now(zone),from=to.minusDays(2);
 /** Noon of the middle day of the period: every synthetic event happens then, so no test depends on the time of day it runs. */
 private final Timestamp at=Timestamp.from(from.plusDays(1).atTime(12,0).atZone(zone).toInstant());
 private final StatPeriod period=new StatPeriod(from,to,zone,cutoff);
 private int beds;

 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private void sql(String sql,Object...a)throws SQLException{try(Connection c=admin()){exec(c,sql,a);}}
 private static String hex(){return UUID.randomUUID().toString().replace("-","");}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"S1-"+fac);
   exec(c,"INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at) VALUES(?,?,?,'MED','Synthetic ward','ACTIVE',1,now())",tenant,fac,ward);
   exec(c,"INSERT INTO consultation_points(tenant_id,facility_id,point_id,command_id,code,name_en,name_fr,department,qr_token,created_by,created_at,updated_by,updated_at) VALUES(?,?,?,?,'OPD_ONE','Synthetic point','Point synthétique','',?,?,now(),?,now())",
    tenant,fac,point,UUID.randomUUID(),(hex()+hex()).substring(0,43),staff,staff);
  }
 }
 /** A registered patient; dob null means no age information. */
 private UUID patient(String dob,String sex)throws SQLException{
  UUID p=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);
   exec(c,"INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,date_of_birth,birth_information_status,recorded_at,administrative_sex) VALUES(?,?,?,?::date,?,?,?)",
    tenant,p,fac,dob,dob==null?"UNKNOWN":"KNOWN",at,sex);
  }
  return p;
 }
 private UUID adult()throws SQLException{return patient("1990-02-03","male");}
 private void dx(UUID enc,UUID p,String system,String code,String certainty,String role)throws SQLException{
  sql("INSERT INTO encounter_diagnoses(tenant_id,facility_id,diagnosis_id,command_id,encounter_id,patient_id,code_system,code,display,certainty,diagnosis_role,status,source,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,?,?,'synthetic',?,?,'ACTIVE','CLINICIAN_ENTERED',?,?)",
   tenant,fac,UUID.randomUUID(),UUID.randomUUID(),enc,p,system,code,certainty,role,staff,at);
 }
 /** A bed stay; releaseReason null leaves the patient in the bed. */
 private void bed(UUID enc,UUID p,String releaseReason)throws SQLException{
  UUID bed=UUID.randomUUID();
  try(Connection c=admin()){
   exec(c,"INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,revision,created_at) VALUES(?,?,?,?,?,'IN_SERVICE',1,now())",tenant,fac,bed,ward,"B"+(++beds));
   if(releaseReason==null)exec(c,"INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,?,?,?,?,?,?,?)",tenant,fac,UUID.randomUUID(),UUID.randomUUID(),bed,enc,p,at,staff);
   else exec(c,"INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by,release_command_id,released_at,released_by,release_reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
    tenant,fac,UUID.randomUUID(),UUID.randomUUID(),bed,enc,p,at,staff,UUID.randomUUID(),at,staff,releaseReason);
  }
 }
 private void confirmed(UUID enc,UUID p,String outcome)throws SQLException{
  sql("INSERT INTO encounter_outcomes(tenant_id,facility_id,outcome_id,encounter_id,patient_id,outcome,reason,status,propose_command_id,proposed_by,proposed_at,confirm_command_id,confirmed_by,confirmed_at) VALUES(?,?,?,?,?,?,'synthetic','CONFIRMED',?,?,?,?,?,?)",
   tenant,fac,UUID.randomUUID(),enc,p,outcome,UUID.randomUUID(),staff,at,UUID.randomUUID(),checker,at);
 }
 /** A death signed by a doctor (V518). */
 private void signed(UUID enc,UUID p)throws SQLException{
  sql("INSERT INTO death_confirmations(tenant_id,facility_id,confirmation_id,command_id,patient_id,encounter_id,confirmed_by,confirmed_at,identity_confirmed,examined_by_confirmer,no_signs_of_life,cause_direct,manner_code,witness_name,content_digest) VALUES(?,?,?,?,?,?,?,?,true,true,true,'synthetic','NATURAL','Synthetic Witness','synthetic')",
   tenant,fac,UUID.randomUUID(),UUID.randomUUID(),p,enc,staff,at);
 }
 private void proposed(UUID enc,UUID p,Instant when)throws SQLException{
  sql("INSERT INTO encounter_outcomes(tenant_id,facility_id,outcome_id,encounter_id,patient_id,outcome,reason,status,propose_command_id,proposed_by,proposed_at) VALUES(?,?,?,?,?,'DISCHARGED','synthetic','PROPOSED',?,?,?)",
   tenant,fac,UUID.randomUUID(),enc,p,UUID.randomUUID(),staff,Timestamp.from(when));
 }
 /** A completed queue entry (completed, so the one-live-entry-per-point index allows a second one). */
 private void queued(UUID enc,UUID p)throws SQLException{
  sql("INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,state,encounter_id,queued_at,ended_at,created_by,updated_by,updated_at) VALUES(?,?,?,?,?,'REGISTRATION','COMPLETED',?,?,?,?,?,?)",
   tenant,fac,UUID.randomUUID(),p,point,enc,at,at,staff,staff,at);
 }
 private UUID newborn(UUID mother,String sex)throws SQLException{
  UUID baby=patient(from.plusDays(1).toString(),sex);
  sql("INSERT INTO patient_provisional_reasons(tenant_id,facility_id,patient_id,reason,mother_patient_id,recorded_by,recorded_at) VALUES(?,?,?,'NEWBORN',?,?,?)",tenant,fac,baby,mother,staff,at);
  return baby;
 }

 /** Runs an area as the restricted runtime role bound to this tenant and facility and returns the contract JSON with all whitespace removed. */
 private String run(StatArea area)throws Exception{
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,new TrustedAccessContext(tenant,fac,UUID.randomUUID(),Set.of("statistics:read"),Set.of()));
   StatResult r=area.compute(c,period);c.rollback();return json(r).replaceAll("\\s+","");
  }
 }
 private static String json(StatResult r){return r.toJson();}
 private record Row(String value,String numerator,String denominator,String status){}
 private static final Pattern ROW=Pattern.compile("\\{\"indicator\":\"([^\"]+)\",\"breakdown\":\\{([^}]*)\\},\"value\":(null|\"[^\"]*\"),\"numerator\":(null|\"[^\"]*\"),\"denominator\":(null|\"[^\"]*\"),\"status\":\"([A-Z_]+)\"\\}");
 private static String unquote(String s){return "null".equals(s)?null:s.substring(1,s.length()-1);}
 private static String id(String indicator,String...kv){List<String> d=new ArrayList<>();for(int i=0;i<kv.length;i+=2)d.add("\""+kv[i]+"\":\""+kv[i+1]+"\"");Collections.sort(d);return indicator+"|"+String.join(",",d);}
 private static Map<String,Row> rows(String json){
  Map<String,Row> out=new HashMap<>();Matcher m=ROW.matcher(json);
  while(m.find()){List<String> d=new ArrayList<>(m.group(2).isEmpty()?List.of():List.of(m.group(2).split(",")));Collections.sort(d);
   assertNull(out.put(m.group(1)+"|"+String.join(",",d),new Row(unquote(m.group(3)),unquote(m.group(4)),unquote(m.group(5)),m.group(6))),"one row per indicator and breakdown");}
  assertFalse(out.isEmpty(),"no rows could be read from the contract JSON");return out;
 }
 private static void value(Map<String,Row> rows,long expected,String indicator,String...kv){
  Row r=rows.get(id(indicator,kv));assertNotNull(r,"missing row "+id(indicator,kv));assertEquals("OBSERVED",r.status());assertEquals(0,new BigDecimal(r.value()).compareTo(BigDecimal.valueOf(expected)),id(indicator,kv)+" = "+r.value());
 }
 private static long quality(String json,String key){
  Matcher m=Pattern.compile("\\{\"key\":\""+Pattern.quote(key)+"\",\"en\":\"[^\"]*\",\"fr\":\"[^\"]*\",\"count\":\"?(\\d+)\"?\\}").matcher(json);assertTrue(m.find(),"missing quality entry "+key);return Long.parseLong(m.group(1));
 }

 @Test void rankedTablesAreSeparateAndADeathIsCountedOnce()throws Exception{
  ready();fixtures();
  UUID o1=UUID.randomUUID(),o2=UUID.randomUUID(),o3=UUID.randomUUID(),i1=UUID.randomUUID(),i2=UUID.randomUUID();
  UUID p1=adult(),p2=adult(),p3=adult(),p4=adult(),dead=patient("1950-01-01","female");
  queued(o1,p1);dx(o1,p1,"ICD-10","A09","CONFIRMED","PRIMARY");
  queued(o2,p2);dx(o2,p2,"ICD-10","A09","PROVISIONAL","PRIMARY");
  queued(o3,p3);dx(o3,p3,"ICD-10","B50.9","SUSPECTED","PRIMARY");
  queued(i1,p4);bed(i1,p4,"DISCHARGED");dx(i1,p4,"ICD-10","J18.9","CONFIRMED","PRIMARY");confirmed(i1,p4,"DISCHARGED");
  bed(i2,dead,"DECEASED");dx(i2,dead,"ICD-10","A41.9","CONFIRMED","PRIMARY");dx(i2,dead,"ICD-10","I10","CONFIRMED","SECONDARY");confirmed(i2,dead,"DECEASED");
  String json=run(new MortalityArea());var rows=rows(json);

  value(rows,3,"mortality.outpatient_leading_causes");
  value(rows,2,"mortality.outpatient_leading_causes","rank","1","code","A09","codeSystem","ICD-10");
  value(rows,1,"mortality.outpatient_leading_causes","rank","2","code","B50.9","codeSystem","ICD-10");
  Row share=rows.get(id("mortality.outpatient_leading_causes_share","rank","1","code","A09","codeSystem","ICD-10"));
  assertNotNull(share);assertEquals(0,new BigDecimal(share.numerator()).compareTo(BigDecimal.valueOf(2)));assertEquals(0,new BigDecimal(share.denominator()).compareTo(BigDecimal.valueOf(3)));
  assertNull(rows.get(id("mortality.outpatient_leading_causes","rank","3","code","J18.9","codeSystem","ICD-10")),"an admitted encounter is not an outpatient consultation, even with a queue entry");

  value(rows,2,"mortality.admission_leading_causes");
  value(rows,1,"mortality.admission_leading_causes","rank","1","code","A41.9","codeSystem","ICD-10");
  value(rows,1,"mortality.admission_leading_causes","rank","2","code","J18.9","codeSystem","ICD-10");

  value(rows,1,"mortality.death_leading_diagnoses");
  value(rows,1,"mortality.death_leading_diagnoses","rank","1","code","A41.9","codeSystem","ICD-10");
  assertNull(rows.get(id("mortality.death_leading_diagnoses","rank","2","code","I10","codeSystem","ICD-10")),"a secondary diagnosis does not count the death a second time");

  value(rows,1,"mortality.deaths");
  value(rows,1,"mortality.deaths","category","INPATIENT");value(rows,0,"mortality.deaths","category","OTHER");
  value(rows,1,"mortality.deaths","ageBand","65+");value(rows,0,"mortality.deaths","ageBand","25-49");
  value(rows,1,"mortality.deaths","sex","female");value(rows,0,"mortality.deaths","sex","male");
  assertEquals(0L,quality(json,"mortality.deaths_sex_not_recorded"));

  value(rows,4,"mortality.diagnoses_by_certainty","status","CONFIRMED");value(rows,1,"mortality.diagnoses_by_certainty","status","PROVISIONAL");
  value(rows,1,"mortality.diagnoses_by_certainty","status","SUSPECTED");value(rows,6,"mortality.diagnoses_by_certainty");

  Row rate=rows.get(id("mortality.institutional_death_rate"));assertNotNull(rate);assertEquals("OBSERVED",rate.status());
  assertEquals(0,new BigDecimal(rate.numerator()).compareTo(BigDecimal.ONE));assertEquals(0,new BigDecimal(rate.denominator()).compareTo(BigDecimal.valueOf(2)));
  assertEquals(0,new BigDecimal(rate.value()).compareTo(BigDecimal.valueOf(50)));

  // The death in a bed is under the ward of its last bed; every diagnosis of the period was coded in ICD-10.
  value(rows,1,"mortality.deaths","ward","MED");
  value(rows,1,"mortality.deaths_by_place_age_and_sex");value(rows,1,"mortality.deaths_by_place_age_and_sex","ward","MED","ageBand","65+");
  value(rows,1,"mortality.deaths_by_place_age_and_sex","ward","MED","ageBand","65+","sex","female");assertEquals(0L,quality(json,"mortality.deaths_by_place_age_and_sex_sex_not_recorded"));
  value(rows,1,"mortality.deaths_by_time_since_admission");value(rows,1,"mortality.deaths_by_time_since_admission","category","UNDER_24H");value(rows,0,"mortality.deaths_by_time_since_admission","category","48H_OR_MORE");
  value(rows,1,"mortality.deaths_by_time_since_admission","ward","MED","category","UNDER_24H");value(rows,0,"mortality.deaths_by_coded_cause");
  Row wardRate=rows.get(id("mortality.institutional_death_rate","ward","MED"));assertNotNull(wardRate);
  assertEquals(0,new BigDecimal(wardRate.numerator()).compareTo(BigDecimal.ONE));assertEquals(0,new BigDecimal(wardRate.denominator()).compareTo(BigDecimal.valueOf(2)));
  value(rows,6,"mortality.diagnoses_by_classification");value(rows,6,"mortality.diagnoses_by_classification","codeSystem","ICD-10");
  value(rows,0,"mortality.deaths_on_emergency_visits");

  assertEquals(0L,quality(json,"mortality.deaths_without_primary_diagnosis"));
  for(String k:List.of("certified_underlying_cause_of_death","classification_version"))assertEquals("NO_SOURCE_FIELD",gap(json,"mortality."+k),k);
  assertEquals("NEEDS_HOSPITAL_DEFINITION",gap(json,"mortality.leading_causes_by_service"));
  for(UUID secret:List.of(o1,i2,p1,dead,tenant))assertFalse(json.contains(secret.toString()),"aggregates only: no identifier leaves the service");
 }

 /** The reason of a not-captured entry, or null when the key is not listed as not captured (an indicator of the same key does not count). */
 private static String gap(String json,String key){
  Matcher m=Pattern.compile("\\{\"key\":\""+Pattern.quote(key)+"\",\"en\":\"[^\"]*\",\"fr\":\"[^\"]*\",\"reason\":\"([A-Z_]+)\"\\}").matcher(json);return m.find()?m.group(1):null;
 }
 /** An emergency visit at the consultation point, completed, linked to the encounter. */
 private void emergency(UUID enc,UUID p)throws SQLException{
  sql("INSERT INTO consultation_queue_entries(tenant_id,facility_id,entry_id,patient_id,point_id,source,state,encounter_id,emergency,queued_at,ended_at,created_by,updated_by,updated_at) VALUES(?,?,?,?,?,'TRIAGE','COMPLETED',?,true,?,?,?,?,?)",
   tenant,fac,UUID.randomUUID(),p,point,enc,at,at,staff,staff,at);
 }
 /** A person registered with this date of birth who died, on an encounter of their own. */
 private UUID deadAt(String dob,String sex)throws SQLException{UUID p=patient(dob,sex);confirmed(UUID.randomUUID(),p,"DECEASED");return p;}

 @Test void aSignedDeathCountsOnceAndASecondSignatureIsRefused()throws Exception{
  ready();fixtures();
  UUID onlySigned=adult(),both=adult(),v1=UUID.randomUUID(),v2=UUID.randomUUID();
  queued(v1,onlySigned);signed(v1,onlySigned);
  bed(v2,both,"DECEASED");confirmed(v2,both,"DECEASED");signed(v2,both);
  var rows=rows(run(new MortalityArea()));
  value(rows,2,"mortality.deaths");value(rows,1,"mortality.deaths","category","INPATIENT");value(rows,1,"mortality.deaths","category","OTHER");
  assertTrue(assertThrows(SQLException.class,()->signed(UUID.randomUUID(),onlySigned)).getMessage().contains("death_already_recorded"));
  // V1330: nothing written after the signature yet, then one of the two declared and coded.
  value(rows,2,"mortality.deaths_pending_cause_coding");value(rows,0,"mortality.deaths_declared_to_civil_registry","status","DECLARED");value(rows,2,"mortality.deaths_declared_to_civil_registry","status","NOT_DECLARED");
  sql("INSERT INTO death_civil_registrations(tenant_id,facility_id,confirmation_id,revision,command_id,declared_on,code_underlying,recorded_by,recorded_at) SELECT tenant_id,facility_id,confirmation_id,1,gen_random_uuid(),(confirmed_at AT TIME ZONE 'UTC')::date,'J18.9',confirmed_by,now() FROM death_confirmations WHERE encounter_id=?",v1);
  rows=rows(run(new MortalityArea()));
  value(rows,1,"mortality.deaths_pending_cause_coding");value(rows,1,"mortality.deaths_declared_to_civil_registry","status","DECLARED");
  value(rows,1,"mortality.deaths_by_coded_cause");value(rows,2,"mortality.deaths_by_place_age_and_sex");
  value(rows,1,"mortality.deaths_by_place_age_and_sex","category","OTHER","ageBand","25-49","sex","male");
 }
 @Test void aDeathOnAnEmergencyVisitIsCountedOnlyWhenThePatientWasNeverAdmitted()throws Exception{
  ready();fixtures();
  UUID e1=UUID.randomUUID(),e2=UUID.randomUUID(),e3=UUID.randomUUID(),p1=adult(),p2=adult(),p3=adult();
  emergency(e1,p1);confirmed(e1,p1,"DECEASED");
  emergency(e2,p2);bed(e2,p2,"DECEASED");confirmed(e2,p2,"DECEASED");
  queued(e3,p3);confirmed(e3,p3,"DECEASED");
  String json=run(new MortalityArea());var rows=rows(json);
  value(rows,1,"mortality.deaths_on_emergency_visits");
  value(rows,3,"mortality.deaths");value(rows,1,"mortality.deaths","category","INPATIENT");value(rows,2,"mortality.deaths","category","OTHER");
  value(rows,1,"mortality.deaths","ward","MED");
  for(UUID secret:List.of(e1,e2,e3,p1,p2,p3))assertFalse(json.contains(secret.toString()));
 }

 @Test void neonatalDeathsDeliveryCodesAndObstetricDeathsAreCountedFromRecordsThatExist()throws Exception{
  ready();fixtures();
  LocalDate day=from.plusDays(1);
  // Women: W1 delivered (O80) and died; W2 delivered by caesarean (O82.0, with O80 as a secondary code); W3's delivery code was ruled out;
  // W4's code is in another classification; F5 died with no obstetric code.
  UUID w1=patient("1996-05-06","female"),w2=patient("1994-01-01","female"),w3=patient("1999-01-01","female"),w4=patient("1998-01-01","female"),f5=patient("1980-01-01","female");
  UUID m1=UUID.randomUUID(),m2=UUID.randomUUID(),m3=UUID.randomUUID(),m4=UUID.randomUUID(),m5=UUID.randomUUID();
  dx(m1,w1,"ICD-10","O80","CONFIRMED","PRIMARY");confirmed(m1,w1,"DECEASED");
  dx(m2,w2,"ICD-10","O82.0","CONFIRMED","PRIMARY");dx(m2,w2,"ICD-10","O80","CONFIRMED","SECONDARY");
  dx(m3,w3,"ICD-10","O81","RULED_OUT","PRIMARY");
  dx(m4,w4,"ICD-11","O83","CONFIRMED","PRIMARY");
  dx(m5,f5,"ICD-10","A41.9","CONFIRMED","PRIMARY");confirmed(m5,f5,"DECEASED");
  // Deaths of babies aged 0, 10 and 29 days, and of a person with no date of birth.
  UUID b1=deadAt(day.toString(),"female"),b2=deadAt(day.minusDays(10).toString(),"male"),b3=deadAt(day.minusDays(29).toString(),"male"),nd=deadAt(null,null);

  String json=run(new MaternityArea());var rows=rows(json);
  value(rows,2,"maternity.neonatal_deaths");
  value(rows,1,"maternity.neonatal_deaths","category","0-6d");value(rows,1,"maternity.neonatal_deaths","category","7-28d");
  assertEquals(1L,quality(json,"maternity.deaths_without_date_of_birth"),"a death with no date of birth is never guessed to be neonatal or not");

  value(rows,2,"maternity.encounters_with_delivery_diagnosis");
  value(rows,2,"maternity.encounters_with_delivery_diagnosis","code","O80","codeSystem","ICD-10");
  value(rows,1,"maternity.encounters_with_delivery_diagnosis","code","O82","codeSystem","ICD-10");
  for(String none:List.of("O81","O83","O84"))value(rows,0,"maternity.encounters_with_delivery_diagnosis","code",none,"codeSystem","ICD-10");

  value(rows,1,"maternity.deaths_with_obstetric_diagnosis");
  assertNull(gap(json,"maternity.neonatal_deaths"));assertEquals("NO_SOURCE_FIELD",gap(json,"maternity.maternal_deaths"),"a coded obstetric death is not a certified maternal death");
  for(UUID secret:List.of(w1,w2,m1,m2,b1,b2,b3,nd))assertFalse(json.contains(secret.toString()));

  // With no code list the coded figures are not applicable, which is not a zero.
  var none=rows(run(new MaternityArea(new StatisticsAreas.Settings("CALENDAR_YEAR",24,24,48,"ICD-10",List.of(),List.of()))));
  for(String k:List.of("maternity.encounters_with_delivery_diagnosis","maternity.deaths_with_obstetric_diagnosis")){
   Row r=none.get(id(k));assertNotNull(r,k);assertEquals("NOT_APPLICABLE",r.status(),k);assertNull(r.value(),k);
  }
  // The classification is the facility's: read as ICD-11, only W4's code counts.
  var icd11=rows(run(new MaternityArea(new StatisticsAreas.Settings("CALENDAR_YEAR",24,24,48,"ICD-11",List.of("O83"),List.of("O")))));
  value(icd11,1,"maternity.encounters_with_delivery_diagnosis");value(icd11,1,"maternity.encounters_with_delivery_diagnosis","code","O83","codeSystem","ICD-11");
  value(icd11,0,"maternity.deaths_with_obstetric_diagnosis");
 }

 @Test void theDeathRateIsUndefinedWhenNoInpatientLeft()throws Exception{
  ready();fixtures();
  UUID enc=UUID.randomUUID(),p=adult();queued(enc,p);dx(enc,p,"ICD-10","A09","CONFIRMED","PRIMARY");confirmed(enc,p,"DISCHARGED");
  var rows=rows(run(new MortalityArea()));
  Row rate=rows.get(id("mortality.institutional_death_rate"));assertNotNull(rate);
  assertEquals("UNDEFINED",rate.status());assertNull(rate.value());
  assertEquals(0,new BigDecimal(rate.numerator()).signum());assertEquals(0,new BigDecimal(rate.denominator()).signum(),"an outpatient discharge is not an inpatient exit");
  value(rows,0,"mortality.deaths");value(rows,0,"mortality.admission_leading_causes");value(rows,0,"mortality.death_leading_diagnoses");
 }

 @Test void aTwinDeliveryIsOneWomanAndTwoBabies()throws Exception{
  ready();fixtures();
  UUID mother=patient("1996-05-06","female");newborn(mother,"female");newborn(mother,"male");newborn(null,null);
  String json=run(new MaternityArea());var rows=rows(json);
  value(rows,3,"maternity.newborns_registered");
  value(rows,1,"maternity.women_with_newborn_registered");
  value(rows,1,"maternity.newborns_registered","sex","female");value(rows,1,"maternity.newborns_registered","sex","male");
  // Two sexes only: the foundling with no recorded sex is in no sex row; it is the "sex not recorded" figure, so 1 + 1 + 1 = 3.
  assertNull(rows.get(id("maternity.newborns_registered","sex","unknown")));assertNull(rows.get(id("maternity.newborns_registered","sex","other")));
  assertEquals(1L,quality(json,"maternity.newborns_registered_sex_not_recorded"));
  for(String k:List.of("family_planning","maternal_complications","neonatal_outcomes",
    "maternal_deaths","child_growth_monitoring","civil_registration_declarations"))assertEquals("NO_SOURCE_FIELD",gap(json,"maternity."+k),k);
  // Neonatal deaths are counted from the death and the registered date of birth: an indicator, no longer a gap.
  // The labour ward register is read; with nothing recorded it says zero, not "no source".
  for(String k:List.of("deliveries_by_mode","live_births_and_stillbirths","birth_weight_groups","antenatal_contacts_by_number","postnatal_contacts")){assertNull(gap(json,"maternity."+k),k);value(rows,0,"maternity."+k);}
  assertNull(gap(json,"maternity.neonatal_deaths"));value(rows,0,"maternity.neonatal_deaths");
  assertFalse(json.contains(mother.toString()));
  assertEquals(1L,quality(run(new ClinicalQualityArea()),"quality.newborn_without_mother_link"));
 }

 @Test void recordsNeedingAttentionAreCountedWithoutIdentifiers()throws Exception{
  ready();fixtures();
  UUID noOutcome=UUID.randomUUID(),uncoded=UUID.randomUUID(),local=UUID.randomUUID(),stale=UUID.randomUUID(),fresh=UUID.randomUUID(),twice=UUID.randomUUID();
  UUID p1=adult(),p2=adult(),p3=adult(),p4=adult(),p5=adult(),p6=adult();patient(null,null);
  bed(noOutcome,p1,"DISCHARGED");dx(noOutcome,p1,"ICD-10","J18.9","CONFIRMED","PRIMARY");
  confirmed(uncoded,p2,"DISCHARGED");
  dx(local,p3,"LOCAL","FEVER1","PROVISIONAL","PRIMARY");
  proposed(stale,p4,cutoff.minus(Duration.ofHours(72)));proposed(fresh,p5,cutoff.minus(Duration.ofHours(1)));
  queued(twice,p6);queued(twice,p6);
  String json=run(new ClinicalQualityArea());var rows=rows(json);
  for(String k:List.of("discharged_without_confirmed_outcome","outcome_without_primary_diagnosis","diagnoses_with_local_code","outcomes_awaiting_confirmation_48h","possible_duplicate_queue_entries",
    "registration_sex_not_recorded","registration_no_age_information")){
   assertEquals(1L,quality(json,"quality."+k),k);value(rows,1,"quality."+k);
  }
  assertEquals(0L,quality(json,"quality.newborn_without_mother_link"));
  for(UUID secret:List.of(noOutcome,uncoded,p1,p6))assertFalse(json.contains(secret.toString()));
 }

 /** Setting statistics.outcomeLateHours: 48 hours until the hospital chooses; the list of records follows the same hours as the figure. */
 @Test void theHospitalSaysAfterHowManyHoursAnOutcomeWaitsTooLong()throws Exception{
  ready();fixtures();String key="quality.outcomes_awaiting_confirmation_48h";
  proposed(UUID.randomUUID(),adult(),cutoff.minus(Duration.ofHours(72)));proposed(UUID.randomUUID(),adult(),cutoff.minus(Duration.ofHours(120)));
  assertEquals(2L,quality(run(new ClinicalQualityArea()),key));
  UUID other=UUID.randomUUID();sql("INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,other,"S3-"+other);
  String choice="INSERT INTO consultation_arrival_settings(tenant_id,facility_id,version,command_id,reason_code,changed_by,changed_at,options) VALUES(?,?,1,?,'HOSPITAL_POLICY',?,now(),?::jsonb)";
  sql(choice,tenant,other,UUID.randomUUID(),staff,"{\"outcomeLateHours\":200}");
  assertEquals(2L,quality(run(new ClinicalQualityArea()),key),"the choice of another facility changes nothing here");
  sql(choice,tenant,fac,UUID.randomUUID(),staff,"{\"outcomeLateHours\":96}");
  assertEquals(1L,quality(run(new ClinicalQualityArea()),key));
  var detail=new TrustedAccessContext(tenant,fac,UUID.randomUUID(),Set.of("statistics:detail"),Set.of());
  assertTrue(StatRecordsPgTest.sameAsAggregate(()->{Connection c=runtime();c.setAutoCommit(false);ScopedDbTransaction.bind(c,detail);return c;},new ClinicalQualityArea(),period).contains(key));
 }

 @Test void anotherFacilitySeesNothing()throws Exception{
  ready();fixtures();
  UUID enc=UUID.randomUUID(),dead=patient("1950-01-01","female");bed(enc,dead,"DECEASED");dx(enc,dead,"ICD-10","A41.9","CONFIRMED","PRIMARY");confirmed(enc,dead,"DECEASED");
  UUID other=UUID.randomUUID();sql("INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,other,"S2-"+other);
  try(Connection c=runtime()){
   c.setAutoCommit(false);ScopedDbTransaction.bind(c,new TrustedAccessContext(tenant,other,UUID.randomUUID(),Set.of("statistics:read"),Set.of()));
   var rows=rows(json(new MortalityArea().compute(c,period)).replaceAll("\\s+",""));c.rollback();
   value(rows,0,"mortality.deaths");value(rows,0,"mortality.death_leading_diagnoses");
  }
 }
 private void emergency(UUID p,UUID caseId,String kind,String code,Timestamp when)throws SQLException{
  sql("INSERT INTO emergency_case_events(tenant_id,facility_id,event_id,command_id,case_id,patient_id,kind,code,content_digest,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
   tenant,fac,UUID.randomUUID(),UUID.randomUUID(),caseId,p,kind,code,hex()+hex(),"OUTCOME_CONFIRMED".equals(kind)?checker:staff,when);
 }
 /** Confirmed in the emergency department only: counted. With the signed form as well: once. Replaced by another outcome or corrected: not. Brought in dead: its own figure. */
 @Test void deathsConfirmedInTheEmergencyDepartmentAreCounted()throws Exception{
  ready();fixtures();Timestamp before=Timestamp.from(at.toInstant().minusSeconds(600)),after=Timestamp.from(at.toInstant().plusSeconds(600));
  UUID only=adult(),both=adult(),replaced=adult(),corrected=adult(),arrived=adult(),replacedCase=UUID.randomUUID();
  for(UUID p:List.of(only,both,corrected)){UUID k=UUID.randomUUID();emergency(p,k,"OUTCOME","DECEASED",before);emergency(p,k,"OUTCOME_CONFIRMED","DECEASED",at);}
  signed(UUID.randomUUID(),both);
  emergency(replaced,replacedCase,"OUTCOME","DECEASED",before);emergency(replaced,replacedCase,"OUTCOME_CONFIRMED","DECEASED",at);emergency(replaced,replacedCase,"OUTCOME","ADMITTED",after);
  UUID k=UUID.randomUUID();emergency(arrived,k,"OUTCOME","DEAD_ON_ARRIVAL",before);emergency(arrived,k,"OUTCOME_CONFIRMED","DEAD_ON_ARRIVAL",at);
  try(Connection c=admin()){
   // Written as the registry writes it: the mark, then its correction after the death.
   exec(c,"INSERT INTO patient_death_marks(tenant_id,facility_id,patient_id,revision,state,source,source_id,reason,occurred_at,recorded_by,recorded_at)"
     +" SELECT tenant_id,facility_id,patient_id,max(revision)+1,'CORRECTED','RECORDS',?::uuid,'Wrong person',?::timestamptz,?::uuid,?::timestamptz FROM patient_death_marks WHERE tenant_id=? AND patient_id=? GROUP BY tenant_id,facility_id,patient_id",UUID.randomUUID(),after,staff,after,tenant,corrected);
  }
  try(Connection c=admin();PreparedStatement s=c.prepareStatement("SELECT (SELECT count(*) FROM "+MortalityArea.DEATHS+" x WHERE facility_id=?),(SELECT count(*) FROM "+MortalityArea.BROUGHT_IN_DEAD+" x WHERE facility_id=?)")){
   s.setObject(1,fac);s.setObject(2,fac);
   try(ResultSet r=s.executeQuery()){r.next();assertEquals(2,r.getLong(1),"the outcome alone, and outcome plus form once");assertEquals(1,r.getLong(2));}
  }
 }
}
