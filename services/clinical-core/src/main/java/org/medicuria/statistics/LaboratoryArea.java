package org.medicuria.statistics;

import java.math.BigDecimal;
import java.sql.*;
import java.util.*;
import org.medicuria.triage.api.ArrivalSettingReads;

/**
 * Hospital statistician, area "laboratory" (M11). Reads lab_orders, lab_order_items, lab_specimens, lab_results and lab_reports of the bound facility:
 * their database policies (R091-R093) admit every row of the session tenant and facility, and the per-patient narrowing of the laboratory module
 * (LabKernel.inScope / lab:facility) exists only in Java, so aggregates need no extra database authority. Counts, codes and hours only: never a patient,
 * order, specimen or result identifier, an accession number or a result value.
 *
 * Counting rules. A TEST is one ordered test (lab_order_items) and is counted once, however many analytes or corrections it has. "Completed" means the
 * test has a result that was verified as first reported (amends_result_id IS NULL, status VERIFIED or AMENDED). A correction of a verified result is a
 * new row (amends_result_id set): it is counted under result_amendments and never adds a test or a verified result. A correction made before
 * verification (supersedes_id) is not an amendment and is not counted. Whole orders are cancelled, never single tests.
 */
public final class LaboratoryArea implements StatArea {
 static final int TIMEOUT=30;
 /** Every query starts with the period as one row: s inclusive start, e exclusive end, cut the instant the figures are read. Three binds, always. */
 static final String PERIOD="WITH p AS (SELECT ?::timestamptz AS s, ?::timestamptz AS e, ?::timestamptz AS cut) ";
 private static final String[] NONE={},CODE={"code"},CATEGORY={"category"},PRIORITY={"priority"};
 private static final String ORIGINAL=" AND r.amends_result_id IS NULL AND r.status IN ('VERIFIED','AMENDED') ";

 @Override public String key(){return "laboratory";}

 @Override public StatResult compute(Connection c,StatPeriod p)throws SQLException{
  StatResult out=new StatResult(key(),p);
  out.indicator("laboratory.orders_requested","Laboratory orders requested","Demandes d'analyses reçues","COUNT","EVENTS");
  out.indicator("laboratory.orders_cancelled","Laboratory orders cancelled","Demandes d'analyses annulées","COUNT","EVENTS");
  out.indicator("laboratory.tests_ordered","Tests ordered","Analyses demandées","COUNT","ITEMS");
  out.indicator("laboratory.tests_completed","Tests completed (verified result), among tests ordered in the period","Analyses terminées (résultat validé), parmi les analyses demandées sur la période","COUNT","ITEMS");
  out.indicator("laboratory.tests_pending","Tests still pending, among tests ordered in the period","Analyses encore en attente, parmi les analyses demandées sur la période","COUNT","ITEMS");
  out.indicator("laboratory.tests_cancelled_with_order","Tests of cancelled orders, among tests ordered in the period","Analyses des demandes annulées, parmi les analyses demandées sur la période","COUNT","ITEMS");
  out.indicator("laboratory.tests_verified","Tests whose first result was verified in the period","Analyses dont le premier résultat a été validé sur la période","COUNT","ITEMS");
  out.indicator("laboratory.results_verified","Results verified (first verification; corrections are counted separately)","Résultats validés (première validation ; les corrections sont comptées à part)","COUNT","ITEMS");
  out.indicator("laboratory.result_amendments","Corrections of verified results (amendments verified)","Corrections de résultats validés (rectificatifs validés)","COUNT","EVENTS");
  out.indicator("laboratory.results_outside_reference","Verified results outside the reference interval (not critical)","Résultats validés hors de l'intervalle de référence (non critiques)","COUNT","ITEMS");
  out.indicator("laboratory.results_critical","Verified critical results","Résultats critiques validés","COUNT","ITEMS");
  out.indicator("laboratory.specimens_collected","Specimens collected","Échantillons prélevés","COUNT","ITEMS");
  out.indicator("laboratory.specimens_received","Specimens received by the laboratory","Échantillons reçus au laboratoire","COUNT","ITEMS");
  out.indicator("laboratory.specimens_rejected","Specimens rejected","Échantillons rejetés","COUNT","ITEMS");
  out.indicator("laboratory.specimens_recollected","Replacement specimens requested after a rejection","Nouveaux prélèvements demandés après un rejet","COUNT","ITEMS");
  out.indicator("laboratory.reports_released","Laboratory reports released","Comptes rendus de laboratoire diffusés","COUNT","EVENTS");
  out.indicator("laboratory.report_amendments","Amended laboratory reports released","Comptes rendus de laboratoire rectifiés diffusés","COUNT","EVENTS");
  out.indicator("laboratory.turnaround_hours_mean","Mean time from specimen collection to verification","Délai moyen entre le prélèvement et la validation","HOURS","ITEMS");
  out.indicator("laboratory.turnaround_hours_median","Median time from specimen collection to verification","Délai médian entre le prélèvement et la validation","HOURS","ITEMS");
  out.indicator("laboratory.turnaround_eligible","Tests counted in the turnaround time","Analyses prises en compte dans le délai","COUNT","ITEMS");
  out.indicator("laboratory.turnaround_missing_collection_time","Tests left out of the turnaround time: no collection time","Analyses exclues du délai : heure de prélèvement absente","COUNT","ITEMS");

  // Orders by the date requested and by the date cancelled (two different events of the same table).
  grouped(c,p,out,", x AS (SELECT o.priority, (o.requested_at>=p.s AND o.requested_at<p.e) AS req, (o.cancelled_at>=p.s AND o.cancelled_at<p.e) AS can"
   +" FROM lab_orders o CROSS JOIN p WHERE (o.requested_at>=p.s AND o.requested_at<p.e) OR (o.cancelled_at>=p.s AND o.cancelled_at<p.e))"
   +" SELECT GROUPING(priority),priority,count(*) FILTER (WHERE req),count(*) FILTER (WHERE can IS TRUE) FROM x GROUP BY GROUPING SETS ((),(priority))",
   PRIORITY,"laboratory.orders_requested","laboratory.orders_cancelled");

  // The tests of the orders requested in the period: ordered = completed + pending + cancelled with their order.
  grouped(c,p,out,", x AS (SELECT i.test_code, o.status='CANCELLED' AS cancelled, EXISTS (SELECT 1 FROM lab_results r"
   +" WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code)=(i.tenant_id,i.facility_id,i.order_id,i.test_code)"+ORIGINAL+") AS done"
   +" FROM lab_order_items i JOIN lab_orders o ON (o.tenant_id,o.facility_id,o.order_id)=(i.tenant_id,i.facility_id,i.order_id) CROSS JOIN p"
   +" WHERE o.requested_at>=p.s AND o.requested_at<p.e)"
   +" SELECT GROUPING(test_code),test_code,count(*),count(*) FILTER (WHERE done),count(*) FILTER (WHERE NOT done AND NOT cancelled),count(*) FILTER (WHERE NOT done AND cancelled)"
   +" FROM x GROUP BY GROUPING SETS ((),(test_code))",
   CODE,"laboratory.tests_ordered","laboratory.tests_completed","laboratory.tests_pending","laboratory.tests_cancelled_with_order");

  // Result rows by the date verified. An amendment row is its own indicator and is in none of the other three.
  grouped(c,p,out,", x AS (SELECT r.test_code, r.amends_result_id IS NULL AS original, r.interpretation FROM lab_results r CROSS JOIN p"
   +" WHERE r.status IN ('VERIFIED','AMENDED') AND r.verified_at>=p.s AND r.verified_at<p.e)"
   +" SELECT GROUPING(test_code),test_code,count(*) FILTER (WHERE original),count(*) FILTER (WHERE NOT original),"
   +"count(*) FILTER (WHERE original AND interpretation='OUTSIDE_REFERENCE'),count(*) FILTER (WHERE original AND interpretation IN ('CRITICAL_LOW','CRITICAL_HIGH'))"
   +" FROM x GROUP BY GROUPING SETS ((),(test_code))",
   CODE,"laboratory.results_verified","laboratory.result_amendments","laboratory.results_outside_reference","laboratory.results_critical");

  // Specimens, each by the date of its own event.
  grouped(c,p,out,"SELECT GROUPING(s.specimen_type_code),s.specimen_type_code,count(*) FROM lab_specimens s CROSS JOIN p"
   +" WHERE s.collected_at>=p.s AND s.collected_at<p.e GROUP BY GROUPING SETS ((),(s.specimen_type_code))",CATEGORY,"laboratory.specimens_collected");
  grouped(c,p,out,"SELECT GROUPING(s.specimen_type_code),s.specimen_type_code,count(*) FROM lab_specimens s CROSS JOIN p"
   +" WHERE s.received_at>=p.s AND s.received_at<p.e GROUP BY GROUPING SETS ((),(s.specimen_type_code))",CATEGORY,"laboratory.specimens_received");
  grouped(c,p,out,"SELECT GROUPING(s.reject_reason_code),s.reject_reason_code,count(*) FROM lab_specimens s CROSS JOIN p"
   +" WHERE s.rejected_at>=p.s AND s.rejected_at<p.e GROUP BY GROUPING SETS ((),(s.reject_reason_code))",CATEGORY,"laboratory.specimens_rejected");
  grouped(c,p,out,"SELECT GROUPING(s.specimen_type_code),s.specimen_type_code,count(*) FROM lab_specimens s CROSS JOIN p"
   +" WHERE s.replaces_specimen_id IS NOT NULL AND s.created_at>=p.s AND s.created_at<p.e GROUP BY GROUPING SETS ((),(s.specimen_type_code))",CATEGORY,"laboratory.specimens_recollected");

  grouped(c,p,out,"SELECT count(*) FILTER (WHERE r.amends_report_id IS NULL),count(*) FILTER (WHERE r.amends_report_id IS NOT NULL) FROM lab_reports r CROSS JOIN p"
   +" WHERE r.released_at>=p.s AND r.released_at<p.e",NONE,"laboratory.reports_released","laboratory.report_amendments");

  // Turnaround: one observation per test, taken at the FIRST result of the test verified as first reported, when that happened in the period.
  long negative=turnaround(c,p,out,", f AS (SELECT r.test_code, r.verified_at AS v, s.collected_at AS col FROM lab_results r"
   +" JOIN lab_specimens s ON (s.tenant_id,s.facility_id,s.specimen_id)=(r.tenant_id,r.facility_id,r.specimen_id) CROSS JOIN p"
   +" WHERE r.verified_at>=p.s AND r.verified_at<p.e"+ORIGINAL
   +" AND NOT EXISTS (SELECT 1 FROM lab_results e WHERE (e.tenant_id,e.facility_id,e.order_id,e.test_code)=(r.tenant_id,r.facility_id,r.order_id,r.test_code)"
   +" AND e.amends_result_id IS NULL AND e.status IN ('VERIFIED','AMENDED') AND (e.verified_at<r.verified_at OR (e.verified_at=r.verified_at AND e.result_id<r.result_id)))),"
   +" d AS (SELECT test_code, col, (EXTRACT(EPOCH FROM (v-col))/3600.0)::double precision AS h FROM f)"
   +" SELECT GROUPING(test_code),test_code,"+TURNAROUND_COLUMNS+" FROM d GROUP BY GROUPING SETS ((),(test_code))",
   CODE,"laboratory.tests_verified","laboratory.turnaround_hours_mean","laboratory.turnaround_hours_median","laboratory.turnaround_eligible","laboratory.turnaround_missing_collection_time");

  // The same tests as tests_ordered, by where the patient's encounter was when the order was made.
  out.indicator("laboratory.tests_by_requesting_unit","Tests ordered, by the ward or consultation point of the encounter when the order was made","Analyses demandées, selon le service d'hospitalisation ou le point de consultation de l'épisode de soins au moment de la demande","COUNT","ITEMS");
  grouped(c,p,out,", x AS (SELECT "+requestingUnit("o","o.requested_at")+" FROM lab_order_items i JOIN lab_orders o ON (o.tenant_id,o.facility_id,o.order_id)=(i.tenant_id,i.facility_id,i.order_id) CROSS JOIN p"
   +" WHERE o.requested_at>=p.s AND o.requested_at<p.e)"+REQUESTING_UNIT_ROWS,REQUESTING_UNIT,"laboratory.tests_by_requesting_unit");

  // Whole orders are cancelled; an order item has no cancellation of its own.
  out.notCaptured("laboratory.tests_cancelled_individually","Single tests cancelled within an order","Analyses annulées individuellement dans une demande","NO_SOURCE_FIELD");
  // Which tests and which results count for a health programme is decided by the approved code lists of the health programmes service, not here.
  out.notCaptured("laboratory.programme_tests","Tests performed for health programmes","Analyses réalisées pour les programmes de santé","NEEDS_HOSPITAL_DEFINITION");
  out.notCaptured("laboratory.programme_positive_results","Positive results for health programme indicators","Résultats positifs pour les indicateurs des programmes de santé","NEEDS_HOSPITAL_DEFINITION");

  out.quality("laboratory.verified_without_collection_time","Results verified in the period whose specimen has no collection time","Résultats validés sur la période dont l'échantillon n'a pas d'heure de prélèvement",
   scalar(c,p,"SELECT count(*) FROM lab_results r JOIN lab_specimens s ON (s.tenant_id,s.facility_id,s.specimen_id)=(r.tenant_id,r.facility_id,r.specimen_id) CROSS JOIN p"
    +" WHERE r.status IN ('VERIFIED','AMENDED') AND r.verified_at>=p.s AND r.verified_at<p.e AND s.collected_at IS NULL"));
  out.quality("laboratory.verified_before_collection_time","Tests verified before the recorded collection time (left out of the turnaround time)","Analyses validées avant l'heure de prélèvement enregistrée (exclues du délai)",negative);
  // The hospital's own days (setting statistics.orderOverdueDays); the name of the figure keeps its first form, so earlier reports still match.
  long late=scalar(c,p,"SELECT "+ArrivalSettingReads.ORDER_OVERDUE_DAYS);
  out.quality("laboratory.orders_open_over_7_days","Orders requested more than "+late+" days ago that are neither verified nor cancelled","Demandes de plus de "+late+" jours ni validées ni annulées",
   scalar(c,p,"SELECT count(*) FROM lab_orders o CROSS JOIN p WHERE o.requested_at<p.cut-make_interval(days=>"+ArrivalSettingReads.ORDER_OVERDUE_DAYS+") AND o.status NOT IN ('VERIFIED','CANCELLED')"));
  return out;
 }

 // ------------------------------------------------------------------ shared with ImagingArea (same package): grouped counts, turnaround, one figure

 /** Breakdown keys of a figure split by requesting unit: a ward, else a consultation point, else service "unknown". */
 static final String[] REQUESTING_UNIT={"ward","clinic","service"};
 /**
  * Two columns, req_ward and req_clinic, for a request row of alias {@code a} that has tenant_id, facility_id and encounter_id, made at the instant
  * {@code at} (SQL written by the area, never caller input). req_ward: the ward of the bed the encounter occupied at that instant. req_clinic: the
  * consultation point of the encounter's queue entry, the latest one queued at or before that instant, else its earliest. Codes only.
  */
 static String requestingUnit(String a,String at){
  return "(SELECT w.ward_code FROM bed_assignments ba JOIN ward_beds wb ON (wb.tenant_id,wb.facility_id,wb.bed_id)=(ba.tenant_id,ba.facility_id,ba.bed_id)"
   +" JOIN ward_units w ON (w.tenant_id,w.facility_id,w.ward_id)=(wb.tenant_id,wb.facility_id,wb.ward_id)"
   +" WHERE (ba.tenant_id,ba.facility_id,ba.encounter_id)=("+a+".tenant_id,"+a+".facility_id,"+a+".encounter_id) AND ba.release_reason IS DISTINCT FROM 'ASSIGNED_IN_ERROR'"
   +" AND ba.assigned_at<="+at+" AND (ba.released_at IS NULL OR ba.released_at>"+at+") ORDER BY ba.assigned_at DESC,ba.assignment_id LIMIT 1) AS req_ward,"
   +"(SELECT cp.code FROM consultation_queue_entries ce JOIN consultation_points cp ON (cp.tenant_id,cp.facility_id,cp.point_id)=(ce.tenant_id,ce.facility_id,ce.point_id)"
   +" WHERE (ce.tenant_id,ce.facility_id,ce.encounter_id)=("+a+".tenant_id,"+a+".facility_id,"+a+".encounter_id)"
   +" ORDER BY (ce.queued_at<="+at+") DESC,CASE WHEN ce.queued_at<="+at+" THEN ce.queued_at END DESC,ce.queued_at,ce.entry_id LIMIT 1) AS req_clinic";
 }
 /**
  * The final SELECT over a relation x that has req_ward and req_clinic: the facility total, then one row per unit. A request made from a bed is under
  * its ward; otherwise under its consultation point; otherwise under service "unknown". Columns as {@link #grouped} expects for {@link #REQUESTING_UNIT}.
  */
 static final String REQUESTING_UNIT_ROWS=" SELECT CASE WHEN GROUPING(u.ward)=1 OR u.ward IS NULL THEN 1 ELSE 0 END,u.ward,CASE WHEN GROUPING(u.clinic)=1 OR u.clinic IS NULL THEN 1 ELSE 0 END,u.clinic,"
  +"CASE WHEN GROUPING(u.svc)=1 OR u.svc IS NULL THEN 1 ELSE 0 END,u.svc,count(*) FROM (SELECT req_ward AS ward,CASE WHEN req_ward IS NULL THEN req_clinic END AS clinic,"
  +"CASE WHEN req_ward IS NULL AND req_clinic IS NULL THEN 'unknown' END AS svc FROM x) u GROUP BY GROUPING SETS ((),(u.ward,u.clinic,u.svc))";

 /** The six figures a turnaround query returns after its breakdown columns, from a relation with h (hours, NULL when the start time is absent) and col (the start time). */
 static final String TURNAROUND_COLUMNS="count(*),count(*) FILTER (WHERE h>=0),count(*) FILTER (WHERE col IS NULL),count(*) FILTER (WHERE h<0),"
  +"round(COALESCE(sum(h) FILTER (WHERE h>=0),0)::numeric,2),round((percentile_cont(0.5) WITHIN GROUP (ORDER BY h) FILTER (WHERE h>=0))::numeric,2)";

 static PreparedStatement prepare(Connection c,StatPeriod p,String sql)throws SQLException{
  PreparedStatement s=c.prepareStatement(PERIOD+sql);
  try{s.setQueryTimeout(TIMEOUT);s.setTimestamp(1,Timestamp.from(p.start()));s.setTimestamp(2,Timestamp.from(p.endExclusive()));s.setTimestamp(3,Timestamp.from(p.cutoff()));return s;}
  catch(SQLException|RuntimeException e){s.close();throw e;}
 }
 /** Breakdown of one row: per key a GROUPING() flag (0 = the row is split by this key) followed by the value. All flags 1 = the facility total ({}). */
 static Map<String,String> breakdown(ResultSet r,String[] keys)throws SQLException{
  Map<String,String> b=new LinkedHashMap<>();
  for(int i=0;i<keys.length;i++)if(r.getInt(2*i+1)==0){String v=r.getString(2*i+2);b.put(keys[i],v==null?"unknown":v);}
  return b;
 }
 /**
  * Runs one aggregate query and adds a count row per result row and indicator. Columns: per key (GROUPING flag, value), then one count per indicator.
  * A GROUPING SETS query that contains () always returns the facility total, also when nothing was recorded (a real zero).
  */
 static void grouped(Connection c,StatPeriod p,StatResult out,String sql,String[] keys,String... indicators)throws SQLException{
  try(PreparedStatement s=prepare(c,p,sql);ResultSet r=s.executeQuery()){
   while(r.next()){
    Map<String,String> b=breakdown(r,keys);
    for(int i=0;i<indicators.length;i++)out.count(indicators[i],b,r.getLong(2*keys.length+1+i));
   }
  }
 }
 /**
  * Columns after the keys: {@link #TURNAROUND_COLUMNS}. The mean is given as total hours over eligible observations (UNDEFINED when there is none); an
  * observation whose end is before its start is left out and returned (facility total) so the caller reports it as a data-quality figure.
  */
 static long turnaround(Connection c,StatPeriod p,StatResult out,String sql,String[] keys,String all,String mean,String median,String eligible,String missing)throws SQLException{
  long negative=0;
  try(PreparedStatement s=prepare(c,p,sql);ResultSet r=s.executeQuery()){
   while(r.next()){
    Map<String,String> b=breakdown(r,keys);int k=2*keys.length;
    long n=r.getLong(k+2);BigDecimal hours=r.getBigDecimal(k+5),mid=r.getBigDecimal(k+6);
    out.count(all,b,r.getLong(k+1));out.count(eligible,b,n);out.count(missing,b,r.getLong(k+3));
    out.rate(mean,b,hours==null?BigDecimal.ZERO:hours,BigDecimal.valueOf(n),2,false);
    out.row(median,b,n==0?null:mid,n==0?"UNDEFINED":"OBSERVED");
    if(b.isEmpty())negative=r.getLong(k+4);
   }
  }
  return negative;
 }
 static long scalar(Connection c,StatPeriod p,String sql)throws SQLException{
  try(PreparedStatement s=prepare(c,p,sql);ResultSet r=s.executeQuery()){return r.next()?r.getLong(1):0L;}
 }
}
