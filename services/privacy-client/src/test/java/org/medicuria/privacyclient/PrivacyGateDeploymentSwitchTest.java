package org.medicuria.privacyclient;

import static org.junit.jupiter.api.Assertions.*;

import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.Test;

/** PR #373 enforcement cannot change existing behaviour unless explicitly switched on; switched on, it fails closed. */
final class PrivacyGateDeploymentSwitchTest {
 private final PrivacyGate.Evaluation any=new PrivacyGate.Evaluation(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),"nutrition.patient.read");
 @Test void inertUnlessExplicitlyOn(){
  assertDoesNotThrow(()->PrivacyGate.forDeployment(Map.of()).require(any));
  assertDoesNotThrow(()->PrivacyGate.forDeployment(Map.of("MEDICURIA_M32_ENFORCEMENT_ENABLED","false")).require(any));
  assertDoesNotThrow(()->PrivacyGate.forDeployment(Map.of("MEDICURIA_M32_ENFORCEMENT_ENABLED","TRUE")).require(any));
 }
 @Test void switchedOnWithoutConfigurationRefuses(){
  var d=assertThrows(PrivacyGate.Denied.class,()->PrivacyGate.forDeployment(Map.of("MEDICURIA_M32_ENFORCEMENT_ENABLED","true")).require(any));
  assertEquals("consent_not_configured",d.code());
 }
}
