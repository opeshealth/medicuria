package org.medicuria.facility;

import java.util.Objects;
import java.util.Optional;
import org.medicuria.longitudinal.ClinicalCaseCore;

/**
 * Production {@link EncounterAdmissionGateway.StateLoader}: reads the encrypted case aggregate through the
 * {@link ClinicalCaseCore.Persistence} adapter (LongitudinalJdbcPersistence on the restricted role). That adapter
 * already binds the exact (tenant, facility, patient, encounter) scope under FORCE RLS, authenticates the AES-GCM
 * envelope against that scope, checks the digest and verifies the whole audit/receipt/outbox chain before returning.
 * This class adds nothing that could widen access: no row -> empty; any integrity, key or database failure
 * propagates as a RuntimeException so GatedPlacementGuard / AdtWorkflowJdbc refuse with "unavailable" (fail closed).
 * The read takes the row lock for the duration of its own short transaction and never writes.
 */
public final class PersistenceStateLoader implements EncounterAdmissionGateway.StateLoader {
 private final ClinicalCaseCore.Persistence persistence;
 public PersistenceStateLoader(ClinicalCaseCore.Persistence persistence){this.persistence=Objects.requireNonNull(persistence);}
 @Override public Optional<ClinicalCaseCore.State> load(ClinicalCaseCore.Scope scope){
  Objects.requireNonNull(scope);
  ClinicalCaseCore.State state=persistence.transaction(scope,ClinicalCaseCore.Persistence.Tx::loadLocked);
  if(state==null||!scope.equals(state.scope))return Optional.empty();
  return Optional.of(state);
 }
}
