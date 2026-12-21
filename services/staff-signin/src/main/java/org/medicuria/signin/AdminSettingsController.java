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
  private final SignInServer server;
  private final StaffAdminController staff;
  private volatile AdminSettingsStore store;

  AdminSettingsController(SignInServer server, StaffAdminController staff) { this.server = server; this.staff = staff; }

  private AdminSettingsStore store() {
    var s = store;
    if (s == null) store = s = new AdminSettingsStore(server.store().connections());
    return s;
  }

  private static ResponseEntity<String> answer(int status, Map<String, Object> body) {
    return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).header("Content-Type", "application/json")
        .body(EmergencyAccessOverviewController.json(body));
  }

  private static ResponseEntity<String> failed(Exception e) {
    if (e instanceof AdminSettingsStore.Refused r) return answer(r.status, Map.of("error", r.code));
    return answer(503, Map.of("error", "unavailable"));
  }

  @GetMapping("/internal/workforce/settings")
  ResponseEntity<String> read(@RequestHeader(value = "Authorization", required = false) String auth,
      @RequestParam(value = "actor_ref", required = false) String actor, @RequestParam(value = "facility_id", required = false) String facility) {
    var no = staff.authorizeSetter(auth, actor, facility, UUID.randomUUID().toString());
    if (no != null) return no;
    try { return answer(200, store().read(server.cell())); } catch (Exception e) { return failed(e); }
  }

  /** Values come as form fields named by the drawing's keys (lock, try, len, ema, rev, bk, keep, off, lang, tz); only those sent are proposed. */
  @PostMapping("/internal/workforce/settings/proposals")
  ResponseEntity<String> propose(@RequestHeader(value = "Authorization", required = false) String auth, @RequestParam Map<String, String> form) {
    String actor = form.get("actor_ref"), facility = form.get("facility_id"), command = form.get("command_id");
    var no = staff.authorizeSetter(auth, actor, facility, command);
    if (no != null) return no;
    Map<String, String> values = new LinkedHashMap<>();
    for (String k : AdminSettingsStore.KEYS) if (form.containsKey(k)) values.put(k, form.get(k));
    try {
      return answer(200, Map.of("status", store().propose(server.cell(), UUID.fromString(actor), UUID.fromString(command), values, form.get("reason"))));
    } catch (Exception e) { return failed(e); }
  }

  @PostMapping("/internal/workforce/settings/proposals/{proposalId}/decision")
  ResponseEntity<String> decide(@RequestHeader(value = "Authorization", required = false) String auth, @PathVariable String proposalId,
      @RequestParam(value = "actor_ref", required = false) String actor, @RequestParam(value = "facility_id", required = false) String facility,
      @RequestParam(value = "command_id", required = false) String command, @RequestParam(value = "approve", required = false) Boolean approve,
      @RequestParam(value = "note", required = false) String note) {
    var no = staff.authorizeSetter(auth, actor, facility, command);
    if (no != null) return no;
    UUID id;
    try { id = UUID.fromString(proposalId); } catch (IllegalArgumentException e) { return answer(400, Map.of("error", "invalid_request")); }
    if (approve == null) return answer(400, Map.of("error", "invalid_request"));
    try {
      return answer(200, Map.of("status", store().decide(server.cell(), id, UUID.fromString(actor), UUID.fromString(command), approve, note)));
    } catch (Exception e) { return failed(e); }
  }
}
