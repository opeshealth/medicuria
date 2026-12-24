package org.medicuria.imaging.api;

import java.sql.*;
import java.time.Instant;
import java.util.*;

/**
 * M12 public read for other modules: the imaging requests of the given patients made from a date. A cancelled request shows the status CANCELLED.
 * Runs on the caller's scoped connection (FORCE RLS applies) and also filters tenant and facility explicitly.
 * Contract: contracts/openapi/medicuria-clinical-order-search-v1.json.
 */
public final class ImagingOrderReads {
 /** "My reports" total: imaging requests the actor made in a period. Binds: tenant, facility, actor, from, to. */
 public static final String IMAGING_REQUESTS_BY_ACTOR="SELECT count(*) FROM imaging_requests WHERE tenant_id=? AND facility_id=? AND requester_id=? AND created_at>=? AND created_at<?";
 /** How many requests each visit has that were not cancelled or declined, and how many of them are verified. Binds: tenant, facility, patients (uuid[]), visits (uuid[]). Returns encounter_id, requests, verified. */
 public static final String REQUESTS_BY_VISIT="SELECT encounter_id,count(*),count(*) FILTER (WHERE lifecycle_state='VERIFIED') FROM imaging_requests WHERE tenant_id=? AND facility_id=? AND patient_id=ANY(?) AND encounter_id=ANY(?) AND cancelled_at IS NULL AND lifecycle_state NOT IN ('CANCELLED','DECLINED') GROUP BY encounter_id";
 private ImagingOrderReads(){}
 public record OrderSummary(UUID orderId,UUID patientId,String status,String code,String display,Instant orderedAt,UUID orderedBy){}

 /** @param like an already escaped ILIKE pattern over procedure code and name, or null for none. */
 public static List<OrderSummary> ordersFor(Connection c,UUID tenant,UUID facility,Collection<UUID> patients,Instant from,String like,int limit)throws SQLException{
  if(patients.isEmpty())return List.of();
  String sql="SELECT request_id,patient_id,CASE WHEN cancelled_at IS NOT NULL THEN 'CANCELLED' ELSE lifecycle_state END,procedure_code,procedure_display,created_at,requester_id"
   +" FROM imaging_requests WHERE tenant_id=? AND facility_id=? AND patient_id=ANY(?) AND created_at>=?"
   +(like==null?"":" AND (procedure_display ILIKE ? ESCAPE '\\' OR procedure_code ILIKE ? ESCAPE '\\')")
   +" ORDER BY created_at DESC,request_id LIMIT ?";
  try(PreparedStatement p=c.prepareStatement(sql)){
   p.setQueryTimeout(10);int i=1;
   p.setObject(i++,tenant);p.setObject(i++,facility);p.setArray(i++,c.createArrayOf("uuid",patients.toArray()));p.setTimestamp(i++,Timestamp.from(from));
   if(like!=null){p.setString(i++,like);p.setString(i++,like);}
   p.setInt(i,limit);
   List<OrderSummary> out=new ArrayList<>();
   try(ResultSet r=p.executeQuery()){while(r.next())out.add(new OrderSummary(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getString(4),r.getString(5),r.getTimestamp(6).toInstant(),r.getObject(7,UUID.class)));}
   return out;
  }
 }
 /** One order still open for a patient at discharge. version is the released report a doctor may have marked as read, null when none is out. */
 public record OpenOrder(UUID orderId,UUID encounterId,String state,String display,Instant orderedAt,UUID version){}

 /** The imaging requests of one patient without a verified report, or whose latest report the requester has not acknowledged. Newest first. */
 public static List<OpenOrder> openFor(Connection c,UUID tenant,UUID facility,UUID patient,int limit)throws SQLException{
  String sql="SELECT o.request_id,o.encounter_id,CASE WHEN rv.version_id IS NULL THEN 'RESULT_AWAITED' ELSE 'RESULT_NOT_READ' END,o.procedure_display,o.created_at,rv.version_id"
   +" FROM imaging_requests o LEFT JOIN LATERAL (SELECT x.version_id FROM imaging_report_versions x WHERE x.tenant_id=o.tenant_id AND x.facility_id=o.facility_id AND x.request_id=o.request_id AND x.status='VERIFIED' ORDER BY x.version_no DESC LIMIT 1) rv ON true"
   +" WHERE o.tenant_id=? AND o.facility_id=? AND o.patient_id=? AND o.cancelled_at IS NULL AND o.lifecycle_state NOT IN ('CANCELLED','DECLINED')"
   +" AND NOT EXISTS (SELECT 1 FROM imaging_events e WHERE e.tenant_id=o.tenant_id AND e.facility_id=o.facility_id AND e.request_id=o.request_id AND e.event_type='REPORT_ACKNOWLEDGED' AND e.detail->>'versionId'=rv.version_id::text)"
   +" ORDER BY o.created_at DESC,o.request_id LIMIT ?";
  try(PreparedStatement p=c.prepareStatement(sql)){
   p.setQueryTimeout(10);p.setObject(1,tenant);p.setObject(2,facility);p.setObject(3,patient);p.setInt(4,limit);
   List<OpenOrder> out=new ArrayList<>();
   try(ResultSet r=p.executeQuery()){while(r.next())out.add(new OpenOrder(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getString(3),r.getString(4),r.getTimestamp(5).toInstant(),r.getObject(6,UUID.class)));}
   return out;
  }
 }
}
