package org.medicuria.medication;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxDispatcher;

/** The message of a new allergy goes to the prescriber, opens the reassessment list, and names neither the patient nor the allergy. */
class PrescriberAllergyMessageTest {
 private static ClinicalOutboxDispatcher.Event event(String type,String payload){
  UUID id=UUID.randomUUID();
  return new ClinicalOutboxDispatcher.Event(UUID.randomUUID(),UUID.randomUUID(),id,PharmacyQuestionRelay.AGGREGATE,id,1,type,1,id,payload,1);
 }
 @Test void thePrescriberIsSentToTheReassessmentList(){
  UUID prescriber=UUID.randomUUID();var e=event(PharmacyQuestionRelay.ALLERGY,"{\"recipientId\":\""+prescriber+"\"}");
  var m=PharmacyQuestionRelay.request(e);
  assertEquals(prescriber.toString(),m.get("recipientRef"));assertEquals(e.eventId().toString(),m.get("commandId"));
  assertEquals("HIGH",m.get("severity"));assertEquals("/workforce/prescriptions/medication-reassessment-queue",m.get("link"));
 }
 /** A refusal by the pharmacy says why, and opens that one prescription. */
 @Test void aRefusalSaysWhyAndOpensThatPrescription(){
  UUID prescriber=UUID.randomUUID(),order=UUID.randomUUID();
  for(String reason:List.of("INVALID_QUANTITY","NO_DISPENSE_QUANTITY","UNIT_MISMATCH","INVALID_CODE","SOMETHING_NEW")){
   var m=PharmacyQuestionRelay.request(event(PharmacyQuestionRelay.REFUSED,"{\"recipientId\":\""+prescriber+"\",\"orderId\":\""+order+"\",\"reason\":\""+reason+"\"}"));
   assertEquals(prescriber.toString(),m.get("recipientRef"));assertEquals("/workforce/prescriptions/orders/"+order,m.get("link"));
   assertTrue(m.get("body").toString().contains(" / "),"both languages");assertFalse(m.get("body").toString().contains(reason),"words, not a code");
   assertFalse(m.get("body").toString().contains("write the quantity again"),"a signed prescription cannot be changed");
   if(!reason.equals("SOMETHING_NEW"))assertTrue(m.get("body").toString().contains("top this prescription")&&m.get("body").toString().contains("rrêtez cette ordonnance"),"the step that works");
  }
  assertThrows(RuntimeException.class,()->PharmacyQuestionRelay.request(event(PharmacyQuestionRelay.REFUSED,"{\"recipientId\":\""+prescriber+"\",\"reason\":\"INVALID_CODE\"}")),"no prescription, no link");
 }
 /** "Not supplied" names the medicine and the reason in both languages; the hospital's own reason is never shown as a code. */
 @Test void notSuppliedNamesTheMedicineAndTheReason(){
  UUID prescriber=UUID.randomUUID(),order=UUID.randomUUID();
  Map<String,String> words=Map.of("BOUGHT_OUTSIDE","acheté dehors","NO_MONEY","pas d’argent","PATIENT_REFUSED","le patient a refusé","OUT_OF_STOCK","rupture de stock","NOT_COLLECTED","jamais retiré","3_DAYS.LATE","Ouvrez l’ordonnance");
  words.forEach((reason,french)->{
   var m=PharmacyQuestionRelay.request(event(PharmacyQuestionRelay.REFUSED,"{\"recipientId\":\""+prescriber+"\",\"orderId\":\""+order+"\",\"reason\":\""+reason+"\",\"notSupplied\":\"Amoxicillin 500 mg\"}"));
   String body=m.get("body").toString();
   assertEquals(prescriber.toString(),m.get("recipientRef"));assertEquals("/workforce/prescriptions/orders/"+order,m.get("link"));
   assertTrue(m.get("title").toString().contains("did not supply")&&m.get("title").toString().contains("pas remis"));
   assertTrue(body.startsWith("Amoxicillin 500 mg: ")&&body.contains(" / Amoxicillin 500 mg : "),"the medicine, in both languages");
   assertTrue(body.contains(french),reason);assertFalse(body.contains(reason),"words, not a code");
  });
 }
 @Test void anUnknownEventOrNoPrescriberIsNeverSent(){
  assertThrows(RuntimeException.class,()->PharmacyQuestionRelay.request(event("medication.other","{}")));
  assertThrows(RuntimeException.class,()->PharmacyQuestionRelay.request(event(PharmacyQuestionRelay.ALLERGY,"{}")));
 }
}
