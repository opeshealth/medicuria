package org.medicuria.laboratory.api;

import java.sql.*;
import java.time.Instant;
import java.util.*;

/**
 * M11 public read for other modules: the laboratory orders of the given patients requested from a date, one line per order with its tests.
 * Runs on the caller's scoped connection (FORCE RLS applies) and also filters tenant and facility explicitly.
 * Contract: contracts/openapi/medicuria-clinical-order-search-v1.json.
 */
public final class LabOrderReads {
 /** "My reports" totals: lab requests the actor ordered, and lab reports the actor acknowledged, in a period. Binds: tenant, facility, actor, from, to. */
 public static final String LAB_REQUESTS_BY_ACTOR="SELECT count(*) FROM lab_orders WHERE tenant_id=? AND facility_id=? AND ordering_clinician_id=? AND requested_at>=? AND requested_at<?";
 public static final String RESULTS_REVIEWED_BY_ACTOR="SELECT count(*) FROM lab_report_acknowledgements WHERE tenant_id=? AND facility_id=? AND acknowledged_by=? AND acknowledged_at>=? AND acknowledged_at<?";
 /** "My reports": of the reports the actor acknowledged in the period, those acknowledged within the hospital's target after their release. Binds: tenant, facility, actor, from, to, target minutes. */
 public static final String RESULTS_REVIEWED_ON_TIME_BY_ACTOR="SELECT count(*) FROM lab_report_acknowledgements k JOIN lab_reports r ON r.tenant_id=k.tenant_id AND r.facility_id=k.facility_id AND r.report_id=k.report_id"
  +" WHERE k.tenant_id=? AND k.facility_id=? AND k.acknowledged_by=? AND k.acknowledged_at>=? AND k.acknowledged_at<? AND k.acknowledged_at<=r.released_at+make_interval(mins=>?)";
 /** How many orders each visit has that were not cancelled, and how many of them are verified. Binds: tenant, facility, patients (uuid[]), visits (uuid[]). Returns encounter_id, orders, verified. */
 public static final String ORDERS_BY_VISIT="SELECT encounter_id,count(*),count(*) FILTER (WHERE status='VERIFIED') FROM lab_orders WHERE tenant_id=? AND facility_id=? AND patient_id=ANY(?) AND encounter_id=ANY(?) AND status<>'CANCELLED' GROUP BY encounter_id";
 private LabOrderReads(){}
 /** Approved test names cannot be edited, so an older installation still stores them with the set-up marker; staff read the name alone. The stored row stays. */
 static String plainNames(String names){return names==null?null:names.replaceAll("(^|, )SYNTHETIC(?:-DEMO)?[ :]+(?=[^ ,])","$1").replaceAll(" *\\(SYNTHETIC\\)(?=,|$)","");}
 /** code is the order's test codes joined by ", "; display the reviewed test names (the code where a test has no name). */
 public record OrderSummary(UUID orderId,UUID patientId,String status,String code,String display,Instant orderedAt,UUID orderedBy){}

 /** @param like an already escaped ILIKE pattern over test codes and names, or null for none. */
 public static List<OrderSummary> ordersFor(Connection c,UUID tenant,UUID facility,Collection<UUID> patients,Instant from,String like,int limit)throws SQLException{
  if(patients.isEmpty())return List.of();
  String sql="SELECT o.order_id,o.patient_id,o.status,string_agg(i.test_code,', ' ORDER BY i.test_code),string_agg(coalesce(v.display,i.test_code),', ' ORDER BY i.test_code),o.requested_at,o.ordering_clinician_id"
   +" FROM lab_orders o LEFT JOIN lab_order_items i ON i.tenant_id=o.tenant_id AND i.facility_id=o.facility_id AND i.order_id=o.order_id"
   +" LEFT JOIN lab_config_versions v ON v.tenant_id=i.tenant_id AND v.facility_id=i.facility_id AND v.config_id=i.test_config_id"
   +" WHERE o.tenant_id=? AND o.facility_id=? AND o.patient_id=ANY(?) AND o.requested_at>=?"
   +" GROUP BY o.order_id,o.patient_id,o.status,o.requested_at,o.ordering_clinician_id"
   +(like==null?"":" HAVING bool_or(i.test_code ILIKE ? ESCAPE '\\' OR v.display ILIKE ? ESCAPE '\\')")
   +" ORDER BY o.requested_at DESC,o.order_id LIMIT ?";
  try(PreparedStatement p=c.prepareStatement(sql)){
   p.setQueryTimeout(10);int i=1;
   p.setObject(i++,tenant);p.setObject(i++,facility);p.setArray(i++,c.createArrayOf("uuid",patients.toArray()));p.setTimestamp(i++,Timestamp.from(from));
   if(like!=null){p.setString(i++,like);p.setString(i++,like);}
   p.setInt(i,limit);
   List<OrderSummary> out=new ArrayList<>();
   try(ResultSet r=p.executeQuery()){while(r.next())out.add(new OrderSummary(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getString(4),plainNames(r.getString(5)),r.getTimestamp(6).toInstant(),r.getObject(7,UUID.class)));}
   return out;
  }
 }
 /** One order still open for a patient at discharge. version is the released report a doctor may have marked as read, null when none is out. */
 public record OpenOrder(UUID orderId,UUID encounterId,String state,String display,Instant orderedAt,UUID version){}

 /** The laboratory orders of one patient without a released report, or whose latest report nobody acknowledged. Newest first. */
 public static List<OpenOrder> openFor(Connection c,UUID tenant,UUID facility,UUID patient,int limit)throws SQLException{
  String sql="SELECT o.order_id,o.encounter_id,CASE WHEN rp.report_id IS NULL THEN 'RESULT_AWAITED' ELSE 'RESULT_NOT_READ' END,"
   +"coalesce((SELECT string_agg(coalesce(v.display,i.test_code),', ' ORDER BY i.test_code) FROM lab_order_items i LEFT JOIN lab_config_versions v ON v.tenant_id=i.tenant_id AND v.facility_id=i.facility_id AND v.config_id=i.test_config_id"
   +" WHERE i.tenant_id=o.tenant_id AND i.facility_id=o.facility_id AND i.order_id=o.order_id),''),o.requested_at,rp.report_id"
   +" FROM lab_orders o LEFT JOIN LATERAL (SELECT x.report_id FROM lab_reports x WHERE x.tenant_id=o.tenant_id AND x.facility_id=o.facility_id AND x.order_id=o.order_id ORDER BY x.report_version DESC LIMIT 1) rp ON true"
   +" WHERE o.tenant_id=? AND o.facility_id=? AND o.patient_id=? AND o.status<>'CANCELLED'"
   +" AND NOT EXISTS (SELECT 1 FROM lab_report_acknowledgements k WHERE k.tenant_id=o.tenant_id AND k.facility_id=o.facility_id AND k.report_id=rp.report_id)"
   +" ORDER BY o.requested_at DESC,o.order_id LIMIT ?";
  try(PreparedStatement p=c.prepareStatement(sql)){
   p.setQueryTimeout(10);p.setObject(1,tenant);p.setObject(2,facility);p.setObject(3,patient);p.setInt(4,limit);
   List<OpenOrder> out=new ArrayList<>();
   try(ResultSet r=p.executeQuery()){while(r.next())out.add(new OpenOrder(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),plainNames(r.getString(4)),r.getTimestamp(5).toInstant(),r.getObject(6,UUID.class)));}
   return out;
  }
 }
}
