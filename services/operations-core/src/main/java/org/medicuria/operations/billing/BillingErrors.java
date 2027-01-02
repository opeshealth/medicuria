package org.medicuria.operations.billing;

import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import org.springframework.core.Ordered;
import org.springframework.core.annotation.Order;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;

/** Redacted M19 error mapping; database trigger codes (m19_*) become stable 409 codes, never SQL text. */
@RestControllerAdvice(assignableTypes={BillingApi.class,PrintApi.class,RelayApi.class,ExpenseApi.class,InvoiceAdjustmentApi.class,LedgerReportApi.class,DepositApi.class,CorrectionRequestApi.class,ServicePaymentsApi.class,PharmacyBatchCostApi.class,PharmacyCoverApi.class,CounterSaleApi.class})
@Order(Ordered.HIGHEST_PRECEDENCE)
public class BillingErrors {
 private static final Pattern CODE=Pattern.compile("(m19_[a-z_]+)");
 @ExceptionHandler(BillingException.class)
 public ResponseEntity<Map<String,Object>> billing(BillingException ex){
  Map<String,Object> body=new java.util.LinkedHashMap<>(ex.details());body.put("error",ex.getMessage());
  return ResponseEntity.status(ex.status()).body(body);
 }
 /** A rule the database refused: its own m19_* code when the message carries one, else a general conflict. Never the SQL text. */
 @ExceptionHandler(DataIntegrityViolationException.class)
 public ResponseEntity<Map<String,String>> integrity(DataIntegrityViolationException ex){
  for(Throwable t=ex;t!=null;t=t.getCause()){
   String m=t.getMessage();
   if(m!=null){Matcher x=CODE.matcher(m);if(x.find())return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error",x.group(1)));}
  }
  return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error","billing_integrity_conflict"));
 }
 /** Deferred rules (balanced journals) are checked at commit, so their refusal arrives here and not as an integrity error. */
 @ExceptionHandler(org.springframework.transaction.TransactionSystemException.class)
 public ResponseEntity<Map<String,String>> commitFailed(org.springframework.transaction.TransactionSystemException ex){
  for(Throwable t=ex;t!=null;t=t.getCause()){
   String m=t.getMessage();
   if(m!=null){Matcher x=CODE.matcher(m);if(x.find())return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error",x.group(1)));}
  }
  org.medicuria.operations.api.FailureLog.logFailure(ex);
  return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error","billing_unavailable"));
 }
 @ExceptionHandler(DataAccessException.class)
 public ResponseEntity<Map<String,String>> unavailable(DataAccessException ex){
  org.medicuria.operations.api.FailureLog.logFailure(ex);
  return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error","billing_unavailable"));
 }
}
