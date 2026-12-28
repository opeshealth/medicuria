package org.medicuria.signin;

import static org.junit.jupiter.api.Assertions.*;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.PublicKey;
import java.security.Signature;
import java.security.interfaces.RSAPublicKey;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Base64;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.Test;

/** Staff administration needs the acting person's own token as well as the web server's secret. No database: an accepted call ends at "not_configured". */
class StaffTokenGateTest {
  private static final String SECRET = "unlock-secret-for-tests-only-0123456789", ISSUER = "https://oidc.example.org", AUDIENCE = "operations-test";
  private static final UUID CELL = UUID.randomUUID(), FACILITY = UUID.randomUUID(), ADMIN = UUID.randomUUID(), OTHER = UUID.randomUUID();
  private static final KeyPair KEY = pair(), STRANGER = pair();

  private static KeyPair pair() {
    try { var g = KeyPairGenerator.getInstance("RSA"); g.initialize(2048); return g.generateKeyPair(); } catch (Exception e) { throw new IllegalStateException(e); }
  }
  private static String b64(byte[] b) { return Base64.getUrlEncoder().withoutPadding().encodeToString(b); }
  private static String token(KeyPair by, String iss, String aud, UUID cell, UUID facility, UUID sub, long from, long until, int rights) {
    try {
      var p = new StringBuilder("\"m33:account_manage\"");
      for (int i = 0; i < rights; i++) p.append(",\"m33:right_number_").append(i).append('"');
      String text = b64("{\"alg\":\"RS256\",\"typ\":\"JWT\",\"kid\":\"k1\"}".getBytes(StandardCharsets.UTF_8)) + "."
          + b64(("{\"iss\":\"" + iss + "\",\"aud\":[\"" + aud + "\"],\"sub\":\"" + sub + "\",\"medicuria_cell\":\"" + cell + "\",\"medicuria_facility\":\"" + facility
              + "\",\"medicuria_permissions\":[" + p + "],\"iat\":" + from + ",\"exp\":" + until + "}").getBytes(StandardCharsets.UTF_8));
      var s = Signature.getInstance("SHA256withRSA"); s.initSign(by.getPrivate()); s.update(text.getBytes(StandardCharsets.US_ASCII));
      return text + "." + b64(s.sign());
    } catch (Exception e) { throw new IllegalStateException(e); }
  }
  private static String good() { long now = Instant.now().getEpochSecond(); return token(KEY, ISSUER, AUDIENCE, CELL, FACILITY, ADMIN, now - 5, now + 600, 0); }
  private static StaffTokenVerifier verifier(StaffTokenVerifier.Keys keys) { return new StaffTokenVerifier(ISSUER, AUDIENCE, keys, Clock.systemUTC()); }

  @Test void onlyATokenOfThisIssuerForThisHospitalNamesAPerson() throws Exception {
    var v = verifier(() -> Map.of("k1", KEY.getPublic()));
    long now = Instant.now().getEpochSecond();
    assertEquals(new StaffTokenVerifier.Person(ADMIN, FACILITY, java.util.Set.of("m33:account_manage")), v.check(good(), CELL));
    for (String bad : new String[] {null, "", "x", good() + "x", good().substring(0, good().lastIndexOf('.') + 1),
        token(STRANGER, ISSUER, AUDIENCE, CELL, FACILITY, ADMIN, now - 5, now + 600, 0), token(KEY, "https://other.example.org", AUDIENCE, CELL, FACILITY, ADMIN, now - 5, now + 600, 0),
        token(KEY, ISSUER, "clinical", CELL, FACILITY, ADMIN, now - 5, now + 600, 0), token(KEY, ISSUER, AUDIENCE, OTHER, FACILITY, ADMIN, now - 5, now + 600, 0),
        token(KEY, ISSUER, AUDIENCE, CELL, FACILITY, ADMIN, now - 700, now - 1, 0), token(KEY, ISSUER, AUDIENCE, CELL, FACILITY, ADMIN, now - 5, now + 3600, 0),
        token(KEY, ISSUER, AUDIENCE, CELL, FACILITY, ADMIN, now + 300, now + 600, 0)}) assertNull(v.check(bad, CELL));
    // "none" and another person's words under a good signature
    String[] p = good().split("\\.");
    assertNull(v.check(b64("{\"alg\":\"none\",\"kid\":\"k1\"}".getBytes(StandardCharsets.UTF_8)) + "." + p[1] + "." + p[2], CELL));
    assertNull(v.check(p[0] + "." + b64(new String(Base64.getUrlDecoder().decode(p[1]), StandardCharsets.UTF_8).replace(ADMIN.toString(), OTHER.toString()).getBytes(StandardCharsets.UTF_8)) + "." + p[2], CELL));
  }

  @Test void theKeysOfTheIssuerAreReadFromItsKeySetAndNotForEveryCall() throws Exception {
    var k = (RSAPublicKey) KEY.getPublic();
    Map<String, PublicKey> read = StaffTokenVerifier.parseKeys("{\"keys\":[{\"kty\":\"RSA\",\"use\":\"sig\",\"alg\":\"RS256\",\"kid\":\"k1\",\"e\":\"AQAB\",\"n\":\""
        + b64(k.getModulus().toByteArray()) + "\"},{\"kty\":\"oct\",\"use\":\"sig\",\"kid\":\"k2\",\"k\":\"AAAA\"}]}");
    assertEquals(Map.of("k1", KEY.getPublic()), read);
    var asked = new AtomicInteger(); var at = new Instant[] {Instant.now()};
    var clock = new Clock() {
      public java.time.ZoneId getZone() { return ZoneOffset.UTC; } public Clock withZone(java.time.ZoneId z) { return this; } public Instant instant() { return at[0]; }
    };
    var v = new StaffTokenVerifier(ISSUER, AUDIENCE, () -> { if (asked.incrementAndGet() > 1) throw new java.io.IOException("away"); return read; }, clock, Runnable::run);
    assertNotNull(v.check(good(), CELL)); assertNotNull(v.check(good(), CELL));
    assertEquals(1, asked.get());
    // Read again ahead of time: an issuer that is slow now refuses nobody while the keys in hand are good, and is not asked at every call.
    at[0] = at[0].plus(Duration.ofMinutes(3));
    assertNotNull(v.check(good(), CELL)); assertNotNull(v.check(good(), CELL));
    assertEquals(2, asked.get());
    at[0] = at[0].plus(Duration.ofMinutes(3));
    assertThrows(StaffTokenVerifier.KeysUnavailable.class, () -> v.check(good(), CELL));
  }

  /** A clock the test moves by hand. */
  private static final class HandClock extends Clock {
    private volatile Instant at = Instant.now();
    void plus(Duration d) { at = at.plus(d); }
    @Override public java.time.ZoneId getZone() { return ZoneOffset.UTC; }
    @Override public Clock withZone(java.time.ZoneId z) { return this; }
    @Override public Instant instant() { return at; }
  }

  @Test void nobodyWaitsForTheReadingAheadAndAWithdrawnKeyEndsWithIt() throws Exception {
    var asked = new AtomicInteger(); var clock = new HandClock(); var waiting = new java.util.ArrayList<Runnable>();
    var v = new StaffTokenVerifier(ISSUER, AUDIENCE, () -> asked.incrementAndGet() == 1 ? Map.of("k1", KEY.getPublic()) : Map.of(), clock, waiting::add);
    assertNotNull(v.check(good(), CELL));
    clock.plus(Duration.ofMinutes(3));
    assertNotNull(v.check(good(), CELL)); assertNotNull(v.check(good(), CELL));
    assertEquals(1, asked.get(), "the callers did not ask themselves"); assertEquals(1, waiting.size(), "one reading at a time");
    waiting.getFirst().run();
    assertEquals(2, asked.get()); assertNull(v.check(good(), CELL), "the issuer has withdrawn the key");
  }
  @Test void aWithdrawnKeyIsNeverUsedLongerThanFiveMinutesAlsoWhenTheReadingAheadHangs() throws Exception {
    var asked = new AtomicInteger(); var clock = new HandClock();
    var v = new StaffTokenVerifier(ISSUER, AUDIENCE, () -> asked.incrementAndGet() == 1 ? Map.of("k1", KEY.getPublic()) : Map.of(), clock, task -> { });
    assertNotNull(v.check(good(), CELL));
    clock.plus(Duration.ofMinutes(5)); assertNotNull(v.check(good(), CELL));
    clock.plus(Duration.ofSeconds(1)); assertNull(v.check(good(), CELL));
  }
  @Test void anUnknownKeyIsNotAskedForAtEveryCallWhileTheIssuerIsAway() throws Exception {
    var asked = new AtomicInteger(); var clock = new HandClock();
    var v = new StaffTokenVerifier(ISSUER, AUDIENCE, () -> { if (asked.incrementAndGet() > 1) throw new java.io.IOException("away"); return Map.of("k0", STRANGER.getPublic()); }, clock, Runnable::run);
    assertNull(v.check(good(), CELL));
    clock.plus(Duration.ofSeconds(11));
    for (int i = 0; i < 3; i++) assertThrows(StaffTokenVerifier.KeysUnavailable.class, () -> v.check(good(), CELL));
    assertEquals(2, asked.get());
    clock.plus(Duration.ofSeconds(11));
    assertThrows(StaffTokenVerifier.KeysUnavailable.class, () -> v.check(good(), CELL));
    assertEquals(3, asked.get());
  }
  @Test void callersThatWaitedForAFailedReadingDoNotTryInTurn() throws Exception {
    var asked = new AtomicInteger(); var refused = new AtomicInteger();
    var inside = new java.util.concurrent.CountDownLatch(1); var fail = new java.util.concurrent.CountDownLatch(1);
    var v = verifier(() -> { asked.incrementAndGet(); inside.countDown(); fail.await(); throw new java.io.IOException("away"); });
    Runnable call = () -> { try { v.check(good(), CELL); } catch (StaffTokenVerifier.KeysUnavailable e) { refused.incrementAndGet(); } };
    var first = Thread.ofPlatform().daemon().start(call);
    assertTrue(inside.await(10, java.util.concurrent.TimeUnit.SECONDS));
    var second = Thread.ofPlatform().daemon().start(call);
    long until = System.nanoTime() + Duration.ofSeconds(10).toNanos();
    while (second.getState() != Thread.State.BLOCKED && System.nanoTime() < until) Thread.sleep(5);
    assertEquals(Thread.State.BLOCKED, second.getState());
    fail.countDown(); first.join(10_000); second.join(10_000);
    assertEquals(2, refused.get()); assertEquals(1, asked.get());
  }

  private static HttpResponse<String> call(String base, String path, String secret, String token, String form) throws Exception {
    var b = HttpRequest.newBuilder(URI.create(base + path + (form == null || !path.endsWith("lifecycle") ? "" : "?" + form)));
    if (secret != null) b.header("Authorization", "Bearer " + secret);
    if (token != null) b.header(StaffTokenGate.HEADER, token);
    if (!path.endsWith("lifecycle")) b.header("Content-Type", "application/x-www-form-urlencoded").POST(HttpRequest.BodyPublishers.ofString(form));
    return HttpClient.newHttpClient().send(b.build(), HttpResponse.BodyHandlers.ofString());
  }
  private static SignInServer server(StaffTokenVerifier v) {
    return new SignInServer(new CredentialStore(() -> { throw new java.sql.SQLException("no database here"); }, new SecretHasher()), new SignInServer.Config(CELL, "https://app.example.org/oidc/staff-signin-return", "redeem-secret-for-tests-only-0123456789", false, 20, "", SECRET), Clock.systemUTC()).withStaffTokens(v);
  }

  @Test void theWebServersSecretAloneOpensNoStaffAdministration() throws Exception {
    var server = server(verifier(() -> Map.of("k1", KEY.getPublic())));
    String base = "http://127.0.0.1:" + server.start("127.0.0.1", 0), own = "actor_ref=" + ADMIN + "&facility_id=" + FACILITY + "&command_id=" + UUID.randomUUID();
    try {
      for (String path : new String[] {"/internal/workforce/lifecycle", "/internal/workforce/staff-accounts", "/internal/workforce/roles", "/internal/workforce/%73taff-accounts"}) {
        var none = call(base, path, SECRET, null, own);
        assertEquals(401, none.statusCode(), path); assertTrue(none.body().contains("staff_token_required"), path);
        assertEquals(401, call(base, path, null, good(), own).statusCode(), path);
        // Another person or facility than the signed one, also when it is only added.
        for (String form : new String[] {own.replace(ADMIN.toString(), OTHER.toString()), own.replace(FACILITY.toString(), OTHER.toString()), own + "&actor_ref=" + OTHER, "command_id=" + UUID.randomUUID()}) {
          var other = call(base, path, SECRET, good(), form);
          assertEquals(403, other.statusCode(), path); assertTrue(other.body().contains("actor_mismatch"), path);
        }
      }
      // The right person reaches the handler, which has no identity database here; also with all the rights a person can have.
      long now = Instant.now().getEpochSecond();
      for (String t : new String[] {good(), token(KEY, ISSUER, AUDIENCE, CELL, FACILITY, ADMIN, now - 5, now + 600, 400)}) {
        var ok = call(base, "/internal/workforce/lifecycle", SECRET, t, own);
        assertEquals(503, ok.statusCode()); assertTrue(ok.body().contains("not_configured"));
      }
    } finally { server.stop(); }
  }

  /** No person stands behind the calls of the HR service: they reach their own handler, which knows HR by its own secret and refuses the web server's. */
  @Test void theCallsOfTheHrServiceAreNotAskedForAPerson() throws Exception {
    var server = server(verifier(() -> Map.of("k1", KEY.getPublic())));
    String base = "http://127.0.0.1:" + server.start("127.0.0.1", 0);
    try {
      var leaving = call(base, "/internal/workforce/leavings/" + UUID.randomUUID(), SECRET, null, "cell_id=" + CELL);
      assertEquals(401, leaving.statusCode()); assertTrue(leaving.body().contains("unauthorized"), leaving.body());
      var approved = HttpClient.newHttpClient().send(HttpRequest.newBuilder(URI.create(base + "/internal/workforce/approved-accounts")).header("Authorization", "Bearer " + SECRET).build(), HttpResponse.BodyHandlers.ofString());
      assertEquals(401, approved.statusCode()); assertTrue(approved.body().contains("unauthorized"), approved.body());
    } finally { server.stop(); }
  }
  @Test void withoutAnIssuerNoAdministrationIsAccepted() throws Exception {
    assertNull(StaffTokenVerifier.fromEnvironment(Map.of()));
    assertThrows(IllegalStateException.class, () -> StaffTokenVerifier.fromEnvironment(Map.of("MEDICURIA_SIGNIN_STAFF_ISSUER", "http://oidc.example.org", "MEDICURIA_SIGNIN_STAFF_AUDIENCE", AUDIENCE)));
    var server = server(null);
    String base = "http://127.0.0.1:" + server.start("127.0.0.1", 0);
    try { assertEquals(503, call(base, "/internal/workforce/lifecycle", SECRET, good(), "actor_ref=" + ADMIN + "&facility_id=" + FACILITY).statusCode()); }
    finally { server.stop(); }
  }
}
