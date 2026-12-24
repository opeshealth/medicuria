package org.medicuria.triage;

import java.util.*;
import org.medicuria.registration.PatientExistence;
import org.medicuria.registration.PatientIdentityJdbc;
import org.medicuria.security.TrustedAccessContext;

/**
 * M03 arrival gate over M01 {@link PatientExistence}. A new triage arrival for a MERGED, foreign-tenant, foreign-facility or unknown patient is refused with
 * one non-leaking SecurityException (the HTTP layers answer 404); the merge target is never placed in the error. An unavailable registry fails closed (503).
 * The existence probe runs under the caller's own FORCE-RLS scope and returns no patient data; it needs the registry read capability, which is added to a
 * copy of the verified context for this probe only (the caller's own context is not widened).
 */
public final class TriagePatientGate implements TriageCommandCoordinator.PatientGate {
 private final java.util.function.Function<TrustedAccessContext,PatientExistence> existence;
 /** @param existence builds the existence probe for a caller scope (see PatientExistenceAccess.forCaller) */
 public TriagePatientGate(java.util.function.Function<TrustedAccessContext,PatientExistence> existence){this.existence=Objects.requireNonNull(existence);}
 private static TrustedAccessContext probe(TrustedAccessContext identity){
  var caps=new HashSet<>(identity.capabilities());caps.add("patient:read");
  return new TrustedAccessContext(identity.tenantId(),identity.facilityId(),identity.actorId(),caps,identity.permittedPatientIds());
 }
 /** Refuses a patient who is marked as having died, after the checks of {@link #requireActive}. */
 @Override public void requireLiving(TrustedAccessContext identity,UUID patient){
  requireActive(identity,patient);
  var probe=probe(identity);boolean dead;
  try{dead=existence.apply(probe).deceased(probe,patient);}
  catch(PatientIdentityJdbc.Refused r){throw new IllegalStateException("patient registry unavailable");}
  if(dead)throw new TriagePatientDeceased();
 }
 /** Refuses a merged, unknown or foreign patient, all with the same answer. */
 @Override public void requireActive(TrustedAccessContext identity,UUID patient){
  var probe=probe(identity);
  PatientExistence.Check c;
  try{c=existence.apply(probe).check(probe,patient);}
  catch(PatientIdentityJdbc.Refused r){throw new IllegalStateException("patient registry unavailable");}
  // MERGED and ABSENT (including another tenant or facility) are indistinguishable to the caller; the merge target is never exposed.
  if(c.status()!=PatientExistence.Status.ACTIVE)throw new SecurityException("triage resource unavailable");
 }
}
