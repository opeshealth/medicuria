package org.synqoria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.synqoria.pharmacy.Domain.Violation;

/** The build-dark gate and the fail-closed M08 dependency, without a database. */
class PharmacyGateTest {
 private static PharmacyModuleGate gate(Map<String,String> env){return new PharmacyModuleGate(env::get);}
 private static final String E=PharmacyModuleGate.ENABLED_ENV,R=PharmacyModuleGate.AUTHORIZATION_REF_ENV,OK="SYNTHETIC-AUTH-0001";

 @Test void disabledByDefaultAndNeedsBothSettings(){
  assertTrue(gate(Map.of()).authorizationRef().isEmpty());
  assertTrue(gate(Map.of(E,"true")).authorizationRef().isEmpty());
  assertTrue(gate(Map.of(R,OK)).authorizationRef().isEmpty());
  assertEquals(OK,gate(Map.of(E,"true",R,OK)).require());
 }
 @Test void onlyTheLiteralTrueAndAWellFormedReferenceEnable(){
  for(String bad:new String[]{"TRUE","1","yes","","false"})assertTrue(gate(Map.of(E,bad,R,OK)).authorizationRef().isEmpty(),bad);
  for(String bad:new String[]{"short","has space in it","bad;ref-value-1",""})assertTrue(gate(Map.of(E,"true",R,bad)).authorizationRef().isEmpty(),bad);
 }
 @Test void refusalIsTheStableCodeAnd503(){
  assertEquals("module_not_authorized",assertThrows(Violation.class,()->gate(Map.of()).require()).code());
  assertEquals(503,Platform.Errors.status("module_not_authorized").value());
 }
 @Test void productionWiringOfTheM08PortRefusesEveryCall(){
  ReleaseAuthority wired=new Platform().releaseAuthority();
  assertInstanceOf(ReleaseAuthority.Unavailable.class,wired);
  assertEquals("release_authority_unavailable",assertThrows(Violation.class,()->wired.requestTicket(null,null)).code());
  assertEquals("release_authority_unavailable",assertThrows(Violation.class,()->wired.consume(null,null)).code());
  assertEquals("release_authority_unavailable",assertThrows(Violation.class,()->wired.lookup(null,UUID.randomUUID())).code());
  assertEquals("release_authority_unavailable",assertThrows(Violation.class,()->wired.confirmHandover(null,null,null,null,null,null)).code());
  assertEquals("release_authority_unavailable",assertThrows(Violation.class,()->wired.resolveStop(null,null,null,true)).code());
  assertEquals(503,Platform.Errors.status("release_authority_unavailable").value());
 }
 @Test void quantitiesAreExactAndNeverFloatShaped(){
  assertEquals("1.2500",Domain.qty("1.2500").toPlainString());
  for(String bad:new String[]{"0","-1","1e3","1.23456","abc",""})assertEquals("invalid_quantity",assertThrows(Violation.class,()->Domain.qty(bad)).code(),bad);
 }
 @Test void configurationBodiesAreClosedShapes(){
  for(Map<String,Object> bad:java.util.List.<Map<String,Object>>of(Map.of(),Map.of("controlled",true,"witnessRequired",true,"maxDispenseQuantity","x","unit","SYN"),
    Map.of("controlled",true,"witnessRequired",true,"maxDispenseQuantity","1","unit","SYN","extra",1)))
   assertEquals("invalid_configuration",assertThrows(Violation.class,()->ConfigService.validate("PRODUCT_CONTROL",bad)).code());
  ConfigService.validate("PRODUCT_CONTROL",Map.of("controlled",false,"witnessRequired",false,"maxDispenseQuantity","1","unit","SYN"));
  assertThrows(Violation.class,()->ConfigService.validate("MOVEMENT_REASONS",Map.of("codes",java.util.List.of())));
  assertThrows(Violation.class,()->ConfigService.validate("RELEASE_TIMING",Map.of("unconfirmedExceptionSeconds",0,"escalationSeconds",1)));
 }
}
