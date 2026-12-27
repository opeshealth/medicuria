package org.medicuria.signin;

import java.util.*;
import java.util.function.Predicate;
import java.util.function.Supplier;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Switching a module off and on (V443, contracts/openapi/medicuria-staff-signin-v1.yaml). The web server calls with its back-channel secret and
 * the person's own token (StaffTokenGate); the identity database says whether that person may (StaffAdminController.authorizeModules).
 * The sign-in issuer reads the short list and leaves those rights out of every person's tokens; the patient portal reads it with a secret of its own.
 */
@RestController
class ModuleSwitchController {
  private final Supplier<UUID> cell;
  private final ModuleSwitchStore store;
  private final StaffAdminController staff;
  private final Predicate<String> listReader;

  @org.springframework.beans.factory.annotation.Autowired
  ModuleSwitchController(SignInServer server, StaffAdminController staff) {
    this(server::cell, new ModuleSwitchStore(server.store().connections()), staff, auth -> server.backChannelCaller(auth) || server.issuerCaller(auth) || server.modulesReader(auth));
  }
  /** For tests: the cell, the store and the callers of the short list given directly. */
  ModuleSwitchController(Supplier<UUID> cell, ModuleSwitchStore store, StaffAdminController staff, Predicate<String> listReader) {
    this.cell = cell; this.store = store; this.staff = staff; this.listReader = listReader;
  }

  private static ResponseEntity<String> answer(int status, Map<String, Object> body) {
    return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).header("Content-Type", "application/json")
        .body(EmergencyAccessOverviewController.json(body));
  }
  private static ResponseEntity<String> failed(Exception e) {
    if (e instanceof AdminSettingsStore.Refused r) return answer(r.status, Map.of("error", r.code));
    System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "module switches not available (" + e.getClass().getSimpleName() + ")");
    return answer(503, Map.of("error", "unavailable"));
  }

  @GetMapping("/internal/workforce/modules")
  ResponseEntity<String> read(@RequestHeader(value = "Authorization", required = false) String auth,
      @RequestParam(value = "actor_ref", required = false) String actor, @RequestParam(value = "facility_id", required = false) String facility) {
    var no = staff.authorizeModules(auth, actor, facility, UUID.randomUUID().toString());
    if (no != null) return no;
    try { return answer(200, store.read(cell.get())); } catch (Exception e) { return failed(e); }
  }

  @PostMapping("/internal/workforce/modules/{id}/switch")
  ResponseEntity<String> turn(jakarta.servlet.http.HttpServletRequest q, @PathVariable String id) {
    var f = StaffAccountController.Form.of(q);
    return turn(f.auth(), id, f.text("actor_ref"), f.text("facility_id"), f.text("command_id"), f.text("on"), f.text("version"), f.text("reason"));
  }
  ResponseEntity<String> turn(String auth, String id, String actor, String facility, String command, String on, String version, String reason) {
    var no = staff.authorizeModules(auth, actor, facility, command);
    if (no != null) return no;
    // Anything but the two words is refused, never read as "off".
    if (!"true".equals(on) && !"false".equals(on) || version == null || !version.matches("[0-9]{1,12}")) return answer(400, Map.of("error", "invalid_request"));
    try {
      var s = store.turn(cell.get(), UUID.fromString(actor), UUID.fromString(command), id, "true".equals(on), Long.parseLong(version), reason);
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("status", s.replayed() ? "REPLAYED" : "APPLIED"); out.put("id", s.id()); out.put("on", s.on()); out.put("version", s.version()); out.put("listVersion", s.listVersion());
      return answer(200, out);
    } catch (Exception e) { return failed(e); }
  }

  @GetMapping("/internal/modules-off")
  ResponseEntity<String> off(@RequestHeader(value = "Authorization", required = false) String auth) {
    if (!listReader.test(auth)) return answer(401, Map.of("error", "unauthorized"));
    try { return answer(200, store.off(cell.get())); } catch (Exception e) { return failed(e); }
  }
}
