package org.medicuria.triage;

import java.time.Clock;
import java.util.*;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;

/**
 * Live routine payment clearance of one triage visit, owned by M19. M03 asks only for a routine call and never for emergency care.
 * An outage, a missing setting or a malformed answer is UNAVAILABLE and is never a clearance.
 */
@FunctionalInterface public interface TriagePaymentClearance {
 record Answer(String state,boolean cleared,String reference){
  public static final Answer UNAVAILABLE=new Answer("UNAVAILABLE",false,null);
  /** The decision matrix is fixed: M03 accepts a clearance only with one of these states. NOT_REQUIRED is the facility's approved M19 policy. */
  static final Set<String> CLEARED=Set.of("PAID","INSURED","CREDIT","EXEMPT","NOT_REQUIRED"),OPEN=Set.of("NO_ACCOUNT","NO_CHARGE","UNPAID","PARTIAL","DISPUTED","UNVERIFIED_ELECTRONIC","UNAVAILABLE");
  public Answer{
   if(!(cleared?CLEARED:OPEN).contains(state)||cleared&&reference==null||reference!=null&&!TriageCase.safe(reference,120))throw new IllegalArgumentException("payment clearance answer");
  }
 }
 Answer current(TrustedAccessContext actor,UUID patient,UUID caseId);

 TriagePaymentClearance UNCONFIGURED=(a,p,c)->Answer.UNAVAILABLE;
 String PREFIX="MEDICURIA_M03_CLEARANCE_";
 Set<String> PERMISSIONS=Set.of("m19:clearance_read");

 /** Reads M19 over HTTPS with a service identity that holds only m19:clearance_read. With no setting at all the routine call stays refused. */
 static TriagePaymentClearance configured(Map<String,String> env,UUID cell,UUID tenant,Clock clock){
  if(env.keySet().stream().noneMatch(k->k.startsWith(PREFIX)))return UNCONFIGURED;
  return over(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock));
 }
 static TriagePaymentClearance over(ServiceReader m19){
  return (actor,patient,caseId)->{
   try{
    if(!(m19.get(actor,"/api/v1/operations/M19/billing/clearance/visits/"+caseId+"?patientRef="+patient).orElse(null) instanceof Map<?,?> m)
       ||!caseId.toString().equals(m.get("visitRef"))||!(m.get("state") instanceof String state)||!(m.get("cleared") instanceof Boolean cleared))return Answer.UNAVAILABLE;
    return new Answer(state,cleared,m.get("decisionRef") instanceof String ref?ref:null);
   }catch(RuntimeException refused){return Answer.UNAVAILABLE;}
  };
 }
}
