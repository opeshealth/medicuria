package org.medicuria.medication;

import java.math.BigDecimal;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.safety.ContentPin;
import static org.junit.jupiter.api.Assertions.*;

/** The form says when nothing limits the dose of a medicine. A note, a lowest dose and a rule for another medicine are no limit. */
class MedicationDoseLimitTest {
 private static final M30Content.Entry ENTRY=new M30Content.Entry(UUID.randomUUID(),"SYN-A","ORAL","Synthetic",false,new ContentPin("FORMULARY_ENTRY","SYN-ENTRY",UUID.randomUUID(),1,UUID.randomUUID(),null,"0".repeat(64)));
 private static Map<String,Object> when(String field,String op,Object value){return Map.of("field",field,"op",op,"value",value);}
 private static boolean limit(String severity,Object... conditions){
  return M30MedicationContent.doseLimit(Map.of("schemaVersion",1,"rules",List.of(Map.of("id","SYN-RULE","when",Map.of("all",List.of(conditions)),"advise",Map.of("code","SYN","severity",severity)))),ENTRY);
 }
 private static final Map<String,Object> HIGH=when("order.dose.value","gt",new BigDecimal("1000"));

 @Test void aHighestDoseOfThisMedicineIsALimit(){
  assertTrue(limit("CRITICAL",when("order.product_code","eq","SYN-A"),HIGH));
  assertTrue(limit("WARNING",when("order.product_code","eq","SYN-A"),when("patient.age_years","lt",new BigDecimal("12")),HIGH));
 }
 @Test void aNoteALowestDoseAndAnotherMedicineAreNoLimit(){
  assertFalse(limit("INFO",when("order.product_code","eq","SYN-A"),HIGH));
  assertFalse(limit("CRITICAL",when("order.product_code","eq","SYN-A"),when("order.dose.value","lt",new BigDecimal("1"))));
  assertFalse(limit("CRITICAL",when("order.product_code","eq","SYN-B"),HIGH));
  assertFalse(limit("INFO",when("order.high_alert","eq",true)));
 }
}
