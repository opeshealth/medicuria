package org.medicuria.portal;

import static org.junit.jupiter.api.Assertions.*;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.util.*;
import org.junit.jupiter.api.Test;

/** The M32 release consent client fails closed: no connection, a partial one, or any answer other than a literal boolean refuses. */
final class PrivacyReleaseConsentTest {
 private static byte[] b(String s){return s.getBytes(StandardCharsets.UTF_8);}

 @Test void onlyALiteralBooleanIsAnAnswer(){
  assertTrue(PrivacyReleaseConsent.parse(b("{\"allowed\":true,\"evaluatedAt\":\"2026-12-19T00:00:00Z\"}")));
  assertFalse(PrivacyReleaseConsent.parse(b("{\"allowed\":false}")));
  assertThrows(RuntimeException.class,()->PrivacyReleaseConsent.parse(b("{\"allowed\":\"true\"}")));
  assertThrows(RuntimeException.class,()->PrivacyReleaseConsent.parse(b("{}")));
  assertThrows(RuntimeException.class,()->PrivacyReleaseConsent.parse(b("not json")));
 }

 @Test void withoutAConnectionEveryReleaseIsRefused(){
  assertTrue(PrivacyReleaseConsent.from(Map.of(),Clock.systemUTC()).isEmpty());
  var x=assertThrows(Rules.Problem.class,()->PatientPorts.ReleaseConsentSource.UNAVAILABLE.require(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID()));
  assertEquals("consent_check_unavailable",x.getMessage());
 }

 @Test void aPartialOrPlainHttpConnectionOrABadCodeDoesNotStart(){
  assertThrows(IllegalStateException.class,()->PrivacyReleaseConsent.from(Map.of("MEDICURIA_PORTAL_PRIVACY_BASE_URL","https://privacy.example"),Clock.systemUTC()));
  var full=new HashMap<String,String>(Map.of("MEDICURIA_PORTAL_PRIVACY_BASE_URL","http://privacy.example","MEDICURIA_PORTAL_PRIVACY_TOKEN_ENDPOINT","https://id.example/token",
   "MEDICURIA_PORTAL_PRIVACY_CLIENT_ID","portal","MEDICURIA_PORTAL_PRIVACY_CLIENT_SECRET","synthetic","MEDICURIA_PORTAL_PRIVACY_AUDIENCE","privacy"));
  assertThrows(IllegalStateException.class,()->PrivacyReleaseConsent.from(full,Clock.systemUTC()));
  full.put("MEDICURIA_PORTAL_PRIVACY_BASE_URL","https://privacy.example");
  assertTrue(PrivacyReleaseConsent.from(full,Clock.systemUTC()).isPresent());
  full.put("MEDICURIA_PORTAL_RELEASE_CONSENT_PURPOSE","bad code");
  assertThrows(IllegalStateException.class,()->PrivacyReleaseConsent.from(full,Clock.systemUTC()));
 }

 @Test void anUnreachableServiceRefusesAsUnavailable(){
  var env=Map.of("MEDICURIA_PORTAL_PRIVACY_BASE_URL","http://127.0.0.1:9","MEDICURIA_PORTAL_PRIVACY_TOKEN_ENDPOINT","http://127.0.0.1:9/token",
   "MEDICURIA_PORTAL_PRIVACY_CLIENT_ID","portal","MEDICURIA_PORTAL_PRIVACY_CLIENT_SECRET","synthetic","MEDICURIA_PORTAL_PRIVACY_AUDIENCE","privacy");
  var c=PrivacyReleaseConsent.from(env,Clock.systemUTC()).orElseThrow();
  var x=assertThrows(Rules.Problem.class,()->c.require(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID()));
  assertEquals("consent_check_unavailable",x.getMessage());
 }
}
