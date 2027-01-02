package org.medicuria.triage.api;

/**
 * M03 public read for other modules: emergency arrivals of patients already on file (EMERGENCY_KNOWN, V841), for
 * aggregate statistics. A derived table with columns patient_id, tenant_id, arrival_mode, recorded_at; the caller
 * filters on recorded_at. Runs on the caller's scoped connection (FORCE RLS applies).
 */
public final class EmergencyArrivalReads {
 private EmergencyArrivalReads(){}
 /** The patients this hospital first registered by an emergency arrival (V036), on the caller's scoped connection. */
 public static java.util.List<java.util.UUID> firstRegistered(java.sql.Connection c,org.medicuria.security.TrustedAccessContext a) throws java.sql.SQLException {
  try(var s=c.prepareStatement("SELECT patient_id FROM m03_emergency_intakes WHERE tenant_id=? AND facility_id=?")){
   s.setQueryTimeout(5);s.setObject(1,a.tenantId());s.setObject(2,a.facilityId());
   var out=new java.util.ArrayList<java.util.UUID>();
   try(var r=s.executeQuery()){while(r.next())out.add(r.getObject(1,java.util.UUID.class));}
   return out;
  }
 }
 public static final String KNOWN_ARRIVALS="(SELECT tenant_id,patient_id,arrival_mode,recorded_at FROM m03_emergency_known_arrivals)";
}
