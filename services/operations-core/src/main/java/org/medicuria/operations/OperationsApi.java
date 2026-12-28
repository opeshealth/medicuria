package org.medicuria.operations;

import java.util.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.domain.ModuleCatalog;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Common addresses of the operations modules. The person's rights are read again for every request, not taken from the token alone. Documents are
 * printed and signed through their own checked addresses, so those steps are refused here.
 */
@RestController
@RequestMapping("/api/v1/operations")
public final class OperationsApi {
 private final WorkforceAdmission admission;
 private final OperationsStore store;
 private final ProcurementDecisions purchases;
 public OperationsApi(WorkforceAdmission admission,OperationsStore store){this(admission,store,null);}
 @Autowired public OperationsApi(WorkforceAdmission admission,OperationsStore store,ProcurementDecisions purchases){
  this.admission=admission;this.store=store;this.purchases=purchases;
 }
 public record NewItem(String recordType,Map<String,Object> fields,UUID commandId){}
 public record TransitionItem(String action,long expectedVersion,Map<String,Object> fields,UUID commandId){}
 @GetMapping("/catalog")
 public Collection<ModuleCatalog.Module> catalog(@AuthenticationPrincipal Jwt jwt){
  admission.requireAuthoritativeGrant(jwt);
  return ModuleCatalog.all().values();
 }
 @GetMapping("/{module}/items")
 public List<OperationWorkflow.Item> list(@PathVariable String module,@RequestParam(defaultValue="50")int limit,
   @RequestParam(defaultValue="0")int offset,@AuthenticationPrincipal Jwt jwt){
  return store.list(admission.requireAuthoritativeGrant(jwt),module,limit,offset);
 }
 @GetMapping("/{module}/items/{itemId}")
 public OperationWorkflow.Item one(@PathVariable String module,@PathVariable UUID itemId,
  @AuthenticationPrincipal Jwt jwt){
  return store.one(admission.requireAuthoritativeGrant(jwt),module,itemId);
 }
 @PostMapping("/{module}/items")
 @ResponseStatus(HttpStatus.CREATED)
 public OperationWorkflow.Item create(@PathVariable String module,@RequestBody NewItem request,
  @AuthenticationPrincipal Jwt jwt){
  if(request==null||request.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  return store.create(admission.requireAuthoritativeGrant(jwt),module,request);
 }
 @GetMapping("/{module}/items/{itemId}/details")
 public Map<String,Object> details(@PathVariable String module,@PathVariable UUID itemId,
  @AuthenticationPrincipal Jwt jwt){
  return store.details(admission.requireAuthoritativeGrant(jwt),module,itemId);
 }
 @PostMapping("/{module}/items/{itemId}/transitions")
 public OperationWorkflow.Item transition(@PathVariable String module,@PathVariable UUID itemId,
  @RequestBody TransitionItem request,@AuthenticationPrincipal Jwt jwt){
  if(request==null||request.commandId()==null||request.expectedVersion()<1)
   throw new WorkflowViolation("invalid_transition");
  // A print event is recorded only together with the rendition it releases (DocumentPrintApi).
  if("M31".equals(module)&&"PRINT".equals(request.action()))
   throw new WorkflowViolation("document_print_release_required");
  // A document is signed or amended only from its stored content (DocumentSigningApi), never from a typed digest.
  if("M31".equals(module)&&request.action()!=null&&Set.of("SIGN","RESIGN","AMEND").contains(request.action()))
   throw new WorkflowViolation("document_signing_review_required");
  var actor=admission.requireAuthoritativeGrant(jwt);
  // The person who asked for a purchase is told of the decision, in the same transaction.
  if(ProcurementDecisions.decides(module,request.action()))return purchases.decide(actor,itemId,request);
  return store.transition(actor,module,itemId,request);
 }
 @GetMapping("/M22/items/{itemId}/balances")
 public List<OperationsStore.StockBalanceView> balances(@PathVariable UUID itemId,
   @AuthenticationPrincipal Jwt jwt){
  return store.balances(admission.requireAuthoritativeGrant(jwt),itemId);
 }
 @PostMapping("/M22/items/{itemId}/movements")
 public OperationsStore.StockBalanceView moveStock(@PathVariable UUID itemId,
   @RequestBody OperationsStore.StockMovementRequest request,
   @AuthenticationPrincipal Jwt jwt){
  return store.moveStock(admission.requireAuthoritativeGrant(jwt),itemId,request);
 }
}
