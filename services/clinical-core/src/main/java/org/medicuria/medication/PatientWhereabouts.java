package org.medicuria.medication;

import java.util.Map;
import org.medicuria.facility.api.PatientBedReads.Place;

/**
 * Where the patient of a prescription is, for the hand-over at the pharmacy: in a ward bed, or an outpatient. {@code admitted} is null when neither is
 * certain (an emergency, or a newborn whose mother has the bed): the pharmacy then asks who receives the medicine instead of assuming it.
 */
record PatientWhereabouts(Boolean admitted,String ward){
 static PatientWhereabouts of(Place place,boolean paysLater){
  if(place!=null)return new PatientWhereabouts(true,place.ward());
  return new PatientWhereabouts(paysLater?null:Boolean.FALSE,null);
 }
 void into(Map<String,Object> answer){answer.put("admitted",admitted);answer.put("ward",ward);}
}
