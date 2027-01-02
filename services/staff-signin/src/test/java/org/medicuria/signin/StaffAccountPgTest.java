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
 * staff_account_approval_v1.sql, and the sign-in database with V435 and V436. The older tests run with the hospital setting "a second
 * administrator approves"; the ones that call humanResources() run with the default, "Human Resources approve". Same settings as StaffAdminPgTest and CredentialStorePgTest. Invented people and ids only.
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
    assertEquals("HUMAN_RESOURCES", store.accountApprover(cell), "the default is Human Resources");
    approver("SECOND_ADMINISTRATOR");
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
        job("JOB_HR_OFFICER", "hrofficer", false, "medicuria-synthetic-operations", "m33:read,m33:staff_account_approve,m37:inbox", "", false),
        job("JOB_IT", "it", false, "medicuria-synthetic-operations", "m33:read", "", true)) + "]";
    assertEquals("4", owner("SELECT medicuria_identity.install_job_access(?,?,?,?::jsonb,'medicuria-synthetic-operations','medicuria-synthetic-clinical')", cell, fac, tenant, jobs));
    lifecycle = new StaffAdminController(() -> cell, a -> "Bearer web".equals(a), url, screensUser, screensPw);
    var real = StaffAccountController.of(store, () -> cell);
    api = new StaffAccountController(() -> cell, a -> "Bearer web".equals(a), a -> "Bearer issuer".equals(a), lifecycle, new StaffAccountController.SignIns() {
      public String accountIdPrefix() throws Exception { return real.accountIdPrefix(); }
      public String accountApprover() throws Exception { return real.accountApprover(); }
      public int highestSequence(String p) throws Exception { return real.highestSequence(p); }
      public boolean staffIdUsed(String s) throws Exception { return real.staffIdUsed(s); }
      public CredentialStore.OneTimePassword issue(String s, UUID p, boolean o, UUID i, UUID m, String why) throws Exception { return real.issue(s, p, o, i, m, why); }
      public void unlock(String s, UUID by, String why) throws Exception { real.unlock(s, by, why); }
      public void resetPin(String s, UUID by, String why) throws Exception { real.resetPin(s, by, why); }
      public Map<UUID, CredentialStore.FirstSignIn> firstSignIns(Collection<UUID> p) throws Exception { return real.firstSignIns(p); }
      public Map<UUID, String> staffIds(Collection<UUID> p) throws Exception { return real.staffIds(p); }
      public void endSessions(UUID p, String why) throws Exception { ended.add(p); real.endSessions(p, why); }
    });
  }

  void approver(String who) throws Exception { try (var c = signIn(); var s = c.createStatement()) { s.execute("UPDATE medicuria_signin.settings SET staff_account_approver='" + who + "'"); } }
  /** The default setting, and one real HR officer who got the job through two administrators, as a hospital starts. */
  UUID humanResources() throws Exception {
    String person = nurse("job", "JOB_HR_OFFICER")[1];
    approver("HUMAN_RESOURCES");
    return UUID.fromString(person);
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

  /** What the HR service reads to link the staff file: only accounts a second person approved, by the staff ID they were approved with. */
  @Test void theHrServiceReadsTheApprovedAccountsAndNothingElse() throws Exception {
    String secret = "synthetic-leaving-secret-for-tests-only";
    var hr = new ApprovedAccountController(() -> cell, secret, url, screensUser, screensPw);
    assertEquals("{\"cell_id\":\"" + cell + "\",\"items\":[]}", ok(hr.approved("Bearer " + secret)).getBody());
    ok(create(maker, UUID.randomUUID()));
    assertFalse(ok(hr.approved("Bearer " + secret)).getBody().contains("staff_id"), "a request that waits is not an account");
    String[] n = nurse();
    assertEquals("{\"cell_id\":\"" + cell + "\",\"items\":[{\"facility_id\":\"" + fac + "\",\"user_ref\":\"" + n[1] + "\",\"staff_id\":\"" + n[2]
        + "\",\"approved_by\":\"" + checker + "\"}]}", ok(hr.approved("Bearer " + secret)).getBody(), "references and the staff ID, never a name");
    refusal(401, "unauthorized", hr.approved("Bearer web"));
    refusal(401, "unauthorized", new ApprovedAccountController(() -> cell, "", url, screensUser, screensPw).approved("Bearer "));
    refusal(503, "not_configured", new ApprovedAccountController(() -> cell, secret, "", "", "").approved("Bearer " + secret));
  }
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
    // The letters of the department, in the numbers HR never reaches.
    assertEquals(StaffId.format("NUR", 500_001), field(ok(create(maker, UUID.randomUUID(), "staff_id_letters", "NUR")), "staff_id"));
    refusal(422, "invalid_staff_id", create(maker, UUID.randomUUID(), "staff_id_letters", "nur"));
    // HR's own ID is kept, once.
    String hr = StaffId.format("PPH", 41);
    assertEquals(hr, field(ok(create(maker, UUID.randomUUID(), "staff_id", hr.toLowerCase(Locale.ROOT))), "staff_id"));
    refusal(409, "staff_id_taken", create(maker, UUID.randomUUID(), "staff_id", hr));
    refusal(422, "invalid_staff_id", create(maker, UUID.randomUUID(), "staff_id", "PPH-000041-" + (hr.endsWith("0") ? 1 : 0)));
  }

  /** Human Resources refuse because the job is wrong: the same person, with the same staff ID from HR, is prepared again. */
  @Test void aRefusedRequestCanBePreparedAgainForTheSamePerson() throws Exception {
    String hr = StaffId.format("PPH", 77);
    String first = field(ok(create(maker, UUID.randomUUID(), "staff_id", hr)), "account_id");
    refusal(409, "staff_id_taken", create(maker, UUID.randomUUID(), "staff_id", hr));
    assertEquals("refused", field(ok(decide(first, checker, false)), "state"));
    var again = ok(create(maker, UUID.randomUUID(), "staff_id", hr, "job", "JOB_CASHIER"));
    assertNotEquals(first, field(again, "account_id")); assertEquals(hr, field(again, "staff_id"));
    assertFalse(ok(api.accounts(form(maker, UUID.randomUUID()))).getBody().contains(first), "the refused one left the list");
    assertEquals("refused", field(ok(api.account(form(maker, UUID.randomUUID()), first)), "state"), "and is still kept");
    assertEquals("ready_for_first_sign_in", field(ok(decide(field(again, "account_id"), checker, true)), "state"));
    refusal(409, "staff_id_taken", create(maker, UUID.randomUUID(), "staff_id", hr));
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

  /** jobs=1 (staff_current_jobs_v1.sql): the approved jobs running now, one field more; without the question the line is as it was. */
  @Test void theIssuerLearnsTheJobsOnlyWhenItAsks() throws Exception {
    String[] n = nurse("job", "JOB_NURSE");
    java.util.function.Supplier<String[]> asked = () -> ok(api.entitlements(new StaffAccountController.Form("Bearer issuer", Map.of("user_ref", List.of(n[1]), "jobs", List.of("1"))))).getBody().split("\\|", -1);
    assertEquals(9, ok(entitlements(n[1])).getBody().split("\\|", -1).length, "an issuer that does not ask reads the line it knows");
    assertEquals(10, asked.get().length); assertEquals("JOB_NURSE", asked.get()[9]);
    String copy = "INSERT INTO medicuria_identity.staff_assignments(assignment_id,cell_id,facility_id,actor_id,profile_code,department,ward,department_head,starts_at,ends_at,requested_by,decided_by,decided_at,status) "
        + "SELECT gen_random_uuid(),cell_id,facility_id,actor_id,?,department,ward,false,now()+?::interval,now()+?::interval,requested_by,decided_by,decided_at,'ACTIVE' FROM medicuria_identity.staff_assignments WHERE actor_id=? AND profile_code='JOB_NURSE'";
    owner(copy, "JOB_CASHIER", "1 day", "2 days", UUID.fromString(n[1]));
    assertEquals("JOB_NURSE", asked.get()[9], "a job that starts tomorrow is not held today");
    owner(copy, "JOB_IT", "-1 day", "1 hour", UUID.fromString(n[1]));
    assertEquals("JOB_IT,JOB_NURSE", asked.get()[9], "a job given for some days counts while it runs");
    owner("UPDATE medicuria_identity.job_access SET active=false WHERE cell_id=? AND facility_id=? AND profile_code='JOB_IT'", cell, fac);
    assertEquals("JOB_NURSE", asked.get()[9], "a job switched off is not held");
    assertEquals("false", owner("SELECT has_function_privilege('public','medicuria_identity.staff_current_jobs(uuid,uuid,uuid)','EXECUTE')::text"));
    owner("ALTER FUNCTION medicuria_identity.staff_current_jobs(uuid,uuid,uuid) RENAME TO staff_current_jobs_away");
    try { assertEquals(9, asked.get().length, "an identity database without the function: the rights as before"); }
    finally { owner("ALTER FUNCTION medicuria_identity.staff_current_jobs_away(uuid,uuid,uuid) RENAME TO staff_current_jobs"); }
  }

  /** jobHeld: whether somebody else holds a job, for the HR service only and for its own hospital only. */
  @Test void theHrServiceLearnsWhetherSomebodyElseHoldsAJob() throws Exception {
    String hr = "synthetic-leaving-secret-for-tests-only";
    var held = new JobHeldController(() -> cell, hr, url, screensUser, screensPw);
    String home = cell.toString(), here = fac.toString();
    assertEquals("{\"held\":false}", ok(held.held("Bearer " + hr, home, here, "JOB_HR_OFFICER", null)).getBody(), "nobody yet");
    String officer = nurse("job", "JOB_HR_OFFICER")[1];
    assertEquals("{\"held\":true}", ok(held.held("Bearer " + hr, home, here, "JOB_PAYROLL_OFFICER,JOB_HR_OFFICER", "")).getBody());
    assertEquals("{\"held\":false}", ok(held.held("Bearer " + hr, home, here, "JOB_HR_OFFICER", officer)).getBody(), "the person asked about does not count");
    assertEquals("{\"held\":false}", ok(held.held("Bearer " + hr, home, here, "JOB_CASHIER", null)).getBody());
    assertEquals("{\"held\":false}", ok(held.held("Bearer " + hr, home, UUID.randomUUID().toString(), "JOB_HR_OFFICER", null)).getBody(), "another hospital of the cell does not see the job");
    refusal(403, "scope_denied", held.held("Bearer " + hr, UUID.randomUUID().toString(), here, "JOB_HR_OFFICER", null));
    refusal(401, "unauthorized", held.held("Bearer web", home, here, "JOB_HR_OFFICER", null));
    for (String wrong : List.of("", "HR", "JOB_HR_OFFICER,")) refusal(400, "invalid_request", held.held("Bearer " + hr, home, here, wrong, null));
    refusal(400, "invalid_request", held.held("Bearer " + hr, home, here, "JOB_HR_OFFICER", "somebody"));
  }

  /** The audit service asks for holders and leaves its pick here, with its own secret and for its own hospital only. */
  @Test void theAuditServiceAsksForHoldersAndLeavesItsPick() throws Exception {
    String own = "Bearer synthetic-audit-secret-for-tests-only";
    var audit = new AuditPickController(() -> cell, own.substring(7), url, screensUser, screensPw);
    String home = cell.toString(), here = fac.toString(), job = "JOB_HR_OFFICER", kept = "pick_key='m34.audit.reviewJobs' AND cell_id='" + cell + "'";
    assertEquals("{\"held\":false}", ok(audit.held(own, home, here, job)).getBody(), "nobody yet");
    nurse("job", job);
    assertEquals("{\"held\":true}", ok(audit.held(own, home, here, "JOB_MEDICAL_DIRECTOR," + job)).getBody());
    assertEquals("{\"held\":false}", ok(audit.held(own, home, UUID.randomUUID().toString(), job)).getBody(), "another hospital of the cell does not see the job");
    assertEquals(0, count("picked_jobs", kept), "asking writes nothing");
    ok(audit.note(own, home, here, job)); ok(audit.note(own, home, here, job));
    assertEquals(1, count("picked_jobs", kept + " AND source='AUDIT' AND jobs=ARRAY['" + job + "']"));
    ok(audit.note(own, home, here, ""));
    assertEquals(0, count("picked_jobs", kept), "by right: nobody can be missing");
    refusal(401, "unauthorized", audit.held("Bearer web", home, here, job)); refusal(401, "unauthorized", audit.note(null, home, here, job));
    refusal(403, "scope_denied", audit.note(own, UUID.randomUUID().toString(), here, job));
    refusal(400, "invalid_request", audit.held(own, home, here, "")); refusal(400, "invalid_request", audit.note(own, home, here, null));
    refusal(400, "invalid_request", audit.note(own, home, here, "BY_RIGHT"));
  }

  /** picked_jobs_v1.sql: before the last holder of a picked job stops it is said what is left without anybody; afterwards the administrators are told once a day. */
  @Test void aPickedJobThatLosesItsLastHolderIsSaidBeforeAndToldOnceADay() throws Exception {
    String[] n = nurse("job", "JOB_CASHIER"), other = nurse("job", "JOB_NURSE");
    String note = "SELECT medicuria_identity.note_picked_jobs(?,?,?,?::jsonb)::text";
    String picks = "{\"transfer_check_jobs\":[\"JOB_CASHIER\"],\"discount_decision_jobs\":[\"BY_RIGHT\",\"JOB_CASHIER\"],\"credit_decision_jobs\":[\"JOB_CASHIER\",\"JOB_NURSE\"]}";
    assertEquals("true", owner(note, cell, fac, "OPERATIONS", picks));
    assertEquals("false", owner(note, cell, fac, "OPERATIONS", picks), "the same picks change nothing");
    assertEquals(0, count("picked_jobs", "pick_key='discount_decision_jobs' AND cell_id='" + cell + "'"), "whoever holds the right decides: nobody can be missing");
    String job = owner("SELECT assignment_id FROM medicuria_identity.staff_assignments WHERE cell_id=? AND actor_id=?::uuid AND status='ACTIVE'", cell, n[1]);
    for (String[] way : new String[][] {{"account", n[0]}, {"staff", n[2]}, {"job", job}}) {
      String said = ok(api.picks(form(maker, UUID.randomUUID()), way[0], way[1])).getBody();
      assertTrue(said.contains("transfer_check_jobs") && !said.contains("credit_decision_jobs"), way[0] + " " + said);
    }
    assertFalse(ok(api.picks(form(maker, UUID.randomUUID()), "account", other[0])).getBody().contains("_jobs"));
    refusal(403, "authority_denied", api.picks(form(stranger, UUID.randomUUID()), "account", n[0]));
    refusal(404, "not_found", api.picks(form(maker, UUID.randomUUID()), "staff", "../x"));
    String tell = "SELECT medicuria_identity.picked_job_notices(?,?::date)::text", mine = "cell_id='" + cell + "' AND facts->>'request'='PICKS_EMPTY'";
    owner(tell, cell, "2027-02-01");
    assertEquals(0, count("staff_notices", mine), "somebody holds it");
    // The step itself is never stopped.
    ok(api.endJob(form(checker, UUID.randomUUID(), "reason", "Moved to another hospital"), job));
    owner(tell, cell, "2027-02-01");
    int first = count("staff_notices", mine);
    assertTrue(first > 0);
    owner(tell, cell, "2027-02-01");
    assertEquals(first, count("staff_notices", mine), "once a day");
    owner(tell, cell, "2027-02-02");
    assertEquals(2 * first, count("staff_notices", mine), "and again the next day");
    assertEquals("true", owner(note, cell, fac, "OPERATIONS", "{}"));
    owner(tell, cell, "2027-02-03");
    assertEquals(2 * first, count("staff_notices", mine), "the pick is gone");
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
    refusal(403, "maker_checker_required", api.decideJob(form(maker, UUID.randomUUID(), "approve", "true"), job.toString()));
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

  /** staff_line_names_v1.sql: name and staff ID of the people asked for, for the lines of the activity log. */
  @Test void theLinesOfTheActivityLogGetNameAndStaffIdOnlyForThePeopleAsked() throws Exception {
    String[] n = nurse(), other = nurse();
    UUID installed = UUID.randomUUID(), foreign = UUID.randomUUID(), bare = UUID.randomUUID(), nobody = UUID.randomUUID(), elsewhere = UUID.randomUUID();
    String people = "INSERT INTO medicuria_identity.staff_request_people(cell_id,facility_id,person_id,display_name,approves_staff_accounts,active,valid_until) VALUES(?,?,?,?,false,true,now()+interval '1 day')";
    owner(people, cell, fac, installed, "Hospital director"); owner(people, cell, elsewhere, foreign, "Other hospital");
    String bareId = StaffId.format("OPS", 77);
    for (var x : Map.of(bare, bareId, foreign, StaffId.format("OPS", 78)).entrySet()) store.createAccount(cell, x.getValue(), x.getKey(), "one-time-word-1".toCharArray(), maker);
    var body = ok(names("Bearer web", fac, n[1], installed.toString(), bare.toString(), foreign.toString(), nobody.toString())).getBody();
    assertTrue(body.contains(n[1]) && body.contains("Hervé Essai") && body.contains(n[2]), body);
    assertTrue(body.contains("Hospital director") && body.contains(bareId), body);
    for (String hidden : List.of(other[1], other[2], foreign.toString(), "Other hospital", StaffId.format("OPS", 78), nobody.toString(), "status", "jobs")) assertFalse(body.contains(hidden), hidden);
    // From the other facility the nurse and the director are not told.
    var there = ok(names("Bearer web", elsewhere, n[1], installed.toString(), foreign.toString())).getBody();
    assertTrue(there.contains("Other hospital") && !there.contains("Essai") && !there.contains("Hospital director") && !there.contains(n[2]), there);
    refusal(401, "unauthorized", names("Bearer issuer", fac, n[1]));
    refusal(400, "invalid_request", names("Bearer web", fac));
    refusal(400, "invalid_request", names("Bearer web", fac, "everyone"));
    refusal(400, "invalid_request", names("Bearer web", fac, Collections.nCopies(201, n[1]).toArray(String[]::new)));
  }
  ResponseEntity<String> names(String auth, UUID facility, String... people) {
    return api.names(new StaffAccountController.Form(auth, Map.of("facility_id", List.of(facility.toString()), "user_ref", List.of(people))));
  }

  /** staff_administrator_authority_v1.sql: the authority of a real IT administrator comes with the approved job and ends with it. */
  @Test void anApprovedItAdministratorAddsStaffAndEndsJobsButNeverTheirOwn() throws Exception {
    owner("INSERT INTO medicuria_identity.permission_catalog(cell_id,permission) SELECT ?,unnest(ARRAY['m33:account_onboard','m33:grant_request']) ON CONFLICT DO NOTHING", cell);
    owner("UPDATE medicuria_identity.role_profiles SET version=version+1,permissions=ARRAY['m33:account_onboard','m33:grant_request','m33:read'] WHERE cell_id=? AND profile_code='JOB_IT'", cell);
    UUID hr = humanResources();
    var made = ok(create(maker, UUID.randomUUID(), "job", "JOB_IT"));
    UUID it = UUID.fromString(field(made, "user_ref"));
    refusal(403, "authority_denied", create(it, UUID.randomUUID()));
    ok(decide(field(made, "account_id"), hr, true));
    // Adds a person and proposes a job; approves neither.
    var added = ok(create(it, UUID.randomUUID()));
    String account = field(added, "account_id"), person = field(added, "user_ref");
    refusal(403, "maker_checker_required", decide(account, it, true));
    ok(decide(account, hr, true));
    ok(api.oneTimePassword(form(it, UUID.randomUUID()), account));
    UUID job = UUID.randomUUID();
    ok(api.addJob(form(it, job, "job", "JOB_CASHIER", "department_id", department.toString()), account));
    ok(api.decideJob(form(hr, UUID.randomUUID(), "approve", "true"), job.toString()));
    // Ends it once, with a reason; Human Resources are told once.
    UUID end = UUID.randomUUID();
    refusal(422, "reason_required", api.endJob(form(it, end), job.toString()));
    for (int i = 0; i < 2; i++) ok(api.endJob(form(it, end, "reason", "Moved back to the ward"), job.toString()));
    assertFalse(entitlements(person).getBody().contains("m19:read"));
    assertEquals(1, count("staff_notices", "kind='ENDED' AND recipient='" + hr + "' AND facts->>'reason'='Moved back to the ward'"));
    assertEquals(1, count("staff_notices", "kind='ENDED'"));
    // Never their own job, and nobody else gained the step.
    String own = owner("SELECT assignment_id FROM medicuria_identity.staff_assignments WHERE cell_id=? AND actor_id=?", cell, it);
    refusal(403, "maker_checker_required", api.endJob(form(it, UUID.randomUUID(), "reason", "I am leaving"), own));
    String nurse = owner("SELECT assignment_id FROM medicuria_identity.staff_assignments WHERE cell_id=? AND actor_id=? AND status='ACTIVE'", cell, UUID.fromString(person));
    refusal(403, "authority_denied", api.endJob(form(UUID.fromString(person), UUID.randomUUID(), "reason", "Not a colleague's step"), own));
    // Who approves jobs (Human Resources, by the hospital's setting) may end one too, never their own (access_decisions_v1: access_may_end).
    ok(api.endJob(form(hr, UUID.randomUUID(), "reason", "Not needed any more"), nurse));
    String hrJob = owner("SELECT assignment_id FROM medicuria_identity.staff_assignments WHERE cell_id=? AND actor_id=? AND status='ACTIVE'", cell, hr);
    refusal(403, "maker_checker_required", api.endJob(form(hr, UUID.randomUUID(), "reason", "I am leaving"), hrJob));
    // The job ends: so does the authority.
    ok(api.endJob(form(maker, UUID.randomUUID(), "reason", "Contract ended"), own));
    refusal(403, "authority_denied", create(it, UUID.randomUUID()));
    refusal(403, "authority_denied", api.endJob(form(it, UUID.randomUUID(), "reason", "Too late for this"), nurse));
  }

  @Test void humanResourcesApproveAndASecondAdministratorDoesNot() throws Exception {
    UUID hr = humanResources();
    var made = ok(create(maker, UUID.randomUUID(), "department_name", "Maternité"));
    String account = field(made, "account_id"), person = field(made, "user_ref");
    assertTrue(made.getBody().contains("\"decision_block\": \"YOU_PREPARED_IT\""), made.getBody());
    // The second administrator reads the request and is told who decides; neither this path nor the older screens let them decide.
    assertTrue(ok(api.account(form(checker, UUID.randomUUID()), account)).getBody().contains("\"decision_block\": \"HUMAN_RESOURCES_DECIDES\""));
    refusal(403, "human_resources_approves", decide(account, checker, true));
    var older = assertThrows(java.sql.SQLException.class, () -> lifecycle.inTx(fac, c -> {
      try (var s = c.prepareStatement("SELECT medicuria_identity.verify_workforce_account(?::uuid,?,?,?,true)")) {
        s.setString(1, account); s.setObject(2, cell); s.setObject(3, fac); s.setObject(4, checker); s.executeQuery().close(); return "";
      }
    }));
    assertTrue(older.getMessage().contains("APPROVER_DENIED:HUMAN_RESOURCES"), older.getMessage());
    refusal(403, "maker_checker_required", decide(account, maker, true));
    // Human Resources see the request, the person who asked and the rights of the job, and nothing else of account administration.
    assertTrue(ok(api.accounts(form(hr, UUID.randomUUID()))).getBody().contains(account));
    assertTrue(ok(api.jobs(form(hr, UUID.randomUUID()))).getBody().contains("triage:sign"));
    refusal(403, "authority_denied", create(hr, UUID.randomUUID()));
    refusal(422, "reason_required", api.decide(form(hr, UUID.randomUUID(), "approve", "false"), account));
    assertEquals("ready_for_first_sign_in", field(ok(decide(account, hr, true)), "state"));
    refusal(403, "authority_denied", api.oneTimePassword(form(hr, UUID.randomUUID()), account));
    refusal(403, "authority_denied", lifecycle.changeAccount("Bearer web", account, hr.toString(), fac.toString(), UUID.randomUUID().toString(), "SUSPEND", "Absent without leave", null, null));
    ok(api.oneTimePassword(form(maker, UUID.randomUUID()), account));
    ok(entitlements(person));
    // An added job follows the same rule.
    UUID job = UUID.randomUUID();
    ok(api.addJob(form(maker, job, "job", "JOB_CASHIER", "department_id", department.toString()), account));
    refusal(403, "human_resources_approves", api.decideJob(form(checker, UUID.randomUUID(), "approve", "true"), job.toString()));
    refusal(422, "reason_required", api.decideJob(form(hr, UUID.randomUUID(), "approve", "false"), job.toString()));
    assertEquals("ACTIVE", field(ok(api.decideJob(form(hr, UUID.randomUUID(), "approve", "true"), job.toString())), "status"));
    // They approved it, so they may end it; the person who holds the job is told by the ordinary notice.
    ok(api.endJob(form(hr, UUID.randomUUID(), "reason", "Not needed any more"), job.toString()));
  }

  @Test void nobodyInHumanResourcesDecidesTheirOwnRequestOrAfterTheirJobEnded() throws Exception {
    UUID hr = humanResources();
    String mine = owner("SELECT account_id FROM medicuria_identity.staff_account_people WHERE subject_id=?", hr);
    UUID job = UUID.randomUUID();
    ok(api.addJob(form(maker, job, "job", "JOB_CASHIER", "department_id", department.toString()), mine));
    refusal(403, "maker_checker_required", api.decideJob(form(hr, UUID.randomUUID(), "approve", "true"), job.toString()));
    // An HR officer who also prepares accounts never approves one of their own.
    owner("INSERT INTO medicuria_identity.m33_authorities VALUES(?,?,?,true,false,false,false,false,true,now()+interval '1 year')", cell, fac, hr);
    owner("INSERT INTO medicuria_identity.admin_authorities VALUES(?,?,?,true,false,false,true,now()+interval '1 year')", cell, fac, hr);
    String account = field(ok(create(hr, UUID.randomUUID())), "account_id");
    refusal(403, "maker_checker_required", decide(account, hr, true));
    // The setting changes: what waits keeps the rule it was made under, the next request follows the new one.
    String waiting = field(ok(create(maker, UUID.randomUUID())), "account_id");
    approver("SECOND_ADMINISTRATOR");
    String next = field(ok(create(maker, UUID.randomUUID())), "account_id");
    refusal(403, "second_administrator_approves", decide(next, hr, true));
    refusal(403, "human_resources_approves", decide(waiting, checker, true));
    ok(decide(next, checker, true));
    // The HR job ends: the right ends with it.
    owner("UPDATE medicuria_identity.staff_assignments SET starts_at=now()-interval '1 day',ends_at=now()-interval '1 second' WHERE actor_id=? AND profile_code='JOB_HR_OFFICER'", hr);
    refusal(403, "human_resources_approves", decide(waiting, hr, true));
  }

  @Test void eachRequestAndDecisionIsToldOnce() throws Exception {
    UUID hr = humanResources();
    var sent = new ArrayList<String>();
    var answers = new ArrayDeque<StaffNoticeSender.Answer>();
    var sender = new StaffNoticeSender(() -> cell, lifecycle, () -> "en", () -> java.time.ZoneOffset.UTC, (n, text, locale) -> {
      sent.add(n.message() + "|" + n.recipient() + "|" + text.title() + "|" + text.body() + "|" + text.link());
      return answers.isEmpty() ? StaffNoticeSender.Answer.DELIVERED : answers.poll();
    });
    sender.run(); sent.clear();
    UUID command = UUID.randomUUID();
    String account = field(ok(create(maker, command, "department_name", "Maternité")), "account_id");
    ok(create(maker, command, "department_name", "Maternité"));
    assertEquals(1, count("staff_notices", "kind='REQUEST' AND recipient='" + hr + "' AND account_id='" + account + "'"));
    // The notification service is down, then answers: the same message id, so it keeps one message.
    answers.add(StaffNoticeSender.Answer.UNREACHABLE);
    assertEquals(0, sender.run());
    assertEquals(0, sender.run(), "held until the next try");
    owner("UPDATE medicuria_identity.staff_notices SET next_attempt_at=now()-interval '1 second' WHERE status='PENDING'");
    assertEquals(1, sender.run());
    assertEquals(2, sent.size()); assertEquals(sent.get(0), sent.get(1));
    assertTrue(sent.get(0).contains("|" + hr + "|Staff account to approve: Hervé Essai|") && sent.get(0).contains("Job: nurse\nDepartment: Maternité") && sent.get(0).endsWith("/workforce/hr/accounts/" + account), sent.get(0));
    assertEquals(0, sender.run());
    // The answer goes to the administrator who prepared it, with the reason.
    UUID no = UUID.randomUUID();
    ok(api.decide(form(hr, no, "approve", "false", "note", "Contract not signed"), account));
    ok(api.decide(form(hr, no, "approve", "false", "note", "Contract not signed"), account));
    sent.clear();
    assertEquals(1, sender.run());
    assertTrue(sent.get(0).contains("|" + maker + "|Account refused: Hervé Essai|Hervé Essai refused") && sent.get(0).contains("Reason: Contract not signed"), sent.get(0));
    // Many requests that wait together are one message; one decided before it was sent is not announced.
    String early = field(ok(create(maker, UUID.randomUUID())), "account_id");
    for (int i = 0; i < 3; i++) ok(create(maker, UUID.randomUUID()));
    ok(decide(early, hr, true));
    sent.clear();
    assertEquals(2, sender.run());
    assertTrue(sent.stream().anyMatch(x -> x.contains("|3 staff accounts to approve|") && x.endsWith("|/workforce/hr/accounts")), sent.toString());
    assertTrue(sent.stream().anyMatch(x -> x.contains("|Account approved: Hervé Essai|")), sent.toString());
    assertEquals(0, count("staff_notices", "status='PENDING'"));
  }

  /** break_glass_review_notice_v1.sql: the reviewers are told when an emergency access has ended and when its review is late, never the person who used it. */
  @Test void anEmergencyAccessThatEndedIsToldToItsReviewers() throws Exception {
    UUID user = UUID.randomUUID(), reviewer = UUID.randomUUID(), former = UUID.randomUUID();
    owner("INSERT INTO medicuria_identity.bg_authorities(cell_id,facility_id,actor_id,can_request,can_review,active,valid_until) SELECT ?,?,x,true,x<>?,true,CASE WHEN x=? THEN now()-interval '1 day' ELSE now()+interval '1 day' END FROM unnest(ARRAY[?,?,?]) x",
        cell, fac, stranger, former, user, reviewer, former);
    var sent = new ArrayList<String>();
    var sender = new StaffNoticeSender(() -> cell, lifecycle, () -> "en", () -> java.time.ZoneOffset.UTC, (n, text, locale) -> {
      sent.add(n.recipient() + "|" + text.title() + "|" + text.body() + "|" + text.link()); return StaffNoticeSender.Answer.DELIVERED;
    });
    String grant = "INSERT INTO medicuria_identity.break_glass_grants(grant_id,cell_id,facility_id,actor_id,permissions,reason,granted_at,expires_at) SELECT ?,?,?,?,ARRAY['clinical:emergency-patient-access'],'Unconscious patient',t,t+interval '30 minutes' FROM (SELECT now()-?::interval AS t) x";
    UUID first = UUID.randomUUID();
    owner(grant, first, cell, fac, user, "10 minutes");
    assertEquals(0, sender.run(), "the access still runs");
    UUID ended = UUID.randomUUID();
    owner(grant, ended, cell, fac, user, "1 hour");
    assertEquals(1, sender.run()); assertEquals(0, sender.run(), "told once");
    assertTrue(sent.get(0).startsWith(reviewer + "|Emergency access to review|") && sent.get(0).contains("Review it by: ") && sent.get(0).endsWith("/workforce/access/emergency-access-review"), sent.get(0));
    assertFalse(sent.get(0).contains("Unconscious"), "the reason stays on the review page");
    // Past the deadline (24 hours after the end): one more message; a reviewed access is not announced.
    owner("INSERT INTO medicuria_identity.bg_review_delays(cell_id,facility_id,review_hours) VALUES(?,?,1)", cell, fac);
    owner(grant, UUID.randomUUID(), cell, fac, user, "3 hours");
    UUID reviewed = UUID.randomUUID();
    owner(grant, reviewed, cell, fac, user, "4 hours");
    owner("UPDATE medicuria_identity.break_glass_grants SET review_status='ACCEPTED',reviewed_by=?,reviewed_at=now() WHERE grant_id=?", reviewer, reviewed);
    sent.clear();
    assertEquals(1, sender.run()); assertTrue(sent.get(0).startsWith(reviewer + "|Emergency access review is late|"), sent.get(0));
    assertEquals(2, count("staff_notices", "kind='EMERGENCY_REVIEW'")); assertEquals(0, count("staff_notices", "recipient IN('" + user + "','" + former + "')"));
  }

  /** administration_settings_v1.sql: the approved values of the settings page rule the emergency access and the review of all access. */
  @Test void theSettingsPageRulesTheEmergencyAccessAndTheReviewOfAllAccess() throws Exception {
    var sync = new AdministrationSettingsSync(() -> cell, lifecycle, store);
    var settings = new AdminSettingsController(() -> cell, new AdminSettingsStore(CredentialStore.scoped(this::signIn, cell)), lifecycle);
    assertTrue(sync.run()); assertFalse(sync.run(), "nothing is written when nothing changed");
    owner("INSERT INTO medicuria_identity.bg_eligible_permissions VALUES(?,'clinical:emergency-patient-access') ON CONFLICT DO NOTHING", cell);
    owner("INSERT INTO medicuria_identity.bg_authorities(cell_id,facility_id,actor_id,can_request,can_review,active,valid_until) SELECT ?,?,x,true,false,true,now()+interval '1 day' FROM unnest(ARRAY[?,?]) x", cell, fac, stranger, checker);
    String ask = "SELECT round(extract(epoch FROM medicuria_identity.request_break_glass(?,?,?,?,ARRAY['clinical:emergency-patient-access'],'Unconscious patient',NULL)-now())/60)::text";
    UUID early = UUID.randomUUID();
    assertEquals("30", owner(ask, early, cell, fac, stranger), "the length every access had before");
    assertEquals("PENDING", field(ok(settings.propose("Bearer web", proposal(maker, "ema", "45", "rev", "3"))), "status"));
    assertFalse(sync.run(), "a change that waits for its second person changes nothing");
    String id = field(settings.read("Bearer web", maker.toString(), fac.toString()), "proposalId");
    owner("UPDATE medicuria_identity.m33_authorities SET can_onboard=true WHERE admin_id=?", checker);
    assertEquals("APPROVED", field(ok(settings.decide("Bearer web", id, checker.toString(), fac.toString(), UUID.randomUUID().toString(), true, null)), "status"));
    assertTrue(sync.run());
    assertEquals("45", owner(ask, UUID.randomUUID(), cell, fac, checker));
    assertEquals("30", owner("SELECT duration_minutes::text FROM medicuria_identity.break_glass_grants WHERE grant_id=?", early), "a running access keeps its length");
    var longer = assertThrows(java.sql.SQLException.class, () -> owner("UPDATE medicuria_identity.break_glass_grants SET duration_minutes=60 WHERE grant_id=?", early));
    assertTrue(longer.getMessage().contains("break_glass_grants_length"), longer.getMessage());
    // Nothing to review on the first day; after the months one message to each administrator who can start a review, once.
    var sent = new ArrayList<String>();
    var sender = new StaffNoticeSender(() -> cell, lifecycle, () -> "en", () -> java.time.ZoneOffset.UTC, (n, text, locale) -> {
      sent.add(n.recipient() + "|" + text.title() + "|" + text.body() + "|" + text.link()); return StaffNoticeSender.Answer.DELIVERED;
    });
    assertEquals(0, sender.run());
    owner("UPDATE medicuria_identity.administration_settings SET access_review_from=now()-interval '2 months 25 days'");
    assertEquals(0, sender.run());
    owner("UPDATE medicuria_identity.administration_settings SET access_review_from=now()-interval '3 months 1 day'");
    assertEquals(1, sender.run()); assertEquals(0, sender.run(), "told once, then counted again");
    assertTrue(sent.get(0).startsWith(maker + "|Time to review all access|All access is reviewed every 3 months.") && sent.get(0).endsWith("|/workforce/access/access-reviews-and-revocation"), sent.toString());
    assertEquals(1, count("m33_outbox", "event_type='ACCESS_REVIEW_DUE'"));
  }

  /** V439: helping a person who cannot get in. The same administrators as the one-time password, a reason, never for oneself. */
  @Test void anAdministratorUnlocksResetsThePinAndReplacesThePassword() throws Exception {
    String[] n = nurse();
    var why = new String[] {"reason", "Identity checked at the desk"};
    refusal(409, "no_sign_in_yet", api.unlock(form(maker, UUID.randomUUID(), why), n[0]));
    String first = field(ok(api.oneTimePassword(form(maker, UUID.randomUUID()), n[0])), "one_time_password");
    assertEquals(CredentialStore.SetResult.OK, store.completeFirstSignIn(cell, n[2], first.toCharArray(), "a long own password".toCharArray(), "402917".toCharArray(), Instant.now()));
    try (var c = CredentialStore.scoped(this::signIn, cell).open(); var s = c.createStatement()) { s.execute("UPDATE medicuria_signin.credentials SET admin_locked=true"); }
    assertTrue(ok(api.account(form(maker, UUID.randomUUID()), n[0])).getBody().replace(" ", "").contains("\"sign_in_locked\":true"));
    refusal(422, "reason_required", api.unlock(form(maker, UUID.randomUUID()), n[0]));
    refusal(403, "authority_denied", api.unlock(form(stranger, UUID.randomUUID(), why), n[0]));
    owner("INSERT INTO medicuria_identity.m33_authorities VALUES(?,?,?::uuid,true,false,false,false,false,true,now()+interval '1 year')", cell, fac, n[1]);
    refusal(403, "maker_checker_required", api.unlock(form(UUID.fromString(n[1]), UUID.randomUUID(), why), n[0]));
    assertTrue(ok(api.unlock(form(maker, UUID.randomUUID(), why), n[0])).getBody().replace(" ", "").contains("\"sign_in_locked\":false"));
    ok(api.resetPin(form(maker, UUID.randomUUID(), why), n[0]));
    assertEquals(CredentialStore.Outcome.MUST_SET_PIN, store.signIn(cell, n[2], CredentialStore.Method.PASSWORD, "a long own password".toCharArray(), true, Instant.now()).outcome());
    refusal(409, "already_active", api.oneTimePassword(form(maker, UUID.randomUUID()), n[0]));
    refusal(422, "reason_required", api.oneTimePassword(form(maker, UUID.randomUUID(), "reset", "true"), n[0]));
    String again = field(ok(api.oneTimePassword(form(maker, UUID.randomUUID(), "reset", "true", "reason", "Forgot the password"), n[0])), "one_time_password");
    assertEquals(CredentialStore.Outcome.MUST_SET_PASSWORD_AND_PIN, store.signIn(cell, n[2], CredentialStore.Method.PASSWORD, again.toCharArray(), true, Instant.now()).outcome());
  }

  /** "End now", a withdrawn privilege and an ended sign-in (access_decisions_v1.sql): the access is gone, and the person's sessions with it. */
  @Test void whatIsEndedIsReallyGoneAndSoAreTheSessions() throws Exception {
    var ending = new StaffAccessController(() -> cell, lifecycle, StaffAccessController.of(store, () -> cell));
    String[] n = nurse();
    String[] why = {"reason", "Left the hospital today"};
    owner("UPDATE medicuria_identity.m33_authorities SET can_revoke_session=true,can_request_privilege=true WHERE admin_id=?", maker);
    String otp = field(ok(api.oneTimePassword(form(maker, UUID.randomUUID()), n[0])), "one_time_password");
    assertEquals(CredentialStore.SetResult.OK, store.completeFirstSignIn(cell, n[2], otp.toCharArray(), "a long own password".toCharArray(), "402917".toCharArray(), Instant.now()));
    ok(entitlements(n[1]));
    UUID person = UUID.fromString(n[1]);
    assertTrue(ok(ending.people(form(maker, UUID.randomUUID()))).getBody().contains(n[1]));
    refusal(403, "authority_denied", ending.people(form(stranger, UUID.randomUUID())));
    refusal(401, "unauthorized", ending.people(new StaffAccountController.Form("Bearer issuer", form(maker, UUID.randomUUID()).values())));
    // A sign-in of this person on a computer, as the sign-in page writes it.
    try (var c = CredentialStore.scoped(this::signIn, cell).open(); var s = c.prepareStatement("INSERT INTO medicuria_signin.sign_in_events(event_id,cell_id,user_ref,succeeded,device_label,occurred_at) VALUES(gen_random_uuid(),?,?,true,'Computer',clock_timestamp())")) {
      s.setObject(1, cell); s.setObject(2, person); s.executeUpdate(); }
    assertTrue(ok(ending.signIns(form(maker, UUID.randomUUID()))).getBody().contains(n[1]));
    refusal(403, "authority_denied", ending.signIns(form(stranger, UUID.randomUUID())));
    UUID command = UUID.randomUUID();
    refusal(422, "reason_required", ending.endSignIn(form(maker, UUID.randomUUID()), person));
    refusal(403, "authority_denied", ending.endSignIn(form(checker, UUID.randomUUID(), why), person));
    assertEquals("ENDED", field(ok(ending.endSignIn(form(maker, command, why), person)), "status"));
    assertEquals("REPLAYED", field(ok(ending.endSignIn(form(maker, command, why), person)), "status"));
    assertFalse(ok(ending.signIns(form(maker, UUID.randomUUID()))).getBody().contains(n[1]), "ended for this person");
    refusal(403, "authority_denied", ending.endAccess(form(stranger, UUID.randomUUID(), why), person));
    ok(entitlements(n[1]));
    ok(ending.endAccess(form(checker, UUID.randomUUID(), why), person));
    refusal(404, "no_access", entitlements(n[1]));
    ok(ending.endAccess(form(checker, UUID.randomUUID(), why), person));
    refusal(404, "grant_not_found", ending.endAccess(form(checker, UUID.randomUUID(), why), UUID.randomUUID()));
    refusal(404, "not_found", ending.endRequest(form(checker, UUID.randomUUID(), why), UUID.randomUUID()));
    refusal(404, "not_found", ending.withdraw(form(maker, UUID.randomUUID(), why), UUID.randomUUID()));
  }

  /** The director's review of emergency accesses is on from the start (V447) until two people switch it off; the identity database then has it too. */
  @Test void theDirectorsReviewIsASettingThatIsOn() throws Exception {
    owner("UPDATE medicuria_identity.m33_authorities SET can_onboard=true WHERE admin_id=?", checker);
    var values = new AdminSettingsStore(CredentialStore.scoped(this::signIn, cell));
    var settings = new AdminSettingsController(() -> cell, values, lifecycle);
    var sync = new AdministrationSettingsSync(() -> cell, lifecycle, store);
    assertTrue(values.directorReviews(cell), "somebody can review from the first day");
    assertTrue(ok(settings.read("Bearer web", maker.toString(), fac.toString())).getBody().replace(" ", "").contains("\"drv\":\"true\""));
    sync.run();
    assertEquals("true", owner("SELECT director_reviews_emergency::text FROM medicuria_identity.administration_settings WHERE cell_id=?", cell));
    refusal(422, "invalid_value", settings.propose("Bearer web", proposal(maker, "drv", "yes")));
    ok(settings.propose("Bearer web", proposal(maker, "drv", "false")));
    String id = field(settings.read("Bearer web", maker.toString(), fac.toString()), "proposalId");
    assertTrue(values.directorReviews(cell), "one person changes nothing");
    ok(settings.decide("Bearer web", id, checker.toString(), fac.toString(), UUID.randomUUID().toString(), true, null));
    assertFalse(values.directorReviews(cell));
    assertTrue(sync.run()); assertFalse(sync.run(), "nothing new");
    assertEquals("SECOND_ADMINISTRATOR false", owner("SELECT account_approver||' '||director_reviews_emergency FROM medicuria_identity.administration_settings WHERE cell_id=?", cell));
  }

  /** V445: the page starts with what is in force, a change needs its second person, and the identity database then has it. */
  @Test void theJobsAndHoursOfEmergencyAccessStartWithWhatIsInForce() throws Exception {
    owner("UPDATE medicuria_identity.m33_authorities SET can_onboard=true WHERE admin_id=?", checker);
    owner("INSERT INTO medicuria_identity.bg_review_delays(cell_id,facility_id,review_hours) VALUES(?,?,36)", cell, fac);
    var values = new AdminSettingsStore(CredentialStore.scoped(this::signIn, cell));
    var settings = new AdminSettingsController(() -> cell, values, lifecycle);
    var sync = new AdministrationSettingsSync(() -> cell, lifecycle, store);
    assertNull(values.emergencyAccess(cell).get("erh"), "nobody chose yet");
    sync.run();
    assertEquals("36", values.emergencyAccess(cell).get("erh")); assertTrue(values.emergencyAccess(cell).get("ejobs").contains("JOB_"));
    assertFalse(sync.run(), "nothing new");
    for (String[] bad : new String[][] {{"erh", "0"}, {"erh", "721"}, {"ejobs", ""}, {"ejobs", "DOCTOR"}, {"tpm", "19"}, {"tpm", "301"}})
      refusal(422, "invalid_value", settings.propose("Bearer web", proposal(maker, bad[0], bad[1])));
    // Of the jobs of this test only the nurse may ask at the start. The same list again is no change; one more job is.
    assertEquals("JOB_NURSE", values.emergencyAccess(cell).get("ejobs"));
    refusal(422, "nothing_changed", settings.propose("Bearer web", proposal(maker, "ejobs", "JOB_NURSE")));
    String job = "JOB_CASHIER,JOB_NURSE";
    for (String[] change : new String[][] {{"erh", "12"}, {"ejobs", job}, {"tpm", "60"}, {"wit", "jobnurse,jobpharmacist"}}) {
      ok(settings.propose("Bearer web", proposal(maker, change[0], change[1])));
      String id = field(settings.read("Bearer web", maker.toString(), fac.toString()), "proposalId");
      refusal(403, "maker_checker_required", settings.decide("Bearer web", id, maker.toString(), fac.toString(), UUID.randomUUID().toString(), true, null));
      ok(settings.decide("Bearer web", id, checker.toString(), fac.toString(), UUID.randomUUID().toString(), true, null));
    }
    assertEquals(60, values.triesPerMinute(cell)); assertEquals("jobnurse,jobpharmacist", values.witnessJobs(cell));
    assertTrue(sync.run()); assertFalse(sync.run(), "nothing new");
    assertEquals("12", owner("SELECT review_hours::text FROM medicuria_identity.bg_review_delays WHERE cell_id=? AND facility_id=?", cell, fac));
    assertEquals(job, owner("SELECT string_agg(DISTINCT profile_code,',' ORDER BY profile_code) FROM medicuria_identity.job_access WHERE cell_id=? AND may_ask_emergency_access", cell));
  }

  /** The screen lock, recovery code, PIN before emergency access and second person of the settings: changed like the others, never a wrong role. */
  @Test void theRecoveryAndLockSettingsAreChangedByTwoPeople() throws Exception {
    owner("UPDATE medicuria_identity.m33_authorities SET can_onboard=true WHERE admin_id=?", checker);
    var settings = new AdminSettingsController(() -> cell, new AdminSettingsStore(CredentialStore.scoped(this::signIn, cell)), lifecycle);
    refusal(403, "authority_denied", settings.propose("Bearer web", proposal(stranger, "epr", "false")));
    for (var bad : List.of(Map.entry("unl", "0"), Map.entry("unl", "11"), Map.entry("rcm", "4"), Map.entry("epr", "no")))
      refusal(422, "invalid_value", settings.propose("Bearer web", proposal(maker, bad.getKey(), bad.getValue())));
    refusal(422, "invalid_value", settings.propose("Bearer web", proposal(maker, "rcs", "false", "rci", "false")));
    assertEquals("PENDING", field(ok(settings.propose("Bearer web", proposal(maker, "unl", "5", "rcm", "20", "rcs", "false", "epr", "false", "sp", "false"))), "status"));
    String id = field(settings.read("Bearer web", maker.toString(), fac.toString()), "proposalId");
    assertEquals("APPROVED", field(ok(settings.decide("Bearer web", id, checker.toString(), fac.toString(), UUID.randomUUID().toString(), true, null)), "status"));
    String now = ok(settings.read("Bearer web", maker.toString(), fac.toString())).getBody().replace(" ", "");
    for (String part : List.of("\"unl\":\"5\"", "\"rcm\":\"20\"", "\"rcs\":\"false\"", "\"rci\":\"true\"", "\"epr\":\"false\"", "\"sp\":\"false\""))
      assertTrue(now.contains(part), part + " in " + now);
  }

  /** Every number of tries the page offers is taken: the old limit for administrators, which acts on nothing, moves along. */
  @Test void theTriesOfARecoveryCodeGoUpToTwenty() throws Exception {
    owner("UPDATE medicuria_identity.m33_authorities SET can_onboard=true WHERE admin_id=?", checker);
    var settings = new AdminSettingsController(() -> cell, new AdminSettingsStore(CredentialStore.scoped(this::signIn, cell)), lifecycle);
    refusal(422, "invalid_value", settings.propose("Bearer web", proposal(maker, "try", "21")));
    ok(settings.propose("Bearer web", proposal(maker, "try", "20")));
    String id = field(settings.read("Bearer web", maker.toString(), fac.toString()), "proposalId");
    ok(settings.decide("Bearer web", id, checker.toString(), fac.toString(), UUID.randomUUID().toString(), true, null));
    assertTrue(ok(settings.read("Bearer web", maker.toString(), fac.toString())).getBody().replace(" ", "").contains("\"try\":\"20\""));
  }

  /** The drawing-15 settings: reached through the running service (AdminSettingsController is imported), read, proposed and approved. */
  @Test void theStaffAccountSettingsAreChangedByTwoPeople() throws Exception {
    owner("UPDATE medicuria_identity.m33_authorities SET can_onboard=true WHERE admin_id=?", checker);
    assertTrue(List.of(SignInApplication.class.getAnnotation(org.springframework.context.annotation.Import.class).value()).contains(AdminSettingsController.class));
    var settings = new AdminSettingsController(() -> cell, new AdminSettingsStore(CredentialStore.scoped(this::signIn, cell)), lifecycle);
    approver("HUMAN_RESOURCES");
    var read = ok(settings.read("Bearer web", maker.toString(), fac.toString()));
    assertTrue(read.getBody().replace(" ", "").contains("\"otp\":\"72\",\"pfx\":\"ACC\",\"appr\":\"HUMAN_RESOURCES\""), read.getBody());
    refusal(403, "authority_denied", settings.read("Bearer web", stranger.toString(), fac.toString()));
    for (var bad : List.of(Map.entry("otp", "0"), Map.entry("otp", "337"), Map.entry("pfx", "acc"), Map.entry("appr", "NOBODY"), Map.entry("hrs", "25")))
      refusal(422, "invalid_value", settings.propose("Bearer web", proposal(maker, bad.getKey(), bad.getValue())));
    assertEquals("PENDING", field(ok(settings.propose("Bearer web", proposal(maker, "otp", "48", "pfx", "PPH", "appr", "SECOND_ADMINISTRATOR", "hrs", "10"))), "status"));
    String id = field(settings.read("Bearer web", maker.toString(), fac.toString()), "proposalId");
    refusal(403, "maker_checker_required", settings.decide("Bearer web", id, maker.toString(), fac.toString(), UUID.randomUUID().toString(), true, null));
    assertEquals("APPROVED", field(ok(settings.decide("Bearer web", id, checker.toString(), fac.toString(), UUID.randomUUID().toString(), true, null)), "status"));
    assertTrue(ok(settings.read("Bearer web", maker.toString(), fac.toString())).getBody().replace(" ", "").contains("\"hrs\":\"10\""));
    assertEquals("PPH", store.accountIdPrefix(cell)); assertEquals("SECOND_ADMINISTRATOR", store.accountApprover(cell));
    String[] n = nurse();
    assertEquals(StaffId.format("PPH", 1), n[2]);
    Instant end = Instant.parse(field(ok(api.oneTimePassword(form(maker, UUID.randomUUID()), n[0])), "expires_at"));
    assertTrue(end.isBefore(Instant.now().plus(Duration.ofHours(49))) && end.isAfter(Instant.now().plus(Duration.ofHours(47))));
  }
  /** The settings page also opens with the right of a job, without a row of the identity database; that right opens nothing else, and nobody opens an access for themselves. */
  @Test void theSettingsPageOpensWithTheRightOfTheJob() throws Exception {
    owner("UPDATE medicuria_identity.m33_authorities SET can_onboard=true WHERE admin_id=?", checker);
    var settings = new AdminSettingsController(() -> cell, new AdminSettingsStore(CredentialStore.scoped(this::signIn, cell)), lifecycle);
    var job = Set.of(StaffAdminController.SETTINGS_RIGHT);
    var director = Set.of(StaffAdminController.SETTINGS_RIGHT, AdminSettingsController.DIRECTOR_OVERVIEW);
    refusal(403, "authority_denied", settings.read("Bearer web", stranger.toString(), fac.toString(), Set.of("m33:read")));
    ok(settings.read("Bearer web", stranger.toString(), fac.toString(), job));
    assertEquals(401, settings.read("Bearer other", stranger.toString(), fac.toString(), job).getStatusCode().value());
    refusal(403, "own_access_forbidden", settings.propose("Bearer web", proposal(stranger, "drv", "true"), director));
    assertEquals("PENDING", field(ok(settings.propose("Bearer web", proposal(stranger, "otp", "50"), director)), "status"));
    String id = field(settings.read("Bearer web", stranger.toString(), fac.toString(), director), "proposalId");
    refusal(403, "maker_checker_required", settings.decide("Bearer web", id, stranger.toString(), fac.toString(), UUID.randomUUID().toString(), true, null, director));
    assertEquals("APPROVED", field(ok(settings.decide("Bearer web", id, checker.toString(), fac.toString(), UUID.randomUUID().toString(), true, null)), "status"));
    // Shipped on (V447): switched off first, so that there is something to switch on again.
    ok(settings.propose("Bearer web", proposal(maker, "drv", "false")));
    id = field(settings.read("Bearer web", maker.toString(), fac.toString()), "proposalId");
    ok(settings.decide("Bearer web", id, checker.toString(), fac.toString(), UUID.randomUUID().toString(), true, null));
    // Proposed by the administrator, the director's own reviewing is not the director's to approve; refusing it is.
    assertEquals("PENDING", field(ok(settings.propose("Bearer web", proposal(maker, "drv", "true"))), "status"));
    id = field(settings.read("Bearer web", maker.toString(), fac.toString()), "proposalId");
    refusal(403, "own_access_forbidden", settings.decide("Bearer web", id, stranger.toString(), fac.toString(), UUID.randomUUID().toString(), true, null, director));
    assertEquals("REFUSED", field(ok(settings.decide("Bearer web", id, stranger.toString(), fac.toString(), UUID.randomUUID().toString(), false, "Not now", director)), "status"));
  }
  private Map<String, String> proposal(UUID who, String... values) {
    var m = new HashMap<>(Map.of("actor_ref", who.toString(), "facility_id", fac.toString(), "command_id", UUID.randomUUID().toString(), "reason", "Décision de l'hôpital"));
    for (int i = 0; i < values.length; i += 2) m.put(values[i], values[i + 1]);
    return m;
  }

  /** director_stand_in_v1.sql over the pages: one naming, a repeat is the same record, and an early end closes the sign-ins first. */
  @Test void aStandInForTheDirectorIsNamedOnceAndEndedWithTheirSignIns() throws Exception {
    String[] n = nurse();
    var fails = new java.util.concurrent.atomic.AtomicBoolean();
    var standIns = new DirectorStandInController(() -> cell, lifecycle, new DirectorStandInController.SignIns() {
      public String zone() { return "Africa/Douala"; }
      public void end(UUID person, String why) { if (fails.get()) throw new IllegalStateException("synthetic"); ended.add(person); }
    });
    String today = java.time.LocalDate.now(java.time.ZoneId.of("Africa/Douala")).toString();
    String[] naming = {"person_id", n[1], "starts_on", today, "ends_on", today, "decision", "LEAVE", "decision", "PURCHASES", "reason", "Synthetic absence"};
    UUID cmd = UUID.randomUUID();
    var first = standIns.name(form(maker, cmd, naming));
    assertEquals(201, first.getStatusCode().value(), first.getBody());
    assertEquals(field(first, "id"), field(standIns.name(form(maker, cmd, naming)), "id"));
    refusal(409, "stand_in_overlap", standIns.name(form(maker, UUID.randomUUID(), naming)));
    refusal(422, "stand_in_period", standIns.name(form(maker, UUID.randomUUID(), "person_id", n[1], "starts_on", "soon", "ends_on", today, "decision", "STOCK", "reason", "Synthetic absence")));
    refusal(403, "authority_denied", standIns.name(form(UUID.fromString(n[1]), UUID.randomUUID(), naming)));
    assertEquals("ACTIVE", field(ok(standIns.page(form(maker, UUID.randomUUID()))), "state"));
    UUID id = UUID.fromString(field(first, "id"));
    // the sign-ins could not be ended: nothing was ended, and the same press repairs it
    fails.set(true); UUID stop = UUID.randomUUID();
    assertTrue(standIns.end(form(maker, stop, "version", "1"), id).getStatusCode().value() >= 500);
    assertEquals("ACTIVE", field(ok(standIns.page(form(maker, UUID.randomUUID()))), "state"));
    fails.set(false); ended.clear();
    assertEquals("ENDED", field(ok(standIns.end(form(maker, stop, "version", "1"), id)), "state"));
    assertEquals(List.of(UUID.fromString(n[1])), ended);
    assertEquals(1, Integer.parseInt(owner("SELECT count(*) FROM medicuria_identity.director_stand_ins WHERE cell_id=?", cell)));
  }
}
           