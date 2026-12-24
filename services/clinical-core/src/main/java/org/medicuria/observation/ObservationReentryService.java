package org.medicuria.observation;

import java.time.Instant;
import java.util.Objects;
import java.util.UUID;
import java.util.function.Function;
import org.medicuria.longitudinal.ClinicalCaseCore.Command;
import org.medicuria.longitudinal.ClinicalCaseCore.Scope;
import org.medicuria.longitudinal.LongitudinalAuthenticatedGateway;
import org.medicuria.longitudinal.LongitudinalHttpHandler.ClinicalEvidenceSource;
import org.medicuria.security.TrustedAccessContext;

/**
 * M06 re-entry of a released quarantine (V054). A different person has already RELEASED the held measurement; this service records it once, in the
 * encrypted case aggregate, as an ordinary unverified capture:
 *  1. the sealed payload and the ORIGINAL command id come from the quarantine row (row level security scopes the lookup; the browser supplies only
 *     the quarantine id and the expected case revision - never a value, a patient, an encounter or a scope),
 *  2. the signed-off clinical evidence for that patient is resolved from the verified identity exactly as for a normal capture,
 *  3. the gateway records the capture under the original command id (so a retry or a double click replays instead of duplicating), with the
 *     staleness / plausibility holds not re-applied - every other admission check, including critical-result escalation, still is,
 *  4. only then is the quarantine marked re-entered, once. If step 4 fails after step 3 the next attempt replays step 3 and marks again.
 * The recorded observation still requires independent verification by a third person (the aggregate refuses self-verification).
 */
public final class ObservationReentryService {
 public record Outcome(long revision,String auditDigest,boolean replay){}
 private final Function<TrustedAccessContext,ObservationGovernanceJdbc> governance;
 private final LongitudinalAuthenticatedGateway gateway;
 private final ClinicalEvidenceSource evidence;
 public ObservationReentryService(Function<TrustedAccessContext,ObservationGovernanceJdbc> governance,LongitudinalAuthenticatedGateway gateway,ClinicalEvidenceSource evidence){
  this.governance=Objects.requireNonNull(governance);this.gateway=Objects.requireNonNull(gateway);this.evidence=Objects.requireNonNull(evidence);
 }
 /** Records one released measurement. Refuses with not_found when the caller has no access to the patient, so nothing is revealed. */
 public Outcome reenter(TrustedAccessContext actor,UUID quarantineId,long expectedRevision,Instant now){
  Objects.requireNonNull(actor);Objects.requireNonNull(quarantineId);Objects.requireNonNull(now);
  // PostgreSQL timestamps are microseconds; the audit ledger re-reads event times for integrity, so the command time must already be exact to the microsecond.
  now=now.truncatedTo(java.time.temporal.ChronoUnit.MICROS);
  if(expectedRevision<0)throw new IllegalArgumentException("expectedRevision");
  var gov=governance.apply(actor);
  var held=gov.releasedForReentry(actor,quarantineId);
  var proof=evidence.resolve(actor,held.patient(),"observation.write",now);
  if(proof==null||proof.isEmpty())throw new ObservationGovernanceJdbc.Refused("not_found");
  var scope=new Scope(actor.tenantId(),actor.facilityId(),held.patient(),held.encounter());
  org.medicuria.longitudinal.ClinicalCaseCore.Result r;
  try{
   r=gateway.reenterReleased(actor,proof.get(),scope,new Command(held.commandId(),expectedRevision,now),held.operation(),held.inputs(),now);
  }catch(SecurityException e){throw new ObservationGovernanceJdbc.Refused("not_found");}
  gov.markReentered(actor,quarantineId,now);
  return new Outcome(r.revision(),r.auditHash(),r.replay());
 }
}
