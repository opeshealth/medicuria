package org.medicuria.operations.blood;

import java.util.Map;
import java.util.Set;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.medicuria.operations.OperationsErrors;
import org.medicuria.operations.domain.WorkflowViolation;

/** M15-scoped error mapping (does not touch the shared OperationsErrors). Unknown codes fall back to the shared mapping. */
@RestControllerAdvice(assignableTypes={BloodApi.class,BloodRequestApi.class,BloodStayEnd.class,BloodDonorApi.class})
@Order(Ordered.HIGHEST_PRECEDENCE)
public class BloodErrors {
 private static final Set<String> CONFLICT=Set.of("stale_version","idempotency_collision","idempotency_result_superseded","invalid_state_transition",
  "maker_checker_denied","unit_expired","screening_incomplete","incompatible_unit","crossmatch_incompatible","crossmatch_evidence_required",
  "patient_grouping_evidence_required","patient_grouping_conflict","evidence_revoked_or_expired","bedside_identity_mismatch","bedside_mismatch_unresolved","bedside_checker_must_be_independent",
  "bedside_checks_complete","bedside_checks_incomplete","reaction_already_open","no_open_reaction","reaction_report_too_late","reaction_review_pending","storage_not_approved",
  "ward_receipt_already_recorded","custody_receiver_not_on_shift","custody_receiver_must_be_independent","second_person_required","proposal_already_decided","policy_already_revoked","lab_result_already_decided","lab_result_expired",
  "emergency_unit_not_allowed","emergency_release_used","emergency_release_already_signed","emergency_release_already_reviewed","second_check_not_needed","payment_required","payment_price_missing",
  "bag_ref_taken","donor_not_eligible","donor_correction_after_eligibility","nothing_to_correct");
 /** Configured-policy gaps: the workflow is blocked until an independent authority loads reviewed data. */
 private static final Set<String> NOT_CONFIGURED=Set.of("compatibility_policy_not_configured","screening_policy_not_configured","storage_policy_not_configured","emergency_units_not_configured");
 private static final Set<String> BAD=Set.of("invalid_blood_donor","invalid_blood_action","invalid_blood_reference","missing_required_identifier","idempotency_key_required","invalid_limit","invalid_range","invalid_reaction_detail","blood_request_patient_mismatch","refusal_reason_required","blood_product_not_offered","blood_units_over_maximum","blood_sample_validity_too_long","emergency_reason_required","invalid_payment_reason");
 /** A missing blood policy is told apart (reason policy_not_configured), so the screen can say what the hospital must still set up. */
 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String,String>> denied(WorkflowViolation ex){
  String c=ex.getMessage();
  if(NOT_CONFIGURED.contains(c))return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error",c,"reason","policy_not_configured"));
  if(CONFLICT.contains(c))return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error",c));
  if("invalid_blood_policy".equals(c))return ResponseEntity.status(HttpStatus.UNPROCESSABLE_ENTITY).body(Map.of("error",c));
  if(BAD.contains(c))return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error",c));
  return new OperationsErrors().denied(ex);
 }
 @ExceptionHandler(DataIntegrityViolationException.class)
 public ResponseEntity<Map<String,String>> integrity(DataIntegrityViolationException ex){
  return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error","blood_integrity_conflict"));
 }
 @ExceptionHandler(DataAccessException.class)
 public ResponseEntity<Map<String,String>> unavailable(DataAccessException ex){
  org.medicuria.operations.api.FailureLog.logFailure(ex);
  return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error","operations_unavailable"));
 }
}
