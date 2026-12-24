package org.medicuria.signin;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * The HR service's order to take away, or ask back, the sign-in of a person who leaves
 * (contracts/openapi/medicuria-staff-signin-leaving-v1.yaml; HR side: LeavingService, V1539).
 *
 * <p>Caller: the HR service only, with a secret of its own (MEDICURIA_SIGNIN_LEAVING_SECRET, 32 characters or more). It is not the web
 * server's back-channel secret, so neither can do the other's work. The order id is the command id of every try.
 *
 * <p>SUSPEND and CLOSE do three things, and the answer is 200 only when all are done, so HR keeps trying until the access is really gone:
 * the workforce account changes in the identity database (staff_leaving_v1.sql), the person's sessions end here, and a sign-in without a
 * verified workforce account (an older one) is locked here. All three may be repeated safely. REOPEN only writes a proposal that a second
 * person has to approve.
 */
@RestController
class LeavingAccessController {
  private static final Pattern REF = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
  private static final String ROLE = "medicuria_identity_leaving_runtime";

  /** What the sign-in database does for a leaving; a seam for the tests. */
  interface SignInSide {
    /** The person's reference by staff ID, or null when they have no sign-in here. */
    UUID personOf(UUID cell, String staffId) throws Exception;
    /** Ends the sessions and, when asked, locks the sign-in. False when the person has no sign-in here. */
    boolean shut(UUID cell, UUID person, boolean lock, Instant now) throws Exception;
  }

  private final java.util.function.Supplier<UUID> cell;
  private final SignInSide side;
  private final String secret, url, user, password;

  @Autowired
  LeavingAccessController(SignInServer server) {
    this(server::cell, new StoreSide(server::store), env("MEDICURIA_SIGNIN_LEAVING_SECRET"), env("MEDICURIA_SIGNIN_IDENTITY_LEAVING_JDBC_URL"),
        env("MEDICURIA_SIGNIN_IDENTITY_LEAVING_DB_USER"), env("MEDICURIA_SIGNIN_IDENTITY_LEAVING_DB_PASSWORD"));
  }
  LeavingAccessController(java.util.function.Supplier<UUID> cell, SignInSide side, String secret, String url, String user, String password) {
    if (!secret.isEmpty() && secret.length() < 32) throw new IllegalArgumentException("the leaving secret needs 32 characters or more");
    this.cell = cell; this.side = side; this.secret = secret; this.url = url; this.user = user; this.password = password;
  }
  private static String env(String name) { return System.getenv().getOrDefault(name, ""); }

  private static ResponseEntity<String> answer(int status, String key, String value) {
    return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).header("Content-Type", "application/json")
        .body(EmergencyAccessOverviewController.json(Map.of(key, value)));
  }
  private boolean caller(String authorization) { return hrCaller(secret, authorization); }
  /** The HR service, by its own secret; also asked by ApprovedAccountController. */
  static boolean hrCaller(String secret, String authorization) {
    return !secret.isEmpty() && authorization != null && authorization.startsWith("Bearer ")
        && MessageDigest.isEqual(authorization.substring(7).getBytes(StandardCharsets.UTF_8), secret.getBytes(StandardCharsets.UTF_8));
  }
  private static UUID ref(String s) { return s != null && REF.matcher(s).matches() ? UUID.fromString(s) : null; }

  /**
   * Carries out one order of HR. Refuses another caller, another hospital and an unknown action. The answer is 200 only when every part is done, so
   * HR repeats an order that got anything else.
   */
  @PostMapping("/internal/workforce/leavings/{orderId}")
  ResponseEntity<String> order(@RequestHeader(value = "Authorization", required = false) String auth, @PathVariable String orderId,
      @RequestParam(value = "cell_id", required = false) String cellId, @RequestParam(value = "facility_id", required = false) String facilityId,
      @RequestParam(value = "action", required = false) String action, @RequestParam(value = "authorised_by", required = false) String by,
      @RequestParam(value = "user_ref", required = false) String userRef, @RequestParam(value = "staff_id", required = false) String staffId) {
    if (!caller(auth)) return answer(401, "error", "unauthorized");
    UUID order = ref(orderId), facility = ref(facilityId), author = ref(by), person = ref(userRef);
    if (order == null || facility == null || author == null || action == null || !Set.of("SUSPEND", "CLOSE", "REOPEN").contains(action)
        || (userRef != null && !userRef.isEmpty() && person == null) || (staffId != null && !staffId.isEmpty() && !StaffId.isValid(staffId)))
      return answer(400, "error", "invalid_request");
    UUID home = cell.get();
    if (!home.equals(ref(cellId))) return answer(403, "error", "scope_denied");
    if (url.isBlank() || user.isBlank()) return answer(503, "error", "not_configured");
    try {
      // HR may not know the sign-in reference (the file was never linked); the staff ID is the same in both services.
      if (person == null && staffId != null && !staffId.isEmpty()) person = side.personOf(home, staffId);
      if (person == null) return answer(200, "status", "NO_SIGN_IN");
      if (person.equals(author)) return answer(403, "error", "maker_checker_required");
      String status = identity(home, facility, order, person, action, author);
      if ("REOPEN".equals(action)) return "NO_ACCOUNT".equals(status) ? answer(409, "error", "no_account") : answer(200, "status", status);
      // Every time, also on a repeated order: the first try may have stopped between the two databases.
      boolean known = side.shut(home, person, "NO_ACCOUNT".equals(status), Instant.now());
      if ("NO_ACCOUNT".equals(status)) status = known ? "LOCKED" : "NO_SIGN_IN";
      return answer(200, "status", status);
    } catch (SQLException e) {
      return StaffAdminController.refused(e);
    } catch (Exception e) {
      System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "leaving order not carried out (" + e.getClass().getSimpleName() + ")");
      return answer(503, "error", "unavailable");
    }
  }

  /** The identity database's part, in one transaction. The order id is the command id, so a repeated order gets the first answer. */
  private String identity(UUID home, UUID facility, UUID order, UUID person, String action, UUID author) throws SQLException {
    try (var c = JdbcSource.open(url, user, password, 5)) {
      c.setAutoCommit(false);
      try {
        try (var s = c.createStatement()) { s.execute("SET LOCAL ROLE " + ROLE); }
        try (var s = c.prepareStatement("SELECT set_config('medicuria.cell',?,true), set_config('medicuria.facility',?,true)")) {
          s.setString(1, home.toString()); s.setString(2, facility.toString()); s.executeQuery().close();
        }
        String out;
        try (var s = c.prepareStatement("SELECT medicuria_identity.m33_leaving_access(?,?,?,?,?,?)")) {
          s.setObject(1, order); s.setObject(2, home); s.setObject(3, facility); s.setObject(4, person); s.setString(5, action); s.setObject(6, author);
          try (var r = s.executeQuery()) { r.next(); out = r.getString(1); }
        }
        c.commit();
        return out;
      } catch (SQLException e) { c.rollback(); throw e; }
    }
  }

  /** The sign-in database: one transaction for the sessions, the lock and their audit rows. */
  static final class StoreSide implements SignInSide {
    private final java.util.function.Supplier<CredentialStore> store;
    StoreSide(java.util.function.Supplier<CredentialStore> store) { this.store = store; }
    @Override public UUID personOf(UUID cell, String staffId) throws Exception {
      try (var c = store.get().connections().open()) {
        try (var s = c.prepareStatement("SELECT user_ref FROM medicuria_signin.credentials WHERE cell_id=? AND staff_id=?")) {
          s.setObject(1, cell); s.setString(2, staffId);
          try (var r = s.executeQuery()) { return r.next() ? r.getObject(1, UUID.class) : null; }
        }
      }
    }
    @Override public boolean shut(UUID cell, UUID person, boolean lock, Instant now) throws Exception {
      if (!store.get().endSessions(cell, person, now)) return false;
      if (!lock) return true;
      try (var c = store.get().connections().open()) {
        c.setAutoCommit(false);
        String staffId = null;
        try (var s = c.prepareStatement("UPDATE medicuria_signin.credentials SET admin_locked=true,updated_at=? WHERE cell_id=? AND user_ref=? AND NOT admin_locked RETURNING staff_id")) {
          s.setTimestamp(1, Timestamp.from(now)); s.setObject(2, cell); s.setObject(3, person);
          try (var r = s.executeQuery()) { if (r.next()) staffId = r.getString(1); }
        }
        if (staffId != null) try (var s = c.prepareStatement("INSERT INTO medicuria_signin.audit(cell_id,staff_id,kind,reason,occurred_at) VALUES(?,?,'ACCOUNT_LOCKED','left the hospital',?)")) {
          s.setObject(1, cell); s.setString(2, staffId); s.setTimestamp(3, Timestamp.from(now)); s.executeUpdate();
        }
        c.commit();
      }
      return true;
    }
  }
}
