package org.medicuria.pharmacy;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.pharmacy.Domain.Violation;
import org.medicuria.pharmacy.ReleaseAuthority.*;

/** The check of a changed medicine, without a database. Synthetic codes only: no pair here is clinical content. */
class SubstituteCheckTest {
 static final String A=UUID.randomUUID().toString().toUpperCase(Locale.ROOT),B=UUID.randomUUID().toString().toUpperCase(Locale.ROOT),C=UUID.randomUUID().toString().toUpperCase(Locale.ROOT);
 static final AllergyRead NONE=new AllergyRead("NO_KNOWN_ALLERGIES",null);
 static final InteractionList NO_LIST=new InteractionList(false,null,List.of(),List.of());
 static final UUID ORDER=UUID.randomUUID();
 static SubstituteCheck.Other other(String code){return new SubstituteCheck.Other(ORDER,code,List.of(code));}
 static InteractionList list(String action){return new InteractionList(true,3L,List.of(new InteractionPair(Set.of(A),Set.of(B),"MAJOR","SYN_CODE",action)),List.of("SYN_REASON"));}
 static SubstituteCheck check(String mine,String theirs,InteractionList list,AllergyRead allergy){return SubstituteCheck.of(mine,List.of(mine),List.of(other(theirs)),list,allergy);}
 static String refused(Runnable r){return assertThrows(Violation.class,r::run).code();}

 @Test void aPairCountsFromBothSidesAndNothingFoundIsClear(){
  assertEquals("FINDINGS",check(A,B,list("INFORM"),NONE).status());
  assertEquals("FINDINGS",check(B,A,list("INFORM"),NONE).status());
  SubstituteCheck clear=check(A,C,list("BLOCK"),NONE);
  assertEquals("CLEAR",clear.status());
  assertDoesNotThrow(()->clear.enforce(null,null,false),"nothing to answer");
 }
 @Test void whatCannotBeComparedIsNeverClear(){
  assertEquals("NOT_CONFIGURED",check(A,B,NO_LIST,NONE).status());
  assertEquals("NOT_COMPARABLE",check("SYN-PRODUCT",B,list("INFORM"),NONE).status());
  assertEquals("NOT_COMPARABLE",check(A,"SYN-PRODUCT",list("INFORM"),NONE).status());
  SubstituteCheck s=check(A,B,NO_LIST,NONE);
  assertEquals("substitute_check_not_acknowledged",refused(()->s.enforce(null,null,false)));
  assertDoesNotThrow(()->s.enforce(s.digest(),null,true),"the same person answers it");
 }
 @Test void aBlockStopsAndAReasonComesFromTheHospitalsList(){
  SubstituteCheck stop=check(A,B,list("BLOCK"),NONE),why=check(A,B,list("OVERRIDE_REQUIRED"),NONE);
  assertEquals("substitute_interaction_contraindicated",refused(()->stop.enforce(stop.digest(),"SYN_REASON",false)));
  assertEquals("substitute_override_required",refused(()->why.enforce(why.digest(),null,false)));
  assertEquals("substitute_override_not_permitted",refused(()->why.enforce(why.digest(),"OTHER",false)));
  assertEquals("pharmacist_required",refused(()->why.enforce(why.digest(),"SYN_REASON",true)));
  assertDoesNotThrow(()->why.enforce(why.digest(),"SYN_REASON",false));
 }
 @Test void aNewAllergyMakesTheEarlierAnswerVoid(){
  AllergyRead first=new AllergyRead("HAS_ALLERGIES",Instant.parse("2026-12-01T08:00:00Z")),later=new AllergyRead("HAS_ALLERGIES",Instant.parse("2026-12-02T08:00:00Z"));
  SubstituteCheck before=check(A,C,list("INFORM"),first),after=check(A,C,list("INFORM"),later);
  assertEquals("CLEAR",before.status());assertTrue(before.acknowledgementRequired(),"the allergies are read by a person");
  assertEquals("substitute_check_changed",refused(()->after.enforce(before.digest(),null,false)));
 }
}
