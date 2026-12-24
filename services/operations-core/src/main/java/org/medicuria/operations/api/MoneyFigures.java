package org.medicuria.operations.api;

import java.time.Instant;
import java.util.List;
import java.util.Map;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Money figures billing (M19) gives the director's workspace (drawing 12, GET /api/v1/operations/governance/money-summary).
 * M19 implements it in its own package and reads only its own tables; the governance code sees only this interface.
 * Amounts are whole minor units of each currency; minorDigits is the currency's own number of decimals.
 */
public interface MoneyFigures {
 /**
  * One row per currency: revenueMinor (payments confirmed in [from,to)), invoicedMinor (invoices issued in [from,to)),
  * owedByInsurersMinor (third-party payer share of issued invoices not yet settled, at the time of reading), minorDigits. Beside revenue and never part
  * of it: depositsMinor (advances received), insurersPaidMinor (shares the insurers paid) and paidBackMinor (refunds and deposits given back), all in [from,to).
  * The implementation checks the viewer holds gov:read or m19:read.
  */
 List<Map<String,Object>> summary(OperationWorkflow.Actor viewer,Instant from,Instant to);
 /**
  * [from,to) by way of payment. "items", one row per currency and kind of tender (CASH, MOBILE_MONEY, CARD, BANK_TRANSFER, OTHER) that moved money:
  * receivedMinor (confirmed payments and deposits) and paidBackMinor (refunds and deposits given back). "insurers", one row per currency: billedMinor
  * (shares billed in the period and not taken back) and settledMinor (shares the insurers paid in it). Same readers as {@link #summary}.
  */
 Map<String,Object> byMethod(OperationWorkflow.Actor viewer,Instant from,Instant to);
 /**
  * Supplier bills recorded by finance, approved and not paid yet, at the time of reading: one row per active currency with toPayMinor and bills, and the
  * part past its due date (overdueMinor, overdueBills), minorDigits. Invoices the purchasing module keeps itself are not in it. Same readers as {@link #summary}.
  */
 List<Map<String,Object>> supplierBillsToPay(OperationWorkflow.Actor viewer);
}
