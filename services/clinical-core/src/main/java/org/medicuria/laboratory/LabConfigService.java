package org.medicuria.laboratory;

import static org.medicuria.laboratory.LabKernel.*;

import java.math.BigDecimal;
import java.sql.Connection;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.security.TrustedAccessContext;

/**
 * M11 governed laboratory configuration: tests (with terminology REFERENCES), reference intervals, critical limits, rejection reasons and the
 * critical-result escalation timer. The store ships EMPTY and this class contains no default, example or fallback value. A proposal cites its source and
 * is activated by a DIFFERENT person, or by the laboratory manager alone while lab.managerMayApproveOwnProposal is on (database CHECK and trigger as well); activating a new version retires the active one in the same transaction.
 * Bound convention (engineering convention for the independent reviewer to confirm): a result strictly below lower_bound or strictly above upper_bound is
 * outside the interval / beyond the critical limit; equality is inside, unless a critical limit says that it includes its own value (V1693).
 */
public final class LabConfigService {
 public static final Set<String> KINDS = Set.of("TEST", "REFERENCE_INTERVAL", "CRITICAL_LIMIT", "REJECTION_REASON", "ESCALATION_TIMER");
 private static final Pattern UNIT = Pattern.compile("^[^\\s]{1,64}$");
 private static final Pattern SYSTEM = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/._\\-]{1,127}$");
 private static final Pattern TCODE = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._\\-]{0,63}$");
 private static final Pattern NUM = Pattern.compile("^-?\\d{1,18}(\\.\\d{1,12})?$");
 private final LabKernel k;

 public LabConfigService(LabKernel k) { this.k = Objects.requireNonNull(k); }

 /** Request fields of a proposal; only those belonging to the kind may be set (the database repeats the shape check). */
 public record Proposal(String testCode, String analyteCode, String unit, String reasonCode, String display, String terminologySystem, String terminologyCode,
                        String specimenTypeCode, String lowerBound, String upperBound, Integer timerSeconds, String escalateToRoleCode, String sourceRef, List<String> requiredAnalytes,
                         String sectionCode, Integer readyInMinutes, String containerText, String volumeMl, String collectionNote,
                         String appliesToSex, Integer ageFromDays, Integer ageToDays, /** The limit itself is critical: "or less", "or more" (V1693). */Boolean includesLower, Boolean includesUpper) {
  /** A range or limit whose own value is inside it, as every row before V1693. */
  public Proposal(String testCode, String analyteCode, String unit, String reasonCode, String display, String terminologySystem, String terminologyCode,
                  String specimenTypeCode, String lowerBound, String upperBound, Integer timerSeconds, String escalateToRoleCode, String sourceRef, List<String> requiredAnalytes,
                  String sectionCode, Integer readyInMinutes, String containerText, String volumeMl, String collectionNote, String appliesToSex, Integer ageFromDays, Integer ageToDays) {
   this(testCode, analyteCode, unit, reasonCode, display, terminologySystem, terminologyCode, specimenTypeCode, lowerBound, upperBound, timerSeconds, escalateToRoleCode, sourceRef, requiredAnalytes,
    sectionCode, readyInMinutes, containerText, volumeMl, collectionNote, appliesToSex, ageFromDays, ageToDays, null, null);
  }
  /** Without a population: the row applies to every patient. */
  public Proposal(String testCode, String analyteCode, String unit, String reasonCode, String display, String terminologySystem, String terminologyCode,
                  String specimenTypeCode, String lowerBound, String upperBound, Integer timerSeconds, String escalateToRoleCode, String sourceRef, List<String> requiredAnalytes,
                  String sectionCode, Integer readyInMinutes, String containerText, String volumeMl, String collectionNote) {
   this(testCode, analyteCode, unit, reasonCode, display, terminologySystem, terminologyCode, specimenTypeCode, lowerBound, upperBound, timerSeconds, escalateToRoleCode, sourceRef, requiredAnalytes,
    sectionCode, readyInMinutes, containerText, volumeMl, collectionNote, null, null, null);
  }
  public Proposal {
   if (requiredAnalytes != null) requiredAnalytes = Collections.unmodifiableList(new ArrayList<>(requiredAnalytes));
  }
  /** A proposal without the drawn catalogue details (section, ready in, container, volume, how to collect). */
  public Proposal(String testCode, String analyteCode, String unit, String reasonCode, String display, String terminologySystem, String terminologyCode,
                  String specimenTypeCode, String lowerBound, String upperBound, Integer timerSeconds, String escalateToRoleCode, String sourceRef, List<String> requiredAnalytes) {
   this(testCode, analyteCode, unit, reasonCode, display, terminologySystem, terminologyCode, specimenTypeCode, lowerBound, upperBound, timerSeconds, escalateToRoleCode, sourceRef, requiredAnalytes,
    null, null, null, null, null);
  }
  boolean hasCatalogueDetails() { return sectionCode != null || readyInMinutes != null || containerText != null || volumeMl != null || collectionNote != null; }
  boolean includes() { return Boolean.TRUE.equals(includesLower) || Boolean.TRUE.equals(includesUpper); }
  boolean hasPopulation() { return appliesToSex != null || ageFromDays != null || ageToDays != null; }
  // Preserve the original wire fingerprint of previously recorded requests: the panel and the catalogue details are appended only when present.
  String commandPayload() {
   String fields = "Proposal[testCode=" + testCode + ", analyteCode=" + analyteCode + ", unit=" + unit +
    ", reasonCode=" + reasonCode + ", display=" + display + ", terminologySystem=" + terminologySystem +
    ", terminologyCode=" + terminologyCode + ", specimenTypeCode=" + specimenTypeCode + ", lowerBound=" + lowerBound +
    ", upperBound=" + upperBound + ", timerSeconds=" + timerSeconds + ", escalateToRoleCode=" + escalateToRoleCode +
    ", sourceRef=" + sourceRef;
   String panel = requiredAnalytes == null ? "" : ", requiredAnalytes=" + requiredAnalytes;
   String details = !hasCatalogueDetails() ? "" : ", sectionCode=" + sectionCode + ", readyInMinutes=" + readyInMinutes + ", containerText=" + containerText +
    ", volumeMl=" + volumeMl + ", collectionNote=" + collectionNote;
   String population = !hasPopulation() ? "" : ", appliesToSex=" + appliesToSex + ", ageFromDays=" + ageFromDays + ", ageToDays=" + ageToDays;
   String includes = !includes() ? "" : ", includesLower=" + Boolean.TRUE.equals(includesLower) + ", includesUpper=" + Boolean.TRUE.equals(includesUpper);
   return fields + panel + details + population + includes + "]";
  }
 }

 static String key(String kind, String test, String analyte, String unit, String reason) {
  return kind + "|" + (test == null ? "" : test) + "|" + (analyte == null ? "" : analyte) + "|" + (unit == null ? "" : unit) + "|" + (reason == null ? "" : reason);
 }
 /** The key of a range for one sex or age band; without a population it is the plain key (generated column config_key, V1246). */
 static String key(String kind, Proposal p) {
  String plain = key(kind, p.testCode(), p.analyteCode(), p.unit(), p.reasonCode());
  return !p.hasPopulation() ? plain : plain + "|" + (p.appliesToSex() == null ? "" : p.appliesToSex()) + "|" + (p.ageFromDays() == null ? "" : p.ageFromDays()) + "|" + (p.ageToDays() == null ? "" : p.ageToDays());
 }
 private static BigDecimal num(String s) {
  if (s == null) return null;
  if (!NUM.matcher(s).matches()) throw new Refused("invalid_config");
  return new BigDecimal(s);
 }
 private static boolean code(String s) { return s != null && CODE.matcher(s).matches(); }
 private static boolean days(Integer d) { return d == null || (d >= 0 && d <= 55000); }
 private static void validate(String kind, Proposal p) {
  if (p == null || !KINDS.contains(kind) || p.sourceRef() == null || p.sourceRef().isBlank() || p.sourceRef().length() > 300) throw new Refused("invalid_config");
  if ("TEST".equals(kind)) {
   List<String> members = p.requiredAnalytes();
   if (members == null || members.isEmpty() || members.size() > 50
       || new HashSet<>(members).size() != members.size() || !members.stream().allMatch(LabConfigService::code))
    throw new Refused("panel_definition_required");
  } else if (p.requiredAnalytes() != null) throw new Refused("invalid_config");
  if (!"TEST".equals(kind)) {
   if (p.hasCatalogueDetails()) throw new Refused("invalid_config");
  } else {
   if (p.sectionCode() != null && !code(p.sectionCode())) throw new Refused("invalid_config");
   if (p.readyInMinutes() != null && (p.readyInMinutes() < 1 || p.readyInMinutes() > 525600)) throw new Refused("invalid_config");
   if (p.containerText() != null && (p.containerText().isBlank() || p.containerText().strip().length() > 80)) throw new Refused("invalid_config");
   if (p.volumeMl() != null) {
    BigDecimal ml = num(p.volumeMl());
    if (ml.signum() <= 0 || ml.compareTo(BigDecimal.valueOf(1000)) > 0) throw new Refused("invalid_config");
   }
   if (p.collectionNote() != null && (p.collectionNote().isBlank() || p.collectionNote().strip().length() > 400)) throw new Refused("invalid_config");
  }
  boolean intervals = kind.equals("REFERENCE_INTERVAL") || kind.equals("CRITICAL_LIMIT");
  if (p.hasPopulation() && (!intervals || (p.appliesToSex() != null && !Set.of("MALE", "FEMALE").contains(p.appliesToSex())) || !days(p.ageFromDays()) || !days(p.ageToDays())
      || (p.ageFromDays() != null && p.ageToDays() != null && p.ageFromDays() > p.ageToDays()))) throw new Refused("invalid_config");
  if (p.includes() && (!kind.equals("CRITICAL_LIMIT") || (Boolean.TRUE.equals(p.includesLower()) && p.lowerBound() == null) || (Boolean.TRUE.equals(p.includesUpper()) && p.upperBound() == null)))
   throw new Refused("invalid_config");
  switch (kind) {
   case "TEST" -> {
    if (!code(p.testCode()) || p.display() == null || p.display().isBlank() || p.display().length() > 200 || p.terminologySystem() == null || !SYSTEM.matcher(p.terminologySystem()).matches()
        || p.terminologyCode() == null || !TCODE.matcher(p.terminologyCode()).matches() || !code(p.specimenTypeCode())) throw new Refused("invalid_config");
   }
   case "REJECTION_REASON" -> {
    if (p.reasonCode() == null || !REASON.matcher(p.reasonCode()).matches() || p.display() == null || p.display().isBlank() || p.display().length() > 200) throw new Refused("invalid_config");
   }
   case "ESCALATION_TIMER" -> {
    if (p.timerSeconds() == null || p.timerSeconds() <= 0 || p.escalateToRoleCode() == null || !REASON.matcher(p.escalateToRoleCode()).matches()) throw new Refused("invalid_config");
   }
   default -> {
    if (!intervals || !code(p.testCode()) || !code(p.analyteCode()) || p.unit() == null || !UNIT.matcher(p.unit()).matches()
        || (p.lowerBound() == null && p.upperBound() == null)) throw new Refused("invalid_config");
    BigDecimal lo = num(p.lowerBound()), hi = num(p.upperBound());
    if (lo != null && hi != null && lo.compareTo(hi) > 0) throw new Refused("invalid_config");
   }
  }
 }

 /** Proposes the next version of a test, range or limit. Needs lab:config_propose. It has no effect until it is approved. */
 public Result propose(TrustedAccessContext a, UUID command, String kind, Proposal p, Instant now) {
  String ref = k.guard(a, "lab:config_propose");
  if (p == null || kind == null) throw new Refused("invalid_config");
  String d = digest("lab.config.propose", kind, p.commandPayload());
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.config.propose", d);
   if (done != null) return new Result(done, true);
   validate(kind, p);
   String key = key(kind, p);
   Integer next = one(c, "SELECT coalesce(max(version),0)+1 FROM lab_config_versions WHERE config_key = ?", r -> r.getInt(1), key);
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_config_versions (tenant_id,facility_id,config_id,command_id,config_kind,test_code,analyte_code,unit,reason_code,display,terminology_system,terminology_code,specimen_type_code,lower_bound,upper_bound,timer_seconds,escalate_to_role_code,version,source_ref,status,proposed_by,proposed_at,required_analytes,section_code,ready_in_minutes,container_text,volume_ml,collection_note,applies_to_sex,age_from_days,age_to_days,includes_lower,includes_upper) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'PROPOSED',?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(), a.facilityId(), id, command, kind, p.testCode(), p.analyteCode(), p.unit(), p.reasonCode(), p.display() == null ? null : p.display().strip(), p.terminologySystem(), p.terminologyCode(),
    p.specimenTypeCode(), num(p.lowerBound()), num(p.upperBound()), p.timerSeconds(), p.escalateToRoleCode(), next, p.sourceRef().strip(), a.actorId(), now, p.requiredAnalytes() == null ? null : p.requiredAnalytes().toArray(String[]::new),
     p.sectionCode(), p.readyInMinutes(), p.containerText() == null ? null : p.containerText().strip(), num(p.volumeMl()), p.collectionNote() == null ? null : p.collectionNote().strip(), p.appliesToSex(), p.ageFromDays(), p.ageToDays(), Boolean.TRUE.equals(p.includesLower()), Boolean.TRUE.equals(p.includesUpper()));
   k.outbox(c, a, "lab_config", id, 1, "lab.config.proposed", command, Map.of("configId", id.toString(), "configKind", kind));
   k.audit(c, a, ref, command, "lab.config.propose", "lab_config", id, id, d);
   return new Result(id, false);
  });
 }

 /** Activation or rejection by a different person, or by the manager who proposed it while the hospital allows that (V1221). Activating retires the previously active version of the same key atomically. */
 public Result review(TrustedAccessContext a, UUID command, UUID configId, boolean activate, String note, Instant now) {
  String ref = k.guard(a, "lab:config_review");
  if (note != null && (note.isBlank() || note.length() > 300)) throw new Refused("invalid_config");
  if (!activate && (note == null)) throw new Refused("invalid_config");
  String op = activate ? "lab.config.activate" : "lab.config.reject";
  String d = digest(op, configId.toString(), String.valueOf(note));
  return k.tx(c -> {
   UUID done = k.replay(c, command, op, d);
   if (done != null) return new Result(done, true);
   Object[] row = one(c, "SELECT status, proposed_by, config_key FROM lab_config_versions WHERE config_id = ? FOR UPDATE", r -> new Object[]{r.getString(1), r.getObject(2, UUID.class), r.getString(3)}, configId);
   if (row == null) throw new Refused("not_found");
   if (!"PROPOSED".equals(row[0])) throw new Refused("config_not_proposed");
   if (a.actorId().equals(row[1]) && !LabSettingsService.mayApproveOwn(c, a)) throw new Refused("self_review_refused");
   if (activate) {
    exec(c, "UPDATE lab_config_versions SET status='RETIRED', retired_by=?, retired_at=? WHERE config_key=? AND status='ACTIVE'", a.actorId(), now, row[2]);
   }
   if (exec(c, "UPDATE lab_config_versions SET status=?, reviewed_by=?, reviewed_at=?, review_note=? WHERE config_id=? AND status='PROPOSED'", activate ? "ACTIVE" : "REJECTED", a.actorId(), now, note, configId) != 1) throw new Refused("config_not_proposed");
   k.outbox(c, a, "lab_config", configId, 2, activate ? "lab.config.activated" : "lab.config.rejected", command, Map.of("configId", configId.toString()));
   k.audit(c, a, ref, command, op, "lab_config", configId, configId, d);
   return new Result(configId, false);
  });
 }

 /** Propose to retire an ACTIVE version (drawing: source and note, then "Send for approval"). Nothing changes until another person approves (V1178). */
 public Result proposeRetirement(TrustedAccessContext a, UUID command, UUID configId, String sourceRef, String note, Instant now) {
  String ref = k.guard(a, "lab:config_propose");
  if (sourceRef == null || sourceRef.isBlank() || sourceRef.strip().length() > 300 || (note != null && (note.isBlank() || note.strip().length() > 300))) throw new Refused("invalid_config");
  String d = digest("lab.retirement.propose", configId.toString(), sourceRef, String.valueOf(note));
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.retirement.propose", d);
   if (done != null) return new Result(done, true);
   String status = one(c, "SELECT status FROM lab_config_versions WHERE config_id = ?", r -> r.getString(1), configId);
   if (status == null) throw new Refused("not_found");
   if (!"ACTIVE".equals(status)) throw new Refused("config_not_active");
   UUID id = UUID.randomUUID();
   exec(c, "INSERT INTO lab_config_retirements (tenant_id,facility_id,retirement_id,command_id,config_id,source_ref,note,status,proposed_by,proposed_at) VALUES (?,?,?,?,?,?,?,'PROPOSED',?,?)",
    a.tenantId(), a.facilityId(), id, command, configId, sourceRef.strip(), note == null ? null : note.strip(), a.actorId(), now);
   k.outbox(c, a, "lab_config_retirement", id, 1, "lab.retirement.proposed", command, Map.of("retirementId", id.toString(), "configId", configId.toString()));
   k.audit(c, a, ref, command, "lab.retirement.propose", "lab_config_retirement", id, id, d);
   return new Result(id, false);
  });
 }

 /** A different person, or the manager alone while the hospital allows that (V1221), approves (the version is retired in the same transaction) or rejects with a note. */
 public Result reviewRetirement(TrustedAccessContext a, UUID command, UUID retirementId, boolean approve, String note, Instant now) {
  String ref = k.guard(a, "lab:config_review");
  if ((note != null && (note.isBlank() || note.strip().length() > 300)) || (!approve && note == null)) throw new Refused("invalid_config");
  String op = approve ? "lab.retirement.approve" : "lab.retirement.reject";
  String d = digest(op, retirementId.toString(), String.valueOf(note));
  return k.tx(c -> {
   UUID done = k.replay(c, command, op, d);
   if (done != null) return new Result(done, true);
   Object[] row = one(c, "SELECT status, proposed_by, config_id FROM lab_config_retirements WHERE retirement_id = ? FOR UPDATE", r -> new Object[]{r.getString(1), r.getObject(2, UUID.class), r.getObject(3, UUID.class)}, retirementId);
   if (row == null) throw new Refused("not_found");
   if (!"PROPOSED".equals(row[0])) throw new Refused("config_not_proposed");
   if (a.actorId().equals(row[1]) && !LabSettingsService.mayApproveOwn(c, a)) throw new Refused("self_review_refused");
   // The decision is written first: the database lets the version retire only when it finds this approval by the same person.
   exec(c, "UPDATE lab_config_retirements SET status=?, reviewed_by=?, reviewed_at=?, review_note=? WHERE retirement_id=? AND status='PROPOSED'", approve ? "APPROVED" : "REJECTED", a.actorId(), now, note == null ? null : note.strip(), retirementId);
   if (approve) {
    if (exec(c, "UPDATE lab_config_versions SET status='RETIRED', retired_by=?, retired_at=? WHERE config_id=? AND status='ACTIVE'", a.actorId(), now, row[2]) != 1) throw new Refused("config_not_active");
    k.outbox(c, a, "lab_config", (UUID) row[2], 3, "lab.config.retired", command, Map.of("configId", row[2].toString()));
   }
   k.outbox(c, a, "lab_config_retirement", retirementId, 2, approve ? "lab.retirement.approved" : "lab.retirement.rejected", command, Map.of("retirementId", retirementId.toString(), "configId", row[2].toString()));
   k.audit(c, a, ref, command, op, "lab_config_retirement", retirementId, retirementId, d);
   return new Result(retirementId, false);
  });
 }

 /** Proposals to retire: the open ones first, then the latest decisions, with what they would retire. */
 public Map<String, Object> retirements(TrustedAccessContext a) {
  k.guard(a, "lab:read");
  return k.tx(c -> {
   var rows = query(c, "SELECT r.retirement_id,r.config_id,v.config_kind,v.test_code,v.analyte_code,v.unit,v.reason_code,v.display,v.version,r.source_ref,r.note,r.status,r.proposed_by,r.proposed_at,r.reviewed_by,r.reviewed_at,r.review_note,(r.proposed_by = ?) "
     + "FROM lab_config_retirements r JOIN lab_config_versions v ON v.tenant_id=r.tenant_id AND v.facility_id=r.facility_id AND v.config_id=r.config_id ORDER BY (r.status<>'PROPOSED'), r.proposed_at DESC, r.retirement_id LIMIT 500",
    LabRows.map("retirementId", "configId", "kind", "testCode", "analyteCode", "unit", "reasonCode", "display", "version", "sourceRef", "note", "status", "proposedBy", "proposedAt", "reviewedBy", "reviewedAt", "reviewNote", "proposedByMe"), a.actorId());
   LabOrderService.putStaffNames(c, rows, "proposedBy", "proposedByName", "reviewedBy", "reviewedByName");
   boolean own = LabSettingsService.mayApproveOwn(c, a);
   for (var row : rows) row.put("ownProposalAllowed", own);
   Map<String, Object> out = new LinkedHashMap<>();
   out.put("retirements", rows);
   out.put("total", one(c, "SELECT count(*) FROM lab_config_retirements", r -> r.getLong(1)));
   return out;
  });
 }

 /** Retires at once. Only while the hospital switched lab.retireSecondPerson off; otherwise the proposal above is the way (the V1178 trigger checks the same). */
 public Result retire(TrustedAccessContext a, UUID command, UUID configId, Instant now) {
  String ref = k.guard(a, "lab:config_review");
  String d = digest("lab.config.retire", configId.toString());
  return k.tx(c -> {
   UUID done = k.replay(c, command, "lab.config.retire", d);
   if (done != null) return new Result(done, true);
   if (LabSettingsService.current(c).department().retireSecondPerson()) throw new Refused("retirement_proposal_required");
   if (exec(c, "UPDATE lab_config_versions SET status='RETIRED', retired_by=?, retired_at=? WHERE config_id=? AND status='ACTIVE'", a.actorId(), now, configId) != 1) throw new Refused("config_not_active");
   k.outbox(c, a, "lab_config", configId, 3, "lab.config.retired", command, Map.of("configId", configId.toString()));
   k.audit(c, a, ref, command, "lab.config.retire", "lab_config", configId, configId, d);
   return new Result(configId, false);
  });
 }

 /** Every version of a kind (all statuses), newest first. An empty list is the normal state of an unconfigured deployment. */
 public List<Map<String, Object>> list(TrustedAccessContext a, String kind) {
  k.guardSetup(a);
  if (!KINDS.contains(kind)) throw new Refused("invalid_config");
  List<Map<String, Object>> all = k.tx(c -> { boolean own = LabSettingsService.mayApproveOwn(c, a); return query(c, "SELECT config_id,config_kind,test_code,analyte_code,unit,reason_code,display,terminology_system,terminology_code,specimen_type_code,lower_bound,upper_bound,timer_seconds,escalate_to_role_code,version,source_ref,status,proposed_by,proposed_at,reviewed_by,reviewed_at,review_note,required_analytes,section_code,ready_in_minutes,container_text,volume_ml,collection_note,applies_to_sex,age_from_days,age_to_days,includes_lower,includes_upper FROM lab_config_versions WHERE config_kind = ? ORDER BY config_key, version DESC LIMIT 10001", r -> {
   Map<String, Object> m = new LinkedHashMap<>();
   String[] names = {"configId", "kind", "testCode", "analyteCode", "unit", "reasonCode", "display", "terminologySystem", "terminologyCode", "specimenTypeCode", "lowerBound", "upperBound", "timerSeconds", "escalateToRoleCode", "version", "sourceRef", "status", "proposedBy", "proposedAt", "reviewedBy", "reviewedAt", "reviewNote"};
   for (int i = 0; i < names.length; i++) {
    Object v = r.getObject(i + 1);
    m.put(names[i], v instanceof java.sql.Timestamp t ? t.toInstant().toString() : v instanceof java.math.BigDecimal bd ? bd.toPlainString() : v instanceof Integer ? v : v == null ? null : v.toString());
   }
   var panel = r.getArray("required_analytes");
   if (panel != null) m.put("requiredAnalytes", Arrays.asList((String[]) panel.getArray()));
   // Drawn catalogue details of a TEST revision; null when the revision does not carry them.
   m.put("sectionCode", r.getString("section_code"));
   m.put("readyInMinutes", r.getObject("ready_in_minutes"));
   m.put("containerText", r.getString("container_text"));
   var ml = r.getBigDecimal("volume_ml");
   m.put("volumeMl", ml == null ? null : ml.toPlainString());
   m.put("collectionNote", r.getString("collection_note"));
   // The patients a range or critical limit is for; all null = every patient.
   m.put("appliesToSex", r.getString("applies_to_sex"));
   m.put("ageFromDays", r.getObject("age_from_days"));
   m.put("ageToDays", r.getObject("age_to_days"));
   // The value of the limit itself is critical (V1693); false for every other kind.
   m.put("includesLower", r.getBoolean("includes_lower"));
   m.put("includesUpper", r.getBoolean("includes_upper"));
   // Whether the proposer may decide on it is the setting lab.managerMayApproveOwnProposal (enforced on review); the flag tells the screen whose it is.
   m.put("proposedByMe", a.actorId().toString().equals(m.get("proposedBy")));
   m.put("ownProposalAllowed", own);
   return m;
  }, kind); });
  // Every version is given (83 tests, each with its reference and critical limits), or the read is refused: a cut catalogue would hide a test.
  if (all.size() > 10_000) throw new Refused("list_too_long");
  return all;
 }

 // ---- internal lookups used by the other services (inside their transaction) ----
 /**
  * The ACTIVE range or critical limit of one line for this patient. A row for the patient's sex or age band comes before the row for every patient; between bands
  * the one with the sex, then the narrowest, is taken. A band is never used for a patient whose sex or age is not recorded.
  */
 static Object[] activeFor(Connection c, String kind, String test, String analyte, String unit, String sex, Integer ageDays) throws java.sql.SQLException {
  return one(c, "SELECT config_id, lower_bound, upper_bound, includes_lower, includes_upper FROM lab_config_versions WHERE config_kind = ? AND test_code = ? AND analyte_code = ? AND unit = ? AND status = 'ACTIVE' "
    + "AND (applies_to_sex IS NULL OR applies_to_sex = ?::text) AND (age_from_days IS NULL OR age_from_days <= ?::integer) AND (age_to_days IS NULL OR age_to_days >= ?::integer) "
    + "ORDER BY (applies_to_sex IS NULL AND age_from_days IS NULL AND age_to_days IS NULL), (applies_to_sex IS NULL), coalesce(age_to_days, 55000) - coalesce(age_from_days, 0), config_id LIMIT 1",
   r -> new Object[]{r.getObject(1, UUID.class), r.getBigDecimal(2), r.getBigDecimal(3), r.getBoolean(4), r.getBoolean(5)}, kind, test, analyte, unit, sex, ageDays, ageDays);
 }
 /** The ACTIVE row for an exact key, or null. There is never a fallback to a "nearest" or "default" row. */
 static Object[] active(Connection c, String kind, String test, String analyte, String unit, String reason) throws java.sql.SQLException {
  return one(c, "SELECT config_id, lower_bound, upper_bound, timer_seconds, escalate_to_role_code, specimen_type_code FROM lab_config_versions WHERE config_key = ? AND status = 'ACTIVE'",
   r -> new Object[]{r.getObject(1, UUID.class), r.getBigDecimal(2), r.getBigDecimal(3), (Integer) r.getObject(4), r.getString(5), r.getString(6)}, key(kind, test, analyte, unit, reason));
 }
}
