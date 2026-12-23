package org.medicuria.scheduling;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jwt.Jwt;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.scheduling.SchedulingApplication.*;

/**
 * MEGA-600 M02: forged or malformed identity claims are refused by the admission function BEFORE any database access.
 * The JWT signature, issuer and audience are validated by the Spring decoder (not reproduced here); this covers the claim contract
 * that decides scope and grants. No database is needed, so this runs everywhere.
 */
class SchedulingAdmissionTest{
 private static final Instant NOW=Instant.parse("2026-11-08T10:00:00Z");
 private static final String SUB=UUID.randomUUID().toString(),CELL=UUID.randomUUID().toString(),FAC=UUID.randomUUID().toString();
 private static Jwt jwt(Map<String,Object> claims){
  var b=Jwt.withTokenValue("synthetic-token").header("alg","RS256").issuedAt(NOW.minusSeconds(5)).expiresAt(NOW.plusSeconds(600));
  claims.forEach(b::claim);return b.build();
 }
 private static Map<String,Object> good(){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("sub",SUB);m.put("medicuria_cell",CELL);m.put("medicuria_facility",FAC);
  m.put("medicuria_permissions",List.of("m02:read","m02:book"));m.put("medicuria_grant_expires",NOW.getEpochSecond()+300);
  return m;
 }
 private static String code(Map<String,Object> claims){return assertThrows(Denied.class,()->actor(jwt(claims),NOW)).code;}
 private static Map<String,Object> without(String key){var m=good();m.remove(key);return m;}
 private static Map<String,Object> with(String key,Object value){var m=good();m.put(key,value);return m;}

 @Test void aWellFormedTokenYieldsExactlyTheClaimedScopeAndGrants(){
  Actor a=actor(jwt(good()),NOW);
  assertEquals(UUID.fromString(SUB),a.id());assertEquals(UUID.fromString(CELL),a.cell());assertEquals(UUID.fromString(FAC),a.facility());
  assertEquals(Set.of("m02:read","m02:book"),a.grants());
  assertThrows(UnsupportedOperationException.class,()->a.grants().add("m02:fulfil"),"grants are immutable");
 }
 @Test void aMissingTokenAndMissingScopeAreIdentityDenials(){
  assertEquals("identity_denied",assertThrows(Denied.class,()->actor(null,NOW)).code);
  for(String key:List.of("sub","medicuria_cell","medicuria_facility"))assertEquals("identity_denied",code(without(key)),key);
  for(String key:List.of("sub","medicuria_cell","medicuria_facility"))assertEquals("identity_denied",code(with(key,"not-a-uuid")),key);
 }
 @Test void noKnownGrantOrTooManyAreRefusedAndAnUnknownOneIsIgnored(){
  // A right this service does not know, or one named twice, takes nothing else away and gives nothing.
  assertEquals(Set.of("m02:read"),actor(jwt(with("medicuria_permissions",List.of("m02:read","m02:read","m02:root"))),NOW).grants());
  assertEquals("grant_denied",code(with("medicuria_permissions",List.of("m21:close"))));
  assertEquals("grant_denied",code(with("medicuria_permissions",List.of())));
  assertEquals("grant_denied",code(without("medicuria_permissions")));
  var many=new ArrayList<String>();for(int i=0;i<65;i++)many.add("m02:read"+i);
  assertEquals("grant_denied",code(with("medicuria_permissions",many)));
 }
 @Test void theGrantWindowIsMandatoryFutureAndAtMostFifteenMinutes(){
  assertEquals("grant_expired",code(without("medicuria_grant_expires")));
  assertEquals("grant_expired",code(with("medicuria_grant_expires",NOW.getEpochSecond())),"expiring now is expired");
  assertEquals("grant_expired",code(with("medicuria_grant_expires",NOW.getEpochSecond()-1)));
  assertEquals("grant_expired",code(with("medicuria_grant_expires",NOW.getEpochSecond()+901)),"a longer-than-15-minute grant is refused");
  assertNotNull(actor(jwt(with("medicuria_grant_expires",NOW.getEpochSecond()+900)),NOW),"exactly 900 seconds is the maximum accepted");
 }
 @Test void aClientSuppliedRoleOrScopeHeaderClaimNeverWidensTheGrants(){
  var m=with("roles",List.of("admin"));m.put("scope","m02:fulfil m02:cancel");m.put("tenant","other");
  Actor a=actor(jwt(m),NOW);
  assertEquals(Set.of("m02:read","m02:book"),a.grants(),"only medicuria_permissions grants anything");
  assertThrows(Denied.class,()->a.require("m02:fulfil"));
 }
}
