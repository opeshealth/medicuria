package org.medicuria.statistics;

import java.sql.Connection;
import java.sql.SQLException;
import org.medicuria.triage.api.ArrivalSettingReads;

/**
 * Hospital statistician, area "imaging" (M12). Reads imaging_requests, imaging_bookings, imaging_acquisitions and imaging_report_versions of the bound
 * facility: their database policies (R101-R103) admit every row of the session tenant and facility, so aggregates need no extra database authority.
 * Counts, codes and hours only: never a patient or request identifier, an accession number, a study UID or report text.
 *
 * Counting rules. An EXAMINATION is one imaging request. It is "performed" once (one acquisition per request) and "reported" once, at the first VERIFIED
 * ORIGINAL report version. A verified AMENDMENT version is counted under report_amendments and never adds an examination or a report. A report returned
 * for correction and written again is still one report. Breakdowns: modality, and procedure code with its code system.
 */
public final class ImagingArea implements StatArea {
 private static final String[] BY={"modality","codeSystem","code"},BY_OUTCOME={"outcome","modality","codeSystem","code"};
 private static final String KEYS="GROUPING(modality_code),modality_code,GROUPING(procedure_system),procedure_system,GROUPING(procedure_code),procedure_code,";
 private static final String SETS=" GROUP BY GROUPING SETS ((),(modality_code),(procedure_system,procedure_code))";
 private static final String REQUEST=" JOIN imaging_requests q ON (q.tenant_id,q.facility_id,q.request_id)=";

 @Override public String key(){return "imaging";}

 @Override public StatResult compute(Connection c,StatPeriod p)throws SQLException{
  StatResult out=new StatResult(key(),p);
  out.indicator("imaging.examinations_requested","Imaging examinations requested","Examens d'imagerie demandés","COUNT","EVENTS");
  out.indicator("imaging.examinations_scheduled","Imaging examinations given an appointment","Examens d'imagerie programmés","COUNT","EVENTS");
  out.indicator("imaging.examinations_performed","Imaging examinations performed","Examens d'imagerie réalisés","COUNT","EVENTS");
  out.indicator("imaging.examinations_cancelled","Imaging examinations cancelled","Examens d'imagerie annulés","COUNT","EVENTS");
  out.indicator("imaging.examinations_pending","Examinations not yet performed, among those requested in the period","Examens non encore réalisés, parmi ceux demandés sur la période","COUNT","EVENTS");
  out.indicator("imaging.examinations_reported","Imaging examinations with a first verified report","Examens d'imagerie avec un premier compte rendu validé","COUNT","EVENTS");
  out.indicator("imaging.report_amendments","Amendments of verified imaging reports","Rectificatifs de comptes rendus d'imagerie validés","COUNT","EVENTS");
  out.indicator("imaging.turnaround_hours_mean","Mean time from examination to verified report","Délai moyen entre l'examen et le compte rendu validé","HOURS","EVENTS");
  out.indicator("imaging.turnaround_hours_median","Median time from examination to verified report","Délai médian entre l'examen et le compte rendu validé","HOURS","EVENTS");
  out.indicator("imaging.turnaround_eligible","Examinations counted in the turnaround time","Examens pris en compte dans le délai","COUNT","EVENTS");
  out.indicator("imaging.turnaround_missing_performed_time","Examinations left out of the turnaround time: no examination time","Examens exclus du délai : heure de réalisation absente","COUNT","EVENTS");

  // Requests by the date requested and by the date cancelled; pending = requested in the period, not cancelled, nothing acquired when the figures are read.
  LaboratoryArea.grouped(c,p,out,", x AS (SELECT q.modality_code, q.procedure_system, q.procedure_code, (q.created_at>=p.s AND q.created_at<p.e) AS req,"
   +" (q.cancelled_at>=p.s AND q.cancelled_at<p.e) AS can, (q.cancelled_at IS NULL AND NOT EXISTS (SELECT 1 FROM imaging_acquisitions a"
   +" WHERE (a.tenant_id,a.facility_id,a.request_id)=(q.tenant_id,q.facility_id,q.request_id))) AS waiting"
   +" FROM imaging_requests q CROSS JOIN p WHERE (q.created_at>=p.s AND q.created_at<p.e) OR (q.cancelled_at>=p.s AND q.cancelled_at<p.e))"
   +" SELECT "+KEYS+"count(*) FILTER (WHERE req),count(*) FILTER (WHERE can IS TRUE),count(*) FILTER (WHERE req AND waiting) FROM x"+SETS,
   BY,"imaging.examinations_requested","imaging.examinations_cancelled","imaging.examinations_pending");

  // An examination booked, released and booked again in the period is one examination scheduled.
  LaboratoryArea.grouped(c,p,out,", x AS (SELECT DISTINCT q.request_id, q.modality_code, q.procedure_system, q.procedure_code FROM imaging_bookings b"
   +REQUEST+"(b.tenant_id,b.facility_id,b.request_id) CROSS JOIN p WHERE b.booked_at>=p.s AND b.booked_at<p.e)"
   +" SELECT "+KEYS+"count(*) FROM x"+SETS,BY,"imaging.examinations_scheduled");

  // The modality is the one recorded at acquisition.
  LaboratoryArea.grouped(c,p,out,", x AS (SELECT a.outcome, a.modality_code, q.procedure_system, q.procedure_code FROM imaging_acquisitions a"
   +REQUEST+"(a.tenant_id,a.facility_id,a.request_id) CROSS JOIN p WHERE a.performed_at>=p.s AND a.performed_at<p.e)"
   +" SELECT GROUPING(outcome),outcome,"+KEYS+"count(*) FROM x GROUP BY GROUPING SETS ((),(outcome),(modality_code),(procedure_system,procedure_code))",
   BY_OUTCOME,"imaging.examinations_performed");

  LaboratoryArea.grouped(c,p,out,", x AS (SELECT q.modality_code, q.procedure_system, q.procedure_code FROM imaging_report_versions v"
   +REQUEST+"(v.tenant_id,v.facility_id,v.request_id) CROSS JOIN p WHERE v.kind='AMENDMENT' AND v.status='VERIFIED' AND v.verified_at>=p.s AND v.verified_at<p.e)"
   +" SELECT "+KEYS+"count(*) FROM x"+SETS,BY,"imaging.report_amendments");

  // Reported = the first VERIFIED ORIGINAL version of the request, when that verification is in the period; turnaround runs from the acquisition to it.
  long negative=LaboratoryArea.turnaround(c,p,out,", f AS (SELECT q.modality_code, q.procedure_system, q.procedure_code, rv.verified_at AS v, a.performed_at AS col FROM imaging_report_versions rv"
   +REQUEST+"(rv.tenant_id,rv.facility_id,rv.request_id)"
   +" LEFT JOIN imaging_acquisitions a ON (a.tenant_id,a.facility_id,a.request_id)=(rv.tenant_id,rv.facility_id,rv.request_id) CROSS JOIN p"
   +" WHERE rv.kind='ORIGINAL' AND rv.status='VERIFIED' AND rv.verified_at>=p.s AND rv.verified_at<p.e"
   +" AND NOT EXISTS (SELECT 1 FROM imaging_report_versions e WHERE (e.tenant_id,e.facility_id,e.request_id)=(rv.tenant_id,rv.facility_id,rv.request_id)"
   +" AND e.kind='ORIGINAL' AND e.status='VERIFIED' AND (e.verified_at<rv.verified_at OR (e.verified_at=rv.verified_at AND e.version_no<rv.version_no)))),"
   +" d AS (SELECT modality_code, procedure_system, procedure_code, col, (EXTRACT(EPOCH FROM (v-col))/3600.0)::double precision AS h FROM f)"
   +" SELECT "+KEYS+LaboratoryArea.TURNAROUND_COLUMNS+" FROM d"+SETS,
   BY,"imaging.examinations_reported","imaging.turnaround_hours_mean","imaging.turnaround_hours_median","imaging.turnaround_eligible","imaging.turnaround_missing_performed_time");

  // The same examinations as examinations_requested, by where the patient's encounter was when the request was made.
  out.indicator("imaging.examinations_by_requesting_unit","Examinations requested, by the ward or consultation point of the encounter when the request was made","Examens demandés, selon le service d'hospitalisation ou le point de consultation de l'épisode de soins au moment de la demande","COUNT","EVENTS");
  LaboratoryArea.grouped(c,p,out,", x AS (SELECT "+LaboratoryArea.requestingUnit("q","q.created_at")+" FROM imaging_requests q CROSS JOIN p WHERE q.created_at>=p.s AND q.created_at<p.e)"
   +LaboratoryArea.REQUESTING_UNIT_ROWS,LaboratoryArea.REQUESTING_UNIT,"imaging.examinations_by_requesting_unit");

  // The same days as the laboratory (setting statistics.orderOverdueDays).
  long late=LaboratoryArea.scalar(c,p,"SELECT "+ArrivalSettingReads.ORDER_OVERDUE_DAYS);
  out.quality("imaging.acquired_over_7_days_without_verified_report","Examinations performed more than "+late+" days ago with no verified report","Examens réalisés depuis plus de "+late+" jours sans compte rendu validé",
   LaboratoryArea.scalar(c,p,"SELECT count(*) FROM imaging_acquisitions a CROSS JOIN p WHERE a.performed_at<p.cut-make_interval(days=>"+ArrivalSettingReads.ORDER_OVERDUE_DAYS+") AND NOT EXISTS (SELECT 1 FROM imaging_report_versions v"
    +" WHERE (v.tenant_id,v.facility_id,v.request_id)=(a.tenant_id,a.facility_id,a.request_id) AND v.status='VERIFIED')"));
  out.quality("imaging.verified_before_performed_time","Reports verified before the recorded examination time (left out of the turnaround time)","Comptes rendus validés avant l'heure de réalisation enregistrée (exclus du délai)",negative);
  return out;
 }
}
