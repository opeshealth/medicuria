package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.DriverManager;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import org.junit.jupiter.api.*;
import org.springframework.http.ResponseEntity;

/**
 * Adding a staff member who can sign in, on two real databases (FORCE row security): the identity database with staff_onboarding_v1.sql, and
 * the sign-in database with V435. Same settings as StaffAdminPgTest and CredentialStorePgTest. Invented people and ids only.
 */
class StaffAccountPgTest {
  static final SecretHasher HASHER = new SecretHasher();
  static String url, screensUser, screensPw, ownerUser, ownerPw, signUrl, signUser, signPw;
  final UUID cell = UUID.randomUUID(), fac = UUID.randomUUID(), tenant = UUID.randomUUID(), maker = UUID.randomUUID(), checker = UUID.randomUUID(),
      stranger = UUID.randomUUID(), department = UUID.randomUUID();
  CredentialStore store;
  StaffAccountController api;
  StaffAdminController lifecycle;
  final List<UUID> ended = new CopyOnWriteArrayList<>();

  @BeforeAll static void env() {
    assumeTrue("1".equals(System.getenv("MEDICURIA_IDENTITY_PG_TEST")) && "1".equals(System.getenv("MEDICURIA_SIGNIN_PG_TEST")),
        "set MEDICURIA_IDENTITY_PG_TEST=1 and MEDICURIA_SIGNIN_PG_TEST=1 with prepared databases");
    url = System.getenv("MEDICURIA_IDENTITY_TEST_JDBC_URL");
    screensUser = System.getenv("MEDICURIA_IDENTITY_TEST_SCREENS_USER"); screensPw = System.getenv("MEDICURIA_IDENTITY_TEST_SCREENS_PASSWORD");
    ownerUser = System.getenv("MEDICURIA_IDENTITY_TEST_OWNER_USER"); ownerPw = System.getenv("MEDICURIA_IDENTITY_TEST_OWNER_PASSWORD");
    signUrl = System.getenv("MEDICURIA_SIGNIN_TEST_JDBC_URL"); signUser = System.getenv("MEDICURIA_SIGNIN_TEST_USER"); signPw = System.getenv("MEDICURIA_SIGNIN_TEST_PASSWORD");
  }

  String owner(String sql, Object... a) throws Exception {
    try (var c = DriverManager.getConnection(url, ownerUser, ownerPw)) {
      try (var s = c.createStatement()) { s.execute("SELECT set_config('medicuria.cell','" + cell + "',false),set_config('medicuria.facility','" + fac + "',false)"); }
      try (var s = c.prepareStatement(sql)) {
        for (int i = 0; i < a.length; i++) s.setObject(i + 1, a[i]);
        if (!s.execute()) return null;
        try (var r = s.getResultSet()) { return r.next() ? r.getString(1) : null; }
      }
    }
  }
  Connection signIn() throws Exception { return DriverManager.getConnection(signUrl, signUser, signPw); }
  static String job(String code, String key, boolean head, String audience, String permissions, String steps, boolean only) {
    return "{\"code\":\"" + code + "\",\"category\":\"OPERATIONS\",\"name_en\":\"" + key + "\",\"name_fr\":\"" + key + "\",\"menu_key\":\"job" + key + "\",\"password_only\":" + only
        + ",\"clinical_steps\":\"" + steps + "\",\"patient_scope\":" + "nurse".equals(key) + ",\"head\":" + head + ",\"audience\":\"" + audience + "\",\"permissions\":\"" + permissions + "\"}";
  }

  @BeforeEach void seed() throws Exception {
    try (var c = signIn(); var s = c.createStatement()) {
      s.execute("DROP SCHEMA IF EXISTS medicuria_signin CASCADE");
      try (var files = Files.list(Path.of("db", "migration"))) {
        for (Path f : files.filter(x -> x.toString().endsWith(".sql")).sorted().toList()) s.execute(Files.readString(f));
      }
    }
    store = new CredentialStore(CredentialStore.scoped(this::signIn, cell), HASHER);
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true), maker, "defaults for the test");
    owner("INSERT INTO medicuria_identity.m33_authorities VALUES(?,?,?,true,false,false,false,false,true,now()+interval '1 year')", cell, fac, maker);
    owner("INSERT INTO medicuria_identity.m33_authorities VALUES(?,?,?,false,true,false,false,false,true,now()+interval '1 year')", cell, fac, checker);
    owner("INSERT INTO medicuria_identity.admin_authorities VALUES(?,?,?,true,false,false,true,now()+interval '1 year')", cell, fac, maker);
    owner("INSERT INTO medicuria_identity.admin_authorities VALUES(?,?,?,false,true,true,true,now()+interval '1 year')", cell, fac, checker);
    String jobs = "[" + String.join(",",
        job("JOB_NURSE", "nurse", false, "medicuria-synthetic-operations", "m22:read,m22:create", "PRACTITIONER_REGISTRATION,MEDICATION_AUTHORITY", false),
        job("JOB_NURSE", "nurse", false, "medicuria-synthetic-clinical", "patient:read,triage:sign", "PRACTITIONER_REGISTRATION,MEDICATION_AUTHORITY", false),
        job("JOB_NURSE", "nurse", false, "medicuria-synthetic-hr", "m24:roster_read", "PRACTITIONER_REGISTRATION,MEDICATION_AUTHORITY", false),
        job("JOB_NURSE", "nurse", true, "medicuria-synthetic-operations", "m22:approve", "PRACTITIONER_REGISTRATION,MEDICATION_AUTHORITY", false),
        job("JOB_CASHIER", "cashier", false, "medicuria-synthetic-operations", "m19:read", "", false),
        job("JOB_IT", "it", false, "medicuria-synthetic-operations", "m33:read", "", true)) + "]";
    assertEquals("3", owner("SELECT medicuria_identity.install_job_access(?,?,?,?::jsonb,'medicuria-synthetic-operations','medicuria-synthetic-clinical')", cell, fac, tenant, jobs));
    lifecycle = new StaffAdminController(() -> cell, a -> "Bearer web".equals(a), url, screensUser, screensPw);
    var real = StaffAccountController.of(store, () -> cell);
    api = new StaffAccountController(() -> cell, a -> "Bearer web".equals(a), a -> "Bearer issuer".equals(a), lifecycle, new StaffAccountController.SignIns() {
      public String accountIdPrefix() throws Exception { return real.accountIdPrefix(); }
      public int highestSequence(String p) throws Exception { return real.highestSequence(p); }
      public boolean staffIdUsed(String s) throws Exception { return real.staffIdUsed(s); }
      public CredentialStore.OneTimePassword issue(String s, UUID p, boolean o, UUID i, UUID m) throws Exception { return real.issue(s, p, o, i, m); }
      public Map<UUID, CredentialStore.FirstSignIn> firstSignIns(Collection<UUID> p) throws Exception { return real.firstSignIns(p); }
      public void endSessions(UUID p, String why) throws Exception { ended.add(p); real.endSessions(p, why); }
    });
  }

  StaffAccountController.Form form(UUID actor, UUID command, String... kv) {
    Map<String, List<String>> m = new HashMap<>(Map.of("actor_ref", List.of(actor.toString()), "facility_id", List.of(fac.toString()), "command_id", List.of(command.toString())));
    for (int i = 0; i < kv.length; i += 2) m.merge(kv[i], List.of(kv[i + 1]), (x, y) -> { var l = new ArrayList<>(x); l.addAll(y); return l; });
    return new StaffAccountController.Form("Bearer web", m);
  }
  static String field(ResponseEntity<String> r, String key) {
    var m = java.util.regex.Pattern.compile("\"" + key + "\": ?\"([^\"]*)\"").matcher(r.getBody());
    return m.find() ? m.group(1) : null;
  }
  static void refusal(int status, String code, ResponseEntity<String> r) { assertEquals(status + " {\"error\":\"" + code + "\"}", r.getStatusCode().value() + " " + r.getBody()); }
  ResponseEntity<String> ok(ResponseEntity<String> r) { assertEquals(200, r.getStatusCode().value(), r.getBody()); return r; }
  ResponseEntity<String> create(UUID actor, UUID command, String... more) {
    var kv = new ArrayList<>(List.of("given_name", "Hervé", "family_name", "Essai", "department_id", department.toString()));
    kv.addAll(List.of(more));
    if (!kv.contains("job")) kv.addAll(List.of("job", "JOB_NURSE"));
    return api.create(form(actor, command, kv.toArray(String[]::new)));
  }
  ResponseEntity<String> decide(String account, UUID who, boolean approve) { return api.decide(form(who, UUID.randomUUID(), "approve", "" + approve, "note", "Checked with HR"), account); }
  ResponseEntity<String> entitlements(String person) { return api.entitlements(new StaffAccountController.Form("Bearer issuer", Map.of("user_ref", List.of(person)))); }
  String clinical(String person) throws Exception {
    return owner("SELECT array_to_string(permissions,',')||' '||patient_scope FROM medicuria_identity.staff_clinical_rights(?,?,?,?::uuid)", cell, tenant, fac, person);
  }
  /** An approved nurse: {account, person, staff ID}. */
  String[] nurse(String... more) {
    var r = ok(create(maker, UUID.randomUUID(), more));
    String account = field(r, "account_id");
    assertEquals("ready_for_first_sign_in", field(ok(decide(account, checker, true)), "state"));
    return new String[] {account, field(r, "user_ref"), field(r, "staff_id")};
  }
  long count(String table, String where) throws Exception { return Long.parseLong(owner("SELECT count(*) FROM medicuria_identity." + table + " WHERE cell_id='" + cell + "' AND " + where)); }

  @Test void aNewNurseIsCreatedApprovedAndSignsInWithExactlyTheRightsOfTheJob() throws Exception {
    var made = ok(create(maker, UUID.randomUUID()));
    String account = field(made, "account_id"), person = field(made, "user_ref"), staffId = field(made, "staff_id");
    assertEquals("waiting_for_approval", field(made, "state"));
    assertEquals("Hervé", field(made, "given_name"));
    assertEquals(StaffId.format("ACC", 1), staffId, "the database writes the same check digit as StaffId");
    assertTrue(made.getBody().contains("PRACTITIONER_REGISTRATION") && made.getBody().contains("MEDICATION_AUTHORITY") && made.getBody().contains("check_in_clinical_service"));
    refusal(404, "no_access", entitlements(person));
    refusal(409, "account_not_active", api.oneTimePassword(form(maker, UUID.randomUUID()), account));
    ok(decide(account, checker, true));
    var otp = ok(api.oneTimePassword(form(maker, UUID.randomUUID()), account));
    String secret = field(otp, "one_time_password");
    Instant now = Instant.now();
    var first = store.signIn(cell, staffId, CredentialStore.Method.PASSWORD, secret.toCharArray(), true, now);
    assertEquals(CredentialStore.Outcome.MUST_SET_PASSWORD_AND_PIN, first.outcome());
    assertEquals(CredentialStore.SetResult.OK, store.completeFirstSignIn(cell, staffId, secret.toCharArray(), "a long own password".toCharArray(), "402917".toCharArray(), now));
    var in = store.signIn(cell, staffId, CredentialStore.Method.PIN, "402917".toCharArray(), true, now);
    assertEquals(CredentialStore.Outcome.GRANTED, in.outcome());
    assertEquals(person, in.userRef().toString());
    String[] line = ok(entitlements(person)).getBody().split("\\|", -1);
    assertArrayEquals(new String[] {"jobnurse", "Hervé Essai", person, tenant.toString(), fac.toString(), cell.toString(),
        "medicuria-synthetic-clinical=patient:read,triage:sign;medicuria-synthetic-hr=m24:roster_read;medicuria-synthetic-operations=m22:create,m22:read", "1"}, Arrays.copyOf(line, 8));
    assertEquals("patient:read,triage:sign true", clinical(person));
    var state = ok(api.account(form(checker, UUID.randomUUID()), account));
    assertEquals("active", field(state, "state")); assertEquals("used", field(state, "one_time_password"));
    refusal(409, "already_active", api.oneTimePassword(form(maker, UUID.randomUUID()), account));
    // Audit and hand-off written with the changes; the one-time password appears in neither database.
    assertEquals(2, count("m33_screens_audit", "subject_ref='" + account + "'"));
    assertEquals(2, count("m33_outbox", "subject_ref='" + account + "'"));
    try (var c = signIn(); var s = c.createStatement(); var r = s.executeQuery("SELECT string_agg(a::text,' ')||(SELECT string_agg(x::text,' ') FROM medicuria_signin.credentials x)"
        + "||(SELECT string_agg(i::text,' ') FROM medicuria_signin.one_time_password_issues i) FROM medicuria_signin.audit a")) {
      r.next();
      assertTrue(r.getString(1).contains("ONE_TIME_PASSWORD_ISSUED"));
      assertFalse(r.getString(1).contains(secret));
    }
  }

  @Test void aRetryAfterALostReplyMakesOnePersonAndOneStaffId() throws Exception {
    UUID command = UUID.randomUUID();
    var pool = Executors.newFixedThreadPool(4);
    try {
      Set<String> seen = new HashSet<>();
      Callable<ResponseEntity<String>> again = () -> create(maker, command);
      for (var f : pool.invokeAll(Collections.nCopies(6, again))) seen.add(field(ok(f.get()), "staff_id") + field(f.get(), "user_ref"));
      assertEquals(1, seen.size());
    } finally { pool.shutdownNow(); }
    assertEquals(1, count("workforce_accounts", "true")); assertEquals(1, count("staff_assignments", "true"));
    refusal(409, "idempotency_conflict", create(maker, command, "job", "JOB_CASHIER"));
    // A refused request takes no number: the next person has the next one.
    refusal(422, "unknown_job", create(maker, UUID.randomUUID(), "job", "JOB_WIZARD"));
    assertEquals(StaffId.format("ACC", 2), field(ok(create(maker, UUID.randomUUID())), "staff_id"));
    // HR's own ID is kept, once.
    String hr = StaffId.format("PPH", 41);
    assertEquals(hr, field(ok(create(maker, UUID.randomUUID(), "staff_id", hr.toLowerCase(Locale.ROOT))), "staff_id"));
    refusal(409, "staff_id_taken", create(maker, UUID.randomUUID(), "staff_id", hr));
    refusal(422, "invalid_staff_id", create(maker, UUID.randomUUID(), "staff_id", "PPH-000041-" + (hr.endsWith("0") ? 1 : 0)));
  }

  @Test void nobodyCreatesOrApprovesWithoutTheirOwnAuthorityNorTheirOwnRequest() throws Exception {
    refusal(403, "authority_denied", create(stranger, UUID.randomUUID()));
    refusal(403, "authority_denied", create(checker, UUID.randomUUID()));
    refusal(403, "authority_denied", api.jobs(form(stranger, UUID.randomUUID())));
    refusal(403, "authority_denied", api.accounts(form(stranger, UUID.randomUUID())));
    // Even an administrator with both authorities cannot approve what they created.
    owner("UPDATE medicuria_identity.m33_authorities SET can_verify=true WHERE admin_id=?", maker);
    owner("UPDATE medicuria_identity.admin_authorities SET can_approve=true WHERE admin_id=?", maker);
    var made = ok(create(maker, UUID.randomUUID()));
    String account = field(made, "account_id"), person = field(made, "user_ref");
    refusal(403, "maker_checker_required", decide(account, maker, true));
    // Nor can the person concerned, if they ever held the authority.
    owner("INSERT INTO medicuria_identity.m33_authorities VALUES(?,?,?::uuid,true,true,false,false,false,true,now()+interval '1 year')", cell, fac, person);
    owner("INSERT INTO medicuria_identity.admin_authorities VALUES(?,?,?::uuid,true,true,true,true,now()+interval '1 year')", cell, fac, person);
    refusal(403, "maker_checker_required", decide(account, UUID.fromString(person), true));
    assertEquals("waiting_for_approval", field(ok(api.account(form(maker, UUID.randomUUID()), account)), "state"));
    ok(decide(account, checker, true));
    refusal(403, "maker_checker_required", api.oneTimePassword(form(UUID.fromString(person), UUID.randomUUID()), account));
    refusal(403, "maker_checker_required", api.addJob(form(UUID.fromString(person), UUID.randomUUID(), "job", "JOB_IT", "department_id", department.toString()), account));
    // Wrong caller secrets.
    assertEquals(401, api.accounts(new StaffAccountController.Form("Bearer issuer", Map.of())).getStatusCode().value());
    assertEquals(401, api.entitlements(new StaffAccountController.Form("Bearer web", Map.of("user_ref", List.of(person)))).getStatusCode().value());
  }

  @Test void withoutAnApprovedRunningJobOrWithASuspendedAccountThereIsNoAccess() throws Exception {
    refusal(404, "no_access", entitlements(UUID.randomUUID().toString()));
    // Refused by the second person.
    var made = ok(create(maker, UUID.randomUUID()));
    assertEquals("refused", field(ok(decide(field(made, "account_id"), checker, false)), "state"));
    refusal(404, "no_access", entitlements(field(made, "user_ref")));
    // Not started yet, then started: the grant is made without anyone's help.
    String[] later = later();
    refusal(404, "no_access", entitlements(later[1]));
    assertNull(clinical(later[1]));
    owner("UPDATE medicuria_identity.staff_assignments SET starts_at=now()-interval '1 minute' WHERE actor_id=?::uuid", later[1]);
    ok(entitlements(later[1]));
    // Expired.
    owner("UPDATE medicuria_identity.staff_assignments SET ends_at=now()-interval '1 second' WHERE actor_id=?::uuid", later[1]);
    refusal(404, "no_access", entitlements(later[1]));
    assertNull(clinical(later[1]));
    assertEquals("no_current_job", field(ok(api.account(form(maker, UUID.randomUUID()), later[0])), "state"));
    // Suspended: the token, the clinical right and the workforce grant stop together; a second person gives them back.
    String[] n = nurse();
    ok(entitlements(n[1]));
    ok(lifecycle.changeAccount("Bearer web", n[0], maker.toString(), fac.toString(), UUID.randomUUID().toString(), "SUSPEND", "Absent without leave", null, null));
    refusal(404, "no_access", entitlements(n[1]));
    assertNull(clinical(n[1]));
    assertEquals(1, count("workforce_grants", "actor_id='" + n[1] + "' AND NOT active"));
    refusal(409, "account_not_active", api.oneTimePassword(form(maker, UUID.randomUUID()), n[0]));
    UUID change = UUID.randomUUID();
    ok(lifecycle.changeAccount("Bearer web", n[0], maker.toString(), fac.toString(), change.toString(), "REACTIVATE", "Back from absence", null, null));
    refusal(404, "no_access", entitlements(n[1]));
    ok(lifecycle.decideAccount("Bearer web", change.toString(), checker.toString(), fac.toString(), UUID.randomUUID().toString(), true, null));
    ok(entitlements(n[1]));
    // A permission switched off in the catalog leaves the token.
    owner("UPDATE medicuria_identity.permission_catalog SET active=false WHERE cell_id=? AND permission='triage:sign'", cell);
    assertFalse(ok(entitlements(n[1])).getBody().contains("triage:sign"));
    assertEquals("patient:read true", clinical(n[1]));
  }
  private String[] later() {
    var made = ok(create(maker, UUID.randomUUID(), "starts_at", Instant.now().plus(Duration.ofDays(3)).toString(), "ends_at", Instant.now().plus(Duration.ofDays(90)).toString()));
    assertEquals("not_started", field(ok(decide(field(made, "account_id"), checker, true)), "state"));
    return new String[] {field(made, "account_id"), field(made, "user_ref")};
  }

  @Test void aLostOrExpiredOneTimePasswordIsReplacedAndShownOnce() throws Exception {
    String[] n = nurse();
    UUID command = UUID.randomUUID();
    String first = field(ok(api.oneTimePassword(form(maker, command), n[0])), "one_time_password");
    refusal(409, "already_issued", api.oneTimePassword(form(maker, command), n[0]));
    Instant after = Instant.now().plus(Duration.ofHours(73));
    assertEquals(CredentialStore.Outcome.REFUSED, store.signIn(cell, n[2], CredentialStore.Method.PASSWORD, first.toCharArray(), true, after).outcome(), "expired after 72 hours");
    assertEquals(CredentialStore.SetResult.WRONG_CURRENT_SECRET, store.completeFirstSignIn(cell, n[2], first.toCharArray(), "a long own password".toCharArray(), "402917".toCharArray(), after));
    String second = field(ok(api.oneTimePassword(form(maker, UUID.randomUUID()), n[0])), "one_time_password");
    assertNotEquals(first, second);
    Instant now = Instant.now();
    assertEquals(CredentialStore.Outcome.REFUSED, store.signIn(cell, n[2], CredentialStore.Method.PASSWORD, first.toCharArray(), true, now).outcome(), "the lost one no longer works");
    assertEquals(CredentialStore.Outcome.MUST_SET_PASSWORD_AND_PIN, store.signIn(cell, n[2], CredentialStore.Method.PASSWORD, second.toCharArray(), true, now).outcome());
    refusal(403, "authority_denied", api.oneTimePassword(form(checker, UUID.randomUUID()), n[0]));
    // An account made before V435 has no end and is unchanged.
    String old = StaffId.format("DEMO", 7);
    store.createAccount(cell, old, UUID.randomUUID(), "an older password".toCharArray(), maker);
    assertEquals(CredentialStore.Outcome.MUST_SET_PASSWORD_AND_PIN, store.signIn(cell, old, CredentialStore.Method.PASSWORD, "an older password".toCharArray(), true, now.plus(Duration.ofDays(400))).outcome());
  }

  @Test void anotherJobIsGivenByTwoPeopleAndTakenAwayAtOnce() throws Exception {
    String[] n = nurse("job", "JOB_NURSE:head");
    assertTrue(ok(entitlements(n[1])).getBody().contains("m22:approve"), "department head");
    assertTrue(entitlements(n[1]).getBody().startsWith("jobnurse2|"));
    UUID job = UUID.randomUUID();
    ok(api.addJob(form(maker, job, "job", "JOB_CASHIER", "department_id", department.toString()), n[0]));
    ok(api.addJob(form(maker, job, "job", "JOB_CASHIER", "department_id", department.toString()), n[0]));
    refusal(409, "idempotency_conflict", api.addJob(form(maker, job, "job", "JOB_IT", "department_id", department.toString()), n[0]));
    assertFalse(entitlements(n[1]).getBody().contains("m19:read"), "not before the second person");
    refusal(403, "authority_denied", api.decideJob(form(maker, UUID.randomUUID(), "approve", "true"), job.toString()));
    assertEquals("ACTIVE", field(ok(api.decideJob(form(checker, UUID.randomUUID(), "approve", "true"), job.toString())), "status"));
    assertEquals(List.of(UUID.fromString(n[1])), ended, "the next sign-in carries the new job");
    assertTrue(entitlements(n[1]).getBody().contains("m19:read"));
    UUID end = UUID.randomUUID();
    refusal(422, "reason_required", api.endJob(form(checker, end), job.toString()));
    ok(api.endJob(form(checker, end, "reason", "Moved back to the ward"), job.toString()));
    ok(api.endJob(form(checker, end, "reason", "Moved back to the ward"), job.toString()));
    assertFalse(entitlements(n[1]).getBody().contains("m19:read"));
    // Taking one of two jobs from a suspended person never switches the grant on again.
    UUID again = UUID.randomUUID();
    ok(api.addJob(form(maker, again, "job", "JOB_CASHIER", "department_id", department.toString()), n[0]));
    ok(api.decideJob(form(checker, UUID.randomUUID(), "approve", "true"), again.toString()));
    ok(lifecycle.changeAccount("Bearer web", n[0], maker.toString(), fac.toString(), UUID.randomUUID().toString(), "SUSPEND", "Absent without leave", null, null));
    ok(api.endJob(form(checker, UUID.randomUUID(), "reason", "No longer needed there"), again.toString()));
    assertEquals(0, count("workforce_grants", "actor_id='" + n[1] + "' AND active"));
    refusal(404, "no_access", entitlements(n[1]));
  }
}
