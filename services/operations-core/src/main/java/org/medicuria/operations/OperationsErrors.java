package org.medicuria.operations;

import java.util.Map;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Turns a refused rule or a database refusal into a stable code and status that the screens can explain. An internal message never leaves the service.
 */
@RestControllerAdvice
public class OperationsErrors {
 private static final Map<String,String> RETIRED=Map.of("m22_item_retired","item_retired","m22_bin_retired","bin_retired",
  "m22_stock_left_on_shelf","item_stock_remains","stock_retirements_open","already_retired","m22_recalled_batch_held","batch_recalled",
  "m25_vehicle_on_trip","vehicle_on_trip","mortuary_police_clearance_required","mortuary_police_clearance_required");
 /** The code of a V1316 rule (something is out of use) when that is what the database refused, else the given code. */
 static String retiredOr(DataIntegrityViolationException ex,String otherwise){
  String cause=String.valueOf(ex.getMessage());
  for(var known:RETIRED.entrySet())if(cause.contains(known.getKey()))return known.getValue();
  return otherwise;
 }
 /** Status of a refused rule. A code that is not listed answers 403, so a new code needs its line here when it means something else. */
 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String,String>> denied(WorkflowViolation ex){
  String code=ex.getMessage();
  HttpStatus status=switch(code){
   case "stale_version","idempotency_collision","idempotency_result_superseded",
        "planner_lease_held","planner_lease_lost","asset_already_under_service","asset_already_linked","plan_exists_use_new_version",
        "policy_decision_pending","plan_decision_pending","decision_already_made","evidence_already_used",
        "reference_already_recorded","cost_already_recorded","evidence_request_already_decided",
        "evidence_request_already_pending","facility_profile_unchanged","evidence_item_version_changed",
        "evidence_not_issued","evidence_claim_changed","setting_proposal_open","setting_already_decided",
        "recall_already_open","recall_already_closed","recall_already_answered","recall_answers_waiting","recall_stock_still_held",
        "batch_recalled","recall_answer_above_received","pharmacist_decision_required","disposal_already_open","intake_already_decided",
        "document_not_signed","document_version_superseded","document_not_printable","document_signature_revoked",
        "document_signature_unverified","document_rendition_not_stored","document_print_release_required",
        "document_signing_review_required","document_countersignature_missing","signature_provider_disabled","document_not_reviewed","document_content_changed",
        "document_signature_digest_mismatch","document_amendment_not_stored","document_print_kind_invalid","document_content_frozen","document_template_definition_missing",
        "invalid_transition","item_stock_remains","open_work_confirm_required","already_retired","not_retired","item_retired","bin_retired","supplier_documents_expired","item_code_exists","item_name_exists","change_waiting_confirmation","second_person_required","no_active_incident","incident_closed","signer_credential_exists","signer_credential_missing","signer_credential_decided","signature_already_recorded","signature_already_revoked","document_integrity_failed","payment_required","payment_price_missing","vehicle_out_of_service","vehicle_fault_open","vehicle_on_trip","vehicle_check_required","vehicle_out_of_service_reason","vehicle_fault_open_reason","vehicle_check_required_reason","delegation_overlaps","audience_has_nobody","mortuary_body_not_matched","mortuary_identity_required","mortuary_police_clearance_required","mortuary_head_doctor_authorises"->HttpStatus.CONFLICT;
   case "invalid_request","invalid_facility_profile","invalid_document_content","required_document_field_missing","invalid_print_request","invalid_signing_settings","signer_key_validity_too_long","invalid_signing_request",
        "invalid_template_definition","invalid_mortuary_action","invalid_mortuary_reference",
        "missing_required_identifier","invalid_mortuary_intake","invalid_limit","invalid_range","invalid_horizon",
        "invalid_interval","invalid_setting_value","setting_order_invalid","invalid_calibration_interval","invalid_schedule","invalid_timezone","invalid_service_type",
        "invalid_calendar_rule","invalid_calibration_time","invalid_amount","invalid_currency","invalid_reference_kind",
        "invalid_issuer","invalid_threshold","invalid_grace","invalid_escalation","idempotency_key_required",
        "invalid_acknowledgement_note","acknowledgement_note_required","invalid_read_request","invalid_admin_record","attachment_too_large","invalid_document","document_too_large","document_type_refused","content_digest_mismatch","reason_required","invalid_evidence_request","evidence_reject_reason_required","evidence_reason_required","invalid_casualty","invalid_payment_reason","invalid_vehicle_reason","due_in_past","period_in_past","date_in_future","answer_required","invalid_decision_note"->HttpStatus.BAD_REQUEST;
   case "not_found"->HttpStatus.NOT_FOUND;
   case "picked_jobs_without_holder"->HttpStatus.UNPROCESSABLE_ENTITY;
   case "workforce_grant_source_not_integrated","database_role_denied","evidence_issuer_not_configured","evidence_signing_not_configured","evidence_settings_not_approved","external_integration_not_connected",
        "esignature_provider_not_configured","esignature_provider_invalid_response","native_signing_not_configured","native_signing_unavailable","signing_clock_fault","patient_identity_unavailable","patient_identity_gate_not_configured","patient_identity_stale","document_store_not_configured","document_store_unavailable"->HttpStatus.SERVICE_UNAVAILABLE;
   default->HttpStatus.FORBIDDEN;
  };
  // A refusal about one line of a delivery says which line, beside the same code.
  return ResponseEntity.status(status).body(ex.line()==null?Map.of("error",code):Map.of("error",code,"line",String.valueOf(ex.line())));
 }
 /** A database constraint refused the write: 409 with a stable code. */
 @ExceptionHandler(DataIntegrityViolationException.class)
 public ResponseEntity<Map<String,String>> conflict(DataIntegrityViolationException ex){
  // The V1316 rules on items, stores and bins out of use answer with their own code; everything else keeps the general one.
  // Never expose IDs, death records or underlying database constraint statements.
  return ResponseEntity.status(HttpStatus.CONFLICT)
    .body(Map.of("error",retiredOr(ex,"mortuary_or_resource_integrity_conflict")));
 }
 /**
  * Last resort for anything no handler above names: this service's error shape, no class name, message or stack trace in the answer (the trace stays in the server log).
  * Framework, servlet, I/O and security exceptions are passed on untouched so their own status (404, 405, 415, 401, 403 ...) is unchanged.
  */
 @ExceptionHandler(Exception.class)
 public ResponseEntity<Map<String,String>> unexpected(Exception e)throws Exception{
  if(e instanceof org.springframework.web.ErrorResponse||e instanceof org.springframework.beans.TypeMismatchException||e instanceof org.springframework.validation.BindException
     ||e instanceof jakarta.servlet.ServletException||e instanceof java.io.IOException||e.getClass().getName().startsWith("org.springframework.security.")
     ||org.springframework.core.annotation.AnnotatedElementUtils.hasAnnotation(e.getClass(),org.springframework.web.bind.annotation.ResponseStatus.class))throw e;
  org.medicuria.operations.api.FailureLog.logFailure(e);
  return ResponseEntity.status(500).header("Cache-Control","no-store").body(Map.of("error","internal_error"));
 }
 /** Any other database failure answers 503, without details. */
 @ExceptionHandler(DataAccessException.class)
 public ResponseEntity<Map<String,String>> databaseUnavailable(DataAccessException ex){
  org.medicuria.operations.api.FailureLog.logFailure(ex);
  return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error","operations_unavailable"));
 }
}
