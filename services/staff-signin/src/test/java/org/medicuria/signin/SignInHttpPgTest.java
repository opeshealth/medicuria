package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.DriverManager;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.UUID;
import java.util.regex.Pattern;
import java.util.stream.Collectors;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

/** The sign-in pages over HTTP. Opt-in like CredentialStorePgTest. Every secret here is a test value. */
class SignInHttpPgTest {
  private static String url, user, password;
  private static final String RETURN = "https://app.example.org/oidc/staff-signin-return";
  private static final String REDEEM = "redeem-secret-for-tests-only-0123456789";
  private static final String STATE = "state-abcdefghijklmnop";
  private final UUID cell = UUID.randomUUID();
  private final UUID admin = UUID.randomUUID();
  private CredentialStore store;
  private SignInServer server;
  private String base;
  private HttpClient http;
  private int seq;

  @BeforeAll static void env() {
    assumeTrue("1".equals(System.getenv("MEDICURIA_SIGNIN_PG_TEST")), "set MEDICURIA_SIGNIN_PG_TEST=1 with a disposable PostgreSQL");
    url = System.getenv("MEDICURIA_SIGNIN_TEST_JDBC_URL");
    user = System.getenv("MEDICURIA_SIGNIN_TEST_USER");
    password = System.getenv("MEDICURIA_SIGNIN_TEST_PASSWORD");
  }

  @BeforeEach void start() throws Exception {
    try (var c = DriverManager.getConnection(url, user, password); var s = c.createStatement()) {
      s.execute("DROP SCHEMA IF EXISTS medicuria_signin CASCADE");
      try (var files = Files.list(Path.of("db", "migration"))) {
        for (Path f : files.filter(x -> x.toString().endsWith(".sql")).sorted().toList()) s.execute(Files.readString(f));
      }
    }
    store = new CredentialStore(CredentialStore.scoped(() -> DriverManager.getConnection(url, user, password), cell), new SecretHasher());
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, true), admin, "pilot defaults for test");
    server = new SignInServer(store, new SignInServer.Config(cell, RETURN, REDEEM, false, 20), Clock.fixed(Instant.parse("2026-12-09T08:00:00Z"), ZoneOffset.UTC));
    int port = server.start("127.0.0.1", 0);
    base = "http://127.0.0.1:" + port;
    http = HttpClient.newBuilder().followRedirects(HttpClient.Redirect.NEVER).build();
  }

  @AfterEach void stop() { if (server != null) server.stop(); }

  // ---- helpers ---------------------------------------------------------------------------------------------------------------

  private record Page(int status, String body, Map<String, String> headers, String cookie) {}

  private String account() throws Exception {
    String id = StaffId.format("PPH", ++seq);
    store.createAccount(cell, id, UUID.randomUUID(), "first-time-test-pw".toCharArray(), admin);
    return id;
  }

  private Page get(String path, String cookie) throws Exception {
    var b = HttpRequest.newBuilder(URI.create(base + path)).GET();
    if (cookie != null) b.header("Cookie", cookie);
    return page(http.send(b.build(), HttpResponse.BodyHandlers.ofString()), cookie);
  }

  private Page post(String path, String cookie, Map<String, String> form) throws Exception {
    String body = form.entrySet().stream().map(e -> enc(e.getKey()) + "=" + enc(e.getValue())).collect(Collectors.joining("&"));
    var b = HttpRequest.newBuilder(URI.create(base + path)).header("Content-Type", "application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(body));
    if (cookie != null) b.header("Cookie", cookie);
    return page(http.send(b.build(), HttpResponse.BodyHandlers.ofString()), cookie);
  }

  private static Page page(HttpResponse<String> r, String cookie) {
    Map<String, String> h = new LinkedHashMap<>();
    r.headers().map().forEach((k, v) -> h.put(k.toLowerCase(), String.join("; ", v)));
    String set = r.headers().firstValue("set-cookie").map(v -> v.split(";", 2)[0]).orElse(cookie);
    return new Page(r.statusCode(), r.body(), h, set);
  }

  private static String enc(String s) { return URLEncoder.encode(s, StandardCharsets.UTF_8); }

  private static String csrf(Page p) {
    var m = Pattern.compile("name=\"csrf\" value=\"([^\"]+)\"").matcher(p.body());
    assertTrue(m.find(), "form has a csrf field");
    return m.group(1);
  }

  private Page begin() throws Exception {
    Page p = get("/start?state=" + STATE, null);
    assertEquals(200, p.status());
    assertNotNull(p.cookie());
    return p;
  }

  private Page signIn(Page form, String staffId, String method, String secret) throws Exception {
    return post("/signin", form.cookie(), Map.of("csrf", csrf(form), "staff_id", staffId, "method", method, "secret", secret));
  }

  private String codeFrom(Page redirect) {
    assertEquals(303, redirect.status(), redirect.body());
    String loc = redirect.headers().get("location");
    assertTrue(loc.startsWith(RETURN + "?code="), loc);
    assertTrue(loc.endsWith("&state=" + STATE), loc);
    return loc.substring((RETURN + "?code=").length(), loc.indexOf("&state="));
  }

  private HttpResponse<String> redeem(String code, String secret) throws Exception {
    return http.send(HttpRequest.newBuilder(URI.create(base + "/internal/redeem")).header("Authorization", "Bearer " + secret)
        .header("Content-Type", "application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString("code=" + enc(code))).build(),
        HttpResponse.BodyHandlers.ofString());
  }

  private String ready(String pin) throws Exception {
    String id = account();
    Page first = signIn(begin(), id, "PASSWORD", "first-time-test-pw");
    Page done = post("/signin/first", first.cookie(), Map.of("csrf", csrf(first), "current", "first-time-test-pw",
        "new_password", "new-test-password-1", "new_password2", "new-test-password-1", "new_pin", pin, "new_pin2", pin));
    codeFrom(done);
    return id;
  }

  // ---- tests -----------------------------------------------------------------------------------------------------------------

  @Test void changePinPageNeedsThePasswordAndSaysTheSameForEveryRefusal() throws Exception {
    String id = ready("402917");
    Page form = get("/change-pin?lang=fr", null);
    assertEquals(200, form.status());
    assertTrue(form.body().contains("Changer mon PIN") && form.body().contains("name=\"staff_id\""));
    assertNotNull(form.cookie());
    assertEquals(403, post("/change-pin", null, Map.of("csrf", csrf(form), "staff_id", id, "current", "new-test-password-1", "new_pin", "583041", "new_pin2", "583041")).status(), "no flow cookie, no change");
    Page wrong = post("/change-pin", form.cookie(), Map.of("csrf", csrf(form), "staff_id", id, "current", "guess-test-pw", "new_pin", "583041", "new_pin2", "583041"));
    Page unknown = post("/change-pin", wrong.cookie(), Map.of("csrf", csrf(wrong), "staff_id", "PPH-999999-0", "current", "guess-test-pw", "new_pin", "583041", "new_pin2", "583041"));
    assertEquals(401, wrong.status());
    assertEquals(401, unknown.status());
    assertTrue(wrong.body().contains("Impossible de changer le PIN"), "one message for a wrong password, an unknown ID or a locked account");
    assertEquals(unknown.body().replace("PPH-999999-0", ""), wrong.body().replace(id, ""), "apart from the ID typed, the two answers are identical");
    Page mismatch = post("/change-pin", unknown.cookie(), Map.of("csrf", csrf(unknown), "staff_id", id, "current", "new-test-password-1", "new_pin", "583041", "new_pin2", "583042"));
    assertEquals(422, mismatch.status());
    Page done = post("/change-pin", mismatch.cookie(), Map.of("csrf", csrf(mismatch), "staff_id", id, "current", "new-test-password-1", "new_pin", "583041", "new_pin2", "583041"));
    assertEquals(200, done.status());
    assertTrue(done.body().contains("PIN"));
    assertEquals(303, signIn(begin(), id, "PIN", "583041").status(), "the new PIN signs in");
  }

  @Test void behindTheEdgeEveryFormPostsUnderTheBasePath() throws Exception {
    var behind = new SignInServer(store, new SignInServer.Config(cell, RETURN, REDEEM, false, 20, "/staff-signin"), Clock.systemUTC());
    int port = behind.start("127.0.0.1", 0);
    try {
      var r = http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/start?state=" + STATE)).GET().build(), HttpResponse.BodyHandlers.ofString());
      assertTrue(r.body().contains("action=\"/staff-signin/signin\""), r.body());
      var c = http.send(HttpRequest.newBuilder(URI.create("http://127.0.0.1:" + port + "/change-pin")).GET().build(), HttpResponse.BodyHandlers.ofString());
      assertTrue(c.body().contains("action=\"/staff-signin/change-pin\""));
      assertFalse(c.body().contains("action=\"/change-pin\""));
    } finally { behind.stop(); }
    assertThrows(IllegalArgumentException.class, () -> new SignInServer.Config(cell, RETURN, REDEEM, false, 20, "https://evil.example"));
  }

  /** The pages run on Spring Boot. Only the listed address and method pairs answer; anything else is the same plain 404 with the security headers. */
  @Test void onlyThePagesAnswerAndEverythingElseIsAPlainNotFound() throws Exception {
    for (var probe : new String[][] {{"GET", "/signin"}, {"GET", "/internal/redeem"}, {"POST", "/start"}, {"POST", "/healthz"}, {"GET", "/nothing-here"},
        {"GET", "/error"}, {"GET", "/start/"}, {"DELETE", "/change-pin"}}) {
      var r = page(http.send(HttpRequest.newBuilder(URI.create(base + probe[1])).method(probe[0], HttpRequest.BodyPublishers.noBody()).build(),
          HttpResponse.BodyHandlers.ofString()), null);
      assertEquals(404, r.status(), probe[0] + " " + probe[1]);
      assertEquals("Not found", r.body(), probe[0] + " " + probe[1]);
      assertEquals("no-store", r.headers().get("cache-control"));
      assertTrue(r.headers().get("content-security-policy").contains("frame-ancestors 'none'"));
    }
    var health = http.send(HttpRequest.newBuilder(URI.create(base + "/healthz")).build(), HttpResponse.BodyHandlers.ofString());
    assertEquals(200, health.statusCode());
    assertEquals("ok", health.body());
  }

  @Test void startPageIsBilingualFlatAndUncached() throws Exception {
    Page en = begin();
    assertTrue(en.body().contains("Staff ID") && en.body().contains("Password") && en.body().contains("PIN"));
    assertTrue(en.body().contains("href=\"/start?state=" + STATE + "&amp;lang=fr\""), "a link switches to French");
    assertTrue(en.body().contains("autocomplete=\"username\""));
    assertFalse(en.body().contains("box-shadow") || en.body().contains("gradient"), "flat");
    assertEquals("no-store", en.headers().get("cache-control"));
    assertTrue(en.headers().get("content-security-policy").contains("frame-ancestors 'none'"));
    // The browser is sent back to the return address after a form post: Chrome needs its origin in form-action (and only its origin).
    assertTrue(en.headers().get("content-security-policy").contains("; form-action 'self' https://app.example.org; "), en.headers().get("content-security-policy"));
    Page fr = get("/start?state=" + STATE + "&lang=fr", null);
    assertTrue(fr.body().contains("Matricule") && fr.body().contains("Mot de passe") && fr.body().contains("lang=\"fr\""));
  }

  @Test void startRefusesAMissingOrOddState() throws Exception {
    assertEquals(400, get("/start", null).status());
    assertEquals(400, get("/start?state=%3Cscript%3E", null).status());
  }

  @Test void firstSignInCannotFinishWithoutSettingPasswordAndPin() throws Exception {
    String id = account();
    Page first = signIn(begin(), id, "PASSWORD", "first-time-test-pw");
    assertEquals(200, first.status());
    assertTrue(first.body().contains("Set your PIN"), "the first-sign-in page asks for a PIN");
    assertNull(first.headers().get("location"), "no code before the PIN is set");
    Page easy = post("/signin/first", first.cookie(), Map.of("csrf", csrf(first), "current", "first-time-test-pw",
        "new_password", "new-test-password-1", "new_password2", "new-test-password-1", "new_pin", "123456", "new_pin2", "123456"));
    assertEquals(422, easy.status());
    assertTrue(easy.body().contains("too easy to guess"));
    Page mismatch = post("/signin/first", easy.cookie(), Map.of("csrf", csrf(easy), "current", "first-time-test-pw",
        "new_password", "new-test-password-1", "new_password2", "new-test-password-1", "new_pin", "402917", "new_pin2", "402918"));
    assertEquals(422, mismatch.status());
    assertTrue(mismatch.body().contains("do not match"));
    Page done = post("/signin/first", mismatch.cookie(), Map.of("csrf", csrf(mismatch), "current", "first-time-test-pw",
        "new_password", "new-test-password-1", "new_password2", "new-test-password-1", "new_pin", "402917", "new_pin2", "402917"));
    String code = codeFrom(done);
    var r = redeem(code, REDEEM);
    assertEquals(200, r.statusCode());
    assertTrue(r.body().contains("\"staff_id\":\"" + id + "\""), r.body());
    assertEquals(400, redeem(code, REDEEM).statusCode(), "a code works once");
  }

  @Test void pinAndPasswordBothSignIn() throws Exception {
    String id = ready("402917");
    assertEquals(200, redeem(codeFrom(signIn(begin(), id, "PIN", "402917")), REDEEM).statusCode());
    assertEquals(200, redeem(codeFrom(signIn(begin(), id.toLowerCase().replace("-", ""), "PASSWORD", "new-test-password-1")), REDEEM).statusCode());
  }

  @Test void everyRefusalSaysTheSameThing() throws Exception {
    String id = ready("402917");
    Page wrong = signIn(begin(), id, "PIN", "402918");
    Page unknown = signIn(begin(), StaffId.format("PPH", 900), "PIN", "402917");
    Page garbage = signIn(begin(), "<b>x</b>", "PIN", "402917");
    store.saveSettings(cell, new CredentialStore.Settings(6, 5, 15, 10, false), admin, "PIN sign-in paused");
    Page pinOff = signIn(begin(), id, "PIN", "402917");
    for (Page p : new Page[] {wrong, unknown, garbage, pinOff}) {
      assertEquals(401, p.status());
      assertTrue(p.body().contains("We could not sign you in."), p.body());
      assertFalse(p.body().contains("<b>x</b>"), "typed text is escaped");
      assertFalse(p.body().contains("402917") || p.body().contains("402918"), "the secret is never echoed");
    }
    assertTrue(garbage.body().contains("&lt;b&gt;x&lt;/b&gt;"), "the typed ID is kept, escaped");
  }

  @Test void onlyTheRightFirstPasswordIsToldThatItHasEnded() throws Exception {
    String id = StaffId.format("PPH", ++seq);
    UUID person = UUID.randomUUID();
    String given = store.issueOneTimePassword(cell, id, person, false, admin, UUID.randomUUID(), Instant.parse("2026-12-01T08:00:00Z")).value();
    String words = "This first password has ended. Ask the person who manages staff accounts for a new one.";
    Page wrong = signIn(begin(), id, "PASSWORD", "not-the-password"), unknown = signIn(begin(), StaffId.format("PPH", 901), "PASSWORD", given);
    for (Page p : new Page[] {wrong, unknown}) {
      assertEquals(401, p.status());
      assertTrue(p.body().contains("We could not sign you in.") && !p.body().contains(words), "no hint");
    }
    Page ended = signIn(begin(), id, "PASSWORD", given);
    assertEquals(401, ended.status());
    assertTrue(ended.body().contains(words), ended.body());
    assertFalse(ended.body().contains(given), "the password is never echoed");
    store.withAccountStatus((c, who) -> java.util.Optional.of("SUSPENDED"));
    assertFalse(signIn(begin(), id, "PASSWORD", given).body().contains(words), "a suspended account keeps the ordinary refusal");
  }

  @Test void passwordOnlyAccountCannotUseAPin() throws Exception {
    String id = ready("402917");
    store.adminSetPasswordOnly(cell, id, true, admin, "holds administrator powers");
    assertEquals(401, signIn(begin(), id, "PIN", "402917").status());
    assertEquals(303, signIn(begin(), id, "PASSWORD", "new-test-password-1").status());
  }

  @Test void pinResetLeadsToTheSetPinPage() throws Exception {
    String id = ready("402917");
    store.adminResetPin(cell, id, admin, "staff member forgot the PIN");
    Page set = signIn(begin(), id, "PASSWORD", "new-test-password-1");
    assertEquals(200, set.status());
    assertTrue(set.body().contains("Choose a new PIN"));
    Page done = post("/signin/pin", set.cookie(), Map.of("csrf", csrf(set), "current", "new-test-password-1", "new_pin", "583012", "new_pin2", "583012"));
    codeFrom(done);
    assertEquals(303, signIn(begin(), id, "PIN", "583012").status());
  }

  /** A page left open too long, or a link that is not ours, answers in the person's language with the way to start again. */
  @Test void anExpiredPageSpeaksThePersonsLanguageAndLeadsBack() throws Exception {
    Page late = post("/signin/first", null, Map.of("csrf", "gone", "lang", "fr", "current", "x"));
    assertEquals(403, late.status());
    assertTrue(late.body().contains("lang=\"fr\"") && late.body().contains("href=\"/login?lang=fr\""), late.body());
    Page bad = get("/start?state=x&lang=fr", null);
    assertEquals(400, bad.status());
    assertTrue(bad.body().contains("href=\"/login?lang=fr\""), bad.body());
  }

  /** PIN is lit first: a one-time password typed under it still opens the first sign-in, and digits stay a PIN. */
  @Test void aPasswordTypedWhilePinIsChosenIsCheckedAsAPassword() throws Exception {
    assertEquals(CredentialStore.Method.PASSWORD, SignInServer.method("PIN", "ABCD-2345"));
    assertEquals(CredentialStore.Method.PIN, SignInServer.method("PIN", "402917"));
    assertEquals(CredentialStore.Method.PIN, SignInServer.method("PIN", ""));
    assertEquals(CredentialStore.Method.PASSWORD, SignInServer.method("PASSWORD", "402917"));
    assertEquals(CredentialStore.Method.PASSWORD, SignInServer.method(null, "402917"));
    Page first = signIn(begin(), account(), "PIN", "first-time-test-pw");
    assertEquals(200, first.status());
    assertTrue(first.body().contains("action=\"") && first.body().contains("name=\"new_pin\""), first.body());
  }

  @Test void formsNeedTheirFlowCookieAndToken() throws Exception {
    String id = ready("402917");
    Page form = begin();
    assertEquals(403, post("/signin", null, Map.of("csrf", csrf(form), "staff_id", id, "method", "PIN", "secret", "402917")).status());
    assertEquals(403, post("/signin", form.cookie(), Map.of("csrf", "forged", "staff_id", id, "method", "PIN", "secret", "402917")).status());
    assertEquals(403, post("/signin/first", form.cookie(), Map.of("csrf", csrf(form), "current", "x", "new_password", "y", "new_password2", "y", "new_pin", "402917", "new_pin2", "402917")).status(),
        "the first-sign-in step cannot be reached without passing the sign-in step");
  }

  @Test void tooManyAttemptsFromOneAddressAreSlowedDown() throws Exception {
    Page form = begin();
    int last = 0;
    for (int i = 0; i < 21; i++) last = post("/signin", form.cookie(), Map.of("csrf", csrf(form), "staff_id", StaffId.format("PPH", 700 + i), "method", "PIN", "secret", "402917")).status();
    assertEquals(429, last);
  }

  @Test void redeemNeedsTheSharedSecret() throws Exception {
    String id = ready("402917");
    String code = codeFrom(signIn(begin(), id, "PIN", "402917"));
    assertEquals(401, redeem(code, "wrong-secret").statusCode());
    assertEquals(200, redeem(code, REDEEM).statusCode(), "a refused redeem does not burn the code");
    assertEquals(400, redeem("nonsense", REDEEM).statusCode());
  }
  // ---- screen lock over the back channel (contracts/openapi/medicuria-staff-signin-v1.yaml) ----------------------------------

  private static final String UNLOCK = "unlock-secret-for-tests-only-9876543210", MODULES = "modules-secret-for-tests-only-1234567890";

  private HttpResponse<String> unlock(String b, String secret, String userRef, String pin) throws Exception {
    String body = "user_ref=" + enc(userRef) + "&pin=" + enc(pin);
    return http.send(HttpRequest.newBuilder(URI.create(b + "/internal/unlock")).header("Authorization", "Bearer " + secret)
        .header("Content-Type", "application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(body)).build(), HttpResponse.BodyHandlers.ofString());
  }

  @Test void screenUnlockIsOffWithoutItsSecretAndAnswersOnlyOkOrRefused() throws Exception {
    // The pages' server of this test has no unlock secret: both addresses answer 404.
    assertEquals(404, unlock(base, UNLOCK, UUID.randomUUID().toString(), "402917").statusCode());
    assertEquals(404, http.send(HttpRequest.newBuilder(URI.create(base + "/internal/screen-lock-settings")).header("Authorization", "Bearer " + UNLOCK).GET().build(), HttpResponse.BodyHandlers.ofString()).statusCode());
    assertThrows(IllegalArgumentException.class, () -> new SignInServer.Config(cell, RETURN, REDEEM, false, 20, "", REDEEM), "the unlock secret is not the redeem secret");
    assertThrows(IllegalArgumentException.class, () -> new SignInServer.Config(cell, RETURN, REDEEM, false, 20, "", "short"));

    var locking = new SignInServer(store, new SignInServer.Config(cell, RETURN, REDEEM, false, 20, "", UNLOCK), Clock.fixed(Instant.parse("2026-12-09T08:00:00Z"), ZoneOffset.UTC)).withModulesReadSecret(MODULES);
    String b = "http://127.0.0.1:" + locking.start("127.0.0.1", 0);
    try {
      String id = StaffId.format("PPH", ++seq);
      UUID ref = UUID.randomUUID();
      store.createAccount(cell, id, ref, "first-time-test-pw".toCharArray(), admin);
      store.signIn(cell, id, CredentialStore.Method.PASSWORD, "first-time-test-pw".toCharArray(), true, Instant.parse("2026-12-09T08:00:00Z"));
      assertEquals(CredentialStore.SetResult.OK, store.completeFirstSignIn(cell, id, "first-time-test-pw".toCharArray(), "new-test-password-1".toCharArray(), "402917".toCharArray(), Instant.parse("2026-12-09T08:00:00Z")));

      assertEquals(401, unlock(b, "wrong-secret", ref.toString(), "402917").statusCode(), "only the web server's secret");
      assertEquals(401, unlock(b, REDEEM, ref.toString(), "402917").statusCode(), "the redeem secret does not open the lock screen");
      assertEquals(400, unlock(b, UNLOCK, "PPH-000001-0", "402917").statusCode(), "the person is named by user_ref only");
      var ok = unlock(b, UNLOCK, ref.toString(), "402917");
      assertEquals(200, ok.statusCode());
      assertEquals("{\"result\":\"ok\"}", ok.body());
      assertEquals("no-store", ok.headers().firstValue("cache-control").orElse(""));
      var wrong = unlock(b, UNLOCK, ref.toString(), "111111");
      assertEquals(403, wrong.statusCode());
      assertEquals("{\"result\":\"refused\",\"signOut\":false}", wrong.body(), "never why");
      assertEquals(403, unlock(b, UNLOCK, ref.toString(), "111112").statusCode());
      assertEquals("{\"result\":\"refused\",\"signOut\":true}", unlock(b, UNLOCK, ref.toString(), "111113").body(), "third wrong PIN: sign in again");
      // Per person, at most UNLOCKS_PER_MINUTE attempts a minute, whatever address they come from.
      UUID nobody = UUID.randomUUID();
      for (int i = 0; i < SignInServer.UNLOCKS_PER_MINUTE; i++) unlock(b, UNLOCK, nobody.toString(), "402917");
      assertEquals("{\"result\":\"refused\",\"signOut\":false}", unlock(b, UNLOCK, nobody.toString(), "402917").body());

      var settings = http.send(HttpRequest.newBuilder(URI.create(b + "/internal/screen-lock-settings")).header("Authorization", "Bearer " + UNLOCK).GET().build(), HttpResponse.BodyHandlers.ofString());
      assertEquals(200, settings.statusCode());
      // V432 adds the emergency-access PIN re-check setting, on by default.
      assertEquals("{\"unlockTries\":3,\"idleMinutes\":5,\"emergencyAccessPinRecheck\":true}", settings.body());
      assertEquals(401, http.send(HttpRequest.newBuilder(URI.create(b + "/internal/screen-lock-settings")).GET().build(), HttpResponse.BodyHandlers.ofString()).statusCode());
      // The list of switched-off modules (V443): for the web server and the issuer, each with its own secret, in the shape the issuer reads.
      for (String secret : new String[] {UNLOCK, REDEEM, MODULES}) {
        var off = http.send(HttpRequest.newBuilder(URI.create(b + "/internal/modules-off")).header("Authorization", "Bearer " + secret).GET().build(), HttpResponse.BodyHandlers.ofString());
        assertEquals(200, off.statusCode());
        assertEquals("{\"version\":0,\"off\":[],\"prefixes\":{},\"kept\":{}}", off.body());
      }
      assertEquals(401, http.send(HttpRequest.newBuilder(URI.create(b + "/internal/modules-off")).header("Authorization", "Bearer wrong-secret").GET().build(), HttpResponse.BodyHandlers.ofString()).statusCode());
      assertEquals(401, http.send(HttpRequest.newBuilder(URI.create(b + "/internal/workforce/modules")).GET().build(), HttpResponse.BodyHandlers.ofString()).statusCode());
    } finally {
      locking.stop();
    }
  }

  /** The portal's secret opens the list of switched-off modules and nothing else: everywhere else it answers what a wrong secret answers. */
  @Test void theSecretForTheListOfModulesIsRefusedEverywhereElse() throws Exception {
    var plain = new SignInServer.Config(cell, RETURN, REDEEM, false, 20, "", UNLOCK);
    for (String bad : new String[] {"short", UNLOCK, REDEEM})
      assertThrows(IllegalArgumentException.class, () -> new SignInServer(store, plain, Clock.systemUTC()).withModulesReadSecret(bad));
    var addresses = new java.util.TreeSet<String>();
    var mapping = java.util.regex.Pattern.compile("@(Get|Post|Put|Delete|Patch)Mapping\\((?:value = )?\\{?\"(/internal/[^\"]*)\"");
    try (var files = java.nio.file.Files.walk(java.nio.file.Path.of("src", "main", "java"))) {
      for (var f : files.filter(x -> x.toString().endsWith(".java")).toList()) {
        var m = mapping.matcher(java.nio.file.Files.readString(f));
        while (m.find()) addresses.add(m.group(1).toUpperCase() + " " + m.group(2).replaceAll("\\{[^}]*}", "11111111-1111-4111-8111-111111111111"));
      }
    }
    assertTrue(addresses.contains("GET /internal/modules-off") && addresses.size() > 40, "found " + addresses.size());
    var server = new SignInServer(store, plain, Clock.systemUTC()).withModulesReadSecret(MODULES);
    String b = "http://127.0.0.1:" + server.start("127.0.0.1", 0);
    try {
      for (String address : addresses) {
        String[] a = address.split(" ");
        java.util.List<HttpResponse<String>> said = new java.util.ArrayList<>();
        for (String secret : new String[] {MODULES, "wrong-secret-for-tests-only-0000000000"})
          said.add(http.send(HttpRequest.newBuilder(URI.create(b + a[1])).header("Authorization", "Bearer " + secret).header("Content-Type", "application/x-www-form-urlencoded")
              .method(a[0], HttpRequest.BodyPublishers.ofString(a[0].equals("GET") ? "" : "user_ref=11111111-1111-4111-8111-111111111111")).build(), HttpResponse.BodyHandlers.ofString()));
        assertTrue(said.get(1).statusCode() >= 400, address);
        if (address.equals("GET /internal/modules-off")) { assertEquals(200, said.get(0).statusCode()); continue; }
        assertEquals(said.get(1).statusCode(), said.get(0).statusCode(), address);
        assertEquals(said.get(1).body(), said.get(0).body(), address);
      }
    } finally {
      server.stop();
    }
  }
}
