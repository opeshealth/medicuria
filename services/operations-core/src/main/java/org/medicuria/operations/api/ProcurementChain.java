package org.medicuria.operations.api;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * OPS-ROOT (M21) published read: the procurement chain of one requisition (items.id, module M21), through the existing keys
 * procurement_orders.item_id, procurement_receipts.item_id and procurement_returns.item_id. Read only.
 * Call inside the caller's scoped transaction (FORCE RLS on cell and facility), so M22 never reads M21 tables directly.
 */
public final class ProcurementChain {
 private ProcurementChain(){}
 /** One linked record: kind REQUISITION, ORDER, RECEIPT or RETURN; id is the requisition id the record pages open by. */
 public record Link(String kind,String id,String reference,String status,String at){}

 /** The requisition id behind an order (purchase_ref), a goods receipt (receipt_ref) or a supplier return (return_ref); empty when none. */
 public static Optional<UUID> requisitionOf(JdbcTemplate jdbc,UUID cell,UUID facility,String kind,String ref){
  String sql=switch(kind){
   case "ORDER"->"SELECT item_id FROM medicuria_operations.procurement_orders WHERE cell_id=? AND facility_id=? AND purchase_ref=?";
   case "RECEIPT"->"SELECT item_id FROM medicuria_operations.procurement_receipts WHERE cell_id=? AND facility_id=? AND receipt_ref=?";
   case "RETURN"->"SELECT item_id FROM medicuria_operations.procurement_returns WHERE cell_id=? AND facility_id=? AND return_ref=?";
   default->null;
  };
  if(sql==null)return Optional.empty();
  return jdbc.query(sql,(rs,i)->rs.getObject(1,UUID.class),cell,facility,ref).stream().findFirst();
 }

 /** The requisition, its order, goods receipts and supplier returns, oldest first. Empty when the id is not an M21 requisition. */
 public static List<Link> chain(JdbcTemplate jdbc,UUID cell,UUID facility,UUID requisitionId){
  List<Link> out=new ArrayList<>();
  String id=requisitionId.toString();
  out.addAll(jdbc.query("SELECT status,created_at::text AS at FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M21'",
   (rs,i)->new Link("REQUISITION",id,id.substring(0,8),rs.getString("status"),rs.getString("at")),cell,facility,requisitionId));
  if(out.isEmpty())return out;
  out.addAll(jdbc.query("SELECT purchase_ref,state,ordered_at::text AS at FROM medicuria_operations.procurement_orders WHERE cell_id=? AND facility_id=? AND item_id=?",
   (rs,i)->new Link("ORDER",id,rs.getString("purchase_ref"),rs.getString("state"),rs.getString("at")),cell,facility,requisitionId));
  out.addAll(jdbc.query("SELECT receipt_ref,received_at::text AS at FROM medicuria_operations.procurement_receipts WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY received_at,receipt_ref",
   (rs,i)->new Link("RECEIPT",id,rs.getString("receipt_ref"),"RECEIVED",rs.getString("at")),cell,facility,requisitionId));
  out.addAll(jdbc.query("SELECT return_ref,reason_code,returned_at::text AS at FROM medicuria_operations.procurement_returns WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY returned_at,return_ref",
   (rs,i)->new Link("RETURN",id,rs.getString("return_ref"),rs.getString("reason_code"),rs.getString("at")),cell,facility,requisitionId));
  return out;
 }
}
