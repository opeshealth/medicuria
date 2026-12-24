package org.medicuria.signin;

import java.sql.SQLException;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

/**
 * The approved staff accounts and the staff ID each was approved with, for the HR service, which links the staff file that carries exactly
 * this ID (contracts/openapi/medicuria-staff-signin-leaving-v1.yaml; HR side: AccountLinkWorker). References and staff IDs only: no name,
 * no secret, no right.
 *
 * <p>Caller: the HR service only, with the secret of its leaving orders (MEDICURIA_SIGNIN_LEAVING_SECRET). Read with the screens login, which
 * may read workforce_accounts. An account counts when it is ACTIVE, a second person approved it, and create_staff_account wrote it
 * (staff_onboarding_v1.sql: evidence 'staff-id:' and employment 'hr-record:' carry the same ID). An older account, written by hand, has no
 * such ID and is never offered.
 */
@RestController
class ApprovedAccountController {
  /** Far above one hospital's staff; the newest come first, so what is cut off is long linked. */
  private static final int LIMIT = 5000;
  private final java.util.function.Supplier<UUID> cell;
  private final String secret, url, user, password;

  @Autowired
  ApprovedAccountController(SignInServer server) {
    this(server::cell, env("MEDICURIA_SIGNIN_LEAVING_SECRET"), env("MEDICURIA_SIGNIN_IDENTITY_SCREENS_JDBC_URL"),
        env("MEDICURIA_SIGNIN_IDENTITY_SCREENS_DB_USER"), env("MEDICURIA_SIGNIN_IDENTITY_SCREENS_DB_PASSWORD"));
  }
  ApprovedAccountController(java.util.function.Supplier<UUID> cell, String secret, String url, String user, String password) {
    this.cell = cell; this.secret = secret; this.url = url; this.user = user; this.password = password;
  }
  private static String env(String name) { return System.getenv().getOrDefault(name, ""); }
  private static ResponseEntity<String> answer(int status, Map<String, ?> body) {
    return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).header("Content-Type", "application/json")
        .body(EmergencyAccessOverviewController.json(body));
  }

  /** Only the HR service may ask. It gets references and staff IDs of this hospital; a database fault answers 503 and logs the kind of fault only. */
  @GetMapping("/internal/workforce/approved-accounts")
  ResponseEntity<String> approved(@RequestHeader(value = "Authorization", required = false) String auth) {
    if (!LeavingAccessController.hrCaller(secret, auth)) return answer(401, Map.of("error", "unauthorized"));
    if (url.isBlank() || user.isBlank()) return answer(503, Map.of("error", "not_configured"));
    try {
      UUID home = cell.get();
      Map<String, Object> out = new LinkedHashMap<>();
      out.put("cell_id", home);
      out.put("items", read(home));
      return answer(200, out);
    } catch (Exception e) {
      System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "approved accounts not read (" + e.getClass().getSimpleName() + ")");
      return answer(503, Map.of("error", "unavailable"));
    }
  }

  /**
   * Reads under the restricted screens role, in a read-only transaction that is always rolled back. A line whose staff ID fails its check digit is
   * left out.
   */
  private List<Map<String, Object>> read(UUID home) throws SQLException {
    List<Map<String, Object>> items = new ArrayList<>();
    try (var c = JdbcSource.open(url, user, password, 5)) {
      c.setAutoCommit(false);
      c.setReadOnly(true);
      try (var s = c.createStatement()) { s.execute("SET LOCAL ROLE medicuria_identity_m33_screens_runtime"); }
      try (var s = c.prepareStatement("SELECT set_config('medicuria.cell',?,true)")) { s.setString(1, home.toString()); s.executeQuery().close(); }
      try (var s = c.prepareStatement("SELECT facility_id,subject_id,substr(evidence_ref,10),verified_by FROM medicuria_identity.workforce_accounts "
          + "WHERE cell_id=? AND status='ACTIVE' AND expires_at>clock_timestamp() AND verified_by IS NOT NULL AND verified_by<>subject_id "
          + "AND evidence_ref LIKE 'staff-id:%' AND employment_ref='hr-record:'||substr(evidence_ref,10) ORDER BY verified_at DESC,account_id LIMIT " + LIMIT)) {
        s.setObject(1, home);
        try (var r = s.executeQuery()) {
          while (r.next()) {
            if (!StaffId.isValid(r.getString(3))) continue;
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("facility_id", r.getObject(1, UUID.class));
            item.put("user_ref", r.getObject(2, UUID.class));
            item.put("staff_id", r.getString(3));
            item.put("approved_by", r.getObject(4, UUID.class));
            items.add(item);
          }
        }
      }
      c.rollback();
    }
    return items;
  }
}
