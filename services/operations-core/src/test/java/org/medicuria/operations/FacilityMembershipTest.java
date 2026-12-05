package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.medicuria.operations.domain.WorkflowViolation;

/** Facility membership for the display profile: scope from the verified token, no permission carried, unusable identities refused. */
final class FacilityMembershipTest {
 private static final UUID STAFF=UUID.randomUUID(),CELL=UUID.randomUUID(),FAC=UUID.randomUUID();
 private static Jwt.Builder token(){
  return Jwt.withTokenValue("synthetic").header("alg","none").subject(STAFF.toString()).claim("medicuria_cell",CELL.toString())
   .claim("medicuria_facility",FAC.toString()).claim("medicuria_grant_expires",Instant.now().getEpochSecond()+600);
 }
 private static void denied(String code,Jwt jwt){
  assertEquals(code,assertThrows(WorkflowViolation.class,()->FacilityMembership.fromVerifiedJwt(jwt)).getMessage());
 }

 @Test void scopeComesFromTheTokenAndNoPermissionIsCarried(){
  for(Jwt jwt:List.of(token().build(),token().claim("medicuria_permissions",List.of()).build(),
    token().claim("medicuria_permissions",List.of("m29:settings_manage","m29:read","m19:cashier")).build())){
   var member=FacilityMembership.fromVerifiedJwt(jwt);
   assertEquals(STAFF,member.actor());assertEquals(CELL,member.cell());assertEquals(FAC,member.facility());
   assertTrue(member.permissions().isEmpty());
   assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->member.require("m29:read")).getMessage());
   assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->member.require("m29:settings_manage")).getMessage());
  }
 }
 @Test void anIdentityThatCannotBeScopedIsRefused(){
  long now=Instant.now().getEpochSecond();
  denied("identity_denied",null);
  denied("identity_denied",Jwt.withTokenValue("synthetic").header("alg","none").subject(STAFF.toString()).claim("medicuria_cell",CELL.toString())
   .claim("medicuria_grant_expires",now+600).build());
  denied("identity_denied",token().claim("medicuria_facility","not-a-uuid").build());
  denied("identity_denied",token().claim("medicuria_cell","").build());
  denied("identity_denied",token().subject("service-account").build());
 }
 @Test void theGrantLifetimeIsBoundedAsOnEveryOtherRoute(){
  long now=Instant.now().getEpochSecond();
  denied("grant_expired",token().claim("medicuria_grant_expires",now-1).build());
  denied("grant_expired",token().claim("medicuria_grant_expires",now+901+60).build());
  denied("grant_expired",token().claim("medicuria_grant_expires","soon").build());
  denied("grant_expired",Jwt.withTokenValue("synthetic").header("alg","none").subject(STAFF.toString()).claim("medicuria_cell",CELL.toString())
   .claim("medicuria_facility",FAC.toString()).build());
 }
}
