package org.medicuria.registration;

import java.util.Set;

/**
 * The identity document of a standard registration (owner, 22 December 2026: the type is compulsory). {@code type} is a governed identifier code
 * (NATIONAL_ID, PASSPORT, ...) or {@link #NONE}: the person was asked and presented no document. A real document always needs its number.
 * {@code later} says why the document is completed later; such a registration is never refused for a missing document, whatever the hospital
 * setting m01.reception.identityDocumentType says. Nothing here is logged: the number is patient data.
 */
record RegistrationIdentityDocument(String type,String number,String issuer,String later){
 /** "No document presented": a person without papers is registered and cared for. No number is asked and no identifier is stored. */
 static final String NONE="NONE";
 /** Why the document is completed later. */
 static final Set<String> LATER=Set.of("EMERGENCY","MASS_CASUALTY","UNKNOWN_PATIENT","NEWBORN","IMPORT");
 RegistrationIdentityDocument{
  type=blankToNull(type);number=blankToNull(number);issuer=blankToNull(issuer);later=blankToNull(later);
  if(later!=null&&!LATER.contains(later))throw new PatientIdentityJdbc.Refused("invalid_value");
  if(type==null&&(number!=null||issuer!=null))throw new PatientIdentityJdbc.Refused("identity_document_required");
  if(NONE.equals(type)&&(number!=null||issuer!=null))throw new PatientIdentityJdbc.Refused("invalid_value");
  if(type!=null&&!NONE.equals(type)&&number==null)throw new PatientIdentityJdbc.Refused("identity_document_number_required");
 }
 private static String blankToNull(String v){return v==null||v.isBlank()?null:v.strip();}
 /** A document to keep on the new record. */
 boolean presented(){return type!=null&&!NONE.equals(type);}
 /** Neither a type nor a reason to complete it later. A patient without a name is unidentified, so nobody can be asked for a document. */
 boolean missingFor(RegistrationDraft draft){return type==null&&later==null&&draft.legalName()!=null;}
 /** The part of the command fingerprint; empty when nothing was sent, so a retry from before this field existed still matches. */
 String fingerprint(){return type==null&&later==null?"":"|"+type+"|"+number+"|"+issuer+"|"+later;}
}
