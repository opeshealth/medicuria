package org.medicuria.triage.api;

/**
 * M03 public read for other modules: the signed-in clinician's own consultation work in a period ("My reports" totals,
 * 2-doctor.html). Each statement runs on the caller's scoped connection (FORCE RLS applies). Binds: tenant, facility,
 * actor, from, to (SEEN_BY_DAY takes the IANA zone first).
 */
public final class ConsultationWorkReads {
 private ConsultationWorkReads(){}
 /** Why the patient came, by visit: the latest queue ticket of each visit that has a reason. Binds: tenant, facility, patients (uuid[]), visits (uuid[]). Returns encounter_id, reason_for_visit. */
 public static final String REASONS_BY_VISIT="SELECT DISTINCT ON (encounter_id) encounter_id,reason_for_visit FROM consultation_queue_entries WHERE tenant_id=? AND facility_id=? AND patient_id=ANY(?) AND encounter_id=ANY(?) AND reason_for_visit IS NOT NULL ORDER BY encounter_id,started_at DESC NULLS LAST,entry_id";
 /** The visits of the consultations this clinician has in progress, longest running first. Binds: tenant, facility, actor, patients (uuid[]), limit. Returns patient_id, encounter_id. */
 public static String ownOpenVisits(java.util.Set<java.util.UUID> patients){return "SELECT patient_id,encounter_id FROM consultation_queue_entries WHERE tenant_id=? AND facility_id=? AND started_by=? AND state='IN_CONSULTATION' AND encounter_id IS NOT NULL AND "+org.medicuria.registration.api.PatientScopeSql.permitted("consultation_queue_entries.patient_id",patients)+" GROUP BY patient_id,encounter_id ORDER BY min(started_at),encounter_id LIMIT ?";}
 /** Open work of one person (a leaver): consultations they started and have not closed. Binds: tenant, facility, actor. */
 public static final String OPEN_CONSULTATIONS_OF_ACTOR="SELECT count(*) FROM consultation_queue_entries WHERE tenant_id=? AND facility_id=? AND started_by=? AND state='IN_CONSULTATION'";
 public static final String PATIENTS_SEEN="SELECT count(DISTINCT patient_id) FROM consultation_queue_entries WHERE tenant_id=? AND facility_id=? AND started_by=? AND started_at>=? AND started_at<?";
 public static final String AVERAGE_WAIT="SELECT round(avg(extract(epoch FROM (started_at-queued_at))/60.0))::bigint FROM consultation_queue_entries WHERE tenant_id=? AND facility_id=? AND started_by=? AND started_at>=? AND started_at<? AND started_at>=queued_at";
 public static final String SEEN_BY_DAY="SELECT (started_at AT TIME ZONE ?)::date AS d,count(DISTINCT patient_id) FROM consultation_queue_entries WHERE tenant_id=? AND facility_id=? AND started_by=? AND started_at>=? AND started_at<? GROUP BY 1 ORDER BY 1";
}
