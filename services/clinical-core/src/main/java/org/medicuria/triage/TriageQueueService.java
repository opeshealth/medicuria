package org.medicuria.triage;
import org.medicuria.security.*;
import java.util.*;
/** M03 queue operations: administrative ordering only. Clinical priority is set by clinicians elsewhere. */
public final class TriageQueueService {
 /** Refusal code: the facility has not set which payment states clear a routine call. Emergencies are not affected. */
 public static final String POLICY_NOT_CONFIGURED="payment_policy_not_configured";
 public TriageCase enqueue(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,UUID station){
  return TriageMutation.change(a,e,c,q,"triage:queue","QUEUE_ENQUEUE",d->{d.require(TriageCase.Stage.ARRIVED);if(station==null)throw new IllegalArgumentException("station required");d.station=station;d.stage=TriageCase.Stage.WAITING;});
 }
 public TriageCase call(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:queue","QUEUE_CALL",d->{d.require(TriageCase.Stage.WAITING);d.requireNotHeld();if(d.paused)throw new IllegalStateException("queue paused");d.stage=TriageCase.Stage.CALLED;});
 }
 /** Emergency intake, an emergency first look or an open manual escalation: care is never held for payment. */
 static boolean emergency(TriageCase c){
  return TriageIntakeService.emergencyIntake(c.metadata().get("intakeKind"))||"EMERGENCY".equals(c.metadata().get("firstLook"))||c.escalationReason()!=null;
 }
 /**
  * What a step changes in the emergency mark the payment rule reads: true marked, false withdrawn, null nothing. Only a corrected first look withdraws
  * it: an escalation that was dealt with was an emergency all the same. The screens raise an escalation with the reason of an emergency first look, to
  * tell the doctor; that one belongs to the first look, so it does not keep the mark when the look was wrong. It stays open until a person resolves it.
  */
 static Boolean emergencyMark(TriageCase before,TriageCase after){
  boolean was=before!=null&&emergency(before),is=emergency(after);
  String earlier=before==null?null:before.metadata().get("firstLook"),look=after.metadata().get("firstLook");
  if(is&&(!was||"EMERGENCY".equals(look)&&!"EMERGENCY".equals(earlier)))return true;
  if(!"EMERGENCY".equals(earlier)||!"NO_EMERGENCY_SIGNS".equals(look))return null;
  boolean ofTheLook=before.escalationReason()!=null&&before.escalationReason().equals(before.metadata().get("firstLookReason"));
  return !is||ofTheLook&&!TriageIntakeService.emergencyIntake(after.metadata().get("intakeKind"))?false:null;
 }
 /** Routine call in the decided order: emergency bypass, then the first look, then the payment. The payment facts used are part of the audited case. */
 public TriageCase call(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,TriagePaymentClearance.Answer payment){
  return call(a,e,c,q,payment,true,true);
 }
 /** The payment state recorded when the hospital does not require payment before a routine call (workflow rule triage.payment_before_consultation off). */
 public static final String PAYMENT_NOT_REQUIRED="NOT_REQUIRED";
 /**
  * As above, with the hospital's workflow rules (V504): {@code firstLookRequired} is triage.first_look_before_call and {@code paymentRequired} is
  * triage.payment_before_consultation. A rule that is off is skipped and recorded on the case, so the audit shows why the call went ahead.
  */
 public TriageCase call(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,TriagePaymentClearance.Answer payment,boolean firstLookRequired,boolean paymentRequired){
  return TriageMutation.change(a,e,c,q,"triage:queue","QUEUE_CALL",d->{
   d.require(TriageCase.Stage.WAITING);d.requireNotHeld();if(d.paused)throw new IllegalStateException("queue paused");
   if(emergency(c))record(d,q,"EMERGENCY_BYPASS",null);
   else if(!paymentRequired){
    if(firstLookRequired&&!d.metadata.containsKey("firstLook"))throw new TriageRoutineCallRefused(TriageRoutineCallRefused.FIRST_LOOK);
    record(d,q,PAYMENT_NOT_REQUIRED,null);
   }
   else{
    if(firstLookRequired&&!d.metadata.containsKey("firstLook"))throw new TriageRoutineCallRefused(TriageRoutineCallRefused.FIRST_LOOK);
    if(payment==null)throw new TriageRoutineCallRefused(TriageRoutineCallRefused.ASK);
    if(!payment.cleared())throw new TriageRoutineCallRefused(switch(payment.state()){
     case "UNAVAILABLE"->TriageRoutineCallRefused.UNAVAILABLE;
     case "POLICY_NOT_CONFIGURED"->POLICY_NOT_CONFIGURED;
     case "FEE_NOT_CONFIGURED"->TriageRoutineCallRefused.FEE_NOT_CONFIGURED;
     default->TriageRoutineCallRefused.NOT_CLEARED;});
    record(d,q,payment.state(),payment.reference());
   }
   d.stage=TriageCase.Stage.CALLED;
  });
 }
 private static void record(TriageMutation.Draft d,TriageCommand q,String state,String reference){
  d.metadata("paymentState",state,40);d.metadata("paymentCheckedAt",q.trustedNow().toString(),48);
  if(reference==null)d.metadata.remove("paymentReference");else d.metadata("paymentReference",reference,120);
 }
 /** Shows the cashier-pending state in the queue. It keeps the place of the patient and never authorizes a call by itself. */
 public TriageCase recordPaymentCheck(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,TriagePaymentClearance.Answer payment){
  return TriageMutation.change(a,e,c,q,"triage:queue","PAYMENT_CHECK",d->{d.require(TriageCase.Stage.ARRIVED,TriageCase.Stage.WAITING);record(d,q,payment.state(),payment.reference());});
 }
 /** Safety screening before any financial restriction. It may be repeated; an earlier EMERGENCY is withdrawn only with a recorded reason. */
 public TriageCase firstLook(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String outcome){
  return TriageMutation.change(a,e,c,q,"triage:assess","FIRST_LOOK",d->{
   d.require(TriageCase.Stage.ARRIVED,TriageCase.Stage.WAITING,TriageCase.Stage.CALLED);
   if(!Set.of("EMERGENCY","NO_EMERGENCY_SIGNS").contains(outcome))throw new IllegalArgumentException("first look outcome");
   if(outcome.equals("EMERGENCY")||"EMERGENCY".equals(d.metadata.get("firstLook"))){TriageMutation.requireRationale(q);d.metadata("firstLookReason",q.rationale(),500);}
   d.metadata("firstLook",outcome,40);d.metadata("firstLookAt",q.trustedNow().toString(),48);
  });
 }
 public TriageCase recall(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:queue","QUEUE_RECALL",d->{d.require(TriageCase.Stage.CALLED);d.metadata("recallAt",q.trustedNow().toString(),48);});
 }
 public TriageCase returnToWaiting(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:queue","QUEUE_RETURN",d->{d.require(TriageCase.Stage.CALLED);TriageMutation.requireRationale(q);d.stage=TriageCase.Stage.WAITING;d.metadata("returnReason",q.rationale(),500);});
 }
 public TriageCase pause(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:queue","QUEUE_PAUSE",d->{d.require(TriageCase.Stage.WAITING,TriageCase.Stage.CALLED);if(d.paused)throw new IllegalStateException("already paused");TriageMutation.requireRationale(q);d.paused=true;d.metadata("pauseReason",q.rationale(),500);});
 }
 public TriageCase resume(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:queue","QUEUE_RESUME",d->{d.require(TriageCase.Stage.WAITING,TriageCase.Stage.CALLED);if(!d.paused)throw new IllegalStateException("not paused");d.paused=false;});
 }
 public TriageCase moveStation(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,UUID station){
  return TriageMutation.change(a,e,c,q,"triage:queue","QUEUE_MOVE_STATION",d->{d.require(TriageCase.Stage.WAITING,TriageCase.Stage.CALLED);if(station==null||station.equals(d.station))throw new IllegalArgumentException("new station required");TriageMutation.requireRationale(q);d.station=station;d.metadata("stationMoveReason",q.rationale(),500);});
 }
 public TriageCase recordPatientUnavailable(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:queue","QUEUE_PATIENT_UNAVAILABLE",d->{d.require(TriageCase.Stage.CALLED);TriageMutation.requireRationale(q);d.stage=TriageCase.Stage.WAITING;d.paused=true;d.metadata("unavailableReason",q.rationale(),500);});
 }
 /** The patient left the waiting room before being seen: the case ends with the reason. An emergency is ended by an outcome, never here. */
 public TriageCase recordPatientLeft(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:queue",TriageCaseEnd.LEFT,d->{d.requireOpen();if(emergency(c))throw new IllegalStateException("an emergency needs an outcome");TriageMutation.requireRationale(q);TriageCaseEnd.close(d,q.rationale());});
 }
 public TriageCase placeSafetyHold(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:manage","SAFETY_HOLD",d->{d.requireOpen();if(d.hold)throw new IllegalStateException("already held");TriageMutation.requireRationale(q);d.hold=true;d.metadata("safetyHoldReason",q.rationale(),500);});
 }
 public TriageCase releaseSafetyHold(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:manage","SAFETY_HOLD_RELEASE",d->{d.requireOpen();if(!d.hold)throw new IllegalStateException("not held");TriageMutation.requireRationale(q);d.hold=false;d.metadata("safetyReleaseReason",q.rationale(),500);});
 }
}
