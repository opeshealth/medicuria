package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.time.LocalDate;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Stock office commands that the drawn screens (7-stock-office.html) offer and no service performed before:
 * <ul>
 *  <li>The stores journal of a month (Finance posting preview, 7-D002): computed from the stock ledger, valued at the recorded unit cost of
 *      each movement or else the item's weighted average cost, and posted once per month and currency after the period is closed (and signed
 *      when the hospital keeps M22 stores_journal_requires_signed_period). The hand-off to finance is an operations outbox event
 *      (STORES_JOURNAL_POSTED) written with its audit row and the posting row in one transaction (V661). Accounts are M22 settings.</li>
 *  <li>"Create requisition for all" on the reorder page: one M21 requisition (with catalogued lines) per preferred supplier, cost centre
 *      (item settings, V663) and currency, through the existing requisition create and lines commands; items without a supplier, cost
 *      centre or price are skipped and listed.</li>
 *  <li>"Record reason" on count reconciliation and ward consumption: append-only reasons from the hospital's lists (V662).</li>
 *  <li>"Request what is below par" on ward par levels: one department stock request for everything under par, through the existing
 *      department request service. Ward staff (m22:request) raise it for their own unit; the stock office (m22:reorder) for any active unit,
 *      audited as STOCK_REQUEST_CREATED_BY_OFFICE.</li>
 * </ul>
 * Runs in OperationsStore.scoped() (FORCE RLS, cell/facility from the verified grant). No external finance system is contacted here.
 */
@Service
public final class StockOfficeCommandsService {
 private static final JsonMapper JSON = JsonMapper.builder().build();
 /** The facility time zone: M02's setting, else medicuria.ops.facility-zone (install default in application.yml). */
 private final FacilityZones zones;
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final StockRequestService requests;
 private final ProcurementService procurement;
 /** Direct construction (tests): the deployment zone is MEDICURIA_OPERATIONS_FACILITY_ZONE when set. */
 public StockOfficeCommandsService(OperationsStore store, JdbcTemplate jdbc, StockRequestService requests, ProcurementService procurement) {
  this(store, jdbc, requests, procurement, System.getenv().getOrDefault("MEDICURIA_OPERATIONS_FACILITY_ZONE", ""));
 }
 /** Spring: the install default of the facility time zone comes from application.yml, never from a Java constant. */
 @org.springframework.beans.factory.annotation.Autowired
 public StockOfficeCommandsService(OperationsStore store, JdbcTemplate jdbc, StockRequestService requests, ProcurementService procurement,
   @org.springframework.beans.factory.annotation.Value("${medicuria.ops.facility-zone:}") String facilityZone) {
  this.zones = FacilityZones.operations(facilityZone);
  this.store = Objects.requireNonNull(store); this.jdbc = Objects.requireNonNull(jdbc); this.requests = Objects.requireNonNull(requests);
  this.procurement = Objects.requireNonNull(procurement);
 }
 private String zone(OperationWorkflow.Actor a) { return zones.read(a.cell(), a.facility()).orElseThrow(() -> new WorkflowViolation("facility_zone_not_configured")).getId(); }
 private static LocalDate month(String v) {
  if (v == null || v.isBlank()) throw new WorkflowViolation("invalid_period");
  String s = v.strip();
  try { return LocalDate.parse(s.length() == 7 ? s + "-01" : s).withDayOfMonth(1); }
  catch (RuntimeException e) { throw new WorkflowViolation("invalid_period"); }
 }

 // ---------------------------------------------------------------- audit + outbox (same transaction as the change)
 private UUID registerSubject(OperationWorkflow.Actor a) {
  UUID id = UUID.nameUUIDFromBytes((a.cell() + ":" + a.facility() + ":M22:stock-office-registers").getBytes(StandardCharsets.UTF_8));
  jdbc.update("INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,"
    + "created_by,last_actor,fields) VALUES (?,?,?,'M22','STOCK_REGISTER','REGISTERED',1,?,?,"
    + "'{\"title\":\"Stock office registers (audit subject)\"}'::jsonb) ON CONFLICT DO NOTHING",
    id, a.cell(), a.facility(), a.actor(), a.actor());
  return id;
 }
 /** Audit row and outbox row with the same event id; returns the event id. */
 private UUID auditAndPublish(OperationWorkflow.Actor a, String action, UUID commandId, String digest, Map<String, Object> payload) {
  UUID subject = registerSubject(a);
  Long ver = jdbc.queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?", Long.class, subject);
  long version = ver == null ? 1 : ver;
  UUID ev = UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.audit_events (event_id,cell_id,facility_id,item_id,module_id,"
    + "action,from_status,to_status,item_version,actor_id,command_id,field_digest) VALUES (?,?,?,?,'M22',?,?,'RECORDED',?,?,?,?)",
    ev, a.cell(), a.facility(), subject, action, action, version, a.actor(), commandId, StockOfficeService.sha(a.cell() + "|" + digest));
  Map<String, Object> body = new LinkedHashMap<>();
  body.put("itemId", subject.toString()); body.put("module", "M22"); body.put("action", action);
  if (payload != null) body.putAll(payload);
  jdbc.update("INSERT INTO medicuria_operations.outbox (event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload)"
    + " VALUES (?,?,?,?,'M22',?,?,?::jsonb)", ev, a.cell(), a.facility(), subject, action, version, JSON.writeValueAsString(body));
  return ev;
 }

 // ---------------------------------------------------------------- stores journal (V661)
 private record Accounts(String inventory, String grni, String consumption, String writeOff, String gain) {}
 private Accounts accounts(OperationWorkflow.Actor a) {
  java.util.function.Function<String, String> n = k -> Long.toString(FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", k));
  return new Accounts(n.apply("stores_journal_inventory_account"), n.apply("stores_journal_received_not_invoiced_account"),
    n.apply("stores_journal_consumption_account"), n.apply("stores_journal_write_off_account"), n.apply("stores_journal_adjustment_gain_account"));
 }
 /** Entry, debit account, credit account of one ledger movement; null when the movement has no value effect (reserve, release, transfer). */
 private static String[] entryOf(String movement, String direction, Accounts ac) {
  return switch (movement) {
   case "RECEIVE" -> new String[]{"RECEIPTS", ac.inventory(), ac.grni()};
   case "ISSUE" -> new String[]{"ISSUES", ac.consumption(), ac.inventory()};
   case "RETURN" -> new String[]{"WARD_RETURNS", ac.inventory(), ac.consumption()};
   case "RETURN_TO_SUPPLIER" -> new String[]{"SUPPLIER_RETURNS", ac.grni(), ac.inventory()};
   case "RETURN_DISPOSED" -> new String[]{"DISPOSALS", ac.writeOff(), ac.inventory()};
   case "ADJUST" -> "INCREASE".equals(direction) ? new String[]{"COUNT_GAINS", ac.inventory(), ac.gain()}
     : "DECREASE".equals(direction) ? new String[]{"WRITE_OFFS", ac.writeOff(), ac.inventory()} : null;
   default -> null;
  };
 }
 /** Journal of a month, by currency: lines (entry, debit, credit, cost centre, amount), total and movements that carry no cost. */
 private Map<String, Map<String, Object>> compute(OperationWorkflow.Actor a, LocalDate month, String zone) {
  Accounts ac = accounts(a);
  // Every line moves value into or out of the stock account, so the stock account must differ from each of the others.
  if (ac.inventory().equals(ac.grni()) || ac.inventory().equals(ac.consumption())
    || ac.inventory().equals(ac.writeOff()) || ac.inventory().equals(ac.gain()))
   throw new WorkflowViolation("stores_journal_accounts_invalid");
  var groups = jdbc.queryForList(
    "SELECT m.movement,m.direction,COALESCE(m.cost_centre,'') AS cost_centre,ci.currency,"
    + "count(*) FILTER (WHERE COALESCE(m.unit_cost_minor::numeric,ci.weighted_avg_minor) IS NULL OR ci.currency IS NULL) AS unvalued,"
    + "COALESCE(round(sum(m.quantity*COALESCE(m.unit_cost_minor::numeric,ci.weighted_avg_minor))"
    + "  FILTER (WHERE COALESCE(m.unit_cost_minor::numeric,ci.weighted_avg_minor) IS NOT NULL AND ci.currency IS NOT NULL)),0)::bigint AS value"
    + " FROM medicuria_operations.stock_movements m"
    + " LEFT JOIN medicuria_operations.stock_item_costs ci ON ci.cell_id=m.cell_id AND ci.facility_id=m.facility_id AND ci.item_id=m.item_id"
    + " WHERE m.cell_id=? AND m.facility_id=?"
    + "  AND m.occurred_at>=(?::date::timestamp AT TIME ZONE ?) AND m.occurred_at<((?::date+interval '1 month')::timestamp AT TIME ZONE ?)"
    + " GROUP BY m.movement,m.direction,COALESCE(m.cost_centre,''),ci.currency ORDER BY 1,2,3,4",
    a.cell(), a.facility(), month.toString(), zone, month.toString(), zone);
  Map<String, Map<String, Object>> byCurrency = new TreeMap<>();
  Map<String, Map<String, Long>> lineSums = new TreeMap<>();
  long unvaluedNoCurrency = 0;
  for (var g : groups) {
   String[] e = entryOf(String.valueOf(g.get("movement")), (String) g.get("direction"), ac);
   if (e == null) continue;
   String cur = (String) g.get("currency");
   long unvalued = StockOfficeService.num(g.get("unvalued")), value = StockOfficeService.num(g.get("value"));
   if (cur == null) { unvaluedNoCurrency += unvalued; continue; }
   cur = cur.trim();
   var c = byCurrency.computeIfAbsent(cur, k -> { Map<String, Object> m = new LinkedHashMap<>(); m.put("currency", k); m.put("unvaluedMovements", 0L); return m; });
   c.put("unvaluedMovements", (Long) c.get("unvaluedMovements") + unvalued);
   if (value <= 0) continue;
   String key = e[0] + "|" + e[1] + "|" + e[2] + "|" + g.get("cost_centre");
   lineSums.computeIfAbsent(cur, k -> new TreeMap<>()).merge(key, value, Long::sum);
  }
  for (var c : byCurrency.entrySet()) {
   List<Map<String, Object>> lines = new ArrayList<>();
   long total = 0;
   for (var l : lineSums.getOrDefault(c.getKey(), Map.of()).entrySet()) {
    String[] k = l.getKey().split("\\|", -1);
    Map<String, Object> line = new LinkedHashMap<>();
    line.put("entry", k[0]); line.put("debitAccount", k[1]); line.put("creditAccount", k[2]);
    line.put("costCentre", k[3].isEmpty() ? null : k[3]); line.put("amountMinor", l.getValue());
    lines.add(line); total = Math.addExact(total, l.getValue());
   }
   c.getValue().put("lines", lines);
   c.getValue().put("totalMinor", total);
  }
  if (unvaluedNoCurrency > 0) {
   Map<String, Object> none = new LinkedHashMap<>();
   none.put("currency", null); none.put("unvaluedMovements", unvaluedNoCurrency); none.put("lines", List.of()); none.put("totalMinor", 0L);
   byCurrency.put("", none);
  }
  return byCurrency;
 }
 private List<Map<String, Object>> postings(OperationWorkflow.Actor a, LocalDate month) {
  return jdbc.queryForList("SELECT posting_id::text AS \"postingId\",period_month::text AS month,currency,lines::text AS \"linesJson\","
    + "total_minor AS \"totalMinor\",unvalued_movements AS \"unvaluedMovements\",signed_period_required AS \"signedPeriodRequired\","
    + "outbox_event_id::text AS \"outboxEventId\",posted_by::text AS \"postedBy\",posted_at::text AS \"postedAt\""
    + " FROM medicuria_operations.stock_journal_postings WHERE cell_id=? AND facility_id=? AND (?::date IS NULL OR period_month=?::date)"
    + " ORDER BY period_month DESC,currency", a.cell(), a.facility(), month == null ? null : month.toString(), month == null ? null : month.toString())
    .stream().map(StockOfficeCommandsService::withLines).toList();
 }
 private static Map<String, Object> withLines(Map<String, Object> row) {
  Map<String, Object> m = new LinkedHashMap<>(row);
  Object raw = m.remove("linesJson");
  m.put("lines", raw == null ? List.of() : JSON.readValue(String.valueOf(raw), List.class));
  return m;
 }
 /** Preview of a month's stores journal, with the period state and what is already posted. Reads only. */
 public Map<String, Object> journal(OperationWorkflow.Actor a, String monthValue) {
  a.require("m22:read");
  LocalDate month = month(monthValue);
  String zone = zone(a);
  return store.scoped(a, () -> {
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("month", month.toString());
   out.put("timeZone", zone);
   var p = jdbc.queryForList("SELECT state,signed_by IS NOT NULL AS signed FROM medicuria_operations.stock_periods WHERE period_month=?",
     java.sql.Date.valueOf(month));
   out.put("periodState", p.isEmpty() ? "OPEN" : p.getFirst().get("state"));
   out.put("periodSigned", !p.isEmpty() && Boolean.TRUE.equals(p.getFirst().get("signed")));
   out.put("signedPeriodRequired", FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", "stores_journal_requires_signed_period") == 1);
   out.put("journals", new ArrayList<>(compute(a, month, zone).values()));
   out.put("postings", postings(a, month));
   return out;
  });
 }
 /** The stores journals already handed to finance, of one month or all. Needs m22:read. */
 public List<Map<String, Object>> journalPostings(OperationWorkflow.Actor a, String monthValue) {
  a.require("m22:read");
  LocalDate month = monthValue == null || monthValue.isBlank() ? null : month(monthValue);
  return store.scoped(a, () -> postings(a, month));
 }
 public record PostJournalRequest(String month, UUID commandId) {}
 /** Posts the month's stores journal to finance: one posting and one outbox event per currency, once per month. */
 public Map<String, Object> postJournal(OperationWorkflow.Actor a, PostJournalRequest r) {
  a.require("m22:adjust");
  if (r == null || r.commandId() == null) throw new WorkflowViolation("invalid_period");
  LocalDate month = month(r.month());
  String zone = zone(a);
  return store.scoped(a, () -> {
   var replay = jdbc.queryForList("SELECT period_month::text AS month FROM medicuria_operations.stock_journal_postings"
     + " WHERE cell_id=? AND facility_id=? AND posted_by=? AND command_id=?", a.cell(), a.facility(), a.actor(), r.commandId());
   if (!replay.isEmpty()) {
    if (!month.toString().equals(replay.getFirst().get("month"))) throw new WorkflowViolation("idempotency_collision");
    return Map.of("month", month.toString(), "postings", postings(a, month));
   }
   // One posting per month: a second person waits here and is then told that the month is already posted.
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext('m22-journal:'||?::text||':'||?))", a.facility().toString(), month.toString());
   var p = jdbc.queryForList("SELECT state,signed_by FROM medicuria_operations.stock_periods WHERE period_month=?", java.sql.Date.valueOf(month));
   if (p.isEmpty() || !"CLOSED".equals(p.getFirst().get("state"))) throw new WorkflowViolation("period_not_closed");
   boolean signedRequired = FacilitySettings.number(jdbc, a.cell(), a.facility(), "M22", "stores_journal_requires_signed_period") == 1;
   if (signedRequired && p.getFirst().get("signed_by") == null) throw new WorkflowViolation("period_not_signed");
   Long already = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_journal_postings WHERE cell_id=? AND facility_id=?"
     + " AND period_month=?", Long.class, a.cell(), a.facility(), java.sql.Date.valueOf(month));
   if (already != null && already > 0) throw new WorkflowViolation("stores_journal_already_posted");
   int posted = 0;
   for (var j : compute(a, month, zone).values()) {
    if (j.get("currency") == null) continue;
    long total = (Long) j.get("totalMinor");
    if (total <= 0) continue;
    String cur = (String) j.get("currency");
    UUID postingId = UUID.randomUUID();
    Map<String, Object> payload = new LinkedHashMap<>();
    payload.put("postingId", postingId.toString()); payload.put("month", month.toString()); payload.put("currency", cur);
    payload.put("lines", j.get("lines")); payload.put("totalMinor", total); payload.put("unvaluedMovements", j.get("unvaluedMovements"));
    UUID ev = auditAndPublish(a, "STORES_JOURNAL_POSTED", r.commandId(), "stores-journal|" + month + "|" + cur + "|" + postingId, payload);
    jdbc.update("INSERT INTO medicuria_operations.stock_journal_postings (posting_id,cell_id,facility_id,period_month,currency,lines,"
      + "total_minor,unvalued_movements,signed_period_required,outbox_event_id,posted_by,command_id) VALUES (?,?,?,?,?,?::jsonb,?,?,?,?,?,?)",
      postingId, a.cell(), a.facility(), java.sql.Date.valueOf(month), cur, JSON.writeValueAsString(j.get("lines")), total,
      ((Long) j.get("unvaluedMovements")).intValue(), signedRequired, ev, a.actor(), r.commandId());
    posted++;
   }
   if (posted == 0) throw new WorkflowViolation("stores_journal_empty");
   return Map.of("month", month.toString(), "postings", postings(a, month));
  });
 }

 // ---------------------------------------------------------------- variance reasons (V662)
 public record VarianceReasonRequest(String kind, String subjectRef, String month, String reasonCode, String narrative, UUID commandId) {}
 /**
  * Records why a count or a ward's consumption differs. A count needs m22:count or m22:adjust, a ward m22:issue or m22:adjust. The reason comes
  * from the facility's list. Stock does not change.
  */
 public Map<String, Object> recordVarianceReason(OperationWorkflow.Actor a, VarianceReasonRequest r) {
  if (r == null || r.commandId() == null || r.kind() == null) throw new WorkflowViolation("invalid_variance_reason");
  String kind = r.kind().strip().toUpperCase(Locale.ROOT);
  if ("COUNT".equals(kind)) StockOfficeService.requireAny(a, "m22:count", "m22:adjust");
  else if ("WARD_CONSUMPTION".equals(kind)) StockOfficeService.requireAny(a, "m22:issue", "m22:adjust");
  else throw new WorkflowViolation("invalid_variance_reason");
  String subject = StockOfficeService.code(r.subjectRef());
  LocalDate month = "WARD_CONSUMPTION".equals(kind) ? month(r.month()) : null;
  String code = r.reasonCode() == null ? "" : r.reasonCode().strip().toUpperCase(Locale.ROOT);
  if (!code.matches("[A-Z0-9_]{1,24}")) throw new WorkflowViolation("invalid_variance_reason");
  String narrative = r.narrative() == null || r.narrative().isBlank() ? null : StockOfficeService.text(r.narrative(), 1000);
  return store.scoped(a, () -> {
   var prev = jdbc.queryForList("SELECT reason_id FROM medicuria_operations.stock_variance_reasons WHERE cell_id=? AND facility_id=?"
     + " AND recorded_by=? AND command_id=?", a.cell(), a.facility(), a.actor(), r.commandId());
   if (!prev.isEmpty()) return reasonView((UUID) prev.getFirst().get("reason_id"));
   if ("COUNT".equals(kind)) {
    UUID countId;
    try { countId = UUID.fromString(subject); } catch (IllegalArgumentException e) { throw new WorkflowViolation("not_found"); }
    Long n = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_counts WHERE cell_id=? AND facility_id=? AND count_id=?",
      Long.class, a.cell(), a.facility(), countId);
    if (n == null || n != 1) throw new WorkflowViolation("not_found");
    FacilitySettings.requireCode(jdbc, a.cell(), a.facility(), "M22", "adjustment_reasons", code, "invalid_variance_reason");
   } else {
    FacilitySettings.requireCode(jdbc, a.cell(), a.facility(), "M22", "ward_consumption_reasons", code, "invalid_variance_reason");
   }
   UUID id = UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_variance_reasons (reason_id,cell_id,facility_id,subject_kind,subject_ref,period_month,"
     + "reason_code,narrative,recorded_by,command_id) VALUES (?,?,?,?,?,?,?,?,?,?)", id, a.cell(), a.facility(), kind, subject,
     month == null ? null : java.sql.Date.valueOf(month), code, narrative, a.actor(), r.commandId());
   auditAndPublish(a, "STOCK_VARIANCE_REASON_RECORDED", r.commandId(), "variance-reason|" + kind + "|" + subject + "|" + id,
     Map.of("reasonId", id.toString(), "kind", kind, "subjectRef", subject));
   return reasonView(id);
  });
 }
 private Map<String, Object> reasonView(UUID id) {
  return jdbc.queryForMap("SELECT reason_id::text AS \"reasonId\",subject_kind AS kind,subject_ref AS \"subjectRef\",period_month::text AS month,"
    + "reason_code AS \"reasonCode\",narrative,recorded_by::text AS \"recordedBy\",recorded_at::text AS \"recordedAt\""
    + " FROM medicuria_operations.stock_variance_reasons WHERE reason_id=?", id);
 }
 /** Newest reason per subject (earlier reasons stay recorded and are listed with all=true). */
 public List<Map<String, Object>> varianceReasons(OperationWorkflow.Actor a, String kind, boolean all, int limit) {
  a.require("m22:read"); StockOfficeService.bounded(limit);
  String k = kind == null ? "" : kind.strip().toUpperCase(Locale.ROOT);
  if (!Set.of("COUNT", "WARD_CONSUMPTION").contains(k)) throw new WorkflowViolation("invalid_variance_reason");
  return store.scoped(a, () -> jdbc.queryForList("SELECT * FROM (SELECT reason_id::text AS \"reasonId\",subject_kind AS kind,"
    + "subject_ref AS \"subjectRef\",period_month::text AS month,reason_code AS \"reasonCode\",narrative,recorded_by::text AS \"recordedBy\","
    + "recorded_at::text AS \"recordedAt\",row_number() OVER (PARTITION BY subject_ref,period_month ORDER BY recorded_at DESC,reason_id DESC) AS rn"
    + " FROM medicuria_operations.stock_variance_reasons WHERE cell_id=? AND facility_id=? AND subject_kind=?) q"
    + " WHERE ? OR q.rn=1 ORDER BY q.\"recordedAt\" DESC LIMIT ?", a.cell(), a.facility(), k, all, limit));
 }

 // ---------------------------------------------------------------- request what is below par
 public record BelowParRequest(String unitCode, String neededBy, String priority, String reason, boolean submit, UUID commandId) {}
 /** One department stock request for every active par line of the unit that is under par (par minus cupboard). */
 public Map<String, Object> requestBelowPar(OperationWorkflow.Actor a, BelowParRequest r) {
  // The stock office (m22:reorder) raises it for any active unit, audited as raised by the office; ward staff (m22:request) only for their unit.
  boolean office = a.permissions() != null && a.permissions().contains("m22:reorder");
  if (!office) a.require("m22:request");
  if (r == null || r.commandId() == null) throw new WorkflowViolation("invalid_stock_request");
  String unit = StockOfficeService.code(r.unitCode());
  List<StockRequestService.LineInput> lines = store.scoped(a, () -> jdbc.queryForList(
    "SELECT p.item_id,(p.par_quantity-p.cupboard_quantity) AS need FROM medicuria_operations.stock_par_levels p"
    + " WHERE p.cell_id=? AND p.facility_id=? AND p.unit_code=? AND p.active AND p.par_quantity>p.cupboard_quantity"
    + " AND NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_retirements z WHERE z.cell_id=p.cell_id AND z.facility_id=p.facility_id AND z.item_id=p.item_id AND z.restored_at IS NULL) ORDER BY p.item_id",
    a.cell(), a.facility(), unit).stream()
    .map(m -> new StockRequestService.LineInput((UUID) m.get("item_id"), StockOfficeService.num(m.get("need")))).toList());
  if (lines.isEmpty()) throw new WorkflowViolation("nothing_below_par");
  var create = new StockRequestService.CreateRequest(unit, r.neededBy(), r.priority(), r.reason(), lines, r.submit(), r.commandId());
  return office ? requests.createForUnitByOffice(a, create) : requests.createRequest(a, create);
 }

 // ---------------------------------------------------------------- item cost centre (V663) and create requisition for all
 /**
  * What the reader may do under the hospital's pick of jobs (StockApprovers): decide in the stores, close and sign the month, raise a purchase
  * requisition; with the jobs picked for each. The pages show a button only to who may use it; every step checks again by itself.
  */
 public Map<String, Object> whoMay(OperationWorkflow.Actor a) {
  return store.scoped(a, () -> {
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("stockDecisions", StockApprovers.job(jdbc, a, StockApprovers.DECISION) != null);
   out.put("monthClose", StockApprovers.job(jdbc, a, StockApprovers.MONTH) != null);
   out.put("requisitions", StockApprovers.job(jdbc, a, StockApprovers.REQUISITION) != null);
   out.put("decisionJobs", StockApprovers.picked(jdbc, a, StockApprovers.DECISION));
   out.put("monthJobs", StockApprovers.picked(jdbc, a, StockApprovers.MONTH));
   out.put("requisitionJobs", StockApprovers.picked(jdbc, a, StockApprovers.REQUISITION));
   return out;
  });
 }
 public record ItemCostCentreRequest(String costCentre, UUID commandId) {}
 /** Sets (or clears, with an empty value) the cost centre of a stock item in its settings. */
 public Map<String, Object> setItemCostCentre(OperationWorkflow.Actor a, UUID itemId, ItemCostCentreRequest r) {
  a.require("m22:reorder");
  if (itemId == null || r == null || r.commandId() == null) throw new WorkflowViolation("invalid_reference");
  String centre = r.costCentre() == null || r.costCentre().isBlank() ? null : StockOfficeService.text(r.costCentre(), 160);
  return store.scoped(a, () -> {
   Long n = jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=?"
     + " AND module_id='M22' AND record_type='STOCK_ITEM'", Long.class, a.cell(), a.facility(), itemId);
   if (n == null || n != 1) throw new WorkflowViolation("not_found");
   jdbc.update("INSERT INTO medicuria_operations.stock_item_profiles (cell_id,facility_id,item_id,cost_centre,updated_by) VALUES (?,?,?,?,?)"
     + " ON CONFLICT (cell_id,facility_id,item_id) DO UPDATE SET cost_centre=EXCLUDED.cost_centre,updated_by=EXCLUDED.updated_by,"
     + "updated_at=clock_timestamp()", a.cell(), a.facility(), itemId, centre, a.actor());
   auditAndPublish(a, "ITEM_COST_CENTRE_SET", r.commandId(), "item-cost-centre|" + itemId + "|" + centre,
     Map.of("stockItemId", itemId.toString()));
   return jdbc.queryForMap("SELECT item_id::text AS \"itemId\",cost_centre AS \"costCentre\" FROM medicuria_operations.stock_item_profiles"
     + " WHERE cell_id=? AND facility_id=? AND item_id=?", a.cell(), a.facility(), itemId);
  });
 }
 public record ReorderRequisitionsRequest(UUID commandId) {}
 /** Plan of "Create requisition for all": the lines of the Reorder page (same query, whole packs), grouped by supplier, cost centre and currency. zone is read before the transaction. */
 private Map<String, Object> reorderPlan(OperationWorkflow.Actor a, String zone) {
  // factor: pieces in one pack, always above zero. need: whole packs, counted in issue units.
  var rows = jdbc.queryForList("WITH q AS (" + StockOfficeReadsService.REORDER + "),w AS (SELECT q.*,ceil(q.\"suggestedQuantity\"::numeric/q.factor)::bigint AS packs FROM q)"
    + " SELECT w.\"itemId\"::uuid AS item_id,w.sku,w.title,w.\"beingBought\" AS being_bought,w.packs,ceil(w.packs*w.factor)::bigint AS need,"
    + "p.preferred_supplier_ref AS supplier,p.cost_centre AS centre,w.currency,"
    // The need is in issue units: the price of a line bought in packs is divided by the pack factor.
    + "COALESCE((SELECT round(pl.unit_price_minor/(CASE WHEN p.pack_factor IS NOT NULL AND pl.unit=p.purchase_unit"
    + "  AND pl.unit IS DISTINCT FROM p.issue_unit THEN p.pack_factor ELSE 1 END))::bigint FROM medicuria_operations.procurement_lines pl WHERE pl.cell_id=?"
    + "  AND pl.facility_id=? AND pl.stock_item_id=w.\"itemId\"::uuid ORDER BY pl.recorded_at DESC LIMIT 1),round(w.cost)::bigint) AS price"
    + " FROM w LEFT JOIN medicuria_operations.stock_item_profiles p ON p.cell_id=? AND p.facility_id=? AND p.item_id=w.\"itemId\"::uuid"
    + " ORDER BY w.sku,w.\"itemId\"", zone, a.cell(), a.facility(), a.cell(), a.facility(), a.cell(), a.facility());
  Map<String, List<Map<String, Object>>> groups = new TreeMap<>();
  List<Map<String, Object>> skipped = new ArrayList<>();
  for (var row : rows) {
   String reason = null, supplier = (String) row.get("supplier");
   if (Boolean.TRUE.equals(row.get("being_bought"))) reason = "already_being_bought";
   else if (supplier == null || supplier.isBlank()) reason = "no_preferred_supplier";
   else { try { UUID.fromString(supplier.strip()); } catch (IllegalArgumentException e) { reason = "no_preferred_supplier"; } }
   if (reason == null && row.get("centre") == null) reason = "no_cost_centre";
   if (reason == null && (row.get("price") == null || row.get("currency") == null)) reason = "no_price";
   if (reason == null && StockOfficeService.num(row.get("need")) < 1) reason = "nothing_to_order";
   if (reason != null) {
    Map<String, Object> s = new LinkedHashMap<>();
    s.put("stockItemId", row.get("item_id").toString()); s.put("sku", row.get("sku")); s.put("title", row.get("title")); s.put("reason", reason);
    skipped.add(s); continue;
   }
   String key = supplier.strip() + "|" + row.get("centre") + "|" + String.valueOf(row.get("currency")).trim();
   groups.computeIfAbsent(key, k -> new ArrayList<>()).add(row);
  }
  Map<String, Object> plan = new LinkedHashMap<>();
  plan.put("groups", groups); plan.put("skipped", skipped);
  return plan;
 }
 /** What "Create requisition for all" would raise and skip. Reads only. */
 @SuppressWarnings("unchecked")
 public Map<String, Object> reorderPreview(OperationWorkflow.Actor a) {
  a.require("m22:read");
  String zone = zone(a);
  return store.scoped(a, () -> {
   var plan = reorderPlan(a, zone);
   List<Map<String, Object>> groups = new ArrayList<>();
   for (var g : ((Map<String, List<Map<String, Object>>>) plan.get("groups")).entrySet()) {
    String[] k = g.getKey().split("\\|", -1);
    long total = 0;
    for (var row : g.getValue()) total += StockOfficeService.num(row.get("need")) * StockOfficeService.num(row.get("price"));
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("supplierRef", k[0]); m.put("costCentre", k[1]); m.put("currency", k[2]); m.put("lines", g.getValue().size()); m.put("amountMinor", total);
    m.put("items", g.getValue().stream().map(x -> Map.of("stockItemId", x.get("item_id").toString(), "quantity", x.get("need"), "packs", x.get("packs"))).toList());
    groups.add(m);
   }
   return Map.of("groups", groups, "skipped", plan.get("skipped"));
  });
 }
 /** Raises the requisitions of "Create requisition for all" as drafts of the requester (submit, approval and order follow as usual). */
 @SuppressWarnings("unchecked")
 public Map<String, Object> reorderRequisitions(OperationWorkflow.Actor who, ReorderRequisitionsRequest r) {
  // Who may raise a requisition is the hospital's pick of jobs (M21 stock_requisition_jobs).
  var a = StockApprovers.raiser(store, jdbc, who); a.require("m22:read");
  if (r == null || r.commandId() == null) throw new WorkflowViolation("invalid_reference");
  String zone = zone(a);
  var plan = store.scoped(a, () -> reorderPlan(a, zone));
  var groups = (Map<String, List<Map<String, Object>>>) plan.get("groups");
  if (groups.isEmpty()) throw new WorkflowViolation("nothing_to_reorder");
  List<Map<String, Object>> made = new ArrayList<>();
  for (var g : groups.entrySet()) {
   String[] k = g.getKey().split("\\|", -1);
   List<ProcurementService.LineInput> lines = new ArrayList<>();
   long total = 0; int no = 0;
   for (var row : g.getValue()) {
    long qty = StockOfficeService.num(row.get("need")), price = StockOfficeService.num(row.get("price"));
    lines.add(new ProcurementService.LineInput(++no, null, qty, price, null, (UUID) row.get("item_id"), null));
    total = Math.addExact(total, Math.multiplyExact(qty, price));
   }
   // The command ids come from the request and the group, so a retry does not raise the same requisition twice.
   UUID createCmd = UUID.nameUUIDFromBytes(("reorder-create|" + r.commandId() + "|" + g.getKey()).getBytes(StandardCharsets.UTF_8));
   UUID linesCmd = UUID.nameUUIDFromBytes(("reorder-lines|" + r.commandId() + "|" + g.getKey()).getBytes(StandardCharsets.UTF_8));
   Map<String, Object> fields = new LinkedHashMap<>();
   fields.put("title", "Reorder: " + lines.size() + " item(s) below reorder level");
   fields.put("supplierRef", k[0]); fields.put("costCentre", k[1]); fields.put("currency", k[2]); fields.put("amountMinor", total);
   var item = store.create(a, "M21", new OperationsApi.NewItem("REQUISITION", fields, createCmd));
   procurement.recordLines(a, item.id(), new ProcurementService.LinesRequest(lines, linesCmd));
   // A person picked by the setting who has no right of their own to send a requisition (the head of the stores) could not finish the work:
   // the requisition goes for approval at once when its department is known. Everybody else sends the draft as before.
   if (!who.permissions().contains("m21:submit") && !k[1].isBlank() && "DRAFT".equals(item.status())) store.transition(a, "M21", item.id(), new OperationsApi.TransitionItem("SUBMIT", item.version(), Map.of(),
     UUID.nameUUIDFromBytes(("reorder-submit|" + r.commandId() + "|" + g.getKey()).getBytes(StandardCharsets.UTF_8))));
   Map<String, Object> m = new LinkedHashMap<>();
   m.put("itemId", item.id().toString()); m.put("supplierRef", k[0]); m.put("costCentre", k[1]); m.put("currency", k[2]);
   m.put("amountMinor", total); m.put("lines", lines.size());
   made.add(m);
  }
  Map<String, Object> out = new LinkedHashMap<>();
  out.put("requisitions", made); out.put("skipped", plan.get("skipped"));
  return out;
 }
}
