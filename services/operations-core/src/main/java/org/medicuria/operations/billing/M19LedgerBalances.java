package org.medicuria.operations.billing;

import java.util.Optional;
import org.medicuria.operations.api.LedgerBalances;
import org.medicuria.operations.domain.OperationWorkflow;
import org.springframework.stereotype.Component;

/** M19's published ledger balance ({@link LedgerBalances}). Needs m19:read. Reads only; runs under the billing scope (FORCE RLS). */
@Component
public class M19LedgerBalances implements LedgerBalances {
 private static final String S = "medicuria_operations.";
 private final BillingCore core;
 public M19LedgerBalances(BillingCore core) { this.core = core; }

 @Override public Optional<Long> balance(OperationWorkflow.Actor a, String account, String currency) {
  if (a.permissions() == null || !a.permissions().contains("m19:read") || account == null || currency == null) return Optional.empty();
  return core.scoped(a, () -> {
   Long active = core.jdbc.queryForObject("SELECT count(*) FROM " + S + "m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND code=?"
     + " AND status='ACTIVE'", Long.class, a.cell(), a.facility(), account);
   if (active == null || active == 0) return Optional.<Long>empty();
   return Optional.ofNullable(core.jdbc.queryForObject("SELECT COALESCE(sum(l.debit_minor-l.credit_minor),0)::bigint FROM " + S + "m19_journal_lines l"
     + " JOIN " + S + "m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id AND j.journal_id=l.journal_id"
     + " WHERE l.cell_id=? AND l.facility_id=? AND l.account_code=? AND j.currency=?", Long.class, a.cell(), a.facility(), account, currency));
  });
 }
}
