package org.medicuria.signin;

import java.sql.SQLException;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * For the audit service, which has no login to the identity database (contracts/openapi/medicuria-staff-signin-audit-v1.yaml). The hospital picks there
 * which jobs review the audit record (m34.audit.reviewJobs). Before a pick is saved the service asks whether anybody holds one of the jobs; afterwards it
 * leaves a copy of the pick here, so that the administrators are warned when its last holder goes (picked_jobs_v1.sql).
 *
 * <p>Caller: the audit service only, with a secret of its own. Yes or no only: nobody is named and no right is given. Nothing but this one pick can be written.
 */
@RestController
class AuditPickController {
  private final java.util.function.Supplier<UUID> cell;
  private final String secret, url, user, password;

  @Autowired
  AuditPickController(SignInServer server) {
    this(server::cell, env("MEDICURIA_SIGNIN_AUDIT_SECRET"), env("MEDICURIA_SIGNIN_IDENTITY_SCREENS_JDBC_URL"),
        env("MEDICURIA_SIGNIN_IDENTITY_SCREENS_DB_USER"), env("MEDICURIA_SIGNIN_IDENTITY_SCREENS_DB_PASSWORD"));
  }
  AuditPickController(java.util.function.Supplier<UUID> cell, String secret, String url, String user, String password) {
    if (!secret.isEmpty() && secret.length() < 32) throw new IllegalArgumentException("the audit secret needs 32 characters or more");
    this.cell = cell; this.secret = secret; this.url = url; this.user = user; this.password = password;
  }
  private static String env(String name) { return System.getenv().getOrDefault(name, ""); }
  private static ResponseEntity<String> answer(int status, Map<String, ?> body) {
    return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).header("Content-Type", "application/json")
        .body(EmergencyAccessOverviewController.json(body));
  }

  /** Does anybody with an open account hold one of these jobs now? */
  @GetMapping("/internal/workforce/audit-reviewers")
  ResponseEntity<String> held(@RequestHeader(value = "Authorization", required = false) String auth,
      @RequestParam(value = "cell_id", required = false) String cellId, @RequestParam(value = "facility_id", required = false) String facilityId,
      @RequestParam(value = "jobs", required = false) String jobs) {
    return run(auth, cellId, facilityId, jobs, false);
  }
  /** Keeps the pick in force as a copy. No jobs: whoever holds the right reviews, and the copy is taken out. A repeat changes nothing. */
  @PostMapping("/internal/workforce/audit-reviewers")
  ResponseEntity<String> note(@RequestHeader(value = "Authorization", required = false) String auth,
      @RequestParam(value = "cell_id", required = false) String cellId, @RequestParam(value = "facility_id", required = false) String facilityId,
      @RequestParam(value = "jobs", required = false) String jobs) {
    return run(auth, cellId, facilityId, jobs, true);
  }

  private ResponseEntity<String> run(String auth, String cellId, String facilityId, String jobs, boolean note) {
    if (!LeavingAccessController.hrCaller(secret, auth)) return answer(401, Map.of("error", "unauthorized"));
    List<String> codes = jobs == null ? null : JobHeldController.values(jobs, JobHeldController.JOB);
    if (codes == null || (codes.isEmpty() && !note) || cellId == null || !JobHeldController.REF.matcher(cellId).matches()
        || facilityId == null || !JobHeldController.REF.matcher(facilityId).matches()) return answer(400, Map.of("error", "invalid_request"));
    if (url.isBlank() || user.isBlank()) return answer(503, Map.of("error", "not_configured"));
    try {
      UUID home = cell.get();
      if (!home.equals(UUID.fromString(cellId))) return answer(403, Map.of("error", "scope_denied"));
      boolean said = ask(home, UUID.fromString(facilityId), codes, note);
      return answer(200, note ? Map.of("noted", true) : Map.of("held", said));
    } catch (Exception e) {
      System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "pick of the audit service not " + (note ? "noted" : "checked") + " (" + e.getClass().getSimpleName() + ")");
      return answer(503, Map.of("error", "unavailable"));
    }
  }

  /** One of the two functions of picked_jobs_v1.sql, under the restricted screens role and the scope of the named facility. */
  private boolean ask(UUID home, UUID facility, List<String> jobs, boolean note) throws SQLException {
    try (var c = JdbcSource.open(url, user, password, 5)) {
      c.setAutoCommit(false);
      try (var s = c.createStatement()) { s.execute("SET LOCAL ROLE medicuria_identity_m33_screens_runtime"); }
      try (var s = c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)")) {
        s.setString(1, home.toString()); s.setString(2, facility.toString()); s.executeQuery().close();
      }
      boolean said;
      try (var s = c.prepareStatement(note ? "SELECT medicuria_identity.note_audit_pick(?,?,?)" : "SELECT medicuria_identity.audit_pick_held(?,?,?)")) {
        s.setObject(1, home); s.setObject(2, facility); s.setArray(3, c.createArrayOf("text", jobs.toArray()));
        try (var r = s.executeQuery()) { r.next(); said = r.getBoolean(1); }
      }
      if (note) c.commit(); else c.rollback();
      return said;
    }
  }
}
