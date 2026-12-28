package org.medicuria.signin;

import java.math.BigInteger;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.PublicKey;
import java.security.Signature;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.RSAPublicKeySpec;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicBoolean;
import org.springframework.boot.json.BasicJsonParser;

/**
 * Checks the service token of the person who acts, signed by the hospital's sign-in issuer: the same rules as every other service (RS256, the
 * issuer's own keys, audience, cell, at most 15 minutes). It says who acts and where; what the person may do stays with the identity database, except the settings page,
 * which also opens with a right of the job (StaffAdminController.SETTINGS_RIGHT).
 */
final class StaffTokenVerifier {
  /** Who acts, in which facility, and the rights of the job as the issuer signed them. */
  record Person(UUID ref, UUID facility, java.util.Set<String> rights) {}
  /** The issuer's keys cannot be read now: not the person's fault, and nothing is let through. */
  static final class KeysUnavailable extends Exception {
    KeysUnavailable(Throwable cause) { super("issuer_keys_unavailable", cause); }
  }
  /** The issuer's keys by key id. */
  @FunctionalInterface interface Keys { Map<String, PublicKey> read() throws Exception; }

  static final int MAX_TOKEN = 16_000;
  private static final int MAX_LIFE_SECONDS = 900, SKEW_SECONDS = 30, MAX_ANSWER = 200_000;
  /**
   * Keys are good for KEEP and read again in the background from REFRESH on: an issuer that is slow at one moment then delays and refuses nobody,
   * because the keys in hand still hold.
   * An unknown key id asks again, but not more often than AGAIN, so a made-up token causes no traffic.
   */
  private static final Duration KEEP = Duration.ofMinutes(5), REFRESH = Duration.ofMinutes(2), AGAIN = Duration.ofSeconds(10);
  private final String issuer, audience;
  private final Keys source;
  private final Clock clock;
  private final Executor background;
  /** The keys of one reading and the time it began: always replaced together, so they can be used without a lock. */
  private record Held(Map<String, PublicKey> keys, Instant readAt) {
    boolean good(Instant now) { return !now.isBefore(readAt) && !now.isAfter(readAt.plus(KEEP)); }
  }
  private volatile Held held = new Held(Map.of(), Instant.MIN);
  /** When the last reading ended, good or not. */
  private volatile Instant askedAt = Instant.MIN;
  /** Failed readings so far; whoever waited for one shares its result. failure is the last one, null after a good reading. */
  private volatile long failures;
  private volatile Exception failure;
  private final AtomicBoolean readingAhead = new AtomicBoolean();

  StaffTokenVerifier(String issuer, String audience, Keys source, Clock clock) {
    this(issuer, audience, source, clock, task -> Thread.ofVirtual().name("issuer-keys").start(task));
  }
  StaffTokenVerifier(String issuer, String audience, Keys source, Clock clock, Executor background) {
    this.issuer = issuer; this.audience = audience; this.source = source; this.clock = clock; this.background = background;
  }

  /** From MEDICURIA_SIGNIN_STAFF_ISSUER, _STAFF_AUDIENCE and _STAFF_CA_FILE; null when they are not set, and then no administration is accepted. */
  static StaffTokenVerifier fromEnvironment(Map<String, String> env) {
    String issuer = env.getOrDefault("MEDICURIA_SIGNIN_STAFF_ISSUER", "").strip(), audience = env.getOrDefault("MEDICURIA_SIGNIN_STAFF_AUDIENCE", "").strip();
    if (issuer.isEmpty() || audience.isEmpty()) return null;
    URI base = URI.create(issuer);
    if (!"https".equals(base.getScheme()) || base.getHost() == null || base.getRawUserInfo() != null || base.getRawQuery() != null || base.getRawFragment() != null || issuer.endsWith("/"))
      throw new IllegalStateException("MEDICURIA_SIGNIN_STAFF_ISSUER must be an https address without a slash at the end");
    HttpClient[] http = new HttpClient[1];
    return new StaffTokenVerifier(issuer, audience, () -> {
      // Made at the first use: the certificate file is written by the installation and may be renewed before a restart.
      if (http[0] == null) http[0] = StaffNoticeSender.client(env.get("MEDICURIA_SIGNIN_STAFF_CA_FILE"));
      var discovery = new BasicJsonParser().parseMap(get(http[0], URI.create(issuer + "/.well-known/openid-configuration")));
      if (!issuer.equals(discovery.get("issuer")) || !(discovery.get("jwks_uri") instanceof String uri)) throw new java.io.IOException("discovery");
      URI jwks = URI.create(uri);
      if (!"https".equals(jwks.getScheme()) || !base.getRawAuthority().equals(jwks.getRawAuthority())) throw new java.io.IOException("jwks_uri");
      return parseKeys(get(http[0], jwks));
    }, Clock.systemUTC());
  }
  private static String get(HttpClient http, URI at) throws Exception {
    var r = http.send(HttpRequest.newBuilder(at).timeout(Duration.ofSeconds(5)).header("Accept", "application/json").build(), HttpResponse.BodyHandlers.limiting(HttpResponse.BodyHandlers.ofString(StandardCharsets.UTF_8), MAX_ANSWER));
    if (r.statusCode() != 200) throw new java.io.IOException("status " + r.statusCode());
    return r.body();
  }
  /** The RSA signing keys of a key set; every other entry is left out. */
  static Map<String, PublicKey> parseKeys(String json) throws Exception {
    Map<String, PublicKey> out = new HashMap<>();
    if (new BasicJsonParser().parseMap(json).get("keys") instanceof List<?> list)
      for (Object o : list)
        if (o instanceof Map<?, ?> k && "RSA".equals(k.get("kty")) && "sig".equals(k.get("use")) && (k.get("alg") == null || "RS256".equals(k.get("alg")))
            && k.get("kid") instanceof String kid && k.get("n") instanceof String n && k.get("e") instanceof String e) {
          var key = (RSAPublicKey) KeyFactory.getInstance("RSA").generatePublic(new RSAPublicKeySpec(number(n), number(e)));
          if (key.getModulus().bitLength() >= 2048) out.put(kid, key);
        }
    return Map.copyOf(out);
  }
  private static BigInteger number(String v) { return new BigInteger(1, Base64.getUrlDecoder().decode(v)); }

  /** The person the token names, or null when the token is not good for this hospital now. */
  Person check(String token, UUID cell) throws KeysUnavailable {
    if (token == null || token.length() < 80 || token.length() > MAX_TOKEN) return null;
    String[] part = token.split("\\.", -1);
    if (part.length != 3) return null;
    try {
      Map<String, Object> head = json(part[0]);
      if (!"RS256".equals(head.get("alg")) || !(head.get("kid") instanceof String kid) || head.containsKey("crit")) return null;
      PublicKey key = key(kid);
      if (key == null) return null;
      var s = Signature.getInstance("SHA256withRSA");
      s.initVerify(key);
      s.update((part[0] + "." + part[1]).getBytes(StandardCharsets.US_ASCII));
      if (!s.verify(Base64.getUrlDecoder().decode(part[2]))) return null;
      // Read only after the signature: from here on the words are the issuer's.
      Map<String, Object> c = json(part[1]);
      long now = clock.instant().getEpochSecond(), exp = seconds(c.get("exp")), iat = seconds(c.get("iat"));
      Object aud = c.get("aud");
      if (!issuer.equals(c.get("iss")) || !(audience.equals(aud) || aud instanceof List<?> l && l.contains(audience))) return null;
      if (exp <= now || iat > now + SKEW_SECONDS || exp - iat > MAX_LIFE_SECONDS || c.get("nbf") != null && seconds(c.get("nbf")) > now + SKEW_SECONDS) return null;
      if (!cell.equals(UUID.fromString((String) c.get("medicuria_cell")))) return null;
      var rights = new java.util.HashSet<String>();
      if (c.get("medicuria_permissions") instanceof List<?> l) for (Object p : l) if (p instanceof String right) rights.add(right);
      return new Person(UUID.fromString((String) c.get("sub")), UUID.fromString((String) c.get("medicuria_facility")), java.util.Set.copyOf(rights));
    } catch (KeysUnavailable e) { throw e; }
    catch (Exception e) { return null; }
  }
  private static Map<String, Object> json(String part) { return new BasicJsonParser().parseMap(new String(Base64.getUrlDecoder().decode(part), StandardCharsets.UTF_8)); }
  private static long seconds(Object v) {
    if (v instanceof Number n && n.longValue() > 0) return n.longValue();
    throw new IllegalArgumentException("time");
  }
  /**
   * The issuer's public key with this id, or null when the issuer has none. A key in hand that is still good is given at once; the reading ahead of time
   * runs beside it. Only a caller without a good key waits for the issuer.
   */
  private PublicKey key(String kid) throws KeysUnavailable {
    long before = failures;
    Held h = held;
    Instant now = clock.instant();
    PublicKey known = h.good(now) ? h.keys().get(kid) : null;
    if (known == null) return readNow(kid, before);
    if (now.isAfter(h.readAt().plus(REFRESH)) && now.isAfter(askedAt.plus(AGAIN)) && readingAhead.compareAndSet(false, true)) {
      try { background.execute(this::readAhead); }
      catch (RuntimeException e) { readingAhead.set(false); }
    }
    return known;
  }
  /** A failure here refuses nobody: the keys in hand are used until KEEP ends. */
  private void readAhead() {
    try { read(); }
    catch (KeysUnavailable e) { /* asked again after AGAIN, and by the first caller once the keys are old */ }
    finally { readingAhead.set(false); }
  }
  private synchronized PublicKey readNow(String kid, long before) throws KeysUnavailable {
    Held h = held;
    Instant now = clock.instant();
    if (h.good(now)) {
      // Read by another caller while this one waited, or an unknown id: that asks again, but not at once after the last reading.
      PublicKey known = h.keys().get(kid);
      if (known != null || !now.isAfter(h.readAt().plus(AGAIN))) return known;
      if (failure != null && !now.isBefore(askedAt) && !now.isAfter(askedAt.plus(AGAIN))) throw new KeysUnavailable(failure);
    }
    // The reading this caller waited for has failed. Without this every waiting caller would try in turn and hold a thread of the sign-in service.
    if (failures != before && failure != null) throw new KeysUnavailable(failure);
    read();
    return held.keys().get(kid);
  }
  /** One reading at a time. The time counts from before the question, so a key the issuer withdraws meanwhile is not kept longer than KEEP. */
  private synchronized void read() throws KeysUnavailable {
    Instant now = clock.instant();
    try { held = new Held(source.read(), now); failure = null; }
    catch (Exception e) {
      if (e instanceof InterruptedException) Thread.currentThread().interrupt();
      failure = e; failures++;
      throw new KeysUnavailable(e);
    } finally { askedAt = clock.instant(); }
  }
}
