package org.medicuria.nursing;

import java.util.Objects;
import java.util.UUID;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.nursing.NursingDb.Refused;
import org.medicuria.security.TrustedAccessContext;

/**
 * Encounter and bed context for M10, obtained ONLY through the existing M04 read contract (BedOccupancyJdbc.placementOf, which needs bed:read).
 * M10 never reads the M04 tables itself and never copies bed state. An inpatient nursing record needs an encounter that currently holds a bed, or an approved admission that waits for one,
 * for the same patient; anything else is refused (an unknown encounter is not silently accepted).
 */
public interface NursingContext {
 /** Throws Refused when the encounter has no active placement for the patient and is not waiting for a bed. */
 void requireInpatient(TrustedAccessContext actor,UUID encounter,UUID patient);

 final class Placement implements NursingContext {
  private final BedOccupancyJdbc beds;
  public Placement(BedOccupancyJdbc beds){this.beds=Objects.requireNonNull(beds);}
  /** Refuses unless this patient holds a bed, or waits for one, in this very stay. */
  @Override public void requireInpatient(TrustedAccessContext actor,UUID encounter,UUID patient){
   java.util.Map<String,Object> p;
   try{
    try{p=beds.placementOf(actor,encounter);}
    // Admitted and waiting for a bed: the nurse cares for the patient already.
    catch(BedOccupancyJdbc.Refused r){if(!"not_found".equals(r.code()))throw r;p=beds.waitingForBed(actor,encounter);}
   }catch(BedOccupancyJdbc.Refused r){
    throw new Refused(switch(r.code()){case "permission_denied"->"permission_denied";case "not_found"->"encounter_not_in_bed";default->"unavailable";});
   }
   if(!patient.toString().equals(String.valueOf(p.get("patientId"))))throw new Refused("encounter_patient_mismatch");
  }
 }
}
