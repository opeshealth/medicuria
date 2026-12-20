package org.medicuria.laboratory.api;

import java.sql.*;
import java.time.Instant;
import java.util.*;

/**
 * M11 public read for the waiting room (M03): patients the laboratory is calling now to give a sample. Runs on the caller's scoped connection, so
 * FORCE RLS limits it to that tenant and facility. No test, reason or result: only who is called and since when.
 */
public final class LabPatientCallReads {
 private LabPatientCallReads(){}
 /** again: the laboratory had already called this patient for the same order. */
 public record ActiveCall(UUID callId,UUID orderId,UUID patientId,boolean again,Instant calledAt){}

 /** The latest call of each order since {@code since}, when it was not unanswered and the order still awaits a sample; newest first. patient null: everybody. */
 public static List<ActiveCall> active(Connection c,UUID patient,Instant since,int limit)throws SQLException{
  String sql="SELECT call_id,order_id,patient_id,again,called_at FROM (SELECT DISTINCT ON (k.order_id) k.call_id,k.order_id,k.patient_id,k.outcome,k.called_at,"
   +"EXISTS(SELECT 1 FROM lab_patient_calls p WHERE p.tenant_id=k.tenant_id AND p.facility_id=k.facility_id AND p.order_id=k.order_id AND p.outcome='CALLED' AND p.called_at<k.called_at) AS again "
   +"FROM lab_patient_calls k JOIN lab_orders o ON o.tenant_id=k.tenant_id AND o.facility_id=k.facility_id AND o.order_id=k.order_id "
   +"WHERE k.called_at>? AND o.status IN ('ACCEPTED','RECOLLECT_REQUIRED') AND (?::uuid IS NULL OR k.patient_id=?::uuid) ORDER BY k.order_id,k.called_at DESC,k.call_id DESC) latest "
   +"WHERE outcome='CALLED' ORDER BY called_at DESC,call_id LIMIT ?";
  try(PreparedStatement p=c.prepareStatement(sql)){
   p.setQueryTimeout(5);String who=patient==null?null:patient.toString();
   p.setTimestamp(1,Timestamp.from(since));p.setString(2,who);p.setString(3,who);p.setInt(4,limit);
   List<ActiveCall> out=new ArrayList<>();
   try(ResultSet r=p.executeQuery()){while(r.next())out.add(new ActiveCall(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getBoolean(4),r.getTimestamp(5).toInstant()));}
   return out;
  }
 }
}
