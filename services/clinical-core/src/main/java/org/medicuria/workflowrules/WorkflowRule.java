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
 /** The person who sent an emergency handover may also accept it (V1231). On by default (owner, 22 December 2026): one person may be alone on duty. Off: somebody else accepts it. */
 TRIAGE_EMERGENCY_HANDOVER_SAME_PERSON("triage.emergency_handover_same_person",true),
 /** Standard M01 registration records the patient's sex (male or female) (V505). Off: it may be left not recorded and completed later. Emergency intake
  *  never needs it, whatever this says. */
 REGISTRATION_SEX_REQUIRED("registration.sex_required",true),
 /** A clinician's note needs a second person's review before it can be signed (V513). Off by default (owner, 13 Dec 2026): the
  *  author signs alone, but only when the author holds the separate "note.single_sign" capability; trainees and students, who
  *  do not hold it, still need a senior. The decision is stamped on the note at creation, so a later change never rewrites a note. */
 NOTE_SECOND_REVIEW_REQUIRED("note.second_review_required",false),
 /** An emergency visit confirmed at reception (visit type EMERGENCY or payment intent EMERGENCY_PAY_LATER) does not wait for the cashier (V1152).
  *  On by default since V1231 (owner, 22 December 2026: an emergency never waits for payment). Triage is never bypassed by this rule. The database stamps the rule on the arrival when identity is confirmed, so a later
  *  change never rewrites a visit; the gate reads the stamp, not this enum. */
 RECEPTION_EMERGENCY_VISIT_BYPASSES_PAYMENT("reception.emergency_visit_bypasses_payment",true),
 /** A prescriber confirms having read the patient's recorded allergies before signing a prescription (V1211). Asked when an allergy is recorded, or when the allergies were never assessed (V1217).
  *  The database stamps the rule on the reading, so a later change never rewrites it. */
 PRESCRIPTION_ALLERGIES_READ_BEFORE_SIGNING("prescription.allergies_read_before_signing",true),
 /** When safety information is missing or cannot be known, the same prescriber may go on by naming what is missing (V1217). On by default (owner, 22 December 2026).
  *  Off: the prescription waits until the information is recorded. A known allergy or interaction conflict is never this rule. */
 PRESCRIPTION_UNKNOWN_INPUTS_DOCTOR_MAY_PROCEED("prescription.unknown_inputs_doctor_may_proceed",true),
 /** A bed is given, and a patient moved to another bed, only once consent to admission is recorded (V1216). Off by default (owner, 22 December 2026). */
 ADMISSION_CONSENT_REQUIRED("admission.consent_required",false),
 /** A patient is placed in a ward only by a person named for that ward (V1222). Off by default: any holder of bed:assign places in every ward of the facility,
  *  so a new ward is usable at once; a revoked grant still refuses. The database stamps the rule on the placement. */
 ADMISSION_WARD_GRANT_REQUIRED("admission.ward_grant_required",false),
 /** The bed of an inpatient who leaves is freed only once billing is settled (V1231). On by default (owner, 22 December 2026). Off: it is freed at once.
  *  The doctor's discharge, a death and an urgent transfer never wait. A release in error waits once care was recorded. When billing does not answer the ward goes on with a recorded reason. The database
  *  stamps the rule on the stay it ends. */
 DISCHARGE_PAYMENT_BEFORE_BED_RELEASE("discharge.payment_before_bed_release",true),
 /** M11 (V1249): an outpatient's sample is taken only once the test is paid. An admitted patient, an emergency and an urgent order never wait. Imaging keeps its own setting, payment_before_scan. */
 LAB_PAYMENT_BEFORE_COLLECTION("lab.payment_before_collection",true),
 /** M11 (V1445): a critical value also reaches the doctor now responsible for the visit and a colleague who follows the result. On by default. The doctor who asked is always told. */
 LAB_CRITICAL_TELLS_RESPONSIBLE_DOCTOR("lab.critical_tells_responsible_doctor",true),
 /** M11 (V1445): a critical value of a patient in a bed also reaches the nurses on duty for that bed. On by default. */
 LAB_CRITICAL_TELLS_WARD_NURSES("lab.critical_tells_ward_nurses",true),
 /** M10 (V1396): a planned antenatal visit is charged when the woman arrives and starts only once it is paid. Off by default. Recording a visit is never refused;
  *  an admitted woman, an emergency and a woman in labour never wait. */
 MATERNITY_PAYMENT_BEFORE_VISIT("maternity.payment_before_visit",false),
 /** M10 (V1396): a planned birth is charged when it is planned, and the woman is received for it only once it is paid. Off by default. A labour or a birth under way never waits. */
 MATERNITY_PAYMENT_BEFORE_PLANNED_BIRTH("maternity.payment_before_planned_birth",false),
 /** M10 (V1385): a handover goes on when no published shift covers the nurse, or the roster cannot be read, and says so. On by default: work never stops
  *  on an empty roster. Off: the sender and the receiver need a published shift. A nurse whom HR has stopped is refused in both cases. */
 NURSING_HANDOVER_WITHOUT_VERIFIED_SHIFT("nursing.handover_without_verified_shift",true),
 /** M10 (V1455): a nursing task is given, taken and recorded as done or not done when no published shift covers the nurse, or the roster cannot be read. On by default.
  *  Off: a published shift is needed. The shift is recorded when there is one. A nurse whom HR has stopped is refused in both cases, and a different person still verifies. */
 NURSING_TASK_WITHOUT_VERIFIED_SHIFT("nursing.task_without_verified_shift",true),
 /** M10 (V1500): a handover nobody accepted yet may be withdrawn, with a reason, by another person who may hand patients over. On by default: a patient has one open handover at a time,
  *  and its sender and receiver may both have gone home. Off: the sender only. Accepting stays with the named receiver. The database stamps the rule on the withdrawal. */
 NURSING_HANDOVER_WITHDRAWN_BY_COLLEAGUE("nursing.handover_withdrawn_by_colleague",true),
 // The doctor finishes alone (V1219; owner, 22 December 2026: the doctor has the final say on their notes, results, consultations and treatment).
 // Each rule below asks for a second person at one step, and is off until a hospital switches it on. The step still needs its own right, and the
 // record always names who did it. The database reads the same rule and stamps it on the row.
 /** The signer's professional registration must be recorded and checked before a note is signed. Off: the right of the approved job signs, listed as not verified. */
 NOTE_REGISTRATION_BEFORE_SIGNING("note.registration_before_signing",false),
 /** Somebody else approves the admission a doctor asked for. */
 ENCOUNTER_ADMISSION_SECOND_PERSON("encounter.admission_second_person",false),
 /** Somebody else accepts the transfer a doctor asked for. */
 ENCOUNTER_TRANSFER_SECOND_PERSON("encounter.transfer_second_person",false),
 /** Somebody else confirms the outcome of a stay (discharge, against advice, death, cancelled). */
 ENCOUNTER_OUTCOME_SECOND_PERSON("encounter.outcome_second_person",false),
 /** Somebody else confirms the outcome of an emergency case. */
 EMERGENCY_OUTCOME_SECOND_PERSON("emergency.outcome_second_person",false),
 /** Somebody else verifies a measurement. */
 OBSERVATION_VERIFICATION_SECOND_PERSON("observation.verification_second_person",false),
 /** Somebody else acknowledges the alert of a critical measurement. */
 OBSERVATION_ALERT_SECOND_PERSON("observation.alert_second_person",false),
 /** Somebody else approves a critical limit or another measurement rule that a person proposed (V1220). */
 OBSERVATION_POLICY_SECOND_PERSON("observation.policy_second_person",false),
 /** Somebody else confirms an allergy reconciliation. */
 ALLERGY_RECONCILIATION_SECOND_PERSON("allergy.reconciliation_second_person",false),
 /** Somebody else confirms a medicines reconciliation. */
 MEDICATION_RECONCILIATION_SECOND_PERSON("medication.reconciliation_second_person",false),
 /** Somebody else checks a high-alert prescription before it is signed. The automatic allergy, interaction and dose checks and the pharmacist's checks are not this rule. */
 MEDICATION_HIGH_ALERT_SECOND_CHECK("medication.high_alert_second_check",false),
 /** M09 (V1390): a second person confirms a dose given without scanning, before it is given. On by default. Off: the nurse who states why no scan was made goes on alone. A controlled
  *  medicine, and one the administration policy names, always keep their witness. The database stamps the rule on the check and on the dose record. */
 MEDICATION_MANUAL_DOSE_SECOND_PERSON("medication.manual_dose_second_person",true),
 /** M09 (V1500): the form of a dose asks for the batch number and expiry. On by default, as before. Off: they may be left empty. What was written is always kept. */
 MEDICATION_DOSE_BATCH_AND_EXPIRY("medication.dose_batch_and_expiry",true),
 /** A second reader verifies an imaging report. Off: the radiologist who wrote it may verify it. */
 IMAGING_REPORT_SECOND_READER("imaging.report_second_reader",false),
 /** The hospital director may read the signed notes of a patient (V1453). Closed by default (owner, 24 December 2026). Open: reading only, never a confidential note, and every
  *  opening is in the audit log. Only an administrator who is not the director changes it. An unreadable rule is closed. */
 NOTE_DIRECTOR_READS("note.director_reads",false);

 private final String key;private final boolean defaultOn;
 WorkflowRule(String key,boolean defaultOn){this.key=key;this.defaultOn=defaultOn;}
 public String key(){return key;}
 public boolean defaultOn(){return defaultOn;}

 private static final Map<String,WorkflowRule> BY_KEY;
 static{Map<String,WorkflowRule> m=new LinkedHashMap<>();for(WorkflowRule r:values())m.put(r.key,r);BY_KEY=Collections.unmodifiableMap(m);}
 /** The rule with this key, if there is one. */
 public static Optional<WorkflowRule> of(String key){return Optional.ofNullable(key==null?null:BY_KEY.get(key));}
}
