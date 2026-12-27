package org.medicuria.operations;

import java.util.Map;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.billing.BillingAdmission;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Facility settings of one operations module. Same verified-JWT and live workforce-grant admission as every operations API,
 * through the admission that owns the module's permissions: M19 permissions (m19:*) are admitted only by the billing admission,
 * because the shared operations admission keeps just the permissions of the modules it serves and would drop m19:read and m19:config
 * (every M19 settings read was refused with capability_denied). Neither admission widens what the token and the live grant allow.
 */
@RestController
@RequestMapping("/api/v1/operations/{module}/facility-settings")
public final class FacilitySettingsApi {
 /** One admission: a verified JWT to the actor of its current workforce grant. */
 interface Admit{OperationWorkflow.Actor admit(Jwt jwt);}
 private final Admit staff,billing;private final FacilitySettings settings;
 public FacilitySettingsApi(WorkforceAdmission admission,BillingAdmission billingAdmission,FacilitySettings settings){
  this.staff=admission::requireAuthoritativeGrant;this.billing=billingAdmission::requireAuthoritativeGrant;this.settings=settings;
 }
 /** The admission whose permission set contains the module's read and edit permissions. */
 static OperationWorkflow.Actor admit(String module,Jwt jwt,Admit staff,Admit billing){
  return ("M19".equals(module)?billing:staff).admit(jwt);
 }
 /** The same admission for the history of the settings ({@link FacilitySettingHistoryApi}). */
 OperationWorkflow.Actor admit(String module,Jwt jwt){return admit(module,jwt,staff,billing);}
 @GetMapping
 public Map<String,Object> view(@PathVariable String module,@AuthenticationPrincipal Jwt jwt){
  return settings.view(admit(module,jwt,staff,billing),module);
 }
 @PostMapping("/{key}")
 public Map<String,Object> change(@PathVariable String module,@PathVariable String key,@RequestBody FacilitySettings.Change body,@AuthenticationPrincipal Jwt jwt){
  return settings.change(admit(module,jwt,staff,billing),module,key,body);
 }
 /** Approve or reject a proposed change (V656, and since V1666 the switching off of any second-person rule); never by the person who proposed it. */
 @PostMapping("/proposals/{proposalId}/decision")
 public Map<String,Object> decide(@PathVariable String module,@PathVariable java.util.UUID proposalId,@RequestBody FacilitySettings.ProposalDecision body,@AuthenticationPrincipal Jwt jwt){
  return settings.decide(admit(module,jwt,staff,billing),module,proposalId,body);
 }
}
