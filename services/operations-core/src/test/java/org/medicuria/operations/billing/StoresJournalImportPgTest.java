package org.medicuria.operations.billing;

import java.util.*;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M19 import of the M22 stores journal (V664) on real PostgreSQL with the restricted runtime role. The M22 hand-off is simulated as the
 * kernel outbox row STORES_JOURNAL_POSTED (with its audit row), exactly as StockOfficeCommandsService writes it. Synthetic data only.
 */
final class StoresJournalImportPgTest {
 private final BillingPgTest host = new BillingPgTest();
 private static void ready() { Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST"))); }
 private static long n(Object o) { return ((Number) o).longValue(); }

 private UUID handOff(BillingPgTest.Fx f, String debit, String credit, long amount) {
  UUID subject = UUID.randomUUID(), ev = UUID.randomUUID(), posting = UUID.randomUUID(), actor = UUID.randomUUID();
  var admin = host.admin();
  admin.update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)"
    + " VALUES(?,?,?,'M22','STOCK_REGISTER','REGISTERED',1,?,?,'{\"title\":\"Stock office registers (audit subject)\"}'::jsonb)",
    subject, f.cell, f.fac, actor, actor);
  admin.update("INSERT INTO medicuria_operations.audit_events(event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,"
    + "item_version,actor_id,command_id,field_digest) VALUES(?,?,?,?,'M22','STORES_JOURNAL_POSTED','STORES_JOURNAL_POSTED','RECORDED',1,?,?,repeat('a',64))",
    ev, f.cell, f.fac, subject, actor, UUID.randomUUID());
  String payload = "{\"itemId\":\"" + subject + "\",\"module\":\"M22\",\"action\":\"STORES_JOURNAL_POSTED\",\"postingId\":\"" + posting
    + "\",\"month\":\"2026-10-01\",\"currency\":\"XTS\",\"totalMinor\":" + amount + ",\"unvaluedMovements\":0,\"lines\":[{\"entry\":\"RECEIPTS\","
    + "\"debitAccount\":\"" + debit + "\",\"creditAccount\":\"" + credit + "\",\"costCentre\":null,\"amountMinor\":" + amount + "}]}";
  admin.update("INSERT INTO medicuria_operations.outbox(event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload)"
    + " VALUES(?,?,?,?,'M22','STORES_JOURNAL_POSTED',1,?::jsonb)", ev, f.cell, f.fac, subject, payload);
  return posting;
 }

 @Test @SuppressWarnings("unchecked") void theStoresJournalReachesTheLedgerOnceAndWaitsForInactiveAccounts() {
  ready();
  var f = host.new Fx(false).configured();
  f.cfg("ledger-accounts", f.m("code", "32", "name", "Test stock", "accountType", "ASSET", "normalSide", "DEBIT"));
  f.cfg("ledger-accounts", f.m("code", "4081", "name", "Test received not invoiced", "accountType", "LIABILITY", "normalSide", "CREDIT"));
  var svc = new StoresJournalImportService(f.core);
  OperationWorkflow.Actor accountant = f.actor("m19:post", "m19:read"), reader = f.actor("m19:read");

  UUID ok = handOff(f, "32", "4081", 1500);
  handOff(f, "32", "9999", 700); // 9999 is not a ledger account of the hospital: waits, never forced

  var pending = svc.pending(reader);
  assertEquals(2, ((List<?>) pending.get("items")).size());
  assertThrows(RuntimeException.class, () -> svc.importPending(f.c(reader)), "m19:post is needed");

  var first = svc.importPending(f.c(accountant));
  var imported = (List<Map<String, Object>>) first.get("imported");
  var waiting = (List<Map<String, Object>>) first.get("waiting");
  assertEquals(1, imported.size());
  assertEquals(ok.toString(), imported.getFirst().get("postingId"));
  assertEquals(1, waiting.size());
  assertEquals("ledger_account_not_active:9999", waiting.getFirst().get("waitingFor"));

  var lines = host.admin().queryForList("SELECT l.account_code,l.debit_minor,l.credit_minor FROM medicuria_operations.m19_journal_lines l"
    + " JOIN medicuria_operations.m19_journals j ON j.cell_id=l.cell_id AND j.facility_id=l.facility_id AND j.journal_id=l.journal_id"
    + " WHERE j.cell_id=? AND j.facility_id=? AND j.kind='STORES_JOURNAL' ORDER BY l.line_no", f.cell, f.fac);
  assertEquals(2, lines.size());
  assertEquals("32", lines.get(0).get("account_code")); assertEquals(1500L, n(lines.get(0).get("debit_minor")));
  assertEquals("4081", lines.get(1).get("account_code")); assertEquals(1500L, n(lines.get(1).get("credit_minor")));

  // A retry of the same command returns the same result; a new run imports nothing twice.
  var cmd = f.c(accountant);
  svc.importPending(cmd);
  assertEquals(svc.importPending(cmd), svc.importPending(cmd));
  assertEquals(1L, host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_journals WHERE cell_id=? AND facility_id=? AND kind='STORES_JOURNAL'",
    Long.class, f.cell, f.fac));
  assertEquals(1L, f.count("m19_stores_journal_imports"));
  assertEquals(1L, host.admin().queryForObject("SELECT count(*) FROM medicuria_operations.m19_outbox WHERE cell_id=? AND facility_id=?"
    + " AND event_type='m19.stores_journal.imported'", Long.class, f.cell, f.fac));
  // Append-only; another facility sees nothing.
  assertThrows(Exception.class, () -> host.admin().update("DELETE FROM medicuria_operations.m19_stores_journal_imports WHERE cell_id=?", f.cell));
  var other = new OperationWorkflow.Actor(UUID.randomUUID(), f.cell, UUID.randomUUID(), Set.of("m19:read"));
  assertTrue(((List<?>) svc.pending(other).get("items")).isEmpty());
 }

 @Test @SuppressWarnings("unchecked") void theWorkerImportsByItselfOnceAndSaysWhatWaits() {
  ready();
  var f = host.new Fx(false).configured();
  f.cfg("ledger-accounts", f.m("code", "32", "name", "Test stock", "accountType", "ASSET", "normalSide", "DEBIT"));
  f.cfg("ledger-accounts", f.m("code", "4081", "name", "Test received not invoiced", "accountType", "LIABILITY", "normalSide", "CREDIT"));
  var svc = new StoresJournalImportService(f.core);
  var auto = StoresJournalImportService.principal(f.cell, f.fac);
  var reader = f.actor("m19:read");
  handOff(f, "32", "9999", 700);
  assertTrue(svc.scopes(500).contains(auto), "the facility is found without being named");
  // The account is not chosen yet: nothing is posted, and the page says what is missing.
  assertEquals(0, svc.runAutomatic(auto));
  assertEquals(0L, f.count("m19_stores_journal_imports"));
  assertEquals("ledger_account_not_active:9999", ((List<Map<String, Object>>) svc.pending(reader).get("items")).getFirst().get("waitingFor"));
  var state = (Map<String, Object>) svc.pending(reader).get("automatic");
  assertEquals(15L, n(state.get("everyMinutes"))); assertEquals(1L, n(state.get("waiting"))); assertNull(state.get("error")); assertNotNull(state.get("lastRunAt"));

  handOff(f, "32", "4081", 1500);
  assertEquals(-1, svc.runAutomatic(auto), "the interval has not passed: a second service takes no turn");
  String later = "UPDATE medicuria_operations.m19_stores_journal_runs SET last_run_at=last_run_at-interval '16 minutes' WHERE facility_id=?";
  host.admin().update(later, f.fac);
  assertEquals(1, svc.runAutomatic(auto));
  host.admin().update(later, f.fac);
  assertEquals(0, svc.runAutomatic(auto), "nothing is posted twice");
  assertEquals(1L, f.count("m19_stores_journal_imports"));

  // 0 switches it off.
  host.admin().update(later, f.fac);
  f.setting("stores_journal_import_minutes", 0);
  handOff(f, "32", "4081", 900);
  assertEquals(-1, svc.runAutomatic(auto));
  assertEquals(1L, f.count("m19_stores_journal_imports"));
 }
}
