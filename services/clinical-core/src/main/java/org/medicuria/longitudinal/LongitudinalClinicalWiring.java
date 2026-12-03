package org.medicuria.longitudinal;

import java.time.Clock;
import java.util.Objects;
import javax.sql.DataSource;
import org.medicuria.http.BearerAdmission;
import org.medicuria.observation.ObservationAdmissionGuard;
import org.medicuria.observation.ObservationPorts.CriticalResultEscalation;
import org.medicuria.observation.ObservationPorts.QuarantineSink;

/** Restricted constructor wiring for an externally configured HTTP server; not a deployed service. */
public final class LongitudinalClinicalWiring {
 private LongitudinalClinicalWiring(){}
 public static LongitudinalHttpHandler jdbcHandler(DataSource dataSource,
         LongitudinalEnvelopeCrypto.KeyResolver keys,BearerAdmission admission,
         LongitudinalHttpHandler.ClinicalEvidenceSource evidence,Clock clock){
  return jdbcHandler(dataSource,keys,admission,evidence,clock,NoteSigningPolicy.denyAll());
 }
 /** As above with the hospital-configured signing-authority policy (V046 registry codes); the shorter form denies every signature. */
 public static LongitudinalHttpHandler jdbcHandler(DataSource dataSource,
         LongitudinalEnvelopeCrypto.KeyResolver keys,BearerAdmission admission,
         LongitudinalHttpHandler.ClinicalEvidenceSource evidence,Clock clock,NoteSigningPolicy signing){
  Objects.requireNonNull(signing);
  Objects.requireNonNull(admission);Objects.requireNonNull(evidence);Objects.requireNonNull(clock);
  // No OIDC, data source, clinical consent provider, KMS or server is created implicitly.
  return new LongitudinalHttpHandler(admission,evidence,
    new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(dataSource,keys),signing),clock);
 }
 /**
  * Same wiring with the M06 observation governance collaborators supplied by the deployer: the admission guard (terminology / reviewed-policy / device
  * sources), the quarantine sink (ObservationGovernanceJdbc) and the M37 critical-result escalation. The unconfigured overload above keeps the guard
  * open and refuses escalation; nothing here creates a policy, a threshold or an adapter.
  */
 public static LongitudinalHttpHandler jdbcHandler(DataSource dataSource,
         LongitudinalEnvelopeCrypto.KeyResolver keys,BearerAdmission admission,
         LongitudinalHttpHandler.ClinicalEvidenceSource evidence,Clock clock,
         ObservationAdmissionGuard guard,QuarantineSink quarantine,CriticalResultEscalation escalation){
  Objects.requireNonNull(admission);Objects.requireNonNull(evidence);Objects.requireNonNull(clock);
  Objects.requireNonNull(guard);Objects.requireNonNull(quarantine);Objects.requireNonNull(escalation);
  return new LongitudinalHttpHandler(admission,evidence,
    new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(dataSource,keys),guard,quarantine,escalation),clock);
 }
}
