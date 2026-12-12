package org.medicuria.operations.approvals;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.util.*;
import java.util.function.Function;
import org.medicuria.operations.WorkforceAdmission;
import org.medicuria.operations.billing.BillingAdmission;
import org.medicuria.operations.billing.BillingCore;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/**
 * GET /api/v1/operations/approvals/pending: items waiting for the CALLER's decision across operations-core modules (M19 configuration drafts,
 * refunds, expenses, coverages, discounts, disputes and submitted cash drawers; M15 blood-bank policy proposals; M22 stock adjustments).
 * Read-only: no state changes, so no Idempotency-Key, version or outbox. Decisions stay on each module's own route.
 *
 * <p>Admission: the caller is admitted through both operations admissions (the shared one and the M19 billing one, see FacilitySettingsApi),
 * and the permissions they grant are united only when both resolve to the same person, cell and facility. Neither admission widens the token
 * or the live workforce grant. If neither admits the caller, the first refusal is returned. All reads run in one scoped transaction on the
 * least-privileged runtime role with the cell and facility set, so FORCE RLS confines every source to the caller's facility.
 */
@RestController
@RequestMapping("/api/v1/operations/approvals")
public final class ApprovalsInboxApi {
 private final WorkforceAdmission staff;private final BillingAdmission billing;private final BillingCore core;private final JdbcTemplate jdbc;
 private final Function<String,String> env;
 public ApprovalsInboxApi(WorkforceAdmission staff,BillingAdmission billing,BillingCore core,JdbcTemplate jdbc){
  this.staff=staff;this.billing=billing;this.core=core;this.jdbc=jdbc;this.env=System::getenv;
 }

 /** The caller with the union of the permissions both admissions grant (same person, cell, facility only). */
 static OperationWorkflow.Actor admit(java.util.function.Supplier<OperationWorkflow.Actor> first,java.util.function.Supplier<OperationWorkflow.Actor> second){
  OperationWorkflow.Actor a=null,b=null;RuntimeException refused=null;
  try{a=first.get();}catch(WorkflowViolation e){refused=e;}
  try{b=second.get();}catch(WorkflowViolation e){if(refused==null)refused=e;}
  if(a==null&&b==null)throw refused==null?new WorkflowViolation("identity_denied"):refused;
  if(a==null)return b;
  if(b==null)return a;
  if(!a.actor().equals(b.actor())||!a.cell().equals(b.cell())||!a.facility().equals(b.facility()))return a;
  Set<String> all=new HashSet<>(a.permissions());all.addAll(b.permissions());
  return new OperationWorkflow.Actor(a.actor(),a.cell(),a.facility(),all);
 }

 @GetMapping("/pending")
 public ResponseEntity<Map<String,Object>> pending(@RequestParam(required=false) Integer limit,@AuthenticationPrincipal Jwt jwt){
  int max=ApprovalsInbox.limit(limit);
  OperationWorkflow.Actor a=admit(()->staff.requireAuthoritativeGrant(jwt),()->billing.requireAuthoritativeGrant(jwt));
  List<ApprovalsInbox.Source> sources=ApprovalsInbox.sourcesFor(a.permissions(),env);
  List<ApprovalsInbox.Item> items=sources.isEmpty()?List.of():core.scoped(a,()->{
   List<ApprovalsInbox.Item> out=new ArrayList<>();
   for(ApprovalsInbox.Source s:sources){
    Object[] args=s.extraCaller()?new Object[]{a.cell(),a.facility(),a.actor(),a.actor(),max}:new Object[]{a.cell(),a.facility(),a.actor(),max};
    for(Map<String,Object> r:jdbc.queryForList(s.sql(),args))
     out.add(new ApprovalsInbox.Item(s.module(),s.kind(),String.valueOf(r.get("id")),(String)r.get("title"),(String)r.get("detail"),
      (UUID)r.get("created_by"),instant(r.get("created_at")),s.link()));
   }
   return out;
  });
  Map<String,Object> body=new LinkedHashMap<>(ApprovalsInbox.merge(a.actor(),items,max));
  body.put("sources",sources.stream().map(ApprovalsInbox.Source::kind).distinct().toList());
  return ResponseEntity.ok().header("Cache-Control","no-store").body(body);
 }

 private static Instant instant(Object v){
  if(v==null)return null;
  if(v instanceof Timestamp t)return t.toInstant();
  if(v instanceof OffsetDateTime o)return o.toInstant();
  if(v instanceof Instant i)return i;
  return Instant.parse(v.toString());
 }
}
