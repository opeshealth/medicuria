package org.medicuria.production;

import java.time.Instant;
import java.util.*;
import org.medicuria.security.*;

/**
 * Builds the access evidence the handlers require from the M32 port. Evidence is issued only for a patient in the actor's care scope, a capability the actor
 * holds and a positive unexpired M32 decision; it lives at most {@value #MAX_SECONDS} seconds. Any port failure is a refusal; {@link #ask} also says that it was
 * a failure, so that a list can tell the staff that patients are missing from it.
 */
public final class ConsentBackedEvidenceSource implements ClinicalConsentCheck.Source {
 static final long MAX_SECONDS=60;
 private final ConsentEvidencePort port;
 public ConsentBackedEvidenceSource(ConsentEvidencePort port){this.port=Objects.requireNonNull(port);}

 /** Evidence for one patient and one right, or empty. The care scope and the right are checked first, so M32 is asked only about patients the actor may reach. */
 @Override public Optional<TrustedClinicalAccessEvidence> resolve(TrustedAccessContext actor,UUID patient,String capability,Instant now){return ask(actor,patient,capability,now).proof();}
 @Override public ClinicalEvidenceAnswer ask(TrustedAccessContext actor,UUID patient,String capability,Instant now){
  if(actor==null||patient==null||capability==null||now==null)return ClinicalEvidenceAnswer.REFUSED;
  if(!actor.permittedPatientIds().contains(patient)||!actor.capabilities().contains(capability))return ClinicalEvidenceAnswer.REFUSED;
  ConsentEvidencePort.Reply reply;
  try{reply=port.reply(actor,patient,capability,now);}catch(RuntimeException e){return ClinicalEvidenceAnswer.UNANSWERED;}
  if(reply==null||reply.unanswered())return ClinicalEvidenceAnswer.UNANSWERED;
  if(reply.decision()==null||reply.decision().isEmpty())return ClinicalEvidenceAnswer.REFUSED;
  var d=reply.decision().get();
  if(!d.consentOrLegalBasisVerified()||!d.purposeApproved()||d.validUntil()==null||!d.validUntil().isAfter(now))return ClinicalEvidenceAnswer.REFUSED;
  Instant cap=now.plusSeconds(MAX_SECONDS),until=d.validUntil().isBefore(cap)?d.validUntil():cap;
  return new ClinicalEvidenceAnswer(Optional.of(new TrustedClinicalAccessEvidence(actor.tenantId(),actor.facilityId(),actor.actorId(),patient,now.minusSeconds(1),until,
    true,true,true,true,true,true,true,actor.capabilities())),false);
 }
}
