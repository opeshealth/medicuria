package org.medicuria.operations.billing;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.*;
import org.medicuria.operations.api.MoneyFigures;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import org.springframework.stereotype.Component;

/** M19's money figures for the director (revenue, invoiced, owed by insurers), read from M19's own tables only. Read-only. */
@Component
public class M19MoneyFigures implements MoneyFigures {
 private final BillingCore core;
 public M19MoneyFigures(BillingCore core){this.core=core;}

 @Override public List<Map<String,Object>> summary(OperationWorkflow.Actor a,Instant from,Instant to){
  if(!a.permissions().contains("gov:read"))a.require("m19:read");
  if(from==null||to==null||!to.isAfter(from))throw new WorkflowViolation("invalid_range");
  return core.scoped(a,()->core.jdbc.queryForList(
   "WITH c AS (SELECT code,minor_digits FROM medicuria_operations.m19_currencies WHERE cell_id=? AND facility_id=? AND status='ACTIVE'),"+
   " p AS (SELECT currency,sum(amount_minor) s FROM medicuria_operations.m19_payments WHERE cell_id=? AND facility_id=? AND status='CONFIRMED' AND resolved_at>=? AND resolved_at<? GROUP BY currency),"+
   " i AS (SELECT currency,sum(total_minor) s FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND status IN('ISSUED','SETTLED') AND issued_at>=? AND issued_at<? GROUP BY currency),"+
   " o AS (SELECT currency,sum(payer_allocated_minor-payer_settled_minor) s FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND status='ISSUED' GROUP BY currency) "+
   "SELECT btrim(c.code) AS currency,c.minor_digits AS \"minorDigits\",COALESCE(p.s,0) AS \"revenueMinor\",COALESCE(i.s,0) AS \"invoicedMinor\",COALESCE(o.s,0) AS \"owedByInsurersMinor\" "+
   "FROM c LEFT JOIN p ON p.currency=c.code LEFT JOIN i ON i.currency=c.code LEFT JOIN o ON o.currency=c.code ORDER BY c.code",
   a.cell(),a.facility(),a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(to),a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(to),a.cell(),a.facility()));
 }

 @Override public Map<String,Object> byMethod(OperationWorkflow.Actor a,Instant from,Instant to){
  if(!a.permissions().contains("gov:read"))a.require("m19:read");
  if(from==null||to==null||!to.isAfter(from))throw new WorkflowViolation("invalid_range");
  Object[] scope={a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(to)};
  String span="WHERE %1$s.cell_id=? AND %1$s.facility_id=? AND %2$s>=? AND %2$s<? ",digits="JOIN medicuria_operations.m19_currencies c ON c.cell_id=x.cell_id AND c.facility_id=x.facility_id AND c.code=x.currency ";
  return core.scoped(a,()->{
   List<Object> args=new ArrayList<>();for(int i=0;i<4;i++)args.addAll(List.of(scope));
   // Money that changed hands. A deposit counts on the day it is received, not again when it is used on a bill (that is no payment).
   List<Map<String,Object>> items=core.jdbc.queryForList("SELECT btrim(x.currency) AS currency,c.minor_digits AS \"minorDigits\",t.kind AS method,COALESCE(sum(x.received),0)::bigint AS \"receivedMinor\",COALESCE(sum(x.back),0)::bigint AS \"paidBackMinor\" FROM ("+
    "SELECT p.cell_id,p.facility_id,p.currency,p.tender_code,p.amount_minor AS received,0 AS back FROM medicuria_operations.m19_payments p "+span.formatted("p","p.resolved_at")+"AND p.status='CONFIRMED' "+
    "UNION ALL SELECT d.cell_id,d.facility_id,d.currency,d.tender_code,d.amount_minor,0 FROM medicuria_operations.m19_folio_deposits d "+span.formatted("d","d.issued_at")+
    "UNION ALL SELECT r.cell_id,r.facility_id,r.currency,p.tender_code,0,r.amount_minor FROM medicuria_operations.m19_refunds r JOIN medicuria_operations.m19_payments p ON p.cell_id=r.cell_id AND p.facility_id=r.facility_id AND p.payment_id=r.payment_id "+span.formatted("r","r.settled_at")+"AND r.status='SETTLED' "+
    "UNION ALL SELECT r.cell_id,r.facility_id,r.currency,d.tender_code,0,r.amount_minor FROM medicuria_operations.m19_deposit_refunds r JOIN medicuria_operations.m19_folio_deposits d ON d.cell_id=r.cell_id AND d.facility_id=r.facility_id AND d.deposit_id=r.deposit_id "+span.formatted("r","r.settled_at")+"AND r.status='SETTLED') x "+
    "JOIN medicuria_operations.m19_tender_types t ON t.cell_id=x.cell_id AND t.facility_id=x.facility_id AND t.code=x.tender_code "+digits+"GROUP BY 1,2,3 ORDER BY 1,3",args.toArray());
   args.subList(8,16).clear();
   List<Map<String,Object>> insurers=core.jdbc.queryForList("SELECT btrim(x.currency) AS currency,c.minor_digits AS \"minorDigits\",COALESCE(sum(x.billed),0)::bigint AS \"billedMinor\",COALESCE(sum(x.settled),0)::bigint AS \"settledMinor\" FROM ("+
    "SELECT l.cell_id,l.facility_id,l.currency,l.amount_minor AS billed,0 AS settled FROM medicuria_operations.m19_payer_allocations l "+span.formatted("l","l.allocated_at")+"AND l.status<>'RELEASED' "+
    "UNION ALL SELECT l.cell_id,l.facility_id,l.currency,0,l.amount_minor FROM medicuria_operations.m19_payer_allocations l "+span.formatted("l","l.closed_at")+"AND l.status='SETTLED') x "+digits+"GROUP BY 1,2 ORDER BY 1",args.toArray());
   return Map.of("items",items,"insurers",insurers);
  });
 }
}
