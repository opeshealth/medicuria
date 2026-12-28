package org.medicuria.operations.billing;

import java.util.*;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * The cash of a cashier's drawer, in one place: which drawer is the person's own, how much it should hold, and whether an amount can leave it.
 * Used by {@link CashierService}, {@link DepositService} (a deposit given back in cash), {@link ExpenseService} (a supplier bill paid in cash) and {@link LedgerReportService} (money moved between accounts).
 * Every method runs inside the caller's scoped transaction.
 */
final class CashDrawer {
 private CashDrawer(){}
 private static final String S="medicuria_operations.";

 /**
  * Expected cash = opening float + confirmed cash receipts + cash deposits - settled cash refunds (payments and deposits) - supplier bills paid in
  * cash (V1326) - cash moved out of the drawer (V518), all of this shift.
  */
 static long expected(BillingCore core,OperationWorkflow.Actor a,UUID shiftId,long opening){
  long in=core.jdbc.queryForObject("SELECT COALESCE(sum(p.amount_minor),0) FROM "+S+"m19_payments p JOIN "+S+"m19_tender_types t ON t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code "+
   "WHERE p.cell_id=? AND p.facility_id=? AND p.shift_id=? AND p.status='CONFIRMED' AND t.kind='CASH'",Long.class,a.cell(),a.facility(),shiftId);
  long out=core.jdbc.queryForObject("SELECT COALESCE(sum(r.amount_minor),0) FROM "+S+"m19_refunds r JOIN "+S+"m19_payments p ON p.cell_id=r.cell_id AND p.facility_id=r.facility_id AND p.payment_id=r.payment_id "+
   "JOIN "+S+"m19_tender_types t ON t.cell_id=p.cell_id AND t.facility_id=p.facility_id AND t.code=p.tender_code JOIN "+S+"m19_shifts s ON s.cell_id=r.cell_id AND s.facility_id=r.facility_id AND s.shift_id=r.shift_id AND s.currency=r.currency "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.shift_id=? AND r.status='SETTLED' AND t.kind='CASH'",Long.class,a.cell(),a.facility(),shiftId);
  // Cash advance deposits taken on patient folios into this drawer (FolioService, V500).
  long deposits=core.jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0) FROM "+S+"m19_folio_deposits WHERE cell_id=? AND facility_id=? AND shift_id=?",Long.class,a.cell(),a.facility(),shiftId);
  // Deposit refunds paid out of this drawer in cash (DepositService, V511): only a cash refund carries a shift.
  long depositRefunds=core.jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0) FROM "+S+"m19_deposit_refunds WHERE cell_id=? AND facility_id=? AND shift_id=? AND status='SETTLED'",
   Long.class,a.cell(),a.facility(),shiftId);
  // Supplier bills paid in cash out of this drawer: only a cash payment carries a shift.
  long bills=core.jdbc.queryForObject("SELECT COALESCE(sum(net_minor+tax_minor),0) FROM "+S+"m19_expenses WHERE cell_id=? AND facility_id=? AND shift_id=? AND status='PAID'",
   Long.class,a.cell(),a.facility(),shiftId);
  // Cash handed to the bank, the safe or the petty cash from this drawer.
  long moved=core.jdbc.queryForObject("SELECT COALESCE(sum(amount_minor),0) FROM "+S+"m19_treasury_transfers WHERE cell_id=? AND facility_id=? AND shift_id=?",
   Long.class,a.cell(),a.facility(),shiftId);
  return opening+in+deposits-out-depositRefunds-bills-moved;
 }

 /**
  * The cashier's own OPEN drawer, which must hold the currency of the cash moving in or out (one ISO 4217 currency per drawer; no conversion).
  * FOR SHARE makes a close-out in progress and this cash movement take turns, so a closed drawer's expected cash never changes.
  */
 static UUID own(BillingCore core,OperationWorkflow.Actor a,Object currency){return (UUID)row(core,a,currency).get("shift_id");}
 /** The open drawer row for {@link #own}; refuses when the person has none or when it holds another currency. */
 private static Map<String,Object> row(BillingCore core,OperationWorkflow.Actor a,Object currency){
  List<Map<String,Object>> s=core.jdbc.queryForList("SELECT shift_id,currency,opening_float_minor FROM "+S+"m19_shifts WHERE cell_id=? AND facility_id=? AND cashier_id=? AND status='OPEN' FOR SHARE",
   a.cell(),a.facility(),a.actor());
  if(s.isEmpty())throw BillingException.conflict("open_shift_required");
  if(!s.getFirst().get("currency").equals(currency))throw BillingException.conflict("shift_currency_mismatch");
  return s.getFirst();
 }

 /** The person's own open drawer, when it holds at least {@code amount}. Two amounts leaving one drawer at the same time take turns. */
 static UUID takeOut(BillingCore core,OperationWorkflow.Actor a,Object currency,long amount){
  Map<String,Object> s=row(core,a,currency);UUID shift=(UUID)s.get("shift_id");
  core.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended('m19.drawer|'||?::text,0))::text",shift.toString());
  if(amount>expected(core,a,shift,((Number)s.get("opening_float_minor")).longValue()))throw BillingException.conflict("cash_exceeds_drawer");
  return shift;
 }

 /** True when the hospital's cash is kept in this ledger account. */
 static boolean isCashAccount(BillingCore core,OperationWorkflow.Actor a,String account){
  return cashAccounts(core,a).contains(account);
 }
 private static List<String> cashAccounts(BillingCore core,OperationWorkflow.Actor a){
  return core.jdbc.queryForList("SELECT DISTINCT ledger_account_code FROM "+S+"m19_tender_types WHERE cell_id=? AND facility_id=? AND kind='CASH' AND status='ACTIVE'",String.class,a.cell(),a.facility());
 }
 /**
  * Cash moved without naming a drawer is cash already counted: never more than the cash book holds, less what drawers that are not closed yet have
  * taken in. With several cash accounts the takings of a drawer cannot be told apart here, so only the balance of the account counts.
  */
 static void countedCashHolds(BillingCore core,OperationWorkflow.Actor a,String account,String currency,long amount){
  core.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtextextended('m19.cash|'||?::text||'|'||?,0))::text",a.facility().toString(),account);
  long book=core.jdbc.queryForObject("SELECT COALESCE(sum(l.debit_minor-l.credit_minor),0) FROM "+S+"m19_journal_lines l JOIN "+S+"m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id "+
   "AND j.journal_id=l.journal_id WHERE l.cell_id=? AND l.facility_id=? AND l.account_code=? AND j.currency=?",Long.class,a.cell(),a.facility(),account,currency);
  long inDrawers=0;
  if(cashAccounts(core,a).size()==1)
   for(Map<String,Object> s:core.jdbc.queryForList("SELECT shift_id FROM "+S+"m19_shifts WHERE cell_id=? AND facility_id=? AND currency=? AND status<>'CLOSED'",a.cell(),a.facility(),currency))
    inDrawers+=Math.max(0,expected(core,a,(UUID)s.get("shift_id"),0));
  if(amount>book)throw BillingException.conflict("cash_exceeds_book");
  if(amount>book-inDrawers)throw BillingException.conflict("cash_in_open_drawer");
 }
}
