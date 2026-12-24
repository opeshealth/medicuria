package org.medicuria.medication;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.medication.MedicationModel.*;

/** The FHIR R4 rules another system relies on: Coding.system is a URI, a concept can be read, no property is null. */
class MedicationFhirShapeTest {
 @Test void aPlainListNameBecomesAUriAndAnAddressStays(){
  assertEquals("http://unitsofmeasure.org",MedicationModel.fhirSystem("http://unitsofmeasure.org"));
  assertEquals("urn:synthetic:units",MedicationModel.fhirSystem("urn:synthetic:units"));
  assertEquals("urn:medicuria:code-system:HOSPITAL_ROUTES",MedicationModel.fhirSystem("HOSPITAL_ROUTES"));
  assertNull(MedicationModel.fhirSystem(null));
 }
 @Test void aConceptWithoutACodeHasWordsOnlyAndNeverANull(){
  assertEquals(Map.of("text","Amoxicillin 500 mg"),MedicationModel.fhirConcept(null,null,"Amoxicillin 500 mg"));
  assertEquals(Map.of("coding",List.of(Map.of("system","urn:x:routes","code","ORAL")),"text","ORAL"),MedicationModel.fhirConcept("urn:x:routes","ORAL",null));
  assertEquals("Oral",((Map<?,?>)((List<?>)MedicationModel.fhirConcept("urn:x:routes","ORAL","Oral").get("coding")).getFirst()).get("display"));
 }
 @Test void thePrescriptionCarriesItsIdentifierAndUriSystems(){
  UUID order=UUID.randomUUID();
  var in=new OrderInput(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),1,"routine",new Quantity(new BigDecimal("1.50"),"UNITS","mg"),new Coding("ROUTES","ORAL"),new Coding("urn:x:times","BID"),false,null,null,null,"Malaria",null);
  var r=MedicationModel.fhir(order,"AUTHORIZED",new OrderContent(in,"Medicine","urn:x:forms","TAB",false),UUID.randomUUID(),Instant.EPOCH);
  assertEquals(List.of(Map.of("system","urn:medicuria:medication-order","value",order.toString())),r.get("identifier"));
  var dosage=(Map<?,?>)((List<?>)r.get("dosageInstruction")).getFirst();
  assertEquals("urn:medicuria:code-system:ROUTES",((Map<?,?>)((List<?>)((Map<?,?>)dosage.get("route")).get("coding")).getFirst()).get("system"));
  var dose=(Map<?,?>)((Map<?,?>)((List<?>)dosage.get("doseAndRate")).getFirst()).get("doseQuantity");
  assertEquals("urn:medicuria:code-system:UNITS",dose.get("system"));assertEquals(new BigDecimal("1.5"),dose.get("value"));
 }
}
