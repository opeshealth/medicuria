package org.medicuria.signin;

import jakarta.servlet.http.HttpServletRequest;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.*;
import java.util.function.Supplier;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

/**
 * Who stands in for the hospital director: one act for every service (contracts/openapi/medicuria-staff-signin-v1.yaml,
 * /internal/workforce/director-stand-ins). Every rule, the record, the audit row, the outbox row and the replay of a command id are in
 * services/identity/db/director_stand_in_v1.sql; the services read the rights from there, so there is nothing to keep in step.
 *
 * <p>Here the day is taken from the hospital's own clock, and an early end also ends the person's sign-ins before the commit: when that fails,
 * nothing was ended and the same press can be repeated. Callers and the person's own token are checked as in {@link StaffAdminController}.
 */
@RestController
class DirectorStandInController {
  /** What this class needs from the sign-in database; tests give their own. */
  interface SignIns {
    String zone() throws Exception;
    void end(UUID person, String why) throws Exception;
  }
  private final Supplier<UUID> cell;
  private final StaffAdminController identity;
  private final SignIns signIns;

  @org.springframework.beans.factory.annotation.Autowired
  DirectorStandInController(SignInServer server, StaffAdminController identity) {
    this(server::cell, identity, new SignIns() {
      public String zone() throws Exception { return server.store().timeZone(server.cell()); }
      public void end(UUID person, String why) throws Exception { server.store().endSessions(server.cell(), person, java.time.Instant.now(), why); }
    });
  }
  DirectorStandInController(Supplier<UUID> cell, StaffAdminController identity, SignIns signIns) { this.cell = cell; this.identity = identity; this.signIns = signIns; }

  @FunctionalInterface private interface Step { String run(Connection c, UUID facility) throws SQLException; }
  private static ResponseEntity<String> json(int status, String body) {
    return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).header("Content-Type", "application/json").body(body);
  }
  private ResponseEntity<String> step(StaffAccountController.Form f, boolean command, int status, Step work) {
    return identity.guarded(f, command, fac -> {
      try { return json(status, identity.inTx(fac, c -> work.run(c, fac))); }
      catch (SQLException e) {
        String code = refusal(e);
        if (code == null) throw e;
        return StaffAdminController.answer(code.equals("stand_in_overlap") ? 409 : code.equals("not_configured") ? 503 : 422, Map.of("error", code));
      }
    });
  }
  /** The refusals that only this page knows; null for the ones every access page shares. */
  static String refusal(SQLException e) {
    String m = String.valueOf(e.getMessage());
    for (String s : List.of("STAND_IN_OVERLAP", "STAND_IN_TOO_LONG", "STAND_IN_PERIOD", "STAND_IN_DECISIONS", "STAND_IN_NO_ACCOUNT", "STAND_IN_JOB_CONFLICT", "STAND_IN_NAMED_BACK", "STAND_IN_SAME_NAME"))
      if (m.contains(s)) return s.toLowerCase(Locale.ROOT);
    // The identity database of this installation does not have director_stand_in_v1.sql yet.
    return "42883".equals(e.getSQLState()) ? "not_configured" : null;
  }
  private static LocalDate day(StaffAccountController.Form f, String key) {
    try { return LocalDate.parse(Objects.requireNonNullElse(f.text(key), "")); } catch (java.time.DateTimeException e) { throw new StaffAccountController.Bad(422, "stand_in_period"); }
  }
  private static int number(StaffAccountController.Form f, String key) {
    String v = f.text(key);
    if (v == null || !v.matches("[0-9]{1,6}")) throw new StaffAccountController.Bad(400, "invalid_request");
    return Integer.parseInt(v);
  }
  private static String[] words(StaffAccountController.Form f, String key) {
    List<String> v = f.values().getOrDefault(key, List.of());
    if (v.size() > 40 || v.stream().anyMatch(x -> !x.matches("[A-Z][A-Z_]{1,39}"))) throw new StaffAccountController.Bad(422, "invalid_request");
    return v.toArray(String[]::new);
  }

  /** The list, the settings in force, the decisions that can be handed over and, for whoever may name, the people to choose from. */
  @GetMapping("/internal/workforce/director-stand-ins")
  ResponseEntity<String> page(HttpServletRequest q) { return page(StaffAccountController.Form.of(q)); }
  ResponseEntity<String> page(StaffAccountController.Form f) {
    return step(f, false, 200, (c, fac) -> StaffAdminController.one(c, "SELECT medicuria_identity.director_stand_in_page(?,?,?)::text", cell.get(), fac, f.ref("actor_ref")));
  }
  @PostMapping("/internal/workforce/director-stand-ins")
  ResponseEntity<String> name(HttpServletRequest q) { return name(StaffAccountController.Form.of(q)); }
  ResponseEntity<String> name(StaffAccountController.Form f) {
    return step(f, true, 201, (c, fac) -> {
      String zone;
      try { zone = ZoneId.of(signIns.zone()).getId(); } catch (Exception e) { throw new SQLException("time zone not read", e); }
      return StaffAdminController.one(c, "SELECT medicuria_identity.name_director_stand_in(?,?,?,?,?,?,?,?,?,?)::text", f.ref("command_id"), cell.get(), fac, f.ref("actor_ref"),
          f.ref("person_id"), day(f, "starts_on"), day(f, "ends_on"), zone, words(f, "decision"), f.limited("reason", 300));
    });
  }
  /** The second person, when the hospital asks for one. */
  @PostMapping("/internal/workforce/director-stand-ins/{id}/decision")
  ResponseEntity<String> decide(HttpServletRequest q, @PathVariable UUID id) { return decide(StaffAccountController.Form.of(q), id); }
  ResponseEntity<String> decide(StaffAccountController.Form f, UUID id) {
    return step(f, true, 200, (c, fac) -> StaffAdminController.one(c, "SELECT medicuria_identity.decide_director_stand_in(?,?,?,?,?,?,?)::text", f.ref("command_id"), cell.get(), fac,
        f.ref("actor_ref"), id, f.flag("approve"), f.limited("note", 300)));
  }
  @PostMapping("/internal/workforce/director-stand-ins/{id}/end")
  ResponseEntity<String> end(HttpServletRequest q, @PathVariable UUID id) { return end(StaffAccountController.Form.of(q), id); }
  ResponseEntity<String> end(StaffAccountController.Form f, UUID id) {
    return step(f, true, 200, (c, fac) -> {
      try (var s = c.prepareStatement("SELECT r::text,r->>'person_id',(r->>'begun')::boolean FROM medicuria_identity.end_director_stand_in(?,?,?,?,?,?) r")) {
        s.setObject(1, f.ref("command_id")); s.setObject(2, cell.get()); s.setObject(3, fac); s.setObject(4, f.ref("actor_ref")); s.setObject(5, id); s.setInt(6, number(f, "version"));
        try (var r = s.executeQuery()) {
          r.next();
          // Before the commit: when the sessions cannot be ended, nothing says that the standing in was.
          if (r.getBoolean(3)) try { signIns.end(UUID.fromString(r.getString(2)), "no longer stands in for the director"); } catch (Exception e) { throw new SQLException("sessions not ended", e); }
          return r.getString(1);
        }
      }
    });
  }
  /** Who may name, the longest period, which decisions, and whether a second person confirms. */
  @PostMapping("/internal/workforce/director-stand-ins/settings")
  ResponseEntity<String> settings(HttpServletRequest q) { return settings(StaffAccountController.Form.of(q)); }
  ResponseEntity<String> settings(StaffAccountController.Form f) {
    return step(f, true, 200, (c, fac) -> {
      StaffAdminController.one(c, "SELECT medicuria_identity.set_director_stand_in_rules(?,?,?,?,?,?,?,?,?,?)", f.ref("command_id"), cell.get(), fac, f.ref("actor_ref"), number(f, "version"),
          words(f, "namer"), number(f, "max_days"), words(f, "decision"), f.flag("second_person"), f.limited("reason", 300));
      return "{\"status\":\"SAVED\"}";
    });
  }
}
