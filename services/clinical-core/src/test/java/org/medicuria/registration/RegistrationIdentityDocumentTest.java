package org.medicuria.registration;

import java.time.LocalDate;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** The identity document rule of a registration, without a database. Synthetic values only. */
final class RegistrationIdentityDocumentTest {
 private static RegistrationDraft named(String name){return new RegistrationDraft(name,LocalDate.of(1990,1,1),null,RegistrationDraft.BirthInformation.KNOWN,"fr",true);}
 private static String refused(String type,String number,String issuer,String later){
  return assertThrows(PatientIdentityJdbc.Refused.class,()->new RegistrationIdentityDocument(type,number,issuer,later)).getMessage();
 }
 @Test void aNamedPatientNeedsATypeAndARealDocumentNeedsItsNumber(){
  assertTrue(new RegistrationIdentityDocument(null,null,null,null).missingFor(named("Synthetic Person")));
  assertTrue(new RegistrationIdentityDocument(" ",null,null,null).missingFor(named("Synthetic Person")));
  assertEquals("identity_document_number_required",refused("PASSPORT"," ",null,null));
  assertEquals("identity_document_required",refused(null,"SYN-1",null,null));
  assertTrue(new RegistrationIdentityDocument("PASSPORT","SYN-1",null,null).presented());
 }
 @Test void noDocumentPresentedIsAnAnswer(){
  var none=new RegistrationIdentityDocument(RegistrationIdentityDocument.NONE,null,null,null);
  assertFalse(none.missingFor(named("Synthetic Person")));assertFalse(none.presented());
  assertEquals("invalid_value",refused("NONE","SYN-1",null,null));
 }
 @Test void emergencyNewbornImportAndUnknownPatientsAreNeverMissingIt(){
  for(String why:RegistrationIdentityDocument.LATER)assertFalse(new RegistrationIdentityDocument(null,null,null,why).missingFor(named("Synthetic Person")),why);
  assertFalse(new RegistrationIdentityDocument(null,null,null,null).missingFor(new RegistrationDraft(null,null,null,RegistrationDraft.BirthInformation.UNKNOWN,"fr",true)));
  assertEquals("invalid_value",refused(null,null,null,"BUSY"));
 }
 @Test void aRequestWithoutTheNewFieldsKeepsItsEarlierFingerprint(){
  assertEquals("",new RegistrationIdentityDocument(null,null,null,null).fingerprint());
  assertNotEquals(new RegistrationIdentityDocument("PASSPORT","A",null,null).fingerprint(),new RegistrationIdentityDocument("PASSPORT","B",null,null).fingerprint());
 }
}
