package org.medicuria.signin;

import java.sql.Array;
import java.sql.Connection;
import java.sql.SQLException;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Staff account and role lifecycle for drawing 15 (contracts/openapi/medicuria-staff-signin-v1.yaml, /internal/workforce/...). The identity
 * deployable's home for what the web app's screens route did in SQL (ADR-backend-shape-2026-12-13, addendum 2026-12-19).
 *
 * <p>Caller: the web server only, with the back-channel secret. It sends the signed-in person's own reference (actor_ref) and facility after
 * checking the session. Every rule is in the database functions of services/identity/db/m33_account_lifecycle_v1.sql: the person's M33
 * authority, nobody acting on their own account, a second person for anything that gives access back, the hash-chained audit and the outbox
 * row in the same transaction, and replay of the same command_id. This class only passes values and words the answer.
 *
 * <p>Database: MEDICURIA_SIGNIN_IDENTITY_SCREENS_JDBC_URL, _DB_USER, _DB_PASSWORD (a login that may SET ROLE
 * medicuria_identity_m33_screens_runtime); unset answers 503 not_configured. Bodies are form-encoded (the service carries no JSON library).
 */
@RestController
class StaffAdminController {
  private static final Pattern REF = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
  private static final Pattern CODE = Pattern.compile("[a-z][a-z0-9_.:-]{1,63}");
  private static final String ROLE = "medicuria_identity_m33_screens_runtime";
  private final java.util.function.Supplier<UUID> cell;
  private final java.util.function.Predicate<String> caller;
  /** Ends a person's existing sessions (sign-in database, V405 stamp) after their account is suspended or closed. */
  @FunctionalInterface interface SessionEnder { void end(UUID cell, UUID userRef) throws Exception; }
  private volatile SessionEnder ender = (c, u) -> {};
  StaffAdminController endingSessionsWith(SessionEnder e) { this.ender = Objects.requireNonNull(e); return this; }
  /** Blocks or unblocks a device in the sign-in database (V431). */
  @FunctionalInterface interface DeviceBlocker { CredentialStore.BlockResult block(UUID cell, UUID owner, String kind, String reason, UUID actor, UUID command) throws Exception; }
  private volatile DeviceBlocker blocker = (c, o, k, r, a, m) -> { throw new IllegalStateException("not_configured"); };
  StaffAdminController blockingDevicesWith(DeviceBlocker b) { this.blocker = Objects.requireNonNull(b); return this; }
  private final String url, user, password;

  @org.springframework.beans.factory.annotation.Autowired
  StaffAdminController(SignInServer server) {
    this(server, System.getenv().getOrDefault("MEDICURIA_SIGNIN_IDENTITY_SCREENS_JDBC_URL", ""),
        System.getenv().getOrDefault("MEDICURIA_SIGNIN_IDENTITY_SCREENS_DB_USER", ""),
        System.getenv().getOrDefault("MEDICURIA_SIGNIN_IDENTITY_SCREENS_DB_PASSWORD", ""));
  }
  StaffAdminController(SignInServer server, String url, String user, String password) {
    this(server::cell, server::backChannelCaller, url, user, password);
    this.ender = (c, u) -> server.store().endSessions(c, u, java.time.Instant.now());
    this.blocker = (c, o, k, r, a, m) -> server.store().blockDevice(c, o, null, k, r, a, m, java.time.Instant.now());
  }
  /** For tests: the cell and the back-channel check given directly. */
  StaffAdminController(java.util.function.Supplier<UUID> cell, java.util.function.Predicate<String> caller, String url, String user, String password) {
    this.cell = cell; this.caller = caller; this.url = url; this.user = user; this.password = password;
  }

  static ResponseEntity<String> answer(int status, Map<String, Object> body) {
    return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).header("Content-Type", "application/json")
        .body(EmergencyAccessOverviewController.json(body));
  }
  private static boolean ref(String s) { return s != null && REF.matcher(s).matches(); }

  /** The database's own error words, as HTTP answers. */
  static ResponseEntity<String> refused(SQLException e) {
    String m = String.valueOf(e.getMessage());
    String code = m.contains("MAKER_CHECKER_VIOLATION") || m.contains("SELF_CHANGE_FORBIDDEN") || m.contains("SELF_GRANT_FORBIDDEN") ? "maker_checker_required"
        : m.contains("AUTHORITY_DENIED") || m.contains("SCOPE_DENIED") ? "authority_denied"
        : m.contains("GRANT_NOT_FOUND") ? "grant_not_found"
        : m.contains("ACCOUNT_NOT_FOUND") || m.contains("REQUEST_NOT_FOUND") || m.contains("PRIVILEGE_NOT_FOUND") ? "not_found"
        : m.contains("INVALID_TRANSITION") ? "invalid_transition"
        : m.contains("REASON_REQUIRED") ? "reason_required"
        : m.contains("UNKNOWN_ROLE") ? "unknown_role"
        : m.contains("IDEMPOTENCY_CONFLICT") ? "idempotency_conflict"
        : m.contains("INVALID_REQUEST") || m.contains("COMMAND_ID_REQUIRED") ? "invalid_request" : null;
    if (code == null) return answer(503, Map.of("error", "unavailable"));
    int status = switch (code) {
      case "maker_checker_required", "authority_denied" -> 403;
      case "not_found", "grant_not_found" -> 404;
      case "invalid_transition", "idempotency_conflict" -> 409;
      default -> 422;
    };
    return answer(status, Map.of("error", code));
  }

  /** True when the identity database's screens login is configured (also for StaffAccountController). */
  boolean configured() { return !url.isBlank() && !user.isBlank(); }
  @FunctionalInterface interface Work { String run(Connection c) throws SQLException; }

  /** One transaction under the screens runtime role, scoped to the cell and the caller's facility. */
  String inTx(UUID facility, Work work) throws SQLException {
    try (Connection c = JdbcSource.open(url, user, password, 0)) {
      c.setAutoCommit(false);
      try {
        try (var s = c.createStatement()) { s.execute("SET LOCAL ROLE " + ROLE); }
        try (var s = c.prepareStatement("SELECT set_config('medicuria.cell',?,true), set_config('medicuria.facility',?,true)")) {
          s.setString(1, cell.get().toString()); s.setString(2, facility.toString()); s.executeQuery().close();
        }
        String out = work.run(c);
        c.commit();
        return out;
      } catch (SQLException e) { c.rollback(); throw e; }
    }
  }
  static String one(Connection c, String sql, Object... args) throws SQLException {
    try (var s = c.prepareStatement(sql)) {
      for (int i = 0; i < args.length; i++) {
        Object a = args[i];
        if (a instanceof String[] arr) { Array x = c.createArrayOf("text", arr); s.setArray(i + 1, x); } else s.setObject(i + 1, a);
      }
      try (var r = s.executeQuery()) { r.next(); return r.getString(1); }
    }
  }
  /** The checks before every call: the web server's secret, well-formed references, a configured database. Null means go on. */
  private ResponseEntity<String> guard(String auth, String actor, String facility, String command) {
    if (!caller.test(auth)) return answer(401, Map.of("error", "unauthorized"));
    if (!ref(actor) || !ref(facility) || !ref(command)) return answer(400, Map.of("error", "invalid_request"));
    if (url.isBlank() || user.isBlank()) return answer(503, Map.of("error", "not_configured"));
    return null;
  }
  private ResponseEntity<String> run(UUID facility, Work work) {
    try { return answer(200, Map.of("status", inTx(facility, work))); } catch (SQLException e) { return refused(e); }
  }

  @FunctionalInterface interface FacilityStep { ResponseEntity<String> run(UUID facility) throws Exception; }
  /** The same checks for a step that reads its own form (StaffAccessController); command: the step changes something and needs a command id. */
  ResponseEntity<String> guarded(StaffAccountController.Form f, boolean command, FacilityStep step) {
    var bad = guard(f.auth(), f.text("actor_ref"), f.text("facility_id"), command ? f.text("command_id") : UUID.randomUUID().toString());
    if (bad != null) return bad;
    try { return step.run(f.ref("facility_id")); }
    catch (StaffAccountController.Bad b) { return answer(b.status, Map.of("error", b.getMessage())); }
    catch (SQLException e) { return refused(e); }
    catch (Exception e) {
      System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "access step failed (" + e.getClass().getSimpleName() + ")");
      return answer(503, Map.of("error", "unavailable"));
    }
  }

  /**
   * For the drawing-15 settings page (AdminSettingsController): the back-channel caller, the references, and the caller's M33 authority in
   * the identity database (ONBOARD, the administrator's authority, as for blocking a device). Null when allowed, otherwise the refusal.
   * A GET passes its own fresh command id, as it changes nothing.
   */
  ResponseEntity<String> authorizeSetter(String auth, String actor, String facility, String command) { return authorizeSetter(auth, actor, facility, command, Set.of()); }
  /**
   * The right of a job that opens the settings page and nothing else: it prepares no account, gives no access and reviews nothing. Hospital
   * administrator, hospital director and IT administrator.
   */
  static final String SETTINGS_RIGHT = "m33:settings_manage";
  /** As above, or with that right among the rights the issuer signed for the person (StaffTokenGate). */
  ResponseEntity<String> authorizeSetter(String auth, String actor, String facility, String command, Set<String> rights) {
    var bad = guard(auth, actor, facility, command);
    if (bad != null) return bad;
    if (rights.contains(SETTINGS_RIGHT)) return null;
    UUID fac = UUID.fromString(facility);
    var ok = run(fac, c -> { one(c, "SELECT medicuria_identity.m33s_scope(?,?)::text", cell.get(), fac);
      one(c, "SELECT medicuria_identity.m33s_authority(?,?,?,'ONBOARD')::text", cell.get(), fac, UUID.fromString(actor)); return "ALLOWED"; });
    return ok.getStatusCode().value() == 200 ? null : ok;
  }

  /**
   * For the module switches: the hospital director, the hospital administrator and the IT administrator (services/identity/db/module_switch_authority_v1.sql).
   * On an identity database without that file only the administrator's authority counts, so somebody can always switch a module on again.
   */
  ResponseEntity<String> authorizeModules(String auth, String actor, String facility, String command) {
    var bad = guard(auth, actor, facility, command);
    if (bad != null) return bad;
    UUID fac = UUID.fromString(facility), who = UUID.fromString(actor);
    var ok = run(fac, c -> {
      if ("true".equals(one(c, "SELECT (to_regprocedure('medicuria_identity.module_switch_authority(uuid,uuid,uuid)') IS NOT NULL)::text"))) {
        one(c, "SELECT medicuria_identity.module_switch_authority(?,?,?)::text", cell.get(), fac, who);
      } else {
        one(c, "SELECT medicuria_identity.m33s_scope(?,?)::text", cell.get(), fac);
        one(c, "SELECT medicuria_identity.m33s_authority(?,?,?,'ONBOARD')::text", cell.get(), fac, who);
      }
      return "ALLOWED";
    });
    return ok.getStatusCode().value() == 200 ? null : ok;
  }

  /** Suspend or close now; propose reactivation or a job/department change for a second person. kind: SUSPEND, CLOSE, REACTIVATE, CHANGE_JOB. */
  @PostMapping("/internal/workforce/accounts/{accountId}/changes")
  ResponseEntity<String> changeAccount(@RequestHeader(value = "Authorization", required = false) String auth, @PathVariable String accountId,
      @RequestParam(value = "actor_ref", required = false) String actor, @RequestParam(value = "facility_id", required = false) String facility,
      @RequestParam(value = "command_id", required = false) String command, @RequestParam(value = "kind", required = false) String kind,
      @RequestParam(value = "reason", required = false) String reason, @RequestParam(value = "roles", required = false) List<String> roles,
      @RequestParam(value = "organization", required = false) String organization) {
    var bad = guard(auth, actor, facility, command);
    if (bad != null) return bad;
    if (!ref(accountId) || kind == null || !Set.of("SUSPEND", "CLOSE", "REACTIVATE", "CHANGE_JOB").contains(kind) || reason == null || reason.length() > 500
        || (organization != null && organization.length() > 120) || (roles != null && (roles.size() > 20 || roles.stream().anyMatch(r -> !CODE.matcher(r).matches()))))
      return answer(400, Map.of("error", "invalid_request"));
    UUID fac = UUID.fromString(facility);
    UUID[] subject = new UUID[1];
    var out = run(fac, c -> {
      String st = one(c, "SELECT medicuria_identity.m33_change_account(?,?,?,?,?,?,?,?,?)", UUID.fromString(command), cell.get(), fac,
          UUID.fromString(accountId), kind, roles == null ? null : roles.toArray(String[]::new), organization, reason, UUID.fromString(actor));
      String sub = one(c, "SELECT subject_id::text FROM medicuria_identity.workforce_accounts WHERE account_id=?", UUID.fromString(accountId));
      if (sub != null) subject[0] = UUID.fromString(sub);
      return st;
    });
    // After the identity change is committed: end the person's sessions in the sign-in database. A failure here is logged; the person
    // still cannot sign in again (CredentialStore checks the account status), and the next suspend or close stamps again.
    if (out.getStatusCode().value() == 200 && ("SUSPEND".equals(kind) || "CLOSE".equals(kind)) && subject[0] != null) {
      try { ender.end(cell.get(), subject[0]); }
      catch (Exception e) { System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "sessions not ended after " + kind + " (" + e.getClass().getSimpleName() + ")"); }
    }
    return out;
  }

  /** Second person: approve or refuse a proposed reactivation or job change. */
  @PostMapping("/internal/workforce/account-changes/{changeId}/decision")
  ResponseEntity<String> decideAccount(@RequestHeader(value = "Authorization", required = false) String auth, @PathVariable String changeId,
      @RequestParam(value = "actor_ref", required = false) String actor, @RequestParam(value = "facility_id", required = false) String facility,
      @RequestParam(value = "command_id", required = false) String command, @RequestParam(value = "approve", required = false) Boolean approve,
      @RequestParam(value = "note", required = false) String note) {
    var bad = guard(auth, actor, facility, command);
    if (bad != null) return bad;
    if (!ref(changeId) || approve == null || (note != null && note.length() > 500)) return answer(400, Map.of("error", "invalid_request"));
    UUID fac = UUID.fromString(facility);
    return run(fac, c -> one(c, "SELECT medicuria_identity.m33_decide_account_change(?,?,?,?,?,?,?)", UUID.fromString(command), cell.get(), fac,
        UUID.fromString(changeId), UUID.fromString(actor), approve, note));
  }

  /** A new role, or the next version of one (Propose a change), for a second person to approve. */
  @PostMapping("/internal/workforce/roles")
  ResponseEntity<String> proposeRole(@RequestHeader(value = "Authorization", required = false) String auth,
      @RequestParam(value = "actor_ref", required = false) String actor, @RequestParam(value = "facility_id", required = false) String facility,
      @RequestParam(value = "command_id", required = false) String command, @RequestParam(value = "role_code", required = false) String code,
      @RequestParam(value = "name", required = false) String name, @RequestParam(value = "permissions", required = false) String perms,
      @RequestParam(value = "scope", required = false) String scope, @RequestParam(value = "limits", required = false) String limits,
      @RequestParam(value = "reason", required = false) String reason) {
    var bad = guard(auth, actor, facility, command);
    if (bad != null) return bad;
    if (code == null || !CODE.matcher(code).matches() || name == null || name.length() > 120 || perms == null || perms.length() > 2000
        || scope == null || scope.length() > 40 || (limits != null && limits.length() > 2000) || (reason != null && reason.length() > 500))
      return answer(400, Map.of("error", "invalid_request"));
    UUID fac = UUID.fromString(facility);
    return run(fac, c -> one(c, "SELECT medicuria_identity.m33_propose_role(?,?,?,?,?,?,?,?,?,?)", UUID.fromString(command), cell.get(), fac,
        code, name, perms, scope, limits, reason, UUID.fromString(actor)));
  }

  /** A second person approves or refuses a role definition. Rules, audit and outbox are in m33_decide_role. */
  @PostMapping("/internal/workforce/roles/{definitionId}/decision")
  ResponseEntity<String> decideRole(@RequestHeader(value = "Authorization", required = false) String auth, @PathVariable String definitionId,
      @RequestParam(value = "actor_ref", required = false) String actor, @RequestParam(value = "facility_id", required = false) String facility,
      @RequestParam(value = "command_id", required = false) String command, @RequestParam(value = "approve", required = false) Boolean approve,
      @RequestParam(value = "note", required = false) String note) {
    var bad = guard(auth, actor, facility, command);
    if (bad != null) return bad;
    if (!ref(definitionId) || approve == null || (note != null && note.length() > 500)) return answer(400, Map.of("error", "invalid_request"));
    UUID fac = UUID.fromString(facility);
    return run(fac, c -> one(c, "SELECT medicuria_identity.m33_decide_role(?,?,?,?,?,?,?)", UUID.fromString(command), cell.get(), fac,
        UUID.fromString(definitionId), UUID.fromString(actor), approve, note));
  }

  /** Retires a role definition with a reason. Rules, audit and outbox are in m33_retire_role. */
  @PostMapping("/internal/workforce/roles/{definitionId}/retirement")
  ResponseEntity<String> retireRole(@RequestHeader(value = "Authorization", required = false) String auth, @PathVariable String definitionId,
      @RequestParam(value = "actor_ref", required = false) String actor, @RequestParam(value = "facility_id", required = false) String facility,
      @RequestParam(value = "command_id", required = false) String command, @RequestParam(value = "reason", required = false) String reason) {
    var bad = guard(auth, actor, facility, command);
    if (bad != null) return bad;
    if (!ref(definitionId) || reason == null || reason.length() > 500) return answer(400, Map.of("error", "invalid_request"));
    UUID fac = UUID.fromString(facility);
    return run(fac, c -> one(c, "SELECT medicuria_identity.m33_retire_role(?,?,?,?,?,?)", UUID.fromString(command), cell.get(), fac,
        UUID.fromString(definitionId), UUID.fromString(actor), reason));
  }

  /** The facility's role definitions and open account changes, for the two drawn registers. */
  @GetMapping("/internal/workforce/lifecycle")
  ResponseEntity<String> lifecycle(@RequestHeader(value = "Authorization", required = false) String auth,
      @RequestParam(value = "actor_ref", required = false) String actor, @RequestParam(value = "facility_id", required = false) String facility) {
    if (!caller.test(auth)) return answer(401, Map.of("error", "unauthorized"));
    if (!ref(actor) || !ref(facility)) return answer(400, Map.of("error", "invalid_request"));
    if (url.isBlank() || user.isBlank()) return answer(503, Map.of("error", "not_configured"));
    UUID fac = UUID.fromString(facility);
    try {
      List<Map<String, Object>> roles = new ArrayList<>(), changes = new ArrayList<>();
      UUID who = UUID.fromString(actor);
      inTx(fac, c -> {
        // Whether this person may decide each line, and if not, who does. Without access_decisions_v1.sql the lines are answered without it.
        boolean decides = "true".equals(one(c, "SELECT (to_regprocedure('medicuria_identity.access_decision_block(uuid,uuid,uuid,uuid,uuid)') IS NOT NULL)::text"));
        try (var s = c.prepareStatement("SELECT definition_id,role_code,version,name,permissions_text,scope,limits_text,status,proposed_by,decided_by,retire_reason "
            + "FROM medicuria_identity.m33_role_definitions WHERE cell_id=? ORDER BY role_code,version DESC LIMIT 500")) {
          s.setObject(1, cell.get());
          try (var r = s.executeQuery()) { while (r.next()) roles.add(row(r)); }
        }
        if (decides) for (var d : roles) if ("SUBMITTED".equals(d.get("status"))) block(c, d, fac, who, d.get("proposed_by"), null);
        try (var s = c.prepareStatement("SELECT change_id,account_id,kind,roles,organization,reason,status,proposed_by,proposed_at,decided_by,decision_note "
            + "FROM medicuria_identity.m33_account_changes WHERE cell_id=? AND facility_id=? ORDER BY proposed_at DESC LIMIT 500")) {
          s.setObject(1, cell.get()); s.setObject(2, fac);
          try (var r = s.executeQuery()) { while (r.next()) changes.add(row(r)); }
        }
        if (decides) for (var d : changes) if ("PROPOSED".equals(d.get("status")))
          block(c, d, fac, who, d.get("proposed_by"), one(c, "SELECT subject_id::text FROM medicuria_identity.workforce_accounts WHERE account_id=?", UUID.fromString(String.valueOf(d.get("account_id")))));
        return "";
      });
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("roles", roles); out.put("accountChanges", changes);
      return answer(200, out);
    } catch (SQLException e) { return refused(e); }
  }
  /** The same two fields as a staff account request: may this person decide, and the reason when not. */
  private void block(Connection c, Map<String, Object> line, UUID fac, UUID who, Object maker, String subject) throws SQLException {
    String why = one(c, "SELECT medicuria_identity.access_decision_block(?,?,?,?,?)", cell.get(), fac, who, UUID.fromString(String.valueOf(maker)), subject == null ? null : UUID.fromString(subject));
    line.put("can_be_decided_by_you", why == null);
    line.put("decision_block", why);
  }
  private static Map<String, Object> row(java.sql.ResultSet r) throws SQLException {
    Map<String, Object> m = new LinkedHashMap<>();
    var md = r.getMetaData();
    for (int i = 1; i <= md.getColumnCount(); i++) {
      Object v = r.getObject(i);
      if (v instanceof Array a) v = List.of((Object[]) a.getArray());
      else if (v instanceof java.sql.Timestamp t) v = t.toInstant().toString();
      else if (v instanceof java.time.OffsetDateTime t) v = t.toInstant().toString();
      else if (v != null && !(v instanceof Number) && !(v instanceof Boolean)) v = v.toString();
      m.put(md.getColumnLabel(i), v);
    }
    return m;
  }

  /**
   * Drawing 15 "Device lost: block it" and "Unblock" (V431). The device is the one the person last signed in from. The caller's M33 authority
   * (ONBOARD, as for suspending an account) is checked in the identity database first; then one sign-in database transaction writes the block
   * event, its audit row and, for a block, ends the person's sessions. Nobody blocks or unblocks their own device.
   */
  @PostMapping("/internal/workforce/devices/block")
  ResponseEntity<String> blockDevice(@RequestHeader(value = "Authorization", required = false) String auth,
      @RequestParam(value = "actor_ref", required = false) String actor, @RequestParam(value = "facility_id", required = false) String facility,
      @RequestParam(value = "command_id", required = false) String command, @RequestParam(value = "owner_ref", required = false) String owner,
      @RequestParam(value = "kind", required = false) String kind, @RequestParam(value = "reason", required = false) String reason) {
    var bad = guard(auth, actor, facility, command);
    if (bad != null) return bad;
    if (!ref(owner) || kind == null || !Set.of("BLOCK", "UNBLOCK").contains(kind) || reason == null || reason.strip().length() < 5 || reason.length() > 300
        || reason.chars().anyMatch(ch -> ch < 32)) return answer(400, Map.of("error", "invalid_request"));
    UUID fac = UUID.fromString(facility);
    var auth33 = run(fac, c -> { one(c, "SELECT medicuria_identity.m33s_scope(?,?)::text", cell.get(), fac);
      one(c, "SELECT medicuria_identity.m33s_authority(?,?,?,'ONBOARD')::text", cell.get(), fac, UUID.fromString(actor)); return "ALLOWED"; });
    if (auth33.getStatusCode().value() != 200) return auth33;
    try {
      var r = blocker.block(cell.get(), UUID.fromString(owner), kind, reason, UUID.fromString(actor), UUID.fromString(command));
      return switch (r) {
        case DONE -> answer(200, Map.of("status", "BLOCK".equals(kind) ? "BLOCKED" : "UNBLOCKED"));
        case REPLAYED -> answer(200, Map.of("status", "REPLAYED"));
        case NO_DEVICE -> answer(404, Map.of("error", "no_device_recorded"));
        case SELF_FORBIDDEN -> answer(403, Map.of("error", "maker_checker_required"));
        case INVALID_TRANSITION -> answer(409, Map.of("error", "invalid_transition"));
      };
    } catch (Exception e) {
      return answer(503, Map.of("error", "unavailable"));
    }
  }
}
