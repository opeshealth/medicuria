package org.medicuria.signin;

import java.sql.SQLException;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * Whether anybody else holds a job today, for the HR service: overtime cannot be marked as paid when its only payroll officer worked it, and the page
 * then says which job to give (contracts/openapi/medicuria-staff-signin-leaving-v1.yaml, jobHeld). Yes or no only: nobody is named, no right is given.
 *
 * <p>Callers: the HR service, with the secret of its leaving orders; and the health programmes, clinical content and offline work, which ask it before a pick of
 * jobs for the second person is saved, with one secret that opens this question only. Read with the screens login like ApprovedAccountController; the jobs come from
 * staff_current_jobs (approved, running now, and switched on). Only an account that is open counts.
 */
@RestController
class JobHeldController {
  static final Pattern REF = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
  static final Pattern JOB = Pattern.compile("JOB_[A-Z0-9_]{2,44}");
  private static final int MOST = 10;
  private final java.util.function.Supplier<UUID> cell;
  private final String secret, asking, url, user, password;

  @Autowired
  JobHeldController(SignInServer server) {
    this(server::cell, env("MEDICURIA_SIGNIN_LEAVING_SECRET"), env("MEDICURIA_SIGNIN_JOB_HELD_SECRET"), env("MEDICURIA_SIGNIN_IDENTITY_SCREENS_JDBC_URL"),
        env("MEDICURIA_SIGNIN_IDENTITY_SCREENS_DB_USER"), env("MEDICURIA_SIGNIN_IDENTITY_SCREENS_DB_PASSWORD"));
  }
  JobHeldController(java.util.function.Supplier<UUID> cell, String secret, String url, String user, String password) { this(cell, secret, "", url, user, password); }
  /** asking: the secret of the services that only ask whether a picked job is held. Empty: HR alone is answered. */
  JobHeldController(java.util.function.Supplier<UUID> cell, String secret, String asking, String url, String user, String password) {
    if (!asking.isEmpty() && asking.length() < 32) throw new IllegalArgumentException("the job question secret needs 32 characters or more");
    this.cell = cell; this.secret = secret; this.asking = asking; this.url = url; this.user = user; this.password = password;
  }
  private static String env(String name) { return System.getenv().getOrDefault(name, ""); }
  private static ResponseEntity<String> answer(int status, Map<String, ?> body) {
    return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).header("Content-Type", "application/json")
        .body(EmergencyAccessOverviewController.json(body));
  }
  /** The values of a comma-separated question, or null when one of them is not what it should be. */
  static List<String> values(String asked, Pattern form) {
    List<String> out = new ArrayList<>();
    if (asked == null || asked.isEmpty()) return out;
    for (String v : asked.split(",", -1)) { if (out.size() == MOST || !form.matcher(v).matches()) return null; out.add(v); }
    return out;
  }

  @GetMapping("/internal/workforce/job-held")
  ResponseEntity<String> held(@RequestHeader(value = "Authorization", required = false) String auth,
      @RequestParam(value = "cell_id", required = false) String cellId, @RequestParam(value = "facility_id", required = false) String facilityId,
      @RequestParam(value = "jobs", required = false) String jobs, @RequestParam(value = "except", required = false) String except) {
    if (!LeavingAccessController.hrCaller(secret, auth) && !LeavingAccessController.hrCaller(asking, auth)) return answer(401, Map.of("error", "unauthorized"));
    List<String> codes = values(jobs, JOB), people = values(except, REF);
    if (codes == null || codes.isEmpty() || people == null || cellId == null || !REF.matcher(cellId).matches() || facilityId == null || !REF.matcher(facilityId).matches())
      return answer(400, Map.of("error", "invalid_request"));
    if (url.isBlank() || user.isBlank()) return answer(503, Map.of("error", "not_configured"));
    try {
      UUID home = cell.get();
      if (!home.equals(UUID.fromString(cellId))) return answer(403, Map.of("error", "scope_denied"));
      return answer(200, Map.of("held", read(home, UUID.fromString(facilityId), codes, people.stream().map(UUID::fromString).toList())));
    } catch (Exception e) {
      System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "holders of a job not read (" + e.getClass().getSimpleName() + ")");
      return answer(503, Map.of("error", "unavailable"));
    }
  }

  /** Under the restricted screens role, in a read-only transaction that is always rolled back. */
  private boolean read(UUID home, UUID facility, List<String> jobs, List<UUID> except) throws SQLException {
    try (var c = JdbcSource.open(url, user, password, 5)) {
      c.setAutoCommit(false);
      c.setReadOnly(true);
      try (var s = c.createStatement()) { s.execute("SET LOCAL ROLE medicuria_identity_m33_screens_runtime"); }
      try (var s = c.prepareStatement("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)")) {
        s.setString(1, home.toString()); s.setString(2, facility.toString()); s.executeQuery().close();
      }
      boolean held;
      try (var s = c.prepareStatement("SELECT EXISTS(SELECT 1 FROM medicuria_identity.workforce_accounts a WHERE a.cell_id=? AND a.facility_id=? AND a.status='ACTIVE' "
          + "AND a.expires_at>clock_timestamp() AND a.subject_id<>ALL(?) AND medicuria_identity.staff_current_jobs(a.cell_id,a.facility_id,a.subject_id) && ?)")) {
        s.setObject(1, home); s.setObject(2, facility);
        s.setArray(3, c.createArrayOf("uuid", except.toArray()));
        s.setArray(4, c.createArrayOf("text", jobs.toArray()));
        try (var r = s.executeQuery()) { r.next(); held = r.getBoolean(1); }
      }
      c.rollback();
      return held;
    }
  }
}
