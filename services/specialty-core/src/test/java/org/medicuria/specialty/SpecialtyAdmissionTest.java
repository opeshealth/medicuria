package org.medicuria.specialty;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.specialty.SpecialtyApplication.*;

/**
 * Who is admitted to the specialty service, and that it refuses any database role but the restricted one. Needs no
 * database.
 */
class SpecialtyAdmissionTest{
 static final Instant NOW=Instant.parse("2026-11-08T10:00:00Z");
 static Jwt jwt(Map<String,Object> extra){
  Map<String,Object> c=new HashMap<>(Map.of("sub",UUID.randomUUID().toString(),"medicuria_cell",UUID.randomUUID().toString(),
   "medicuria_facility",UUID.randomUUID().toString(),"medicuria_permissions",List.of("m17:read"),
   "medicuria_grant_expires",NOW.getEpochSecond()+300));
  c.putAll(extra);
  return new Jwt("t",NOW.minusSeconds(5),NOW.plusSeconds(600),Map.of("alg","none"),c);
 }
 static String code(Jwt j){return assertThrows(Problem.class,()->actor(j,NOW)).code;}
 @Test void validGrantProducesScopedActor(){
  Actor a=actor(jwt(Map.of()),NOW);
  assertTrue(a.permissions().contains("m17:read"));
  assertThrows(Problem.class,()->a.require("m17:close"));
 }
 @Test void contractViolationsAreRefused(){
  assertEquals("identity_denied",code(jwt(Map.of("medicuria_cell","nope"))));
  // A right this service does not know, or one named twice, takes nothing else away and gives nothing.
  assertEquals(java.util.Set.of("m17:read"),actor(jwt(Map.of("medicuria_permissions",List.of("m17:read","m17:read","m17:root"))),NOW).permissions());
  assertEquals("grant_denied",code(jwt(Map.of("medicuria_permissions",List.of("m16:read")))));
  assertEquals("grant_expired",code(jwt(Map.of("medicuria_grant_expires",NOW.getEpochSecond()-1))));
  assertEquals("grant_expired",code(jwt(Map.of("medicuria_grant_expires",NOW.getEpochSecond()+3600))));
  assertThrows(Problem.class,()->actor(null,NOW));
 }
 @Test void productionPatientVerifierFailsClosed(){
  var v=new SpecialtyApplication().patientVerifier();
  assertFalse(v.verified(actor(jwt(Map.of()),NOW),UUID.randomUUID()));
 }
 @Test void storeRefusesAnyRoleButTheRestrictedRuntimeRole(){
  assertThrows(IllegalStateException.class,()->new SpecialtyStore(null,null,null,(a,p)->true,"postgres"));
 }
}
