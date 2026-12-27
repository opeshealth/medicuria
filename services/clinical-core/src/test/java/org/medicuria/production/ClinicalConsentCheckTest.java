package org.medicuria.production;

import static org.junit.jupiter.api.Assertions.*;

import java.util.HashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;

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
 @Test void withoutAPersonOrAPatientThereIsNoEvidenceEitherWay(){
  for(String v:new String[]{"0","1"})assertTrue(ClinicalConsentCheck.source(k->v,ConsentEvidencePort.UNCONFIGURED).resolve(null,null,null,null).isEmpty());
 }
}
