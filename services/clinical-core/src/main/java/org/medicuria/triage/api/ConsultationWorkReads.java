package org.medicuria.triage.api;

/**
 * M03 public read for other modules: the signed-in clinician's own consultation work in a period ("My reports" totals,
 * 2-doctor.html). Each statement runs on the caller's scoped connection (FORCE RLS applies). Binds: tenant, facility,
 * actor, from, to (SEEN_BY_DAY takes the IANA zone first).
 */
public final class ConsultationWorkReads {
 private ConsultationWorkReads(){}
 public static final String PATIENTS_SEEN="SELECT count(DISTINCT patient_id) FROM consultation_queue_entries WHERE tenant_id=? AND facility_id=? AND started_by=? AND started_at>=? AND started_at<?";
 public static final String AVERAGE_WAIT="SELECT round(avg(extract(epoch FROM (started_at-queued_at))/60.0))::bigint FROM consultation_queue_entries WHERE tenant_id=? AND facility_id=? AND started_by=? AND started_at>=? AND started_at<? AND started_at>=queued_at";
 public static final String SEEN_BY_DAY="SELECT (started_at AT TIME ZONE ?)::date AS d,count(DISTINCT patient_id) FROM consultation_queue_entries WHERE tenant_id=? AND facility_id=? AND started_by=? AND started_at>=? AND started_at<? GROUP BY 1 ORDER BY 1";
}
