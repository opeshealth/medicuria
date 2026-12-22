package org.medicuria.workflowrules;

import java.util.*;

/**
 * Every two-person check and workflow blocker of the clinical service that a hospital switches on or off (V504, V505). The triage second-clinician check lives in OrderFlowSettings (V503). The same keys and defaults are in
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
 /** A clinician's note needs a second person's review before it can be signed (V513). Off by default (owner, 13 Dec 2026): the
  *  author signs alone, but only when the author holds the separate "note.single_sign" capability; trainees and students, who
  *  do not hold it, still need a senior. The decision is stamped on the note at creation, so a later change never rewrites a note. */
 NOTE_SECOND_REVIEW_REQUIRED("note.second_review_required",false),
 /** An emergency visit confirmed at reception (visit type EMERGENCY or payment intent EMERGENCY_PAY_LATER) does not wait for the cashier (V1152).
  *  Off by default. Triage is never bypassed by this rule. The database stamps the rule on the arrival when identity is confirmed, so a later
  *  change never rewrites a visit; the gate reads the stamp, not this enum. */
 RECEPTION_EMERGENCY_VISIT_BYPASSES_PAYMENT("reception.emergency_visit_bypasses_payment",false),
 /** A prescriber confirms having read the patient's recorded allergies before signing a prescription (V1211). Asked only when an allergy is recorded.
  *  The database stamps the rule on the reading, so a later change never rewrites it. */
 PRESCRIPTION_ALLERGIES_READ_BEFORE_SIGNING("prescription.allergies_read_before_signing",true),
 /** A bed is given, and a patient moved to another bed, only once consent to admission is recorded (V1216). Off by default (owner, 22 December 2026). */
 ADMISSION_CONSENT_REQUIRED("admission.consent_required",false);

 private final String key;private final boolean defaultOn;
 WorkflowRule(String key,boolean defaultOn){this.key=key;this.defaultOn=defaultOn;}
 public String key(){return key;}
 public boolean defaultOn(){return defaultOn;}

 private static final Map<String,WorkflowRule> BY_KEY;
 static{Map<String,WorkflowRule> m=new LinkedHashMap<>();for(WorkflowRule r:values())m.put(r.key,r);BY_KEY=Collections.unmodifiableMap(m);}
 /** The rule with this key, if there is one. */
 public static Optional<WorkflowRule> of(String key){return Optional.ofNullable(key==null?null:BY_KEY.get(key));}
}
