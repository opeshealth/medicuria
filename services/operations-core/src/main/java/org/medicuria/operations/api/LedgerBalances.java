package org.medicuria.operations.api;

import java.util.Optional;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * The balance of one finance ledger account, for a module that compares its own figures with the books (stock office page "Stock and
 * accounts", drawing 7). The billing module (M19) implements it over its own tables, so no other module reads the ledger tables.
 * The implementation checks the viewer's own finance permission: without it, or when the hospital has no such active account, the answer
 * is empty, which the caller shows as "no figure", never as zero.
 */
public interface LedgerBalances {
 /** Debits less credits posted on the account in this currency, in minor units; empty when there is no figure to give this viewer. */
 Optional<Long> balance(OperationWorkflow.Actor viewer, String accountCode, String currency);
}
