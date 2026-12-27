package org.medicuria.triage.api;

/**
 * M03 public read for the statistics: emergency cases whose outcome in force is a confirmed death, as an SQL row source. A later outcome of the same case
 * replaces the confirmed one. The caller runs it on its own scoped connection (FORCE RLS applies).
 */
public final class EmergencyDeathReads {
 private EmergencyDeathReads(){}
 /** Columns: tenant_id, facility_id, event_id, patient_id, confirmed_at. {@code outcome}: DECEASED or DEAD_ON_ARRIVAL. */
 public static String confirmed(String outcome){
  if(!java.util.Set.of("DECEASED","DEAD_ON_ARRIVAL").contains(outcome))throw new IllegalArgumentException("outcome");
  return "SELECT x.tenant_id,x.facility_id,x.event_id,x.patient_id,x.recorded_at AS confirmed_at FROM emergency_case_events x WHERE x.kind='OUTCOME_CONFIRMED' AND x.code='"+outcome+"'"
   +" AND NOT EXISTS (SELECT 1 FROM emergency_case_events n WHERE n.tenant_id=x.tenant_id AND n.facility_id=x.facility_id AND n.case_id=x.case_id AND n.kind='OUTCOME' AND n.recorded_at>x.recorded_at)";
 }
}
