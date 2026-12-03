package org.medicuria.laboratory;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;

/** Build-dark gate (Issue #71) and the closed request parser: no database needed, so these run in every lane. */
final class LabModuleGateTest {
 private static LabModuleGate gate(String enabled, String ref) {
  Map<String, String> env = new HashMap<>();
  if (enabled != null) env.put(LabModuleGate.ENABLED_ENV, enabled);
  if (ref != null) env.put(LabModuleGate.AUTHORIZATION_REF_ENV, ref);
  return new LabModuleGate(env::get);
 }

 @Test void disabledByDefaultAndOnlyBothSettingsEnable() {
  assertFalse(gate(null, null).enabled());
  assertFalse(gate("true", null).enabled(), "flag alone");
  assertFalse(gate(null, "SYNTHETIC-AUTH-0001").enabled(), "reference alone");
  assertFalse(gate("TRUE", "SYNTHETIC-AUTH-0001").enabled(), "only the literal true");
  assertFalse(gate("1", "SYNTHETIC-AUTH-0001").enabled());
  assertFalse(gate("true", "").enabled(), "empty reference");
  assertFalse(gate("true", "abc").enabled(), "too short");
  assertFalse(gate("true", "has space in it").enabled(), "malformed");
  assertFalse(gate("true", "bad;char-in-reference").enabled());
  assertTrue(gate("true", "SYNTHETIC-AUTH-0001").enabled());
  assertEquals("SYNTHETIC-AUTH-0001", gate("true", "SYNTHETIC-AUTH-0001").require());
  assertEquals("module_not_authorized", assertThrows(LabKernel.Refused.class, () -> gate(null, null).require()).code());
 }

 @Test void theKernelRefusesBeforeLookingAtCapabilitiesWhenDisabled() {
  var kernel = new LabKernel(() -> { throw new IllegalStateException("must not open a connection"); }, gate(null, null));
  var actor = new org.medicuria.security.TrustedAccessContext(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), Set.of("lab:read", "lab:order", "lab:verify"), Set.of());
  var order = new LabOrderService(kernel);
  assertEquals("module_not_authorized", assertThrows(LabKernel.Refused.class, () -> order.worklist(actor)).code());
  assertEquals("module_not_authorized", assertThrows(LabKernel.Refused.class, () -> new LabResultService(kernel).verify(actor, UUID.randomUUID(), UUID.randomUUID(), "VERIFIED", null, java.time.Instant.now())).code());
  assertEquals("module_not_authorized", assertThrows(LabKernel.Refused.class, () -> new LabCriticalService(kernel).list(actor, true)).code());
  assertEquals("module_not_authorized", assertThrows(LabKernel.Refused.class, () -> new LabConfigService(kernel).list(actor, "TEST")).code());
  // enabled but without the capability
  var enabled = new LabKernel(() -> { throw new IllegalStateException("must not open a connection"); }, gate("true", "SYNTHETIC-AUTH-0001"));
  var reader = new org.medicuria.security.TrustedAccessContext(UUID.randomUUID(), UUID.randomUUID(), UUID.randomUUID(), Set.of("lab:read"), Set.of());
  assertEquals("permission_denied", assertThrows(LabKernel.Refused.class, () -> new LabOrderService(enabled).createOrder(reader, UUID.randomUUID(), null, java.time.Instant.now())).code());
 }

 @Test void closedJsonParserRefusesAmbiguity() {
  assertEquals(Map.of("a", "b"), LabJson.parse("{\"a\":\"b\"}".getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  assertEquals(List.of("x", "y"), LabJson.parse("{\"t\":[\"x\",\"y\"]}".getBytes(java.nio.charset.StandardCharsets.UTF_8)).get("t"));
  for (String bad : List.of("{\"a\":1,\"a\":2}", "{\"a\":\"b\"} x", "[]", "{\"a\":1.5}", "{\"a\":\"\\u0041\"}", "{\"a\":[{\"b\":1}]}", "{\"a\":\"b\",}", "{'a':'b'}", ""))
   assertThrows(RuntimeException.class, () -> LabJson.parse(bad.getBytes(java.nio.charset.StandardCharsets.UTF_8)), bad);
  assertThrows(IllegalArgumentException.class, () -> LabJson.parse(new byte[]{'{', '"', 'a', '"', ':', '"', (byte) 0xC3, '"', '}'}), "malformed UTF-8 is refused, not replaced");
 }

 @Test void statusMappingNeverTurnsAnUnknownCodeIntoSuccess() {
  assertEquals(503, LabHttpHandler.statusFor("module_not_authorized"));
  assertEquals(503, LabHttpHandler.statusFor("anything_unknown"));
  assertEquals(403, LabHttpHandler.statusFor("separation_of_duties"));
  assertEquals(403, LabHttpHandler.statusFor("verifier_not_qualified"));
  assertEquals(422, LabHttpHandler.statusFor("configuration_empty"));
  assertEquals(409, LabHttpHandler.statusFor("already_decided"));
  assertEquals("already_decided", LabKernel.map(new java.sql.SQLException("ERROR: only an ENTERED result can be verified or returned", "23514")));
  assertEquals("constraint_violation", LabKernel.map(new java.sql.SQLException("ERROR: invalid result transition VERIFIED -> RETURNED", "23514")), "only the named guard maps; other 23514 stays a constraint violation");
  assertEquals(422, LabHttpHandler.statusFor("invalid_anything"));
 }
}
