package org.medicuria.operations.billing;

import java.sql.Timestamp;
import java.time.Instant;
import java.time.ZoneId;
import java.util.*;
import org.medicuria.operations.api.MoneyFigures;
import org.medicuria.operations.api.MoneyMovements;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import org.springframework.stereotype.Component;

/** M19's money figures for the director (revenue, invoiced, deposits, insurers, money paid back, supplier bills to pay), read from M19's own tables only. Read-only.
 * A transfer marked "Not received" is neither money received nor money paid back, as in payments/totals. */
@Component
public class M19MoneyFigures implements MoneyFigures,MoneyMovements {
 private final BillingCore core;
 public M19MoneyFigures(BillingCore core){this.core=core;}

 @Override public List<Map<String,Object>> summary(OperationWorkflow.Actor a,Instant from,Instant to){
  if(!a.permissions().contains("gov:read"))a.require("m19:read");
  if(from==null||to==null||!to.isAfter(from))throw new WorkflowViolation("invalid_range");
  return core.scoped(a,()->core.jdbc.queryForList(
   "WITH c AS (SELECT code,minor_digits FROM medicuria_operations.m19_currencies WHERE cell_id=? AND facility_id=? AND status='ACTIVE'),"+
   " p AS (SELECT currency,sum(amount_minor) s FROM medicuria_operations.m19_payments p WHERE cell_id=? AND facility_id=? AND status='CONFIRMED' AND resolved_at>=? AND resolved_at<? "+CashierService.ARRIVED_PAYMENT+"GROUP BY currency),"+
   " i AS (SELECT currency,sum(total_minor) s FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND status IN('ISSUED','SETTLED') AND issued_at>=? AND issued_at<? GROUP BY currency),"+
   " o AS (SELECT currency,sum(payer_allocated_minor-payer_settled_minor) s FROM medicuria_operations.m19_invoices WHERE cell_id=? AND facility_id=? AND status='ISSUED' GROUP BY currency),"+
   // Beside revenue, never inside it: the same records as byMethod, so the two answers always agree.
   " d AS (SELECT currency,sum(amount_minor) s FROM medicuria_operations.m19_folio_deposits d WHERE cell_id=? AND facility_id=? AND issued_at>=? AND issued_at<? "+CashierService.ARRIVED_DEPOSIT+"GROUP BY currency),"+
   " n AS (SELECT currency,sum(amount_minor) s FROM medicuria_operations.m19_payer_allocations WHERE cell_id=? AND facility_id=? AND status='SETTLED' AND closed_at>=? AND closed_at<? GROUP BY currency),"+
   " b AS (SELECT currency,sum(amount_minor) s FROM (SELECT currency,amount_minor FROM medicuria_operations.m19_refunds WHERE cell_id=? AND facility_id=? AND status='SETTLED' AND kind IS DISTINCT FROM 'NOT_RECEIVED' AND settled_at>=? AND settled_at<? "+
   "UNION ALL SELECT currency,amount_minor FROM medicuria_operations.m19_deposit_refunds WHERE cell_id=? AND facility_id=? AND status='SETTLED' AND kind IS DISTINCT FROM 'NOT_RECEIVED' AND settled_at>=? AND settled_at<?) r GROUP BY currency) "+
   "SELECT btrim(c.code) AS currency,c.minor_digits AS \"minorDigits\",COALESCE(p.s,0) AS \"revenueMinor\",COALESCE(i.s,0) AS \"invoicedMinor\",COALESCE(o.s,0) AS \"owedByInsurersMinor\","+
   "COALESCE(d.s,0)::bigint AS \"depositsMinor\",COALESCE(n.s,0)::bigint AS \"insurersPaidMinor\",COALESCE(b.s,0)::bigint AS \"paidBackMinor\" "+
   "FROM c LEFT JOIN p ON p.currency=c.code LEFT JOIN i ON i.currency=c.code LEFT JOIN o ON o.currency=c.code LEFT JOIN d ON d.currency=c.code LEFT JOIN n ON n.currency=c.code LEFT JOIN b ON b.currency=c.code ORDER BY c.code",
   a.cell(),a.facility(),a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(to),a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(to),a.cell(),a.facility(),
   a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(to),a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(to),
   a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(to),a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(to)));
 }

 @Override public List<Sum> between(OperationWorkflow.Actor a,Instant from,Instant to){
  if(!a.permissions().contains("ops:statistics_read"))a.require("m19:read");
  if(from==null||to==null||!to.isAfter(from))throw new WorkflowViolation("invalid_range");
  Object[] scope={a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(to)};
  List<Object> args=new ArrayList<>();for(int i=0;i<4;i++)args.addAll(List.of(scope));
  String back="SELECT currency,amount_minor FROM medicuria_operations.%s WHERE cell_id=? AND facility_id=? AND status='SETTLED' AND kind IS DISTINCT FROM 'NOT_RECEIVED' AND settled_at>=? AND settled_at<? ";
  return core.scoped(a,()->core.jdbc.query(
   "SELECT 'BILL_PAYMENT' AS kind,btrim(p.currency) AS currency,p.tender_code AS tender,sum(p.amount_minor)::bigint AS amount,count(*) AS receipts FROM medicuria_operations.m19_payments p "+
   "WHERE p.cell_id=? AND p.facility_id=? AND p.resolved_at>=? AND p.resolved_at<? AND p.status='CONFIRMED' "+CashierService.ARRIVED_PAYMENT+"GROUP BY 2,3 "+
   "UNION ALL SELECT 'DEPOSIT',btrim(d.currency),d.tender_code,sum(d.amount_minor)::bigint,count(*) FROM medicuria_operations.m19_folio_deposits d "+
   "WHERE d.cell_id=? AND d.facility_id=? AND d.issued_at>=? AND d.issued_at<? "+CashierService.ARRIVED_DEPOSIT+"GROUP BY 2,3 "+
   "UNION ALL SELECT 'PAID_BACK',btrim(r.currency),NULL,sum(r.amount_minor)::bigint,count(*) FROM ("+back.formatted("m19_refunds")+"UNION ALL "+back.formatted("m19_deposit_refunds")+") r GROUP BY 2 ORDER BY 1,2,3",
   (row,i)->new Sum(Kind.valueOf(row.getString("kind")),row.getString("currency"),row.getString("tender"),row.getLong("amount"),row.getLong("receipts")),args.toArray()));
 }

 @Override public List<Owed> owedByPatients(OperationWorkflow.Actor a,Instant at,ZoneId zone){
  if(!a.permissions().contains("ops:statistics_read"))a.require("m19:read");
  // An unpaid counter sale is owed by a customer, not by a patient (V1900): no patient's debt and no payer share stands on it.
  return core.scoped(a,()->core.jdbc.query(
   "SELECT btrim(x.currency) AS currency,((?::timestamptz AT TIME ZONE ?)::date-(x.issued_at AT TIME ZONE ?)::date)::bigint AS age_days,"+
   "sum(x.total_minor-x.paid_minor-x.payer_allocated_minor-x.credited_minor)::bigint AS patient,sum(x.payer_allocated_minor-x.payer_settled_minor)::bigint AS payer,count(*) AS invoices "+
   "FROM medicuria_operations.m19_invoices x JOIN medicuria_operations.m19_accounts k ON k.cell_id=x.cell_id AND k.facility_id=x.facility_id AND k.account_id=x.account_id AND k.account_kind='PATIENT' "+
   "WHERE x.cell_id=? AND x.facility_id=? AND x.status='ISSUED' GROUP BY 1,2 ORDER BY 1,2",
   (row,i)->new Owed(row.getString("currency"),row.getLong("age_days"),row.getLong("patient"),row.getLong("payer"),row.getLong("invoices")),
   Timestamp.from(at),zone.getId(),zone.getId(),a.cell(),a.facility()));
 }

 @Override public long visitsCoveredByPayers(OperationWorkflow.Actor a,Instant from,Instant to){
  if(!a.permissions().contains("ops:statistics_read"))a.require("m19:read");
  if(from==null||to==null||!to.isAfter(from))throw new WorkflowViolation("invalid_range");
  Long visits=core.scoped(a,()->core.jdbc.queryForObject("SELECT count(DISTINCT COALESCE(c.encounter_ref::text,c.account_id::text)) FROM medicuria_operations.m19_payer_allocations x "+
   "JOIN medicuria_operations.m19_invoices i ON i.cell_id=x.cell_id AND i.facility_id=x.facility_id AND i.invoice_id=x.invoice_id "+
   "JOIN medicuria_operations.m19_accounts c ON c.cell_id=i.cell_id AND c.facility_id=i.facility_id AND c.account_id=i.account_id "+
   "WHERE x.cell_id=? AND x.facility_id=? AND x.status IN('ALLOCATED','SETTLED') AND x.allocated_at>=? AND x.allocated_at<?",Long.class,a.cell(),a.facility(),Timestamp.from(from),Timestamp.from(to)));
  return visits==null?0:visits;
 }

 @Override public List<Map<String,Object>> supplierBillsToPay(OperationWorkflow.Actor a){
  if(!a.permissions().contains("gov:read"))a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT btrim(c.code) AS currency,c.minor_digits AS \"minorDigits\",COALESCE(sum(e.net_minor+e.tax_minor),0)::bigint AS \"toPayMinor\",count(e.expense_id) AS bills,"+
   "COALESCE(sum(e.net_minor+e.tax_minor) FILTER(WHERE e.due_date<clock_timestamp()),0)::bigint AS \"overdueMinor\",count(e.expense_id) FILTER(WHERE e.due_date<clock_timestamp()) AS \"overdueBills\" "+
   "FROM medicuria_operations.m19_currencies c LEFT JOIN medicuria_operations.m19_expenses e ON e.cell_id=c.cell_id AND e.facility_id=c.facility_id AND e.currency=c.code AND e.status='APPROVED' "+
   "WHERE c.cell_id=? AND c.facility_id=? AND c.status='ACTIVE' GROUP BY c.code,c.minor_digits ORDER BY c.code",a.cell(),a.facility()));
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
    "SELECT p.cell_id,p.facility_id,p.currency,p.tender_code,p.amount_minor AS received,0 AS back FROM medicuria_operations.m19_payments p "+span.formatted("p","p.resolved_at")+"AND p.status='CONFIRMED' "+CashierService.ARRIVED_PAYMENT+
    "UNION ALL SELECT d.cell_id,d.facility_id,d.currency,d.tender_code,d.amount_minor,0 FROM medicuria_operations.m19_folio_deposits d "+span.formatted("d","d.issued_at")+CashierService.ARRIVED_DEPOSIT+
    "UNION ALL SELECT r.cell_id,r.facility_id,r.currency,p.tender_code,0,r.amount_minor FROM medicuria_operations.m19_refunds r JOIN medicuria_operations.m19_payments p ON p.cell_id=r.cell_id AND p.facility_id=r.facility_id AND p.payment_id=r.payment_id "+span.formatted("r","r.settled_at")+"AND r.status='SETTLED' AND r.kind IS DISTINCT FROM 'NOT_RECEIVED' "+
    "UNION ALL SELECT r.cell_id,r.facility_id,r.currency,d.tender_code,0,r.amount_minor FROM medicuria_operations.m19_deposit_refunds r JOIN medicuria_operations.m19_folio_deposits d ON d.cell_id=r.cell_id AND d.facility_id=r.facility_id AND d.deposit_id=r.deposit_id "+span.formatted("r","r.settled_at")+"AND r.status='SETTLED' AND r.kind IS DISTINCT FROM 'NOT_RECEIVED') x "+
    "JOIN medicuria_operations.m19_tender_types t ON t.cell_id=x.cell_id AND t.facility_id=x.facility_id AND t.code=x.tender_code "+digits+"GROUP BY 1,2,3 ORDER BY 1,3",args.toArray());
   args.subList(8,16).clear();
   List<Map<String,Object>> insurers=core.jdbc.queryForList("SELECT btrim(x.currency) AS currency,c.minor_digits AS \"minorDigits\",COALESCE(sum(x.billed),0)::bigint AS \"billedMinor\",COALESCE(sum(x.settled),0)::bigint AS \"settledMinor\" FROM ("+
    "SELECT l.cell_id,l.facility_id,l.currency,l.amount_minor AS billed,0 AS settled FROM medicuria_operations.m19_payer_allocations l "+span.formatted("l","l.allocated_at")+"AND l.status<>'RELEASED' "+
    "UNION ALL SELECT l.cell_id,l.facility_id,l.currency,0,l.amount_minor FROM medicuria_operations.m19_payer_allocations l "+span.formatted("l","l.closed_at")+"AND l.status='SETTLED') x "+digits+"GROUP BY 1,2 ORDER BY 1",args.toArray());
   return Map.of("items",items,"insurers",insurers);
  });
 }
}
