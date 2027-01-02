package org.medicuria.operations.billing;

import java.time.LocalDate;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.BillingCore.Line;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M19 consumer of the M22 stores journal (V664). Reads the operations outbox events STORES_JOURNAL_POSTED of the caller's facility that
 * the ledger has not imported yet and writes, for each, one balanced journal of kind STORES_JOURNAL (Dr/Cr per line as posted by M22),
 * one import row naming the event, and the M19 audit + outbox event m19.stores_journal.imported, all in one transaction. The ledger's
 * uniqueness on (source STORES_JOURNAL, posting id) and the import row make a second import impossible. An event whose accounts are not
 * ACTIVE ledger accounts (or whose currency is not configured, or whose month is locked) is left waiting and listed, never forced.
 * The kernel outbox is shared; this module only reads it, through the kernel table, never M22's own tables.
 * {@link StoresJournalImportWorker} runs it by itself at the hospital's interval (V1996); finance may also press the import.
 */
@Service
public class StoresJournalImportService {
 private static final String S = "medicuria_operations.";
 private static final int BATCH = 50;
 /** M19 setting: minutes between two automatic imports; 0 = only when finance presses the import. */
 static final String EVERY = "stores_journal_import_minutes";
 /** Written as the person of an automatic import; it holds the two rights of this step only, and nobody signs in with it. */
 static final UUID IMPORT_PRINCIPAL = new UUID(0L, 0x1922L);
 static OperationWorkflow.Actor principal(UUID cell, UUID facility) { return new OperationWorkflow.Actor(IMPORT_PRINCIPAL, cell, facility, Set.of("m19:read", "m19:post")); }
 private final BillingCore core;
 public StoresJournalImportService(BillingCore core) { this.core = core; }
 /** The hospital's time zone decides which month today belongs to; UTC while none is known. */
 private java.util.function.BiFunction<UUID, UUID, Optional<ZoneId>> zones = (cell, facility) -> Optional.empty();
 @org.springframework.beans.factory.annotation.Autowired
 public void installZone(@org.springframework.beans.factory.annotation.Value("${medicuria.ops.facility-zone:}") String facilityZone) {
  zones = org.medicuria.operations.FacilityZones.operations(facilityZone)::read;
 }
 /** Read before the transaction starts: the zone may come from another service. */
 private LocalDate today(OperationWorkflow.Actor a) { return LocalDate.now(zones.apply(a.cell(), a.facility()).orElse(ZoneOffset.UTC)); }
 private static String arr(Collection<String> v) { return "{" + String.join(",", v) + "}"; }

 /** Events waiting for import, with the reason each one waits (if any). Reads only. */
 public Map<String, Object> pending(OperationWorkflow.Actor a) {
  a.require("m19:read");
  LocalDate today = today(a);
  return core.scoped(a, () -> {
   List<Map<String, Object>> out = new ArrayList<>();
   for (var e : waiting(a)) {
    Map<String, Object> m = summary(e);
    m.put("waitingFor", problem(a, e, today));
    out.add(m);
   }
   return Map.of("items", out, "automatic", automatic(a),
     "imported", core.jdbc.queryForList("SELECT outbox_event_id::text AS \"outboxEventId\",posting_id::text AS \"postingId\","
       + "period_month::text AS month,currency,total_minor AS \"totalMinor\",journal_id::text AS \"journalId\",imported_at::text AS \"importedAt\""
       + " FROM " + S + "m19_stores_journal_imports WHERE cell_id=? AND facility_id=? ORDER BY imported_at DESC LIMIT 100", a.cell(), a.facility()));
  });
 }

 /** How the automatic import stands: its interval (0 = off), its last run and what stopped that run, if anything did. */
 private Map<String, Object> automatic(OperationWorkflow.Actor a) {
  Map<String, Object> m = new LinkedHashMap<>();
  m.put("everyMinutes", FacilitySettingValues.number(core.jdbc, a.cell(), a.facility(), "M19", EVERY));
  var run = core.jdbc.queryForList("SELECT last_run_at::text AS at,imported,waiting,error_code FROM " + S + "m19_stores_journal_runs WHERE cell_id=? AND facility_id=?", a.cell(), a.facility());
  m.put("lastRunAt", run.isEmpty() ? null : run.getFirst().get("at"));
  m.put("imported", run.isEmpty() ? null : run.getFirst().get("imported"));
  m.put("waiting", run.isEmpty() ? null : run.getFirst().get("waiting"));
  m.put("error", run.isEmpty() ? null : run.getFirst().get("error_code"));
  return m;
 }

 /** Facilities with a stores journal the ledger has not imported (ids only, V1996). */
 List<OperationWorkflow.Actor> scopes(int max) {
  return core.jdbc.query("SELECT cell_id,facility_id FROM " + S + "m19_stores_journal_scopes(?)", (r, i) -> principal(r.getObject(1, UUID.class), r.getObject(2, UUID.class)), max);
 }

 /**
  * The automatic import of one facility, when its interval has passed. Of two services that run at once one takes the turn. Nothing is written in
  * the ledger while every journal still waits for an account or an open month; the run itself and its outcome are kept for finance.
  * Returns how many journals were imported, or -1 when it was not its turn.
  */
 int runAutomatic(OperationWorkflow.Actor a) {
  boolean turn = core.scoped(a, () -> {
   long every = FacilitySettingValues.number(core.jdbc, a.cell(), a.facility(), "M19", EVERY);
   return every > 0 && core.jdbc.update("INSERT INTO " + S + "m19_stores_journal_runs AS r(cell_id,facility_id,last_run_at) VALUES(?,?,clock_timestamp())"
     + " ON CONFLICT(cell_id,facility_id) DO UPDATE SET last_run_at=EXCLUDED.last_run_at WHERE r.last_run_at<=clock_timestamp()-make_interval(mins=>?)",
     a.cell(), a.facility(), (int) every) == 1;
  });
  if (!turn) return -1;
  int imported = 0;
  String error = null;
  try {
   LocalDate today = today(a);
   boolean ready = core.scoped(a, () -> waiting(a).stream().anyMatch(e -> problem(a, e, today) == null));
   if (ready) imported = ((List<?>) importPending(new Cmd(a, UUID.randomUUID())).get("imported")).size();
  } catch (RuntimeException e) {
   error = e instanceof BillingException b && b.getMessage().matches("[A-Za-z0-9_.:,-]{1,120}") ? b.getMessage() : "import_failed";
  }
  int done = imported;
  String stopped = error;
  core.scoped(a, () -> core.jdbc.update("UPDATE " + S + "m19_stores_journal_runs SET imported=?,waiting=?,error_code=? WHERE cell_id=? AND facility_id=?",
    done, waiting(a).size(), stopped, a.cell(), a.facility()));
  return imported;
 }

 /** Imports every waiting event that can be posted; returns what was imported and what still waits, with its reason. */
 public Map<String, Object> importPending(Cmd c) {
  OperationWorkflow.Actor a = c.actor(); a.require("m19:post");
  LocalDate today = today(a);
  return core.command(c, BillingCore.fingerprint("stores_journal.import", "facility", a.facility()), () -> {
   List<Map<String, Object>> imported = new ArrayList<>(), waiting = new ArrayList<>();
   // One importer per facility at a time; the ledger and import uniqueness refuse a double import in any case.
   core.jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext('m19-stores-journal:'||?::text))", a.facility().toString());
   for (var e : waiting(a)) {
    String problem = problem(a, e, today);
    Map<String, Object> m = summary(e);
    if (problem != null) { m.put("waitingFor", problem); waiting.add(m); continue; }
    // One journal the ledger refuses does not hold the others: its own step is taken back and it stays waiting.
    try { core.nested(() -> m.put("journalId", importOne(c, e).toString())); }
    catch (org.springframework.dao.DataAccessException | BillingException refused) {
     m.remove("journalId"); m.put("waitingFor", refused instanceof BillingException ? refused.getMessage() : "import_failed"); waiting.add(m); continue;
    }
    imported.add(m);
   }
   return Map.of("imported", imported, "waiting", waiting);
  });
 }
 /** The ledger journal, the import row and the audit and outbox event of one posting. Call inside the command. */
 private UUID importOne(Cmd c, Map<String, Object> e) {
  OperationWorkflow.Actor a = c.actor();
  UUID posting = UUID.fromString(String.valueOf(e.get("postingId")));
  String cur = String.valueOf(e.get("currency"));
  UUID journal = core.post(a, "STORES_JOURNAL", "STORES_JOURNAL", posting, cur, null, lines(e));
  core.jdbc.update("INSERT INTO " + S + "m19_stores_journal_imports(cell_id,facility_id,outbox_event_id,posting_id,period_month,currency,"
    + "total_minor,journal_id,imported_by) VALUES(?,?,?,?,?::date,?,?,?,?)", a.cell(), a.facility(), e.get("event_id"), posting,
    String.valueOf(e.get("month")), cur, ((Number) e.get("total")).longValue(), journal, a.actor());
  core.event(c, "JOURNAL", journal, "STORES_JOURNAL_IMPORTED", null, "POSTED", "m19.stores_journal.imported",
    Map.of("postingId", posting.toString(), "month", String.valueOf(e.get("month")), "currency", cur, "totalMinor", ((Number) e.get("total")).longValue()));
  return journal;
 }

 /** The oldest stores postings the ledger has not imported yet, one batch. Call inside the scoped transaction. */
 @SuppressWarnings("unchecked")
 private List<Map<String, Object>> waiting(OperationWorkflow.Actor a) {
  var rows = core.jdbc.queryForList("SELECT o.event_id,o.payload::text AS payload FROM " + S + "outbox o"
    + " WHERE o.cell_id=? AND o.facility_id=? AND o.module_id='M22' AND o.event_type='STORES_JOURNAL_POSTED'"
    + " AND NOT EXISTS(SELECT 1 FROM " + S + "m19_stores_journal_imports i WHERE i.cell_id=o.cell_id AND i.facility_id=o.facility_id"
    + "  AND i.outbox_event_id=o.event_id) ORDER BY o.created_at,o.event_id LIMIT " + BATCH,
    a.cell(), a.facility());
  List<Map<String, Object>> out = new ArrayList<>();
  for (var r : rows) {
   Map<String, Object> p = core.decode(String.valueOf(r.get("payload")));
   Map<String, Object> e = new LinkedHashMap<>();
   e.put("event_id", r.get("event_id"));
   e.put("postingId", p.get("postingId")); e.put("month", p.get("month")); e.put("currency", p.get("currency"));
   e.put("total", p.get("totalMinor")); e.put("lines", p.get("lines"));
   out.add(e);
  }
  return out;
 }
 private static Map<String, Object> summary(Map<String, Object> e) {
  Map<String, Object> m = new LinkedHashMap<>();
  m.put("outboxEventId", String.valueOf(e.get("event_id"))); m.put("postingId", e.get("postingId")); m.put("month", e.get("month"));
  m.put("currency", e.get("currency")); m.put("totalMinor", e.get("total"));
  return m;
 }
 /** Two ledger lines for each stores line, so the journal always balances. */
 @SuppressWarnings("unchecked")
 private static List<Line> lines(Map<String, Object> e) {
  List<Line> out = new ArrayList<>();
  for (Object o : (List<Object>) e.get("lines")) {
   Map<String, Object> l = (Map<String, Object>) o;
   long amount = ((Number) l.get("amountMinor")).longValue();
   out.add(new Line(String.valueOf(l.get("debitAccount")), amount, 0));
   out.add(new Line(String.valueOf(l.get("creditAccount")), 0, amount));
  }
  return out;
 }
 /** Why an event cannot be posted yet, or null when it can. */
 @SuppressWarnings("unchecked")
 private String problem(OperationWorkflow.Actor a, Map<String, Object> e, LocalDate today) {
  if (e.get("postingId") == null || e.get("currency") == null || !(e.get("total") instanceof Number t) || t.longValue() <= 0
    || !(e.get("lines") instanceof List<?> ls) || ls.isEmpty() || ls.size() * 2 > Short.MAX_VALUE) return "invalid_event";
  Set<String> codes = new TreeSet<>();
  long sum = 0;
  for (Object o : (List<Object>) e.get("lines")) {
   if (!(o instanceof Map<?, ?> l) || !(l.get("amountMinor") instanceof Number n) || n.longValue() <= 0) return "invalid_event";
   String d = String.valueOf(l.get("debitAccount")), c = String.valueOf(l.get("creditAccount"));
   if (!d.matches("[A-Za-z0-9_.:-]{1,40}") || !c.matches("[A-Za-z0-9_.:-]{1,40}")) return "invalid_event";
   codes.add(d); codes.add(c); sum += n.longValue();
  }
  if (sum != t.longValue()) return "invalid_event";
  Long curOk = core.jdbc.queryForObject("SELECT count(*) FROM " + S + "m19_currencies WHERE cell_id=? AND facility_id=? AND code=? AND status='ACTIVE'",
    Long.class, a.cell(), a.facility(), String.valueOf(e.get("currency")));
  if (curOk == null || curOk == 0) return "currency_not_configured";
  List<String> active = core.jdbc.queryForList("SELECT code FROM " + S + "m19_ledger_accounts WHERE cell_id=? AND facility_id=? AND status='ACTIVE'"
    + " AND code=ANY(?::text[])", String.class, a.cell(), a.facility(), arr(codes));
  if (active.size() != codes.size()) {
   Set<String> missing = new TreeSet<>(codes); missing.removeAll(active);
   return "ledger_account_not_active:" + String.join(",", missing);
  }
  String period = String.format("%04d-%02d", today.getYear(), today.getMonthValue());
  Long locked = core.jdbc.queryForObject("SELECT count(*) FROM " + S + "m19_ledger_periods WHERE cell_id=? AND facility_id=? AND period=? AND reopened_at IS NULL",
    Long.class, a.cell(), a.facility(), period);
  if (locked != null && locked > 0) return "period_locked:" + period;
  return null;
 }
}
