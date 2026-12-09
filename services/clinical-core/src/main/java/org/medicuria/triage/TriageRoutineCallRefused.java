package org.medicuria.triage;

/** A routine call that must wait: the first look is missing or the payment is not cleared. Nothing was changed. */
public final class TriageRoutineCallRefused extends RuntimeException {
 public static final String FIRST_LOOK="first_look_required",NOT_CLEARED="payment_not_cleared",UNAVAILABLE="payment_clearance_unavailable";
 /** The consultation fee of this visit is not set up in M19: the routine call waits and the administrator is told; emergencies are not affected. */
 public static final String FEE_NOT_CONFIGURED="consultation_fee_not_configured";
 /** Internal signal: the case is routine and screened, so the gateway must now ask M19 outside the case transaction. */
 static final String ASK="payment_clearance_needed";
 TriageRoutineCallRefused(String code){super(code,null,false,false);}
 public String code(){return getMessage();}
}
