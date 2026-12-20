package org.medicuria.triage.api;

/**
 * M03 public read for other modules: emergency arrivals of patients already on file (EMERGENCY_KNOWN, V841), for
 * aggregate statistics. A derived table with columns patient_id, tenant_id, arrival_mode, recorded_at; the caller
 * filters on recorded_at. Runs on the caller's scoped connection (FORCE RLS applies).
 */
public final class EmergencyArrivalReads {
 private EmergencyArrivalReads(){}
 public static final String KNOWN_ARRIVALS="(SELECT tenant_id,patient_id,arrival_mode,recorded_at FROM m03_emergency_known_arrivals)";
}
