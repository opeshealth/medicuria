package org.medicuria.operations;

import java.util.*;
import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;

/** M25 fleet, vehicle checks and trip cost decisions (V622). Contract: contracts/openapi/medicuria-operations-m25-fleet-v1.yaml. */
@RestController
@RequestMapping("/api/v1/operations/M25/transport")
public final class TransportFleetApi {
 private final WorkforceAdmission admission;
 private final TransportFleetService service;
 public TransportFleetApi(WorkforceAdmission admission,TransportFleetService service){this.admission=admission;this.service=service;}
 private org.medicuria.operations.domain.OperationWorkflow.Actor actor(Jwt jwt){return admission.requireAuthoritativeGrant(jwt);}

 @GetMapping("/vehicles")
 public List<Map<String,Object>> vehicles(@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){return service.vehicles(actor(jwt),limit);}
 @PostMapping("/vehicles") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> addVehicle(@RequestBody TransportFleetService.VehicleRequest r,@AuthenticationPrincipal Jwt jwt){return service.addVehicle(actor(jwt),r);}
 @PostMapping("/vehicles/{vehicleId}/step")
 public Map<String,Object> vehicleStep(@PathVariable UUID vehicleId,@RequestBody TransportFleetService.Step s,@AuthenticationPrincipal Jwt jwt){return service.vehicleStep(actor(jwt),vehicleId,s);}
 @GetMapping("/vehicle-checks")
 public List<Map<String,Object>> checks(@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){return service.checks(actor(jwt),limit);}
 @PostMapping("/vehicle-checks") @ResponseStatus(HttpStatus.CREATED)
 public Map<String,Object> recordCheck(@RequestBody TransportFleetService.CheckRequest r,@AuthenticationPrincipal Jwt jwt){return service.recordCheck(actor(jwt),r);}
 @PostMapping("/vehicle-checks/{checkId}/step")
 public Map<String,Object> checkStep(@PathVariable UUID checkId,@RequestBody TransportFleetService.Step s,@AuthenticationPrincipal Jwt jwt){return service.checkStep(actor(jwt),checkId,s);}
 @GetMapping("/costs")
 public List<Map<String,Object>> costs(@RequestParam(defaultValue="100")int limit,@AuthenticationPrincipal Jwt jwt){return service.costs(actor(jwt),limit);}
 @PostMapping("/costs/{costId}/decision")
 public Map<String,Object> decideCost(@PathVariable UUID costId,@RequestBody TransportFleetService.CostDecision r,@AuthenticationPrincipal Jwt jwt){return service.decideCost(actor(jwt),costId,r);}
}
