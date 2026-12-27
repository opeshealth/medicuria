package org.medicuria.operations.blood;

import java.util.Set;
import java.util.UUID;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.api.WorkforceGrantAdmission;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.medicuria.operations.blood.BloodRequestStore.*;

/**
 * A stay ended while blood asked for by another doctor is still being prepared. Only that doctor may cancel the request ({@link BloodRequestStore#decide});
 * this tells the blood bank, so that no bag stays reserved for a patient who has left. The request itself does not change.
 * Contract: medicuria-operations-m15-blood-requests-v1.yaml. The same command again sends no second message.
 */
@RestController
@RequestMapping("/api/v1/operations/M15/requests")
public final class BloodStayEnd {
 public record StayEnded(UUID commandId){}
 private static final Set<String> NOT_ISSUED=Set.of("REQUESTED","ACKNOWLEDGED","CROSSMATCHED","RESERVED");
 private final WorkforceGrantAdmission admission;private final BloodRequestStore store;
 public BloodStayEnd(WorkforceGrantAdmission admission,BloodRequestStore store){this.admission=admission;this.store=store;}

 @PostMapping("/{id}/stay-ended")
 public RequestView stayEnded(@PathVariable UUID id,@RequestBody StayEnded request,@AuthenticationPrincipal Jwt jwt){return tellBank(admission.requireAuthoritativeGrant(jwt),id,request);}

 RequestView tellBank(org.medicuria.operations.domain.OperationWorkflow.Actor a,UUID id,StayEnded request){
  a.require("m15:request");
  if(request==null||request.commandId()==null)throw new WorkflowViolation("idempotency_key_required");
  return store.scoped(a,()->{
   RequestView r=store.one(a,"request_id=?",id);
   if(!NOT_ISSUED.contains(r.status()))throw new WorkflowViolation("invalid_state_transition");
   store.tellBank(a,request.commandId(),id,"Stay ended: is this blood still needed? / Séjour terminé : ce sang est-il encore utile ?",
    "The stay of the patient of blood request {ref} has ended. Do not prepare it before you have asked the doctor who requested it. / Le séjour du patient de la demande de sang {ref} est terminé. Ne la préparez pas avant d’avoir demandé au médecin demandeur.");
   return r;
  });
 }
}
