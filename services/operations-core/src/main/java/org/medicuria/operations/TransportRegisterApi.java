package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** M25 drawn transport registers (V920). Contract: contracts/openapi/medicuria-operations-m25-registers-v1.yaml. */
@RestController
@RequestMapping("/api/v1/operations/M25/transport/registers")
public final class TransportRegisterApi {
 private final WorkforceAdmission admission;
 private final TransportRegisterService service;
 public TransportRegisterApi(WorkforceAdmission admission,TransportRegisterService service){this.admission=admission;this.service=service;}
 private org.medicuria.operations.domain.OperationWorkflow.Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}

 @GetMapping("/{screen}")
 public List<Map<String,Object>> list(@PathVariable String screen,@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){return service.list(actor(jwt),screen,limit);}
 @GetMapping("/cases/{id}")
 public Map<String,Object> get(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return service.get(actor(jwt),id);}
 @GetMapping("/cases/{id}/steps")
 public List<Map<String,Object>> steps(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){return service.steps(actor(jwt),id);}
 @PostMapping("/cases") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> create(@RequestBody TransportRegisterService.CreateRequest r,@AuthenticationPrincipal Jwt jwt){return service.create(actor(jwt),r);}
 @PostMapping("/cases/{id}/step")
 public Map<String,Object> step(@PathVariable UUID id,@RequestBody TransportRegisterService.StepRequest r,@AuthenticationPrincipal Jwt jwt){return service.step(actor(jwt),id,r);}
}
