package org.medicuria.medication;

import static org.junit.jupiter.api.Assertions.*;

import java.util.LinkedHashMap;
import java.util.Map;
import org.junit.jupiter.api.Test;
import org.medicuria.facility.api.PatientBedReads.Place;

/** The pharmacy is told "admitted" or "outpatient" only when it is certain; otherwise it must ask who receives the medicine. */
class PatientWhereaboutsTest {
 private static Map<String,Object> answer(Place place,boolean paysLater){
  Map<String,Object> out=new LinkedHashMap<>();PatientWhereabouts.of(place,paysLater).into(out);return out;
 }
 @Test void aPatientInABedIsAdmittedAndTheWardIsNamed(){
  var a=answer(new Place("SYN-WARD","SYN-BED-1"),true);
  assertEquals(true,a.get("admitted"));assertEquals("SYN-WARD",a.get("ward"));assertFalse(a.containsValue("SYN-BED-1"));
 }
 @Test void anOutpatientIsSaidToBeOne(){assertEquals(false,answer(null,false).get("admitted"));}
 @Test void anEmergencyWithoutABedIsNotGuessed(){
  var a=answer(null,true);
  assertTrue(a.containsKey("admitted"));assertNull(a.get("admitted"));assertNull(a.get("ward"));
 }
}
