package org.medicuria.operations.certificates;

import java.util.Map;
import java.util.Set;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.medicuria.operations.OperationsErrors;
import org.medicuria.operations.domain.WorkflowViolation;

/** Certificate-scoped error mapping (does not touch the shared OperationsErrors). Unknown codes fall back to the shared mapping. */
@RestControllerAdvice(assignableTypes=CertificateApi.class)
@Order(Ordered.HIGHEST_PRECEDENCE)
public class CertificateErrors {
 private static final Set<String> BAD=Set.of("invalid_death_certificate","death_time_required","death_time_in_future","invalid_place_of_death",
  "invalid_manner_of_death","invalid_pregnancy_status","autopsy_status_required","immediate_cause_required","invalid_cause_chain",
  "invalid_icd10_format","invalid_contributing_conditions","amendment_reason_required","invalid_amendment_reason","invalid_referral",
  "invalid_medical_certificate","invalid_certificate_kind","certificate_period_required","invalid_certificate_period","certificate_period_too_long",
  "extension_reason_required","invalid_extension_reason","invalid_diagnosis","invalid_remarks","void_reason_required","invalid_print_template",
  "invalid_locale","invalid_print_request","invalid_verification_code","missing_required_identifier","idempotency_key_required");
 private static final Set<String> CONFLICT=Set.of("stale_version","idempotency_collision","death_certificate_exists","certificate_already_signed",
  "certificate_not_signed","certificate_superseded","certificate_voided","referral_not_required","referral_already_recorded",
  "invalid_state_transition","template_active_exists");
 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String,String>> denied(WorkflowViolation ex){
  String c=ex.getMessage();
  if("print_template_not_configured".equals(c))return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error",c,"reason","template_not_approved"));
  if(CONFLICT.contains(c))return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error",c));
  if(BAD.contains(c))return ResponseEntity.status(HttpStatus.BAD_REQUEST).body(Map.of("error",c));
  return new OperationsErrors().denied(ex);
 }
 @ExceptionHandler(DataIntegrityViolationException.class)
 public ResponseEntity<Map<String,String>> integrity(DataIntegrityViolationException ex){
  return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error","certificate_integrity_conflict"));
 }
}
