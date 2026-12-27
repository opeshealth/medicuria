package org.medicuria.statistics;

import java.sql.*;
import java.util.Map;
import org.medicuria.triage.api.ArrivalSettingReads;

/** Hospital statistician, area "quality": counts of clinical-core records that need attention. Each figure is a quality entry and a facility-total row of the
 *  same key. Counts only: never a patient id, an encounter id, a name or free text. All figures are for events in the period, except the confirmation backlog,
 *  which is the backlog at the cutoff whatever the period. */
public final class ClinicalQualityArea implements StatArea {
 private static final String NO_CONFIRMED_OUTCOME=" NOT EXISTS (SELECT 1 FROM encounter_outcomes o WHERE o.tenant_id=e.tenant_id AND o.facility_id=e.facility_id AND o.encounter_id=e.encounter_id AND o.status='CONFIRMED') ";

 @Override public String key(){return "quality";}

 @Override public StatResult compute(Connection c,StatPeriod p)throws SQLException{
  StatResult r=new StatResult(key(),p);
  Timestamp from=MortalityArea.ts(p.start()),to=MortalityArea.ts(p.endExclusive());

  add(r,"quality.discharged_without_confirmed_outcome","Encounters discharged with no confirmed outcome","Séjours et consultations clôturés sans issue confirmée","VISITS",
   MortalityArea.scalar(c,"SELECT count(*) FROM (SELECT e.encounter_id FROM encounter_worklist_index e WHERE e.stage='DISCHARGED' AND e.updated_at>=? AND e.updated_at<? AND"+NO_CONFIRMED_OUTCOME
    +"UNION SELECT e.encounter_id FROM bed_assignments e WHERE e.release_reason='DISCHARGED' AND e.released_at>=? AND e.released_at<? AND"+NO_CONFIRMED_OUTCOME+") x",from,to,from,to));

  add(r,"quality.outcome_without_primary_diagnosis","Encounters with a confirmed outcome but no primary diagnosis (uncoded)","Séjours et consultations avec issue confirmée mais sans diagnostic principal (non codés)","VISITS",
   MortalityArea.scalar(c,"SELECT count(*) FROM encounter_outcomes o WHERE o.status='CONFIRMED' AND o.outcome<>'ADMISSION_CANCELLED' AND o.confirmed_at>=? AND o.confirmed_at<? AND NOT EXISTS (SELECT 1 FROM encounter_diagnoses d"
    +" WHERE d.tenant_id=o.tenant_id AND d.facility_id=o.facility_id AND d.encounter_id=o.encounter_id AND d.status='ACTIVE' AND d.diagnosis_role='PRIMARY')",from,to));

  add(r,"quality.diagnoses_with_local_code","Diagnoses coded with a local code instead of a standard classification","Diagnostics codés avec un code local au lieu d'une classification standard","ITEMS",
   MortalityArea.scalar(c,"SELECT count(*) FROM encounter_diagnoses WHERE status='ACTIVE' AND code_system='LOCAL' AND recorded_at>=? AND recorded_at<?",from,to));

  // The hospital's own hours (setting statistics.outcomeLateHours); the name of the figure keeps its first form, so earlier reports still match.
  long late=MortalityArea.scalar(c,"SELECT "+ArrivalSettingReads.OUTCOME_LATE_HOURS);
  add(r,"quality.outcomes_awaiting_confirmation_48h","Proposed outcomes waiting more than "+late+" hours for confirmation (current backlog)","Issues proposées en attente de confirmation depuis plus de "+late+" heures (arriéré actuel)","ITEMS",
   MortalityArea.scalar(c,"SELECT count(*) FROM encounter_outcomes WHERE status='PROPOSED' AND proposed_at<?::timestamptz-make_interval(hours=>"+ArrivalSettingReads.OUTCOME_LATE_HOURS+")",MortalityArea.ts(p.cutoff())));

  add(r,"quality.newborn_without_mother_link","Newborn registrations with no link to the mother","Enregistrements de nouveau-nés sans lien avec la mère","PEOPLE",
   MortalityArea.scalar(c,"SELECT count(*) FROM patient_provisional_reasons WHERE reason='NEWBORN' AND mother_patient_id IS NULL AND recorded_at>=? AND recorded_at<?",from,to));

  add(r,"quality.possible_duplicate_queue_entries","Possible duplicate queue entries (same patient, same consultation point, same day)","Doublons possibles dans la file d'attente (même patient, même point de consultation, même jour)","ITEMS",
   MortalityArea.scalar(c,"SELECT count(*) FROM (SELECT 1 FROM consultation_queue_entries WHERE state<>'REMOVED' AND queued_at>=? AND queued_at<? GROUP BY patient_id,point_id,(queued_at AT TIME ZONE ?)::date HAVING count(*)>1) x",
    from,to,p.zone().getId()));

  // No sex recorded yet (the emergency and quick-entry paths allow it, to be completed later). Never a third sex: an empty field.
  add(r,"quality.registration_sex_not_recorded","Patient registrations with sex not recorded","Enregistrements de patients dont le sexe n'est pas renseigné","PEOPLE",
   MortalityArea.scalar(c,"SELECT count(*) FROM patient_registration_demographics WHERE administrative_sex IS NULL AND recorded_at>=? AND recorded_at<?",from,to));

  add(r,"quality.registration_no_age_information","Patient registrations with no date of birth and no estimated age","Enregistrements de patients sans date de naissance ni âge estimé","PEOPLE",
   MortalityArea.scalar(c,"SELECT count(*) FROM patient_registration_demographics WHERE birth_information_status='UNKNOWN' AND recorded_at>=? AND recorded_at<?",from,to));
  return r;
 }

 private static void add(StatResult r,String key,String en,String fr,String counts,long n){
  r.indicator(key,en,fr,"COUNT",counts);r.count(key,Map.of(),n);r.quality(key,en,fr,n);
 }
}
