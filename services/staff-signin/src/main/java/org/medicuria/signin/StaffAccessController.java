package org.medicuria.signin;

import jakarta.servlet.http.HttpServletRequest;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Instant;
import java.util.*;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Ending what a person holds (contracts/openapi/medicuria-staff-signin-v1.yaml, /internal/workforce/access..., /privileges/..., /sign-ins):
 * all their access, the access of one request, one clinical privilege, or their sign-ins; and the two lists these pages need.
 *
 * <p>Who may do it, nobody on themselves, the audit row, the outbox row and the replay of a command id are in
 * services/identity/db/access_decisions_v1.sql. Here the sessions in the sign-in database end too, so a running session does not keep the old
 * rights. Callers and the person's own token are checked as in {@link StaffAdminController} and {@link StaffTokenGate}.
 */
@RestController
class StaffAccessController {
  /** What this class needs from the sign-in database; tests give their own. */
  interface SignIns {
    List<Map<String, Object>> recent() throws Exception;
    void end(UUID person, String why) throws Exception;
  }
  private final java.util.function.Supplier<UUID> cell;
  private final StaffAdminController identity;
  private final SignIns signIns;

  @org.springframework.beans.factory.annotation.Autowired
  StaffAccessController(SignInServer server, StaffAdminController identity) { this(server::cell, identity, of(server.store(), server::cell)); }
  StaffAccessController(java.util.function.Supplier<UUID> cell, StaffAdminController identity, SignIns signIns) { this.cell = cell; this.identity = identity; this.signIns = signIns; }

  static SignIns of(CredentialStore store, java.util.function.Supplier<UUID> cell) {
    return new SignIns() {
      public List<Map<String, Object>> recent() throws Exception { return recentSignIns(store.connections(), cell.get()); }
      public void end(UUID person, String why) throws Exception { store.endSessions(cell.get(), person, Instant.now(), why); }
    };
  }

  /**
   * The last successful sign-in of each person on each kind of device that may still be running: younger than the hospital's longest sign-in and
   * not ended since by an administrator. The sign-in keeps no list of open sessions, so signed_out_at is the person's last sign-out on any device.
   */
  static List<Map<String, Object>> recentSignIns(CredentialStore.Connections db, UUID cell) throws Exception {
    List<Map<String, Object>> out = new ArrayList<>();
    try (Connection c = db.open(); var q = c.prepareStatement("SELECT DISTINCT ON (e.user_ref,e.device_label) e.user_ref,e.device_label,e.occurred_at,"
        + "e.occurred_at+make_interval(hours=>s.session_max_hours) AS ends_by,(SELECT max(a.occurred_at) FROM medicuria_signin.audit a WHERE a.cell_id=e.cell_id AND a.kind='SIGNED_OUT' "
        + "AND a.staff_id=k.staff_id AND a.occurred_at>e.occurred_at) AS signed_out_at,COALESCE((SELECT b.kind='BLOCK' FROM medicuria_signin.device_block_events b "
        + "WHERE b.cell_id=e.cell_id AND b.device_hash=e.device_hash ORDER BY b.occurred_at DESC,b.event_id LIMIT 1),false) AS device_blocked "
        + "FROM medicuria_signin.sign_in_events e JOIN medicuria_signin.settings s ON s.cell_id=e.cell_id "
        + "LEFT JOIN medicuria_signin.credentials k ON k.cell_id=e.cell_id AND k.user_ref=e.user_ref "
        + "WHERE e.cell_id=? AND e.succeeded AND e.occurred_at>clock_timestamp()-make_interval(hours=>s.session_max_hours) "
        + "AND (k.sessions_valid_after IS NULL OR e.occurred_at>=k.sessions_valid_after) ORDER BY e.user_ref,e.device_label,e.occurred_at DESC")) {
      q.setObject(1, cell);
      try (var r = q.executeQuery()) {
        while (r.next()) {
          Map<String, Object> m = new LinkedHashMap<>();
          m.put("person_id", r.getString(1)); m.put("device", r.getString(2)); m.put("signed_in_at", r.getTimestamp(3).toInstant().toString());
          m.put("ends_by", r.getTimestamp(4).toInstant().toString());
          m.put("signed_out_at", r.getTimestamp(5) == null ? null : r.getTimestamp(5).toInstant().toString()); m.put("device_blocked", r.getBoolean(6));
          out.add(m);
        }
      }
    }
    out.sort(Comparator.comparing((Map<String, Object> m) -> String.valueOf(m.get("signed_in_at"))).reversed());
    return out;
  }

  // ---- lists -------------------------------------------------------------------------------------------------------------------

  /** Who somebody is on the access pages: every member of staff of the facility by name, not only those of the practitioner register. */
  @GetMapping("/internal/workforce/people")
  ResponseEntity<String> people(HttpServletRequest q) { return people(StaffAccountController.Form.of(q)); }
  ResponseEntity<String> people(StaffAccountController.Form f) {
    return identity.guarded(f, false, fac -> {
      var names = names(fac, f.ref("actor_ref"), false);
      return StaffAdminController.answer(200, Map.of("people", names.entrySet().stream().map(e -> Map.of("person_id", (Object) e.getKey(), "name", e.getValue())).toList()));
    });
  }
  @GetMapping("/internal/workforce/sign-ins")
  ResponseEntity<String> signIns(HttpServletRequest q) { return signIns(StaffAccountController.Form.of(q)); }
  ResponseEntity<String> signIns(StaffAccountController.Form f) {
    return identity.guarded(f, false, fac -> {
      // The sign-in database knows no facility: only people of the caller's own facility are answered.
      var names = names(fac, f.ref("actor_ref"), true);
      List<Map<String, Object>> rows = new ArrayList<>();
      for (var m : signIns.recent()) if (names.containsKey(m.get("person_id"))) { m.put("name", names.get(m.get("person_id"))); rows.add(m); }
      return StaffAdminController.answer(200, Map.of("sign_ins", rows));
    });
  }
  /** The staff by name for a holder of an access authority; with sessions, only for whoever may see or end sign-ins. */
  private Map<String, String> names(UUID fac, UUID actor, boolean sessions) throws SQLException {
    Map<String, String> out = new LinkedHashMap<>();
    identity.inTx(fac, c -> {
      if (sessions && !StaffAdminController.one(c, "SELECT (medicuria_identity.access_authorities(?,?,?)->'screens')::text", cell.get(), fac, actor).contains("\"SESSION_"))
        throw new SQLException("AUTHORITY_DENIED:SESSION_VIEW", "42501");
      try (var s = c.prepareStatement("SELECT person_id::text,name FROM medicuria_identity.access_people(?,?,?) ORDER BY name,person_id")) {
        s.setObject(1, cell.get()); s.setObject(2, fac); s.setObject(3, actor);
        try (var r = s.executeQuery()) { while (r.next()) out.put(r.getString(1), r.getString(2)); }
      }
      return "";
    });
    return out;
  }

  // ---- ending ------------------------------------------------------------------------------------------------------------------

  /** Everything this person holds: the grant and the jobs behind it. */
  @PostMapping("/internal/workforce/access/{personId}/end")
  ResponseEntity<String> endAccess(HttpServletRequest q, @PathVariable UUID personId) { return endAccess(StaffAccountController.Form.of(q), personId); }
  ResponseEntity<String> endAccess(StaffAccountController.Form f, UUID person) {
    return identity.guarded(f, true, fac -> {
      identity.inTx(fac, c -> StaffAdminController.one(c, "SELECT medicuria_identity.revoke_workforce_grant_with_reason(?,?,?,?,?)::text", cell.get(), fac, person, f.ref("actor_ref"), f.text("reason")));
      endSessions(person, "access ended");
      return StaffAdminController.answer(200, Map.of("status", "ENDED"));
    });
  }
  /** Only the extra access one request gave; the person keeps the access of their job. */
  @PostMapping("/internal/workforce/access-requests/{requestId}/end")
  ResponseEntity<String> endRequest(HttpServletRequest q, @PathVariable UUID requestId) { return endRequest(StaffAccountController.Form.of(q), requestId); }
  ResponseEntity<String> endRequest(StaffAccountController.Form f, UUID request) {
    return identity.guarded(f, true, fac -> {
      String done = identity.inTx(fac, c -> StaffAdminController.one(c, "SELECT medicuria_identity.end_requested_access(?,?,?,?,?)", request, cell.get(), fac,
          f.ref("actor_ref"), f.text("reason")));
      endSessions(UUID.fromString(done.substring("ENDED ".length())), "extra access ended");
      return StaffAdminController.answer(200, Map.of("status", "ENDED"));
    });
  }
  @PostMapping("/internal/workforce/privileges/{privilegeId}/withdrawal")
  ResponseEntity<String> withdraw(HttpServletRequest q, @PathVariable UUID privilegeId) { return withdraw(StaffAccountController.Form.of(q), privilegeId); }
  ResponseEntity<String> withdraw(StaffAccountController.Form f, UUID privilege) {
    return identity.guarded(f, true, fac -> StaffAdminController.answer(200, Map.of("status", identity.inTx(fac, c -> StaffAdminController.one(c,
        "SELECT medicuria_identity.withdraw_clinical_privilege(?,?,?,?,?,?)", f.ref("command_id"), cell.get(), fac, privilege, f.ref("actor_ref"), f.text("reason"))))));
  }
  /** Every session of the person, on every device: the sign-in ends sessions by person, not one by one. */
  @PostMapping("/internal/workforce/sign-ins/{personId}/end")
  ResponseEntity<String> endSignIn(HttpServletRequest q, @PathVariable UUID personId) { return endSignIn(StaffAccountController.Form.of(q), personId); }
  ResponseEntity<String> endSignIn(StaffAccountController.Form f, UUID person) {
    return identity.guarded(f, true, fac -> StaffAdminController.answer(200, Map.of("status", identity.inTx(fac, c -> {
      String done = StaffAdminController.one(c, "SELECT medicuria_identity.end_sign_in(?,?,?,?,?,?)", f.ref("command_id"), cell.get(), fac, person, f.ref("actor_ref"), f.text("reason"));
      // Before the commit: when the sessions cannot be ended, nothing says they were.
      if ("ENDED".equals(done)) try { signIns.end(person, "ended by an administrator"); } catch (Exception e) { throw new SQLException("sessions not ended", e); }
      return done;
    }))));
  }
  /** The access has ended by now, so a failure here is logged and not answered as a refusal; the rights of the services follow the grant. */
  private void endSessions(UUID person, String why) {
    try { signIns.end(person, why); }
    catch (Exception e) { System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "sessions not ended after: " + why + " (" + e.getClass().getSimpleName() + ")"); }
  }
}
