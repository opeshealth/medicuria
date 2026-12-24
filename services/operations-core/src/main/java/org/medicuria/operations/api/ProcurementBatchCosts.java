package org.medicuria.operations.api;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * OPS-ROOT (M21) published read: the goods-received lines that delivered one batch number, newest first, with the supplier, receipt
 * quantity accepted and unit cost (snapshot from V730, else the order line price). Lines whose description names the product come first.
 * Call inside the caller's scoped transaction (FORCE RLS on cell and facility), so feature modules never read M21 tables directly.
 */
public final class ProcurementBatchCosts {
 private ProcurementBatchCosts(){}
 public record Delivery(String supplierRef,String receiptRef,String receivedAt,String description,String unit,Long unitCostMinor,String currency,Long accepted){}
 /** At most 50 deliveries of the batch; an empty {@code product} means any product. */
 public static List<Delivery> deliveries(JdbcTemplate jdbc,UUID cell,UUID facility,String lot,String product){
  String p=product==null?"":product;
  return jdbc.query(
   "SELECT o.supplier_ref,r.receipt_ref,r.received_at::text AS received_at,pl.description,pl.unit,"
   +"coalesce(rl.unit_cost_minor,pl.unit_price_minor) AS unit_cost_minor,coalesce(rl.currency,o.currency) AS currency,rl.quantity_accepted "
   +"FROM medicuria_operations.procurement_receipt_lines rl "
   +"JOIN medicuria_operations.procurement_receipts r ON r.cell_id=rl.cell_id AND r.facility_id=rl.facility_id AND r.receipt_id=rl.receipt_id "
   +"JOIN medicuria_operations.procurement_lines pl ON pl.cell_id=rl.cell_id AND pl.facility_id=rl.facility_id AND pl.item_id=rl.item_id AND pl.line_no=rl.line_no "
   +"LEFT JOIN medicuria_operations.procurement_orders o ON o.cell_id=rl.cell_id AND o.facility_id=rl.facility_id AND o.item_id=rl.item_id "
   +"WHERE rl.cell_id=? AND rl.facility_id=? AND upper(rl.lot_code)=upper(?) AND rl.quantity_accepted>0 "
   +"ORDER BY (CASE WHEN ?<>'' AND position(upper(?) IN upper(pl.description))>0 THEN 0 ELSE 1 END),r.received_at DESC LIMIT 50",
   (rs,i)->new Delivery(rs.getString("supplier_ref"),rs.getString("receipt_ref"),rs.getString("received_at"),rs.getString("description"),rs.getString("unit"),
    rs.getObject("unit_cost_minor")==null?null:rs.getLong("unit_cost_minor"),rs.getString("currency")==null?null:rs.getString("currency").trim(),rs.getLong("quantity_accepted")),
   cell,facility,lot,p,p);
 }
}
