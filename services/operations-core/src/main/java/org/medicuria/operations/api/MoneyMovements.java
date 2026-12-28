package org.medicuria.operations.api;

import java.time.Instant;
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
}
