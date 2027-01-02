package org.medicuria.operations.api;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * OPS-ROOT (M21) published read: the purchase-order lines that ordered one stock item (procurement_lines.stock_item_id), newest first,
 * with the order reference, supplier, ordered quantity, unit, unit (pack) price, the order currency, the quantity accepted on goods
 * receipt and the supplier invoice amount of that order. Supplier invoices are recorded as one total per order (V020), so there is no
 * invoiced quantity per line: invoiceMinor is the order's invoice total, null while no invoice is recorded.
 * Call inside the caller's scoped transaction (FORCE RLS on cell and facility), so M22 never reads M21 tables directly.
 */
public final class ProcurementOrderPrices {
 private ProcurementOrderPrices(){}
 public record OrderLine(String purchaseRef,String supplierRef,String orderedAt,String description,long quantity,String unit,
  long unitPriceMinor,String currency,long acceptedQuantity,String invoiceRef,Long invoiceMinor){}
 /** At most {@code limit} order lines of the item (between 1 and 200). */
 public static List<OrderLine> forStockItem(JdbcTemplate jdbc,UUID cell,UUID facility,UUID stockItemId,int limit){
  int n=Math.max(1,Math.min(limit,200));
  return jdbc.query(
   "SELECT o.purchase_ref,o.supplier_ref,o.ordered_at::text AS ordered_at,l.description,l.quantity,l.unit,l.unit_price_minor,o.currency,"
   +"COALESCE((SELECT sum(medicuria_operations.m21_receipt_line_accepted(rl.cell_id,rl.facility_id,rl.receipt_id,rl.line_no,rl.quantity_accepted)) FROM medicuria_operations.procurement_receipt_lines rl WHERE rl.cell_id=l.cell_id"
   +" AND rl.facility_id=l.facility_id AND rl.item_id=l.item_id AND rl.line_no=l.line_no),0) AS accepted,"
   +"v.invoice_ref,v.amount_minor AS invoice_minor "
   +"FROM medicuria_operations.procurement_lines l "
   +"JOIN medicuria_operations.procurement_orders o ON o.cell_id=l.cell_id AND o.facility_id=l.facility_id AND o.item_id=l.item_id "
   +"LEFT JOIN medicuria_operations.procurement_invoices v ON v.cell_id=o.cell_id AND v.facility_id=o.facility_id AND v.item_id=o.item_id "
   +"WHERE l.cell_id=? AND l.facility_id=? AND l.stock_item_id=? ORDER BY o.ordered_at DESC,l.line_no LIMIT ?",
   (rs,i)->new OrderLine(rs.getString("purchase_ref"),rs.getString("supplier_ref"),rs.getString("ordered_at"),rs.getString("description"),
    rs.getLong("quantity"),rs.getString("unit"),rs.getLong("unit_price_minor"),rs.getString("currency")==null?null:rs.getString("currency").trim(),
    rs.getLong("accepted"),rs.getString("invoice_ref"),rs.getObject("invoice_minor")==null?null:rs.getLong("invoice_minor")),
   cell,facility,stockItemId,n);
 }
}
