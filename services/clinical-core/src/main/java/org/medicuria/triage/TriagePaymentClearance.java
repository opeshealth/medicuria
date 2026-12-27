package org.medicuria.triage;

import java.time.Clock;
import java.util.*;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;

/**
 * Live routine payment clearance of one triage visit, owned by M19. M03 asks only for a routine call and never for emergency care.
 * A missing setting or a malformed answer is UNAVAILABLE and is never a clearance. When billing does not answer at all, the hospital chooses
 * ({@value #SILENT_SETTING}): the patient goes on and is marked TO_BE_PAID (default), or waits. Which states clear a call is facility policy.
 */
@FunctionalInterface public interface TriagePaymentClearance {
 record Answer(String state,boolean cleared,String reference){
  /** The M19 clearance vocabulary. Which of these states let a routine call go ahead is a facility setting (see {@link Policy}), not code. */
  static final Set<String> M19_STATES=Set.of("PAID","INSURED","CREDIT","EXEMPT","NOT_REQUIRED","NO_ACCOUNT","NO_CHARGE","UNPAID","PARTIAL","DISPUTED","UNVERIFIED_ELECTRONIC",
   // the visit arrived but the hospital has not set up its consultation fee (M19 V486): it clears only when M19 itself says cleared=true
   // (M19 setting missing_consultation_fee_holds_patient = 0)
   "FEE_NOT_CONFIGURED",
   // M19's emergency pay-later decision at reception (charge point RECEPTION): it clears only when M19 itself says cleared=true.
   "PAY_LATER");
  /** Local states that are never a clearance. */
  static final Set<String> NEVER_CLEARED=Set.of("UNAVAILABLE","POLICY_NOT_CONFIGURED");
  public static final Answer UNAVAILABLE=new Answer("UNAVAILABLE",false,null);
  /** The facility has not set which payment states clear a routine call: routine calls are refused, emergencies still bypass. */
  public static final Answer POLICY_NOT_CONFIGURED=new Answer("POLICY_NOT_CONFIGURED",false,null);
  /** Local M03 state (V1152): reception deferred an emergency visit's payment under the stamped facility rule. Cleared without an M19 reference;
   *  the arrival row and its audit are the reference. Never an M19 answer. */
  static final String EMERGENCY_DEFERRED="EMERGENCY_PAYMENT_DEFERRED";
  /** Local M03 state: billing did not answer and the hospital lets the patient go on. The fee is still owed. Never an M19 answer. */
  public static final Answer TO_BE_PAID=new Answer("TO_BE_PAID",true,null);
  private static boolean local(String state){return EMERGENCY_DEFERRED.equals(state)||"TO_BE_PAID".equals(state);}
  public Answer{
   if(state==null||!(M19_STATES.contains(state)||NEVER_CLEARED.contains(state)||local(state))
    ||cleared&&(NEVER_CLEARED.contains(state)||reference==null&&!local(state))||reference!=null&&!TriageCase.safe(reference,120))throw new IllegalArgumentException("payment clearance answer");
  }
 }
 /**
  * Facility payment policy: the M19 states that clear a routine triage call. Read from the governed facility setting
  * {@value #POLICY_SETTING} (comma-separated M19 states), set by the hospital administrator. Absent, empty or containing
  * an unknown state means not configured, and routine calls are refused.
  */
 record Policy(Set<String> clearedStates){
  public Policy{
   clearedStates=Set.copyOf(clearedStates);
   if(clearedStates.isEmpty()||!Answer.M19_STATES.containsAll(clearedStates)||clearedStates.contains(FEE_NOT_CONFIGURED))throw new IllegalArgumentException("payment policy");
  }
  static Optional<Policy> from(Map<String,String> env){
   String raw=env.get(POLICY_SETTING);
   if(raw==null||raw.isBlank())return Optional.empty();
   var states=new HashSet<String>();
   for(String part:raw.split(",")){String v=part.trim();if(v.isEmpty())continue;if(!Answer.M19_STATES.contains(v)||v.equals(FEE_NOT_CONFIGURED))return Optional.empty();states.add(v);}
   return states.isEmpty()?Optional.empty():Optional.of(new Policy(states));
  }
 }
 String POLICY_SETTING="MEDICURIA_M03_PAYMENT_CLEARED_STATES";
 /** Installation setting: what happens to a routine patient while billing does not answer. HOLD waits; anything else, or nothing, goes on. */
 String SILENT_SETTING="MEDICURIA_M03_BILLING_NOT_ANSWERING";
 static boolean goesOnWhenSilent(Map<String,String> env){String v=env.get(SILENT_SETTING);return v==null||!v.strip().equalsIgnoreCase("HOLD");}
 /** M19 answers it when the arrival was captured but the hospital has not set up the consultation fee. A facility cannot list it as clearing here:
  *  whether such a patient goes on or waits is the M19 setting missing_consultation_fee_holds_patient, answered as cleared true or false. */
 String FEE_NOT_CONFIGURED="FEE_NOT_CONFIGURED";
 /** M19's emergency pay-later decision (V1277, charge point RECEPTION). Cleared only when M19 answers cleared=true. */
 String PAY_LATER="PAY_LATER";
 /** A transfer or mobile payment the cashier recorded and nobody has checked yet. Cleared only when M19 answers cleared=true, which its setting
  *  consultation_accepts_unverified_transfer decides. The state is kept on the case, so everybody sees that the check is still to be done. */
 String UNCHECKED_TRANSFER="UNVERIFIED_ELECTRONIC";
 Answer current(TrustedAccessContext actor,UUID patient,UUID caseId);

 TriagePaymentClearance UNCONFIGURED=(a,p,c)->Answer.UNAVAILABLE;
 String PREFIX="MEDICURIA_M03_CLEARANCE_";
 Set<String> PERMISSIONS=Set.of("m19:clearance_read");

 /**
  * Reads M19 over HTTPS with a service identity that holds only m19:clearance_read. With no M19 setting at all the routine call stays refused
  * as unavailable; with M19 set but no facility payment policy it is refused as policy not configured.
  */
 static TriagePaymentClearance configured(Map<String,String> env,UUID cell,UUID tenant,Clock clock){
  if(env.keySet().stream().noneMatch(k->k.startsWith(PREFIX)))return UNCONFIGURED;
  var policy=Policy.from(env);
  if(policy.isEmpty())return (a,p,c)->Answer.POLICY_NOT_CONFIGURED;
  return over(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),policy.get(),goesOnWhenSilent(env));
 }
 /** A routine call is cleared only when M19 says cleared AND the facility policy lists the state. Either one saying no keeps the call refused. */
 static TriagePaymentClearance over(ServiceReader m19,Policy policy){return over(m19,policy,false);}
 /** {@code goOn}: a routine patient goes on, marked TO_BE_PAID, while billing does not answer. An answer that is not understood never clears. */
 static TriagePaymentClearance over(ServiceReader m19,Policy policy,boolean goOn){
  if(policy==null)return (a,p,c)->Answer.POLICY_NOT_CONFIGURED;
  return (actor,patient,caseId)->{
   Object answer;
   try{answer=m19.get(actor,"/api/v1/operations/M19/billing/clearance/visits/"+caseId+"?patientRef="+patient).orElse(null);}
   catch(RuntimeException silent){
    System.getLogger("m03.clearance").log(System.Logger.Level.WARNING,"billing did not answer the payment check ("+silent.getClass().getSimpleName()+" "+String.valueOf(silent.getMessage())+"): the patient "+(goOn?"goes on and is marked to be paid":"waits"));
    return goOn?Answer.TO_BE_PAID:Answer.UNAVAILABLE;
   }
   try{
    if(!(answer instanceof Map<?,?> m)
       ||!caseId.toString().equals(m.get("visitRef"))||!(m.get("state") instanceof String state)||!Answer.M19_STATES.contains(state)||!(m.get("cleared") instanceof Boolean cleared))return Answer.UNAVAILABLE;
    String ref=m.get("decisionRef") instanceof String r?r:null;
    if(cleared&&ref==null)return Answer.UNAVAILABLE;
    // M19's cleared flag is authoritative for its own pay-later decision, for a fee nobody set and for a recorded transfer not checked yet (its own settings decide); every other state must also be listed in the facility policy.
    return new Answer(state,cleared&&(policy.clearedStates().contains(state)||PAY_LATER.equals(state)||FEE_NOT_CONFIGURED.equals(state)||UNCHECKED_TRANSFER.equals(state)),ref);
   }catch(RuntimeException refused){System.getLogger("m03.clearance").log(System.Logger.Level.WARNING,"payment clearance read refused: "+refused.getClass().getSimpleName()+" "+String.valueOf(refused.getMessage()));return Answer.UNAVAILABLE;}
  };
 }
}
