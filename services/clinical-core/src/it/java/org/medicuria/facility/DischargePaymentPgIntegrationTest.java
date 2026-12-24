package org.medicuria.facility;

import java.sql.*;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.atomic.*;
import org.junit.jupiter.api.Test;
import org.medicuria.longitudinal.ClinicalCaseCore.Stage;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.facility.AdtWorkflowPgIntegrationTest.*;

/** V1231: the step that frees the bed of an unpaid inpatient waits for the cashier. Real PostgreSQL, restricted runtime role, synthetic content only. */
final class DischargePaymentPgIntegrationTest {
 private static final DischargePaymentClearance.Answer PAID=new DischargePaymentClearance.Answer("PAID",true,"account:synthetic");
 private static final DischargePaymentClearance.Answer UNPAID=new DischargePaymentClearance.Answer("UNPAID",false,"account:synthetic");
 private final UUID cell=UUID.randomUUID(),tenant=UUID.randomUUID(),fac=UUID.randomUUID();
 private final Instant now=Instant.now().truncatedTo(ChronoUnit.SECONDS);
 private final AtomicReference<DischargePaymentClearance.Answer> billing=new AtomicReference<>(UNPAID);
 private final AtomicInteger asked=new AtomicInteger();
 private final FakeGateway gateway=new FakeGateway();
 private final DischargePaymentClearance port=(a,p,e)->{asked.incrementAndGet();return billing.get();};
 private final TrustedAccessContext manager=who(MANAGER),nurse=who(NURSE),charge=who(CHARGE_DEATH);
 private UUID ward;private int bedNo;

 private TrustedAccessContext who(Set<String> caps){return new TrustedAccessContext(tenant,fac,UUID.randomUUID(),caps,Set.of());}
 private AdtWorkflowJdbc adt(TrustedAccessContext a){return new AdtWorkflowJdbc(scoped(a),gateway,GatedPlacementGuard.PatientGate.NONE).dischargePayment(port);}
 private BedOccupancyJdbc beds(){return new BedOccupancyJdbc(scoped(manager)).dischargePayment(port);}
 private void ready()throws SQLException{
  org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));
  try(Connection c=admin()){
   exec(c,"INSERT INTO hospital_cells(cell_id,cell_status) VALUES(?,'ACTIVE')",cell);
   exec(c,"INSERT INTO hospital_tenants(tenant_id,cell_id,tenant_status) VALUES(?,?,'ACTIVE')",tenant,cell);
   exec(c,"INSERT INTO hospital_facilities(tenant_id,cell_id,facility_id,facility_code,facility_status) VALUES(?,?,?,?,'ACTIVE')",tenant,cell,fac,"DP-"+fac);
  }
  ward=beds().createWard(manager,"P"+Integer.toHexString(new Random().nextInt()&0xffffff).toUpperCase(),"General Medicine",now);
 }
 private void rule(boolean on)throws SQLException{
  try(Connection c=admin()){exec(c,"INSERT INTO clinical_workflow_rules(tenant_id,facility_id,rule_key,version,command_id,enabled,reason_code,changed_by,changed_at) VALUES(?,?,'discharge.payment_before_bed_release',1,gen_random_uuid(),?,'HOSPITAL_POLICY',gen_random_uuid(),now())",tenant,fac,on);}
 }
 private record Stay(UUID patient,UUID encounter,UUID bed,UUID assignment){}
 private Stay admitted(Stage stage,boolean authorised)throws SQLException{
  UUID p=UUID.randomUUID(),e=UUID.randomUUID();
  try(Connection c=admin()){exec(c,"INSERT INTO patient_master_index(tenant_id,patient_id,home_facility_id,identity_status,revision) VALUES(?,?,?,'PROVISIONAL',1)",tenant,p,fac);}
  UUID bed=beds().addBed(manager,ward,"B"+(++bedNo),now);
  gateway.set(e,p,stage,true,bed,false,authorised);
  return new Stay(p,e,bed,beds().assign(manager,UUID.randomUUID(),bed,e,p,now).assignmentId());
 }
 private UUID signed(Stay s,String outcome){return adt(nurse).proposeOutcome(nurse,UUID.randomUUID(),s.encounter(),s.patient(),outcome,"synthetic reason",now).outcomeId();}
 private static void refused(String code,Runnable r){assertEquals(code,assertThrows(BedOccupancyJdbc.Refused.class,r::run).code());}
 private static long inBed(Stay s)throws SQLException{return count("SELECT count(*) FROM bed_assignments WHERE encounter_id=? AND released_at IS NULL",s.encounter());}
 private static String basis(Stay s)throws SQLException{return str("SELECT basis FROM discharge_payment_checks WHERE encounter_id=?",s.encounter());}
 private static DischargePaymentCheck.Without without(String basis){return new DischargePaymentCheck.Without(basis,"synthetic ground");}
 private Object payment(Stay s){return ((Map<?,?>)adt(charge).outcomeOf(charge,s.encounter()).get("payment")).get("state");}

 @Test void anUnpaidDischargeWaitsAndIsFinishedOnceTheCashierIsPaid()throws Exception{
  ready();Stay s=admitted(Stage.DISCHARGED,true);UUID o=signed(s,"DISCHARGED"),command=UUID.randomUUID();
  assertEquals("WAITING_FOR_CASHIER",payment(s));
  refused("waiting_for_cashier",()->adt(charge).confirmOutcome(charge,command,o,now));
  assertEquals(1L,inBed(s));assertEquals("PROPOSED",str("SELECT status FROM encounter_outcomes WHERE outcome_id=?",o));assertNull(basis(s));
  refused("waiting_for_cashier",()->adt(charge).confirmOutcome(charge,command,o,without("BILLING_SILENT"),now)); // billing did answer
  billing.set(PAID);
  assertEquals("CLEARED",payment(s));
  assertFalse(adt(charge).confirmOutcome(charge,command,o,now).replayed());
  assertEquals(0L,inBed(s));assertEquals("CLEARED",basis(s));
  assertEquals("true",str("SELECT discharge_payment_required::text FROM bed_assignments WHERE encounter_id=?",s.encounter()));
  billing.set(UNPAID);int before=asked.get();
  assertTrue(adt(charge).confirmOutcome(charge,command,o,now).replayed());
  assertEquals(before,asked.get(),"a replay asks nobody");
  assertEquals(1L,count("SELECT count(*) FROM discharge_payment_checks WHERE encounter_id=?",s.encounter()));
 }
 @Test void silentBillingIsSaidAsSuchAndTheWardGoesOnWithAReason()throws Exception{
  ready();Stay s=admitted(Stage.DISCHARGED,true);UUID o=signed(s,"DISCHARGED");billing.set(DischargePaymentClearance.Answer.SILENT);
  assertEquals("BILLING_NOT_ANSWERING",payment(s));
  refused("billing_not_answering",()->adt(charge).confirmOutcome(charge,UUID.randomUUID(),o,now));
  adt(charge).confirmOutcome(charge,UUID.randomUUID(),o,without("BILLING_SILENT"),now);
  assertEquals(0L,inBed(s));assertEquals("BILLING_SILENT",basis(s));
  assertEquals("synthetic ground",str("SELECT reason FROM discharge_payment_checks WHERE encounter_id=?",s.encounter()));
  assertEquals(charge.actorId().toString(),str("SELECT decided_by::text FROM discharge_payment_checks WHERE encounter_id=?",s.encounter()));
 }
 /** V1393: at night, by billing's own hours, the ward lets an unpaid patient leave with a reason; by day the same request is refused. */
 @Test void theWardReleasesAnUnpaidPatientOnlyAtNight()throws Exception{
  ready();Stay s=admitted(Stage.DISCHARGED,true),byHand=admitted(Stage.ACTIVE,false);UUID o=signed(s,"DISCHARGED");
  refused("night_release_closed",()->adt(charge).confirmOutcome(charge,UUID.randomUUID(),o,without("NIGHT_RELEASE"),now));
  billing.set(new DischargePaymentClearance.Answer("UNPAID",false,"night:synthetic",new DischargePaymentClearance.Night(23,20,7)));
  refused("waiting_for_cashier",()->adt(charge).confirmOutcome(charge,UUID.randomUUID(),o,now)); // never without the reason
  adt(charge).confirmOutcome(charge,UUID.randomUUID(),o,without("NIGHT_RELEASE"),now);
  assertEquals(0L,inBed(s));assertEquals("NIGHT_RELEASE",basis(s));
  assertEquals("UNPAID synthetic ground",str("SELECT billing_state||' '||reason FROM discharge_payment_checks WHERE encounter_id=?",s.encounter()));
  assertFalse(beds().release(manager,UUID.randomUUID(),byHand.assignment(),"DISCHARGED",without("NIGHT_RELEASE"),now));assertEquals("NIGHT_RELEASE",basis(byHand));
  assertEquals("23 20 7",str("SELECT night_hour||' '||night_from_hour||' '||night_until_hour FROM discharge_payment_checks WHERE encounter_id=?",s.encounter()));
 }
 /** V1397: the database itself refuses a night release by day, with the rule switched off (no hours), or with the same hour twice. */
 @Test void theDatabaseRefusesANightReleaseOutsideTheStampedHours()throws Exception{
  ready();Stay s=admitted(Stage.DISCHARGED,true);
  String row="INSERT INTO discharge_payment_checks(tenant_id,facility_id,check_id,release_command_id,encounter_id,basis,billing_state,billing_ref,reason,decided_by,decided_at,night_hour,night_from_hour,night_until_hour) "+
   "VALUES(?,?,gen_random_uuid(),gen_random_uuid(),?,'NIGHT_RELEASE','UNPAID','night:x','no money',gen_random_uuid(),now(),?::smallint,?::smallint,?::smallint)";
  for(Integer[] h:new Integer[][]{{12,20,7},{7,20,7},{null,null,null},{20,20,20},{5,1,5}})
   assertEquals("23514",assertThrows(SQLException.class,()->{try(Connection c=admin()){exec(c,row,tenant,fac,s.encounter(),h[0],h[1],h[2]);}}).getSQLState());
  try(Connection c=admin()){exec(c,row,tenant,fac,s.encounter(),6,20,7);}
 }
 /** V1393: a bed freed as DECEASED marks the death when nobody had recorded it, and only once. */
 @Test void aBedFreedAsDeceasedMarksTheDeath()throws Exception{
  ready();rule(false);Stay dead=admitted(Stage.ACTIVE,false),left=admitted(Stage.ACTIVE,false);
  beds().release(manager,UUID.randomUUID(),dead.assignment(),"DECEASED",now);beds().release(manager,UUID.randomUUID(),left.assignment(),"DISCHARGED",now);
  assertEquals("DECEASED BED_RELEASE "+manager.actorId(),str("SELECT state||' '||source||' '||recorded_by FROM patient_death_marks WHERE patient_id=?",dead.patient()));
  assertEquals(0L,count("SELECT count(*) FROM patient_death_marks WHERE patient_id=?",left.patient()));
 }
 /** The nurse who finds the empty bed writes it down; every other outcome stays with the doctor, and the confirmation with its own right. */
 @Test void theNurseReportsAPatientWhoLeftWithoutTellingAnyone()throws Exception{
  ready();Stay s=admitted(Stage.ACTIVE,false);var bedside=who(Set.of("nursing_task:write"));
  var seen=new AdtWorkflowJdbc.OutcomeDetails(now.minusSeconds(3600),"Synthetic nurse in charge",null);
  refused("permission_denied",()->adt(bedside).proposeOutcome(bedside,UUID.randomUUID(),s.encounter(),s.patient(),"LEFT_AGAINST_ADVICE","synthetic reason",now));
  UUID o=adt(bedside).proposeOutcome(bedside,UUID.randomUUID(),s.encounter(),s.patient(),"ABSCONDED","synthetic reason",seen,now).outcomeId();
  assertEquals(1L,inBed(s));
  refused("permission_denied",()->adt(bedside).confirmOutcome(bedside,UUID.randomUUID(),o,now));
  adt(charge).confirmOutcome(charge,UUID.randomUUID(),o,now);assertEquals(0L,inBed(s));
 }
 @Test void aDeathAnUrgentTransferAndAMoveNeverWait()throws Exception{
  ready();Stay dead=admitted(Stage.ACTIVE,false),urgent=admitted(Stage.ACTIVE,false),moved=admitted(Stage.ACTIVE,false);
  UUID d=signed(dead,"DECEASED"),u=adt(nurse).proposeOutcome(nurse,UUID.randomUUID(),urgent.encounter(),urgent.patient(),"TRANSFERRED_OUT","synthetic reason",new AdtWorkflowJdbc.OutcomeDetails(null,null,"Synthetic referral hospital"),now).outcomeId();
  adt(charge).confirmOutcome(charge,UUID.randomUUID(),d,now);assertEquals(0L,inBed(dead));
  adt(charge).confirmOutcome(charge,UUID.randomUUID(),u,without("URGENT_TRANSFER"),now);assertEquals(0L,inBed(urgent));assertEquals("URGENT_TRANSFER",basis(urgent));
  UUID other=beds().addBed(manager,ward,"M1",now);
  beds().transfer(manager,UUID.randomUUID(),moved.encounter(),other,"TRANSFERRED",now);assertEquals(1L,inBed(moved));
  assertEquals(0,asked.get(),"nobody asked billing");
 }
 @Test void aBedReleasedByHandWaitsToo()throws Exception{
  ready();Stay s=admitted(Stage.ACTIVE,false),wrong=admitted(Stage.ACTIVE,false);
  refused("waiting_for_cashier",()->beds().release(manager,UUID.randomUUID(),s.assignment(),"DISCHARGED",now));
  billing.set(PAID);UUID command=UUID.randomUUID();
  assertFalse(beds().release(manager,command,s.assignment(),"DISCHARGED",now));assertTrue(beds().release(manager,command,s.assignment(),"DISCHARGED",now));
  billing.set(UNPAID);
  assertFalse(beds().release(manager,UUID.randomUUID(),wrong.assignment(),"ASSIGNED_IN_ERROR",now));
 }
 @Test void noOtherReasonFreesTheBedOfAnUnpaidPatient()throws Exception{
  ready();Stay s=admitted(Stage.ACTIVE,false),cancelled=admitted(Stage.ACTIVE,false);
  for(String move:List.of("BED_CHANGE","TRANSFERRED"))refused("transfer_is_not_a_release",()->beds().release(manager,UUID.randomUUID(),s.assignment(),move,without("URGENT_TRANSFER"),now));
  refused("death_not_recorded",()->beds().release(manager,UUID.randomUUID(),s.assignment(),"DECEASED",now));
  refused("not_an_urgent_transfer",()->beds().release(manager,UUID.randomUUID(),s.assignment(),"DISCHARGED",without("URGENT_TRANSFER"),now));
  try(Connection c=admin()){for(Stay x:List.of(s,cancelled))
   exec(c,"INSERT INTO adt_fluid_balance_entries(tenant_id,facility_id,entry_id,command_id,encounter_id,patient_id,direction,description,volume_ml,measured_at,recorded_by,recorded_at) VALUES(?,?,gen_random_uuid(),gen_random_uuid(),?,?,'IN','synthetic water',200,?,gen_random_uuid(),?)",tenant,fac,x.encounter(),x.patient(),Timestamp.from(now),Timestamp.from(now));}
  refused("waiting_for_cashier",()->beds().release(manager,UUID.randomUUID(),s.assignment(),"ASSIGNED_IN_ERROR",now)); // the patient was cared for here
  UUID o=signed(cancelled,"ADMISSION_CANCELLED");
  refused("waiting_for_cashier",()->adt(charge).confirmOutcome(charge,UUID.randomUUID(),o,now));
  refused("not_an_urgent_transfer",()->adt(charge).confirmOutcome(charge,UUID.randomUUID(),o,without("URGENT_TRANSFER"),now));
  signed(s,"DECEASED");
  assertFalse(beds().release(manager,UUID.randomUUID(),s.assignment(),"DECEASED",now)); // recorded: never waits
  assertEquals(0L,inBed(s));assertEquals(1L,inBed(cancelled));
 }
 @Test void aPlainDischargeIsNoUrgentTransfer()throws Exception{
  ready();Stay s=admitted(Stage.DISCHARGED,true);UUID o=signed(s,"DISCHARGED");
  refused("not_an_urgent_transfer",()->adt(charge).confirmOutcome(charge,UUID.randomUUID(),o,without("URGENT_TRANSFER"),now));
  assertEquals(1L,inBed(s));
 }
 @Test void vitalSignsAndNotesOfTheStayAreCareToo()throws Exception{
  ready();Stay measured=admitted(Stage.ACTIVE,false),before=admitted(Stage.ACTIVE,false);
  visitEvent(measured,"observation.capture_numeric",now.plusSeconds(60));visitEvent(before,"observation.capture_numeric",now.minusSeconds(3600)); // measured before the bed was given
  refused("waiting_for_cashier",()->beds().release(manager,UUID.randomUUID(),measured.assignment(),"ASSIGNED_IN_ERROR",now.plusSeconds(120)));
  assertFalse(beds().release(manager,UUID.randomUUID(),before.assignment(),"ASSIGNED_IN_ERROR",now.plusSeconds(120)));
 }
 private void visitEvent(Stay s,String action,Instant at)throws SQLException{
  try(Connection c=admin()){
   exec(c,"INSERT INTO medicuria_longitudinal_cases_quarantine(tenant_id,facility_id,patient_id,encounter_id,revision,key_id,encrypted_snapshot,audit_head) VALUES(?,?,?,?,1,'test',decode(repeat('00',29),'hex'),repeat('0',64))",tenant,fac,s.patient(),s.encounter());
   exec(c,"INSERT INTO medicuria_longitudinal_events_quarantine(tenant_id,facility_id,patient_id,encounter_id,revision,command_id,actor_id,action,occurred_at,previous_hash,state_digest,event_hash) VALUES(?,?,?,?,1,gen_random_uuid(),gen_random_uuid(),?,?,repeat('0',64),repeat('0',64),repeat('1',64))",tenant,fac,s.patient(),s.encounter(),action,Timestamp.from(at));
  }
 }
 @Test void aTransferWithoutANewBedIsRefusedByTheDatabaseEvenWhenTheRuleIsOff()throws Exception{
  ready();rule(false);Stay s=admitted(Stage.ACTIVE,false);
  try(Connection c=scoped(manager).open()){
   exec(c,"UPDATE bed_assignments SET release_command_id=gen_random_uuid(),released_at=clock_timestamp(),released_by=?,release_reason='TRANSFERRED' WHERE assignment_id=?",manager.actorId(),s.assignment());
   assertEquals("23514",assertThrows(SQLException.class,c::commit).getSQLState());
  }
  assertEquals(1L,inBed(s));
 }
 @Test void aHospitalThatSwitchesTheRuleOffNeverWaits()throws Exception{
  ready();rule(false);Stay s=admitted(Stage.DISCHARGED,true);UUID o=signed(s,"DISCHARGED");
  assertEquals("NOT_NEEDED",payment(s));
  adt(charge).confirmOutcome(charge,UUID.randomUUID(),o,now);
  assertEquals(0L,inBed(s));assertEquals(0,asked.get());assertNull(basis(s));
  assertEquals("false",str("SELECT discharge_payment_required::text FROM bed_assignments WHERE encounter_id=?",s.encounter()));
 }
 @Test void theDatabaseRefusesTheReleaseThatAskedNobody()throws Exception{
  ready();Stay s=admitted(Stage.ACTIVE,false);
  try(Connection c=scoped(manager).open()){
   exec(c,"UPDATE bed_assignments SET release_command_id=gen_random_uuid(),released_at=clock_timestamp(),released_by=?,release_reason='DISCHARGED' WHERE assignment_id=?",manager.actorId(),s.assignment());
   assertEquals("23514",assertThrows(SQLException.class,c::commit).getSQLState());
  }
  assertEquals(1L,inBed(s));
  billing.set(PAID);beds().release(manager,UUID.randomUUID(),s.assignment(),"DISCHARGED",now);
  assertThrows(SQLException.class,()->{try(Connection c=admin()){exec(c,"DELETE FROM discharge_payment_checks WHERE encounter_id=?",s.encounter());}});
 }
}
