package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.http.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * What billing still holds under one patient record, for the person who decides whether that record is closed by a merge: two counts, no amount
 * and no bill. A bill counts while money is owed on it or services wait to be billed; a deposit while part of it is not used or given back.
 */
@RestController
public final class MergeCheckApi {
 static final String RIGHT="m19:merge_check";
 private static final String T="medicuria_operations.";
 private final BillingAdmission admission;private final BillingCore core;
 public MergeCheckApi(BillingAdmission admission,BillingCore core){this.admission=admission;this.core=core;}

 @GetMapping("/api/v1/operations/M19/billing/merge-check/{patientRef}")
 public ResponseEntity<Map<String,Object>> check(@PathVariable UUID patientRef,@AuthenticationPrincipal Jwt jwt){
  return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(counts(admission.requireAuthoritativeGrant(jwt),patientRef));
 }
 Map<String,Object> counts(OperationWorkflow.Actor a,UUID patient){
  a.require(RIGHT);
  return core.scoped(a,()->Map.of("OPEN_BILL",count(a,patient,"m19_accounts a WHERE a.cell_id=? AND a.facility_id=? AND a.patient_ref=? AND ("+
    "EXISTS(SELECT 1 FROM "+T+"m19_invoices i WHERE i.cell_id=a.cell_id AND i.facility_id=a.facility_id AND i.account_id=a.account_id AND (i.status='DRAFT' OR (i.status='ISSUED' AND i.paid_minor+i.payer_settled_minor<i.total_minor))) "+
    "OR EXISTS(SELECT 1 FROM "+T+"m19_charges c WHERE c.cell_id=a.cell_id AND c.facility_id=a.facility_id AND c.account_id=a.account_id AND c.status IN('CALCULATED','POSTED')))"),
   "DEPOSIT",count(a,patient,"m19_folio_deposits d JOIN "+T+"m19_accounts a ON a.cell_id=d.cell_id AND a.facility_id=d.facility_id AND a.account_id=d.account_id "+
    "WHERE a.cell_id=? AND a.facility_id=? AND a.patient_ref=? AND d.amount_minor>d.applied_minor+d.refunded_minor")));
 }
 private Long count(OperationWorkflow.Actor a,UUID patient,String from){
  return core.jdbc.queryForObject("SELECT count(*) FROM "+T+from,Long.class,a.cell(),a.facility(),patient);
 }
}
