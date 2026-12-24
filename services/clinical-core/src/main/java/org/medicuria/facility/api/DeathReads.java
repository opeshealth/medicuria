package org.medicuria.facility.api;

import org.medicuria.registration.api.DeathMarks;

/**
 * M04 public read for the statistics: the deaths and the ends of stay the hospital counts, as SQL row sources for a FROM clause. The caller runs them on its
 * own scoped connection (FORCE RLS applies) and picks the period on confirmed_at.
 */
public final class DeathReads {
 private DeathReads(){}
 /** The person's deaths as counted everywhere: confirmed DECEASED outcomes and deaths signed by a doctor (V518), one per person, the first of them.
  *  A death that was corrected afterwards (V1241) is not counted. The columns are those of encounter_outcomes that the figures read. */
 public static final String DEATHS="(SELECT DISTINCT ON (z.tenant_id,z.facility_id,z.patient_id) z.* FROM ("
  +"SELECT tenant_id,facility_id,outcome_id,encounter_id,patient_id,'DECEASED'::text AS outcome,'CONFIRMED'::text AS status,confirmed_at FROM encounter_outcomes WHERE outcome='DECEASED' AND status='CONFIRMED'"
  +" UNION ALL SELECT tenant_id,facility_id,confirmation_id,encounter_id,patient_id,'DECEASED','CONFIRMED',confirmed_at FROM death_confirmations) z"
  +" WHERE NOT "+DeathMarks.correctedSince("z","confirmed_at")
  +" ORDER BY z.tenant_id,z.facility_id,z.patient_id,z.confirmed_at)";
 /** The deaths signed by a doctor and not corrected afterwards, one per person, each with its latest civil registration (V1330); the columns are empty without one. */
 public static final String SIGNED="(SELECT DISTINCT ON (y.tenant_id,y.facility_id,y.patient_id) y.tenant_id,y.facility_id,y.patient_id,y.confirmed_at,v.declared_on,v.code_direct,v.code_due_to,v.code_underlying"
  +" FROM death_confirmations y LEFT JOIN LATERAL (SELECT * FROM death_civil_registrations x WHERE x.tenant_id=y.tenant_id AND x.facility_id=y.facility_id AND x.confirmation_id=y.confirmation_id"
  +" ORDER BY x.revision DESC LIMIT 1) v ON true WHERE NOT "+DeathMarks.correctedSince("y","confirmed_at")+" ORDER BY y.tenant_id,y.facility_id,y.patient_id,y.confirmed_at)";
 /** Confirmed discharges (also against advice) of visits without a signed death, and the counted deaths. */
 public static final String EXITS="(SELECT tenant_id,facility_id,encounter_id,outcome::text AS outcome,status::text AS status,confirmed_at FROM encounter_outcomes e WHERE status='CONFIRMED' AND outcome IN ('DISCHARGED','LEFT_AGAINST_ADVICE')"
  +" AND NOT EXISTS (SELECT 1 FROM death_confirmations y WHERE y.tenant_id=e.tenant_id AND y.facility_id=e.facility_id AND y.encounter_id=e.encounter_id)"
  +" UNION ALL SELECT tenant_id,facility_id,encounter_id,outcome,status,confirmed_at FROM "+DEATHS+" x)";
}
