package org.medicuria.operations.billing;

import java.util.*;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.domain.OperationWorkflow;

/** M19 outbox relay administration: consumer configuration (maker-checker), delivery/dead-letter views and audited requeue. */
@RestController
@RequestMapping("/api/v1/operations/M19/billing/relay")
public final class RelayApi {
 private final BillingAdmission admission;
 private final RelayService relay;
 public RelayApi(BillingAdmission admission,RelayService relay){this.admission=admission;this.relay=relay;}
 private OperationWorkflow.Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}
 private Cmd cmd(Jwt jwt,String key){
  OperationWorkflow.Actor a=actor(jwt);
  try{return new Cmd(a,key==null?null:UUID.fromString(key));}catch(IllegalArgumentException e){throw BillingException.bad("idempotency_key_required");}
 }
 private static UUID id(String s){try{return UUID.fromString(s);}catch(IllegalArgumentException e){throw BillingException.bad("invalid_id");}}

 @GetMapping("/consumers") public List<Map<String,Object>> consumers(@AuthenticationPrincipal Jwt jwt){return relay.consumers(actor(jwt));}
 @PostMapping("/consumers") public Map<String,Object> create(@RequestBody Map<String,Object> body,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return relay.createConsumer(cmd(jwt,k),body);}
 @PostMapping("/consumers/{id}/approve") public Map<String,Object> approve(@PathVariable String id,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return relay.approveConsumer(cmd(jwt,k),id);}
 @PostMapping("/consumers/{id}/retire") public Map<String,Object> retire(@PathVariable String id,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return relay.retireConsumer(cmd(jwt,k),id);}
 @GetMapping("/deliveries") public List<Map<String,Object>> deliveries(@RequestParam(required=false) String state,@AuthenticationPrincipal Jwt jwt){return relay.deliveries(actor(jwt),state);}
 @GetMapping("/dead-letters") public List<Map<String,Object>> dead(@AuthenticationPrincipal Jwt jwt){return relay.deadLetters(actor(jwt));}
 @PostMapping("/deliveries/{id}/requeue") public Map<String,Object> requeue(@PathVariable String id,@RequestHeader(value="Idempotency-Key",required=false) String k,@AuthenticationPrincipal Jwt jwt){return relay.requeue(cmd(jwt,k),id(id));}
}
