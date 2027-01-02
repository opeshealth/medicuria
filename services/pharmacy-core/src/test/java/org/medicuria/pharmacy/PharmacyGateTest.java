package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.medicuria.pharmacy.Domain.Violation;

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
  ReleaseAuthority wired=HttpReleaseAuthority.select(Map.<String,String>of()::get,gate(Map.of()),java.time.Clock.systemUTC(),tools.jackson.databind.json.JsonMapper.builder().build(),"https://issuer.synthetic.test");
  assertInstanceOf(ReleaseAuthority.Unavailable.class,wired);
  assertEquals("release_authority_unavailable",assertThrows(Violation.class,()->wired.requestTicket(null,null)).code());
  assertEquals("release_authority_unavailable",assertThrows(Violation.class,()->wired.consume(null,null)).code());
  assertEquals("release_authority_unavailable",assertThrows(Violation.class,()->wired.lookup(null,UUID.randomUUID())).code());
  assertEquals("release_authority_unavailable",assertThrows(Violation.class,()->wired.confirmHandover(null,null,null,null,null,null,null)).code());
  assertEquals("release_authority_unavailable",assertThrows(Violation.class,()->wired.resolveStop(null,null,null,null,true,null)).code());
  assertEquals(503,Platform.Errors.status("release_authority_unavailable").value());
 }
 @Test void theHttpAdapterIsSelectedOnlyByConfigurationAndIsHttpsOnly(){
  String B=HttpReleaseAuthority.BASE_URL_ENV,A=HttpReleaseAuthority.AUDIENCE_ENV,T=HttpReleaseAuthority.TOKEN_ENDPOINT_ENV,I=HttpReleaseAuthority.CLIENT_ID_ENV,S=HttpReleaseAuthority.CLIENT_SECRET_ENV,SECRET="synthetic-exchange-secret-0001";
  assertTrue(HttpReleaseAuthority.config(Map.<String,String>of()::get).isEmpty(),"no default");
  assertTrue(HttpReleaseAuthority.config(Map.of(A,"aud",T,"https://i.test/t",I,"c",S,SECRET)::get).isEmpty(),"the URL is what selects it");
  assertEquals("https://cc.synthetic.test",HttpReleaseAuthority.config(Map.of(B,"https://cc.synthetic.test/",A,"aud",T,"https://i.test/t",I,"c",S,SECRET)::get).orElseThrow().base().toString());
  for(String bad:new String[]{"http://cc.synthetic.test","ftp://cc.synthetic.test","https://user:p@cc.synthetic.test","https://cc.synthetic.test/api","https://cc.synthetic.test?x=1","not a url"})
   assertThrows(IllegalStateException.class,()->HttpReleaseAuthority.config(Map.of(B,bad,A,"aud",T,"https://i.test/t",I,"c",S,SECRET)::get),bad);
  assertThrows(IllegalStateException.class,()->HttpReleaseAuthority.config(Map.of(B,"https://cc.synthetic.test",A,"aud",T,"http://i.test/t",I,"c",S,SECRET)::get),"exchange endpoint is https too");
  assertThrows(IllegalStateException.class,()->HttpReleaseAuthority.config(Map.of(B,"https://cc.synthetic.test",T,"https://i.test/t",I,"c",S,SECRET)::get),"half configured stops startup");
  assertThrows(IllegalStateException.class,()->HttpReleaseAuthority.config(Map.of(B,"https://cc.synthetic.test",A,"aud",T,"https://i.test/t",I,"c",S,"short")::get),"short secret");
 }
 @Test void m08InteractionRefusalsPassThroughUnchanged(){
  var json=tools.jackson.databind.json.JsonMapper.builder().build();
  for(String code:new String[]{"interaction_review_required","interaction_contraindicated"}){
   var e=HttpReleaseAuthority.failure(new HttpReleaseAuthority.Reply(409,json.createObjectNode().put("code",code)));
   assertEquals(code,assertInstanceOf(Violation.class,e).code(),code);
  }
  assertEquals("release_refused",assertInstanceOf(Violation.class,HttpReleaseAuthority.failure(new HttpReleaseAuthority.Reply(409,json.createObjectNode().put("code","Not A Code")))).code());
 }
 @Test void theStuckInReleaseWaitIsAGovernedWholeNumberOfHours(){
  ConfigService.validate("STATISTICS",Map.of("hours",24));ConfigService.validate("STATISTICS",Map.of("hours",720));
  for(Object bad:new Object[]{0,721,-1,"24",1.5})assertEquals("invalid_configuration",assertThrows(Violation.class,()->ConfigService.validate("STATISTICS",Map.of("hours",bad))).code(),String.valueOf(bad));
  assertThrows(Violation.class,()->ConfigService.validate("STATISTICS",Map.of("hours",24,"codes",java.util.List.of("A1"))));
  assertEquals(24,StatisticsService.DEFAULT_RELEASE_WAIT_HOURS,"the documented default until the hospital approves its own value");
  assertEquals(168,StatisticsService.DEFAULT_MOVEMENT_WAIT_HOURS,"movements awaiting decision: the documented seven-day default until the hospital approves its own value");
  assertTrue(ConfigService.STATISTICS_KEYS.contains(StatisticsService.MOVEMENT_WAIT_HOURS),"the movement wait is a governed statistics key");
 }
 @Test void commandIdIsStablePerDispenseAndOperation(){
  UUID d=UUID.randomUUID();
  assertEquals(ReleaseAuthority.commandId(d,"consume"),ReleaseAuthority.commandId(d,"consume"));
  assertNotEquals(ReleaseAuthority.commandId(d,"consume"),ReleaseAuthority.commandId(d,"issue"));
  assertNotEquals(ReleaseAuthority.commandId(d,"consume"),ReleaseAuthority.commandId(UUID.randomUUID(),"consume"));
  assertEquals(5,ReleaseAuthority.commandId(d,"issue").version());
  assertEquals(2,ReleaseAuthority.commandId(d,"issue").variant());
 }
 @Test void theActorCarriesTenantAndTokenFromTheVerifiedTokenAndNeverPrintsIt(){
  UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),tenant=UUID.randomUUID();java.time.Instant now=java.time.Instant.now();
  var b=org.springframework.security.oauth2.jwt.Jwt.withTokenValue("verified-subject-token").header("alg","RS256").subject(UUID.randomUUID().toString()).claim("medicuria_cell",cell.toString()).claim("medicuria_facility",fac.toString()).claim("medicuria_permissions",java.util.List.of(Domain.Perm.READ)).claim("medicuria_grant_expires",now.plusSeconds(60).getEpochSecond());
  var withTenant=Platform.actorFrom(b.claim("tenant_id",tenant.toString()).build(),now);
  assertEquals(tenant,withTenant.tenant());assertEquals("verified-subject-token",withTenant.subjectToken());
  assertFalse(withTenant.toString().contains("verified-subject-token"));
  assertEquals("identity_denied",assertThrows(Violation.class,()->Platform.actorFrom(b.claim("tenant_id","not-a-uuid").build(),now)).code());
  assertNull(Platform.actorFrom(b.claims(c->c.remove("tenant_id")).build(),now).tenant());
 }
 @Test void quantitiesAreExactAndNeverFloatShaped(){
  assertEquals("1.2500",Domain.qty("1.2500").toPlainString());
  for(String bad:new String[]{"0","-1","1e3","1.23456","abc",""})assertEquals("invalid_quantity",assertThrows(Violation.class,()->Domain.qty(bad)).code(),bad);
 }
 @Test void configurationBodiesAreClosedShapes(){
  for(Map<String,Object> bad:java.util.List.<Map<String,Object>>of(Map.of(),Map.of("controlled",true,"witnessRequired",true,"maxDispenseQuantity","x","unit","SYN"),
    Map.of("controlled",true,"witnessRequired",true,"maxDispenseQuantity","1","unit","SYN","extra",1)))
   assertEquals("invalid_configuration",assertThrows(Violation.class,()->ConfigService.validate("PRODUCT_CONTROL",bad)).code());
  assertEquals("controlled_needs_witness",assertThrows(Violation.class,()->ConfigService.validate("PRODUCT_CONTROL",Map.of("controlled",true,"witnessRequired",false,"maxDispenseQuantity","1","unit","SYN"))).code());
  ConfigService.validate("PRODUCT_CONTROL",Map.of("controlled",false,"witnessRequired",false,"maxDispenseQuantity","1","unit","SYN"));
  assertThrows(Violation.class,()->ConfigService.validate("MOVEMENT_REASONS",Map.of("codes",java.util.List.of())));
  assertThrows(Violation.class,()->ConfigService.validate("RELEASE_TIMING",Map.of("unconfirmedExceptionSeconds",0,"escalationSeconds",1)));
 }
 /** In hospital mode a value that only fills the place opens nothing; elsewhere nothing changes. */
 @org.junit.jupiter.api.Test void aPlaceholderIsNoReferenceInHospitalMode(){
  for(String profile:new String[]{"hospital","test-deployment"})for(String ref:new String[]{"SYNTHETIC-CI-NOT-AUTHORIZED","TEST-2027-001","changeme","HPL/DIR/2027-003"}){
   var env=java.util.Map.of("MEDICURIA_PROFILE",profile,PharmacyModuleGate.ENABLED_ENV,"true",PharmacyModuleGate.AUTHORIZATION_REF_ENV,ref);
   org.junit.jupiter.api.Assertions.assertEquals(profile.equals("test-deployment")||ref.startsWith("HPL"),new PharmacyModuleGate(env::get).authorizationRef().isPresent(),profile+" "+ref);
  }
 }
}
