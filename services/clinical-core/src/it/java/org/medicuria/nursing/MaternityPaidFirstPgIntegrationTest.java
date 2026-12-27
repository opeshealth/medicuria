package org.medicuria.nursing;

import java.math.BigDecimal;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.ServicePayment;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/** Antenatal visits and planned births that are paid first (V1396), against a REAL PostgreSQL. Billing is a double; its own answer is tested in operations-core. Synthetic data only. */
class MaternityPaidFirstPgIntegrationTest {
 private NursingFixture f;private TrustedAccessContext midwife;private MaternityPlannedCare planned;private MaternityJdbc care;private String state="NOT_PAID";private boolean down;
 @BeforeEach void setup()throws Exception{
  org.junit.jupiter.api.Assumptions.assumeTrue(NursingFixture.env("MEDICURIA_CC_TEST_ADMIN_JDBC_URL")!=null,"needs the clinical test database");
  f=new NursingFixture();midwife=f.who(Set.of("maternity:read","maternity:write"));state="NOT_PAID";down=false;
  ServicePayment.Billing billing=(a,kind,refs,patients)->{if(down)return null;Map<UUID,String> m=new HashMap<>();for(UUID r:refs)m.put(r,state);return new ServicePayment.Answer(m,Set.of());};
  planned=new MaternityPlannedCare(x->f.scoped(x)::open,NursingFixture.AUTH,billing);
  // Only a stillbirth is recorded here: no baby becomes a patient, so being asked for one is a fault.
  care=new MaternityJdbc(x->f.scoped(x)::open,NursingFixture.AUTH,new org.medicuria.registration.api.NewbornRegistration(){
   public UUID register(Connection c,TrustedAccessContext a,UUID command,UUID mother,int babyNumber,String sex,Instant bornAt,Instant now){throw new AssertionError("no baby is registered");}
   public boolean correct(Connection c,TrustedAccessContext a,UUID command,UUID patient,String name,String sex,Instant bornAt,Instant now){throw new AssertionError("no baby is corrected");}
  });
 }
 private void rule(WorkflowRule r,boolean on)throws SQLException{
  var admin=f.who(Set.of("clinical:workflow_rules"));
  try(Connection c=f.scoped(admin).open()){Long version=null;
   try(PreparedStatement s=c.prepareStatement("SELECT max(version) FROM clinical_workflow_rules WHERE rule_key=?")){s.setString(1,r.key());try(ResultSet x=s.executeQuery()){x.next();long v=x.getLong(1);if(!x.wasNull())version=v;}}
   WorkflowRules.change(c,admin,UUID.randomUUID(),r.key(),version,on,"HOSPITAL_POLICY",f.now);c.commit();}
 }
 private UUID woman()throws SQLException{UUID p=UUID.randomUUID();f.execAdmin("INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",f.tenant,p,f.fac);return p;}
 private UUID pregnancy(UUID patient){return UUID.fromString((String)care.registerPregnancy(midwife,UUID.randomUUID(),patient,1,0,null,null,f.now).body().get("pregnancyId"));}
 private UUID arrive(UUID pregnancy){return id(planned.plan(midwife,UUID.randomUUID(),pregnancy,"ANTENATAL",null,f.now));}
 private static UUID id(MaternityJdbc.Result r){return UUID.fromString((String)r.body().get("planId"));}
 private UUID visit(UUID pregnancy){return UUID.fromString((String)care.recordVisit(midwife,UUID.randomUUID(),pregnancy,"120/80",new BigDecimal("60"),null,null,null,LocalDate.now().plusDays(28),f.now).body().get("visitId"));}
 private Object start(UUID plan,String why){return planned.start(midwife,UUID.randomUUID(),plan,why,f.now).body().get("paymentBasis");}

 @Test void switchedOffNothingIsPlannedAndAVisitIsRecordedAsBefore()throws Exception{
  UUID p=pregnancy(woman());
  refused("payment_first_off",()->arrive(p));
  assertNotNull(visit(p));
  assertEquals(0,f.count("SELECT count(*) FROM maternity_planned_care WHERE facility_id=?",f.fac));
 }
 @Test void switchedOnAnUnpaidVisitWaitsAPaidOneGoesOnAndItIsOneCharge()throws Exception{
  rule(WorkflowRule.MATERNITY_PAYMENT_BEFORE_VISIT,true);UUID p=pregnancy(woman()),command=UUID.randomUUID();
  UUID plan=id(planned.plan(midwife,command,p,"ANTENATAL",null,f.now));
  var again=planned.plan(midwife,command,p,"ANTENATAL",null,f.now);
  assertTrue(again.replayed());assertEquals(plan,id(again),"a retry makes no duplicate");
  refused("already_planned",()->arrive(p));
  refused("payment_required",()->start(plan,null));
  assertEquals(Boolean.TRUE,((Map<?,?>)((List<?>)planned.open(midwife).get("items")).getFirst()).get("paymentHolds"));
  state="PAID";assertEquals("SETTLED",start(plan,null));
  assertEquals(plan,visit(p),"the visit has the reference that was charged at the arrival");
  assertEquals("RECORDED",f.str("SELECT state FROM maternity_planned_care WHERE plan_id=?",plan));
  assertNotEquals(plan,visit(p),"the next visit is another one");
 }
 @Test void anAdmittedAnEmergencyACoveredWomanASilentBillingAndAWrittenReasonGoOn()throws Exception{
  rule(WorkflowRule.MATERNITY_PAYMENT_BEFORE_VISIT,true);
  assertEquals("PAYS_LATER",start(arrive(pregnancy(f.admitted().patient())),null));
  UUID urgent=woman();
  f.execAdmin("INSERT INTO m03_emergency_intakes(tenant_id,facility_id,command_id,patient_id,case_id,arrival_mode,request_fingerprint,registered_by,created_at) VALUES(?,?,?,?,?,'WALK_IN',?,?,now()-interval '1 hour')",f.tenant,f.fac,UUID.randomUUID(),urgent,UUID.randomUUID(),new byte[32],UUID.randomUUID());
  assertEquals("PAYS_LATER",start(arrive(pregnancy(urgent)),null),"an emergency");
  state="INSURED";assertEquals("SETTLED",start(arrive(pregnancy(woman())),null),"covered");state="NOT_PAID";
  assertEquals("OVERRIDE",start(arrive(pregnancy(woman())),"no money today"));
  UUID plan=arrive(pregnancy(woman()));down=true;assertEquals("BILLING_SILENT",start(plan,null));
 }
 @Test void aFindingAndABirthAreNeverRefusedAndLabourNeverWaits()throws Exception{
  rule(WorkflowRule.MATERNITY_PAYMENT_BEFORE_VISIT,true);rule(WorkflowRule.MATERNITY_PAYMENT_BEFORE_PLANNED_BIRTH,true);
  UUID p=pregnancy(woman()),unpaid=arrive(p);
  assertEquals(unpaid,visit(p),"recorded although it is not paid");
  UUID birth=id(planned.plan(midwife,UUID.randomUUID(),p,"BIRTH","CAESAREAN",f.now));
  refused("payment_required",()->start(birth,null));
  UUID labour=UUID.fromString((String)care.startLabour(midwife,UUID.randomUUID(),p,"L1","INTACT",f.now).body().get("labourId"));
  assertEquals("PAYS_LATER",start(birth,null));
  var born=care.recordBirth(midwife,UUID.randomUUID(),labour,new MaternityJdbc.BirthInput("NORMAL","STILLBIRTH","F",3000,0,0,200,true,null,f.now,true,false),f.now);
  assertNotEquals(birth.toString(),born.body().get("birthId"),"another way of birth has its own price");
  assertEquals("CANCELLED",f.str("SELECT state FROM maternity_planned_care WHERE plan_id=?",birth),"and the planned one leaves the bill");
 }
 private org.medicuria.nursing.api.PregnancyReads.Latest latest(UUID patient)throws SQLException{try(Connection c=f.scoped(midwife).open()){var l=org.medicuria.nursing.api.PregnancyReads.of(c,f.tenant,f.fac,patient,ZoneId.of("Africa/Douala"));c.rollback();return l;}}
 /** V1451: a pregnancy that ended elsewhere or early is closed once, with its reason; nothing new starts on it, and what was written stays. */
 @Test void aPregnancyThatEndedIsClosedWithAReasonAndTakesNoNewCare()throws Exception{
  UUID p=pregnancy(woman()),command=UUID.randomUUID();visit(p);
  refused("invalid_reason",()->care.closePregnancy(midwife,UUID.randomUUID(),p,"OTHER",null,f.now));
  var labour=UUID.fromString((String)care.startLabour(midwife,UUID.randomUUID(),p,"L1","INTACT",f.now).body().get("labourId"));
  refused("labour_open",()->care.closePregnancy(midwife,UUID.randomUUID(),p,"BORN_ELSEWHERE",null,f.now));
  care.closeLabour(midwife,UUID.randomUUID(),labour,"TRANSFERRED_OUT",null,f.now);
  var closed=care.closePregnancy(midwife,command,p,"BORN_ELSEWHERE","Told by the family",f.now);
  assertFalse(closed.replayed());assertEquals("BORN_ELSEWHERE",closed.body().get("closeReason"));assertEquals("Told by the family",closed.body().get("closeNote"));
  assertTrue(care.closePregnancy(midwife,command,p,"BORN_ELSEWHERE","Told by the family",f.now).replayed());
  assertEquals(1,f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=? AND event_type='nursing_maternity.pregnancy_closed'",p));
  refused("pregnancy_closed",()->care.closePregnancy(midwife,UUID.randomUUID(),p,"DIED",null,f.now));
  refused("pregnancy_closed",()->visit(p));
  refused("pregnancy_closed",()->care.startLabour(midwife,UUID.randomUUID(),p,"L1","INTACT",f.now));
  assertThrows(SQLException.class,()->f.execAdmin("INSERT INTO maternity_labours(tenant_id,facility_id,labour_id,command_id,pregnancy_id,patient_id,bed,membranes,started_at,started_by,state) SELECT tenant_id,facility_id,?,?,pregnancy_id,patient_id,'L1','INTACT',now(),?,'ACTIVE' FROM maternity_pregnancies WHERE pregnancy_id=?",
   UUID.randomUUID(),UUID.randomUUID(),midwife.actorId(),p),"the database refuses it too");
  assertEquals(1,((List<?>)care.visits(midwife,p).get("items")).size(),"the visit stays");
  // What prescribing hears: an end is an end, followed elsewhere is not, and one opened by mistake gives way to the one before it.
  UUID mother=woman(),first=pregnancy(mother);assertFalse(latest(mother).ended());
  var mistake=UUID.fromString((String)care.registerPregnancy(midwife,UUID.randomUUID(),mother,2,0,null,null,f.now.plusSeconds(5)).body().get("pregnancyId"));
  care.closePregnancy(midwife,UUID.randomUUID(),mistake,"OPENED_IN_ERROR",null,f.now);assertFalse(latest(mother).ended());
  care.closePregnancy(midwife,UUID.randomUUID(),first,"PREGNANCY_ENDED_EARLY",null,f.now);assertTrue(latest(mother).ended());
  UUID away=woman();care.closePregnancy(midwife,UUID.randomUUID(),pregnancy(away),"FOLLOWED_ELSEWHERE",null,f.now);assertFalse(latest(away).ended());
  var reader=f.who(Set.of("maternity:read"));UUID other=pregnancy(woman());
  refused("permission_denied",()->care.closePregnancy(reader,UUID.randomUUID(),other,"DIED",null,f.now));
 }
 @Test void whoeverMayChangeTheMaternitySettingsReadsThemAndNoPatient(){
  var admin=f.who(Set.of("clinical:workflow_rules"));
  for(var settings:List.of(care.readSettings(admin),care.readPressureSettings(admin),care.readBirthAlertSettings(admin),care.readNewbornSettings(admin)))assertFalse(settings.isEmpty());
  refused("permission_denied",()->care.pregnancies(admin,null));
  refused("permission_denied",()->care.readSettings(f.who(Set.of("nursing_plan:read"))));
 }
 @Test void switchedOffAgainWhatWasPlannedMayStartOrEnd()throws Exception{
  rule(WorkflowRule.MATERNITY_PAYMENT_BEFORE_VISIT,true);UUID a=arrive(pregnancy(woman())),b=arrive(pregnancy(woman())),command=UUID.randomUUID();
  rule(WorkflowRule.MATERNITY_PAYMENT_BEFORE_VISIT,false);
  assertEquals("NOT_ASKED",start(a,null));
  assertFalse(planned.cancel(midwife,command,b,"did not come",f.now).replayed());assertTrue(planned.cancel(midwife,command,b,"did not come",f.now).replayed());
  refused("plan_ended",()->start(b,null));
 }
 @Test void theDatabaseRefusesAStartWithoutItsGroundAndAnotherHospitalSeesNothing()throws Exception{
  rule(WorkflowRule.MATERNITY_PAYMENT_BEFORE_VISIT,true);UUID plan=arrive(pregnancy(woman()));
  assertThrows(SQLException.class,()->f.execAdmin("UPDATE maternity_planned_care SET state='STARTED',start_command_id=gen_random_uuid(),started_by=gen_random_uuid(),started_at=now() WHERE plan_id=?",plan));
  assertThrows(SQLException.class,()->f.execAdmin("UPDATE maternity_planned_care SET state='STARTED',payment_basis='NOT_ASKED',start_command_id=gen_random_uuid(),started_by=gen_random_uuid(),started_at=now() WHERE plan_id=?",plan),"the rule is on");
  var other=f.who(f.tenant,f.fac2,Set.of("maternity:read","maternity:write"));
  assertEquals(List.of(),planned.open(other).get("items"));
  refused("not_found",()->planned.start(other,UUID.randomUUID(),plan,"no money today",f.now));
  refused("permission_denied",()->planned.start(f.who(Set.of("maternity:read")),UUID.randomUUID(),plan,null,f.now));
 }
}
