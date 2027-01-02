package org.medicuria.signin;

import java.util.*;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Drawing 15 Settings page (contracts/openapi/medicuria-staff-signin-v1.yaml, /internal/workforce/settings...): read the values in force, the
 * change waiting and the recent changes; propose a change with a reason; a second person approves or refuses it.
 *
 * <p>Caller: the web server only, with the back-channel secret. It sends the signed-in person's own reference (actor_ref) and facility from
 * the verified session. The person's administrator authority is checked in the identity database, or the job holds the right for this page (StaffAdminController.authorizeSetter);
 * every write, its audit row and (on approval) the new values commit in one sign-in database transaction (AdminSettingsStore, V434).
 */
@RestController
class AdminSettingsController {
  private final java.util.function.Supplier<UUID> cell;
  private final AdminSettingsStore store;
  private final StaffAdminController staff;

  @org.springframework.beans.factory.annotation.Autowired
  AdminSettingsController(SignInServer server, StaffAdminController staff) { this(server::cell, new AdminSettingsStore(server.store().connections()), staff); }
  /** For tests: the cell and the store given directly. */
  AdminSettingsController(java.util.function.Supplier<UUID> cell, AdminSettingsStore store, StaffAdminController staff) {
    this.cell = cell; this.store = store; this.staff = staff;
  }

  private static ResponseEntity<String> answer(int status, Map<String, Object> body) {
    return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).header("Content-Type", "application/json")
        .body(EmergencyAccessOverviewController.json(body));
  }

  /** A refusal of the store keeps its own code and status. Anything else is answered as unavailable, without the cause. */
  private static ResponseEntity<String> failed(Exception e) {
    if (e instanceof AdminSettingsStore.Refused r) return answer(r.status, Map.of("error", r.code));
    return answer(503, Map.of("error", "unavailable"));
  }

  /** Held by the hospital's directors: they see the emergency accesses, and review them while the setting drv is on. */
  static final String DIRECTOR_OVERVIEW = "identity:emergency_access_overview";
  /** The signed rights of the person who asks (StaffTokenGate); none when the gate named none. */
  @SuppressWarnings("unchecked")
  private static Set<String> rights(jakarta.servlet.http.HttpServletRequest q) {
    return q.getAttribute(StaffTokenGate.RIGHTS) instanceof Set<?> s ? (Set<String>) s : Set.of();
  }
  /** Nobody opens an access for themselves: a director may switch their own reviewing off, never on, neither by proposing nor by approving. */
  private static ResponseEntity<String> ownAccess() { return answer(403, Map.of("error", "own_access_forbidden")); }

  /** The same for the jobs of emergency access: whoever holds a job that would be added neither proposes nor approves it. False without the identity function. */
  private boolean opensOwnEmergencyAccess(String facility, String actor, String jobs) throws java.sql.SQLException {
    return "true".equals(staff.inTx(UUID.fromString(facility), c -> {
      if (!"true".equals(StaffAdminController.one(c, "SELECT (to_regprocedure('medicuria_identity.emergency_jobs_open_own(uuid,uuid,text)') IS NOT NULL)::text"))) return "false";
      return StaffAdminController.one(c, "SELECT medicuria_identity.emergency_jobs_open_own(?,?,?)::text", cell.get(), UUID.fromString(actor), jobs);
    }));
  }

  /** Would this list make the person a reviewer of emergency accesses through a job they hold? Nobody gives that to themselves. */
  private boolean makesOwnReviewer(String facility, String actor, String jobs) throws java.sql.SQLException {
    return "true".equals(staff.inTx(UUID.fromString(facility), c -> {
      if (!"true".equals(StaffAdminController.one(c, "SELECT (to_regprocedure('medicuria_identity.emergency_review_jobs_open_own(uuid,uuid,text)') IS NOT NULL)::text"))) return "false";
      return StaffAdminController.one(c, "SELECT medicuria_identity.emergency_review_jobs_open_own(?,?,?)::text", cell.get(), UUID.fromString(actor), jobs);
    }));
  }

  /** The values in force, the change that waits and the recent changes. Refused unless the person has administrator authority or the right for this page. */
  @GetMapping("/internal/workforce/settings")
  ResponseEntity<String> read(jakarta.servlet.http.HttpServletRequest q, @RequestHeader(value = "Authorization", required = false) String auth,
      @RequestParam(value = "actor_ref", required = false) String actor, @RequestParam(value = "facility_id", required = false) String facility) {
    return read(auth, actor, facility, rights(q));
  }
  ResponseEntity<String> read(String auth, String actor, String facility) { return read(auth, actor, facility, Set.of()); }
  ResponseEntity<String> read(String auth, String actor, String facility, Set<String> rights) {
    var no = staff.authorizeSetter(auth, actor, facility, UUID.randomUUID().toString(), rights);
    if (no != null) return no;
    try { return answer(200, store.read(cell.get())); } catch (Exception e) { return failed(e); }
  }

  /** Values come as form fields named by the drawing's keys (AdminSettingsStore.KEYS); only those sent are proposed. */
  @PostMapping("/internal/workforce/settings/proposals")
  ResponseEntity<String> propose(jakarta.servlet.http.HttpServletRequest q) {
    // Read as UTF-8 before any parameter is parsed: the reason is written with accents and the container's default is another encoding.
    var f = StaffAccountController.Form.of(q);
    Map<String, String> form = new HashMap<>();
    f.values().forEach((k, v) -> { if (!v.isEmpty()) form.put(k, v.get(0)); });
    return propose(f.auth(), form, rights(q));
  }
  ResponseEntity<String> propose(String auth, Map<String, String> form) { return propose(auth, form, Set.of()); }
  ResponseEntity<String> propose(String auth, Map<String, String> form, Set<String> rights) {
    String actor = form.get("actor_ref"), facility = form.get("facility_id"), command = form.get("command_id");
    var no = staff.authorizeSetter(auth, actor, facility, command, rights);
    if (no != null) return no;
    if (rights.contains(DIRECTOR_OVERVIEW) && form.containsKey("drv") && !"false".equals(form.get("drv").strip())) return ownAccess();
    Map<String, String> values = new LinkedHashMap<>();
    for (String k : AdminSettingsStore.KEYS) if (form.containsKey(k)) values.put(k, form.get(k));
    try {
      if (values.get("ejobs") != null && opensOwnEmergencyAccess(facility, actor, values.get("ejobs"))) return ownAccess();
      if (values.get("erjobs") != null && makesOwnReviewer(facility, actor, values.get("erjobs"))) return ownAccess();
      return answer(200, Map.of("status", store.propose(cell.get(), UUID.fromString(actor), UUID.fromString(command), values, form.get("reason"))));
    } catch (Exception e) { return failed(e); }
  }

  /** Approves or refuses the change that waits. An answer that is neither true nor false is refused, never read as "no". */
  @PostMapping("/internal/workforce/settings/proposals/{proposalId}/decision")
  ResponseEntity<String> decide(jakarta.servlet.http.HttpServletRequest q, @PathVariable String proposalId) {
    var f = StaffAccountController.Form.of(q);
    String approve = f.text("approve");
    return decide(f.auth(), proposalId, f.text("actor_ref"), f.text("facility_id"), f.text("command_id"),
        "true".equals(approve) ? Boolean.TRUE : "false".equals(approve) ? Boolean.FALSE : null, f.text("note"), rights(q));
  }
  ResponseEntity<String> decide(String auth, String proposalId, String actor, String facility, String command, Boolean approve, String note) {
    return decide(auth, proposalId, actor, facility, command, approve, note, Set.of());
  }
  ResponseEntity<String> decide(String auth, String proposalId, String actor, String facility, String command, Boolean approve, String note, Set<String> rights) {
    var no = staff.authorizeSetter(auth, actor, facility, command, rights);
    if (no != null) return no;
    UUID id;
    try { id = UUID.fromString(proposalId); } catch (IllegalArgumentException e) { return answer(400, Map.of("error", "invalid_request")); }
    if (approve == null) return answer(400, Map.of("error", "invalid_request"));
    try {
      if (approve && rights.contains(DIRECTOR_OVERVIEW) && "true".equals(store.proposedValue(cell.get(), id, "drv"))) return ownAccess();
      String jobs = approve ? store.proposedValue(cell.get(), id, "ejobs") : null;
      if (jobs != null && opensOwnEmergencyAccess(facility, actor, jobs)) return ownAccess();
      String reviewers = approve ? store.proposedValue(cell.get(), id, "erjobs") : null;
      if (reviewers != null && makesOwnReviewer(facility, actor, reviewers)) return ownAccess();
      return answer(200, Map.of("status", store.decide(cell.get(), id, UUID.fromString(actor), UUID.fromString(command), approve, note)));
    } catch (Exception e) { return failed(e); }
  }
}
