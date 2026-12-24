package org.medicuria.operations;

import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.springframework.security.oauth2.jwt.Jwt;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * A signed-in member of one facility, and nothing more. Used ONLY by the display profile (FacilityDisplayApi).
 * The JWT has ALREADY been signature/issuer/audience checked by SecurityFilterChain, so the identity provider vouches that this
 * person belongs to this cell and facility. No module permission and no workforce grant is needed, and none is carried over:
 * the actor returned here holds no permission, so every permission check in the service refuses it.
 * Every other operations route keeps WorkforceAdmission, which refuses a token without a module permission (ModuleGrants).
 */
public final class FacilityMembership {
 private FacilityMembership(){}
 /**
  * The person, cell and facility of a verified token, without any permission. Refuses a token whose grant has ended or claims to last longer
  * than 15 minutes.
  */
 public static OperationWorkflow.Actor fromVerifiedJwt(Jwt jwt){
  if(jwt==null)throw new WorkflowViolation("identity_denied");
  try{
   UUID actor=UUID.fromString(jwt.getSubject());
   UUID cell=UUID.fromString(jwt.getClaimAsString("medicuria_cell"));
   UUID facility=UUID.fromString(jwt.getClaimAsString("medicuria_facility"));
   Object expires=jwt.getClaim("medicuria_grant_expires");
   long now=Instant.now().getEpochSecond();
   if(!(expires instanceof Number until)||until.longValue()<=now||until.longValue()>now+900)
    throw new WorkflowViolation("grant_expired");
   return new OperationWorkflow.Actor(actor,cell,facility,Set.of());
  }catch(IllegalArgumentException|NullPointerException e){throw new WorkflowViolation("identity_denied");}
 }
}
