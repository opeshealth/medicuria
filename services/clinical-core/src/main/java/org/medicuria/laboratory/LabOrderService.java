package org.medicuria.laboratory;

import org.medicuria.registration.api.ChartRecords;
import static org.medicuria.laboratory.LabKernel.*;

import java.security.SecureRandom;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.ServicePayment;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

/**
 * M11 slices 1 and 2: laboratory orders (FHIR R4 ServiceRequest shape), specimen identity and collection / receipt / rejection (FHIR R4 Specimen shape).
 *
 * Positive specimen identification (ISO 15189 / CLSI GP33 style): the lab accepts an order and the system issues one specimen with a stable id and a
 * machine-readable accession number per distinct specimen type; at the bedside the collector records which two (or more) DIFFERENT patient identifiers
 * were verified and reads the label accession back; the receiving bench reads it back again. A read-back that differs from the issued accession is
 * refused, never corrected. Rejection needs a reason from the governed REJECTION_REASON set (empty = rejection refused) and automatically creates the
 * replacement (recollection) specimen. Receipt and rejection are mutually exclusive terminal decisions of one COLLECTED specimen; the conditional UPDATE
 * plus the guard trigger make a concurrent second decision lose.
 *
 * What is NOT done here (open dependencies): comparing the verified identifier VALUES with the master index (needs an M01 identifier read contract),
 * label printing (P03 stays unissuable until printer validation), the meaning of priority / specimen type / container (M30 and reviewer content).
 */
public final class LabOrderService {
 private static final Set<String> PRIORITIES = Set.of("ROUTINE", "URGENT", "ASAP", "STAT");
 private static final Pattern IDENT = Pattern.compile("^[A-Z][A-Z0-9_]{1,31}$");
 private static final Pattern ACCESSION = Pattern.compile("^LAB[A-HJ-NP-Z2-9]{10}$");
 private static final String ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
 private static final SecureRandom RANDOM = new SecureRandom();
 private static final Set<String> STATUSES = Set.of("REQUESTED", "ACCEPTED", "COLLECTED", "RECEIVED", "PROCESSED", "VERIFIED", "RECOLLECT_REQUIRED", "CANCELLED");
 /** A list filter, not a status: every order the doctor can read a result of, finished or still waiting for another sample (V1510). */
 private static final String WITH_RESULTS = "WITH_RESULTS";
 private final LabKernel k;

 private final ServicePayment.Billing billing;

 public LabOrderService(LabKernel k) { this(k, ServicePayment.UNCONFIGURED); }
 /** With billing's answer whether the tests are paid (V1249); without it nothing waits. */
 public LabOrderService(LabKernel k, ServicePayment.Billing billing) { this.k = Objects.requireNonNull(k); this.billing = Objects.requireNonNull(billing); }

 /** {@code outsideDoctorName}, {@code outsideDoctorPhone}: a paper request of a doctor who does not work here (V1250). It has a visit of its own, for the laboratory only. */
 public record NewOrder(UUID patientId, UUID encounterId, String priority, List<String> tests, String indication, String collectionConstraints, String requestingUnit, String outsideDoctorName, String outsideDoctorPhone) {
  /** An order of a doctor of the hospital. */
  public NewOrder(UUID patientId, UUID encounterId, String priority, List<String> tests, String indication, String collectionConstraints, String requestingUnit) {
   this(patientId, encounterId, priority, tests, indication, collectionConstraints, requestingUnit, null, null);
  }
  boolean outside() { return outsideDoctorName != null || outsideDoctorPhone != null; }
  /** Without a requesting unit: the server stamps the patient's current ward, if any (V862). */
  public NewOrder(UUID patientId, UUID encounterId, String priority, List<String> tests, String indication, String collectionConstraints) {
   this(patientId, encounterId, priority, tests, indication, collectionConstraints, null);
  }
 }
 public record Collection(List<String> identifiersVerified, String labelReadback, String containerCode, Instant collectedAt, String comment) {
  /** Without a collection comment (callers before V741). */
  public Collection(List<String> identifiersVerified, String labelReadback, String containerCode, Instant collectedAt) { this(identifiersVerified, labelReadback, containerCode, collectedAt, null); }
 }

 /** The visit of a paper request: known to the laboratory alone, so it waits in no doctor's queue. The same command always names the same visit. */
 public static UUID laboratoryVisit(UUID command) { return UUID.nameUUIDFromBytes(("medicuria.laboratory-visit|" + command).getBytes(java.nio.charset.StandardCharsets.UTF_8)); }
 private static final java.util.regex.Pattern PHONE = java.util.regex.Pattern.compile("\\+?[0-9][0-9 ().-]{5,29}");
 private static boolean validOutsideDoctor(NewOrder o) {
  if (!o.outside()) return true;
  String name = o.outsideDoctorName(), phone = o.outsideDoctorPhone();
  return name != null && name.strip().length() >= 2 && name.strip().length() <= 120 && name.chars().noneMatch(ch -> ch < 0x20) && phone != null && PHONE.matcher(phone.strip()).matches();
 }

 private static String newAccession(Connection c) throws SQLException {
  for (int attempt = 0; attempt < 5; attempt++) {
   StringBuilder b = new StringBuilder("LAB");
   for (int i = 0; i < 10; i++) b.append(ALPHABET.charAt(RANDOM.nextInt(ALPHABET.length())));
   if (one(c, "SELECT 1 FROM lab_specimens WHERE accession_no = ?", r -> 1, b.toString()) == null) return b.toString();
  }
  throw new Refused("conflict");
 }

 // ---------------------------------------------------------------- slice 1: order + specimen identity
 public Result createOrder(TrustedAccessContext a, UUID command, NewOrder o, Instant now) {
  // The laboratory desk may enter a paper request of an outside doctor, and nothing else: any other order needs the right of a doctor.
  String ref = o != null && o.outside() && !a.capabilities().contains("lab:order") ? k.guard(a, "lab:outside_request") : k.guard(a, "lab:order");
  if (o == null || o.patientId() == null || o.encounterId() == null || !PRIORITIES.contains(o.priority()) || o.tests() == null || o.tests().isEmpty() || o.tests().size() > 50
      || new HashSet<>(o.tests()).size() != o.tests().size() || !o.tests().stream().allMatch(t -> t != null && CODE.matcher(t).matches())
      || (o.indication() != null && (o.indication().isBlank() || o.indication().length() > 300))
      || (o.collectionConstraints() != null && (o.collectionConstraints().isBlank() || o.collectionConstraints().length() > 300))
      || (o.requestingUnit() != null && (o.requestingUnit().isBlank() || o.requestingUnit().strip().length() > 120))) throw new Refused("invalid_order");
  if (!validOutsideDoctor(o)) throw new Refused("invalid_outside_doctor");
  // What only some orders carry goes through the digest as well: the audit takes 64 characters only, and never a name or a telephone number.
  // An order without these fields keeps the digest it always had, so a repeat of an earlier order is still recognised.
  String plain = digest("lab.order.request", o.patientId().toString(), o.encounterId().toString(), o.priority(), String.join(",", o.tests()), String.valueOf(o.indication()), String.valueOf(o.collectionConstraints()));
  String more = (o.requestingUnit() == null ? "" : "|unit=" + o.requestingUnit().strip())
   + (o.outside() ? "|outside=" + o.outsideDoctorName().strip() + "|" + o.outsideDoctorPhone().strip() : "");
  String d = more.isEmpty() ? plain : digest(plain, more);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.order.request", d);
   if (done != null) return new Result(done, true);
   k.checkPatient(c, a, o.patientId());
   if (org.medicuria.registration.api.DeathMarks.deceased(c, a.tenantId(), o.patientId())) throw new Refused("patient_deceased");
   Map<String, UUID> configs = new LinkedHashMap<>();
   for (String t : o.tests()) {
    Object[] cfg = LabConfigService.active(c, "TEST", t, null, null, null);
    if (cfg == null) {
     boolean any = one(c, "SELECT 1 FROM lab_config_versions WHERE config_kind='TEST' AND status='ACTIVE' LIMIT 1", r -> 1) != null;
     throw new Refused(any ? "test_not_configured" : "configuration_empty");
    }
    if (one(c, "SELECT 1 FROM lab_config_versions WHERE config_id=? AND required_analytes IS NOT NULL", r -> 1, cfg[0]) == null)
     throw new Refused("panel_definition_required");
    configs.put(t, (UUID) cfg[0]);
   }
   UUID id = UUID.randomUUID();
   // Requesting unit (V862, drawing "Where the request came from"): what the orderer chose, otherwise the patient's current ward
   // (read through the M04 api), otherwise none (shown "Not recorded").
   String unit = o.requestingUnit() != null ? o.requestingUnit().strip()
    : one(c, org.medicuria.facility.api.BedWorkReads.CURRENT_WARD_OF_PATIENT, r -> r.getString(1), a.tenantId(), a.facilityId(), o.patientId());
   String unitSource = o.requestingUnit() != null ? "ORDERER" : unit != null ? "PATIENT_WARD" : null;
   exec(c, "INSERT INTO lab_orders (tenant_id,facility_id,order_id,command_id,patient_id,encounter_id,ordering_clinician_id,priority,indication,collection_constraints,status,requested_at,requesting_unit,requesting_unit_source,outside_doctor_name,outside_doctor_phone) VALUES (?,?,?,?,?,?,?,?,?,?,'REQUESTED',?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, o.patientId(), o.encounterId(), a.actorId(), o.priority(), o.indication() == null ? null : o.indication().strip(), o.collectionConstraints() == null ? null : o.collectionConstraints().strip(), now, unit, unitSource,
    o.outside() ? o.outsideDoctorName().strip() : null, o.outside() ? o.outsideDoctorPhone().strip() : null);
   for (var e : configs.entrySet())
    exec(c, "INSERT INTO lab_order_items (tenant_id,facility_id,item_id,order_id,test_code,test_config_id) VALUES (?,?,?,?,?,?)", a.tenantId(), a.facilityId(), UUID.randomUUID(), id, e.getKey(), e.getValue());
   k.outbox(c, a, "lab_order", id, 1, "lab.order.requested", command, Map.of("orderId", id.toString(), "patientId", o.patientId().toString()));
   k.audit(c, a, ref, command, "lab.order.request", "lab_order", id, id, d);
   // Order-flow setting (V498, on unless the hospital turned it off): the order is accepted as it is placed, so its specimens are ready
   // to collect without a separate Accept click in the laboratory. Collection, label read-back and second-person receipt are unchanged.
   if (org.medicuria.orderflow.OrderFlowSettings.current(c).labAutoAccept()) acceptRequested(c, a, command, id, 1, o.patientId(), now);
   return new Result(id, false);
  });
 }

 /**
  * Optimistic concurrency (audit SY-04): when the caller states the version of the row it acted on, a row changed since is refused
  * with stale_version instead of being acted on blind. A replay of the same command is answered before this check.
  */
 static void expectVersion(Integer expected, Object actual) {
  if (expected != null && !expected.equals(actual)) throw new Refused("stale_version");
 }

 public Result accept(TrustedAccessContext a, UUID command, UUID orderId, Instant now) { return accept(a, command, orderId, null, now); }
 /** The laboratory accepts the order: one specimen (stable id + accession) per distinct specimen type of the ordered tests. */
 public Result accept(TrustedAccessContext a, UUID command, UUID orderId, Integer expectedVersion, Instant now) {
  String ref = k.guard(a, "lab:specimen");
  String d = digest("lab.order.accept", orderId.toString());
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.order.accept", d);
   if (done != null) return new Result(done, true);
   Object[] o = one(c, "SELECT status, version, patient_id FROM lab_orders WHERE order_id = ? FOR UPDATE", r -> new Object[]{r.getString(1), r.getInt(2), r.getObject(3, UUID.class)}, orderId);
   if (o == null) throw new Refused("not_found");
   if (!"REQUESTED".equals(o[0])) throw new Refused("order_state");
   expectVersion(expectedVersion, o[1]);
   k.checkPatient(c, a, (UUID) o[2]);
   acceptRequested(c, a, command, orderId, (Integer) o[1], (UUID) o[2], now);
   k.audit(c, a, ref, command, "lab.order.accept", "lab_order", orderId, orderId, d);
   return new Result(orderId, false);
  });
 }

 /** REQUESTED -> ACCEPTED with one specimen per distinct specimen type; shared by the laboratory's Accept and by acceptance on ordering. */
 private void acceptRequested(Connection c, TrustedAccessContext a, UUID command, UUID orderId, int version, UUID patient, Instant now) throws SQLException {
  List<String> types = query(c, "SELECT DISTINCT cv.specimen_type_code FROM lab_order_items i JOIN lab_config_versions cv ON cv.tenant_id=i.tenant_id AND cv.facility_id=i.facility_id AND cv.config_id=i.test_config_id WHERE i.order_id = ? ORDER BY 1", r -> r.getString(1), orderId);
  if (types.isEmpty()) throw new Refused("order_state");
  for (String type : types) {
   UUID sid = UUID.randomUUID();
   exec(c, "INSERT INTO lab_specimens (tenant_id,facility_id,specimen_id,order_id,patient_id,accession_no,specimen_type_code,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,'AWAITING_COLLECTION',?,?)",
    a.tenantId(), a.facilityId(), sid, orderId, patient, newAccession(c), type, a.actorId(), now);
   k.outbox(c, a, "lab_specimen", sid, 1, "lab.specimen.created", command, Map.of("specimenId", sid.toString(), "orderId", orderId.toString()));
  }
  if (exec(c, "UPDATE lab_orders SET status='ACCEPTED', version=version+1, accepted_by=?, accepted_at=? WHERE order_id=? AND status='REQUESTED'", a.actorId(), now, orderId) != 1) throw new Refused("order_state");
  k.outbox(c, a, "lab_order", orderId, (version) + 1, "lab.order.accepted", command, Map.of("orderId", orderId.toString()));
 }

 public Result cancel(TrustedAccessContext a, UUID command, UUID orderId, String reasonCode, Instant now) { return cancel(a, command, orderId, reasonCode, null, now); }
 /** Cancels an order. Needs lab:order. Refused once a sample was collected. */
 public Result cancel(TrustedAccessContext a, UUID command, UUID orderId, String reasonCode, Integer expectedVersion, Instant now) {
  String ref = k.guard(a, "lab:order");
  if (reasonCode == null || !REASON.matcher(reasonCode).matches()) throw new Refused("invalid_reason");
  String d = digest("lab.order.cancel", orderId.toString(), reasonCode);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.order.cancel", d);
   if (done != null) return new Result(done, true);
   // scope only: an order of a patient merged since must still be cancellable
   UUID patient = one(c, "SELECT patient_id FROM lab_orders WHERE order_id = ?", r -> r.getObject(1, UUID.class), orderId);
   if (patient == null) throw new Refused("not_found");
   requireScope(a, patient);
   lockPanel(c, a, orderId);
   Integer version = one(c, "SELECT version FROM lab_orders WHERE order_id = ? AND status IN ('REQUESTED','ACCEPTED','RECOLLECT_REQUIRED') FOR UPDATE", r -> r.getInt(1), orderId);
   if (version == null) throw new Refused("order_state");
   expectVersion(expectedVersion, version);
   // an order with a collected specimen cannot be cancelled: the specimen exists and must be rejected / processed
   if (one(c, "SELECT 1 FROM lab_specimens WHERE order_id = ? AND status IN ('COLLECTED','RECEIVED') LIMIT 1", r -> 1, orderId) != null) throw new Refused("order_state");
   exec(c, "UPDATE lab_orders SET status='CANCELLED', version=version+1, cancelled_by=?, cancelled_at=?, cancel_reason_code=? WHERE order_id=?", a.actorId(), now, reasonCode, orderId);
   k.outbox(c, a, "lab_order", orderId, version + 1, "lab.order.cancelled", command, Map.of("orderId", orderId.toString()));
   k.audit(c, a, ref, command, "lab.order.cancel", "lab_order", orderId, orderId, d);
   return new Result(orderId, false);
  });
 }


 /**
  * Return to doctor (drawing 6-laboratory.html, Accept dialog; V860): an order the laboratory cannot do as written, accepted or not, while no sample is taken, is closed as
  * CANCELLED with reason RETURNED_TO_DOCTOR and one append-only return row keeps the laboratory's reason and note. The ordering doctor is told
  * by a message (lab.notice.order_returned, relayed to M37 by LabNotificationRelay) and sees the reason and note on the order reads below.
  * Drawn for the laboratory (Accept panel), whose staff accept and reject with lab:specimen and see the whole facility (lab:facility); anyone
  * else needs lab:order. Audit and outbox in the same transaction.
  */
 public Result returnToDoctor(TrustedAccessContext a, UUID command, UUID orderId, String reasonCode, String note, Integer expectedVersion, Instant now) {
  String ref = k.guard(a, facilityWide(a) && a.capabilities().contains("lab:specimen") ? "lab:specimen" : "lab:order");
  if (reasonCode == null || !REASON.matcher(reasonCode).matches()) throw new Refused("invalid_reason");
  String n = note == null ? null : note.strip();
  if (n != null && (n.length() < 3 || n.length() > 300)) throw new Refused("invalid_note");
  String d = digest("lab.order.return", orderId.toString(), reasonCode, String.valueOf(n));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.order.return", d);
   if (done != null) return new Result(done, true);
   UUID[] who = one(c, "SELECT patient_id, ordering_clinician_id FROM lab_orders WHERE order_id = ?", r -> new UUID[]{r.getObject(1, UUID.class), r.getObject(2, UUID.class)}, orderId);
   if (who == null) throw new Refused("not_found");
   requireScope(a, who[0]);
   lockPanel(c, a, orderId);
   Integer version = one(c, "SELECT version FROM lab_orders WHERE order_id = ? AND status IN ('REQUESTED','ACCEPTED') FOR UPDATE", r -> r.getInt(1), orderId);
   if (version == null) throw new Refused("order_state");
   expectVersion(expectedVersion, version);
   // An accepted order goes back only while nothing was taken from the patient.
   if (one(c, "SELECT 1 FROM lab_specimens WHERE order_id = ? AND status <> 'AWAITING_COLLECTION' LIMIT 1", r -> 1, orderId) != null) throw new Refused("order_state");
   exec(c, "UPDATE lab_orders SET status='CANCELLED', version=version+1, cancelled_by=?, cancelled_at=?, cancel_reason_code='RETURNED_TO_DOCTOR' WHERE order_id=?", a.actorId(), now, orderId);
   exec(c, "INSERT INTO lab_order_returns (tenant_id,facility_id,order_id,command_id,reason_code,note,returned_by,returned_at) VALUES (?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), orderId, command, reasonCode, n, a.actorId(), now);
   k.outbox(c, a, "lab_order", orderId, version + 1, "lab.order.returned", command, Map.of("orderId", orderId.toString(), "reasonCode", reasonCode));
   k.outbox(c, a, "lab_notice", UUID.randomUUID(), 1, "lab.notice.order_returned", command, Map.of("orderId", orderId.toString(), "recipientId", who[1].toString()));
   LabFollowers.also(c, k, a, orderId, "lab.notice.order_returned", command, Map.of("orderId", orderId.toString()));
   k.audit(c, a, ref, command, "lab.order.return", "lab_order", orderId, orderId, d);
   return new Result(orderId, false);
  });
 }

 /**
  * Patient call (owner request 2026-12-09): the technician calls the patient of an order whose specimen is awaited and records whether they answered.
  * A fact only: the order status machine does not move and nothing clinical is recorded. Same scope and capability as collection (lab:specimen).
  */
 public Result call(TrustedAccessContext a, UUID command, UUID orderId, String outcome, Integer expectedVersion, Instant now) {
  String ref = k.guard(a, "lab:specimen");
  if (!"CALLED".equals(outcome) && !"NO_ANSWER".equals(outcome)) throw new Refused("invalid_call");
  String d = digest("lab.patient.call", orderId.toString(), outcome);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.patient.call", d);
   if (done != null) return new Result(done, true);
   Object[] o = one(c, "SELECT patient_id, status, version FROM lab_orders WHERE order_id = ?", r -> new Object[]{r.getObject(1, UUID.class), r.getString(2), r.getInt(3)}, orderId);
   if (o == null) throw new Refused("not_found");
   requireScope(a, (UUID) o[0]);
   if (!Set.of("ACCEPTED", "RECOLLECT_REQUIRED").contains(o[1])) throw new Refused("order_state");
   expectVersion(expectedVersion, o[2]);
   k.checkPatient(c, a, (UUID) o[0]);
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_patient_calls (tenant_id,facility_id,call_id,command_id,order_id,patient_id,outcome,called_by,called_at) VALUES (?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, orderId, o[0], outcome, a.actorId(), now);
   k.outbox(c, a, "lab_patient_call", id, 1, "lab.patient.called", command, Map.of("callId", id.toString(), "orderId", orderId.toString(), "outcome", outcome));
   k.audit(c, a, ref, command, "lab.patient.call", "lab_patient_call", id, id, d);
   return new Result(id, false);
  });
 }

 // ---------------------------------------------------------------- slice 2: collection / receipt / rejection
 public Result collect(TrustedAccessContext a, UUID command, UUID specimenId, Collection col, Instant now) { return collect(a, command, specimenId, col, null, now); }
 public Result collect(TrustedAccessContext a, UUID command, UUID specimenId, Collection col, Integer expectedVersion, Instant now) { return collect(a, command, specimenId, col, expectedVersion, null, now); }
 /** The ground of payment before service (V1249), decided before the transaction opens so that a slow billing service never holds a lock. */
 private ServicePayment.Ground paymentGround(TrustedAccessContext a, UUID specimenId, String reason) {
  record Facts(boolean asked, boolean later, UUID patient, List<UUID> items, boolean overridden) {}
  Facts f = k.tx(c -> {
   ServicePayment.inHospitalDay(c, a);
   Object[] o = one(c, "SELECT o.order_id, o.patient_id, o.priority, o.outside_doctor_name IS NOT NULL, patient_pays_later(o.tenant_id, o.facility_id, o.patient_id, o.requested_at) FROM lab_specimens sp JOIN lab_orders o ON o.tenant_id=sp.tenant_id AND o.facility_id=sp.facility_id AND o.order_id=sp.order_id WHERE sp.specimen_id = ?",
    r -> new Object[]{r.getObject(1, UUID.class), r.getObject(2, UUID.class), r.getString(3), r.getBoolean(4), r.getBoolean(5)}, specimenId);
   if (o == null) throw new Refused("not_found");
   // The desk writes the priority of a paper request, so it never spares the patient the cashier; only an admission or an emergency does.
   return new Facts(WorkflowRules.on(c, a, WorkflowRule.LAB_PAYMENT_BEFORE_COLLECTION), !((Boolean) o[3]) && ServicePayment.urgent((String) o[2]) || (Boolean) o[4], (UUID) o[1],
    query(c, "SELECT item_id FROM lab_order_items WHERE order_id = ? ORDER BY item_id", r -> r.getObject(1, UUID.class), o[0]), ServicePayment.overridden(c, a, ServicePayment.LAB, (UUID) o[0]));
  });
  // The next sample of an order that a person already let go on: the first reason counts for it too.
  return ServicePayment.decide(billing, a, ServicePayment.LAB, f.asked() && !(f.overridden() && reason == null), f.later(), f.patient(), f.items(), reason);
 }
 /** {@code paymentOverrideReason}: why the sample is taken before the test is paid; recorded with the person's name. */
 public Result collect(TrustedAccessContext a, UUID command, UUID specimenId, Collection col, Integer expectedVersion, String paymentOverrideReason, Instant now) {
  String ref = k.guard(a, "lab:specimen");
  if (col == null || col.identifiersVerified() == null || col.identifiersVerified().size() < 2 || col.identifiersVerified().size() > 6
      || new HashSet<>(col.identifiersVerified()).size() != col.identifiersVerified().size()
      || !col.identifiersVerified().stream().allMatch(s -> s != null && IDENT.matcher(s).matches())
      || col.labelReadback() == null || !ACCESSION.matcher(col.labelReadback()).matches() || col.containerCode() == null || !CODE.matcher(col.containerCode()).matches()
      || col.collectedAt() == null) throw new Refused("invalid_collection");
  String comment = col.comment() == null || col.comment().isBlank() ? null : col.comment().strip();
  if (comment != null && (comment.length() > 500 || comment.chars().anyMatch(ch -> ch < 0x20))) throw new Refused("invalid_collection");
  String unpaidReason = ServicePayment.reason(paymentOverrideReason);
  if (!ServicePayment.validReason(unpaidReason)) throw new Refused("invalid_payment_override");
  ServicePayment.Ground ground = paymentGround(a, specimenId, unpaidReason);
  // V741: the comment joins the digest only when present, so a retry of an earlier request without one still replays.
  String d0 = comment == null
   ? digest("lab.specimen.collect", specimenId.toString(), String.join(",", col.identifiersVerified()), col.labelReadback(), col.containerCode(), col.collectedAt().toString())
   : digest("lab.specimen.collect", specimenId.toString(), String.join(",", col.identifiersVerified()), col.labelReadback(), col.containerCode(), col.collectedAt().toString(), comment);
  String d = unpaidReason == null ? d0 : digest("lab.specimen.collect", d0, unpaidReason);
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.specimen.collect", d);
   if (done != null) return new Result(done, true);
   Object[] s = one(c, "SELECT sp.status, sp.version, sp.accession_no, sp.order_id, sp.patient_id, o.status, o.requested_at FROM lab_specimens sp JOIN lab_orders o ON o.tenant_id=sp.tenant_id AND o.facility_id=sp.facility_id AND o.order_id=sp.order_id WHERE sp.specimen_id = ?",
    r -> new Object[]{r.getString(1), r.getInt(2), r.getString(3), r.getObject(4, UUID.class), r.getObject(5, UUID.class), r.getString(6), r.getTimestamp(7).toInstant()}, specimenId);
   if (s == null) throw new Refused("not_found");
   if (!"AWAITING_COLLECTION".equals(s[0])) throw new Refused("specimen_state");
   if (one(c, "SELECT 1 FROM lab_test_closures WHERE specimen_id = ? LIMIT 1", r -> 1, specimenId) != null) throw new Refused("specimen_closed");
   expectVersion(expectedVersion, s[1]);
   if (!Set.of("ACCEPTED", "COLLECTED", "RECOLLECT_REQUIRED").contains(s[5])) throw new Refused("order_state");
   k.checkPatient(c, a, (UUID) s[4]);
   if (!s[2].equals(col.labelReadback())) throw new Refused("label_mismatch");
   // The form gives the time to the minute: a sample taken in the same minute as the request is accepted.
   if (col.collectedAt().isAfter(now) || col.collectedAt().isBefore(((Instant) s[6]).truncatedTo(java.time.temporal.ChronoUnit.MINUTES))) throw new Refused("invalid_collection_time");
   // Payment before service (V1249). Inside the command, so a retry of a collection already done is answered as done.
   if (ground.refusal() != null) throw new Refused(ground.refusal());
   ServicePayment.record(c, a, "M11", ref, ServicePayment.LAB, (UUID) s[3], (UUID) s[4], command, ground, now);
   if (exec(c, "UPDATE lab_specimens SET status='COLLECTED', version=version+1, container_code=?, collected_by=?, collected_at=?, identifiers_verified=?, collect_label_readback=? WHERE specimen_id=? AND status='AWAITING_COLLECTION' AND version=?",
     col.containerCode(), a.actorId(), col.collectedAt(), col.identifiersVerified().toArray(new String[0]), col.labelReadback(), specimenId, s[1]) != 1) throw new Refused("specimen_state");
   if (comment != null && exec(c, "INSERT INTO lab_specimen_collect_comments (tenant_id,facility_id,specimen_id,comment,written_by,written_at) VALUES (?,?,?,?,?,?)",
     a.tenantId(), a.facilityId(), specimenId, comment, a.actorId(), now) != 1) throw new Refused("specimen_state");
   recompute(c, k, a, (UUID) s[3], command, now);
   k.outbox(c, a, "lab_specimen", specimenId, ((Integer) s[1]) + 1, "lab.specimen.collected", command, Map.of("specimenId", specimenId.toString(), "orderId", s[3].toString()));
   k.audit(c, a, ref, command, "lab.specimen.collect", "lab_specimen", specimenId, specimenId, d);
   return new Result(specimenId, false);
  });
 }

 /** lab.samePersonMayReceive, for laboratory staff only (lab:facility): a ward nurse never records the laboratory's receipt of their own sample. */
 private static boolean mayReceiveOwn(Connection c, TrustedAccessContext a) throws SQLException { return facilityWide(a) && LabSettingsService.samePersonMayReceive(c); }

 public Result receive(TrustedAccessContext a, UUID command, UUID specimenId, String labelReadback, boolean conditionAcceptable, Instant now) { return receive(a, command, specimenId, labelReadback, conditionAcceptable, null, now); }
 /** The laboratory accepts a collected sample after reading its label back. Needs lab:specimen. */
 public Result receive(TrustedAccessContext a, UUID command, UUID specimenId, String labelReadback, boolean conditionAcceptable, Integer expectedVersion, Instant now) {
  String ref = k.guard(a, "lab:specimen");
  if (labelReadback == null || !ACCESSION.matcher(labelReadback).matches()) throw new Refused("invalid_receipt");
  String d = digest("lab.specimen.receive", specimenId.toString(), labelReadback, String.valueOf(conditionAcceptable));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.specimen.receive", d);
   if (done != null) return new Result(done, true);
   Object[] s = one(c, "SELECT status, version, accession_no, order_id, patient_id, collected_by FROM lab_specimens WHERE specimen_id = ?",
    r -> new Object[]{r.getString(1), r.getInt(2), r.getString(3), r.getObject(4, UUID.class), r.getObject(5, UUID.class), r.getObject(6, UUID.class)}, specimenId);
   if (s == null) throw new Refused("not_found");
   if (!"COLLECTED".equals(s[0])) throw new Refused("specimen_state");
   expectVersion(expectedVersion, s[1]);
   k.checkPatient(c, a, (UUID) s[4]);
   // Receipt of one's own collection (audit R-W5-02): a hospital choice since V1221, for staff who work in the laboratory. The label read-back below stays.
   if (a.actorId().equals(s[5]) && !mayReceiveOwn(c, a)) throw new Refused("self_receipt_refused");
   if (!s[2].equals(labelReadback)) throw new Refused("label_mismatch");
   if (!conditionAcceptable) throw new Refused("condition_not_acceptable");
   // the status predicate makes a concurrent second decision (receive or reject) lose; it blocks on the row lock and then matches zero rows
   if (exec(c, "UPDATE lab_specimens SET status='RECEIVED', version=version+1, received_by=?, received_at=?, receive_label_readback=?, condition_acceptable=true WHERE specimen_id=? AND status='COLLECTED'",
     a.actorId(), now, labelReadback, specimenId) != 1) throw new Refused("specimen_state");
   recompute(c, k, a, (UUID) s[3], command, now);
   k.outbox(c, a, "lab_specimen", specimenId, ((Integer) s[1]) + 1, "lab.specimen.received", command, Map.of("specimenId", specimenId.toString(), "orderId", s[3].toString()));
   k.audit(c, a, ref, command, "lab.specimen.receive", "lab_specimen", specimenId, specimenId, d);
   return new Result(specimenId, false);
  });
 }

 /** Rejection at receipt, or on the bench while no value of the sample is validated (clotted, too little): waiting values are closed first. The reason must belong to the governed set; the replacement specimen (recollection task) is created in the same transaction. */
 public Result reject(TrustedAccessContext a, UUID command, UUID specimenId, String reasonCode, String note, Instant now) { return reject(a, command, specimenId, reasonCode, note, null, now); }
 public Result reject(TrustedAccessContext a, UUID command, UUID specimenId, String reasonCode, String note, Integer expectedVersion, Instant now) {
  String ref = k.guard(a, "lab:specimen");
  if (reasonCode == null || !REASON.matcher(reasonCode).matches() || (note != null && (note.isBlank() || note.length() > 300))) throw new Refused("invalid_reason");
  String d = digest("lab.specimen.reject", specimenId.toString(), reasonCode, String.valueOf(note));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.specimen.reject", d);
   if (done != null) return new Result(done, true);
   Object[] s = one(c, "SELECT status, version, order_id, patient_id, specimen_type_code FROM lab_specimens WHERE specimen_id = ?",
    r -> new Object[]{r.getString(1), r.getInt(2), r.getObject(3, UUID.class), r.getObject(4, UUID.class), r.getString(5)}, specimenId);
   if (s == null) throw new Refused("not_found");
   if (!Set.of("COLLECTED", "RECEIVED").contains(s[0])) throw new Refused("specimen_state");
   expectVersion(expectedVersion, s[1]);
   k.checkPatient(c, a, (UUID) s[3]);
   if ("RECEIVED".equals(s[0])) {
    lockPanel(c, a, (UUID) s[2]);
    // A finished order is not reopened; a wrong value on it is corrected or withdrawn, and a new sample is a new request.
    if ("VERIFIED".equals(one(c, "SELECT status FROM lab_orders WHERE order_id = ?", r -> r.getString(1), s[2]))) throw new Refused("specimen_has_results");
    if (one(c, "SELECT 1 FROM lab_results WHERE specimen_id = ? AND status IN ('VERIFIED','AMENDED') LIMIT 1", r -> 1, specimenId) != null) throw new Refused("specimen_has_results");
    for (UUID waiting : query(c, "SELECT result_id FROM lab_results WHERE specimen_id = ? AND status = 'ENTERED' ORDER BY result_id FOR UPDATE", r -> r.getObject(1, UUID.class), specimenId)) {
     exec(c, "UPDATE lab_results SET status='SUPERSEDED', closed_by=?, closed_at=? WHERE result_id=? AND status='ENTERED'", a.actorId(), now, waiting);
     k.outbox(c, a, "lab_result", waiting, 2, "lab.result.superseded", command, Map.of("resultId", waiting.toString()));
     if (LabResultService.alerted(c, waiting)) LabResultService.tellWithdrawn(c, k, a, waiting, (UUID) s[2], command);
    }
   }
   Object[] reason = LabConfigService.active(c, "REJECTION_REASON", null, null, null, reasonCode);
   if (reason == null) {
    boolean any = one(c, "SELECT 1 FROM lab_config_versions WHERE config_kind='REJECTION_REASON' AND status='ACTIVE' LIMIT 1", r -> 1) != null;
    throw new Refused(any ? "reason_not_configured" : "configuration_empty");
   }
   if (exec(c, "UPDATE lab_specimens SET status='REJECTED', version=version+1, rejected_by=?, rejected_at=?, reject_reason_code=?, reject_config_id=?, reject_note=? WHERE specimen_id=? AND status=?",
     a.actorId(), now, reasonCode, reason[0], note == null ? null : note.strip(), specimenId, s[0]) != 1) throw new Refused("specimen_state");
   UUID replacement = UUID.randomUUID();
   exec(c, "INSERT INTO lab_specimens (tenant_id,facility_id,specimen_id,order_id,patient_id,accession_no,specimen_type_code,replaces_specimen_id,status,created_by,created_at) VALUES (?,?,?,?,?,?,?,?,'AWAITING_COLLECTION',?,?)",
    a.tenantId(), a.facilityId(), replacement, s[2], s[3], newAccession(c), s[4], specimenId, a.actorId(), now);
   recompute(c, k, a, (UUID) s[2], command, now);
   k.outbox(c, a, "lab_specimen", specimenId, ((Integer) s[1]) + 1, "lab.specimen.rejected", command, Map.of("specimenId", specimenId.toString(), "orderId", s[2].toString(), "reasonCode", reasonCode));
   k.outbox(c, a, "lab_specimen", replacement, 1, "lab.specimen.created", command, Map.of("specimenId", replacement.toString(), "orderId", s[2].toString()));
   // The panel says "the doctor is told": the message to the ordering doctor (lab_notice aggregate, relayed to M37).
   UUID doctor = one(c, "SELECT ordering_clinician_id FROM lab_orders WHERE order_id = ?", r -> r.getObject(1, UUID.class), s[2]);
   k.outbox(c, a, "lab_notice", UUID.randomUUID(), 1, "lab.notice.specimen_rejected", command, Map.of("orderId", s[2].toString(), "specimenId", specimenId.toString(), "recipientId", doctor.toString()));
   LabFollowers.also(c, k, a, (UUID) s[2], "lab.notice.specimen_rejected", command, Map.of("orderId", s[2].toString(), "specimenId", specimenId.toString()));
   String why = one(c, "SELECT display FROM lab_config_versions WHERE config_id = ?", r -> r.getString(1), reason[0]);
   LabReadyNotices.rejected(c, k, a, (UUID) s[2], (UUID) s[3], specimenId, why == null ? reasonCode : why, command);
   k.audit(c, a, ref, command, "lab.specimen.reject", "lab_specimen", specimenId, replacement, d);
   return new Result(replacement, false);
  });
 }

 /**
  * The awaited sample will not come (V1510): its tests are closed with a reason, so the other results of the order are not held any longer. Nothing is deleted;
  * a sample that comes after all needs a new request. The ordering doctor and the doctors who follow the order are told. Whoever may return an order may do this.
  * When no other test of the order remains the whole order is cancelled instead (only_sample).
  */
 public Result closeSample(TrustedAccessContext a, UUID command, UUID specimenId, String reasonCode, String note, Integer expectedVersion, Instant now) {
  String ref = k.guard(a, facilityWide(a) && a.capabilities().contains("lab:specimen") ? "lab:specimen" : "lab:order");
  if (reasonCode == null || !REASON.matcher(reasonCode).matches()) throw new Refused("invalid_reason");
  String n = note == null || note.isBlank() ? null : note.strip();
  if (n != null && (n.length() < 3 || n.length() > 300)) throw new Refused("invalid_note");
  String d = digest("lab.specimen.close", specimenId.toString(), reasonCode, String.valueOf(n));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.specimen.close", d);
   if (done != null) return new Result(done, true);
   UUID patient = one(c, "SELECT patient_id FROM lab_specimens WHERE specimen_id = ?", r -> r.getObject(1, UUID.class), specimenId);
   if (patient == null) throw new Refused("not_found");
   requireScope(a, patient);
   // The row lock first, as the collection takes it: only one of the two can win.
   Object[] s = one(c, "SELECT version, order_id, specimen_type_code FROM lab_specimens WHERE specimen_id = ? AND status = 'AWAITING_COLLECTION' FOR UPDATE",
    r -> new Object[]{r.getInt(1), r.getObject(2, UUID.class), r.getString(3)}, specimenId);
   if (s == null) throw new Refused("specimen_state");
   expectVersion(expectedVersion, s[0]);
   UUID order = (UUID) s[1];
   lockPanel(c, a, order);
   Object[] o = one(c, "SELECT status, ordering_clinician_id FROM lab_orders WHERE order_id = ?", r -> new Object[]{r.getString(1), r.getObject(2, UUID.class)}, order);
   if (!Set.of("ACCEPTED", "COLLECTED", "RECOLLECT_REQUIRED").contains(o[0])) throw new Refused("order_state");
   // Every test of the order: whether this sample carries it, and how it was closed before.
   List<Object[]> tests = query(c, "SELECT i.test_code, cv.specimen_type_code = ?, x.closure_kind FROM lab_order_items i JOIN lab_config_versions cv ON cv.tenant_id=i.tenant_id AND cv.facility_id=i.facility_id AND cv.config_id=i.test_config_id "
     + "LEFT JOIN lab_test_closures x ON x.tenant_id=i.tenant_id AND x.facility_id=i.facility_id AND x.order_id=i.order_id AND x.test_code=i.test_code WHERE i.order_id = ? ORDER BY i.test_code",
    r -> new Object[]{r.getString(1), r.getBoolean(2), r.getString(3)}, s[2], order);
   List<String> close = tests.stream().filter(t -> (Boolean) t[1] && t[2] == null).map(t -> (String) t[0]).toList();
   if (close.isEmpty()) throw new Refused("specimen_closed");
   if (tests.stream().noneMatch(t -> !close.contains((String) t[0]) && !"SAMPLE_NOT_COMING".equals(t[2]))) throw new Refused("only_sample");
   for (String test : close)
    exec(c, "INSERT INTO lab_test_closures (tenant_id,facility_id,order_id,test_code,command_id,closure_kind,specimen_id,reason_code,note,closed_by,closed_at) VALUES (?,?,?,?,?,'SAMPLE_NOT_COMING',?,?,?,?,?)",
     a.tenantId(), a.facilityId(), order, test, command, specimenId, reasonCode, n, a.actorId(), now);
   recompute(c, k, a, order, command, now);
   k.outbox(c, a, "lab_specimen", specimenId, ((Integer) s[0]) + 1, "lab.specimen.closed", command, Map.of("specimenId", specimenId.toString(), "orderId", order.toString(), "reasonCode", reasonCode));
   var told = Map.of("orderId", order.toString(), "specimenId", specimenId.toString());
   var mine = new HashMap<>(told);
   mine.put("recipientId", o[1].toString());
   k.outbox(c, a, "lab_notice", UUID.randomUUID(), 1, "lab.notice.sample_closed", command, mine);
   LabFollowers.also(c, k, a, order, "lab.notice.sample_closed", command, told);
   k.audit(c, a, ref, command, "lab.specimen.close", "lab_specimen", specimenId, specimenId, d);
   return new Result(specimenId, false);
  });
 }

 // ---------------------------------------------------------------- order status derivation (shared with the result service)
 /**
  * The order status is DERIVED from its live specimens and results, never set by a caller: a rejected specimen not yet recollected -> RECOLLECT_REQUIRED;
  * otherwise the least advanced live specimen decides ACCEPTED / COLLECTED / RECEIVED; once all are RECEIVED, any result -> PROCESSED and every ordered test
  * having every required analyte verified under its pinned TEST revision with nothing left ENTERED -> VERIFIED.
  * The database trigger allows only the legal transitions in any case.
  */
 static void lockPanel(Connection c, TrustedAccessContext a, UUID orderId) throws SQLException {
  one(c, "SELECT pg_advisory_xact_lock(hashtextextended(tenant_id::text || facility_id::text || order_id::text, 143)) " +
   "FROM lab_orders WHERE tenant_id=? AND facility_id=? AND order_id=?", r -> true, a.tenantId(), a.facilityId(), orderId);
 }

 /** Under the lock of the order. It walks through every step on the way to the new status, because each step has its own event. */
 static void recompute(Connection c, LabKernel k, TrustedAccessContext a, UUID orderId, UUID correlation, Instant now) throws SQLException {
  lockPanel(c, a, orderId);
  Object[] o = one(c, "SELECT status, version FROM lab_orders WHERE order_id = ?", r -> new Object[]{r.getString(1), r.getInt(2)}, orderId);
  String cur = (String) o[0];
  int version = (Integer) o[1];
  if (Set.of("REQUESTED", "CANCELLED", "VERIFIED").contains(cur)) return;
  List<Object[]> live = query(c, "SELECT status, replaces_specimen_id FROM lab_specimens WHERE order_id = ? AND status <> 'REJECTED' "
   // A sample whose tests are all closed holds nothing any more.
   + "AND NOT (EXISTS (SELECT 1 FROM lab_test_closures x WHERE x.tenant_id=lab_specimens.tenant_id AND x.facility_id=lab_specimens.facility_id AND x.order_id=lab_specimens.order_id) "
   + "AND NOT EXISTS (SELECT 1 FROM lab_order_items i JOIN lab_config_versions cv ON cv.tenant_id=i.tenant_id AND cv.facility_id=i.facility_id AND cv.config_id=i.test_config_id "
   + "WHERE i.tenant_id=lab_specimens.tenant_id AND i.facility_id=lab_specimens.facility_id AND i.order_id=lab_specimens.order_id AND cv.specimen_type_code=lab_specimens.specimen_type_code "
   + "AND NOT EXISTS (SELECT 1 FROM lab_test_closures x WHERE x.tenant_id=i.tenant_id AND x.facility_id=i.facility_id AND x.order_id=i.order_id AND x.test_code=i.test_code)))",
   r -> new Object[]{r.getString(1), r.getObject(2)}, orderId);
  boolean complete = Boolean.TRUE.equals(one(c, "SELECT lab_panel_complete(?,?,?)", r -> r.getBoolean(1), a.tenantId(), a.facilityId(), orderId));
  if (live.isEmpty() && !complete) return;
  String target;
  boolean recollect = live.stream().anyMatch(s -> "AWAITING_COLLECTION".equals(s[0]) && s[1] != null);
  if (recollect) target = "RECOLLECT_REQUIRED";
  else if (live.stream().anyMatch(s -> "AWAITING_COLLECTION".equals(s[0]))) target = "ACCEPTED";
  else if (live.stream().anyMatch(s -> "COLLECTED".equals(s[0]))) target = "COLLECTED";
  else {
   target = "RECEIVED";
   if (one(c, "SELECT 1 FROM lab_results WHERE order_id=? AND status IN ('ENTERED','VERIFIED','AMENDED') LIMIT 1", r -> 1, orderId) != null)
    target = "PROCESSED";
   if (complete) target = "VERIFIED";
  }
  if (target.equals(cur)) return;
  if (cur.equals("PROCESSED") && target.equals("RECEIVED")) return;
  // an order with several specimen types can already hold results when its last specimen arrives: walk every legal step instead of jumping over one,
  // also from ACCEPTED or RECOLLECT_REQUIRED (index -1), when the sample that was still awaited is closed
  List<String> path = List.of("COLLECTED", "RECEIVED", "PROCESSED", "VERIFIED");
  for (int i = path.indexOf(cur); i + 1 < path.indexOf(target); i++) { version = step(c, k, a, orderId, cur, path.get(i + 1), version, correlation); cur = path.get(i + 1); }
  step(c, k, a, orderId, cur, target, version, correlation);
 }
 /** After a validation, under the lock of the order: a sample that is done in an order that is not. */
 static void tellSample(Connection c, LabKernel k, TrustedAccessContext a, UUID orderId, UUID resultId, UUID correlation) throws SQLException {
  UUID[] o = one(c, "SELECT o.patient_id, o.ordering_clinician_id, r.specimen_id FROM lab_orders o JOIN lab_results r ON r.tenant_id=o.tenant_id AND r.facility_id=o.facility_id AND r.order_id=o.order_id WHERE o.order_id = ? AND r.result_id = ? AND o.status <> 'VERIFIED'",
   r -> new UUID[]{r.getObject(1, UUID.class), r.getObject(2, UUID.class), r.getObject(3, UUID.class)}, orderId, resultId);
  if (o != null && o[2] != null) LabReadyNotices.sampleValidated(c, k, a, orderId, o[2], o[0], o[1], correlation);
 }
 /** One step of the status. It fails when another transaction was faster. */
 private static int step(Connection c, LabKernel k, TrustedAccessContext a, UUID orderId, String from, String to, int version, UUID correlation) throws SQLException {
  if (exec(c, "UPDATE lab_orders SET status=?, version=version+1 WHERE order_id=? AND status=?", to, orderId, from) != 1) throw new Refused("order_state");
  String event = switch (to) {
   case "RECOLLECT_REQUIRED" -> "lab.order.recollect_required";
   case "PROCESSED" -> "lab.order.processed";
   case "VERIFIED" -> "lab.order.verified";
   default -> null;
  };
  if (event != null) k.outbox(c, a, "lab_order", orderId, version + 1L, event, correlation, Map.of("orderId", orderId.toString()));
  // The whole order is validated: it is in the doctor's lists from now on, so the doctor (and the ward of a patient in a bed) is told now.
  // An order that ends with outside answers or closed tests only has its own notice for each of them.
  if ("VERIFIED".equals(to) && one(c, "SELECT 1 FROM lab_results WHERE order_id = ? AND status = 'VERIFIED' LIMIT 1", r -> 1, orderId) != null) {
   UUID[] who = one(c, "SELECT patient_id, ordering_clinician_id FROM lab_orders WHERE order_id = ?", r -> new UUID[]{r.getObject(1, UUID.class), r.getObject(2, UUID.class)}, orderId);
   LabReadyNotices.validated(c, k, a, orderId, who[0], who[1], correlation);
  }
  return version + 1;
 }

 // ---------------------------------------------------------------- read models
 private static final String LAST_CALL = "(SELECT %s FROM lab_patient_calls pc WHERE pc.tenant_id=lab_orders.tenant_id AND pc.facility_id=lab_orders.facility_id AND pc.order_id=lab_orders.order_id ORDER BY pc.called_at DESC, pc.call_id DESC LIMIT 1)";
 // The laboratory's return of the order to its doctor (V860): one row at most per order, so all three are null for an ordinary cancellation.
 private static final String RETURN = "(SELECT %s FROM lab_order_returns rt WHERE rt.tenant_id=lab_orders.tenant_id AND rt.facility_id=lab_orders.facility_id AND rt.order_id=lab_orders.order_id)";
 // The latest patient call: when, its outcome and the caller as the registered practitioner name of this facility (never the staff id).
 private static final String ORDER_COLS = "order_id,patient_id,encounter_id,ordering_clinician_id,priority,indication,collection_constraints,status,version,requested_at,accepted_at,"
  + LAST_CALL.formatted("pc.called_at") + "," + LAST_CALL.formatted("pc.outcome") + ","
  + LAST_CALL.formatted("(SELECT pr.display_name FROM practitioner_registry pr WHERE pr.tenant_id = pc.tenant_id AND pr.facility_id = pc.facility_id AND pr.practitioner_id = pc.called_by)") + ",requesting_unit,"
  + RETURN.formatted("rt.reason_code") + "," + RETURN.formatted("rt.note") + "," + RETURN.formatted("rt.returned_at") + ",outside_doctor_name,outside_doctor_phone";
 private static final LabKernel.RowMap<Map<String, Object>> ORDER_ROW = LabRows.map("orderId", "patientId", "encounterId", "orderingClinicianId", "priority", "indication", "collectionConstraints", "status", "version", "requestedAt", "acceptedAt", "lastCalledAt", "lastCallOutcome", "lastCalledByName", "requestingUnit", "returnReasonCode", "returnNote", "returnedAt", "outsideDoctorName", "outsideDoctorPhone");
 private static final LabKernel.RowMap<Map<String, Object>> ORDER_LIST_ROW = LabRows.map("orderId", "patientId", "encounterId", "orderingClinicianId", "priority", "indication", "collectionConstraints", "status", "version", "requestedAt", "acceptedAt", "lastCalledAt", "lastCallOutcome", "lastCalledByName", "requestingUnit", "returnReasonCode", "returnNote", "returnedAt", "outsideDoctorName", "outsideDoctorPhone", "testCodes", "releasedAt",
  "testNames", "specimenTypeCodes", "accessionNos", "mainResultTestCode", "mainResultAnalyteCode", "mainResultValueKind", "mainResultValueNumeric", "mainResultValueText", "mainResultUnit", "mainResultInterpretation", "mainResultStatus", "latestReportId", "reportAcknowledged", "orderedByMe", "newestUnreported", "firstReceivedAt");
 /** Most rows one order list answers; the answer always carries the full count beside them (listOrdersPage), so a shorter list is never silent. */
 private static final int LIST_ROWS = 500;
 /** One patient's list is the patient's chart: the orders of a record merged into it are in it (REG-01), each with the patient it was filed under. */
 private static String listFilter(TrustedAccessContext a, UUID patientId) {
  return " WHERE (?::text IS NULL OR status = ? OR (?::text = 'WITH_RESULTS' AND (status = 'VERIFIED' OR (status NOT IN ('REQUESTED','CANCELLED') AND ("
   + "EXISTS (SELECT 1 FROM lab_results x WHERE x.tenant_id=lab_orders.tenant_id AND x.facility_id=lab_orders.facility_id AND x.order_id=lab_orders.order_id AND x.status='VERIFIED') "
   + "OR EXISTS (SELECT 1 FROM lab_sendouts x WHERE x.tenant_id=lab_orders.tenant_id AND x.facility_id=lab_orders.facility_id AND x.order_id=lab_orders.order_id AND x.status='REVIEWED'))))))" + (patientId == null ? "" : " AND " + ChartRecords.belongs("lab_orders", "lab_orders.order_id::text", "lab_orders.patient_id"))
   + " AND (? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("lab_orders.patient_id",a.permittedPatientIds())+" OR ordering_clinician_id = ?)";
 }
 /** The binds of {@link #listFilter}. Who may read the patient may read that whole chart; everyone else keeps the orders of their own patients and their own requests. */
 private static List<Object> listBinds(Connection c, TrustedAccessContext a, String status, UUID patientId) throws SQLException {
  List<Object> b = new ArrayList<>(Arrays.asList(status, status, status));
  if (patientId != null) b.addAll(Collections.nCopies(ChartRecords.BINDS, patientId));
  b.addAll(Arrays.asList(facilityWide(a) || patientId != null && a.permittedPatientIds().contains(patientId), org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds()), a.actorId()));
  return b;
 }

 /** Registered names of staff by id (text keys, as the read models carry them). A person who is not in the register has no entry. */
 static Map<String, String> staffNames(Connection c, java.util.Collection<UUID> ids) throws SQLException {
  Map<String, String> out = new HashMap<>();
  if (!ids.isEmpty())
   for (String[] row : query(c, "SELECT practitioner_id::text, display_name FROM practitioner_registry WHERE practitioner_id = ANY(?)", r -> new String[]{r.getString(1), r.getString(2)},
    c.createArrayOf("uuid", new HashSet<>(ids).toArray()))) out.put(row[0], row[1]);
  return out;
 }
 /** Adds a name beside each staff id of the rows: pairs of (id member, name member). An unknown id gives a null name, never a guess. */
 static void putStaffNames(Connection c, List<Map<String, Object>> rows, String... idThenName) throws SQLException {
  Set<UUID> ids = new HashSet<>();
  for (var row : rows) for (int i = 0; i < idThenName.length; i += 2) if (row.get(idThenName[i]) != null) ids.add(UUID.fromString(String.valueOf(row.get(idThenName[i]))));
  var names = staffNames(c, ids);
  for (var row : rows) for (int i = 0; i < idThenName.length; i += 2) row.put(idThenName[i + 1], row.get(idThenName[i]) == null ? null : names.get(String.valueOf(row.get(idThenName[i]))));
 }
 /** Adds the hospital patient number to rows that name a patient: one read for the whole list. */
 static void putRecordNumbers(Connection c, List<Map<String, Object>> rows) throws SQLException {
  Map<Map<String, Object>, UUID> of = new IdentityHashMap<>();
  for (var row : rows) if (row.get("patientId") != null) of.put(row, UUID.fromString(String.valueOf(row.get("patientId"))));
  var numbers = org.medicuria.registration.api.PatientRecordNumbers.of(c, of.values());
  for (var row : rows) row.put("patientRecordNumber", of.get(row) == null ? null : numbers.get(of.get(row)));
 }
 private static final LabKernel.RowMap<Map<String, Object>> SPECIMEN_ROW = LabRows.map("specimenId", "orderId", "patientId", "accessionNo", "specimenTypeCode", "replacesSpecimenId", "status", "version", "containerCode", "collectedAt", "receivedAt", "rejectedAt", "rejectReasonCode", "identifiersVerified", "collectedByName", "collectedByMe");
 private static final String SPECIMEN_COLS = "specimen_id,order_id,patient_id,accession_no,specimen_type_code,replaces_specimen_id,status,version,container_code,collected_at,received_at,rejected_at,reject_reason_code,identifiers_verified,"
  // The collector as the registered practitioner name of this facility (M05 registry, same runtime scope); null when not collected or not registered, never the staff id.
  + "(SELECT pr.display_name FROM practitioner_registry pr WHERE pr.tenant_id = lab_specimens.tenant_id AND pr.facility_id = lab_specimens.facility_id AND pr.practitioner_id = lab_specimens.collected_by) AS collected_by_name";

 public List<Map<String, Object>> listOrders(TrustedAccessContext a, String status, UUID patientId) {
  k.guard(a, "lab:read");
  if (status != null && !STATUSES.contains(status) && !WITH_RESULTS.equals(status)) throw new Refused("invalid_filter");
  return k.tx(c -> orderRows(c, a, status, patientId));
 }
 /** The same list with the number of orders that match ({@code total}), which is larger than the rows when the list was cut at its limit. */
 public Map<String, Object> listOrdersPage(TrustedAccessContext a, String status, UUID patientId) {
  k.guard(a, "lab:read");
  if (status != null && !STATUSES.contains(status) && !WITH_RESULTS.equals(status)) throw new Refused("invalid_filter");
  return k.tx(c -> {
   var rows = orderRows(c, a, status, patientId);
   Object total = rows.size() < LIST_ROWS ? (Object) rows.size() : one(c, "SELECT count(*) FROM lab_orders" + listFilter(a, patientId), r -> r.getLong(1),
    listBinds(c, a, status, patientId).toArray());
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("orders", rows);
   out.put("total", total);
   return out;
  });
 }
 /**
  * The rows of the lists. Beside the order: the hospital's own test names in the order of testCodes, the sample types the tests need, the sample numbers issued,
  * and one main result (the most serious current value) with its state, so a list never shows an unverified value as a final one.
  */
 private static List<Map<String, Object>> orderRows(Connection c, TrustedAccessContext a, String status, UUID patientId) throws SQLException {
   List<Object> binds = new ArrayList<>(List.of(a.actorId()));
   binds.addAll(listBinds(c, a, status, patientId));
   // Finished orders grow without end: what this doctor asked for and has not confirmed comes first, so that the limit never cuts an unread result.
   boolean unreadFirst = "VERIFIED".equals(status) || WITH_RESULTS.equals(status);
   if (unreadFirst) binds.add(a.actorId());
   var rows = query(c, "SELECT " + ORDER_COLS + ",ARRAY(SELECT i.test_code FROM lab_order_items i WHERE i.tenant_id=lab_orders.tenant_id AND i.facility_id=lab_orders.facility_id AND i.order_id=lab_orders.order_id ORDER BY i.test_code),"
     // When the first report of the order was released (null when none): the drawn Released tile and chips.
     + "(SELECT min(rp.released_at) FROM lab_reports rp WHERE rp.tenant_id=lab_orders.tenant_id AND rp.facility_id=lab_orders.facility_id AND rp.order_id=lab_orders.order_id),"
     + "ARRAY(SELECT coalesce(cv.display, i.test_code) FROM lab_order_items i JOIN lab_config_versions cv ON cv.tenant_id=i.tenant_id AND cv.facility_id=i.facility_id AND cv.config_id=i.test_config_id WHERE i.tenant_id=lab_orders.tenant_id AND i.facility_id=lab_orders.facility_id AND i.order_id=lab_orders.order_id ORDER BY i.test_code),"
     + "ARRAY(SELECT DISTINCT cv.specimen_type_code FROM lab_order_items i JOIN lab_config_versions cv ON cv.tenant_id=i.tenant_id AND cv.facility_id=i.facility_id AND cv.config_id=i.test_config_id WHERE i.tenant_id=lab_orders.tenant_id AND i.facility_id=lab_orders.facility_id AND i.order_id=lab_orders.order_id AND cv.specimen_type_code IS NOT NULL ORDER BY cv.specimen_type_code),"
     + "ARRAY(SELECT sp.accession_no FROM lab_specimens sp WHERE sp.tenant_id=lab_orders.tenant_id AND sp.facility_id=lab_orders.facility_id AND sp.order_id=lab_orders.order_id AND sp.status<>'REJECTED' ORDER BY sp.created_at, sp.specimen_id),"
     + "mr.main_test,mr.main_analyte,mr.main_kind,mr.main_numeric,mr.main_text,mr.main_unit,mr.main_flag,mr.main_state,(SELECT rp.report_id FROM lab_reports rp WHERE rp.tenant_id=lab_orders.tenant_id AND rp.facility_id=lab_orders.facility_id AND rp.order_id=lab_orders.order_id ORDER BY rp.report_version DESC LIMIT 1),"
     // Whether somebody confirmed reading the latest report: a colleague's list may then drop it; the doctor who asked keeps it until they read it.
     + "EXISTS (SELECT 1 FROM lab_report_acknowledgements k WHERE k.tenant_id=lab_orders.tenant_id AND k.facility_id=lab_orders.facility_id AND k.report_id=(SELECT rp.report_id FROM lab_reports rp WHERE rp.tenant_id=lab_orders.tenant_id AND rp.facility_id=lab_orders.facility_id AND rp.order_id=lab_orders.order_id ORDER BY rp.report_version DESC LIMIT 1)),"
     + "ordering_clinician_id = ?,"
     // The newest result that the latest report does not carry: a verified value of an unfinished order or one added since, or an outside answer. Null when the
     // report has everything, and for a finished order without a report, which counts as one result until it is reported.
     + "(SELECT n.ref::text FROM (SELECT x.result_id AS ref, x.verified_at AS at FROM lab_results x WHERE x.tenant_id=lab_orders.tenant_id AND x.facility_id=lab_orders.facility_id AND x.order_id=lab_orders.order_id AND x.status='VERIFIED' "
     + "AND (lab_orders.status<>'VERIFIED' OR EXISTS (SELECT 1 FROM lab_reports p WHERE p.tenant_id=x.tenant_id AND p.facility_id=x.facility_id AND p.order_id=x.order_id)) "
     + "AND NOT EXISTS (SELECT 1 FROM lab_report_results rr WHERE rr.tenant_id=x.tenant_id AND rr.facility_id=x.facility_id AND rr.result_id=x.result_id) "
     + "UNION ALL SELECT x.sendout_id, e.performed_at FROM lab_sendouts x JOIN lab_sendout_events e ON e.tenant_id=x.tenant_id AND e.facility_id=x.facility_id AND e.sendout_id=x.sendout_id AND e.event_kind='REVIEWED' "
     + "WHERE x.tenant_id=lab_orders.tenant_id AND x.facility_id=lab_orders.facility_id AND x.order_id=lab_orders.order_id AND x.status='REVIEWED' AND NOT EXISTS (SELECT 1 FROM lab_reports p WHERE p.tenant_id=x.tenant_id AND p.facility_id=x.facility_id AND p.order_id=x.order_id AND p.released_at>=e.performed_at)"
     + ") n ORDER BY n.at DESC, n.ref LIMIT 1),"
     // When the laboratory received the first sample that was not refused (null when none): the daily register by day of reception.
     + "(SELECT min(sp.received_at) FROM lab_specimens sp WHERE sp.tenant_id=lab_orders.tenant_id AND sp.facility_id=lab_orders.facility_id AND sp.order_id=lab_orders.order_id AND sp.status<>'REJECTED') FROM lab_orders "
     + "LEFT JOIN LATERAL (SELECT r.test_code AS main_test,r.analyte_code AS main_analyte,r.value_kind AS main_kind,r.value_numeric AS main_numeric,r.value_text AS main_text,r.unit AS main_unit,r.interpretation AS main_flag,r.status AS main_state "
     + "FROM lab_results r WHERE r.tenant_id=lab_orders.tenant_id AND r.facility_id=lab_orders.facility_id AND r.order_id=lab_orders.order_id AND r.status IN ('ENTERED','VERIFIED') AND r.value_kind<>'NOT_PERFORMED' "
     + "ORDER BY (CASE WHEN r.interpretation LIKE 'CRITICAL%' THEN 0 WHEN r.interpretation='OUTSIDE_REFERENCE' THEN 1 ELSE 2 END), (r.status='ENTERED'), r.test_code, r.analyte_code, r.result_id LIMIT 1) mr ON true"
     + listFilter(a, patientId) + " ORDER BY " + (unreadFirst ? "(ordering_clinician_id = ? AND NOT EXISTS (SELECT 1 FROM lab_report_acknowledgements k WHERE k.tenant_id=lab_orders.tenant_id AND k.facility_id=lab_orders.facility_id "
      + "AND k.report_id=(SELECT rp.report_id FROM lab_reports rp WHERE rp.tenant_id=lab_orders.tenant_id AND rp.facility_id=lab_orders.facility_id AND rp.order_id=lab_orders.order_id ORDER BY rp.report_version DESC LIMIT 1))) DESC, " : "")
     + "requested_at DESC, order_id LIMIT " + LIST_ROWS, ORDER_LIST_ROW, binds.toArray());
   putRecordNumbers(c, rows);
   for (var row : rows) {
    // patientId is the record an order was filed under; the chart it was asked for may be the record that one was merged into.
    if (patientId != null) row.put("chartPatientId", patientId.toString());
    // A value no range was set up for says so, as on the results themselves.
    if (row.get("mainResultStatus") != null && row.get("mainResultInterpretation") == null) row.put("mainResultInterpretation", "NOT_EVALUATED");
   }
   // One patient's orders carry the main result of each: that is a read of the patient's results.
   if (patientId != null && rows.stream().anyMatch(r -> r.get("mainResultStatus") != null)) org.medicuria.persistence.RecordReadAudit.write(c, a, patientId, "lab_result:read");
   return rows;
 }

 /** Adds the payment facts of V1249 to orders whose sample is still awaited, for the people who take samples and for the doctor on their own orders. Billing is asked once for the whole list. */
 public void putPayment(TrustedAccessContext a, List<Map<String, Object>> orders) {
  boolean desk = a.capabilities().contains("lab:specimen");
  var waiting = orders.stream().filter(o -> (desk || a.actorId().toString().equals(String.valueOf(o.get("orderingClinicianId")))) && Set.of("REQUESTED", "ACCEPTED", "RECOLLECT_REQUIRED").contains(String.valueOf(o.get("status")))).toList();
  if (waiting.isEmpty()) return;
  Map<UUID, List<UUID>> items = new HashMap<>();
  Set<UUID> patients = new HashSet<>(), later = new HashSet<>();
  waiting.forEach(o -> { items.put(UUID.fromString(String.valueOf(o.get("orderId"))), new ArrayList<>()); patients.add(UUID.fromString(String.valueOf(o.get("patientId")))); });
  boolean asked = k.tx(c -> {
   query(c, "SELECT order_id, item_id FROM lab_order_items WHERE order_id = ANY(?)", r -> items.get(r.getObject(1, UUID.class)).add(r.getObject(2, UUID.class)), c.createArrayOf("uuid", items.keySet().toArray()));
   later.addAll(ServicePayment.paysLater(c, a, patients));
   return WorkflowRules.on(c, a, WorkflowRule.LAB_PAYMENT_BEFORE_COLLECTION);
  });
  var answer = billing.read(a, ServicePayment.LAB, items.values().stream().flatMap(List::stream).toList(), patients);
  for (var o : waiting) {
   UUID patient = UUID.fromString(String.valueOf(o.get("patientId")));
   ServicePayment.tag(o, asked, o.get("outsideDoctorName") == null && ServicePayment.urgent(String.valueOf(o.get("priority"))) || later.contains(patient), answer, patient, items.get(UUID.fromString(String.valueOf(o.get("orderId")))));
  }
 }

 /** Outside laboratory results reviewed and attached to an order (V620), as their report has them. Whoever shows them writes the read of the patient's results. */
 static List<Map<String, Object>> outsideResults(Connection c, UUID orderId) throws SQLException {
  return query(c, "SELECT s.sendout_id, s.sendout_no, s.test_text, l.name, res.result_text, res.their_report_no, rev.note, rev.performed_at FROM lab_sendouts s "
    + "JOIN lab_outside_laboratories l ON l.tenant_id=s.tenant_id AND l.facility_id=s.facility_id AND l.outside_lab_id=s.outside_lab_id "
    + "JOIN lab_sendout_events res ON res.tenant_id=s.tenant_id AND res.facility_id=s.facility_id AND res.sendout_id=s.sendout_id AND res.event_kind='RESULT_RECEIVED' "
    // The last answer only: an earlier one may have been returned because it did not match.
    + "AND NOT EXISTS (SELECT 1 FROM lab_sendout_events nx WHERE nx.tenant_id=res.tenant_id AND nx.facility_id=res.facility_id AND nx.sendout_id=res.sendout_id AND nx.event_kind='RESULT_RECEIVED' AND nx.performed_at>res.performed_at) "
    + "JOIN lab_sendout_events rev ON rev.tenant_id=s.tenant_id AND rev.facility_id=s.facility_id AND rev.sendout_id=s.sendout_id AND rev.event_kind='REVIEWED' "
    + "WHERE s.order_id = ? AND s.status = 'REVIEWED' ORDER BY rev.performed_at, s.sendout_no",
   LabRows.map("sendoutId", "sendoutNo", "testText", "outsideLabName", "resultText", "theirReportNo", "comment", "reviewedAt"), orderId);
 }

 /** One order with its tests, samples and results. Needs lab:read, and the caller ordered it or has the patient in scope; otherwise "not found". */
 public Map<String, Object> orderDetail(TrustedAccessContext a, UUID orderId) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   Map<String, Object> o = one(c, "SELECT " + ORDER_COLS + " FROM lab_orders WHERE order_id = ?", ORDER_ROW, orderId);
   if (o == null || !(a.actorId().toString().equals(String.valueOf(o.get("orderingClinicianId"))) || inScope(a, UUID.fromString((String) o.get("patientId"))))) throw new Refused("not_found");
   o.put("tests", query(c, "SELECT test_code FROM lab_order_items WHERE order_id = ? ORDER BY test_code", r -> r.getString(1), orderId));
   // The ids billing keeps against each ordered test: the Accept panel asks billing for the payment state of these, and nothing else.
   o.put("itemIds", query(c, "SELECT item_id::text FROM lab_order_items WHERE order_id = ? ORDER BY test_code, item_id", r -> r.getString(1), orderId));
   // Outside laboratory results reviewed and attached to this order (V620): the text exactly as their report has it, never a measured analyte of ours.
   o.put("outsideResults", outsideResults(c, orderId));
   // The outside laboratory's answer is a result of the patient: showing it is a read.
   if (!((List<?>) o.get("outsideResults")).isEmpty()) org.medicuria.persistence.RecordReadAudit.write(c, a, UUID.fromString((String) o.get("patientId")), "lab_result:read");
   o.put("panels", query(c, "SELECT i.test_code,c.version,c.required_analytes,CASE WHEN c.required_analytes IS NOT NULL THEN ARRAY(SELECT a FROM unnest(c.required_analytes) a " +
    "WHERE NOT EXISTS(SELECT FROM lab_results r WHERE (r.tenant_id,r.facility_id,r.order_id,r.test_code,r.analyte_code)=" +
    "(i.tenant_id,i.facility_id,i.order_id,i.test_code,a) AND r.status='VERIFIED') ORDER BY a) END " +
    "FROM lab_order_items i JOIN lab_config_versions c ON (c.tenant_id,c.facility_id,c.config_id)=(i.tenant_id,i.facility_id,i.test_config_id) " +
    "WHERE i.order_id=? ORDER BY i.test_code", LabRows.map("testCode","version","requiredAnalytes","missingAnalytes"), orderId));
   // The rule stamped on this order by the database (V1213): may lines stay empty when each test has a verified line. The page then says "Not reported".
   o.put("emptyLinesAllowed", one(c, "SELECT empty_lines_allowed FROM lab_orders WHERE order_id = ?", r -> r.getBoolean(1), orderId));
   // V1510: the tests nobody waits for any more, and whether what is verified may go out now although another sample is missing.
   o.put("closedTests", query(c, "SELECT x.test_code, x.closure_kind, x.specimen_id, x.sendout_id, x.reason_code, x.note, x.closed_at, (SELECT pr.display_name FROM practitioner_registry pr WHERE pr.tenant_id=x.tenant_id AND pr.facility_id=x.facility_id AND pr.practitioner_id=x.closed_by) "
     + "FROM lab_test_closures x WHERE x.order_id = ? ORDER BY x.test_code", LabRows.map("testCode", "closureKind", "specimenId", "sendoutId", "reasonCode", "note", "closedAt", "closedByName"), orderId));
   o.put("reportable", LabReportService.reportable(c, a, orderId, false));
   // Whether this reader may receive a sample they collected (V1221), so the page offers the step or says that a second person is needed.
   o.put("mayReceiveOwn", mayReceiveOwn(c, a));
   // collectedByMe: whether the reader collected it, so the page can say a second person must receive it (self_receipt_refused) without exposing the staff id.
   o.put("specimens", query(c, "SELECT " + SPECIMEN_COLS + ",COALESCE(collected_by = ?::uuid, false) FROM lab_specimens WHERE order_id = ? ORDER BY created_at, specimen_id", SPECIMEN_ROW, a.actorId(), orderId));
   return o;
  });
 }

 /** Bench worklist (S05): every RECEIVED specimen of an unfinished order, also while another specimen of that order is still awaited. No analyzer binding here (M36 is separate). */
 public List<Map<String, Object>> worklist(TrustedAccessContext a) {
  k.guard(a, "lab:read");
  return k.tx(c -> { var rows = query(c, "SELECT sp.specimen_id, sp.order_id, sp.accession_no, sp.specimen_type_code, sp.received_at, o.priority, o.status, "
    + "(SELECT count(*) FROM lab_results r WHERE r.specimen_id = sp.specimen_id AND r.status = 'ENTERED'), "
    + "(SELECT count(*) FROM lab_results r WHERE r.specimen_id = sp.specimen_id AND r.status = 'VERIFIED'), sp.patient_id, "
    + "ARRAY(SELECT i.test_code FROM lab_order_items i WHERE i.tenant_id=o.tenant_id AND i.facility_id=o.facility_id AND i.order_id=o.order_id ORDER BY i.test_code), "
    + "ARRAY(SELECT coalesce(cv.display, i.test_code) FROM lab_order_items i JOIN lab_config_versions cv ON cv.tenant_id=i.tenant_id AND cv.facility_id=i.facility_id AND cv.config_id=i.test_config_id WHERE i.tenant_id=o.tenant_id AND i.facility_id=o.facility_id AND i.order_id=o.order_id ORDER BY i.test_code) "
    + ", o.requested_at FROM lab_specimens sp JOIN lab_orders o ON o.tenant_id=sp.tenant_id AND o.facility_id=sp.facility_id AND o.order_id=sp.order_id AND o.patient_id=sp.patient_id "
    + "WHERE sp.status = 'RECEIVED' AND o.status NOT IN ('VERIFIED','CANCELLED') AND (? OR "+org.medicuria.registration.api.PatientScopeSql.permitted("sp.patient_id",a.permittedPatientIds())+") "
    + "ORDER BY sp.received_at, sp.specimen_id LIMIT 500",
    LabRows.map("specimenId", "orderId", "accessionNo", "specimenTypeCode", "receivedAt", "priority", "orderStatus", "enteredResults", "verifiedResults", "patientId", "testCodes", "testNames", "requestedAt"),
    facilityWide(a), org.medicuria.registration.api.PatientScopeSql.listed(c,a.permittedPatientIds()));
   putRecordNumbers(c, rows);
   return rows; });
 }
}
