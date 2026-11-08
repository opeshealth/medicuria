package org.synqoria.operations.mortuary;

import java.net.URI;
import java.time.Duration;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.json.JsonMapper;

/**
 * Wiring only. synqoria.ops.mortuary.patient-gate.mode:
 *   (unset or "deny")      every release-critical transition is refused (default, fail closed)
 *   "m01-http"             requires patient-gate.base-uri and patient-gate.token (server-side credential, e.g. from the environment)
 *   "synthetic-unlinked"   NO M01 check; synthetic-data test environments only
 * Any other value fails startup rather than silently degrading.
 */
@Configuration(proxyBeanMethods=false)
public class MortuaryConfig {
 @Bean PatientIdentityGate mortuaryPatientIdentityGate(
  @Value("${synqoria.ops.mortuary.patient-gate.mode:deny}")String mode,
  @Value("${synqoria.ops.mortuary.patient-gate.base-uri:}")String baseUri,
  @Value("${synqoria.ops.mortuary.patient-gate.token:}")String token,
  @Value("${synqoria.ops.mortuary.patient-gate.timeout-seconds:3}")int timeoutSeconds,JsonMapper json){
  return switch(mode){
   case "deny"->PatientIdentityGate.notConfigured();
   case "synthetic-unlinked"->PatientIdentityGate.syntheticUnlinked();
   case "m01-http"->{
    if(baseUri.isBlank()||token.isBlank())throw new IllegalStateException("mortuary_patient_gate_incomplete");
    yield new M01HttpPatientIdentityGate(URI.create(baseUri),()->token,Duration.ofSeconds(timeoutSeconds),json);
   }
   default->throw new IllegalStateException("mortuary_patient_gate_mode_invalid");
  };
 }
}
