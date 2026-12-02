package org.medicuria.facility;

import java.util.Objects;
import java.util.Optional;
import java.util.UUID;
import org.medicuria.longitudinal.ClinicalCaseCore;
import org.medicuria.security.TrustedAccessContext;

/**
 * INTEGRATION SEAM between the bed authority (plain PostgreSQL tables, V024) and the encrypted case aggregate (ClinicalCaseCore, V020 snapshots),
 * where an encounter's admission approval and its proposed bed live ({@code encounter.approve_admission}, {@code encounter.propose_bed}).
 * The bed authority cannot read that snapshot itself, so the facts it needs are obtained through this interface:
 * <ul>
 * <li>{@link #admissionOf} returns the facts for ONE encounter inside the verified actor's tenant/facility, or empty when the aggregate does not exist
 *     in that scope (a wrong patient id is "not found", never a hint). An implementation must derive the aggregate scope from the actor and the
 *     given ids only, and must read through the same scoped, audited path as any other case read.</li>
 * <li>It must throw (any RuntimeException) when it cannot answer; the guard then refuses with {@code unavailable} (fail closed).</li>
 * </ul>
 * {@link #FAIL_CLOSED} is the default: with no gateway wired, no guarded placement is ever allowed. {@link CaseStateGateway} is the real adapter over a
 * snapshot loader; wiring that loader to LongitudinalJdbcPersistence is the integration lead's work (see docs/program/mega600/M04_ADT_WORKFLOW_2026-11-08.md).
 */
@FunctionalInterface
public interface EncounterAdmissionGateway {
 /** The part of the case aggregate the bed authority is allowed to see. No clinical content. */
 record AdmissionFacts(UUID encounterId,UUID patientId,ClinicalCaseCore.Stage stage,boolean admissionApproved,UUID proposedBedId,boolean onLeave,boolean dischargeAuthorized){
  public AdmissionFacts{Objects.requireNonNull(encounterId);Objects.requireNonNull(patientId);Objects.requireNonNull(stage);}
  public static AdmissionFacts of(ClinicalCaseCore.State s){
   return new AdmissionFacts(s.scope.encounter(),s.scope.patient(),s.stage,s.admissionApproved,s.bedReservation,s.onLeave,s.dischargeAuthorized);
  }
 }
 Optional<AdmissionFacts> admissionOf(TrustedAccessContext actor,UUID encounterId,UUID patientId);

 EncounterAdmissionGateway FAIL_CLOSED=(a,e,p)->{throw new IllegalStateException("encounter admission gateway not wired");};

 /** Loads the (decrypted, audit-verified) aggregate state for an exact scope, or empty. Supplied by the clinical-case persistence adapter. */
 @FunctionalInterface interface StateLoader { Optional<ClinicalCaseCore.State> load(ClinicalCaseCore.Scope scope); }

 /** Real adapter: builds the exact scope from the verified actor plus the encounter/patient ids and projects the state to {@link AdmissionFacts}. */
 final class CaseStateGateway implements EncounterAdmissionGateway {
  private final StateLoader loader;
  public CaseStateGateway(StateLoader loader){this.loader=Objects.requireNonNull(loader);}
  @Override public Optional<AdmissionFacts> admissionOf(TrustedAccessContext actor,UUID encounterId,UUID patientId){
   var scope=new ClinicalCaseCore.Scope(actor.tenantId(),actor.facilityId(),patientId,encounterId);
   return loader.load(scope).filter(s->scope.equals(s.scope)).map(AdmissionFacts::of);
  }
 }
}
