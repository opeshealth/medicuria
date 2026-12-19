package org.medicuria.operations.billing;

import java.util.*;
import org.medicuria.operations.api.ApprovalsSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.springframework.stereotype.Component;

/**
 * M19's part of the approvals inbox: discount requests (m19:discount_approve) and deposit refund requests (m19:refund_approve) waiting
 * for a decision. Never an item the viewer asked for or captured (the same maker-checker rules as BillingService.decideDiscount and
 * DepositService). Read-only.
 */
@Component
public class M19ApprovalsSource implements ApprovalsSource {
 private static final int LIMIT=100;
 private final BillingCore core;
 public M19ApprovalsSource(BillingCore core){this.core=core;}

 @Override public String module(){return "M19";}

 @Override public List<Map<String,Object>> pendingFor(OperationWorkflow.Actor a){
  boolean discounts=a.permissions().contains("m19:discount_approve"),refunds=a.permissions().contains("m19:refund_approve");
  if(!discounts&&!refunds)return List.of();
  return core.scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>();
   if(discounts)for(var r:core.jdbc.queryForList(
    "SELECT c.charge_id,c.description,c.discount_requested_minor,c.currency,c.discount_requested_at,c.version FROM medicuria_operations.m19_charges c "+
    "WHERE c.cell_id=? AND c.facility_id=? AND c.status='CALCULATED' AND c.discount_request_status='PENDING' "+
    "AND c.discount_requested_by<>? AND c.created_by<>? ORDER BY c.discount_requested_at,c.charge_id LIMIT ?",
    a.cell(),a.facility(),a.actor(),a.actor(),LIMIT)){
    out.add(item("DISCOUNT",r.get("charge_id"),"Discount: "+r.get("description"),r.get("discount_requested_minor"),r.get("currency"),
     r.get("discount_requested_at"),r.get("version"),"m19:discount_approve"));
   }
   if(refunds)for(var r:core.jdbc.queryForList(
    "SELECT f.refund_id,f.amount_minor,f.currency,f.reason,f.requested_at,f.version FROM medicuria_operations.m19_deposit_refunds f "+
    "WHERE f.cell_id=? AND f.facility_id=? AND f.status='REQUESTED' AND f.requested_by<>? ORDER BY f.requested_at,f.refund_id LIMIT ?",
    a.cell(),a.facility(),a.actor(),LIMIT)){
    out.add(item("DEPOSIT_REFUND",r.get("refund_id"),"Deposit refund: "+r.get("reason"),r.get("amount_minor"),r.get("currency"),
     r.get("requested_at"),r.get("version"),"m19:refund_approve"));
   }
   return out;
  });
 }

 private static Map<String,Object> item(String kind,Object id,String title,Object amount,Object currency,Object since,Object version,String perm){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("source","M19");m.put("kind",kind);m.put("id",String.valueOf(id));m.put("title",title);
  m.put("amountMinor",amount);m.put("currency",currency);m.put("since",since);m.put("version",version);m.put("decidePermission",perm);
  return m;
 }
}
