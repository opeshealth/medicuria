package org.medicuria.signin;

import jakarta.servlet.http.HttpServletRequest;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Types;
import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Adding a staff member who can sign in (contracts/openapi/medicuria-staff-signin-v1.yaml, /internal/workforce/staff-... and
 * /internal/entitlements; owner order 22 December 2026): create, second-person decision, one-time password, more jobs, account state.
 *
 * <p>The rules are in the database functions of services/identity/db/staff_onboarding_v1.sql: the caller's own administrator authority, nobody
 * on their own account, a second person of the kind the hospital chose (Human Resources by default, staff_account_approval_v1.sql) before
 * anything gives access, audit, outbox and the notices in the same transaction, replay of a command id. This
 * class passes values, words the answer and joins the two databases' halves of an account's state. A hospital's first administrators are named
 * by its installation; no call here names one.
 *
 * <p>Callers: the web server with the back-channel secret (it sends the signed-in person's own reference and facility from the verified
 * session), and for /internal/entitlements only the sign-in issuer with its redeem secret.
 */
@RestController
class StaffAccountController {
  private static final Pattern JOB = Pattern.compile("([A-Z][A-Z0-9_]{2,47})(:head)?");
  private static final Pattern REF = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
  private static final int LIST_LIMIT = 500;

  /** What this class needs from the sign-in database; tests give their own. */
  interface SignIns {
    String accountIdPrefix() throws Exception;
    String accountApprover() throws Exception;
    int highestSequence(String prefix) throws Exception;
    boolean staffIdUsed(String staffId) throws Exception;
    /** resetReason null: only until the person has their own password. With a reason their own password and PIN are replaced. */
    CredentialStore.OneTimePassword issue(String staffId, UUID person, boolean passwordOnly, UUID issuer, UUID command, String resetReason) throws Exception;
    void unlock(String staffId, UUID by, String reason) throws Exception;
    void resetPin(String staffId, UUID by, String reason) throws Exception;
    Map<UUID, CredentialStore.FirstSignIn> firstSignIns(Collection<UUID> people) throws Exception;
    Map<UUID, String> staffIds(Collection<UUID> people) throws Exception;
    void endSessions(UUID person, String why) throws Exception;
  }

  private final StaffAdminController identity;
  private final SignIns signIns;
  private final java.util.function.Supplier<UUID> cell;
  private final java.util.function.Predicate<String> webServer, issuer;

  @org.springframework.beans.factory.annotation.Autowired
  StaffAccountController(SignInServer server, StaffAdminController identity) {
    this(server::cell, server::backChannelCaller, server::issuerCaller, identity, of(server.store(), server::cell));
  }
  /** For tests: the cell, the two caller checks and the sign-in database given directly. */
  StaffAccountController(java.util.function.Supplier<UUID> cell, java.util.function.Predicate<String> webServer, java.util.function.Predicate<String> issuer,
      StaffAdminController identity, SignIns signIns) {
    this.cell = cell; this.webServer = webServer; this.issuer = issuer; this.identity = identity; this.signIns = signIns;
  }
  static SignIns of(CredentialStore store, java.util.function.Supplier<UUID> cell) {
    return new SignIns() {
      public String accountIdPrefix() throws Exception { return store.accountIdPrefix(cell.get()); }
      public String accountApprover() throws Exception { return store.accountApprover(cell.get()); }
      public int highestSequence(String prefix) throws Exception { return store.highestSequence(cell.get(), prefix); }
      public boolean staffIdUsed(String staffId) throws Exception { return store.staffIdUsed(cell.get(), staffId); }
      public CredentialStore.OneTimePassword issue(String staffId, UUID person, boolean passwordOnly, UUID by, UUID command, String resetReason) throws Exception {
        return store.issueOneTimePassword(cell.get(), staffId, person, passwordOnly, by, command, resetReason, Instant.now());
      }
      public void unlock(String staffId, UUID by, String reason) throws Exception { store.adminUnlock(cell.get(), staffId, by, reason); }
      public void resetPin(String staffId, UUID by, String reason) throws Exception { store.adminResetPin(cell.get(), staffId, by, reason); }
      public Map<UUID, CredentialStore.FirstSignIn> firstSignIns(Collection<UUID> people) throws Exception { return store.firstSignIns(cell.get(), people); }
      public Map<UUID, String> staffIds(Collection<UUID> people) throws Exception { return store.staffIds(cell.get(), people); }
      public void endSessions(UUID person, String why) throws Exception { store.endSessions(cell.get(), person, Instant.now(), why); }
    };
  }

  // ---- values, answers and refusals ------------------------------------------------------------------------------------------

  /** The fields of one call. The form body is read as UTF-8, whatever the container's default, so names keep their accents. */
  record Form(String auth, Map<String, List<String>> values) {
    static Form of(HttpServletRequest q) {
      try { q.setCharacterEncoding("UTF-8"); } catch (java.io.UnsupportedEncodingException e) { throw new IllegalStateException(e); }
      Map<String, List<String>> m = new HashMap<>();
      q.getParameterMap().forEach((k, v) -> m.put(k, List.of(v)));
      return new Form(q.getHeader("Authorization"), m);
    }
    String text(String key) { var v = values.get(key); return v == null || v.isEmpty() || v.get(0).isBlank() ? null : v.get(0).strip(); }
    UUID ref(String key) {
      String v = text(key);
      if (v == null || !REF.matcher(v).matches()) throw new Bad(400, "invalid_request");
      return UUID.fromString(v);
    }
    boolean flag(String key) {
      String v = text(key);
      if (!"true".equals(v) && !"false".equals(v)) throw new Bad(400, "invalid_request");
      return "true".equals(v);
    }
    /** An instant with its offset (2026-12-23T00:00:00+01:00); the screen knows the hospital's time zone, this service does not guess it. */
    OffsetDateTime time(String key) {
      String v = text(key);
      if (v == null) return null;
      try { return OffsetDateTime.parse(v).withOffsetSameInstant(ZoneOffset.UTC); } catch (java.time.DateTimeException e) { throw new Bad(422, "invalid_date"); }
    }
    /** A text of at most max characters without control characters; anything else is refused with 422. */
    String limited(String key, int max) {
      String v = text(key);
      if (v != null && (v.length() > max || v.chars().anyMatch(ch -> ch < 32 || ch == 127))) throw new Bad(422, "invalid_request");
      return v;
    }
  }
  static final class Bad extends RuntimeException {
    final int status;
    Bad(int status, String code) { super(code, null, false, false); this.status = status; }
  }

  private static ResponseEntity<String> answer(int status, Map<String, Object> body) {
    return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).header("Content-Type", "application/json")
        .body(EmergencyAccessOverviewController.json(body));
  }

  /** The database's error words of staff_onboarding_v1.sql and job_roles_v1.sql; the ones shared with drawing 15 are worded there. */
  static ResponseEntity<String> refused(SQLException e) {
    String m = String.valueOf(e.getMessage());
    record Known(String word, int status, String code) {}
    for (var k : List.of(new Known("APPROVER_DENIED:HUMAN_RESOURCES", 403, "human_resources_approves"),
        new Known("APPROVER_DENIED:SECOND_ADMINISTRATOR", 403, "second_administrator_approves"), new Known("SELF_GRANT_FORBIDDEN", 403, "maker_checker_required"), new Known("JOB_NOT_FOUND", 422, "unknown_job"),
        new Known("JOB_CONFLICT", 409, "job_conflict"), new Known("STAFF_ID_TAKEN", 409, "staff_id_taken"), new Known("STAFF_ID_INVALID", 422, "invalid_staff_id"),
        new Known("ASSIGNMENT_IN_THE_PAST", 422, "invalid_dates"), new Known("REQUEST_EXPIRED", 409, "request_expired"),
        new Known("ASSIGNMENT_NOT_FOUND", 404, "not_found"), new Known("ACCOUNT_NOT_ACTIVE", 409, "account_not_active"),
        new Known("NO_APPROVED_JOB", 409, "no_approved_job"), new Known("TOO_MANY_PERMISSIONS", 422, "too_many_permissions"))) {
      if (m.contains(k.word())) return answer(k.status(), Map.of("error", k.code()));
    }
    return StaffAdminController.refused(e);
  }

  @FunctionalInterface private interface Step { ResponseEntity<String> run(UUID actor, UUID facility) throws Exception; }
  /** The web server only; the person and facility it names come from the verified session. */
  private ResponseEntity<String> asAdministrator(Form f, Step step) {
    if (!webServer.test(f.auth())) return answer(401, Map.of("error", "unauthorized"));
    if (!identity.configured()) return answer(503, Map.of("error", "not_configured"));
    try { return step.run(f.ref("actor_ref"), f.ref("facility_id")); }
    catch (Bad b) { return answer(b.status, Map.of("error", b.getMessage())); }
    catch (CredentialStore.NotIssued n) { return answer(409, Map.of("error", n.getMessage())); }
    catch (SQLException e) { return refused(e); }
    catch (Exception e) {
      System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "staff account step failed (" + e.getClass().getSimpleName() + ")");
      return answer(503, Map.of("error", "unavailable"));
    }
  }
  private static String one(Connection c, String sql, Object... args) throws SQLException {
    try (var s = c.prepareStatement(sql)) {
      for (int i = 0; i < args.length; i++) {
        if (args[i] == null) s.setNull(i + 1, Types.NULL); else s.setObject(i + 1, args[i]);
      }
      try (var r = s.executeQuery()) { return r.next() ? r.getString(1) : null; }
    }
  }
  private static UUID path(String id) {
    if (id == null || !REF.matcher(id).matches()) throw new Bad(404, "not_found");
    return UUID.fromString(id);
  }

  // ---- reads -----------------------------------------------------------------------------------------------------------------

  /** The jobs this administrator can give in the facility. */
  @GetMapping("/internal/workforce/staff-jobs")
  ResponseEntity<String> jobs(HttpServletRequest q) { return jobs(Form.of(q)); }
  ResponseEntity<String> jobs(Form f) {
    return asAdministrator(f, (actor, fac) -> answer(200, Map.of("jobs", new AdminSettingsStore.RawJson(
        identity.inTx(fac, c -> one(c, "SELECT medicuria_identity.staff_jobs(?,?,?)::text", cell.get(), fac, actor))))));
  }

  /** The staff accounts of the facility, waiting requests included, with the rule for who approves the next one. */
  @GetMapping("/internal/workforce/staff-accounts")
  ResponseEntity<String> accounts(HttpServletRequest q) { return accounts(Form.of(q)); }
  ResponseEntity<String> accounts(Form f) {
    return asAdministrator(f, (actor, fac) -> {
      var accounts = read(actor, fac, null);
      String approver = signIns.accountApprover();
      String approvers = identity.inTx(fac, c -> one(c, "SELECT medicuria_identity.staff_approver_count(?,?,?,?)::text", cell.get(), fac, actor, approver));
      Map<String, Object> out = new LinkedHashMap<>();
      // The rule for the next request, and how many people could decide a request of this person: 0 is said on the screen, before anyone waits.
      out.put("accounts", accounts); out.put("approver", approver); out.put("approvers", Integer.parseInt(approvers)); out.put("limit", LIST_LIMIT);
      return answer(200, out);
    });
  }

  @GetMapping("/internal/workforce/staff-accounts/{accountId}")
  ResponseEntity<String> account(HttpServletRequest q, @PathVariable String accountId) { return account(Form.of(q), accountId); }
  ResponseEntity<String> account(Form f, String accountId) {
    return asAdministrator(f, (actor, fac) -> one(actor, fac, path(accountId), 200));
  }
  private static final java.util.regex.Pattern STAFF_ID = java.util.regex.Pattern.compile("^[A-Z]{2,6}-[0-9]{6}-[0-9]$");
  /**
   * Which decisions the hospital picked jobs for would be left without anybody once this account, this person (by staff ID) or this one job ends
   * (picked_jobs_v1.sql). Said before the press; it never stops the step. Names of decisions only.
   */
  @GetMapping("/internal/workforce/staff-picks/{kind}/{ref}")
  ResponseEntity<String> picks(HttpServletRequest q, @PathVariable String kind, @PathVariable String ref) { return picks(Form.of(q), kind, ref); }
  ResponseEntity<String> picks(Form f, String kind, String ref) {
    return asAdministrator(f, (actor, fac) -> {
      String what = switch (kind) { case "account" -> "ACCOUNT"; case "job" -> "JOB"; case "staff" -> "STAFF"; default -> throw new Bad(404, "not_found"); };
      if (!("STAFF".equals(what) ? STAFF_ID : REF).matcher(ref).matches()) throw new Bad(404, "not_found");
      return answer(200, Map.of("leftWithout", new AdminSettingsStore.RawJson(
          identity.inTx(fac, c -> one(c, "SELECT medicuria_identity.picks_left_without(?,?,?,?,?)::text", cell.get(), fac, actor, what, ref)))));
    });
  }
  private ResponseEntity<String> one(UUID actor, UUID fac, UUID account, int status) throws Exception {
    var found = read(actor, fac, account);
    return found.isEmpty() ? answer(404, Map.of("error", "not_found")) : answer(status, Map.of("account", found.get(0)));
  }

  private static final int NAMES_LIMIT = 200;
  /**
   * Name and staff ID of the people named in the call, for the lines of the activity log, and nothing else about them. The web server calls this
   * only with the people and the facility the audit service answered for the signed-in person (POST /api/v1/audit/activity/people): that service
   * holds the right to the log and knows which lines a head of department may see. Not in the browser's list of paths (workforce-proxy.mjs).
   */
  @PostMapping("/internal/workforce/staff-names")
  ResponseEntity<String> names(HttpServletRequest q) { return names(Form.of(q)); }
  ResponseEntity<String> names(Form f) {
    if (!webServer.test(f.auth())) return answer(401, Map.of("error", "unauthorized"));
    if (!identity.configured()) return answer(503, Map.of("error", "not_configured"));
    try {
      UUID fac = f.ref("facility_id");
      var asked = f.values().getOrDefault("user_ref", List.of());
      if (asked.isEmpty() || asked.size() > NAMES_LIMIT || asked.stream().anyMatch(x -> !REF.matcher(x).matches())) throw new Bad(400, "invalid_request");
      var people = new LinkedHashSet<UUID>();
      asked.forEach(x -> people.add(UUID.fromString(x)));
      record Line(UUID person, String name, String staffId) {}
      List<Line> found = new ArrayList<>();
      identity.inTx(fac, c -> {
        try (var s = c.prepareStatement("SELECT user_ref,person_name,staff_id FROM medicuria_identity.staff_line_names(?,?,?)")) {
          s.setObject(1, cell.get()); s.setObject(2, fac); s.setArray(3, c.createArrayOf("uuid", people.toArray()));
          try (var r = s.executeQuery()) { while (r.next()) found.add(new Line(r.getObject(1, UUID.class), r.getString(2), r.getString(3))); }
        }
        return "";
      });
      var ids = signIns.staffIds(found.stream().map(Line::person).toList());
      List<Object> out = new ArrayList<>();
      for (var l : found) {
        // The staff ID the person signs in with now; an account that never signed in has the one it was made with.
        String staffId = ids.getOrDefault(l.person(), l.staffId());
        if (l.name() == null && staffId == null) continue;
        Map<String, Object> m = new LinkedHashMap<>();
        m.put("user_ref", l.person().toString()); m.put("name", l.name()); m.put("staff_id", staffId);
        out.add(m);
      }
      return answer(200, Map.of("people", out));
    }
    catch (Bad b) { return answer(b.status, Map.of("error", b.getMessage())); }
    catch (SQLException e) { return refused(e); }
    catch (Exception e) {
      System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "staff names could not be read (" + e.getClass().getSimpleName() + ")");
      return answer(503, Map.of("error", "unavailable"));
    }
  }

  /** One account as the identity database tells it, before the sign-in half is added. */
  private record Known(UUID person, String status, boolean running, boolean waiting, List<String> steps, String json) {}
  /** Joins the two halves of an account: person, status and jobs from the identity database, password state from the sign-in database. No secret is read. */
  private List<Object> read(UUID actor, UUID fac, UUID account) throws Exception {
    List<Known> known = new ArrayList<>();
    identity.inTx(fac, c -> {
      try (var s = c.prepareStatement("SELECT e->>'user_ref',e->>'account_status',EXISTS(SELECT 1 FROM jsonb_array_elements(e->'jobs') j WHERE j->>'status'='ACTIVE'),"
          + "EXISTS(SELECT 1 FROM jsonb_array_elements(e->'jobs') j WHERE j->>'status'='NOT_STARTED'),"
          + "ARRAY(SELECT x FROM jsonb_array_elements_text(e->'clinical_steps') x ORDER BY x),(e-'clinical_steps')::text "
          + "FROM jsonb_array_elements(medicuria_identity.staff_accounts(?,?,?,?::uuid,?)) e")) {
        s.setObject(1, cell.get()); s.setObject(2, fac); s.setObject(3, actor); s.setString(4, account == null ? null : account.toString()); s.setInt(5, LIST_LIMIT);
        try (var r = s.executeQuery()) {
          while (r.next()) known.add(new Known(UUID.fromString(r.getString(1)), r.getString(2), r.getBoolean(3), r.getBoolean(4),
              List.of((String[]) r.getArray(5).getArray()), r.getString(6)));
        }
      }
      return "";
    });
    var first = signIns.firstSignIns(known.stream().map(Known::person).toList());
    Instant now = Instant.now();
    List<Object> out = new ArrayList<>();
    for (var k : known) {
      var s = first.get(k.person());
      Map<String, Object> more = new LinkedHashMap<>();
      more.put("state", state(k.status(), k.running(), k.waiting(), s));
      more.put("one_time_password", oneTimePassword(s, now));
      more.put("sign_in_locked", s != null && s.locked());
      more.put("one_time_password_expires_at", s == null || s.ownPasswordSet() || s.oneTimePasswordExpiresAt() == null ? null : s.oneTimePasswordExpiresAt().toString());
      more.put("still_needed", k.steps().stream().map(StaffAccountController::step).toList());
      // Both halves are JSON objects: the first loses its closing brace, the second its opening one.
      out.add(new AdminSettingsStore.RawJson(k.json().substring(0, k.json().length() - 1) + "," + EmergencyAccessOverviewController.json(more).substring(1)));
    }
    return out;
  }
  /** The one word the screen shows for an account. */
  static String state(String account, boolean jobRunning, boolean jobWaiting, CredentialStore.FirstSignIn s) {
    return switch (account) {
      case "PENDING_VERIFICATION" -> "waiting_for_approval";
      case "REJECTED" -> "refused";
      case "SUSPENDED" -> "suspended";
      case "CLOSED" -> "closed";
      // An approved account without a job running now cannot sign in, whatever its password.
      case "ACTIVE" -> !jobRunning ? (jobWaiting ? "not_started" : "no_current_job") : s != null && s.ownPasswordSet() ? "active" : "ready_for_first_sign_in";
      default -> "closed";
    };
  }
  static String oneTimePassword(CredentialStore.FirstSignIn s, Instant now) {
    if (s == null) return "none";
    if (s.ownPasswordSet()) return "used";
    return s.oneTimePasswordExpiresAt() != null && !now.isBefore(s.oneTimePasswordExpiresAt()) ? "expired" : "issued";
  }

  /**
   * What the person still needs before clinical work, with the existing clinical-core command that records it. This service has no access to the
   * clinical database, so it says what the job needs and where to look, never that it is done. None of it is given with the job.
   */
  private static Map<String, Object> step(String code) {
    String practitioner = "GET /api/v1/clinical/practitioners/{user_ref}";
    String[] how = switch (code) {
      case "PRACTITIONER_REGISTRATION" -> new String[] {"POST /api/v1/clinical/practitioners, then /practitioners/{user_ref}/credentials and /practitioner-credentials/{id}/verification by a second person", practitioner};
      case "NOTE_SIGNING_AUTHORITY", "MEDICATION_AUTHORITY", "RESULT_AUTHORITY" -> new String[] {"POST /api/v1/clinical/authority-grants", practitioner};
      case "WARD_ASSIGNMENT" -> new String[] {"POST /api/v1/clinical/adt/wards/{wardId}/staff-grants", "GET /api/v1/clinical/adt/wards/{wardId}/staff-grants"};
      default -> new String[] {"", ""};
    };
    Map<String, Object> m = new LinkedHashMap<>();
    m.put("code", code); m.put("status", "check_in_clinical_service"); m.put("recorded_by", how[0]); m.put("check", how[1]);
    return m;
  }

  private static final Pattern DEPARTMENT_LETTERS = Pattern.compile("[A-Z]{2,6}");

  // ---- steps -----------------------------------------------------------------------------------------------------------------

  /** First person: the account and its jobs, waiting for a second person. The same command id returns the same person and staff ID. */
  @PostMapping("/internal/workforce/staff-accounts")
  ResponseEntity<String> create(HttpServletRequest q) { return create(Form.of(q)); }
  ResponseEntity<String> create(Form f) {
    return asAdministrator(f, (actor, fac) -> {
      UUID command = f.ref("command_id"), department = f.ref("department_id");
      String given = f.limited("given_name", 120), family = f.limited("family_name", 120), typed = f.limited("staff_id", 40);
      if (given == null || family == null || given.contains("|") || family.contains("|")) throw new Bad(422, "name_required");
      String staffId = typed == null ? null : StaffId.normalise(typed).orElseThrow(() -> new Bad(422, "invalid_staff_id"));
      String jobs = jobsJson(f.values().get("job"));
      OffsetDateTime from = f.time("starts_at"), until = f.time("ends_at");
      String approver = signIns.accountApprover(), departmentName = f.limited("department_name", 120);
      // A person whose HR file has no staff ID yet gets the letters of the department (HR setting). HR counts from 1001 and this service from 500001, so
      // that the two never give one ID to two people.
      String letters = f.limited("staff_id_letters", 6);
      if (letters != null && !DEPARTMENT_LETTERS.matcher(letters).matches()) throw new Bad(422, "invalid_staff_id");
      String prefix = letters == null ? signIns.accountIdPrefix() : letters;
      int floor = letters == null ? signIns.highestSequence(prefix) : Math.max(signIns.highestSequence(prefix), 500_000);
      boolean used = staffId != null && signIns.staffIdUsed(staffId);
      String account = identity.inTx(fac, c -> one(c, "SELECT medicuria_identity.create_staff_account(?,?,?,?,?,?,?::text,?,?,?,?,?::jsonb,?::timestamptz,?::timestamptz,?,?::text)::text",
          command, cell.get(), fac, actor, given, family, staffId, used, prefix, floor, department, jobs, from, until, approver, departmentName));
      return one(actor, fac, UUID.fromString(account), 200);
    });
  }
  /** JOB_NURSE, or JOB_NURSE:head for the head of the department; one to five, each once. */
  static String jobsJson(List<String> jobs) {
    if (jobs == null || jobs.isEmpty() || jobs.size() > 5) throw new Bad(422, "job_required");
    List<Object> out = new ArrayList<>();
    Set<String> seen = new HashSet<>();
    for (String j : jobs) {
      var m = JOB.matcher(j == null ? "" : j.strip());
      if (!m.matches()) throw new Bad(422, "unknown_job");
      if (!seen.add(m.group(1))) throw new Bad(422, "invalid_request");
      Map<String, Object> o = new LinkedHashMap<>();
      o.put("code", m.group(1)); o.put("head", m.group(2) != null);
      out.add(o);
    }
    return EmergencyAccessOverviewController.json(out);
  }

  /** Second person, of the kind stamped on the request: approves or refuses the account with its waiting jobs. */
  @PostMapping("/internal/workforce/staff-accounts/{accountId}/decision")
  ResponseEntity<String> decide(HttpServletRequest q, @PathVariable String accountId) { return decide(Form.of(q), accountId); }
  ResponseEntity<String> decide(Form f, String accountId) {
    return asAdministrator(f, (actor, fac) -> {
      UUID account = path(accountId), command = f.ref("command_id");
      boolean approve = f.flag("approve");
      String note = f.limited("note", 500);
      identity.inTx(fac, c -> one(c, "SELECT medicuria_identity.decide_staff_account(?,?,?,?,?,?,?::text)", command, cell.get(), fac, account, actor, approve, note));
      return one(actor, fac, account, 200);
    });
  }

  /** The person behind an account, when this administrator may help them sign in: active account, approved job, never oneself (identity database). */
  private record Helped(UUID person, String staffId, boolean passwordOnly) {}
  private Helped helped(UUID actor, UUID fac, UUID account) throws Exception {
    Helped[] who = new Helped[1];
    identity.inTx(fac, c -> {
      try (var s = c.prepareStatement("SELECT a->>'subject',a->>'staff_id',a->>'password_only' FROM medicuria_identity.staff_account_for_password(?,?,?,?) a")) {
        s.setObject(1, cell.get()); s.setObject(2, fac); s.setObject(3, account); s.setObject(4, actor);
        try (var r = s.executeQuery()) { r.next(); who[0] = new Helped(UUID.fromString(r.getString(1)), r.getString(2), Boolean.parseBoolean(r.getString(3))); }
      }
      return "";
    });
    return who[0];
  }
  private static String reason(Form f) {
    String v = f.limited("reason", 300);
    if (v == null || v.length() < 5) throw new Bad(422, "reason_required");
    return v;
  }

  /** Ends a lock and the count of wrong tries. A repeated call changes nothing. An account of somebody who left is refused by the identity database. */
  @PostMapping("/internal/workforce/staff-accounts/{accountId}/unlock")
  ResponseEntity<String> unlock(HttpServletRequest q, @PathVariable String accountId) { return unlock(Form.of(q), accountId); }
  ResponseEntity<String> unlock(Form f, String accountId) { return help(f, accountId, signIns::unlock); }

  /** The person signs in with their password and chooses a new PIN. */
  @PostMapping("/internal/workforce/staff-accounts/{accountId}/pin-reset")
  ResponseEntity<String> resetPin(HttpServletRequest q, @PathVariable String accountId) { return resetPin(Form.of(q), accountId); }
  ResponseEntity<String> resetPin(Form f, String accountId) { return help(f, accountId, signIns::resetPin); }

  @FunctionalInterface private interface Help { void give(String staffId, UUID by, String reason) throws Exception; }
  private ResponseEntity<String> help(Form f, String accountId, Help help) {
    return asAdministrator(f, (actor, fac) -> {
      UUID account = path(accountId);
      String why = reason(f);
      var who = helped(actor, fac, account);
      if (!signIns.firstSignIns(List.of(who.person())).containsKey(who.person())) throw new CredentialStore.NotIssued("no_sign_in_yet");
      help.give(who.staffId(), actor, why);
      return one(actor, fac, account, 200);
    });
  }

  /**
   * The one-time password, shown in this answer only. Asking again (new command id) replaces it, until the person has set their own. With
   * reset=true and a reason it also replaces the password and PIN of a person who can no longer get in, and ends their sessions.
   */
  @PostMapping("/internal/workforce/staff-accounts/{accountId}/one-time-password")
  ResponseEntity<String> oneTimePassword(HttpServletRequest q, @PathVariable String accountId) { return oneTimePassword(Form.of(q), accountId); }
  ResponseEntity<String> oneTimePassword(Form f, String accountId) {
    return asAdministrator(f, (actor, fac) -> {
      UUID account = path(accountId), command = f.ref("command_id");
      String why = f.text("reset") != null && f.flag("reset") ? reason(f) : null;
      var who = helped(actor, fac, account);
      var otp = signIns.issue(who.staffId(), who.person(), who.passwordOnly(), actor, command, why);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("staff_id", who.staffId()); out.put("one_time_password", otp.value()); out.put("expires_at", otp.expiresAt().toString());
      return answer(200, out);
    });
  }

  /** Another job for an approved person, waiting for a second person. The assignment id is the command id. */
  @PostMapping("/internal/workforce/staff-accounts/{accountId}/jobs")
  ResponseEntity<String> addJob(HttpServletRequest q, @PathVariable String accountId) { return addJob(Form.of(q), accountId); }
  ResponseEntity<String> addJob(Form f, String accountId) {
    return asAdministrator(f, (actor, fac) -> {
      UUID account = path(accountId), command = f.ref("command_id"), department = f.ref("department_id");
      var m = JOB.matcher(Objects.requireNonNullElse(f.text("job"), ""));
      if (!m.matches()) throw new Bad(422, "unknown_job");
      OffsetDateTime from = f.time("starts_at"), until = f.time("ends_at");
      String approver = signIns.accountApprover(), departmentName = f.limited("department_name", 120);
      identity.inTx(fac, c -> one(c, "SELECT medicuria_identity.propose_staff_job(?,?,?,?,?,?,?,?,?::timestamptz,?::timestamptz,?,?::text)", command, cell.get(), fac, account, actor,
          m.group(1), department, m.group(2) != null, from, until, approver, departmentName));
      return one(actor, fac, account, 200);
    });
  }

  /** Approves or refuses a job that waits. The rules are in the database function decide_staff_job. */
  @PostMapping("/internal/workforce/staff-job-assignments/{assignmentId}/decision")
  ResponseEntity<String> decideJob(HttpServletRequest q, @PathVariable String assignmentId) { return decideJob(Form.of(q), assignmentId); }
  ResponseEntity<String> decideJob(Form f, String assignmentId) {
    return asAdministrator(f, (actor, fac) -> {
      UUID assignment = path(assignmentId), command = f.ref("command_id");
      boolean approve = f.flag("approve");
      String note = f.limited("note", 500);
      return changed(identity.inTx(fac, c -> one(c, "SELECT medicuria_identity.decide_staff_job(?,?,?,?,?,?,?::text)", command, cell.get(), fac, assignment, actor, approve, note)), "job given");
    });
  }

  /** Whoever prepares staff accounts (or may revoke) takes a job away, with a reason, never their own; effective at once, and Human Resources are told. */
  @PostMapping("/internal/workforce/staff-job-assignments/{assignmentId}/end")
  ResponseEntity<String> endJob(HttpServletRequest q, @PathVariable String assignmentId) { return endJob(Form.of(q), assignmentId); }
  ResponseEntity<String> endJob(Form f, String assignmentId) {
    return asAdministrator(f, (actor, fac) -> {
      UUID assignment = path(assignmentId), command = f.ref("command_id");
      String reason = f.limited("reason", 500);
      return changed(identity.inTx(fac, c -> one(c, "SELECT medicuria_identity.end_staff_job(?,?,?,?,?,?::text)", command, cell.get(), fac, assignment, actor, reason)), "job ended");
    });
  }
  /**
   * After the change is committed: the person's sessions end, so their next sign-in carries the new rights. sessions_ended false (logged) means
   * an open session keeps its rights until its token ends; a repeat of the same command tries again.
   */
  private ResponseEntity<String> changed(String result, String why) {
    String[] r = result.split(" ");
    boolean ended = true;
    if (!"REJECTED".equals(r[0])) {
      try { signIns.endSessions(UUID.fromString(r[1]), why); }
      catch (Exception e) {
        ended = false;
        System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "sessions not ended after a job change (" + e.getClass().getSimpleName() + ")");
      }
    }
    Map<String, Object> out = new LinkedHashMap<>();
    out.put("status", r[0]); out.put("sessions_ended", ended);
    return answer(200, out);
  }

  // ---- the sign-in issuer ----------------------------------------------------------------------------------------------------

  /**
   * The rights of one person now, from their approved running jobs, as one line in the form of the issuer's personas file plus the grant
   * revision and the end of the access. 404 no_access means refuse; so does any other answer than 200.
   * With jobs=1 the line ends with one field more, the codes of those jobs (JOB_PHARMACIST,...). An issuer that does not ask gets the line as
   * before, and so does everybody while staff_current_jobs_v1.sql is not installed.
   */
  @PostMapping("/internal/entitlements")
  ResponseEntity<String> entitlements(HttpServletRequest q) { return entitlements(Form.of(q)); }
  ResponseEntity<String> entitlements(Form f) {
    if (!issuer.test(f.auth())) return answer(401, Map.of("error", "unauthorized"));
    if (!identity.configured()) return answer(503, Map.of("error", "not_configured"));
    try {
      UUID person = f.ref("user_ref");
      boolean jobs = "1".equals(f.text("jobs"));
      String line = identity.inTx(person, c -> {
        String rights = one(c, "SELECT medicuria_identity.staff_entitlements(?,?)", cell.get(), person);
        return rights == null || !jobs ? rights : rights + currentJobs(c, UUID.fromString(rights.split("\\|", -1)[4]), person);
      });
      if (line == null) return answer(404, Map.of("error", "no_access"));
      return ResponseEntity.ok().cacheControl(CacheControl.noStore()).header("Content-Type", "text/plain;charset=UTF-8").body(line);
    } catch (Bad b) { return answer(b.status, Map.of("error", b.getMessage()));
    } catch (SQLException e) {
      System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "entitlements unreadable (" + e.getSQLState() + ")");
      return answer(503, Map.of("error", "unavailable"));
    }
  }

  /** Most job codes a token names; the pharmacy and the clinical service refuse a longer list. */
  static final int MOST_JOBS = 20;
  /** "|JOB_A,JOB_B" from the approved jobs running now, or "" when the identity database cannot say. The rights never depend on it. */
  private String currentJobs(java.sql.Connection c, UUID facility, UUID person) throws SQLException {
    if (!"true".equals(one(c, "SELECT (to_regprocedure('medicuria_identity.staff_current_jobs(uuid,uuid,uuid)') IS NOT NULL)::text"))) return "";
    one(c, "SELECT set_config('medicuria.facility',?,true)", facility.toString());
    String codes = one(c, "SELECT array_to_string(medicuria_identity.staff_current_jobs(?,?,?),',')", cell.get(), facility, person);
    if (codes == null) return "|";
    if (codes.split(",").length <= MOST_JOBS) return "|" + codes;
    System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "a person holds more than " + MOST_JOBS + " jobs; the token names none");
    return "|";
  }
}
