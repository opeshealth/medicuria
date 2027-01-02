package org.medicuria.laboratory;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.safety.ContentJson;
import org.medicuria.security.TrustedAccessContext;

/**
 * Shared plumbing of the M11 laboratory services: build-dark gate, capability check, one explicit transaction per command on the restricted runtime
 * role (scope already bound by the caller from the verified bearer), database-error mapping, command idempotency / audit (lab_command_audit, hash-chained
 * by the database) and the transactional outbox. Standards context: HL7 FHIR R4 ServiceRequest / Specimen / Observation / DiagnosticReport shapes,
 * ISO 15189 and CLSI GP33 style specimen identification and result verification, ISO 14971 hazard H05 (missed critical result).
 */
public final class LabKernel {
 public static final class Refused extends RuntimeException {
  private final String code;
  public Refused(String code) { super(code); this.code = code; }
  public String code() { return code; }
 }
 public record Result(UUID id, boolean replayed) {}
 public interface Work<T> { T run(Connection c) throws SQLException; }
 @FunctionalInterface public interface RowMap<T> { T apply(ResultSet r) throws SQLException; }
 public static final Pattern CODE = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:\\-]{0,63}$");
 public static final Pattern REASON = Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private final BedOccupancyJdbc.Connections connections;
 private final LabModuleGate gate;

 public LabKernel(BedOccupancyJdbc.Connections connections, LabModuleGate gate) {
  this.connections = Objects.requireNonNull(connections);
  this.gate = Objects.requireNonNull(gate);
 }

 /** Gate first (a disabled module reveals nothing about permissions), then the capability. Returns the authorization reference to record in the audit. */
 public String guard(TrustedAccessContext a, String capability) {
  String ref = gate.require();
  if (!a.capabilities().contains(capability)) throw new Refused("permission_denied");
  return ref;
 }

 /** The laboratory's set-up without any result: read with lab:read, or by whoever proposes or approves it (lab:config_propose, lab:config_review). */
 public String guardSetup(TrustedAccessContext a) {
  return guard(a, a.capabilities().contains("lab:config_propose") ? "lab:config_propose" : a.capabilities().contains("lab:config_review") ? "lab:config_review" : "lab:read");
 }

 /** Runs the work in one transaction on the caller's own connection. A refusal or a database error undoes everything. */
 public <T> T tx(Work<T> work) {
  try (Connection c = connections.open()) {
   if (c.getAutoCommit() || c.isReadOnly()) throw new Refused("unavailable");
   try { T out = work.run(c); c.commit(); return out; }
   catch (Refused r) { try { c.rollback(); } catch (SQLException ignored) { } throw r; }
   catch (SQLException e) { try { c.rollback(); } catch (SQLException ignored) { } throw new Refused(map(e)); }
  } catch (SQLException e) { throw new Refused("unavailable"); }
 }

 /**
  * Turns the name of a database constraint, or the text of a trigger, into the refusal code the screens know. A migration that renames one must change
  * it here too.
  */
 static String map(SQLException e) {
  String state = e.getSQLState() == null ? "" : e.getSQLState();
  String m = String.valueOf(e.getMessage());
  switch (state) {
   case "23505":
    if (m.contains("lab_command_audit_tenant_id_facility_id_command_id_key")) return "command_in_progress";
    if (m.contains("lab_results_one_entered")) return "result_already_entered";
    if (m.contains("lab_results_one_verified")) return "result_already_verified";
    if (m.contains("lab_results_one_amendment")) return "amendment_pending";
    if (m.contains("lab_specimens_one_live_per_type") || m.contains("lab_specimens_one_replacement")) return "specimen_exists";
    if (m.contains("lab_config_one_active") || m.contains("lab_config_one_proposed")) return "proposal_pending";
    if (m.contains("lab_result_verifications_tenant_id_facility_id_result_id_key")) return "already_decided";
    if (m.contains("lab_reports_tenant_id_facility_id_amends_report_id_key") || m.contains("report_version_key")) return "report_already_exists";
    if (m.contains("source_message_id") || m.contains("lab_analyser_messages_one_per_source_message")) return "source_message_conflict";
    if (m.contains("lab_config_retirements_one_open")) return "proposal_pending";
    return "conflict";
   case "23514":
    for (String code : List.of("panel_definition_required", "analyte_not_in_panel", "results_incomplete", "result_already_verified", "acceptance_required", "phone_ack_off", "supervisor_required", "validator_job_required", "retirement_proposal_required", "specimen_has_results", "specimen_closed"))
     if (m.contains(code)) return code;
    if (m.contains("separation of duties") || m.contains("lab_analyser_messages_two_people")) return "separation_of_duties";
    if (m.contains("lab_config_retirements_two_people") || m.contains("lab_config_versions_two_people")) return "self_review_refused";
    if (m.contains("lab_specimens_receipt_two_people")) return "self_receipt_refused";
    if (m.contains("lab_settings_versions_validator_self_grant")) return "self_grant_refused";
    if (m.contains("needs a second person")) return "second_person_required";
    if (m.contains("LAB_RESULT_VERIFIER")) return "verifier_not_qualified";
    if (m.contains("payment before the sample")) return "payment_required";
    if (m.contains("(H05)")) return "critical_notification_missing";
    // lab_result_verifications_guard: this decision read ENTERED, then a rival decision committed before its INSERT reached the trigger
    if (m.contains("only an ENTERED result can be verified or returned")) return "already_decided";
    return "constraint_violation";
   case "23503": case "23502": return "constraint_violation";
   case "42501": return "forbidden";
   case "40001": case "40P01": return "conflict";
   default: return "unavailable";
  }
 }

 public static int exec(Connection c, String sql, Object... binds) throws SQLException {
  try (PreparedStatement s = c.prepareStatement(sql)) {
   s.setQueryTimeout(5);
   bind(s, binds);
   return s.executeUpdate();
  }
 }
 static void bind(PreparedStatement s, Object[] binds) throws SQLException {
  for (int i = 0; i < binds.length; i++) {
   Object b = binds[i];
   if (b instanceof Instant t) s.setTimestamp(i + 1, Timestamp.from(t));
   else if (b instanceof String[] arr) s.setArray(i + 1, s.getConnection().createArrayOf("text", arr));
   else s.setObject(i + 1, b);
  }
 }
 /** Runs a query and maps every row. */
 public static <T> List<T> query(Connection c, String sql, RowMap<T> map, Object... binds) throws SQLException {
  try (PreparedStatement s = c.prepareStatement(sql)) {
   s.setQueryTimeout(5);
   bind(s, binds);
   try (ResultSet r = s.executeQuery()) {
    List<T> out = new ArrayList<>();
    while (r.next()) out.add(map.apply(r));
    return out;
   }
  }
 }
 public static <T> T one(Connection c, String sql, RowMap<T> map, Object... binds) throws SQLException {
  List<T> rows = query(c, sql, map, binds);
  return rows.isEmpty() ? null : rows.get(0);
 }

 public static String digest(String... parts) {
  try {
   byte[] h = MessageDigest.getInstance("SHA-256").digest(String.join("\u001f", parts).getBytes(StandardCharsets.UTF_8));
   StringBuilder b = new StringBuilder();
   for (byte x : h) b.append(String.format("%02x", x));
   return b.toString();
  } catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
 }

 /** Idempotency: a command id that already has an audit row is a replay when operation and request digest match, otherwise it is a reuse of the id. */
 public UUID replay(Connection c, UUID command, String operation, String requestDigest) throws SQLException {
  Object[] row = one(c, "SELECT result_id, operation, request_digest FROM lab_command_audit WHERE command_id = ?",
   r -> new Object[]{r.getObject(1, UUID.class), r.getString(2), r.getString(3)}, command);
  if (row == null) return null;
  if (!operation.equals(row[1]) || !requestDigest.equals(row[2])) throw new Refused("command_id_reused");
  return (UUID) row[0];
 }

 /** One audit row for each command, in the transaction of the change. The digest of the request lets a repeat be told from a new command with an old id. */
 public void audit(Connection c, TrustedAccessContext a, String authorizationRef, UUID command, String operation, String aggregateType, UUID aggregateId, UUID resultId, String requestDigest) throws SQLException {
  exec(c, "INSERT INTO lab_command_audit (tenant_id,facility_id,audit_id,command_id,operation,aggregate_type,aggregate_id,result_id,request_digest,actor_id,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
   a.tenantId(), a.facilityId(), UUID.randomUUID(), command, operation, aggregateType, aggregateId, resultId, requestDigest, a.actorId(), authorizationRef);
 }

 /** The payload as JSON, keys in order. The shared writer escapes every control character: a tab in the hospital's words for a reason must not stop the rejection of a sample. */
 static String payload(Map<String, String> values) { return ContentJson.canonical(values); }
 /** Transactional outbox. The payload carries identifiers and codes only, never a measured value or a name. */
 public void outbox(Connection c, TrustedAccessContext a, String aggregateType, UUID aggregateId, long revision, String eventType, UUID correlation, Map<String, String> payload) throws SQLException {
  exec(c, "INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(), a.facilityId(), UUID.randomUUID(), aggregateType, aggregateId, revision, eventType, correlation, payload(payload));
 }
 /** The same for a notice that is told once however often its moment returns: the unique key of the outbox drops the second one. */
 void outboxOnce(Connection c, TrustedAccessContext a, String aggregateType, UUID aggregateId, long revision, String eventType, UUID correlation, Map<String, String> payload) throws SQLException {
  exec(c, "INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb) ON CONFLICT DO NOTHING",
   a.tenantId(), a.facilityId(), UUID.randomUUID(), aggregateType, aggregateId, revision, eventType, correlation, payload(payload));
 }

 /**
  * Facility-wide laboratory work (bench, verification, analyzer gateway) needs this capability in addition to the capability of the action. Everyone else
  * reaches only the patients of the session; an empty list means no patient (PatientCareScopePort), never every patient.
  */
 public static final String FACILITY = "lab:facility";
 static boolean facilityWide(TrustedAccessContext a) { return a.capabilities().contains(FACILITY); }
 /** The laboratory supervisor of the drawing: whoever may propose or approve the laboratory's catalogue and settings. */
 static boolean supervisor(TrustedAccessContext a) { return a.capabilities().contains("lab:config_propose") || a.capabilities().contains("lab:config_review"); }
 static boolean inScope(TrustedAccessContext a, UUID patient) { return facilityWide(a) || a.permittedPatientIds().contains(patient); }
 /** The answer to one's own request stays readable for the doctor who asked, also after the patient left their care (as on the imaging reports). */
 static boolean mayReadOrder(TrustedAccessContext a, UUID patient, UUID orderedBy) { return a.actorId().equals(orderedBy) || inScope(a, patient); }
 /** The same for an order that may be filed under a record merged into another one: who may read the record in use may read it. Reading only. */
 static boolean mayReadOrder(Connection c, TrustedAccessContext a, UUID patient, UUID orderedBy) throws SQLException {
  return mayReadOrder(a, patient, orderedBy) || inScope(a, org.medicuria.registration.api.ChartRecords.holder(c, patient));
 }
 static void requireScope(TrustedAccessContext a, UUID patient) { if (!inScope(a, patient)) throw new Refused("not_found"); }

 /** The patient must exist in scope, must not have been merged since (stale identity), and must be inside the scope of the session. */
 public void checkPatient(Connection c, TrustedAccessContext a, UUID patient) throws SQLException {
  requireScope(a, patient);
  checkIdentity(c, patient);
 }
 private static void checkIdentity(Connection c, UUID patient) throws SQLException {
  String st = one(c, "SELECT identity_status FROM patient_master_index WHERE patient_id = ?", r -> r.getString(1), patient);
  if (st == null) throw new Refused("not_found");
  if ("MERGED".equals(st)) throw new Refused("patient_merged");
 }

 /** checkPatient for the reader of an order: the doctor who asked for it passes without the patient in their list. */
 public void checkOrderReader(Connection c, TrustedAccessContext a, UUID patient, UUID orderedBy) throws SQLException {
  if (!mayReadOrder(a, patient, orderedBy)) throw new Refused("not_found");
  checkIdentity(c, patient);
 }

 public static String iso(Timestamp t) { return t == null ? null : t.toInstant().toString(); }
}
