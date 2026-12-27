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

/** Hospital statistician area "inpatient" (InpatientArea, V454 + R454) on a REAL PostgreSQL as the restricted runtime role (row-level security applies), inside a
 *  READ ONLY transaction. Synthetic data only. The schema, V454 and R454 are applied by the CI job that runs every V and R file before the tests, like the other
 *  PostgreSQL tests of this service. Every stay is placed in March 2026 so no figure depends on the day the test runs. */
final class InpatientAreaPgTest {
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));}
 private static String env(String k){return System.getenv(k);}
 private static Connection admin()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL"),env("MEDICURIA_CC_TEST_ADMIN_USER"),env("MEDICURIA_CC_TEST_ADMIN_PASSWORD"));}
 private static Connection runtime()throws SQLException{return DriverManager.getConnection(env("MEDICURIA_CC_TEST_JDBC_URL"),env("MEDICURIA_CC_TEST_DB_USER"),env("MEDICURIA_CC_TEST_DB_PASSWORD"));}
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID(),fac2=UUID.randomUUID(),staff=UUID.randomUUID(),checker=UUID.randomUUID();
 private final ZoneId zone=ZoneId.of("Africa/Douala");
 /** 30 days: 1 to 30 March 2026, read long after the period ended. */
 private final StatPeriod period=new StatPeriod(LocalDate.of(2026,3,1),LocalDate.of(2026,3,30),zone,Instant.now());
 private final List<UUID> identifiers=new ArrayList<>();

 private Timestamp at(String local){return Timestamp.from(LocalDateTime.parse(local).atZone(zone).toInstant());}
 private void exec(Connection c,String sql,Object...a)throws SQLException{try(PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);s.executeUpdate();}}
 private void sql(String sql,Object...a)throws SQLException{try(Connection c=admin()){exec(c,sql,a);}}
 private long count(String sql,Object...a)throws SQLException{try(Connection c=admin();PreparedStatement s=c.prepareStatement(sql)){for(int i=0;i<a.length;i++)s.setObject(i+1,a[i]);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}}}
 private UUID id(){UUID u=UUID.randomUUID();identifiers.add(u);return u;}
 private void fixtures()throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   for(UUID f:List.of(fac,fac2))exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,f,"IP-"+f);
  }
 }
 private UUID ward(String code)throws SQLException{
  UUID w=id();sql("INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at) VALUES(?,?,?,?,'Synthetic ward','ACTIVE',1,?)",tenant,fac,w,code,at("2026-02-01T00:00"));return w;
 }
 /** A bed that exists (and, through the V454 trigger, is in service) from the given local time. */
 private UUID bed(UUID ward,String code,String created)throws SQLException{
  UUID b=id();sql("INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,revision,created_at) VALUES(?,?,?,?,?,'IN_SERVICE',1,?)",tenant,fac,b,ward,code,at(created));return b;
 }
 private UUID bed(UUID ward,String code)throws SQLException{return bed(ward,code,"2026-02-01T00:00");}
 private UUID patient()throws SQLException{
  UUID p=id();sql("INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);return p;
 }
 /** One bed stay written straight into the ledger. released null leaves the patient in the bed. A move is two stays that share releaseCommand / command. */
 private void stay(UUID bed,UUID enc,UUID p,UUID command,String assigned,UUID releaseCommand,String released,String reason)throws SQLException{
  if(released==null)sql("INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by) VALUES(?,?,?,?,?,?,?,?,?)",
   tenant,fac,UUID.randomUUID(),command,bed,enc,p,at(assigned),staff);
  else sql("INSERT INTO bed_assignments(tenant_id,facility_id,assignment_id,command_id,bed_id,encounter_id,patient_id,assigned_at,assigned_by,release_command_id,released_at,released_by,release_reason) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)",
   tenant,fac,UUID.randomUUID(),command,bed,enc,p,at(assigned),staff,releaseCommand,at(released),staff,reason);
 }
 private void confirmed(UUID enc,UUID p,String outcome,String when)throws SQLException{
  sql("INSERT INTO encounter_outcomes(tenant_id,facility_id,outcome_id,encounter_id,patient_id,outcome,reason,status,propose_command_id,proposed_by,proposed_at,confirm_command_id,confirmed_by,confirmed_at) VALUES(?,?,?,?,?,?,'synthetic','CONFIRMED',?,?,?,?,?,?)",
   tenant,fac,UUID.randomUUID(),enc,p,outcome,UUID.randomUUID(),staff,at(when),UUID.randomUUID(),checker,at(when));
 }
 /** A backdated service change, written as the DBA: the trigger itself stamps changes with the current time, which a test cannot place inside March. */
 private void service(UUID bed,UUID ward,String status,String from)throws SQLException{
  sql("INSERT INTO ward_bed_service_history(tenant_id,facility_id,bed_id,ward_id,status,effective_from) VALUES(?,?,?,?,?,?)",tenant,fac,bed,ward,status,at(from));
 }
 private Connection scoped(UUID facility)throws SQLException{
  Connection c=runtime();c.setAutoCommit(false);
  ScopedDbTransaction.bind(c,new TrustedAccessContext(tenant,facility,UUID.randomUUID(),Set.of("statistics:read"),Set.of()));return c;
 }
 /** Runs the area as the restricted runtime role bound to this tenant and the given facility, read only, and returns the contract JSON without whitespace. */
 private String run(UUID facility)throws Exception{return run(facility,new InpatientArea());}
 private String run(UUID facility,InpatientArea area)throws Exception{
  try(Connection c=scoped(facility)){
   try(Statement s=c.createStatement()){s.execute("SET TRANSACTION READ ONLY");}
   StatResult r=area.compute(c,period);c.rollback();
   String json=r.toJson().replaceAll("\\s+","");
   for(UUID u:identifiers)assertFalse(json.contains(u.toString()),"no ward, bed, patient or encounter identifier leaves the area");
   return json;
  }
 }
 private record Row(String value,String numerator,String denominator,String status){}
 private static final Pattern ROW=Pattern.compile("\\{\"indicator\":\"([^\"]+)\",\"breakdown\":\\{([^}]*)\\},\"value\":(null|\"[^\"]*\"),\"numerator\":(null|\"[^\"]*\"),\"denominator\":(null|\"[^\"]*\"),\"status\":\"([A-Z_]+)\"\\}");
 private static String unquote(String s){return "null".equals(s)?null:s.substring(1,s.length()-1);}
 private static String key(String indicator,String...kv){List<String> d=new ArrayList<>();for(int i=0;i<kv.length;i+=2)d.add("\""+kv[i]+"\":\""+kv[i+1]+"\"");Collections.sort(d);return indicator+"|"+String.join(",",d);}
 private static Map<String,Row> rows(String json){
  Map<String,Row> out=new HashMap<>();Matcher m=ROW.matcher(json);
  while(m.find()){List<String> d=new ArrayList<>(m.group(2).isEmpty()?List.of():List.of(m.group(2).split(",")));Collections.sort(d);
   assertNull(out.put(m.group(1)+"|"+String.join(",",d),new Row(unquote(m.group(3)),unquote(m.group(4)),unquote(m.group(5)),m.group(6))),"one row per indicator and breakdown");}
  assertFalse(out.isEmpty(),"no rows could be read from the contract JSON");return out;
 }
 private static Row row(Map<String,Row> rows,String indicator,String...kv){Row r=rows.get(key(indicator,kv));assertNotNull(r,"missing row "+key(indicator,kv));return r;}
 private static BigDecimal number(Map<String,Row> rows,String indicator,String...kv){Row r=row(rows,indicator,kv);assertEquals("OBSERVED",r.status(),key(indicator,kv));return new BigDecimal(r.value());}
 private static void value(Map<String,Row> rows,String expected,String indicator,String...kv){
  BigDecimal v=number(rows,indicator,kv);assertEquals(0,v.compareTo(new BigDecimal(expected)),key(indicator,kv)+" = "+v+", expected "+expected);
 }
 /** opening + admissions + transfers in - transfers out - exits = closing, for the facility (no arguments) or one ward. */
 private static void balances(Map<String,Row> rows,String...kv){
  BigDecimal closing=number(rows,"inpatient.opening_census",kv).add(number(rows,"inpatient.admissions",kv)).add(number(rows,"inpatient.transfers_in",kv))
   .subtract(number(rows,"inpatient.transfers_out",kv)).subtract(number(rows,"inpatient.exits",kv));
  assertEquals(0,closing.compareTo(number(rows,"inpatient.closing_census",kv)),"the census balances for "+Arrays.toString(kv));
 }
 private static long quality(String json,String key){
  Matcher m=Pattern.compile("\\{\"key\":\""+Pattern.quote(key)+"\",\"en\":\"[^\"]*\",\"fr\":\"[^\"]*\",\"count\":(\\d+)\\}").matcher(json);
  assertTrue(m.find(),"missing quality entry "+key);return Long.parseLong(m.group(1));
 }

 @Test void aPatientAdmittedToMedThenTransferredToSurgIsOneAdmissionOneTransferAndTheCensusBalances()throws Exception{
  ready();fixtures();UUID med=ward("MED"),surg=ward("SURG"),m1=bed(med,"M1"),s1=bed(surg,"S1");
  UUID p=patient(),enc=id(),move=UUID.randomUUID();
  stay(m1,enc,p,UUID.randomUUID(),"2026-03-03T12:00",move,"2026-03-05T12:00","TRANSFERRED");
  stay(s1,enc,p,move,"2026-03-05T12:00",null,null,null);

  String json=run(fac);var rows=rows(json);
  value(rows,"1","inpatient.admissions");value(rows,"1","inpatient.admissions","ward","MED");value(rows,"0","inpatient.admissions","ward","SURG");
  value(rows,"1","inpatient.transfers_out","ward","MED");value(rows,"0","inpatient.transfers_in","ward","MED");
  value(rows,"1","inpatient.transfers_in","ward","SURG");value(rows,"0","inpatient.transfers_out","ward","SURG");
  value(rows,"1","inpatient.transfers_in");value(rows,"1","inpatient.transfers_out");
  value(rows,"0","inpatient.exits");value(rows,"0","inpatient.exits","ward","MED");
  value(rows,"0","inpatient.opening_census");value(rows,"1","inpatient.closing_census");
  value(rows,"0","inpatient.closing_census","ward","MED");value(rows,"1","inpatient.closing_census","ward","SURG");
  balances(rows);balances(rows,"ward","MED");balances(rows,"ward","SURG");

  // Exact stay time: 2 days in MED, then 5 March 12:00 to the end of 30 March in SURG.
  value(rows,"2","inpatient.occupied_bed_days","ward","MED");value(rows,"25.5","inpatient.occupied_bed_days","ward","SURG");value(rows,"27.5","inpatient.occupied_bed_days");
  // Counted at midnight: two nights in MED (3 and 4 March), then 26 in SURG; the name of the figure says so.
  String night=run(fac,new InpatientArea(StatisticsAreas.Settings.fromParameters(java.util.Map.of("censusMethod","MIDNIGHT"))));var nights=rows(night);
  value(nights,"2","inpatient.occupied_bed_days","ward","MED");value(nights,"26","inpatient.occupied_bed_days","ward","SURG");value(nights,"28","inpatient.occupied_bed_days");
  value(nights,"30","inpatient.available_bed_days","ward","MED");assertTrue(night.contains("Occupiedbed-days(patientspresentatmidnight)"),"run() takes the spaces out");assertTrue(json.contains("Occupiedbed-days(computedfromexactstaytime)"));
  // The daily table follows the patient from one ward to the other.
  value(rows,"1","inpatient.midnight_census","date","2026-03-04","ward","MED");value(rows,"0","inpatient.midnight_census","date","2026-03-04","ward","SURG");
  value(rows,"0","inpatient.midnight_census","date","2026-03-05","ward","MED");value(rows,"1","inpatient.midnight_census","date","2026-03-05","ward","SURG");
  value(rows,"0","inpatient.midnight_census","date","2026-03-02");value(rows,"1","inpatient.midnight_census","date","2026-03-30");
  // The stay is still open: no ended stay, so the average length of stay has no denominator.
  value(rows,"0","inpatient.stays_ended");
  Row los=row(rows,"inpatient.average_length_of_stay");assertEquals("UNDEFINED",los.status());assertNull(los.value());
  value(rows,"1","inpatient.current_inpatients","ward","SURG");value(rows,"0","inpatient.current_inpatients","ward","MED");
  value(rows,"1","inpatient.beds_in_service","ward","MED");value(rows,"2","inpatient.beds_in_service");value(rows,"0","inpatient.beds_out_of_service");
  assertEquals(1L,quality(json,"inpatient.stay_open_over_60_days"),"open since March 2026");
  assertTrue(json.contains("\"key\":\"inpatient.external_transfers\"")&&json.contains("\"reason\":\"NO_SOURCE_FIELD\""),json);

  // Another facility of the same tenant sees none of it.
  var other=rows(run(fac2));
  value(other,"0","inpatient.admissions");value(other,"0","inpatient.closing_census");assertFalse(other.containsKey(key("inpatient.admissions","ward","MED")));
 }

 @Test void occupancyIsOccupiedOverAvailableBedDaysFromTheServiceHistoryAndUndefinedWithoutAvailableBedDays()throws Exception{
  ready();fixtures();UUID med=ward("MED"),fresh=ward("NEW");ward("NOBED");
  UUID b1=bed(med,"M1"),b2=bed(med,"M2");bed(fresh,"N1","2026-04-05T00:00");
  // M2 is taken out of service for 10 of the 30 days.
  service(b2,med,"OUT_OF_SERVICE","2026-03-11T00:00");service(b2,med,"IN_SERVICE","2026-03-21T00:00");
  UUID p1=patient(),p2=patient();
  stay(b1,id(),p1,UUID.randomUUID(),"2026-02-25T08:00",null,null,null);
  stay(b2,id(),p2,UUID.randomUUID(),"2026-03-02T00:00",UUID.randomUUID(),"2026-03-07T00:00","DISCHARGED");

  var rows=rows(run(fac));
  value(rows,"50","inpatient.available_bed_days","ward","MED");value(rows,"35","inpatient.occupied_bed_days","ward","MED");
  Row rate=row(rows,"inpatient.bed_occupancy_rate","ward","MED");
  assertEquals("OBSERVED",rate.status());assertEquals(0,new BigDecimal(rate.value()).compareTo(new BigDecimal("70")),"100 x 35 / 50, got "+rate.value());
  assertEquals(0,new BigDecimal(rate.numerator()).compareTo(new BigDecimal("35")),"numerator is the occupied bed-days");
  assertEquals(0,new BigDecimal(rate.denominator()).compareTo(new BigDecimal("50")),"denominator is the available bed-days");
  Row all=row(rows,"inpatient.bed_occupancy_rate");
  assertEquals(0,new BigDecimal(all.value()).compareTo(new BigDecimal("70")));assertEquals(0,new BigDecimal(all.denominator()).compareTo(new BigDecimal("50")));

  // Every change of this case is at midnight, so counting at midnight gives the same figures.
  var nights=rows(run(fac,new InpatientArea(StatisticsAreas.Settings.fromParameters(java.util.Map.of("censusMethod","MIDNIGHT")))));
  value(nights,"50","inpatient.available_bed_days","ward","MED");value(nights,"35","inpatient.occupied_bed_days","ward","MED");

  // A ward without beds, and a ward whose only bed was added after the period: no available bed-days, so no rate.
  for(String ward:List.of("NOBED","NEW")){
   value(rows,"0","inpatient.available_bed_days","ward",ward);
   Row none=row(rows,"inpatient.bed_occupancy_rate","ward",ward);
   assertEquals("UNDEFINED",none.status(),ward);assertNull(none.value(),ward);
   assertEquals(0,new BigDecimal(none.numerator()).signum(),ward);assertEquals(0,new BigDecimal(none.denominator()).signum(),ward);
  }
  balances(rows);balances(rows,"ward","MED");
 }

 @Test void exitsAreSplitByOutcomeBedChangesAreNotTransfersAndPlacementsInErrorAreLeftOut()throws Exception{
  ready();fixtures();UUID med=ward("MED"),surg=ward("SURG"),m2=bed(med,"M2"),m3=bed(med,"M3"),s1=bed(surg,"S1"),s2=bed(surg,"S2");
  // In MED since February, changes bed inside MED, then leaves against advice (the bed row says DISCHARGED).
  UUID b=patient(),encB=id(),change=UUID.randomUUID();
  stay(m2,encB,b,UUID.randomUUID(),"2026-02-20T10:00",change,"2026-03-10T10:00","BED_CHANGE");
  stay(m3,encB,b,change,"2026-03-10T10:00",UUID.randomUUID(),"2026-03-12T12:00","DISCHARGED");
  confirmed(encB,b,"LEFT_AGAINST_ADVICE","2026-03-12T12:00");
  // Placed in SURG by mistake: never an admission.
  stay(s2,id(),patient(),UUID.randomUUID(),"2026-03-08T09:00",UUID.randomUUID(),"2026-03-08T10:00","ASSIGNED_IN_ERROR");
  // Discharged from SURG with no confirmed outcome on record.
  stay(s2,id(),patient(),UUID.randomUUID(),"2026-03-09T00:00",UUID.randomUUID(),"2026-03-11T00:00","DISCHARGED");
  // Died in SURG.
  stay(s1,id(),patient(),UUID.randomUUID(),"2026-03-14T00:00",UUID.randomUUID(),"2026-03-15T12:00","DECEASED");

  String json=run(fac);var rows=rows(json);
  value(rows,"1","inpatient.opening_census","ward","MED");value(rows,"0","inpatient.admissions","ward","MED");
  value(rows,"0","inpatient.transfers_in","ward","MED");value(rows,"0","inpatient.transfers_out","ward","MED");
  value(rows,"1","inpatient.exits","ward","MED");value(rows,"1","inpatient.exits","ward","MED","outcome","LEFT_AGAINST_ADVICE");value(rows,"0","inpatient.exits","ward","MED","outcome","DISCHARGED");
  value(rows,"2","inpatient.admissions","ward","SURG");value(rows,"2","inpatient.exits","ward","SURG");
  value(rows,"1","inpatient.exits","ward","SURG","outcome","DISCHARGED");value(rows,"1","inpatient.exits","ward","SURG","outcome","DECEASED");
  value(rows,"2","inpatient.admissions");value(rows,"3","inpatient.exits");value(rows,"0","inpatient.transfers_in");value(rows,"0","inpatient.transfers_out");
  value(rows,"1","inpatient.exits","outcome","DISCHARGED");value(rows,"1","inpatient.exits","outcome","LEFT_AGAINST_ADVICE");value(rows,"1","inpatient.exits","outcome","DECEASED");value(rows,"0","inpatient.exits","outcome","OTHER");
  balances(rows);balances(rows,"ward","MED");balances(rows,"ward","SURG");

  // Length of stay runs from the first placement to the final exit, across the bed change, in days.
  value(rows,"1","inpatient.stays_ended","ward","MED");value(rows,"2","inpatient.stays_ended","ward","SURG");value(rows,"3","inpatient.stays_ended");
  value(rows,"20.08","inpatient.average_length_of_stay","ward","MED");value(rows,"1.75","inpatient.average_length_of_stay","ward","SURG");
  value(rows,"11.5","inpatient.occupied_bed_days","ward","MED");value(rows,"3.5","inpatient.occupied_bed_days","ward","SURG");

  assertEquals(1L,quality(json,"inpatient.discharge_without_outcome"));
  assertEquals(1L,quality(json,"inpatient.assigned_in_error"));
  assertEquals(0L,quality(json,"inpatient.stay_open_over_60_days"));
 }

 @Test void deathsAreARealZeroWhereCareWasGivenACountWhereSomeoneDiedAndNotApplicableForAWardWithoutInpatientCare()throws Exception{
  ready();fixtures();UUID a=ward("WARDA"),b=ward("WARDB");ward("WARDC");
  UUID a1=bed(a,"A1"),b1=bed(b,"B1");
  // A: one patient discharged alive. B: one patient died. C: a ward with no beds and no stays.
  stay(a1,id(),patient(),UUID.randomUUID(),"2026-03-04T00:00",UUID.randomUUID(),"2026-03-06T00:00","DISCHARGED");
  stay(b1,id(),patient(),UUID.randomUUID(),"2026-03-10T00:00",UUID.randomUUID(),"2026-03-12T00:00","DECEASED");

  var rows=rows(run(fac));
  Row zero=row(rows,"inpatient.deaths","ward","WARDA");
  assertEquals("OBSERVED",zero.status(),"care was given and nobody died: a real zero");assertEquals("0",zero.value());
  Row one=row(rows,"inpatient.deaths","ward","WARDB");
  assertEquals("OBSERVED",one.status());assertEquals("1",one.value());
  Row none=row(rows,"inpatient.deaths","ward","WARDC");
  assertEquals("NOT_APPLICABLE",none.status(),"no bed in service and no stay: no inpatient care, so no figure");assertNull(none.value());
  Row all=row(rows,"inpatient.deaths");
  assertEquals("OBSERVED",all.status());assertEquals("1",all.value());
  // Deaths always agree with the DECEASED exits.
  value(rows,"0","inpatient.exits","ward","WARDA","outcome","DECEASED");value(rows,"1","inpatient.exits","ward","WARDB","outcome","DECEASED");value(rows,"1","inpatient.exits","outcome","DECEASED");
 }

 /** A patient with registered sex and either a date of birth or an estimated age in years (both null = no age information). */
 private UUID registered(String sex,String dob,Integer estimatedAge)throws SQLException{
  UUID p=patient();
  sql("INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,date_of_birth,estimated_age_years,birth_information_status,recorded_at,administrative_sex) VALUES(?,?,?,?::date,?,?,?,?)",
   tenant,p,fac,dob,estimatedAge,dob!=null?"KNOWN":estimatedAge!=null?"ESTIMATED_AGE":"UNKNOWN",at("2026-02-01T00:00"),sex);
  return p;
 }
 private void dx(UUID enc,UUID p,String code,String role)throws SQLException{
  sql("INSERT INTO encounter_diagnoses(tenant_id,facility_id,diagnosis_id,command_id,encounter_id,patient_id,code_system,code,display,certainty,diagnosis_role,status,source,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,'ICD-10',?,'synthetic','CONFIRMED',?,'ACTIVE','CLINICIAN_ENTERED',?,?)",
   tenant,fac,UUID.randomUUID(),UUID.randomUUID(),enc,p,code,role,staff,at("2026-03-15T12:00"));
 }

 @Test void deathsAreGroupedByTimeFromAdmissionAdmissionsBySexAndAgeAndEndedStaysByPrimaryDiagnosis()throws Exception{
  ready();fixtures();UUID med=ward("MED"),surg=ward("SURG"),m1=bed(med,"M1"),m2=bed(med,"M2"),m3=bed(med,"M3"),m4=bed(med,"M4"),s1=bed(surg,"S1");
  UUID p1=registered("female","1990-01-01",null),p2=registered("male",null,3),p3=patient(),p4=patient(),p5=registered("female","2000-01-01",null);
  UUID e1=id(),e2=id(),e3=id(),e4=id(),move=UUID.randomUUID();
  // 12 hours from admission to death.
  stay(m1,e1,p1,UUID.randomUUID(),"2026-03-10T08:00",UUID.randomUUID(),"2026-03-10T20:00","DECEASED");dx(e1,p1,"A41.9","PRIMARY");
  // 36 hours; the bed row says DISCHARGED but the confirmed outcome is a death.
  stay(m2,e2,p2,UUID.randomUUID(),"2026-03-11T08:00",UUID.randomUUID(),"2026-03-12T20:00","DISCHARGED");confirmed(e2,p2,"DECEASED","2026-03-12T20:00");dx(e2,p2,"A41.9","PRIMARY");
  // 96 hours across a transfer from MED to SURG: the time runs from the first placement; no primary diagnosis.
  stay(m3,e3,p3,UUID.randomUUID(),"2026-03-01T08:00",move,"2026-03-02T08:00","TRANSFERRED");
  stay(s1,e3,p3,move,"2026-03-02T08:00",UUID.randomUUID(),"2026-03-05T08:00","DECEASED");
  // Discharged alive: not a death; a secondary diagnosis never counts.
  stay(m4,e4,p4,UUID.randomUUID(),"2026-03-20T08:00",UUID.randomUUID(),"2026-03-21T08:00","DISCHARGED");dx(e4,p4,"J18.9","PRIMARY");dx(e4,p4,"I10","SECONDARY");
  // Placed in error: never an admission, so it is in no sex or age group.
  stay(m4,id(),p5,UUID.randomUUID(),"2026-03-22T08:00",UUID.randomUUID(),"2026-03-22T09:00","ASSIGNED_IN_ERROR");

  String json=run(fac);var rows=rows(json);
  value(rows,"3","inpatient.deaths_by_time_since_admission");
  value(rows,"1","inpatient.deaths_by_time_since_admission","category","UNDER_24H");
  value(rows,"1","inpatient.deaths_by_time_since_admission","category","24H_TO_48H");
  value(rows,"1","inpatient.deaths_by_time_since_admission","category","48H_OR_MORE");
  value(rows,"3","inpatient.deaths");
  assertNull(gap(json,"inpatient.deaths_by_time_since_admission"));

  value(rows,"4","inpatient.admissions");
  value(rows,"1","inpatient.admissions","sex","female");value(rows,"1","inpatient.admissions","sex","male");
  // The two admissions with no recorded sex are in no sex row (two sexes only); they are the "sex not recorded" figure, so 1 + 1 + 2 = 4.
  assertFalse(rows.containsKey(key("inpatient.admissions","sex","unknown"))||rows.containsKey(key("inpatient.admissions","sex","other")));
  assertEquals(2L,quality(json,"inpatient.admissions_sex_not_recorded"));
  value(rows,"1","inpatient.admissions","ageBand","25-49");value(rows,"1","inpatient.admissions","ageBand","1-4");value(rows,"2","inpatient.admissions","ageBand","unknown");
  assertFalse(rows.containsKey(key("inpatient.admissions","ageBand","15-24")),"the placement in error is not an admission");

  value(rows,"3","inpatient.discharge_leading_diagnoses");
  value(rows,"2","inpatient.discharge_leading_diagnoses","rank","1","code","A41.9","codeSystem","ICD-10");
  value(rows,"1","inpatient.discharge_leading_diagnoses","rank","2","code","J18.9","codeSystem","ICD-10");
  assertFalse(json.contains("\"code\":\"I10\""),"a secondary diagnosis is not a primary diagnosis");
  assertEquals(1L,quality(json,"inpatient.stays_ended_without_primary_diagnosis"));

  // The two limits are the facility's: with 12 and 72 hours the groups move.
  var custom=rows(run(fac,new InpatientArea(new StatisticsAreas.Settings("CALENDAR_YEAR",24,12,72,"ICD-10",List.of("O80"),List.of("O")))));
  value(custom,"0","inpatient.deaths_by_time_since_admission","category","UNDER_12H");
  value(custom,"2","inpatient.deaths_by_time_since_admission","category","12H_TO_72H");
  value(custom,"1","inpatient.deaths_by_time_since_admission","category","72H_OR_MORE");
  value(custom,"3","inpatient.deaths_by_time_since_admission");
 }
 private static String gap(String json,String key){
  Matcher m=Pattern.compile("\\{\"key\":\""+Pattern.quote(key)+"\",\"en\":\"[^\"]*\",\"fr\":\"[^\"]*\",\"reason\":\"([A-Z_]+)\"\\}").matcher(json);return m.find()?m.group(1):null;
 }

 @Test void theRuntimeRoleFeedsTheServiceHistoryThroughTheTriggerAndCannotRewriteIt()throws Exception{
  ready();fixtures();UUID ward=UUID.randomUUID(),bed=UUID.randomUUID();
  try(Connection c=scoped(fac)){
   exec(c,"INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at) VALUES(?,?,?,'HIS','Synthetic ward','ACTIVE',1,now())",tenant,fac,ward);
   exec(c,"INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,revision,created_at) VALUES(?,?,?,?,'H1','IN_SERVICE',1,now())",tenant,fac,bed,ward);
   c.commit();
  }
  assertEquals(1L,count("SELECT count(*) FROM ward_bed_service_history WHERE bed_id=? AND status='IN_SERVICE' AND source='TRIGGER'",bed),"a new bed starts its history");
  assertEquals(1L,count("SELECT count(*) FROM ward_bed_service_history h JOIN ward_beds b ON b.bed_id=h.bed_id AND b.created_at=h.effective_from WHERE h.bed_id=?",bed),"in service from the bed's created_at");
  try(Connection c=scoped(fac)){
   // The write path sets status on every revision bump (BedOccupancyJdbc.bump): an unchanged status adds no row.
   exec(c,"UPDATE ward_beds SET revision=revision+1,status='IN_SERVICE' WHERE bed_id=?",bed);
   exec(c,"UPDATE ward_beds SET revision=revision+1,status='OUT_OF_SERVICE' WHERE bed_id=?",bed);
   c.commit();
  }
  assertEquals(2L,count("SELECT count(*) FROM ward_bed_service_history WHERE bed_id=?",bed),"one row per real change");
  assertEquals(1L,count("SELECT count(*) FROM ward_bed_service_history WHERE bed_id=? AND status='OUT_OF_SERVICE' AND effective_from>now()-interval '10 minutes'",bed));

  try(Connection c=scoped(fac);Statement s=c.createStatement()){
   try(ResultSet r=s.executeQuery("SELECT count(*) FROM ward_bed_service_history")){r.next();assertEquals(2L,r.getLong(1),"the runtime role reads its own facility's history");}
   for(String change:List.of("UPDATE ward_bed_service_history SET status='IN_SERVICE'","DELETE FROM ward_bed_service_history")){
    var sp=c.setSavepoint();
    assertEquals("42501",assertThrows(SQLException.class,()->s.executeUpdate(change)).getSQLState(),change);
    c.rollback(sp);
   }
  }
  try(Connection c=scoped(fac2);Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT count(*) FROM ward_bed_service_history")){
   r.next();assertEquals(0L,r.getLong(1),"another facility's history is not visible");
  }
  // Even the DBA cannot rewrite history.
  try(Connection c=admin();Statement s=c.createStatement()){
   assertEquals("55000",assertThrows(SQLException.class,()->s.executeUpdate("DELETE FROM ward_bed_service_history WHERE bed_id='"+bed+"'")).getSQLState());
  }
  var rows=rows(run(fac));
  value(rows,"0","inpatient.beds_in_service","ward","HIS");value(rows,"1","inpatient.beds_out_of_service","ward","HIS");
 }
}
