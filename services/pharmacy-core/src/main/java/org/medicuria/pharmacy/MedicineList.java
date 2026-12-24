package org.medicuria.pharmacy;

import java.util.List;
import org.medicuria.pharmacy.Domain.Actor;

/** The hospital's medicines list (M30 formulary), read through its published API as the acting person. M13 never reads M30's tables. */
interface MedicineList {
 /** False when this installation has no connection to the list: codes are then compared exactly as they are written. */
 boolean connected();
 /** Every entry of every status, or null when the list could not be read whole. Never throws and never returns a part of the list. */
 List<MedicineCodes.Entry> entries(Actor actor);

 MedicineList NONE=new MedicineList(){
  @Override public boolean connected(){return false;}
  @Override public List<MedicineCodes.Entry> entries(Actor actor){return null;}
 };
}
