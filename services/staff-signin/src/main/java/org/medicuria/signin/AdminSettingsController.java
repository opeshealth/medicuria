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
 * the verified session. The person's administrator authority is checked in the identity database (StaffAdminController.authorizeSetter);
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

  /** The values in force, the change that waits and the recent changes. Refused unless the person has administrator authority. */
  @GetMapping("/internal/workforce/settings")
  ResponseEntity<String> read(@RequestHeader(value = "Authorization", required = false) String auth,
      @RequestParam(value = "actor_ref", required = false) String actor, @RequestParam(value = "facility_id", required = false) String facility) {
    var no = staff.authorizeSetter(auth, actor, facility, UUID.randomUUID().toString());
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
    return propose(f.auth(), form);
  }
  ResponseEntity<String> propose(String auth, Map<String, String> form) {
    String actor = form.get("actor_ref"), facility = form.get("facility_id"), command = form.get("command_id");
    var no = staff.authorizeSetter(auth, actor, facility, command);
    if (no != null) return no;
    Map<String, String> values = new LinkedHashMap<>();
    for (String k : AdminSettingsStore.KEYS) if (form.containsKey(k)) values.put(k, form.get(k));
    try {
      return answer(200, Map.of("status", store.propose(cell.get(), UUID.fromString(actor), UUID.fromString(command), values, form.get("reason"))));
    } catch (Exception e) { return failed(e); }
  }

  /** Approves or refuses the change that waits. An answer that is neither true nor false is refused, never read as "no". */
  @PostMapping("/internal/workforce/settings/proposals/{proposalId}/decision")
  ResponseEntity<String> decide(jakarta.servlet.http.HttpServletRequest q, @PathVariable String proposalId) {
    var f = StaffAccountController.Form.of(q);
    String approve = f.text("approve");
    return decide(f.auth(), proposalId, f.text("actor_ref"), f.text("facility_id"), f.text("command_id"),
        "true".equals(approve) ? Boolean.TRUE : "false".equals(approve) ? Boolean.FALSE : null, f.text("note"));
  }
  ResponseEntity<String> decide(String auth, String proposalId, String actor, String facility, String command, Boolean approve, String note) {
    var no = staff.authorizeSetter(auth, actor, facility, command);
    if (no != null) return no;
    UUID id;
    try { id = UUID.fromString(proposalId); } catch (IllegalArgumentException e) { return answer(400, Map.of("error", "invalid_request")); }
    if (approve == null) return answer(400, Map.of("error", "invalid_request"));
    try {
      return answer(200, Map.of("status", store.decide(cell.get(), id, UUID.fromString(actor), UUID.fromString(command), approve, note)));
    } catch (Exception e) { return failed(e); }
  }
}
