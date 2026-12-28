package org.medicuria.nursing;

import java.math.BigDecimal;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.registration.NewbornPatients;
import org.medicuria.safety.HospitalDay;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/** Labour readings, a live birth, the newborn's own record and its vaccines, against a REAL PostgreSQL and the real patient registration. Synthetic data only. */
class MaternityLiveBirthPgIntegrationTest {
 private NursingFixture f;private TrustedAccessContext midwife;private MaternityJdbc care;private ChildHealthJdbc child;private UUID mother,labour;
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")),"needs the clinical test database");
  f=new NursingFixture();midwife=f.who(Set.of("maternity:read","maternity:write"));
  care=new MaternityJdbc(x->f.scoped(x)::open,NursingFixture.AUTH,new NewbornPatients());
  child=new ChildHealthJdbc(x->f.scoped(x)::open,NursingFixture.AUTH);
  mother=UUID.randomUUID();
  f.execAdmin("INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",f.tenant,mother,f.fac);
  f.execAdmin("INSERT INTO patient_registration_demographics(tenant_id,patient_id,facility_id,legal_name,birth_information_status,preferred_language,recorded_at,administrative_sex) VALUES(?,?,?,'Synthetic Mother','UNKNOWN','fr',now(),'female')",f.tenant,mother,f.fac);
  UUID pregnancy=uuid(care.registerPregnancy(midwife,UUID.randomUUID(),mother,1,0,null,null,f.now),"pregnancyId");
  labour=uuid(care.startLabour(midwife,UUID.randomUUID(),pregnancy,"L1","INTACT",f.now),"labourId");
 }
 private static UUID uuid(MaternityJdbc.Result r,String field){return UUID.fromString((String)r.body().get(field));}
 private static List<?> items(Map<String,Object> answer){return (List<?>)answer.get("items");}
 private MaternityJdbc.Result reading(TrustedAccessContext a,UUID command,long fetalHeart){return care.recordReading(a,command,labour,new BigDecimal("4.5"),fetalHeart,3,"120/80","calm",null,f.now);}
 private MaternityJdbc.Result birth(TrustedAccessContext a,UUID command){
  return care.recordBirth(a,command,labour,new MaternityJdbc.BirthInput("NORMAL","LIVE_BIRTH","F",3200,8,9,200,true,null,f.now,true,false),f.now);
 }
 private MaternityJdbc.Result vaccine(TrustedAccessContext a,UUID command,UUID baby){
  return child.recordVaccine(a,command,baby,new ChildHealthJdbc.Dose("bcg",1,"LOT-1",HospitalDay.of(a,f.now),null,false,null),f.now);
 }
 private long countAs(TrustedAccessContext a,String table)throws SQLException{
  try(Connection c=f.scoped(a).open();PreparedStatement s=c.prepareStatement("SELECT count(*) FROM "+table+" WHERE tenant_id=?")){s.setObject(1,f.tenant);try(ResultSet r=s.executeQuery()){r.next();return r.getLong(1);}finally{c.rollback();}}
 }

 @Test void aLabourReadingIsReadBackOnceAndOneOutsideTheLimitsReachesTheDoctor()throws Exception{
  UUID command=UUID.randomUUID();
  var saved=reading(midwife,command,140);
  assertFalse(saved.replayed());
  var again=reading(midwife,command,140);
  assertTrue(again.replayed());assertEquals(saved.body().get("readingId"),again.body().get("readingId"),"a retry makes no duplicate");
  var read=items(care.readings(midwife,labour));
  assertEquals(1,read.size());
  var row=(Map<?,?>)read.getFirst();
  assertEquals(0,new BigDecimal("4.5").compareTo((BigDecimal)row.get("dilationCm")));
  assertEquals(140,row.get("fetalHeartRate"));assertEquals(3,row.get("contractionsPer10Min"));assertEquals("120/80",row.get("bloodPressure"));
  assertEquals("calm",row.get("note"));assertEquals(false,row.get("alert"));
  String told="SELECT count(*) FROM nurse_doctor_reports WHERE patient_id=? AND kind='LABOUR_ALERT'";
  assertEquals(0,f.count(told,mother));
  assertEquals(true,reading(midwife,UUID.randomUUID(),90).body().get("alert"));
  assertEquals(1,f.count(told,mother),"the doctor is told with the reading");
 }
 @Test void aLiveBirthMakesOneBabyRecordLinkedToTheMotherAndClosesTheLabour()throws Exception{
  UUID command=UUID.randomUUID();
  var born=birth(midwife,command);UUID baby=uuid(born,"babyPatientId");
  var again=birth(midwife,command);
  assertTrue(again.replayed());assertEquals(born.body().get("birthId"),again.body().get("birthId"));assertEquals(baby,uuid(again,"babyPatientId"));
  refused("labour_closed",()->birth(midwife,UUID.randomUUID()));
  assertEquals(1,f.count("SELECT count(*) FROM patient_provisional_reasons WHERE mother_patient_id=? AND reason='NEWBORN'",mother),"no second child");
  assertEquals(1,f.count("SELECT count(*) FROM maternity_newborns WHERE facility_id=?",f.fac));
  assertEquals(2,f.count("SELECT count(*) FROM patient_master_index WHERE home_facility_id=?",f.fac),"the mother and one baby");
  assertEquals(mother.toString(),f.str("SELECT mother_patient_id::text FROM patient_provisional_reasons WHERE patient_id=?",baby));
  assertEquals("BB Synthetic Mother",f.str("SELECT legal_name FROM patient_registration_demographics WHERE patient_id=?",baby));
  assertEquals("female",f.str("SELECT administrative_sex FROM patient_registration_demographics WHERE patient_id=?",baby));
  assertEquals(HospitalDay.of(midwife,f.now).toString(),f.str("SELECT date_of_birth::text FROM patient_registration_demographics WHERE patient_id=?",baby));
  assertEquals("DELIVERED",f.str("SELECT state FROM maternity_labours WHERE labour_id=?",labour));
  assertEquals(1,f.count("SELECT count(*) FROM nursing_audit_chain WHERE command_id=? AND operation='nursing_maternity.birth_recorded'",command));
  var listed=items(care.birthsOf(midwife,mother));
  assertEquals(1,listed.size());assertEquals(baby.toString(),((Map<?,?>)listed.getFirst()).get("babyPatientId"));
  refused("labour_closed",()->reading(midwife,UUID.randomUUID(),140));
 }
 @Test void aVaccineOfTheNewbornIsRecordedOnce()throws Exception{
  UUID baby=uuid(birth(midwife,UUID.randomUUID()),"babyPatientId"),command=UUID.randomUUID();
  var given=vaccine(midwife,command,baby);
  assertEquals("BCG",given.body().get("vaccine"));
  var again=vaccine(midwife,command,baby);
  assertTrue(again.replayed());assertEquals(given.body().get("recordId"),again.body().get("recordId"));
  refused("already_recorded",()->vaccine(midwife,UUID.randomUUID(),baby));
  var read=items(child.vaccines(midwife,baby));
  assertEquals(1,read.size());assertEquals("LOT-1",((Map<?,?>)read.getFirst()).get("lot"));
  assertEquals(1,f.count("SELECT count(*) FROM clinical_outbox WHERE correlation_id=? AND event_type='nursing_maternity.child_vaccine_recorded'",command));
 }
 @Test void aRoleWithoutTheRightIsRefusedAndNothingIsWritten()throws Exception{
  var reader=f.who(Set.of("maternity:read"));var nurse=f.who(Set.of("nursing_plan:read"));
  refused("permission_denied",()->reading(reader,UUID.randomUUID(),140));
  refused("permission_denied",()->birth(reader,UUID.randomUUID()));
  refused("permission_denied",()->care.readings(nurse,labour));
  assertEquals(0,f.count("SELECT count(*) FROM maternity_labour_readings WHERE labour_id=?",labour));
  assertEquals(0,f.count("SELECT count(*) FROM maternity_births WHERE labour_id=?",labour));
  UUID baby=uuid(birth(midwife,UUID.randomUUID()),"babyPatientId");
  refused("permission_denied",()->vaccine(reader,UUID.randomUUID(),baby));
  refused("permission_denied",()->child.vaccines(nurse,baby));
  assertEquals(0,f.count("SELECT count(*) FROM maternity_child_vaccines WHERE patient_id=?",baby));
 }
 @Test void anotherHospitalSeesNothingAndWritesNothing()throws Exception{
  reading(midwife,UUID.randomUUID(),140);UUID baby=uuid(birth(midwife,UUID.randomUUID()),"babyPatientId");vaccine(midwife,UUID.randomUUID(),baby);
  var tables=List.of("maternity_labour_readings","maternity_births","maternity_newborns","maternity_child_vaccines","patient_provisional_reasons");
  for(String table:tables)assertEquals(1,countAs(midwife,table),table+": the own hospital sees its row");
  var rights=Set.of("maternity:read","maternity:write");
  // Another site of the same owner, and another owner: the database itself hides the rows, whatever the query asks for.
  for(var other:List.of(f.who(f.tenant,f.fac2,rights),f.who(f.tenant2,f.fac3,rights))){
   for(String table:tables)assertEquals(0,countAs(other,table),table);
   refused("not_found",()->care.readings(other,labour));
   refused("not_found",()->reading(other,UUID.randomUUID(),140));
   refused("not_found",()->birth(other,UUID.randomUUID()));
   refused("not_found",()->vaccine(other,UUID.randomUUID(),baby));
   assertEquals(List.of(),care.birthsOf(other,mother).get("items"));
   assertEquals(List.of(),child.vaccines(other,baby).get("items"));
  }
 }
}
