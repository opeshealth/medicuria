package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/** M19 facility settings are admitted by the billing admission, which keeps m19:* permissions; every other module by the shared operations admission. */
final class FacilitySettingsAdmissionTest {
 private static final UUID ACTOR=UUID.randomUUID(),CELL=UUID.randomUUID(),FACILITY=UUID.randomUUID();
 private static Jwt token(String...permissions){
  return Jwt.withTokenValue("t").header("alg","none").subject(ACTOR.toString()).claim("medicuria_cell",CELL.toString()).claim("medicuria_facility",FACILITY.toString())
   .claim("medicuria_permissions",List.of(permissions)).claim("medicuria_grant_expires",Instant.now().getEpochSecond()+300).claim("medicuria_grant_revision",1L).build();
 }
 private static OperationWorkflow.Actor actor(Set<String> p){return new OperationWorkflow.Actor(ACTOR,CELL,FACILITY,p);}

 @Test void theSharedOperationsAdmissionDropsM19PermissionsWhichIsWhyM19SettingsWereRefused(){
  var a=OperationsActor.fromVerifiedJwt(token("m19:read","m19:config","m31:read"));
  assertEquals(Set.of("m31:read"),a.permissions());
  assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->a.require(FacilitySettings.readPermission("M19"))).getMessage());
 }
 @Test void m19SettingsUseTheBillingAdmissionAndOtherModulesTheSharedOne(){
  List<String> used=new ArrayList<>();
  FacilitySettingsApi.Admit staff=j->{used.add("staff");return actor(Set.of("m21:read"));},billing=j->{used.add("billing");return actor(Set.of("m19:read","m19:config"));};
  var jwt=token("m19:read","m19:config","m21:read");
  var m19=FacilitySettingsApi.admit("M19",jwt,staff,billing);
  assertTrue(m19.permissions().contains(FacilitySettings.readPermission("M19")));
  assertTrue(m19.permissions().contains(FacilitySettings.editPermission("M19")));
  for(String m:List.of("M21","M22","M23","M25","M27","m19",""))FacilitySettingsApi.admit(m,jwt,staff,billing);
  assertEquals(List.of("billing","staff","staff","staff","staff","staff","staff","staff"),used);
 }
 @Test void theDirectorsRightsAndTheRightsToStoredFilesAreKept(){
  Set<String> rights=Set.of("gov:read","gov:actions_manage","gov:complaints_manage","gov:budget_manage","documents:read","documents:attach");
  var a=OperationsActor.fromVerifiedJwt(token(rights.toArray(String[]::new)));
  assertEquals(rights,a.permissions());for(String r:rights)assertDoesNotThrow(()->a.require(r));
 }
 /** The settings right of a module changes its settings; it is not the wider right and says nothing about another module. */
 @Test void theSettingsRightOfAModuleOpensItsSettingsOnly(){
  for(String module:FacilitySettings.SPECS.keySet()){
   Set<String> held=Set.of(FacilitySettings.settingsPermission(module));
   for(String other:FacilitySettings.SPECS.keySet())assertEquals(other.equals(module),FacilitySettings.mayEdit(held,other),module+" "+other);
   if(!"M19".equals(module))assertEquals(held,OperationsActor.fromVerifiedJwt(token(held.toArray(String[]::new))).permissions(),module);
  }
 }
 @Test void everyModuleWithSettingsIsAdmittedByAnAdmissionThatKeepsItsPermissions(){
  for(String module:FacilitySettings.SPECS.keySet()){
   if("M19".equals(module))continue;
   String read=FacilitySettings.readPermission(module),edit=FacilitySettings.editPermission(module);
   assertEquals(Set.of(read,edit),OperationsActor.fromVerifiedJwt(token(read,edit)).permissions(),module);
  }
 }
}
