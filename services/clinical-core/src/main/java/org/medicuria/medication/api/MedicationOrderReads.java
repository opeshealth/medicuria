package org.medicuria.medication.api;

import java.sql.*;
import java.time.Instant;
import java.util.*;

/**
 * M08 public read for other modules: the medication orders of the given patients placed from a date. Runs on the caller's scoped connection
 * (FORCE RLS applies) and also filters tenant and facility explicitly. Contract: contracts/openapi/medicuria-clinical-order-search-v1.json.
 */
public final class MedicationOrderReads {
 /** "My reports" total: orders the actor prescribed (not drafts) in a period. Binds: tenant, facility, actor, from, to. */
 public static final String PRESCRIPTIONS_BY_ACTOR="SELECT count(*) FROM medication_orders WHERE tenant_id=? AND facility_id=? AND prescriber_id=? AND created_at>=? AND created_at<? AND status<>'DRAFT'";
 private MedicationOrderReads(){}
 /** One medication order at its current version. code is the formulary entry; display is the medication text the prescriber saw. */
 public record OrderSummary(UUID orderId,UUID patientId,String status,String code,String display,Instant orderedAt,UUID orderedBy){}

 /** @param like an already escaped ILIKE pattern over code and display, or null for none. */
 public static List<OrderSummary> ordersFor(Connection c,UUID tenant,UUID facility,Collection<UUID> patients,Instant from,String like,int limit)throws SQLException{
  if(patients.isEmpty())return List.of();
  String sql="SELECT o.order_id,o.patient_id,o.status,v.formulary_entry_id::text,v.medication_display,o.created_at,o.prescriber_id"
   +" FROM medication_orders o JOIN medication_order_versions v ON v.tenant_id=o.tenant_id AND v.order_id=o.order_id AND v.version=o.current_version"
   +" WHERE o.tenant_id=? AND o.facility_id=? AND o.patient_id=ANY(?) AND o.created_at>=?"
   +(like==null?"":" AND (v.medication_display ILIKE ? ESCAPE '\\' OR v.formulary_entry_id::text ILIKE ? ESCAPE '\\')")
   +" ORDER BY o.created_at DESC,o.order_id LIMIT ?";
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
}
