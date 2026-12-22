package org.medicuria.operations.billing;

import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** Which mappings an arrival's consultation fee tries, and what a visit's source code says (V1321). No database. */
final class ConsultationFeePointsTest {
 private static String code(String point,String visitType){return new ConsultationFeePoints.Seen(UUID.randomUUID(),point,visitType,false).sourceCode();}

 @Test void theMostSpecificMappingIsTriedFirstAndTheGeneralFeeLast(){
  assertEquals(List.of("CARDIOLOGY_CONSULT:FOLLOW_UP","CARDIOLOGY_CONSULT","ARRIVAL"),ConsultationFeePoints.candidates("CARDIOLOGY_CONSULT:FOLLOW_UP"));
  assertEquals(List.of("CARDIOLOGY_CONSULT","ARRIVAL"),ConsultationFeePoints.candidates("CARDIOLOGY_CONSULT"));
  assertEquals(List.of("ARRIVAL"),ConsultationFeePoints.candidates("ARRIVAL"));
 }
 @Test void aVisitWithoutAKnownPointHasNoCodeOfItsOwn(){
  assertNull(code(null,null));assertNull(code(null,"FOLLOW_UP"));
  assertEquals("DENTAL_CONSULT",code("DENTAL_CONSULT",null));
  assertEquals("DENTAL_CONSULT:NEW_PROBLEM",code("DENTAL_CONSULT","NEW_PROBLEM"));
 }
 @Test void theLongestPointAndVisitTypeFitTheStoredCode(){
  assertTrue(code("P".repeat(40),"NEW_PROBLEM").length()<=80);
 }
}
