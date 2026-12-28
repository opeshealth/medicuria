package org.medicuria.security;

import java.util.Optional;

/**
 * The answer to "may this person see this patient now?". Without proof the patient is never shown. {@code unanswered} says why there is none: the
 * consent check itself gave no answer, so nobody refused. A list then counts such a patient and says so; it never says which patient it is. A refusal is
 * not marked, so that a list does not reveal it.
 */
public record ClinicalEvidenceAnswer(Optional<TrustedClinicalAccessEvidence> proof,boolean unanswered){
 public static final ClinicalEvidenceAnswer REFUSED=new ClinicalEvidenceAnswer(Optional.empty(),false),UNANSWERED=new ClinicalEvidenceAnswer(Optional.empty(),true);
 public ClinicalEvidenceAnswer{
  if(proof==null)proof=Optional.empty();
  if(unanswered&&proof.isPresent())throw new IllegalArgumentException("an unanswered check has no proof");
 }
 public boolean granted(){return proof.isPresent();}
}
