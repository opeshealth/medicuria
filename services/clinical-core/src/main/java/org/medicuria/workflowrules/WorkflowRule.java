package org.medicuria.workflowrules;

import java.util.*;

/**
 * Every two-person check and workflow blocker of the clinical service that a hospital switches on or off (V504, V505, V509). The triage second-clinician check lives in OrderFlowSettings (V503). The same keys and defaults are in
 * the SQL function {@code clinical_workflow_rule_catalogue()}; WorkflowRulesPgIntegrationTest fails when the two differ. A new rule is added here,
 * in a migration that replaces the catalogue function, and in {@code registers/facility-settings.d/workflow-rules.json} for the settings screen.
 */
public enum WorkflowRule {
 /** A routine patient is called from the triage queue only after a first look. */
 TRIAGE_FIRST_LOOK_BEFORE_CALL("triage.first_look_before_call",true),
 /** A routine patient is called, and reaches the doctor, only once payment is cleared. An emergency never waits for payment, whatever this says. */
 TRIAGE_PAYMENT_BEFORE_CONSULTATION("triage.payment_before_consultation",true),
 /** A routine patient reaches the doctor's queue only through triage. Off: staff may send a patient straight to the doctor. */
 TRIAGE_TRIAGE_BEFORE_CONSULTATION("triage.triage_before_consultation",true),
 /** A routine patient reaches the doctor's queue only once the nurse has signed the triage assessment. */
 TRIAGE_SIGNED_ASSESSMENT_BEFORE_CONSULTATION("triage.signed_assessment_before_consultation",true),
 /** Standard M01 registration records the patient's sex (male or female) (V505). Off: it may be left not recorded and completed later. Emergency intake
  *  never needs it, whatever this says. */
 REGISTRATION_SEX_REQUIRED("registration.sex_required",true),
 /** M05: a clinical note is signed only after a second clinician (not the author) has reviewed it and marked it ready to sign (V509). Off, the
  *  default: the author may also sign their own draft alone ("Sign and finish"); the review path stays available. The signing-authority registry
  *  gate (NoteSigningPolicy) applies either way. */
 NOTES_SIGNING_REQUIRES_SECOND_REVIEW("notes.signing_requires_second_review",false);

 private final String key;private final boolean defaultOn;
 WorkflowRule(String key,boolean defaultOn){this.key=key;this.defaultOn=defaultOn;}
 public String key(){return key;}
 public boolean defaultOn(){return defaultOn;}

 private static final Map<String,WorkflowRule> BY_KEY;
 static{Map<String,WorkflowRule> m=new LinkedHashMap<>();for(WorkflowRule r:values())m.put(r.key,r);BY_KEY=Collections.unmodifiableMap(m);}
 /** The rule with this key, if there is one. */
 public static Optional<WorkflowRule> of(String key){return Optional.ofNullable(key==null?null:BY_KEY.get(key));}
}
