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
}
