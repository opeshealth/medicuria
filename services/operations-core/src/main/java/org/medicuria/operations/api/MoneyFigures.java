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
  * owedByInsurersMinor (third-party payer share of issued invoices not yet settled, at the time of reading), minorDigits.
  * The implementation checks the viewer holds gov:read or m19:read.
  */
 List<Map<String,Object>> summary(OperationWorkflow.Actor viewer,Instant from,Instant to);
}
