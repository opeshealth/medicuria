package org.medicuria.triage;

/** A routine call that must wait: the first look is missing or the payment is not cleared. Nothing was changed. */
public final class TriageRoutineCallRefused extends RuntimeException {
 public static final String FIRST_LOOK="first_look_required",NOT_CLEARED="payment_not_cleared",UNAVAILABLE="payment_clearance_unavailable";
 /** Internal signal: the case is routine and screened, so the gateway must now ask M19 outside the case transaction. */
 static final String ASK="payment_clearance_needed";
 TriageRoutineCallRefused(String code){super(code,null,false,false);}
 public String code(){return getMessage();}
}
