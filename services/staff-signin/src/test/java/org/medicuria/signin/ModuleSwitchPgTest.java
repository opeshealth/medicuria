package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.SQLException;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.http.ResponseEntity;
import tools.jackson.databind.ObjectMapper;

/**
 * Switching modules off and on, on two real databases like StaffAccountPgTest: the identity database with module_switch_authority_v1.sql says who
 * may, the sign-in database (V443) keeps the switches. The service runs as a restricted role that owns nothing. Invented people.
 */
class ModuleSwitchPgTest {
  private static final String RUNTIME = "signin_modules_probe";
  private static String url, screensUser, screensPw, ownerUser, ownerPw, signUrl, signUser, signPw;
  private final UUID cell = UUID.randomUUID(), otherCell = UUID.randomUUID(), fac = UUID.randomUUID(), it = UUID.randomUUID(), director = UUID.randomUUID(),
      administrator = UUID.randomUUID(), secondAdministrator = UUID.randomUUID(), nurse = UUID.randomUUID(), ended = UUID.randomUUID();
  private ModuleSwitchController api;

  @BeforeAll static void env() {
    assumeTrue("1".equals(System.getenv("MEDICURIA_IDENTITY_PG_TEST")) && "1".equals(System.getenv("MEDICURIA_SIGNIN_PG_TEST")),
        "set MEDICURIA_IDENTITY_PG_TEST=1 and MEDICURIA_SIGNIN_PG_TEST=1 with prepared databases");
    url = System.getenv("MEDICURIA_IDENTITY_TEST_JDBC_URL");
    screensUser = System.getenv("MEDICURIA_IDENTITY_TEST_SCREENS_USER"); screensPw = System.getenv("MEDICURIA_IDENTITY_TEST_SCREENS_PASSWORD");
    ownerUser = System.getenv("MEDICURIA_IDENTITY_TEST_OWNER_USER"); ownerPw = System.getenv("MEDICURIA_IDENTITY_TEST_OWNER_PASSWORD");
    signUrl = System.getenv("MEDICURIA_SIGNIN_TEST_JDBC_URL"); signUser = System.getenv("MEDICURIA_SIGNIN_TEST_USER"); signPw = System.getenv("MEDICURIA_SIGNIN_TEST_PASSWORD");
  }

  private void owner(String sql, Object... a) throws Exception {
    try (var c = DriverManager.getConnection(url, ownerUser, ownerPw)) {
      try (var s = c.createStatement()) { s.execute("SELECT set_config('medicuria.cell','" + cell + "',false),set_config('medicuria.facility','" + fac + "',false)"); }
      try (var s = c.prepareStatement(sql)) { for (int i = 0; i < a.length; i++) s.setObject(i + 1, a[i]); s.execute(); }
    }
  }
  private static Connection signIn() throws Exception { return DriverManager.getConnection(signUrl, signUser, signPw); }
  private static Connection restricted() throws Exception {
    Connection c = signIn();
    try (var s = c.createStatement()) { s.execute("SET ROLE " + RUNTIME); }
    return c;
  }
  private static long count(Connection c, String from) throws SQLException {
    try (var s = c.createStatement(); var r = s.executeQuery("SELECT count(*) FROM medicuria_signin." + from)) { r.next(); return r.getLong(1); }
  }
  private static String undo() throws Exception { return Files.readString(Path.of("db", "undo", "U443__module_switches.sql")); }

  @BeforeEach void seed() throws Exception {
    try (var c = signIn(); var s = c.createStatement()) {
      s.execute("DROP SCHEMA IF EXISTS medicuria_signin CASCADE");
      try (var files = Files.list(Path.of("db", "migration"))) {
        for (Path f : files.filter(x -> x.toString().endsWith(".sql")).sorted().toList()) s.execute(Files.readString(f));
      }
      s.execute("DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname='" + RUNTIME + "') THEN CREATE ROLE " + RUNTIME + " NOLOGIN NOSUPERUSER NOBYPASSRLS; END IF; END $$");
      s.execute("GRANT USAGE ON SCHEMA medicuria_signin TO " + RUNTIME);
      s.execute("GRANT SELECT, INSERT, UPDATE ON medicuria_signin.module_switches TO " + RUNTIME);
      s.execute("GRANT SELECT, INSERT ON medicuria_signin.module_switch_changes, medicuria_signin.audit TO " + RUNTIME);
    }
    String row = "INSERT INTO medicuria_identity.m33_authorities(cell_id,facility_id,admin_id,can_onboard,can_verify,active,valid_until,can_switch_modules) VALUES(?,?,?,?,?,true,now()+?::interval,?)";
    owner(row, cell, fac, it, true, false, "1 year", false);
    owner(row, cell, fac, administrator, false, false, "1 year", true);
    owner(row, cell, fac, secondAdministrator, false, true, "1 year", false);
    owner(row, cell, fac, ended, true, false, "-1 day", true);
    owner("INSERT INTO medicuria_identity.bg_authorities(cell_id,facility_id,actor_id,can_review,active,valid_until,reviews_by_setting) VALUES(?,?,?,true,true,now()+interval '1 year',true)", cell, fac, director);
    api = api(cell);
  }
  private ModuleSwitchController api(UUID of) {
    return new ModuleSwitchController(() -> of, new ModuleSwitchStore(CredentialStore.scoped(ModuleSwitchPgTest::restricted, of)),
        new StaffAdminController(() -> of, a -> "Bearer web".equals(a), url, screensUser, screensPw), a -> "Bearer web".equals(a) || "Bearer issuer".equals(a));
  }

  private ResponseEntity<String> turn(UUID who, String id, boolean on, long version, UUID command) {
    return api.turn("Bearer web", id, who.toString(), fac.toString(), command.toString(), String.valueOf(on), String.valueOf(version), "Not used in this hospital");
  }
  private ResponseEntity<String> turn(UUID who, String id, boolean on, long version) { return turn(who, id, on, version, UUID.randomUUID()); }
  private static void answers(int status, String error, ResponseEntity<String> r) {
    assertEquals(status, r.getStatusCode().value(), r.getBody());
    if (error != null) assertTrue(r.getBody().contains("\"" + error + "\""), r.getBody());
  }
  @SuppressWarnings("unchecked") private static Map<String, Object> json(String body) { return new ObjectMapper().readValue(body, Map.class); }
  private Map<String, Object> read(UUID who) {
    var r = api.read("Bearer web", who.toString(), fac.toString());
    answers(200, null, r);
    return json(r.getBody());
  }
  private static Map<?, ?> module(Map<String, Object> page, String id) {
    return ((List<?>) page.get("modules")).stream().map(m -> (Map<?, ?>) m).filter(m -> id.equals(m.get("id"))).findFirst().orElseThrow();
  }

  @Test void a_module_goes_off_and_on_at_once_with_its_history_and_audit() throws Exception {
    assertEquals("{\"version\":0,\"off\":[],\"prefixes\":{},\"kept\":{}}", api.off("Bearer issuer").getBody(), "no row: everything is on");
    assertEquals("{\"status\":\"APPLIED\",\"id\":\"M11\",\"on\":false,\"version\":1,\"listVersion\":1}", turn(director, "M11", false, 0).getBody());
    assertEquals("{\"status\":\"APPLIED\",\"id\":\"M08\",\"on\":false,\"version\":1,\"listVersion\":2}", turn(administrator, "M08", false, 0).getBody());
    var page = read(it);
    assertEquals("false", String.valueOf(module(page, "M11").get("on")));
    assertEquals(director.toString(), module(page, "M11").get("changedBy"));
    assertEquals("Not used in this hospital", module(page, "M11").get("reason"));
    assertEquals("true", String.valueOf(module(page, "M12").get("on")));
    assertNull(module(page, "M12").get("changedBy"));
    assertEquals("M08", ((Map<?, ?>) ((List<?>) page.get("log")).getFirst()).get("id"), "newest first");
    var off = json(api.off("Bearer web").getBody());
    assertEquals(List.of("M08", "M11"), off.get("off"));
    assertTrue(((List<?>) ((Map<?, ?>) off.get("kept")).get("clinical")).contains("medication:administer"));
    assertFalse(api.off("Bearer web").getBody().contains(director.toString()), "the short list names nobody");

    answers(200, null, turn(it, "M11", true, 1));
    page = read(it);
    assertEquals("true", String.valueOf(module(page, "M11").get("on")));
    assertEquals("2", String.valueOf(module(page, "M11").get("version")));
    assertEquals("3", String.valueOf(page.get("version")));
    try (var c = signIn()) {
      assertEquals(3, count(c, "audit WHERE kind='MODULE_SWITCHED' AND cell_id='" + cell + "'"));
      assertEquals(3, count(c, "module_switch_changes"));
    }
  }

  @Test void the_same_command_again_changes_nothing_and_answers_the_same() throws Exception {
    UUID command = UUID.randomUUID();
    answers(200, "APPLIED", turn(director, "M11", false, 0, command));
    answers(200, "APPLIED", turn(director, "M11", true, 1));
    assertEquals("{\"status\":\"REPLAYED\",\"id\":\"M11\",\"on\":false,\"version\":1,\"listVersion\":1}", turn(director, "M11", false, 0, command).getBody());
    answers(409, "idempotency_conflict", turn(director, "M12", false, 0, command));
    assertEquals("true", String.valueOf(module(read(it), "M11").get("on")), "a late retry does not switch it off again");
    try (var c = signIn()) { assertEquals(2, count(c, "module_switch_changes")); }
  }

  @Test void the_same_command_sent_many_times_at_once_is_carried_out_once() throws Exception {
    UUID command = UUID.randomUUID();
    List<Future<String>> all = new ArrayList<>();
    try (var pool = Executors.newFixedThreadPool(6)) { for (int i = 0; i < 6; i++) all.add(pool.submit(() -> turn(director, "M11", false, 0, command).getBody())); }
    int applied = 0;
    for (var f : all) { if (f.get().contains("APPLIED")) applied++; else assertTrue(f.get().contains("REPLAYED"), f.get()); }
    assertEquals(1, applied);
  }

  @Test void what_the_person_did_not_see_is_not_overwritten() {
    answers(200, null, turn(director, "M11", false, 0));
    answers(409, "stale_revision", turn(it, "M11", true, 0));
    answers(422, "nothing_changed", turn(it, "M11", false, 1));
  }

  @Test void the_modules_everybody_needs_to_get_in_can_never_be_off() throws Exception {
    for (String id : List.of("M01", "M29", "M30", "M32", "M33", "M34", "M40")) {
      answers(409, "module_always_on", turn(director, id, false, 0));
      try (var c = signIn(); var s = c.createStatement()) {
        s.execute("SELECT set_config('medicuria.signin_cell','" + cell + "',false)");
        var e = assertThrows(SQLException.class, () -> s.execute("INSERT INTO medicuria_signin.module_switches(cell_id,module_id,enabled,version,changed_by,changed_at,reason) VALUES ('"
            + cell + "','" + id + "',false,1,'" + director + "',now(),'straight into the table')"));
        assertEquals("23514", e.getSQLState(), "the database refuses it too");
      }
    }
    assertEquals("0", String.valueOf(read(it).get("version")));
  }

  @Test void a_wrong_question_is_refused() {
    String f = fac.toString(), d = director.toString(), k = UUID.randomUUID().toString();
    answers(404, "not_found", turn(director, "M99", false, 0));
    answers(422, "reason_required", api.turn("Bearer web", "M11", d, f, k, "false", "0", "no"));
    answers(400, "invalid_request", api.turn("Bearer web", "M11", d, f, k, "off", "0", "Not used here"));
    answers(400, "invalid_request", api.turn("Bearer web", "M11", d, f, k, "false", "-1", "Not used here"));
    answers(401, null, api.turn("Bearer issuer", "M11", d, f, k, "false", "0", "Not used here"));
    answers(401, null, api.off("Bearer other"));
    answers(401, null, api.off(null));
    assertEquals(List.of(), json(api.off("Bearer web").getBody()).get("off"));
  }

  @Test void only_the_director_and_the_administrators_may() throws Exception {
    for (UUID who : List.of(nurse, secondAdministrator, ended)) {
      answers(403, "authority_denied", turn(who, "M11", false, 0));
      answers(403, "authority_denied", api.read("Bearer web", who.toString(), fac.toString()));
    }
    answers(403, "authority_denied", api.turn("Bearer web", "M11", director.toString(), UUID.randomUUID().toString(), UUID.randomUUID().toString(), "false", "0", "Another facility"));
    for (UUID who : List.of(director, administrator, it)) read(who);
    try (var c = signIn()) { assertEquals(0, count(c, "module_switch_changes")); }
  }

  @Test void another_hospital_sees_and_changes_nothing() throws Exception {
    answers(200, null, turn(director, "M11", false, 0));
    assertEquals("{\"version\":0,\"off\":[],\"prefixes\":{},\"kept\":{}}", api(otherCell).off("Bearer issuer").getBody());
    try (var c = restricted()) { for (String t : List.of("module_switches", "module_switch_changes")) assertEquals(0, count(c, t), "no cell named: " + t); }
    try (var c = CredentialStore.scoped(ModuleSwitchPgTest::restricted, otherCell).open(); var s = c.createStatement()) {
      assertEquals(0, s.executeUpdate("UPDATE medicuria_signin.module_switches SET enabled=true"));
      var e = assertThrows(SQLException.class, () -> s.execute("INSERT INTO medicuria_signin.module_switches(cell_id,module_id,enabled,version,changed_by,changed_at,reason) VALUES ('"
          + cell + "','M12',false,1,'" + director + "',now(),'another hospital')"));
      assertEquals("42501", e.getSQLState());
    }
  }

  @Test void the_history_is_only_added_to() throws Exception {
    answers(200, null, turn(director, "M11", false, 0));
    try (var c = signIn(); var s = c.createStatement()) {
      s.execute("SELECT set_config('medicuria.signin_cell','" + cell + "',false)");
      assertThrows(SQLException.class, () -> s.execute("UPDATE medicuria_signin.module_switch_changes SET reason='something else'"));
      assertThrows(SQLException.class, () -> s.execute("DELETE FROM medicuria_signin.module_switch_changes"));
      assertThrows(SQLException.class, () -> s.execute(undo()), "undo refuses while there is a history");
    }
  }

  @Test void without_a_change_the_migration_can_be_undone() throws Exception {
    try (var c = signIn(); var s = c.createStatement()) {
      s.execute(undo());
      try (var r = s.executeQuery("SELECT to_regclass('medicuria_signin.module_switches') IS NULL")) { r.next(); assertTrue(r.getBoolean(1)); }
      s.execute(Files.readString(Path.of("db", "migration", "V443__module_switches.sql")));
    }
  }
}
