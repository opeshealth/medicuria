package org.medicuria.medication.api;

import java.sql.*;
import java.util.UUID;

/**
 * M08 public read for other modules: who supplies the medicine of an order, the pharmacy or the stock of the department (V1640, V1641).
 * DEPARTMENT_STOCK: the order was written for the ward while the hospital's rule medication.ward_orders_from_department_stock was on, and its medicine
 * is not controlled, or the rule medication.ward_controlled_from_department_stock was on as well. Everything else is the pharmacy's: an order before
 * V1640, an outpatient's order, an order to take home, and a controlled medicine as shipped. The database stamped both rules on the order when it was
 * written, so the answer for one version of an order never changes. Runs on the caller's scoped connection (FORCE RLS applies).
 */
public final class OrderSupply {
 private OrderSupply(){}
 public static final String PHARMACY="PHARMACY",DEPARTMENT_STOCK="DEPARTMENT_STOCK";
 /** Whether the department supplies it, for a query that names medication_orders o and its medication_order_versions v. */
 public static final String FROM_DEPARTMENT="(COALESCE(o.supply_source='DEPARTMENT_STOCK',false) AND (COALESCE(o.controlled_from_department_stock,false)"
  +" OR NOT (COALESCE(v.controlled,false) OR medication_name_is_controlled(v.medication_display))))";
 /** The supplier of the current version of one order; an order that is not there is the pharmacy's. */
 public static String of(Connection c,UUID tenant,UUID order)throws SQLException{return of(c,tenant,order,null);}
 /** The supplier of one version of an order; version null: the current one. */
 public static String of(Connection c,UUID tenant,UUID order,Integer version)throws SQLException{
  try(PreparedStatement p=c.prepareStatement("SELECT "+FROM_DEPARTMENT+" FROM medication_orders o JOIN medication_order_versions v ON v.tenant_id=o.tenant_id AND v.order_id=o.order_id"
   +" AND v.version=COALESCE(?,o.current_version) WHERE o.tenant_id=? AND o.order_id=?")){
   p.setQueryTimeout(5);
   if(version==null)p.setNull(1,Types.INTEGER);else p.setInt(1,version);
   p.setObject(2,tenant);p.setObject(3,order);
   try(ResultSet r=p.executeQuery()){return r.next()&&r.getBoolean(1)?DEPARTMENT_STOCK:PHARMACY;}
  }
 }
}
