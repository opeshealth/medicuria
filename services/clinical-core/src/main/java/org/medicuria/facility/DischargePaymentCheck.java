package org.medicuria.facility;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * The last step of a discharge, the one that frees the bed, waits for the cashier (V1231, hospital rule discharge.payment_before_bed_release). Billing is
 * asked outside any transaction; the decision is stored with the release, and the database refuses a release without it.
 */
final class DischargePaymentCheck {
 private DischargePaymentCheck(){}
 static final String WAITING="waiting_for_cashier",SILENT="billing_not_answering",NOT_A_TRANSFER="not_an_urgent_transfer",DEATH_MISSING="death_not_recorded",NIGHT_CLOSED="night_release_closed";
 /** SQL on an alias o or x with tenant, facility and encounter: care was given during this admission (V1231, V1321). */
 static String care(String alias){return "bed_stay_has_care("+alias+".tenant_id,"+alias+".facility_id,"+alias+".encounter_id)";}
 private static final Set<String> BASES=Set.of("URGENT_TRANSFER","BILLING_SILENT","NIGHT_RELEASE");
 /** The person's own ground to free the bed without the cashier, always with a reason. */
 record Without(String basis,String reason){
  Without{
   if(basis==null||!BASES.contains(basis)||reason==null||reason.strip().length()<3||reason.length()>500)throw new IllegalArgumentException("withoutPayment");
   reason=reason.strip();
  }
  /** The optional "withoutPayment" object of a request: exactly a basis and a reason. */
  static Without of(Object raw){
   if(raw==null)return null;
   if(!(raw instanceof Map<?,?> m)||!Set.of("basis","reason").equals(m.keySet())||!(m.get("basis") instanceof String basis)||!(m.get("reason") instanceof String reason))throw new IllegalArgumentException("withoutPayment");
   return new Without(basis,reason);
  }
 }
 record Decision(UUID patient,UUID encounter,String basis,String billingState,String billingRef,String reason,DischargePaymentClearance.Night night){
  Decision(UUID patient,UUID encounter,String basis,String billingState,String billingRef,String reason){this(patient,encounter,basis,billingState,billingRef,reason,null);}
 }

 static boolean applies(Connection c,TrustedAccessContext a) throws SQLException {return WorkflowRules.on(c,a,WorkflowRule.DISCHARGE_PAYMENT_BEFORE_BED_RELEASE);}

 /** Settled: free the bed. Urgent transfer: never asks, and only for a patient sent to another hospital ({@code transfer}: the outcome names it). Billing silent: only with a reason, and only while it really is silent.
  *  Night: with a reason, during the hours billing states, because nobody who may release a patient is there; the debt stays owed. Otherwise the bed waits. */
 static Decision decide(DischargePaymentClearance billing,TrustedAccessContext a,UUID patient,UUID encounter,boolean transfer,Without without){
  if(without!=null&&"URGENT_TRANSFER".equals(without.basis())&&!transfer)throw new BedOccupancyJdbc.Refused(NOT_A_TRANSFER);
  if(without!=null&&"URGENT_TRANSFER".equals(without.basis()))return new Decision(patient,encounter,without.basis(),null,null,without.reason());
  DischargePaymentClearance.Answer x=billing.current(a,patient,encounter);
  if(x.cleared())return new Decision(patient,encounter,"CLEARED",x.state(),x.reference(),null);
  if(x.answered()&&without!=null&&"NIGHT_RELEASE".equals(without.basis())){
   if(!x.wardMayRelease())throw new BedOccupancyJdbc.Refused(NIGHT_CLOSED);
   return new Decision(patient,encounter,"NIGHT_RELEASE",x.state(),x.reference(),without.reason(),x.night());
  }
  if(x.answered())throw new BedOccupancyJdbc.Refused(WAITING);
  if(without==null)throw new BedOccupancyJdbc.Refused(SILENT);
  return new Decision(patient,encounter,"BILLING_SILENT",null,null,without.reason());
 }
 /**
  * Stores why the patient may leave: billing said cleared, or a person released the patient without payment and gave a reason. It is written before the
  * bed is freed.
  */
 static void record(Connection c,TrustedAccessContext a,UUID command,Decision d,Instant now) throws SQLException {
  try(PreparedStatement s=c.prepareStatement("INSERT INTO discharge_payment_checks (tenant_id,facility_id,check_id,release_command_id,encounter_id,basis,billing_state,billing_ref,reason,decided_by,decided_at,night_hour,night_from_hour,night_until_hour) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")){
   s.setQueryTimeout(5);
   s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());s.setObject(3,UUID.randomUUID());s.setObject(4,command);s.setObject(5,d.encounter());s.setString(6,d.basis());
   s.setString(7,d.billingState());s.setString(8,d.billingRef());s.setString(9,d.reason());s.setObject(10,a.actorId());s.setTimestamp(11,Timestamp.from(now));
   // The database checks a night release against these hours (V1397).
   DischargePaymentClearance.Night n=d.night();
   s.setObject(12,n==null?null:n.hour(),Types.SMALLINT);s.setObject(13,n==null?null:n.fromHour(),Types.SMALLINT);s.setObject(14,n==null?null:n.untilHour(),Types.SMALLINT);
   s.executeUpdate();
  }
  FacilityAudit.done(c,a,d.patient(),"M04","CLEARED".equals(d.basis())?"discharge.payment_cleared":"discharge.without_payment",command);
 }
}
