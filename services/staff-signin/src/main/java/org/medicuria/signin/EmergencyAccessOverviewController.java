package org.medicuria.signin;

import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.util.*;
import java.util.regex.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

/**
 * GET /internal/emergency-access-overview?viewer_ref=&facility_id=&limit= (contracts/openapi/medicuria-staff-signin-v1.yaml): the facility's
 * emergency (break-glass) accesses and their review status, for the director's "Emergency access" card. Read-only.
 *
 * <p>Caller: the web server only, with the back-channel secret (Authorization: Bearer, as the screen lock). The web server sends the
 * signed-in viewer's own reference after checking the viewer's session and the identity:emergency_access_overview permission; the database
 * then checks the viewer's own authority again (bg_authorities.can_view_overview or can_review, read_break_glass_overview in
 * services/identity/db/break_glass_review_overview_v1.sql), so a wrong viewer is refused there too. Reads the identity database with an
 * execute-only login (MEDICURIA_SIGNIN_IDENTITY_JDBC_URL, _DB_USER, _DB_PASSWORD); unset answers 503 not_configured.
 */
@RestController
class EmergencyAccessOverviewController {
  private static final Pattern REF = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
  private final SignInServer server;
  private final String url = System.getenv().getOrDefault("MEDICURIA_SIGNIN_IDENTITY_JDBC_URL", ""),
      user = System.getenv().getOrDefault("MEDICURIA_SIGNIN_IDENTITY_DB_USER", ""),
      password = System.getenv().getOrDefault("MEDICURIA_SIGNIN_IDENTITY_DB_PASSWORD", "");

  EmergencyAccessOverviewController(SignInServer server) { this.server = server; }

  private static ResponseEntity<String> answer(int status, Map<String, Object> body) {
    return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).header("Content-Type", "application/json").body(json(body));
  }

  /** Plain JSON writer for maps, lists, strings, numbers, booleans and null (the service carries no JSON library). */
  static String json(Object o) {
    if (o == null) return "null";
    // JSON already written by PostgreSQL (jsonb::text, the drawing-15 settings changes): passed through as it is.
    if (o instanceof AdminSettingsStore.RawJson raw) return raw.text();
    if (o instanceof Boolean || o instanceof Number) return String.valueOf(o);
    if (o instanceof Map<?, ?> m) {
      var b = new StringBuilder("{");
      for (var e : m.entrySet()) { if (b.length() > 1) b.append(','); b.append(json(String.valueOf(e.getKey()))).append(':').append(json(e.getValue())); }
      return b.append('}').toString();
    }
    if (o instanceof Collection<?> l) {
      var b = new StringBuilder("[");
      for (var v : l) { if (b.length() > 1) b.append(','); b.append(json(v)); }
      return b.append(']').toString();
    }
    var b = new StringBuilder("\"");
    for (char ch : String.valueOf(o).toCharArray()) {
      switch (ch) {
        case '"' -> b.append("\\\"");
        case '\\' -> b.append("\\\\");
        default -> { if (ch < 0x20 || ch == '<' || ch == '>' || ch == '&') b.append(String.format("\\u%04x", (int) ch)); else b.append(ch); }
      }
    }
    return b.append('"').toString();
  }

  /** Only the web server may ask. SQL state 42501 is the database refusing the viewer's own authority, so it is answered 403 and not 503. */
  @GetMapping("/internal/emergency-access-overview")
  ResponseEntity<String> overview(@RequestHeader(value = "Authorization", required = false) String auth,
      @RequestParam(value = "viewer_ref", required = false) String viewer, @RequestParam(value = "facility_id", required = false) String facility,
      @RequestParam(value = "limit", required = false, defaultValue = "100") int limit) {
    if (!server.backChannelCaller(auth)) return answer(401, Map.of("error", "unauthorized"));
    if (viewer == null || facility == null || !REF.matcher(viewer).matches() || !REF.matcher(facility).matches() || limit < 1 || limit > 500)
      return answer(400, Map.of("error", "invalid_request"));
    if (url.isBlank() || user.isBlank()) return answer(503, Map.of("error", "not_configured"));
    try {
      return answer(200, read(UUID.fromString(viewer), UUID.fromString(facility), limit));
    } catch (SQLException e) {
      if ("42501".equals(e.getSQLState())) return answer(403, Map.of("error", "authority_denied"));
      return answer(503, Map.of("error", "unavailable"));
    }
  }

  /** Sets cell and facility for the row rules before it reads. The database function decides whether this viewer may see the list. */
  Map<String, Object> read(UUID viewer, UUID facility, int limit) throws SQLException {
    try (Connection c = JdbcSource.open(url, user, password, 0)) {
      c.setReadOnly(true);
      c.setAutoCommit(false);
      try {
        try (var s = c.prepareStatement("SELECT set_config('medicuria.cell',?,true), set_config('medicuria.facility',?,true)")) {
          s.setString(1, server.cell().toString());
          s.setString(2, facility.toString());
          s.executeQuery().close();
        }
        List<Map<String, Object>> items = new ArrayList<>();
        int pending = 0, overdue = 0, active = 0;
        try (var s = c.prepareStatement("SELECT * FROM medicuria_identity.read_break_glass_overview(?,?,?,?)")) {
          s.setObject(1, server.cell());
          s.setObject(2, facility);
          s.setObject(3, viewer);
          s.setInt(4, limit);
          try (var r = s.executeQuery()) {
            while (r.next()) {
              Map<String, Object> m = new LinkedHashMap<>();
              m.put("grantId", r.getString("grant_id"));
              m.put("actorRef", r.getString("actor_ref"));
              var perms = r.getArray("permissions");
              m.put("permissions", perms == null ? List.of() : List.of((String[]) perms.getArray()));
              m.put("resourceRef", r.getString("resource_ref"));
              m.put("grantedAt", instant(r.getTimestamp("granted_at")));
              m.put("expiresAt", instant(r.getTimestamp("expires_at")));
              m.put("revokedAt", instant(r.getTimestamp("revoked_at")));
              m.put("currentlyActive", r.getBoolean("currently_active"));
              m.put("reviewStatus", r.getString("review_status"));
              m.put("reviewerRef", r.getString("reviewer_ref"));
              m.put("reviewedAt", instant(r.getTimestamp("reviewed_at")));
              m.put("reviewDeadline", instant(r.getTimestamp("review_deadline")));
              m.put("overdue", r.getBoolean("overdue"));
              m.put("noReviewShiftConfigured", r.getBoolean("no_review_shift_configured"));
              if ("PENDING".equals(r.getString("review_status"))) pending++;
              if (r.getBoolean("overdue")) overdue++;
              if (r.getBoolean("currently_active")) active++;
              items.add(m);
            }
          }
        }
        people(c, viewer, facility, limit, items);
        c.commit();
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("items", items);
        out.put("pendingReview", pending);
        out.put("overdue", overdue);
        out.put("active", active);
        return out;
      } catch (SQLException e) {
        c.rollback();
        throw e;
      }
    }
  }

  /**
   * Adds who used the access and who reviewed it, by name; the reason and mayReview only for a viewer who may review (read_break_glass_people in
   * access_decisions_v1.sql decides). An identity database without that function answers the list as before.
   */
  private void people(Connection c, UUID viewer, UUID facility, int limit, List<Map<String, Object>> items) throws SQLException {
    if (!"true".equals(StaffAdminController.one(c, "SELECT (to_regprocedure('medicuria_identity.read_break_glass_people(uuid,uuid,uuid,integer)') IS NOT NULL)::text"))) return;
    Map<Object, Map<String, Object>> byGrant = new HashMap<>();
    for (var m : items) byGrant.put(m.get("grantId"), m);
    try (var s = c.prepareStatement("SELECT * FROM medicuria_identity.read_break_glass_people(?,?,?,?)")) {
      s.setObject(1, server.cell()); s.setObject(2, facility); s.setObject(3, viewer); s.setInt(4, limit);
      try (var r = s.executeQuery()) {
        while (r.next()) {
          var m = byGrant.get(r.getString("grant_id"));
          if (m == null) continue;
          m.put("actorId", r.getString("actor_id")); m.put("actorName", r.getString("actor_name"));
          m.put("reviewerId", r.getString("reviewer_id")); m.put("reviewerName", r.getString("reviewer_name"));
          m.put("reason", r.getString("reason")); m.put("mayReview", r.getBoolean("may_review"));
        }
      }
    }
  }

  private static String instant(Timestamp t) { return t == null ? null : t.toInstant().toString(); }
}
