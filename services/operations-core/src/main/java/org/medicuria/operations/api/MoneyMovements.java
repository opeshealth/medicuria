package org.medicuria.operations.api;

import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Money that moved in a period, as billing (M19) counts it on every page: a transfer marked as not received is neither money received nor money paid back.
 * M19 implements it over its own tables; the statistics see only this interface.
 */
public interface MoneyMovements {
 enum Kind{BILL_PAYMENT,DEPOSIT,PAID_BACK}
 /** One kind, currency and way of payment. {@code tender} is null for money paid back. Currencies are never added together. */
 record Sum(Kind kind,String currency,String tender,long amountMinor,long receipts){}
 /** Payments confirmed, deposits received and refunds settled (of payments and of deposits) in [from,to). Needs ops:statistics_read or m19:read. */
 List<Sum> between(OperationWorkflow.Actor viewer,Instant from,Instant to);
 /** What is still owed on patients' issued invoices of one currency and one age (whole days since issue), by the patients and by their payers. */
 record Owed(String currency,long ageDays,long patientMinor,long payerMinor,long invoices){}
 /**
  * Patients' invoices not settled at the time of reading, aged to the day of {@code at} in {@code zone}. An unpaid counter sale of the pharmacy is owed
  * by a customer and is not in it. Needs ops:statistics_read or m19:read.
  */
 List<Owed> owedByPatients(OperationWorkflow.Actor viewer,Instant at,ZoneId zone);
 /**
  * Visits with a share of a bill given to a payer in [from,to), by the date of the allocation: each visit once, a bill without a visit once by its account.
  * A share taken back is not counted. Needs ops:statistics_read or m19:read.
  */
 long visitsCoveredByPayers(OperationWorkflow.Actor viewer,Instant from,Instant to);
}
