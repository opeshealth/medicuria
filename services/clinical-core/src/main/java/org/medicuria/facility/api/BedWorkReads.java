package org.medicuria.facility.api;

/**
 * M04 public read for other modules: the bed assignments (admissions) the signed-in clinician made in a period
 * ("My reports" totals). Runs on the caller's scoped connection. Binds: tenant, facility, actor, from, to.
 */
public final class BedWorkReads {
 private BedWorkReads(){}
 /** The ward name of the patient's open bed assignment, if any (tenant, facility, patient). Used by M11 to stamp a lab order's requesting unit. */
 public static final String CURRENT_WARD_OF_PATIENT="SELECT w.ward_name FROM bed_assignments a JOIN ward_beds b ON b.tenant_id=a.tenant_id AND b.facility_id=a.facility_id AND b.bed_id=a.bed_id "
  +"JOIN ward_units w ON w.tenant_id=b.tenant_id AND w.facility_id=b.facility_id AND w.ward_id=b.ward_id WHERE a.tenant_id=? AND a.facility_id=? AND a.patient_id=? AND a.released_at IS NULL ORDER BY a.assigned_at DESC LIMIT 1";
 public static final String ADMISSIONS_BY_ACTOR="SELECT count(*) FROM bed_assignments WHERE tenant_id=? AND facility_id=? AND assigned_by=? AND assigned_at>=? AND assigned_at<?";
}
