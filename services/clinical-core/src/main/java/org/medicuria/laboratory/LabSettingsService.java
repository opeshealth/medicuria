package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The hospital's own laboratory settings drawn on the laboratory Settings page that are a hospital choice and are enforced
 * by this service: the STAT turnaround target (minutes, displayed against STAT samples) and whether a failed quality
 * control stops result entry on that analyzer. Each change is a new versioned row carrying a reason code (V512); with no
 * row the registered industry defaults apply (60 minutes; stop ON - registers/facility-settings.d/lab-turnaround.json).
 * V1167 adds two more, both ON unless the hospital changes them, as drawn: an analyser result is accepted by one person and verified by another
 * (lab.analyserSecondPerson), and the laboratory may record a critical result read back by telephone (lab.criticalPhoneAcknowledgement). The
 * database guards read the same row. V1178 adds the other choices of the drawing (registers/facility-settings.d/lab-department.json): who may validate and
 * release (enforced here and by the database), whether a retirement needs an approved proposal (enforced by both too), the urgent target, and what the
 * laboratory pages show. V1221 adds the two one-person choices (lab-one-person.json): receiving a sample one collected oneself, and the manager approving
 * their own proposal. V1246 adds lab.ownResultValidationAllowed (one person may validate the result they entered; OFF unless the hospital switches it on,
 * stamped by the database on the result and shown on the report) and lab.criticalEscalationMinutes (used while no escalation timer is active).
 */
public final class LabSettingsService {
 static final int DEFAULT_STAT_MINUTES = 60;
 static final boolean DEFAULT_QC_STOP = true;

 static final boolean DEFAULT_ANALYSER_SECOND_PERSON = true;
 static final boolean DEFAULT_PHONE_ACKNOWLEDGEMENT = true;
 /** m08.manager.mayValidate default (registers/facility-settings.d/lab-manager-validation.json): ON, as drawn. */
 static final boolean DEFAULT_MANAGER_MAY_VALIDATE = true;
 /** lab.emptyResultLinesAllowed default (registers/facility-settings.d/lab-empty-result-lines.json): ON. */
 static final boolean DEFAULT_EMPTY_LINES_ALLOWED = true;

 /** lab.samePersonMayReceive default (registers/facility-settings.d/lab-one-person.json): ON, the shortest path. */
 static final boolean DEFAULT_SAME_PERSON_MAY_RECEIVE = true;
 /** lab.managerMayApproveOwnProposal default (same file): ON, so a laboratory with one manager can set up its tests. */
 static final boolean DEFAULT_MANAGER_MAY_APPROVE_OWN = true;

 /** lab.paperRequestCallSecondPerson default (registers/facility-settings.d/lab-one-person.json): OFF, whoever is on duty may telephone the outside doctor. */
 static final boolean DEFAULT_PAPER_CALL_SECOND_PERSON = false;

 /** lab.ownResultValidationAllowed default (registers/facility-settings.d/lab-results-safety.json): OFF, another person validates. */
 static final boolean DEFAULT_OWN_RESULT_VALIDATION = false;

 /** Registered default of the urgent target; the hospital's own value replaces it. */
 static final int DEFAULT_URGENT_MINUTES = 120;
 static final String ALL_VERIFIERS = "SUPERVISOR_AND_TECHNICIANS", SUPERVISOR_ONLY = "SUPERVISOR_ONLY";
 /** Words that mark a stores item as the laboratory's until the hospital writes its own list (lab.reagentStoreCategories). */
 static final List<String> DEFAULT_STORE_CATEGORIES = List.of("LAB", "REAGENT", "ANALYS", "TEST KIT", "STRIP", "TUBE", "CULTURE");
 private static final java.util.regex.Pattern CATEGORY = java.util.regex.Pattern.compile("^[\\p{L}0-9][\\p{L}0-9 ._-]{0,39}$");

 /** V1178 choices. In a change, a null member means "not sent": the value in force is kept. */
 public record Department(String resultReleaseRoles, Boolean retireSecondPerson, Integer urgentTurnaroundMinutes, Boolean showSampleTypesTab, Boolean showEquipmentAdministration,
                          Boolean showControlRunTable, String settingsVisibleTo, String stockRequestsPage, List<String> reagentStoreCategories) {
  static final Department UNCHANGED = new Department(null, null, null, null, null, null, null, null, null);
  static final Department DEFAULTS = new Department(ALL_VERIFIERS, true, DEFAULT_URGENT_MINUTES, false, false, false, SUPERVISOR_ONLY, "SHARED", DEFAULT_STORE_CATEGORIES);
  private static <T> T keep(T sent, T inForce) { return sent == null ? inForce : sent; }
  Department over(Department cur) {
   return new Department(keep(resultReleaseRoles, cur.resultReleaseRoles), keep(retireSecondPerson, cur.retireSecondPerson), keep(urgentTurnaroundMinutes, cur.urgentTurnaroundMinutes),
    keep(showSampleTypesTab, cur.showSampleTypesTab), keep(showEquipmentAdministration, cur.showEquipmentAdministration), keep(showControlRunTable, cur.showControlRunTable),
    keep(settingsVisibleTo, cur.settingsVisibleTo), keep(stockRequestsPage, cur.stockRequestsPage), keep(reagentStoreCategories, cur.reagentStoreCategories));
  }
  void check() {
   if ((resultReleaseRoles != null && !Set.of(ALL_VERIFIERS, SUPERVISOR_ONLY).contains(resultReleaseRoles))
    || (urgentTurnaroundMinutes != null && (urgentTurnaroundMinutes < 1 || urgentTurnaroundMinutes > 10080))
    || (settingsVisibleTo != null && !Set.of(SUPERVISOR_ONLY, "ALL_LABORATORY").contains(settingsVisibleTo))
    || (stockRequestsPage != null && !Set.of("SHARED", "LABORATORY").contains(stockRequestsPage))
    || (reagentStoreCategories != null && (reagentStoreCategories.isEmpty() || reagentStoreCategories.size() > 40 || new HashSet<>(reagentStoreCategories).size() != reagentStoreCategories.size()
        || !reagentStoreCategories.stream().allMatch(w -> w != null && CATEGORY.matcher(w).matches())))) throw new Refused("invalid_settings");
  }
 }
 /** lab.criticalEscalationMinutes default (same register file): the starting value of the imaging alerts too. The hospital sets its own. */
 static final int DEFAULT_ESCALATION_MINUTES = 30;
 public record Current(int statTurnaroundMinutes, boolean qcStopOnFail, boolean analyserSecondPerson, boolean phoneAcknowledgement, Department department, int version) {}

 private final LabKernel k;
 public LabSettingsService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 /** The settings in force inside an open transaction: the latest hospital row, or the registered defaults before any change. */
 static Current current(Connection c) throws SQLException {
  Object[] row = one(c, "SELECT stat_turnaround_minutes, qc_stop_on_fail, analyser_second_person, phone_acknowledgement, version, "
    + "result_release_roles, retire_second_person, urgent_turnaround_minutes, show_sample_types_tab, show_equipment_administration, show_control_run_table, settings_visible_to, stock_requests_page, reagent_store_categories "
    + "FROM lab_settings_versions ORDER BY version DESC LIMIT 1",
   r -> new Object[]{r.getInt(1), r.getBoolean(2), r.getBoolean(3), r.getBoolean(4), r.getInt(5),
    new Department(r.getString(6), r.getBoolean(7), r.getInt(8), r.getBoolean(9), r.getBoolean(10), r.getBoolean(11), r.getString(12), r.getString(13),
     r.getArray(14) == null ? DEFAULT_STORE_CATEGORIES : List.of((String[]) r.getArray(14).getArray()))});
  return row == null ? new Current(DEFAULT_STAT_MINUTES, DEFAULT_QC_STOP, DEFAULT_ANALYSER_SECOND_PERSON, DEFAULT_PHONE_ACKNOWLEDGEMENT, Department.DEFAULTS, 0)
   : new Current((Integer) row[0], (Boolean) row[1], (Boolean) row[2], (Boolean) row[3], (Department) row[5], (Integer) row[4]);
 }

 /**
  * Who may validate and release (lab.resultReleaseRoles): with SUPERVISOR_ONLY the caller must also be the laboratory supervisor. Returns the flag to stamp on
  * the row; the V1178 triggers read the same setting. This only ever narrows: the capability, the qualified verifier and the second person still apply.
  */
 static boolean requireReleaseRole(Connection c, TrustedAccessContext a) throws SQLException {
  boolean supervisor = supervisor(a);
  // m08.manager.mayValidate (V1208, owner decision 21 December 2026): the laboratory manager job holds both laboratory settings roles (maker and
  // checker) besides technician and validator. When the hospital switches this off, that person may not validate or release, whatever rights they hold.
  if (isManager(a) && !managerMayValidate(c)) throw new Refused("manager_validation_off");
  if (!supervisor && SUPERVISOR_ONLY.equals(current(c).department().resultReleaseRoles())) throw new Refused("supervisor_required");
  return supervisor;
 }

 /** The laboratory manager job: the only job holding both the propose and the review right of laboratory settings (job-accounts.catalog). */
 static boolean isManager(TrustedAccessContext a) { return a.capabilities().contains("lab:config_propose") && a.capabilities().contains("lab:config_review"); }

 /** m08.manager.mayValidate in force: the latest hospital row, or the registered default ON (as drawn) before any change. */
 static boolean managerMayValidate(Connection c) throws SQLException {
  Boolean v = one(c, "SELECT manager_may_validate FROM lab_settings_versions ORDER BY version DESC LIMIT 1", r -> r.getBoolean(1));
  return v == null ? DEFAULT_MANAGER_MAY_VALIDATE : v;
 }

 /**
  * lab.emptyResultLinesAllowed in force (V1213): the latest hospital row, or the registered default ON. The database stamps it on each new order and reads
  * that stamp when it judges whether the order is complete, so this value is only shown and changed here.
  */
 static boolean emptyLinesAllowed(Connection c) throws SQLException {
  Boolean v = one(c, "SELECT empty_lines_allowed FROM lab_settings_versions ORDER BY version DESC LIMIT 1", r -> r.getBoolean(1));
  return v == null ? DEFAULT_EMPTY_LINES_ALLOWED : v;
 }

 /** lab.samePersonMayReceive in force (V1221): the latest hospital row, or the registered default ON. The database stamps and checks it on the receipt. */
 static boolean samePersonMayReceive(Connection c) throws SQLException {
  Boolean v = one(c, "SELECT same_person_receipt_allowed FROM lab_settings_versions ORDER BY version DESC LIMIT 1", r -> r.getBoolean(1));
  return v == null ? DEFAULT_SAME_PERSON_MAY_RECEIVE : v;
 }
 /** lab.managerMayApproveOwnProposal in force (V1221): the latest hospital row, or the registered default ON. The database stamps and checks it on the review. */
 static boolean managerMayApproveOwn(Connection c) throws SQLException {
  Boolean v = one(c, "SELECT self_review_allowed FROM lab_settings_versions ORDER BY version DESC LIMIT 1", r -> r.getBoolean(1));
  return v == null ? DEFAULT_MANAGER_MAY_APPROVE_OWN : v;
 }
 /** lab.paperRequestCallSecondPerson in force (V1252). The database stamps and checks it on the call and on the telephoned acknowledgement. */
 static boolean paperCallSecondPerson(Connection c) throws SQLException {
  Boolean v = one(c, "SELECT paper_call_second_person FROM lab_settings_versions ORDER BY version DESC LIMIT 1", r -> r.getBoolean(1));
  return v == null ? DEFAULT_PAPER_CALL_SECOND_PERSON : v;
 }
 /** lab.ownResultValidationAllowed in force (V1246). The database stamps and checks it on the validation; the qualification of the person still applies. */
 static boolean ownResultValidation(Connection c) throws SQLException {
  Boolean v = one(c, "SELECT own_result_validation_allowed FROM lab_settings_versions ORDER BY version DESC LIMIT 1", r -> r.getBoolean(1));
  return v == null ? DEFAULT_OWN_RESULT_VALIDATION : v;
 }
 /** lab.criticalEscalationMinutes in force (V1246): the hospital row, or the column's own default before any change. */
 static int criticalEscalationMinutes(Connection c) throws SQLException {
  Integer v = one(c, "SELECT critical_escalation_minutes FROM lab_settings_versions ORDER BY version DESC LIMIT 1", r -> r.getInt(1));
  return v == null ? DEFAULT_ESCALATION_MINUTES : v;
 }
 /** May this person approve what they proposed themselves: only the laboratory manager job, and only while the hospital allows it. */
 static boolean mayApproveOwn(Connection c, TrustedAccessContext a) throws SQLException { return isManager(a) && managerMayApproveOwn(c); }

 /** The settings of the laboratory now in force. Needs lab:read. */
 public Map<String, Object> view(TrustedAccessContext a) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   Current cur = current(c);
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("statTurnaroundMinutes", cur.statTurnaroundMinutes());
   out.put("qcStopOnFail", cur.qcStopOnFail());
   out.put("analyserSecondPerson", cur.analyserSecondPerson());
   out.put("phoneAcknowledgement", cur.phoneAcknowledgement());
   Department dep = cur.department();
   out.put("resultReleaseRoles", dep.resultReleaseRoles());
   out.put("retireSecondPerson", dep.retireSecondPerson());
   out.put("urgentTurnaroundMinutes", dep.urgentTurnaroundMinutes());
   out.put("showSampleTypesTab", dep.showSampleTypesTab());
   out.put("showEquipmentAdministration", dep.showEquipmentAdministration());
   out.put("showControlRunTable", dep.showControlRunTable());
   out.put("settingsVisibleTo", dep.settingsVisibleTo());
   out.put("stockRequestsPage", dep.stockRequestsPage());
   out.put("reagentStoreCategories", dep.reagentStoreCategories());
   // What the menu needs: whether this reader is the supervisor and so whether the laboratory settings are shown to them.
   out.put("managerMayValidate", managerMayValidate(c));
   out.put("emptyLinesAllowed", emptyLinesAllowed(c));
   out.put("samePersonMayReceive", samePersonMayReceive(c));
   out.put("managerMayApproveOwnProposal", managerMayApproveOwn(c));
   out.put("paperRequestCallSecondPerson", paperCallSecondPerson(c));
   out.put("ownResultValidationAllowed", ownResultValidation(c));
   out.put("criticalEscalationMinutes", criticalEscalationMinutes(c));
   out.put("readerIsSupervisor", supervisor(a));
   out.put("settingsShown", supervisor(a) || "ALL_LABORATORY".equals(dep.settingsVisibleTo()));
   out.put("version", cur.version());
   out.put("source", cur.version() == 0 ? "default" : "hospital");
   return out;
  });
 }

 public Result change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, null, null, reasonCode, expectedVersion, now);
 }
 public Result change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, analyserSecondPerson, phoneAcknowledgement, Department.UNCHANGED, reasonCode, expectedVersion, now);
 }
 /** A null switch means the caller did not send it: the value in force is kept, so an older form never resets a setting it does not show. */
 public Result change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, Department sent, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, analyserSecondPerson, phoneAcknowledgement, sent, null, reasonCode, expectedVersion, now);
 }
 /** As above, with m08.manager.mayValidate (V1208); null keeps the value in force. Same audited, versioned, reasoned write as every laboratory setting. */
 public Result change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, Department sent, Boolean managerMayValidate, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, analyserSecondPerson, phoneAcknowledgement, sent, managerMayValidate, null, reasonCode, expectedVersion, now);
 }
 /** As above, with lab.emptyResultLinesAllowed (V1213); null keeps the value in force. It applies to orders requested after the change. */
 public Result change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, Department sent, Boolean managerMayValidate, Boolean emptyLinesAllowed, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, analyserSecondPerson, phoneAcknowledgement, sent, managerMayValidate, emptyLinesAllowed, OnePerson.UNCHANGED, reasonCode, expectedVersion, now);
 }
 /** The one-person choices of V1221 and V1252. In a change, a null member means "not sent": the value in force is kept. */
 public record OnePerson(Boolean samePersonMayReceive, Boolean managerMayApproveOwnProposal, Boolean paperRequestCallSecondPerson) {
  static final OnePerson UNCHANGED = new OnePerson(null, null);
  public OnePerson(Boolean samePersonMayReceive, Boolean managerMayApproveOwnProposal) { this(samePersonMayReceive, managerMayApproveOwnProposal, null); }
 }
 /** The V1246 choices about results. In a change, a null member means "not sent": the value in force is kept. */
 public record ResultSafety(Boolean ownResultValidationAllowed, Integer criticalEscalationMinutes) {
  static final ResultSafety UNCHANGED = new ResultSafety(null, null);
 }
 /** As above, with the one-person choices (V1221). */
 public Result change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, Department sent, Boolean managerMayValidate, Boolean emptyLinesAllowed, OnePerson onePerson, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, analyserSecondPerson, phoneAcknowledgement, sent, managerMayValidate, emptyLinesAllowed, onePerson, ResultSafety.UNCHANGED, reasonCode, expectedVersion, now);
 }
 /** As above, with the choices about results (V1246). */
 public Result change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, Department sent, Boolean managerMayValidate, Boolean emptyLinesAllowed, OnePerson onePerson, ResultSafety safety, String reasonCode, int expectedVersion, Instant now) {
  String ref = k.guard(a, "lab:config_propose");
  sent.check();
  if (safety.criticalEscalationMinutes() != null && (safety.criticalEscalationMinutes() < 1 || safety.criticalEscalationMinutes() > 1440)) throw new Refused("invalid_settings");
  if (statMinutes < 1 || statMinutes > 1440 || reasonCode == null || !REASON.matcher(reasonCode).matches()) throw new Refused("invalid_settings");
  String d = digest("lab.settings.change", String.valueOf(statMinutes), String.valueOf(qcStop), reasonCode, String.valueOf(expectedVersion)
   + (analyserSecondPerson == null ? "" : "|analyserSecondPerson=" + analyserSecondPerson) + (phoneAcknowledgement == null ? "" : "|phoneAcknowledgement=" + phoneAcknowledgement)
   // Appended only when something of V1178 was sent, so the digest of an earlier request does not change.
   + (Department.UNCHANGED.equals(sent) ? "" : "|" + sent)
   // Appended only when sent, so the digest of an earlier request does not change.
   + (managerMayValidate == null ? "" : "|managerMayValidate=" + managerMayValidate)
   + (emptyLinesAllowed == null ? "" : "|emptyLinesAllowed=" + emptyLinesAllowed)
   + (OnePerson.UNCHANGED.equals(onePerson) ? "" : "|" + onePerson)
   + (ResultSafety.UNCHANGED.equals(safety) ? "" : "|" + safety));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.settings.change", d);
   if (done != null) return new Result(done, true);
   Current cur = current(c);
   if (expectedVersion != cur.version()) throw new Refused("stale_version");
   UUID id = UUID.randomUUID();
   Department dep = sent.over(cur.department());
   boolean mayValidate = managerMayValidate == null ? managerMayValidate(c) : managerMayValidate, emptyAllowed = emptyLinesAllowed == null ? emptyLinesAllowed(c) : emptyLinesAllowed;
   boolean ownReceipt = onePerson.samePersonMayReceive() == null ? samePersonMayReceive(c) : onePerson.samePersonMayReceive(),
    ownReview = onePerson.managerMayApproveOwnProposal() == null ? managerMayApproveOwn(c) : onePerson.managerMayApproveOwnProposal(),
    paperCall = onePerson.paperRequestCallSecondPerson() == null ? paperCallSecondPerson(c) : onePerson.paperRequestCallSecondPerson(),
    ownResult = safety.ownResultValidationAllowed() == null ? ownResultValidation(c) : safety.ownResultValidationAllowed();
   int escalation = safety.criticalEscalationMinutes() == null ? criticalEscalationMinutes(c) : safety.criticalEscalationMinutes();
   exec(c, "INSERT INTO lab_settings_versions (tenant_id,facility_id,settings_id,command_id,version,stat_turnaround_minutes,qc_stop_on_fail,analyser_second_person,phone_acknowledgement,reason_code,changed_by,changed_at,"
    + "result_release_roles,retire_second_person,urgent_turnaround_minutes,show_sample_types_tab,show_equipment_administration,show_control_run_table,settings_visible_to,stock_requests_page,reagent_store_categories,manager_may_validate,empty_lines_allowed,same_person_receipt_allowed,self_review_allowed,own_result_validation_allowed,critical_escalation_minutes,paper_call_second_person) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, cur.version() + 1, statMinutes, qcStop,
    analyserSecondPerson == null ? cur.analyserSecondPerson() : analyserSecondPerson, phoneAcknowledgement == null ? cur.phoneAcknowledgement() : phoneAcknowledgement, reasonCode, a.actorId(), now,
    dep.resultReleaseRoles(), dep.retireSecondPerson(), dep.urgentTurnaroundMinutes(), dep.showSampleTypesTab(), dep.showEquipmentAdministration(), dep.showControlRunTable(), dep.settingsVisibleTo(), dep.stockRequestsPage(),
    dep.reagentStoreCategories().toArray(String[]::new), mayValidate, emptyAllowed, ownReceipt, ownReview, ownResult, escalation, paperCall);
   k.outbox(c, a, "lab_settings", id, cur.version() + 1, "lab.settings.changed", command, Map.of("settingsId", id.toString(), "version", String.valueOf(cur.version() + 1)));
   k.audit(c, a, ref, command, "lab.settings.change", "lab_settings", id, id, d);
   return new Result(id, false);
  });
 }
}
