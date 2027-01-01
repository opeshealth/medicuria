package org.medicuria.medication.api;

import java.math.BigDecimal;
import java.sql.*;
import java.util.*;

/**
 * M08 public read for the medication round (M09): for each order, who prescribed it, what for, the weight written on it, and how far the
 * pharmacy has got with it. Runs on the caller's scoped connection (FORCE RLS applies) and also filters tenant and facility explicitly.
 * Display only; it never decides whether a dose may be given.
 */
public final class DoseRoundOrderReads {
 private DoseRoundOrderReads(){}
 /** AWAITING: the pharmacy has not released the order. RELEASED: a release was authorised. HANDED_OVER: the medicine left the pharmacy.
  *  DEPARTMENT_STOCK: the order never goes to the pharmacy, the ward gives it from its own stock ({@link OrderSupply}, V1640 and V1641). */
 public static final String AWAITING="AWAITING",RELEASED="RELEASED",HANDED_OVER="HANDED_OVER",DEPARTMENT_STOCK="DEPARTMENT_STOCK";
 /** indication and weight are null when the prescriber wrote none. weight is value and unit code, e.g. "72 kg". */
 public record Order(UUID orderId,UUID patientId,UUID prescriberId,String indication,String weight,String pharmacyState){}

 /** Newest prescription first. An order that is not in this tenant and facility is absent. */
 public static Map<UUID,Order> forOrders(Connection c,UUID tenant,UUID facility,Collection<UUID> orders)throws SQLException{
  Map<UUID,Order> out=new LinkedHashMap<>();
  if(orders.isEmpty())return out;
  String released=" FROM medication_release_tickets t JOIN medication_release_decisions d ON d.tenant_id=t.tenant_id AND d.ticket_id=t.ticket_id AND d.decision='AUTHORIZED_FOR_HANDOVER'";
  String ofOrder=" WHERE t.tenant_id=o.tenant_id AND t.facility_id=o.facility_id AND t.order_id=o.order_id)";
  try(PreparedStatement p=c.prepareStatement("SELECT o.order_id,o.patient_id,o.prescriber_id,v.indication_text,v.weight_value,v.weight_unit_code,"
   +"EXISTS (SELECT 1"+released+ofOrder+","
   +"EXISTS (SELECT 1"+released+" JOIN medication_release_handovers h ON h.tenant_id=t.tenant_id AND h.ticket_id=t.ticket_id"+ofOrder
   +","+OrderSupply.FROM_DEPARTMENT
   +" FROM medication_orders o JOIN medication_order_versions v ON v.tenant_id=o.tenant_id AND v.order_id=o.order_id AND v.version=o.current_version"
   +" WHERE o.tenant_id=? AND o.facility_id=? AND o.order_id=ANY(?) ORDER BY o.created_at DESC,o.order_id")){
   p.setQueryTimeout(10);p.setObject(1,tenant);p.setObject(2,facility);p.setArray(3,c.createArrayOf("uuid",orders.toArray()));
   try(ResultSet r=p.executeQuery()){while(r.next()){
    BigDecimal w=r.getBigDecimal(5);String unit=r.getString(6);UUID id=r.getObject(1,UUID.class);
    out.put(id,new Order(id,r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),
     w==null?null:w.stripTrailingZeros().toPlainString()+(unit==null?"":" "+unit),r.getBoolean(8)?HANDED_OVER:r.getBoolean(7)?RELEASED:r.getBoolean(9)?DEPARTMENT_STOCK:AWAITING));
   }}
  }
  return out;
 }
}
