package org.medicuria.medication.api;

import java.sql.*;
import java.util.*;

/**
 * M08 published read for the pharmacy role (drawn Prescription detail: prescriber, prescribed, authorised, valid until, indication,
 * weight, and Dose · Route · Frequency · Duration). One medication order at its current version, read on the caller's scoped connection
 * (FORCE RLS applies) with tenant and facility also filtered explicitly. Read only. Contract: contracts/openapi/medicuria-m08-pharmacy-prescription-v1.yaml.
 */
public final class PharmacyPrescriptionReads {
 private PharmacyPrescriptionReads(){}
 public record Prescription(UUID orderId,UUID patientId,String status,UUID prescriberId,String prescribedAt,String authorizedAt,String medication,boolean highAlert,
  String dose,String route,String frequency,boolean asNeeded,String duration,String quantityOrdered,String indication,String weight){}

 private static String qty(java.math.BigDecimal v,String unit){return v==null?null:v.stripTrailingZeros().toPlainString()+(unit==null?"":" "+unit);}

 /** One prescription at its current version, or empty when this facility does not hold the order. The caller has checked the right to read it. */
 public static Optional<Prescription> forOrder(Connection c,UUID tenant,UUID facility,UUID order)throws SQLException{
  String sql="SELECT o.order_id,o.patient_id,v.status,o.prescriber_id,o.created_at,"
   +"(SELECT min(a.recorded_at) FROM medication_order_versions a WHERE a.tenant_id=o.tenant_id AND a.order_id=o.order_id AND a.status='AUTHORIZED') AS authorized_at,"
   +"v.medication_display,v.high_alert,v.dose_value,v.dose_unit_code,v.route_code,v.frequency_code,v.as_needed,v.duration_value,v.duration_unit_code,"
   +"v.dispense_quantity_value,v.dispense_unit_code,v.indication_text,v.weight_value,v.weight_unit_code"
   +" FROM medication_orders o JOIN medication_order_versions v ON v.tenant_id=o.tenant_id AND v.order_id=o.order_id AND v.version=o.current_version"
   +" WHERE o.tenant_id=? AND o.facility_id=? AND o.order_id=?";
  try(PreparedStatement p=c.prepareStatement(sql)){
   p.setQueryTimeout(10);p.setObject(1,tenant);p.setObject(2,facility);p.setObject(3,order);
   try(ResultSet r=p.executeQuery()){
    if(!r.next())return Optional.empty();
    Timestamp auth=r.getTimestamp("authorized_at");
    return Optional.of(new Prescription(r.getObject("order_id",UUID.class),r.getObject("patient_id",UUID.class),r.getString("status"),r.getObject("prescriber_id",UUID.class),
     r.getTimestamp("created_at").toInstant().toString(),auth==null?null:auth.toInstant().toString(),r.getString("medication_display"),r.getBoolean("high_alert"),
     qty(r.getBigDecimal("dose_value"),r.getString("dose_unit_code")),r.getString("route_code"),r.getString("frequency_code"),r.getBoolean("as_needed"),
     qty(r.getBigDecimal("duration_value"),r.getString("duration_unit_code")),qty(r.getBigDecimal("dispense_quantity_value"),r.getString("dispense_unit_code")),
     r.getString("indication_text"),qty(r.getBigDecimal("weight_value"),r.getString("weight_unit_code"))));
   }
  }
 }
}
