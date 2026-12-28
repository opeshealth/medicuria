package org.medicuria.production;

import java.time.Instant;
import java.util.Optional;
import java.util.UUID;
import java.util.function.Function;
import org.medicuria.longitudinal.LongitudinalHttpHandler;
import org.medicuria.security.ClinicalEvidenceAnswer;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.security.TrustedClinicalAccessEvidence;
import org.medicuria.triage.TriageCommandHttpHandler;

/**
 * Hospital setting privacy.clinicalConsentCheck (MEDICURIA_CLINICAL_CONSENT_CHECK), read the same way by every image. Only "0" switches the check off;
 * a missing or unreadable value keeps it on. On: every chart, triage and encounter request also asks the privacy service, and a refusal or no answer
 * refuses it. Off: the care scope and the rights of the person still decide, and the privacy service is not asked.
 */
public final class ClinicalConsentCheck {
 public static final String ENV="MEDICURIA_CLINICAL_CONSENT_CHECK";
 /** The evidence source of the chart and of triage in one: every handler gets the same answer. */
 public interface Source extends LongitudinalHttpHandler.ClinicalEvidenceSource,TriageCommandHttpHandler.ClinicalEvidenceSource {
  /** One answer for both; a source that asks the privacy service also says when it did not answer. */
  @Override default ClinicalEvidenceAnswer ask(TrustedAccessContext actor,UUID patient,String capability,Instant now){
   return new ClinicalEvidenceAnswer(resolve(actor,patient,capability,now),false);
  }
 }
 private ClinicalConsentCheck(){}

 /** True unless the hospital switched the check off. */
 public static boolean on(Function<String,String> env){
  String v;
  try{v=env.apply(ENV);}catch(RuntimeException e){return true;}
  return v==null||!"0".equals(v.strip());
 }
 /** The source to use: the privacy service when the check is on, otherwise the care scope and the rights alone. */
 public static Source source(Function<String,String> env,ConsentEvidencePort port){
  if(on(env))return new ConsentBackedEvidenceSource(port);
  return (actor,patient,capability,now)->{
   if(actor==null||patient==null||capability==null||now==null||!actor.permittedPatientIds().contains(patient)||!actor.capabilities().contains(capability))return Optional.empty();
   return Optional.of(new TrustedClinicalAccessEvidence(actor.tenantId(),actor.facilityId(),actor.actorId(),patient,now.minusSeconds(1),now.plusSeconds(ConsentBackedEvidenceSource.MAX_SECONDS),
    true,true,true,true,true,true,true,actor.capabilities()));
  };
 }
}
