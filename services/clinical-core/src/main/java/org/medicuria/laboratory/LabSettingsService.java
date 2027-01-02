package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.medicuria.security.HeldJobs;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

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
 * stamped by the database on the result and shown on the report) and lab.criticalEscalationMinutes. V1550: once the hospital has set these minutes they apply to every
 * new critical alert; an escalation timer approved earlier gives the minutes only until then. V1550 also adds lab.outsideLabSecondPerson.
 * V1590: a change that takes a check away ({@link #choices}) waits until another person makes the same change; adding a check takes one person.
 * V1644 adds lab.validatorJobs: the jobs that may validate and release, picked from the hospital's own jobs ({@link #requireRelease}).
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

 /**
  * lab.manualEntryWhenQcFailed (registers/facility-settings.d/lab-manual-entry-qc-failed.json, V1643): what happens to a result typed by hand for a test
  * whose analyser has a failed control. Default: a written reason and another person's validation.
  */
 static final String MANUAL_QC_ALLOWED = "ALLOWED", MANUAL_QC_REASON = "REASON_AND_SECOND_PERSON", MANUAL_QC_REFUSED = "REFUSED";
 static final String DEFAULT_MANUAL_QC = MANUAL_QC_REASON;
 static final Set<String> MANUAL_QC_CHOICES = Set.of(MANUAL_QC_ALLOWED, MANUAL_QC_REASON, MANUAL_QC_REFUSED);

 /** lab.outsideLabSecondPerson default (registers/facility-settings.d/lab-one-person.json): ON, another person approves an outside laboratory. */
 static final boolean DEFAULT_OUTSIDE_LAB_SECOND_PERSON = true;

 /**
  * lab.validatorJobs (registers/facility-settings.d/lab-validator-jobs.json, V1644): the jobs that may validate and release. Default: none picked, so the
  * rights, lab.resultReleaseRoles and m08.manager.mayValidate decide as before.
  */
 static final int MOST_VALIDATOR_JOBS = 40;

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

 /** The answer to a change. waiting: nothing changed yet, another person must make the same change. */
 public record Changed(UUID id, boolean replayed, boolean waiting) {}
 /** One check of the laboratory that a second person must agree to take away: its key in the register, its name in the request, its value that takes the check away. */
 record Choice(String key, String field, boolean loose, boolean value) {}
 /** Every such check with the value it has or would have. clinical_second_person_flags (V1590) holds the same list and refuses the row itself. */
 private static List<Choice> choices(boolean qcStop, boolean analyserSecond, boolean phone, boolean retireSecond, boolean managerValidates, boolean emptyLines, boolean ownReceipt, boolean ownReview, boolean paperSecond, boolean outsideSecond, boolean ownResult, boolean manualQcFree) {
  return List.of(new Choice("lab.qcStopOnFail", "qcStopOnFail", false, qcStop), new Choice("lab.analyserSecondPerson", "analyserSecondPerson", false, analyserSecond),
   new Choice("lab.criticalPhoneAcknowledgement", "phoneAcknowledgement", true, phone), new Choice("lab.retireSecondPerson", "retireSecondPerson", false, retireSecond),
   new Choice("m08.manager.mayValidate", "managerMayValidate", true, managerValidates), new Choice("lab.emptyResultLinesAllowed", "emptyLinesAllowed", true, emptyLines),
   new Choice("lab.samePersonMayReceive", "samePersonMayReceive", true, ownReceipt), new Choice("lab.managerMayApproveOwnProposal", "managerMayApproveOwnProposal", true, ownReview),
   new Choice("lab.paperRequestCallSecondPerson", "paperRequestCallSecondPerson", false, paperSecond), new Choice("lab.outsideLabSecondPerson", "outsideLabSecondPerson", false, outsideSecond),
   new Choice("lab.ownResultValidationAllowed", "ownResultValidationAllowed", true, ownResult),
   // Three values; the check is taken away only by ALLOWED, so the yes or no here is "is it ALLOWED" (lab_settings_versions.manual_entry_qc_free).
   new Choice("lab.manualEntryWhenQcFailed", "manualEntryWhenQcFailed", true, manualQcFree));
 }
 /** The same list with the values in force. */
 private static List<Choice> choices(Connection c, Current cur) throws SQLException {
  return choices(cur.qcStopOnFail(), cur.analyserSecondPerson(), cur.phoneAcknowledgement(), cur.department().retireSecondPerson(), managerMayValidate(c), emptyLinesAllowed(c),
   samePersonMayReceive(c), managerMayApproveOwn(c), paperCallSecondPerson(c), outsideLabSecondPerson(c), ownResultValidation(c), MANUAL_QC_ALLOWED.equals(manualEntryWhenQcFailed(c)));
 }

 private final LabKernel k;
 private final JobHolders holders;
 /** Does anybody with an active account in the caller's facility hold one of these jobs now? The composition root answers from the identity database; a failure is thrown. */
 @FunctionalInterface public interface JobHolders { boolean anyone(TrustedAccessContext a, List<String> jobs); }
 public LabSettingsService(LabKernel k) { this(k, null); }
 /** holders null: this installation has no connection to the identity database, so nobody can know; the page then warns before saving. */
 public LabSettingsService(LabKernel k, JobHolders holders) { this.k = Objects.requireNonNull(k); this.holders = holders; }
 /**
  * A list nobody in the hospital could use stops every validation, so it is refused. Somebody who picks a job of their own is a holder already. When the
  * identity database cannot be read nothing is saved (503): staff rights come from the same place.
  */
 private void requireHolder(TrustedAccessContext a, List<String> jobs) {
  if (holders == null || jobs.isEmpty() || jobs.stream().anyMatch(a.jobs()::contains)) return;
  boolean held;
  try { held = holders.anyone(a, jobs); } catch (RuntimeException e) { throw new Refused("unavailable"); }
  if (!held) throw new Refused("validator_jobs_without_holder");
 }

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
  * the row; the V1178 triggers read the same setting. The qualified verifier and the second person still apply.
  * Once the hospital has picked jobs (lab.validatorJobs) those take the place of lab.resultReleaseRoles: the caller must hold one of them now, and the job is
  * stamped too. The database writes the list in force beside it and compares them (V1644).
  */
 static Release requireRelease(Connection c, TrustedAccessContext a) throws SQLException {
  boolean supervisor = supervisor(a);
  // m08.manager.mayValidate (V1208, owner decision 21 December 2026): the laboratory manager job holds both laboratory settings roles (maker and
  // checker) besides technician and validator (isManager). When the hospital switches this off, that person may not validate or release, whatever rights they hold.
  if (isManager(a) && !managerMayValidate(c)) throw new Refused("manager_validation_off");
  List<String> jobs = validatorJobs(c);
  if (!jobs.isEmpty()) {
   String job = pickedJob(a, jobs);
   if (job == null) throw new Refused("validator_job_required");
   return new Release(supervisor, job);
  }
  if (!supervisor && SUPERVISOR_ONLY.equals(current(c).department().resultReleaseRoles())) throw new Refused("supervisor_required");
  return new Release(supervisor, null);
 }
 /** What is stamped on a validation, a release or a reviewed outside result: as the laboratory supervisor or not, and the picked job (null while none is picked). */
 record Release(boolean supervisor, String job) {}

 /** lab.validatorJobs in force (V1644), sorted; empty while the hospital picked none. */
 static List<String> validatorJobs(Connection c) throws SQLException {
  List<String> v = one(c, "SELECT validator_jobs FROM lab_settings_versions ORDER BY version DESC LIMIT 1", r -> jobList(r.getArray(1)));
  return v == null ? List.of() : v;
 }
 /** The same for the copy in the identity database, which warns when nobody holds a picked job any more ({@link PickedJobsCopy}). */
 public static List<String> validatorJobsInForce(LabKernel k) { return k.tx(LabSettingsService::validatorJobs); }
 private static List<String> jobList(java.sql.Array a) throws SQLException { return a == null ? List.of() : java.util.stream.Stream.of((String[]) a.getArray()).sorted().toList(); }
 /** The first picked job this person holds now, by the jobs the sign-in names in the token; null when none. */
 static String pickedJob(TrustedAccessContext a, List<String> jobs) { return jobs.stream().filter(a.jobs()::contains).findFirst().orElse(null); }

 /**
  * Opens the validating steps (validate or return a result, release or correct a report, attach or return an outside result). Whoever holds the right passes
  * as before. Somebody without it passes only so far with a named job and the right to read the laboratory, and {@link #requireValidator} then asks inside
  * the transaction whether the hospital picked that job. Nothing is added to their rights: every other laboratory step still refuses them, and a
  * switched-off laboratory takes lab:read away and with it this way in.
  */
 static String guardValidator(LabKernel k, TrustedAccessContext a, String capability) {
  return k.guard(a, a.capabilities().contains(capability) || a.jobs().isEmpty() ? capability : "lab:read");
 }
 /** Second half of {@link #guardValidator}, first thing in the transaction: the right itself, or a picked job. */
 static void requireValidator(Connection c, TrustedAccessContext a, String capability) throws SQLException {
  if (!a.capabilities().contains(capability) && pickedJob(a, validatorJobs(c)) == null) throw new Refused("permission_denied");
 }
 /** Would this person be let through by requireRelease, given these jobs and this lab.resultReleaseRoles? Holding the right is asked for too. */
 private static boolean validates(Connection c, TrustedAccessContext a, List<String> jobs, String roles) throws SQLException {
  if (isManager(a) && !managerMayValidate(c)) return false;
  return jobs.isEmpty() ? a.capabilities().contains("lab:verify") && (supervisor(a) || !SUPERVISOR_ONLY.equals(roles)) : pickedJob(a, jobs) != null;
 }

 /**
  * The laboratory manager job: both the propose and the review right of laboratory settings, and the laboratory's own work (entering or validating results).
  * The hospital administrator, the hospital director and the IT administrator hold the two settings rights too, but do no laboratory work: they never count as
  * the manager, so another person always approves what they propose.
  */
 static boolean isManager(TrustedAccessContext a) {
  var held = a.capabilities();
  return held.contains("lab:config_propose") && held.contains("lab:config_review") && (held.contains("lab:result_enter") || held.contains("lab:verify"));
 }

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
 /** lab.manualEntryWhenQcFailed in force (V1643). The database reads the same row (lab_manual_entry_when_qc_failed) and stamps the rule on the result. */
 static String manualEntryWhenQcFailed(Connection c) throws SQLException {
  String v = one(c, "SELECT manual_entry_when_qc_failed FROM lab_settings_versions ORDER BY version DESC LIMIT 1", r -> r.getString(1));
  return v == null ? DEFAULT_MANUAL_QC : v;
 }
 /** lab.ownResultValidationAllowed in force (V1246). The database stamps and checks it on the validation; the qualification of the person still applies. */
 static boolean ownResultValidation(Connection c) throws SQLException {
  Boolean v = one(c, "SELECT own_result_validation_allowed FROM lab_settings_versions ORDER BY version DESC LIMIT 1", r -> r.getBoolean(1));
  return v == null ? DEFAULT_OWN_RESULT_VALIDATION : v;
 }
 /** lab.outsideLabSecondPerson in force (V1550): ON unless the hospital changed it. The database stamps and checks it at the approval of an outside laboratory. */
 static boolean outsideLabSecondPerson(Connection c) throws SQLException {
  Boolean v = one(c, "SELECT outside_lab_second_person FROM lab_settings_versions ORDER BY version DESC LIMIT 1", r -> r.getBoolean(1));
  return v == null ? DEFAULT_OUTSIDE_LAB_SECOND_PERSON : v;
 }
 /** Has the hospital set lab.criticalEscalationMinutes itself (V1550)? From then on an older ESCALATION_TIMER no longer gives the minutes. */
 static boolean escalationFromPanel(Connection c) throws SQLException {
  return Boolean.TRUE.equals(one(c, "SELECT critical_escalation_from_panel FROM lab_settings_versions ORDER BY version DESC LIMIT 1", r -> r.getBoolean(1)));
 }
 /** How long a critical alert written now waits for an answer, who is told then, and where the minutes come from (PANEL, TIMER or DEFAULT). */
 record Escalation(UUID timerId, int seconds, String roleCode, String source) {}
 static Escalation escalation(Connection c) throws SQLException {
  Object[] timer = LabConfigService.active(c, "ESCALATION_TIMER", null, null, null, null);
  boolean panel = escalationFromPanel(c);
  String role = timer == null ? LabCriticalService.ON_DUTY : (String) timer[4];
  if (timer != null && !panel) return new Escalation((UUID) timer[0], (Integer) timer[3], role, "TIMER");
  return new Escalation(null, Math.toIntExact(criticalEscalationMinutes(c) * 60L), role, panel ? "PANEL" : "DEFAULT");
 }
 /** The minutes stored for lab.criticalEscalationMinutes (V1246): the hospital row, or the column's own default before any change. See {@link #escalation} for what applies. */
 static int criticalEscalationMinutes(Connection c) throws SQLException {
  Integer v = one(c, "SELECT critical_escalation_minutes FROM lab_settings_versions ORDER BY version DESC LIMIT 1", r -> r.getInt(1));
  return v == null ? DEFAULT_ESCALATION_MINUTES : v;
 }
 /** May this person approve what they proposed themselves: only the laboratory manager job, and only while the hospital allows it. */
 static boolean mayApproveOwn(Connection c, TrustedAccessContext a) throws SQLException { return isManager(a) && managerMayApproveOwn(c); }

 /** The settings of the laboratory now in force. Needs lab:read. */
 public Map<String, Object> view(TrustedAccessContext a) {
  k.guardSetup(a);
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
   out.put("manualEntryWhenQcFailed", manualEntryWhenQcFailed(c));
   // The minutes that apply to an alert written now, and which of the two places they come from.
   Escalation esc = escalation(c);
   out.put("criticalEscalationMinutes", (esc.seconds() + 59) / 60);
   out.put("criticalEscalationSource", esc.source());
   out.put("outsideLabSecondPerson", outsideLabSecondPerson(c));
   out.put("readerIsSupervisor", supervisor(a));
   // lab.validatorJobs: empty while the hospital picked none.
   List<String> jobs = validatorJobs(c);
   boolean vetoed = isManager(a) && !managerMayValidate(c), picked = pickedJob(a, jobs) != null;
   out.put("validatorJobs", jobs);
   // Whether a list nobody holds is refused here. False: the page warns before saving.
   out.put("validatorJobHoldersChecked", holders != null);
   // The same answer as requireRelease: whether this reader may validate and release under the hospital's own choices.
   out.put("readerMayRelease", !vetoed && (jobs.isEmpty() ? supervisor(a) || !SUPERVISOR_ONLY.equals(dep.resultReleaseRoles()) : picked));
   // Picked: the validating steps are offered to this reader, also when their rights do not hold lab:verify or lab:release.
   out.put("readerIsPickedValidator", picked && !vetoed && a.capabilities().contains("lab:read"));
   out.put("settingsShown", supervisor(a) || "ALL_LABORATORY".equals(dep.settingsVisibleTo()));
   out.put("version", cur.version());
   out.put("source", cur.version() == 0 ? "default" : "hospital");
   // V1590: what somebody asked for and waits for another person, and for each check whether taking it away now would wait ("<name>_waits").
   List<Map<String, Object>> asked = new ArrayList<>();
   boolean two = WorkflowRules.on(c, a, WorkflowRule.SETTINGS_SWITCH_OFF_SECOND_PERSON);
   List<Map<String, Object>> wishes = WorkflowRules.choicesAsked(c, a);
   for (Choice choice : choices(c, cur)) {
    var wish = wishes.stream().filter(w -> choice.key().equals(w.get("key"))).findFirst();
    boolean open = choice.value() != choice.loose();
    out.put(choice.field() + "_waits", two && open && (wish.isEmpty() || a.actorId().toString().equals(wish.get().get("by"))));
    if (open && wish.isPresent()) { var one = new LinkedHashMap<>(wish.get()); one.put("field", choice.field()); asked.add(one); }
   }
   out.put("choicesAsked", asked);
   return out;
  });
 }

 public Changed change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, null, null, reasonCode, expectedVersion, now);
 }
 public Changed change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, analyserSecondPerson, phoneAcknowledgement, Department.UNCHANGED, reasonCode, expectedVersion, now);
 }
 /** A null switch means the caller did not send it: the value in force is kept, so an older form never resets a setting it does not show. */
 public Changed change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, Department sent, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, analyserSecondPerson, phoneAcknowledgement, sent, null, reasonCode, expectedVersion, now);
 }
 /** As above, with m08.manager.mayValidate (V1208); null keeps the value in force. Same audited, versioned, reasoned write as every laboratory setting. */
 public Changed change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, Department sent, Boolean managerMayValidate, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, analyserSecondPerson, phoneAcknowledgement, sent, managerMayValidate, null, reasonCode, expectedVersion, now);
 }
 /** As above, with lab.emptyResultLinesAllowed (V1213); null keeps the value in force. It applies to orders requested after the change. */
 public Changed change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, Department sent, Boolean managerMayValidate, Boolean emptyLinesAllowed, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, analyserSecondPerson, phoneAcknowledgement, sent, managerMayValidate, emptyLinesAllowed, OnePerson.UNCHANGED, reasonCode, expectedVersion, now);
 }
 /** The one-person choices of V1221, V1252 and V1550. In a change, a null member means "not sent": the value in force is kept. */
 public record OnePerson(Boolean samePersonMayReceive, Boolean managerMayApproveOwnProposal, Boolean paperRequestCallSecondPerson, Boolean outsideLabSecondPerson) {
  static final OnePerson UNCHANGED = new OnePerson(null, null);
  public OnePerson(Boolean samePersonMayReceive, Boolean managerMayApproveOwnProposal) { this(samePersonMayReceive, managerMayApproveOwnProposal, null); }
  public OnePerson(Boolean samePersonMayReceive, Boolean managerMayApproveOwnProposal, Boolean paperRequestCallSecondPerson) { this(samePersonMayReceive, managerMayApproveOwnProposal, paperRequestCallSecondPerson, null); }
 }
 /** The V1246 choices about results. In a change, a null member means "not sent": the value in force is kept. */
 public record ResultSafety(Boolean ownResultValidationAllowed, Integer criticalEscalationMinutes, String manualEntryWhenQcFailed) {
  static final ResultSafety UNCHANGED = new ResultSafety(null, null);
  /** The V1246 choices alone: lab.manualEntryWhenQcFailed (V1643) is not sent and keeps its value. */
  public ResultSafety(Boolean ownResultValidationAllowed, Integer criticalEscalationMinutes) { this(ownResultValidationAllowed, criticalEscalationMinutes, null); }
  /** Written as before V1643, and the new choice only when sent, so the digest of an earlier request does not change. */
  String sent() {
   return (ownResultValidationAllowed == null && criticalEscalationMinutes == null ? "" : "|ResultSafety[ownResultValidationAllowed=" + ownResultValidationAllowed + ", criticalEscalationMinutes=" + criticalEscalationMinutes + "]")
    + (manualEntryWhenQcFailed == null ? "" : "|manualEntryWhenQcFailed=" + manualEntryWhenQcFailed);
  }
 }
 /** Appended only when sent; the V1550 member stands apart, so the digest of an earlier request does not change. */
 private static String onePersonSent(OnePerson p) {
  boolean earlier = p.samePersonMayReceive() != null || p.managerMayApproveOwnProposal() != null || p.paperRequestCallSecondPerson() != null;
  return (earlier ? "|OnePerson[samePersonMayReceive=" + p.samePersonMayReceive() + ", managerMayApproveOwnProposal=" + p.managerMayApproveOwnProposal() + ", paperRequestCallSecondPerson=" + p.paperRequestCallSecondPerson() + "]" : "")
   + (p.outsideLabSecondPerson() == null ? "" : "|outsideLabSecondPerson=" + p.outsideLabSecondPerson());
 }
 /** As above, with the one-person choices (V1221). */
 public Changed change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, Department sent, Boolean managerMayValidate, Boolean emptyLinesAllowed, OnePerson onePerson, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, analyserSecondPerson, phoneAcknowledgement, sent, managerMayValidate, emptyLinesAllowed, onePerson, ResultSafety.UNCHANGED, reasonCode, expectedVersion, now);
 }
 /** As above, with the choices about results (V1246). */
 public Changed change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, Department sent, Boolean managerMayValidate, Boolean emptyLinesAllowed, OnePerson onePerson, ResultSafety safety, String reasonCode, int expectedVersion, Instant now) {
  return change(a, command, statMinutes, qcStop, analyserSecondPerson, phoneAcknowledgement, sent, managerMayValidate, emptyLinesAllowed, onePerson, safety, null, reasonCode, expectedVersion, now);
 }
 /**
  * As above, with lab.validatorJobs (V1644). Null: not sent, the list in force is kept. Empty: no job picked, back to the rule of lab.resultReleaseRoles.
  * Nobody lets themselves in: somebody who may not validate now is refused (self_grant_refused) when the new list would let them.
  * A list whose jobs nobody in the hospital holds is refused too (validator_jobs_without_holder), where that can be known ({@link JobHolders}).
  */
 public Changed change(TrustedAccessContext a, UUID command, int statMinutes, boolean qcStop, Boolean analyserSecondPerson, Boolean phoneAcknowledgement, Department sent, Boolean managerMayValidate, Boolean emptyLinesAllowed, OnePerson onePerson, ResultSafety safety, List<String> validatorJobs, String reasonCode, int expectedVersion, Instant now) {
  String ref = k.guard(a, "lab:config_propose");
  sent.check();
  List<String> jobsSent = validatorJobs == null ? null : validatorJobs.stream().sorted().toList();
  if (jobsSent != null && (jobsSent.size() > MOST_VALIDATOR_JOBS || new HashSet<>(jobsSent).size() != jobsSent.size() || !jobsSent.stream().allMatch(HeldJobs::code))) throw new Refused("invalid_settings");
  if (safety.criticalEscalationMinutes() != null && (safety.criticalEscalationMinutes() < 1 || safety.criticalEscalationMinutes() > 1440)) throw new Refused("invalid_settings");
  if (safety.manualEntryWhenQcFailed() != null && !MANUAL_QC_CHOICES.contains(safety.manualEntryWhenQcFailed())) throw new Refused("invalid_settings");
  if (statMinutes < 1 || statMinutes > 1440 || reasonCode == null || !REASON.matcher(reasonCode).matches()) throw new Refused("invalid_settings");
  String d = digest("lab.settings.change", String.valueOf(statMinutes), String.valueOf(qcStop), reasonCode, String.valueOf(expectedVersion)
   + (analyserSecondPerson == null ? "" : "|analyserSecondPerson=" + analyserSecondPerson) + (phoneAcknowledgement == null ? "" : "|phoneAcknowledgement=" + phoneAcknowledgement)
   // Appended only when something of V1178 was sent, so the digest of an earlier request does not change.
   + (Department.UNCHANGED.equals(sent) ? "" : "|" + sent)
   // Appended only when sent, so the digest of an earlier request does not change.
   + (managerMayValidate == null ? "" : "|managerMayValidate=" + managerMayValidate)
   + (emptyLinesAllowed == null ? "" : "|emptyLinesAllowed=" + emptyLinesAllowed)
   + onePersonSent(onePerson)
   + safety.sent()
   + (jobsSent == null ? "" : "|validatorJobs=" + jobsSent));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.settings.change", d);
   if (done != null) return new Changed(done, true, false);
   Current cur = current(c);
   if (expectedVersion != cur.version()) throw new Refused("stale_version");
   UUID id = UUID.randomUUID();
   Department dep = sent.over(cur.department());
   boolean mayValidate = managerMayValidate == null ? managerMayValidate(c) : managerMayValidate, emptyAllowed = emptyLinesAllowed == null ? emptyLinesAllowed(c) : emptyLinesAllowed;
   boolean ownReceipt = onePerson.samePersonMayReceive() == null ? samePersonMayReceive(c) : onePerson.samePersonMayReceive(),
    ownReview = onePerson.managerMayApproveOwnProposal() == null ? managerMayApproveOwn(c) : onePerson.managerMayApproveOwnProposal(),
    paperCall = onePerson.paperRequestCallSecondPerson() == null ? paperCallSecondPerson(c) : onePerson.paperRequestCallSecondPerson(),
    outsideSecond = onePerson.outsideLabSecondPerson() == null ? outsideLabSecondPerson(c) : onePerson.outsideLabSecondPerson(),
    fromPanel = safety.criticalEscalationMinutes() != null || escalationFromPanel(c),
    ownResult = safety.ownResultValidationAllowed() == null ? ownResultValidation(c) : safety.ownResultValidationAllowed();
   List<String> jobsNow = validatorJobs(c), jobs = jobsSent == null ? jobsNow : jobsSent;
   boolean jobsChange = !jobs.equals(jobsNow), could = jobsChange && validates(c, a, jobsNow, cur.department().resultReleaseRoles());
   // The newly picked jobs that this person holds themselves (the database keeps them and refuses the same).
   String[] ownJobs = jobs.stream().filter(j -> a.jobs().contains(j) && !jobsNow.contains(j)).toArray(String[]::new);
   if (jobsChange && !could && (ownJobs.length > 0 || validates(c, a, jobs, dep.resultReleaseRoles()))) throw new Refused("self_grant_refused");
   if (jobsChange) requireHolder(a, jobs);
   int escalation = safety.criticalEscalationMinutes() == null ? criticalEscalationMinutes(c) : safety.criticalEscalationMinutes();
   String manualQcNow = manualEntryWhenQcFailed(c), manualQc = safety.manualEntryWhenQcFailed() == null ? manualQcNow : safety.manualEntryWhenQcFailed();
   boolean analyserSecond = analyserSecondPerson == null ? cur.analyserSecondPerson() : analyserSecondPerson, phone = phoneAcknowledgement == null ? cur.phoneAcknowledgement() : phoneAcknowledgement;
   // V1590: a check that would be taken away waits for another person. Every wish of this change is kept, and nothing else of it is saved.
   Map<String, Boolean> before = new HashMap<>();
   for (Choice choice : choices(c, cur)) before.put(choice.key(), choice.value());
   boolean waits = false, others = jobsChange || statMinutes != cur.statTurnaroundMinutes() || !dep.equals(withRetire(cur.department(), dep.retireSecondPerson())) || escalation != criticalEscalationMinutes(c) || fromPanel != escalationFromPanel(c)
    // Between the two strict values no check is taken away: an ordinary change. Going to ALLOWED is held by the choice below.
    || (!manualQc.equals(manualQcNow) && !MANUAL_QC_ALLOWED.equals(manualQc) && !MANUAL_QC_ALLOWED.equals(manualQcNow));
   for (Choice choice : choices(qcStop, analyserSecond, phone, dep.retireSecondPerson(), mayValidate, emptyAllowed, ownReceipt, ownReview, paperCall, outsideSecond, ownResult, MANUAL_QC_ALLOWED.equals(manualQc))) {
    if (choice.value() == before.get(choice.key())) continue;
    if (choice.value() != choice.loose()) { others = true; continue; }
    try { waits |= WorkflowRules.choiceWaits(c, a, wishId(command, choice.key()), choice.key(), cur.version(), reasonCode, now); }
    catch (WorkflowRules.Refused r) { throw new Refused(r.code()); }
   }
   // The rest of the change would be lost without a word, so it is sent on its own.
   if (waits && others) throw new Refused("send_change_alone");
   if (waits) return new Changed(command, false, true);
   exec(c, "INSERT INTO lab_settings_versions (tenant_id,facility_id,settings_id,command_id,version,stat_turnaround_minutes,qc_stop_on_fail,analyser_second_person,phone_acknowledgement,reason_code,changed_by,changed_at,"
    + "result_release_roles,retire_second_person,urgent_turnaround_minutes,show_sample_types_tab,show_equipment_administration,show_control_run_table,settings_visible_to,stock_requests_page,reagent_store_categories,manager_may_validate,empty_lines_allowed,same_person_receipt_allowed,self_review_allowed,own_result_validation_allowed,critical_escalation_minutes,paper_call_second_person,outside_lab_second_person,critical_escalation_from_panel,manual_entry_when_qc_failed,manual_entry_qc_free,validator_jobs,validator_changer_jobs,validator_changer_could) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?::text[],?::text[],?::boolean)",
    a.tenantId(), a.facilityId(), id, command, cur.version() + 1, statMinutes, qcStop,
    analyserSecond, phone, reasonCode, a.actorId(), now,
    dep.resultReleaseRoles(), dep.retireSecondPerson(), dep.urgentTurnaroundMinutes(), dep.showSampleTypesTab(), dep.showEquipmentAdministration(), dep.showControlRunTable(), dep.settingsVisibleTo(), dep.stockRequestsPage(),
    dep.reagentStoreCategories().toArray(String[]::new), mayValidate, emptyAllowed, ownReceipt, ownReview, ownResult, escalation, paperCall, outsideSecond, fromPanel, manualQc, MANUAL_QC_ALLOWED.equals(manualQc),
    jobs.isEmpty() ? null : jobs.toArray(String[]::new), jobsChange ? ownJobs : null, jobsChange ? could : null);
   k.outbox(c, a, "lab_settings", id, cur.version() + 1, "lab.settings.changed", command, Map.of("settingsId", id.toString(), "version", String.valueOf(cur.version() + 1)));
   k.audit(c, a, ref, command, "lab.settings.change", "lab_settings", id, id, d);
   return new Changed(id, false, false);
  });
 }
 /** One wish for each check of a change; the same again when the change is sent again. */
 static UUID wishId(UUID command, String key) { return UUID.nameUUIDFromBytes((command + "|" + key).getBytes(java.nio.charset.StandardCharsets.UTF_8)); }
 private static Department withRetire(Department d, Boolean retire) {
  return new Department(d.resultReleaseRoles(), retire, d.urgentTurnaroundMinutes(), d.showSampleTypesTab(), d.showEquipmentAdministration(), d.showControlRunTable(), d.settingsVisibleTo(), d.stockRequestsPage(), d.reagentStoreCategories());
 }
}
