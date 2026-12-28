package org.medicuria.nursing;

import java.sql.*;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.medicuria.facility.EncounterAdmissionGateway;
import org.medicuria.facility.GatedPlacementGuard;
import org.medicuria.facility.LabourBedPlacement;
import org.medicuria.longitudinal.LabourVisits;
import org.medicuria.longitudinal.LongitudinalEnvelopeCrypto;
import org.medicuria.longitudinal.LongitudinalJdbcPersistence;
import org.medicuria.longitudinal.LongitudinalJdbcProvisioning;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/**
 * "Admit in labour" with a bed of the bed board (launch test MA7), against a REAL PostgreSQL with the restricted runtime role: the visit, the labour
 * and the bed are one transaction. The midwife holds the maternity rights only: no encounter.write, no bed:assign. Synthetic data only.
 */
class LabourAdmissionPgIntegrationTest {
 /** The stores of the visit never open a connection of their own here: everything runs on the connection of the labour. */
 private static DataSource none(){
  return (DataSource)java.lang.reflect.Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{throw new AssertionError("a connection outside the labour's transaction: "+m.getName());});
 }
 private static final SecretKey KEY=new SecretKeySpec(new byte[]{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32},"AES");
 private static final LongitudinalEnvelopeCrypto.KeyResolver KEYS=new LongitudinalEnvelopeCrypto.KeyResolver(){
  public String activeId(){return "test-labour-key";} public SecretKey activeKey(){return KEY;}
  public SecretKey resolve(String id){if(!activeId().equals(id))throw new SecurityException();return KEY;}};

 private NursingFixture f;private TrustedAccessContext midwife;private MaternityJdbc care;private UUID ward;
 @BeforeEach void setup()throws Exception{
  org.junit.jupiter.api.Assumptions.assumeTrue(NursingFixture.env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL")!=null,"needs the clinical test database");
  f=new NursingFixture();midwife=f.who(Set.of("maternity:read","maternity:write"));
  ward=UUID.randomUUID();
  f.execAdmin("INSERT INTO ward_units(tenant_id,facility_id,ward_id,ward_code,ward_name,status,revision,created_at) VALUES(?,?,?,?,?,'ACTIVE',1,now())",f.tenant,f.fac,ward,"M"+ward.toString().substring(0,6).toUpperCase(),"Synthetic maternity");
  // The gateway of the ordinary placement fails closed here: the labour's guard must not ask it, because the visit is written in this same transaction.
  care=new MaternityJdbc(x->f.scoped(x)::open,NursingFixture.AUTH,new org.medicuria.registration.api.NewbornRegistration(){
   public UUID register(Connection c,TrustedAccessContext a,UUID command,UUID mother,int babyNumber,String sex,java.time.Instant bornAt,java.time.Instant now){throw new AssertionError("no baby is registered");}
   public boolean correct(Connection c,TrustedAccessContext a,UUID command,UUID patient,String name,String sex,java.time.Instant bornAt,java.time.Instant now){throw new AssertionError("no baby is corrected");}
  }).admitting(new LabourVisits(new LongitudinalJdbcPersistence(none(),KEYS),new LongitudinalJdbcProvisioning(none(),KEYS),Duration.ofHours(24)),
   new LabourBedPlacement(new GatedPlacementGuard(EncounterAdmissionGateway.FAIL_CLOSED,Clock.systemUTC())));
 }
 private void rule(WorkflowRule r,boolean on)throws SQLException{
  var admin=f.who(Set.of("clinical:workflow_rules"));
  try(Connection c=f.scoped(admin).open()){Long version=null;
   try(PreparedStatement s=c.prepareStatement("SELECT max(version) FROM clinical_workflow_rules WHERE rule_key=?")){s.setString(1,r.key());try(ResultSet x=s.executeQuery()){x.next();long v=x.getLong(1);if(!x.wasNull())version=v;}}
   WorkflowRules.change(c,admin,UUID.randomUUID(),r.key(),version,on,"HOSPITAL_POLICY",f.now);c.commit();}
 }
 private UUID woman()throws SQLException{UUID p=UUID.randomUUID();f.execAdmin("INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",f.tenant,p,f.fac);return p;}
 private UUID bed(String code)throws SQLException{UUID b=UUID.randomUUID();f.execAdmin("INSERT INTO ward_beds(tenant_id,facility_id,bed_id,ward_id,bed_code,status,revision,created_at) VALUES(?,?,?,?,?,'IN_SERVICE',1,now())",f.tenant,f.fac,b,ward,code);return b;}
 private UUID pregnancy(UUID patient){return UUID.fromString((String)care.registerPregnancy(midwife,UUID.randomUUID(),patient,1,0,null,null,f.now).body().get("pregnancyId"));}
 private MaternityJdbc.Result admit(UUID command,UUID pregnancy,UUID bed){return care.startLabour(midwife,command,pregnancy,"D1",bed,"In labour",  "INTACT",f.now);}
 private long held(UUID bed)throws SQLException{return f.count("SELECT count(*) FROM bed_assignments WHERE bed_id=? AND released_at IS NULL",bed);}

 @Test void theVisitIsOpenedAndTheBedIsTakenWithTheLabourAndARepeatChangesNothing()throws Exception{
  UUID patient=woman(),p=pregnancy(patient),bed=bed("D1"),command=UUID.randomUUID();
  var first=admit(command,p,bed);
  assertFalse(first.replayed());assertEquals("BED_TAKEN",first.body().get("admission"));
  UUID visit=LabourVisits.visitFor(command);
  assertEquals(visit.toString(),first.body().get("encounterId"),"she had no visit: one was opened for this labour");
  assertEquals(1,f.count("SELECT count(*) FROM bed_assignments WHERE bed_id=? AND patient_id=? AND encounter_id=? AND assigned_by=? AND released_at IS NULL",bed,patient,visit,midwife.actorId()));
  assertEquals("ACTIVE",f.str("SELECT stage FROM encounter_worklist_index WHERE encounter_id=?",visit));
  assertEquals(1,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='bed.assigned' AND correlation_id=?",bed,command),"the same event as any admission: the bed board and billing follow it");
  assertEquals(1,f.count("SELECT count(*) FROM maternity_labours WHERE command_id=? AND state='ACTIVE'",command));
  var again=admit(command,p,bed);
  assertTrue(again.replayed());assertEquals(first.body().get("labourId"),again.body().get("labourId"));
  assertEquals(1,held(bed),"a second press gives no second bed");
  assertEquals(1,f.count("SELECT count(*) FROM maternity_labours WHERE pregnancy_id=?",p));
 }
 @Test void aBedThatIsTakenRefusesTheWholeStepSoNothingIsHalfSaved()throws Exception{
  UUID bed=bed("D2");
  admit(UUID.randomUUID(),pregnancy(woman()),bed);
  UUID second=woman(),p=pregnancy(second),command=UUID.randomUUID();
  refused("bed_occupied",()->admit(command,p,bed));
  assertEquals(0,f.count("SELECT count(*) FROM maternity_labours WHERE pregnancy_id=?",p),"no labour without its bed");
  assertEquals(0,f.count("SELECT count(*) FROM encounter_worklist_index WHERE patient_id=?",second),"and no visit left open behind it");
  assertEquals(1,held(bed));
  // Another bed, the same form saved again: now she is admitted.
  assertEquals("BED_TAKEN",admit(command,p,bed("D3")).body().get("admission"));
 }
 @Test void anUnknownBedIsRefused()throws Exception{
  UUID p=pregnancy(woman());
  refused("not_found",()->admit(UUID.randomUUID(),p,UUID.randomUUID()));
  assertEquals(0,f.count("SELECT count(*) FROM maternity_labours WHERE pregnancy_id=?",p));
 }
 @Test void whereTheHospitalAsksForASecondPersonOnAdmissionsTheLabourIsSavedAndTheAdmissionWaits()throws Exception{
  rule(WorkflowRule.ENCOUNTER_ADMISSION_SECOND_PERSON,true);
  UUID patient=woman(),p=pregnancy(patient),bed=bed("D4"),command=UUID.randomUUID();
  var r=admit(command,p,bed);
  assertEquals("REQUESTED",r.body().get("admission"));assertEquals("second_person",r.body().get("admissionWaitsFor"));
  assertEquals(0,held(bed),"nobody approves her own request where the hospital asks for two");
  assertEquals(1,f.count("SELECT count(*) FROM encounter_worklist_index WHERE encounter_id=? AND stage='ACTIVE' AND admission_awaiting_approval",LabourVisits.visitFor(command)));
  assertEquals(1,f.count("SELECT count(*) FROM maternity_labours WHERE command_id=?",command),"the partograph can start");
 }
 @Test void aWomanWhoAlreadyHoldsABedKeepsItAndIsMovedWithATransfer()throws Exception{
  var stay=f.admitted();UUID p=pregnancy(stay.patient()),bed=bed("D5");
  var r=admit(UUID.randomUUID(),p,bed);
  assertEquals("ALREADY_IN_BED",r.body().get("admission"));
  assertEquals(0,held(bed));
  assertEquals(1,f.count("SELECT count(*) FROM bed_assignments WHERE patient_id=? AND released_at IS NULL",stay.patient()));
 }
 @Test void withoutABedOfTheBoardOnlyTheLabourIsRecordedAsBefore()throws Exception{
  UUID patient=woman(),p=pregnancy(patient);
  var r=care.startLabour(midwife,UUID.randomUUID(),p,"Delivery room","INTACT",f.now);
  assertNull(r.body().get("admission"));
  assertEquals(0,f.count("SELECT count(*) FROM encounter_worklist_index WHERE patient_id=?",patient));
 }
}
