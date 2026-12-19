package org.medicuria.facility.api;

/**
 * M04 public read for other modules: the bed assignments (admissions) the signed-in clinician made in a period
 * ("My reports" totals). Runs on the caller's scoped connection. Binds: tenant, facility, actor, from, to.
 */
public final class BedWorkReads {
 private BedWorkReads(){}
 public static final String ADMISSIONS_BY_ACTOR="SELECT count(*) FROM bed_assignments WHERE tenant_id=? AND facility_id=? AND assigned_by=? AND assigned_at>=? AND assigned_at<?";
}
