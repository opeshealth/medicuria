package org.medicuria.nursing;

import java.math.BigDecimal;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/** The antenatal card fields of a visit (launch test MA2, V1631), against a REAL PostgreSQL with the restricted runtime role. Synthetic data only. */
class AntenatalCardPgIntegrationTest {
 private NursingFixture f;private TrustedAccessContext midwife;private MaternityJdbc care;
 @BeforeEach void setup()throws Exception{
  org.junit.jupiter.api.Assumptions.assumeTrue(NursingFixture.env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL")!=null,"needs the clinical test database");
  f=new NursingFixture();midwife=f.who(Set.of("maternity:read","maternity:write"));
  care=new MaternityJdbc(x->f.scoped(x)::open,NursingFixture.AUTH,new org.medicuria.registration.api.NewbornRegistration(){
   public UUID register(Connection c,TrustedAccessContext a,UUID command,UUID mother,int babyNumber,String sex,Instant bornAt,Instant now){throw new AssertionError("no baby is registered");}
   public boolean correct(Connection c,TrustedAccessContext a,UUID command,UUID patient,String name,String sex,Instant bornAt,Instant now){throw new AssertionError("no baby is corrected");}
  });
 }
 private UUID pregnancy()throws SQLException{
  UUID p=UUID.randomUUID();f.execAdmin("INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",f.tenant,p,f.fac);
  return UUID.fromString((String)care.registerPregnancy(midwife,UUID.randomUUID(),p,1,0,null,null,f.now).body().get("pregnancyId"));
 }
 private MaternityJdbc.Result visit(UUID pregnancy,MaternityJdbc.AntenatalCard card){
  return care.recordVisit(midwife,UUID.randomUUID(),pregnancy,"120/80",new BigDecimal("60"),null,null,null,LocalDate.now().plusDays(28),card,f.now);
 }

 /** V1702: a prompt by the limits of the hospital; it is not the red warning and reaches no doctor. */
 @Test void aLowHaemoglobinOrProteinInTheUrineIsMarkedByTheHospitalsLimits()throws Exception{
  UUID p=pregnancy();
  var low=visit(p,new MaternityJdbc.AntenatalCard("PLUS_1",new BigDecimal("10.9"),null,null,null,null)).body();
  assertEquals(Boolean.TRUE,low.get("lowHaemoglobin"));assertEquals(Boolean.TRUE,low.get("proteinFound"));assertEquals(Boolean.FALSE,low.get("alert"));
  var well=visit(p,new MaternityJdbc.AntenatalCard("TRACE",new BigDecimal("11.0"),null,null,null,null)).body();
  assertEquals(Boolean.FALSE,well.get("lowHaemoglobin"));assertEquals(Boolean.FALSE,well.get("proteinFound"));
  var untested=visit(p,MaternityJdbc.AntenatalCard.EMPTY).body();assertNull(untested.get("lowHaemoglobin"));assertNull(untested.get("proteinFound"));
  var admin=f.who(Set.of("clinical:workflow_rules"));
  refused("permission_denied",()->care.changeAntenatalTestSettings(midwife,UUID.randomUUID(),0L,100,100,"PLUS_2","HOSPITAL_POLICY",f.now));
  UUID command=UUID.randomUUID();
  assertFalse(care.changeAntenatalTestSettings(admin,command,0L,100,100,"PLUS_2","HOSPITAL_POLICY",f.now).replayed());
  assertTrue(care.changeAntenatalTestSettings(admin,command,0L,100,100,"PLUS_2","HOSPITAL_POLICY",f.now).replayed());
  var after=visit(p,new MaternityJdbc.AntenatalCard("PLUS_1",new BigDecimal("10.9"),null,null,null,null)).body();
  assertEquals(Boolean.FALSE,after.get("lowHaemoglobin"));assertEquals(Boolean.FALSE,after.get("proteinFound"));
 }
 @Test void theCardFieldsAreKeptAndAnsweredWithTheVisit()throws Exception{
  UUID p=pregnancy();
  var body=visit(p,new MaternityJdbc.AntenatalCard("plus_1",new BigDecimal("10.5"),2L,1L,true,"CEPHALIC")).body();
  assertEquals("PLUS_1",body.get("urineProtein"),"kept as the database's choice, however it was typed");
  assertEquals(0,new BigDecimal("10.5").compareTo((BigDecimal)body.get("haemoglobinGdl")));
  assertEquals(2,((Number)body.get("malariaPreventionDose")).intValue());assertEquals(1,((Number)body.get("tetanusDose")).intValue());
  assertEquals(Boolean.TRUE,body.get("ironFolateGiven"));assertEquals("CEPHALIC",body.get("presentation"));
  var listed=(Map<?,?>)((List<?>)care.visits(midwife,p).get("items")).getFirst();
  assertEquals("PLUS_1",listed.get("urineProtein"));assertEquals("CEPHALIC",listed.get("presentation"));
 }
 @Test void aVisitWithoutTheCardIsRecordedAsBeforeAndEveryFieldStaysEmpty()throws Exception{
  var body=visit(pregnancy(),MaternityJdbc.AntenatalCard.EMPTY).body();
  for(String field:List.of("urineProtein","haemoglobinGdl","malariaPreventionDose","tetanusDose","ironFolateGiven","presentation"))assertNull(body.get(field),field);
 }
 @Test void aValueOutsideItsRangeIsRefusedAndNothingIsSaved()throws Exception{
  UUID p=pregnancy();
  for(var bad:List.of(new MaternityJdbc.AntenatalCard("PLUS_4",null,null,null,null,null),new MaternityJdbc.AntenatalCard(null,new BigDecimal("1.9"),null,null,null,null),
    new MaternityJdbc.AntenatalCard(null,new BigDecimal("10.55"),null,null,null,null),new MaternityJdbc.AntenatalCard(null,null,9L,null,null,null),
    new MaternityJdbc.AntenatalCard(null,null,null,0L,null,null),new MaternityJdbc.AntenatalCard(null,null,null,null,null,"SIDEWAYS")))
   refused("invalid_visit",()->visit(p,bad));
  assertEquals(0,f.count("SELECT count(*) FROM maternity_antenatal_visits WHERE pregnancy_id=?",p));
 }
}
