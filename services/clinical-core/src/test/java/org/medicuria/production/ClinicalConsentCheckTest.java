package org.medicuria.production;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;

/** Hospital setting privacy.clinicalConsentCheck: one reader for every image. Only "0" switches the check off. */
class ClinicalConsentCheckTest{
 private static boolean on(String value){Map<String,String> env=new HashMap<>();env.put(ClinicalConsentCheck.ENV,value);return ClinicalConsentCheck.on(env::get);}

 @Test void onlyZeroSwitchesTheCheckOff(){
  assertFalse(on("0"));assertFalse(on(" 0 "));
  assertTrue(on("1"));
 }
 @Test void aMissingOrUnreadableValueKeepsTheCheck(){
  assertTrue(on(null));assertTrue(on(""));assertTrue(on("false"));assertTrue(on("no"));
  assertTrue(ClinicalConsentCheck.on(k->{throw new IllegalStateException("unreadable");}));
 }
 @Test void aSilentServiceAndARefusalBothGiveNoEvidenceButAreToldApart(){
  UUID patient=UUID.randomUUID();Instant now=Instant.parse("2026-12-28T09:00:00Z");
  var actor=new TrustedAccessContext(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of("triage:read"),Set.of(patient));
  var silent=ClinicalConsentCheck.source(k->"1",ConsentEvidencePort.UNCONFIGURED).ask(actor,patient,"triage:read",now);
  assertTrue(silent.unanswered());assertTrue(silent.proof().isEmpty(),"no answer never opens a record");
  ConsentEvidencePort refusing=(a,p,c,at)->Optional.empty();
  var refused=ClinicalConsentCheck.source(k->"1",refusing).ask(actor,patient,"triage:read",now);
  assertFalse(refused.unanswered());assertTrue(refused.proof().isEmpty());
 }
 @Test void withoutAPersonOrAPatientThereIsNoEvidenceEitherWay(){
  for(String v:new String[]{"0","1"})assertTrue(ClinicalConsentCheck.source(k->v,ConsentEvidencePort.UNCONFIGURED).resolve(null,null,null,null).isEmpty());
 }
}
