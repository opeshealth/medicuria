package org.medicuria.operations.devices;

import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.medicuria.operations.domain.WorkflowViolation;

/** M36-only error mapping (leaves the shared OperationsErrors untouched). Never echoes identifiers or SQL. */
@RestControllerAdvice(assignableTypes=M36Api.class)
@Order(Ordered.HIGHEST_PRECEDENCE)
public class M36Errors {
 private static final Set<String> CONFLICT=Set.of("stale_version","idempotency_collision","raw_digest_conflict","decision_already_made",
  "invalid_state_transition","model_not_approved","approved_mapping_required","device_not_active","association_overlap",
  "open_association_must_end_first","location_required","reason_required","reading_reason_not_releasable",
  "verified_association_required","device_retired","gateway_key_required","diagnostic_already_open","diagnostic_not_picked_up",
  "diagnostic_closed","diagnostic_expired","requester_cannot_report","maker_checker_denied","reviewer_must_be_independent");
 private static final Pattern DB_CODE=Pattern.compile("(m36_[a-z_]+)");
 @ExceptionHandler(WorkflowViolation.class)
 public ResponseEntity<Map<String,String>> denied(WorkflowViolation ex){
  String c=ex.getMessage();
  HttpStatus s=CONFLICT.contains(c)?HttpStatus.CONFLICT
   :c.startsWith("invalid_")||c.equals("idempotency_key_required")?HttpStatus.BAD_REQUEST
   :c.equals("not_found")?HttpStatus.NOT_FOUND
   :c.equals("database_role_denied")?HttpStatus.SERVICE_UNAVAILABLE:HttpStatus.FORBIDDEN;
  return ResponseEntity.status(s).body(Map.of("error",c));
 }
 @ExceptionHandler(HttpMessageNotReadableException.class)
 public ResponseEntity<Map<String,String>> unreadable(HttpMessageNotReadableException ex){
  return ResponseEntity.badRequest().body(Map.of("error","invalid_request"));
 }
 /** A rule the database refused: its own code when the message carries one, else a general conflict. */
 @ExceptionHandler(DataIntegrityViolationException.class)
 public ResponseEntity<Map<String,String>> integrity(DataIntegrityViolationException ex){
  Throwable t=ex;String code=null;
  while(t!=null&&code==null){
   Matcher m=t.getMessage()==null?null:DB_CODE.matcher(t.getMessage());
   if(m!=null&&m.find())code=m.group(1);
   t=t.getCause();
  }
  return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error",code==null?"m36_integrity_conflict":code));
 }
 @ExceptionHandler(DataAccessException.class)
 public ResponseEntity<Map<String,String>> unavailable(DataAccessException ex){
  org.medicuria.operations.api.FailureLog.logFailure(ex);
  return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error","operations_unavailable"));
 }
}
