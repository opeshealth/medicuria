package org.medicuria.registration;

import java.util.List;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** What may be typed or scanned to find a patient by the hospital patient number. Pure: no database. */
final class PatientNumberQueryTest {
 @Test void theZerosTheDashSpacesAndSmallLettersDoNotMatter(){
  for(String typed:List.of("SPH-0000123","sph-123","sph 123","SPH123","sph0000123"," SPH – 0000123 ","SPH\u00A0123")){
   var q=PatientNumberQuery.parse(typed);
   assertNotNull(q,typed);assertFalse(q.anyPrefix(),typed);assertTrue(q.keys().contains("SPH|123"),typed);assertTrue(q.counts().contains(123L),typed);
  }
 }
 @Test void digitsAloneMatchAnyPrefix(){
  for(String typed:List.of("123","0000123"," 0 000 123 ")){var q=PatientNumberQuery.parse(typed);assertTrue(q.anyPrefix(),typed);assertEquals(List.of(123L),q.counts(),typed);}
 }
 @Test void aPrefixThatEndsInADigitIsFoundWithAndWithoutTheDash(){
  assertEquals(List.of("H1|123"),PatientNumberQuery.parse("H1-0000123").keys());
  assertTrue(PatientNumberQuery.parse("h10000123").keys().contains("H1|123"));
 }
 @Test void otherTextIsNotAPatientNumber(){
  for(String typed:new String[]{null,""," ","SPH","SPH-","-123","0","SPH-0","Marie Ngo","TOOLONGPREFIX-1","SPH-12A","1234567890123456789012345"})assertNull(PatientNumberQuery.parse(typed),String.valueOf(typed));
 }
}
