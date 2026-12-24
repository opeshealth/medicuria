package org.medicuria.operations;

import java.time.Instant;
import java.util.*;
import org.springframework.security.oauth2.jwt.Jwt;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/** JWT must be issuer/audience/signature validated by Spring Security before use. */
public final class OperationsActor {
 /** documents: (stored files) and gov: (the hospital director) are checked behind this admission too; a name left out here is refused to everybody.
  * m33: only the two rights behind the access reviews (AdminStepStore). */
 private static final java.util.regex.Pattern OWNED=java.util.regex.Pattern.compile("m(21|22|23|25|27|29|31|37):[a-z_]{1,40}|m(14|15|36):[a-z_]{1,40}|(documents|gov):[a-z_]{1,40}|m33:(read|access_review)");
 private OperationsActor(){}
 /**
  * The person, cell, facility and permissions of a verified token. Refuses a grant that has ended or claims to last longer than 15 minutes. The
  * live workforce grant is checked after this (WorkforceAdmission).
  */
 public static OperationWorkflow.Actor fromVerifiedJwt(Jwt jwt){
  if(jwt==null)throw new WorkflowViolation("identity_denied");
  try{
   UUID actor=UUID.fromString(jwt.getSubject());
   UUID cell=UUID.fromString(jwt.getClaimAsString("medicuria_cell"));
   UUID facility=UUID.fromString(jwt.getClaimAsString("medicuria_facility"));
   Set<String> distinct=ModuleGrants.owned(jwt.getClaimAsStringList("medicuria_permissions"),OWNED);
   Number expires=jwt.getClaim("medicuria_grant_expires");
   if(expires==null||expires.longValue()<=Instant.now().getEpochSecond()||
      expires.longValue()>Instant.now().getEpochSecond()+900)
    throw new WorkflowViolation("grant_expired");
   return new OperationWorkflow.Actor(actor,cell,facility,distinct);
  }catch(IllegalArgumentException e){throw new WorkflowViolation("identity_denied");}
 }
}
