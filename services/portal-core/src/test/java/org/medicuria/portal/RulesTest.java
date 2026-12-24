package org.medicuria.portal;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.portal.Rules.*;

/**
 * The portal rules: no skipped steps, a grant counts only inside its dates, and free text is refused where a code is
 * expected. Needs no database.
 */
class RulesTest {
 @Test void transitionsRejectSkipsAndTerminalStates(){
  accountTransition("INVITED","VERIFIED");accountTransition("SUSPENDED","ACTIVE");
  assertThrows(Problem.class,()->accountTransition("INVITED","ACTIVE"));
  assertThrows(Problem.class,()->accountTransition("CLOSED","ACTIVE"));
  grantTransition("VERIFIED","ACTIVE");
  assertThrows(Problem.class,()->grantTransition("DRAFT","ACTIVE"));
  assertThrows(Problem.class,()->grantTransition("REVOKED","ACTIVE"));
  assertThrows(Problem.class,()->releaseTransition("WITHDRAWN","RELEASED"));
 }
 @Test void grantWindowIsHalfOpenAndStatusBound(){
  Instant s=Instant.parse("2030-01-01T00:00:00Z"),e=Instant.parse("2030-02-01T00:00:00Z");
  assertTrue(grantLive("ACTIVE",s,e,s));
  assertFalse(grantLive("ACTIVE",s,e,e));
  assertFalse(grantLive("ACTIVE",s,e,s.minusSeconds(1)));
  assertFalse(grantLive("REVOKED",s,e,s.plusSeconds(5)));
 }
 @Test void inputValidationRejectsFreeTextAndEmptyScopes(){
  Instant s=Instant.parse("2030-01-01T00:00:00Z");
  UUID u=UUID.randomUUID();
  assertThrows(Problem.class,()->new ProxyDraft(u,u,"parent",List.of("A_B"),"evidence",s,s.plusSeconds(1)));
  assertThrows(Problem.class,()->new ProxyDraft(u,u,"PARENT",List.of(),"evidence",s,s.plusSeconds(1)));
  assertThrows(Problem.class,()->new ProxyDraft(u,u,"PARENT",List.of("A_B"),"ev",s,s.plusSeconds(1)));
  assertThrows(Problem.class,()->new ProxyDraft(u,u,"PARENT",List.of("A_B"),"evidence",s,s));
  assertThrows(Problem.class,()->new ConfigValue("OTHER","A_B",true));
  assertEquals(List.of("A_B","C_D"),new ProxyDraft(u,u,"PARENT",List.of("C_D","A_B","C_D"),"evidence",s,s.plusSeconds(1)).scopes());
 }
 @Test void referencesAreStoredExactlyAsValidated(){
  assertEquals("INV-1",ref("INV-1"));
  for(String bad:new String[]{" INV-1","INV-1 ","	INV-1","  a  ","ab"})assertThrows(Problem.class,()->ref(bad),bad);
 }
}
