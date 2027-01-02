package org.medicuria.operations.billing;

import java.time.*;
import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Ledger reports, manual journals and reconciliations on real PostgreSQL (restricted runtime role, FORCE RLS; V507). Synthetic fixtures from
 * {@link BillingPgTest.Fx#configured()} only. Runs when MEDICURIA_OPS_PG_TEST=1 (as the other M19 database tests).
 */
final class LedgerReportPgTest {
 private final BillingPgTest host=new BillingPgTest();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static void code(String expected,org.junit.jupiter.api.function.Executable e){assertEquals(expected,assertThrows(RuntimeException.class,e).getMessage());}
 private static long n(Object o){return ((Number)o).longValue();}

 private final class Books {
  final BillingPgTest.Fx f=host.new Fx(false).configured();
  final LedgerReportService ledger=new LedgerReportService(f.core);
  final OperationWorkflow.Actor reader=f.actor("m19:read"),accountant=f.actor("m19:post","m19:read");
  Map<String,Object> line(String code,long d,long c){
   Map<String,Object> m=new LinkedHashMap<>();m.put("accountCode",code);if(d>0)m.put("debitMinor",d);if(c>0)m.put("creditMinor",c);return m;
  }
  Map<String,Object> od(Object... lines){return f.m("journalCode","OD","label","Test adjustment","currency","XTS","lines",List.of(lines));}
 }

 @Test void agingPutsAnOutstandingInvoiceInTheRightBucket(){
  ready();var b=new Books();
  UUID inv=b.f.issuedInvoice();
  LocalDate today=LocalDate.now(ZoneOffset.UTC);
  String[][] cases={{"0","d0_30"},{"45","d31_60"},{"75","d61_90"},{"120","d90p"}};
  for(String[] c:cases){
   var r=b.ledger.aging(b.reader,"XTS",today.plusDays(Long.parseLong(c[0])).toString());
   @SuppressWarnings("unchecked") var rows=(List<Map<String,Object>>)r.get("receivableRows");
   assertEquals(1,rows.size());
   assertEquals(inv.toString(),rows.getFirst().get("invoiceId"));
   assertEquals(c[1],rows.getFirst().get("bucket"));
   assertEquals(2200L,n(rows.getFirst().get("patientDueMinor")));
   var sum=(Map<?,?>)r.get("patientSummary");
   assertEquals(2200L,n(sum.get("total")));
   assertEquals(2200L,n(sum.get(c[1])),"bucket "+c[1]);
   assertEquals("XTS",r.get("currency"));
  }
  var before=b.ledger.aging(b.reader,"XTS",today.minusDays(1).toString());
  assertTrue(((List<?>)before.get("receivableRows")).isEmpty(),"an invoice issued after the as-of date is not aged");
  code("invalid_asOf",()->b.ledger.aging(b.reader,"XTS","not-a-date"));
  code("capability_denied",()->b.ledger.aging(b.f.actor("m19:post"),"XTS",null));
 }

 /** The hospital's own ages of debts: the list of the statistics, one amount for each band. */
 @Test void agingFollowsTheHospitalsOwnBands(){
  ready();var b=new Books();b.f.issuedInvoice();
  String in45=LocalDate.now(ZoneOffset.UTC).plusDays(45).toString();
  var usual=b.ledger.aging(b.reader,"XTS",in45);
  assertEquals(List.of(30,60,90),usual.get("ageLimits"));assertEquals(List.of(0L,2200L,0L,0L),((Map<?,?>)usual.get("patientSummary")).get("byAge"));
  host.admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,version,updated_by) VALUES(?,?,'M19','statistics_ageing_days','[40,44]'::jsonb,1,?)",b.f.cell,b.f.fac,b.f.clerk.actor());
  var own=b.ledger.aging(b.reader,"XTS",in45);
  assertEquals(List.of(0L,0L,2200L),((Map<?,?>)own.get("patientSummary")).get("byAge"));
  assertEquals(2,((Number)((Map<?,?>)((List<?>)own.get("receivableRows")).getFirst()).get("ageBand")).intValue());
 }

 /** Money moves between money accounts only; cash comes from the own drawer or from cash already counted, never more than is there. */
 @Test void aTransferMovesOnlyCashThatIsThere(){
  ready();var b=new Books();var f=b.f;
  java.util.function.BiFunction<Long,UUID,Map<String,Object>> body=(amount,shift)->{var m=f.m("kind","INTERNAL_TRANSFER","fromAccountCode","A_CASH","toAccountCode","A_BANK","amountMinor",amount,"currency","XTS","reference","T-1");
   if(shift!=null)m.put("shiftId",shift.toString());return m;};
  UUID shift=f.openShift(f.cashierA,0);f.pay(f.cashierA,f.issuedInvoice(),"CASH",2200,"tr-"+UUID.randomUUID(),"receivedMinor",2200);
  var wrong=body.apply(100L,null);wrong.put("toAccountCode","A_REV");
  code("transfer_money_accounts_only",()->b.ledger.transferMoney(f.c(f.cashierA),wrong));
  code("cash_exceeds_drawer",()->b.ledger.transferMoney(f.c(f.cashierA),body.apply(2201L,shift)));
  code("cash_in_open_drawer",()->b.ledger.transferMoney(f.c(f.cashierA),body.apply(100L,null)));
  code("cash_exceeds_book",()->b.ledger.transferMoney(f.c(f.cashierA),body.apply(2201L,null)));
  b.ledger.transferMoney(f.c(f.cashierA),body.apply(700L,shift));
  assertEquals(0L,n(f.cashier.closeShift(f.c(f.supervisor),shift,f.m("countedCashMinor",1500)).get("varianceMinor")),"what was moved is no longer expected in the drawer");
  b.ledger.transferMoney(f.c(f.cashierA),body.apply(1500L,null));
  code("cash_exceeds_book",()->b.ledger.transferMoney(f.c(f.cashierA),body.apply(1L,null)));
  f.balancedLedger();
 }

 @Test void statementsAddUpAndTheBalanceSheetBalances(){
  ready();var b=new Books();
  b.f.issuedInvoice();
  var s=b.ledger.statements(b.reader,null);
  assertEquals("XTS",s.get("currency"));
  var is=(Map<?,?>)s.get("incomeStatement");
  assertEquals(2000L,n(is.get("totalRevenueMinor")));
  assertEquals(2000L,n(is.get("netIncomeMinor")));
  var bs=(Map<?,?>)s.get("balanceSheet");
  assertEquals(n(bs.get("totalActifMinor")),n(bs.get("totalPassifMinor")));
  assertEquals(2200L,n(bs.get("totalActifMinor")));
  assertEquals(200L,n(((Map<?,?>)s.get("vatSummary")).get("tvaCollectedMinor")));
  @SuppressWarnings("unchecked") var accounts=(List<Map<String,Object>>)s.get("accounts");
  var row=accounts.stream().filter(x->n(x.get("invoicedMinor"))>0).findFirst().orElseThrow();
  assertEquals(2200L,n(row.get("invoicedMinor")));assertEquals(0L,n(row.get("paidMinor")));assertEquals(2200L,n(row.get("balanceMinor")));
 }

 @Test void manualJournalMustBalanceUseActiveNonSystemAccountsAndKeepTheTrialBalanceBalanced(){
  ready();var b=new Books();var f=b.f;
  code("journal_unbalanced",()->b.ledger.postManualJournal(f.c(b.accountant),b.od(b.line("A_CASH",500,0),b.line("A_BANK",0,400))));
  code("invalid_lines",()->b.ledger.postManualJournal(f.c(b.accountant),b.od(b.line("A_CASH",500,0))));
  code("invalid_line_amount",()->b.ledger.postManualJournal(f.c(b.accountant),b.od(b.line("A_CASH",500,0),b.line("A_BANK",0,0))));
  code("unknown_ledger_account",()->b.ledger.postManualJournal(f.c(b.accountant),b.od(b.line("A_NOPE",500,0),b.line("A_BANK",0,500))));
  code("system_account_not_postable",()->b.ledger.postManualJournal(f.c(b.accountant),b.od(b.line("A_AR",500,0),b.line("A_BANK",0,500))));
  code("capability_denied",()->b.ledger.postManualJournal(f.c(b.reader),b.od(b.line("A_CASH",500,0),b.line("A_BANK",0,500))));
  var cmd=f.c(b.accountant);
  var r=b.ledger.postManualJournal(cmd,b.od(b.line("A_CASH",500,0),b.line("A_BANK",0,500)));
  assertEquals("OD-000001",r.get("entryNumber"));
  assertEquals(r,b.ledger.postManualJournal(cmd,b.od(b.line("A_CASH",500,0),b.line("A_BANK",0,500))),"a retry with the same key posts once");
  long d=0,c=0;
  for(var x:f.billing.trialBalance(b.reader)){d+=n(x.get("debitMinor"));c+=n(x.get("creditMinor"));}
  assertEquals(d,c);assertEquals(500L,d);
  var touching=f.billing.journals(b.reader,null,null,null,"A_CASH");
  assertEquals(1,touching.size());assertEquals(r.get("journalId"),touching.getFirst().get("journalId").toString());
  assertEquals(r.get("journalId"),touching.getFirst().get("entryId").toString());
  // The lines are a JSON array the screens can filter (fault 1: they used to be one text string, and the Expenses screen crashed on it).
  @SuppressWarnings("unchecked") var lines=(List<Map<String,Object>>)touching.getFirst().get("lines");
  assertEquals(2,lines.size());
  assertEquals("A_CASH",lines.get(0).get("accountCode"));assertEquals(500L,n(lines.get(0).get("debitMinor")));assertEquals(0L,n(lines.get(0).get("creditMinor")));
  assertEquals("A_BANK",lines.get(1).get("accountCode"));assertEquals(500L,n(lines.get(1).get("creditMinor")));
  assertTrue(f.billing.journals(b.reader,null,null,null,"A_REV").isEmpty());
 }

 /** The reason the journals list gives this reader for one entry (null: a reversing entry is accepted). */
 private static Object block(Books b,OperationWorkflow.Actor who,Object journalId){
  return b.f.billing.journals(who,null,null).stream().filter(x->x.get("journalId").toString().equals(journalId.toString())).findFirst().orElseThrow().get("reversalBlock");
 }

 @Test void aManualEntryIsReversedOnceByADifferentPerson(){
  ready();var b=new Books();var f=b.f;var second=f.actor("m19:post","m19:read");
  UUID entry=UUID.fromString((String)b.ledger.postManualJournal(f.c(b.accountant),b.od(b.line("A_CASH",500,0),b.line("A_BANK",0,500))).get("journalId"));
  assertEquals("SAME_PERSON",block(b,b.accountant,entry));assertNull(block(b,second,entry));
  code("journal_reversal_same_person",()->b.ledger.reverseJournal(f.c(b.accountant),entry,Map.of("reason","Test")));
  code("capability_denied",()->b.ledger.reverseJournal(f.c(b.reader),entry,Map.of("reason","Test")));
  var cmd=f.c(second);
  var r=b.ledger.reverseJournal(cmd,entry,Map.of("reason","Test: wrong account"));
  assertEquals(r,b.ledger.reverseJournal(cmd,entry,Map.of("reason","Test: wrong account")),"a retry after a lost reply reverses once");
  assertEquals("REVERSED",block(b,second,entry));assertEquals("IS_REVERSAL",block(b,b.accountant,r.get("journalId")));
  code("journal_already_reversed",()->b.ledger.reverseJournal(f.c(second),entry,Map.of("reason","Test")));
  code("reversal_cannot_be_reversed",()->b.ledger.reverseJournal(f.c(b.accountant),UUID.fromString((String)r.get("journalId")),Map.of("reason","Test")));
  f.balancedLedger();
 }

 @Test void anEntryOfAPaymentIsCorrectedThroughThePaymentAndTheDatabaseSaysTheSame(){
  ready();var b=new Books();var f=b.f;
  UUID inv=f.issuedInvoice();f.openShift(f.cashierA,0);
  f.pay(f.cashierA,inv,"CASH",2200,"rev-"+UUID.randomUUID(),"receivedMinor",2200);
  var payment=f.billing.journals(b.reader,"PAYMENT",null).getFirst();UUID journal=(UUID)payment.get("journalId");
  assertEquals("OTHER_DOCUMENT",payment.get("reversalBlock"));
  code("journal_belongs_to_document",()->b.ledger.reverseJournal(f.c(b.accountant),journal,Map.of("reason","Test")));
  // the database refuses the same two cases when the service is not asked
  var lines=List.of(new BillingCore.Line("A_CASH",0,2200),new BillingCore.Line("A_AR",2200,0));
  var other=assertThrows(RuntimeException.class,()->f.core.scoped(b.accountant,()->f.core.post(b.accountant,"JOURNAL_REVERSAL","MANUAL_JOURNAL",journal,"XTS",journal,lines)));
  assertTrue(String.valueOf(other.getMessage()).contains("m19_journal_reversal_other_document"),other.getMessage());
  UUID entry=UUID.fromString((String)b.ledger.postManualJournal(f.c(b.accountant),b.od(b.line("A_CASH",500,0),b.line("A_BANK",0,500))).get("journalId"));
  var mirror=List.of(new BillingCore.Line("A_CASH",0,500),new BillingCore.Line("A_BANK",500,0));
  var self=assertThrows(RuntimeException.class,()->f.core.scoped(b.accountant,()->f.core.post(b.accountant,"JOURNAL_REVERSAL","MANUAL_JOURNAL",entry,"XTS",entry,mirror)));
  assertTrue(String.valueOf(self.getMessage()).contains("m19_journal_reversal_same_person"),self.getMessage());
  assertEquals("SETTLED",f.invoice(inv).get("status"),"the bill and its receipt are unchanged");
  f.balancedLedger();
 }

 @Test void reconciliationComputesTheDifferenceNeedsANoteToCloseAndIsThenImmutable(){
  ready();var b=new Books();var f=b.f;
  b.ledger.postManualJournal(f.c(b.accountant),b.od(b.line("A_CASH",500,0),b.line("A_BANK",0,500)));
  String today=LocalDate.now(ZoneOffset.UTC).toString();
  var list=b.ledger.reconciliations(b.reader,null);
  assertTrue(((List<?>)list.get("ledgerAccounts")).stream().anyMatch(x->"A_CASH".equals(((Map<?,?>)x).get("code"))));
  code("account_not_reconcilable",()->b.ledger.createReconciliation(f.c(b.accountant),f.m("accountCode","A_REV","periodLabel",today,"statementEndingMinor",0)));
  code("capability_denied",()->b.ledger.createReconciliation(f.c(b.reader),f.m("accountCode","A_CASH","periodLabel",today,"statementEndingMinor",600)));
  var rec=b.ledger.createReconciliation(f.c(b.accountant),f.m("accountCode","A_CASH","periodLabel",today,"statementEndingMinor",600));
  assertEquals(500L,n(rec.get("bookBalanceMinor")));assertEquals(100L,n(rec.get("differenceMinor")));assertEquals("OPEN",rec.get("status"));
  UUID id=UUID.fromString((String)rec.get("reconciliationId"));
  code("reconciliation_already_open",()->b.ledger.createReconciliation(f.c(b.accountant),f.m("accountCode","A_CASH","periodLabel",today,"statementEndingMinor",500)));
  var other=new Books();
  code("reconciliation_not_found",()->other.ledger.closeReconciliation(other.f.c(other.accountant),id,Map.of("note","x")));
  code("capability_denied",()->b.ledger.closeReconciliation(f.c(b.reader),id,Map.of("note","x")));
  code("close_note_required",()->b.ledger.closeReconciliation(f.c(b.accountant),id,Map.of()));
  var closed=b.ledger.closeReconciliation(f.c(b.accountant),id,Map.of("note","Bank fee not yet booked"));
  assertEquals("CLOSED",closed.get("status"));
  code("reconciliation_closed",()->b.ledger.closeReconciliation(f.c(b.accountant),id,Map.of("note","again")));
  var e=assertThrows(Exception.class,()->host.admin().update("UPDATE medicuria_operations.m19_reconciliations SET statement_ending_minor=0 WHERE cell_id=? AND facility_id=? AND reconciliation_id=?",f.cell,f.fac,id));
  assertTrue(String.valueOf(e.getMessage()).contains("m19_reconciliation_closed")||String.valueOf(e.getCause()).contains("m19_reconciliation_closed"));
  assertThrows(Exception.class,()->host.admin().update("DELETE FROM medicuria_operations.m19_reconciliations WHERE cell_id=? AND facility_id=? AND reconciliation_id=?",f.cell,f.fac,id));
  assertTrue(((List<?>)other.ledger.reconciliations(other.reader,null).get("items")).isEmpty(),"another hospital sees none");
 }

 /** The general ledger of one account: brought forward, running balance on every page, closing balance; read only with the right and never another hospital's. */
 @Test void theLedgerOfAnAccountRunsOnFromPageToPage(){
  ready();var b=new Books();var f=b.f;
  for(long x:new long[]{500,200,300})b.ledger.postManualJournal(f.c(b.accountant),b.od(b.line("A_CASH",x,0),b.line("A_BANK",0,x)));
  var all=b.ledger.accountMovements(b.reader,"A_CASH","XTS",null,null,0,100);
  @SuppressWarnings("unchecked") var rows=(List<Map<String,Object>>)all.get("items");
  assertEquals(3L,n(all.get("total")));assertEquals(0L,n(all.get("broughtForwardMinor")));assertEquals(1000L,n(all.get("closingMinor")));
  assertEquals(List.of(500L,700L,1000L),rows.stream().map(r->n(r.get("balanceMinor"))).toList());assertEquals("MANUAL_JOURNAL",rows.getFirst().get("kind"));
  @SuppressWarnings("unchecked") var last=(List<Map<String,Object>>)b.ledger.accountMovements(b.reader,"A_CASH",null,null,null,2,1).get("items");
  assertEquals(rows.getLast(),last.getFirst(),"the second page keeps the running balance");
  String tomorrow=LocalDate.now(ZoneOffset.UTC).plusDays(1).toString();
  var later=b.ledger.accountMovements(b.reader,"A_CASH","XTS",tomorrow,null,0,100);
  assertEquals(1000L,n(later.get("broughtForwardMinor")));assertEquals(1000L,n(later.get("closingMinor")));assertEquals(0L,n(later.get("total")));
  code("not_found",()->b.ledger.accountMovements(b.reader,"NOPE","XTS",null,null,0,100));
  code("invalid_limit",()->b.ledger.accountMovements(b.reader,"A_CASH","XTS",null,null,0,201));
  code("capability_denied",()->b.ledger.accountMovements(f.actor("m19:post"),"A_CASH","XTS",null,null,0,100));
  var other=new Books();assertEquals(0L,n(other.ledger.accountMovements(other.reader,"A_CASH","XTS",null,null,0,100).get("total")));
 }

 /** V1281, as drawn: started with the account only; the statement and the ticks are stored when it is closed. */
 @Test void aReconciliationStartsWithTheAccountAndKeepsItsTicksWhenClosed(){
  ready();var b=new Books();var f=b.f;
  b.ledger.postManualJournal(f.c(b.accountant),b.od(b.line("A_CASH",500,0),b.line("A_BANK",0,500)));
  String entry=host.admin().queryForObject("SELECT journal_id::text FROM medicuria_operations.m19_journal_lines WHERE cell_id=? AND facility_id=? AND account_code='A_CASH'",String.class,f.cell,f.fac);
  var rec=b.ledger.createReconciliation(f.c(b.accountant),f.m("accountCode","A_CASH"));
  assertNull(rec.get("statementEndingMinor"));assertNull(rec.get("differenceMinor"));assertEquals(List.of(),rec.get("clearedEntryIds"));
  UUID id=UUID.fromString((String)rec.get("reconciliationId"));
  code("reconciliation_already_open",()->b.ledger.createReconciliation(f.c(b.accountant),f.m("accountCode","A_CASH")));
  code("statement_required",()->b.ledger.closeReconciliation(f.c(b.accountant),id,Map.of("note","x")));
  code("invalid_clearedEntryIds",()->b.ledger.closeReconciliation(f.c(b.accountant),id,Map.of("statementEndingMinor",500,"clearedEntryIds",List.of(UUID.randomUUID().toString()))));
  assertThrows(Exception.class,()->host.admin().update("UPDATE medicuria_operations.m19_reconciliations SET status='CLOSED',closed_by=created_by,closed_at=now(),version=version+1 WHERE cell_id=? AND facility_id=? AND reconciliation_id=?",f.cell,f.fac,id),"never closed without a statement");
  // posted after the start: the books are read again at the closing
  b.ledger.postManualJournal(f.c(b.accountant),b.od(b.line("A_CASH",200,0),b.line("A_BANK",0,200)));
  var closed=b.ledger.closeReconciliation(f.c(b.accountant),id,Map.of("statementEndingMinor",700,"clearedEntryIds",List.of(entry)));
  assertEquals("CLOSED",closed.get("status"));assertEquals(700L,n(closed.get("bookBalanceMinor")));assertEquals(0L,n(closed.get("differenceMinor")));
  assertEquals(List.of(entry),closed.get("clearedEntryIds"));assertEquals(500L,n(closed.get("clearedMinor")));
 }

 @Test void aPatientsLineAddsUpWithAnInsurerPartAndACreditNote(){
  ready();var b=new Books();var f=b.f;UUID inv=f.issuedInvoice();
  f.billing.allocatePayerShare(f.c(f.payer),inv,"SYN-PAYER",null,300,"bk-"+UUID.randomUUID());
  f.billing.creditNote(f.c(f.issuer),inv,f.m("amountMinor",700,"reason","Test: counted twice"));
  @SuppressWarnings("unchecked") var row=((List<Map<String,Object>>)b.ledger.statements(b.reader,null).get("accounts")).stream().filter(x->n(x.get("invoicedMinor"))>0).findFirst().orElseThrow();
  assertEquals(1000L,n(row.get("creditedMinor")));assertEquals(300L,n(row.get("payerAllocatedMinor")));assertEquals(700L,n(row.get("creditNotesMinor")));
  assertEquals(n(row.get("invoicedMinor"))-n(row.get("paidMinor"))-n(row.get("creditedMinor")),n(row.get("balanceMinor")));
 }

 private void pick(BillingPgTest.Fx f,String key,String jobs){
  host.admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19',?,to_jsonb(?::text),?) "+
   "ON CONFLICT(cell_id,facility_id,module_id,setting_key) DO UPDATE SET value=EXCLUDED.value,version=facility_settings.version+1,updated_by=EXCLUDED.updated_by",f.cell,f.fac,key,jobs,UUID.randomUUID());
 }
 /** V1880: the counted cash of a closed shift is banked by a picked person, once, and never more than was counted. */
 @Test void theCountedCashOfAClosedShiftIsBankedOnceByAPickedPerson(){
  ready();var b=new Books();var f=b.f;
  var manager=f.actor("m19:finance_manager","m19:shift_approve","m19:read");
  var director=f.actor("m19:cash_bank_read","m19:shift_approve","m19:read");
  var otherCashier=f.actor("m19:cashier","m19:read");
  UUID shift=f.openShift(f.cashierA,0);f.pay(f.cashierA,f.issuedInvoice(),"CASH",2200,"tr-"+UUID.randomUUID(),"receivedMinor",2200);
  java.util.function.BiFunction<Long,String,Map<String,Object>> body=(amount,kind)->f.m("kind",kind,"fromAccountCode","A_CASH","toAccountCode","A_BANK","amountMinor",amount,"currency","XTS","reference","BANK-1","closedShiftId",shift.toString());
  code("shift_not_closed",()->b.ledger.transferMoney(f.c(manager),body.apply(2200L,"BANK_DEPOSIT")));
  f.cashier.closeShift(f.c(f.supervisor),shift,f.m("countedCashMinor",2200));
  // Not picked: the director (shipped pick is the cashier and the finance manager), and a person with no job of the pick.
  code("not_picked:cash_banking_by",()->b.ledger.transferMoney(f.c(director),body.apply(2200L,"BANK_DEPOSIT")));
  code("not_picked:cash_banking_by",()->b.ledger.transferMoney(f.c(b.accountant),body.apply(2200L,"BANK_DEPOSIT")));
  // A cashier banks the own closed shift, not the shift of another cashier.
  code("shift_of_another_cashier",()->b.ledger.transferMoney(f.c(otherCashier),body.apply(2200L,"BANK_DEPOSIT")));
  code("invalid_closedShiftId",()->b.ledger.transferMoney(f.c(manager),body.apply(2200L,"INTERNAL_TRANSFER")));
  code("more_than_counted",()->b.ledger.transferMoney(f.c(manager),body.apply(2201L,"BANK_DEPOSIT")));
  assertEquals(true,b.ledger.transfers(manager).get("canMove"));assertEquals(false,b.ledger.transfers(director).get("canMove"));
  // The finance manager has no drawer and banks what was counted.
  b.ledger.transferMoney(f.c(manager),body.apply(2000L,"BANK_DEPOSIT"));
  // Once per shift: not a second time, not even the rest, and not by the cashier of the shift.
  var rest=body.apply(200L,"BANK_DEPOSIT");rest.put("reference","BANK-2");
  code("shift_already_banked",()->b.ledger.transferMoney(f.c(manager),rest));
  code("shift_already_banked",()->b.ledger.transferMoney(f.c(f.cashierA),rest));
  // The database holds it too: a second row for the same shift is refused by the unique index.
  assertThrows(org.springframework.dao.DataAccessException.class,()->host.admin().update("INSERT INTO medicuria_operations.m19_treasury_transfers(cell_id,facility_id,transfer_id,kind,from_account_code,to_account_code,amount_minor,currency,reference,journal_id,moved_by,banked_shift_id) "+
   "SELECT cell_id,facility_id,gen_random_uuid(),kind,from_account_code,to_account_code,1,currency,'BANK-3',journal_id,moved_by,banked_shift_id FROM medicuria_operations.m19_treasury_transfers WHERE cell_id=? AND facility_id=? AND banked_shift_id=?",f.cell,f.fac,shift));
  // Another pick: the director alone.
  pick(f,"cash_banking_by","DIRECTOR");
  code("not_picked:cash_banking_by",()->b.ledger.transferMoney(f.c(manager),f.m("kind","INTERNAL_TRANSFER","fromAccountCode","A_CASH","toAccountCode","A_BANK","amountMinor",100,"currency","XTS","reference","T-2")));
  b.ledger.transferMoney(f.c(director),f.m("kind","INTERNAL_TRANSFER","fromAccountCode","A_CASH","toAccountCode","A_BANK","amountMinor",100,"currency","XTS","reference","T-2"));
  f.balancedLedger();
 }
 /** V1880: a month of the test hospital is locked by two picked people, and opened again only with a reason and a second person. */
 @Test void aMonthIsLockedByTwoPickedPeopleAndOpenedAgainWithAReasonAndASecondPerson(){
  ready();var b=new Books();var f=b.f;
  var manager=f.actor("m19:finance_manager","m19:post","m19:read");
  var second=f.actor("m19:finance_manager","m19:post","m19:read");
  var director=f.actor("m19:cash_bank_read","m19:read");
  String month="2026-03";
  var entry=b.od(b.line("A_CASH",500,0),b.line("A_BANK",0,500));entry.put("postedAt","2026-03-10T08:00:00Z");
  // Not picked: a person who posts entries without the finance manager's job, and the director (shipped pick: the finance manager).
  code("not_picked:month_lock_by",()->b.ledger.lockPeriod(f.c(b.accountant),f.m("period",month)));
  code("not_picked:month_lock_by",()->b.ledger.lockPeriod(f.c(director),f.m("period",month)));
  var asked=b.ledger.lockPeriod(f.c(manager),f.m("period",month,"note","Test close"));
  assertEquals(false,asked.get("locked"));assertEquals(true,asked.get("waiting"));
  UUID step=UUID.fromString(String.valueOf(asked.get("stepId")));
  // Asked is not locked: entries are still accepted.
  b.ledger.postManualJournal(f.c(manager),entry);
  code("period_step_waiting",()->b.ledger.lockPeriod(f.c(second),f.m("period",month)));
  code("maker_checker_violation",()->b.ledger.decidePeriodStep(f.c(manager),step,f.m("decision","CONFIRM")));
  code("not_picked:month_lock_by",()->b.ledger.decidePeriodStep(f.c(director),step,f.m("decision","CONFIRM")));
  assertEquals(true,b.ledger.decidePeriodStep(f.c(second),step,f.m("decision","CONFIRM")).get("locked"));
  code("period_locked:"+month,()->b.ledger.postManualJournal(f.c(manager),entry));
  code("period_already_locked",()->b.ledger.lockPeriod(f.c(manager),f.m("period",month)));
  // The database lets a month be locked only with its confirmed step, and never lets the lock be deleted.
  assertThrows(org.springframework.dao.DataAccessException.class,()->host.admin().update("INSERT INTO medicuria_operations.m19_ledger_periods(cell_id,facility_id,period,locked_by) VALUES(?,?,'2026-02',?)",f.cell,f.fac,UUID.randomUUID()));
  assertThrows(org.springframework.dao.DataAccessException.class,()->host.admin().update("DELETE FROM medicuria_operations.m19_ledger_periods WHERE cell_id=? AND facility_id=?",f.cell,f.fac));
  assertThrows(org.springframework.dao.DataAccessException.class,()->host.admin().update("UPDATE medicuria_operations.m19_ledger_periods SET reopened_by=locked_by,reopened_at=clock_timestamp(),reopen_step_id=lock_step_id WHERE cell_id=? AND facility_id=?",f.cell,f.fac));
  // Opening again: a reason, and always another person, whatever the setting of the lock says.
  assertThrows(RuntimeException.class,()->b.ledger.reopenPeriod(f.c(manager),f.m("period",month)));
  UUID open=UUID.fromString(String.valueOf(b.ledger.reopenPeriod(f.c(manager),f.m("period",month,"reason","Test correction")).get("stepId")));
  f.setting("month_lock_second_person",0);
  code("maker_checker_violation",()->b.ledger.decidePeriodStep(f.c(manager),open,f.m("decision","CONFIRM")));
  code("reason_required",()->b.ledger.decidePeriodStep(f.c(second),open,f.m("decision","REFUSE")));
  assertEquals(false,b.ledger.decidePeriodStep(f.c(second),open,f.m("decision","CONFIRM")).get("locked"));
  var read=b.ledger.periods(manager);
  assertEquals(false,((Map<?,?>)((List<?>)read.get("items")).getFirst()).get("locked"));assertEquals(true,read.get("canLock"));assertEquals(false,b.ledger.periods(director).get("canLock"));
  entry.put("label","Test adjustment after opening");
  b.ledger.postManualJournal(f.c(manager),entry);
  // With the second person switched off the picked person locks at once, on the same row of the month.
  assertEquals(true,b.ledger.lockPeriod(f.c(manager),f.m("period",month,"note","Test close again")).get("locked"));
  code("period_locked:"+month,()->b.ledger.postManualJournal(f.c(manager),entry));
  f.balancedLedger();
 }
}
