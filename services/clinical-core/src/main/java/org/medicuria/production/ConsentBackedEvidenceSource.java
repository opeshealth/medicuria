package org.medicuria.production;

import java.time.Instant;
import java.util.*;
import org.medicuria.longitudinal.LongitudinalHttpHandler;
import org.medicuria.security.*;
import org.medicuria.triage.TriageCommandHttpHandler;

/**
 * Builds the access evidence the handlers require from the M32 port. Evidence is issued only for a patient in the actor's care scope, a capability the actor
 * holds and a positive unexpired M32 decision; it lives at most {@value #MAX_SECONDS} seconds. Any port failure is a refusal.
 */
public final class ConsentBackedEvidenceSource implements LongitudinalHttpHandler.ClinicalEvidenceSource,TriageCommandHttpHandler.ClinicalEvidenceSource {
 static final long MAX_SECONDS=60;
 private final ConsentEvidencePort port;
 public ConsentBackedEvidenceSource(ConsentEvidencePort port){this.port=Objects.requireNonNull(port);}

 /** Evidence for one patient and one right, or empty. The care scope and the right are checked first, so M32 is asked only about patients the actor may reach. */
 @Override public Optional<TrustedClinicalAccessEvidence> resolve(TrustedAccessContext actor,UUID patient,String capability,Instant now){
  if(actor==null||patient==null||capability==null||now==null)return Optional.empty();
  if(!actor.permittedPatientIds().contains(patient)||!actor.capabilities().contains(capability))return Optional.empty();
  Optional<ConsentEvidencePort.Decision> answer;
  try{answer=port.evaluate(actor,patient,capability,now);}catch(RuntimeException e){return Optional.empty();}
  if(answer==null||answer.isEmpty())return Optional.empty();
  var d=answer.get();
  if(!d.consentOrLegalBasisVerified()||!d.purposeApproved()||d.validUntil()==null||!d.validUntil().isAfter(now))return Optional.empty();
  Instant cap=now.plusSeconds(MAX_SECONDS),until=d.validUntil().isBefore(cap)?d.validUntil():cap;
  return Optional.of(new TrustedClinicalAccessEvidence(actor.tenantId(),actor.facilityId(),actor.actorId(),patient,now.minusSeconds(1),until,
    true,true,true,true,true,true,true,actor.capabilities()));
 }
}
