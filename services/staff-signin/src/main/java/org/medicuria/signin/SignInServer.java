package org.medicuria.signin;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

/**
 * The staff sign-in pages (spec docs/specs/SPEC-staff-id-and-pin.md, D1, D5–D7).
 *
 * <p>A caller (the hospital's sign-in issuer) sends the person to {@code /start?state=...}. The person types their staff ID and
 * their password or PIN. On the first sign-in, or after a PIN reset, they must set what is missing before anything else happens.
 * Only then is a one-time code sent back to the caller's return address, which the caller redeems over the back channel at
 * {@code /internal/redeem} with a shared secret, to learn who signed in. Secrets are never logged, echoed or stored in clear.
 *
 * <p>Flows, codes and the per-address limit live in memory: one instance per hospital. Lockout per staff ID lives in the
 * database (CredentialStore), so a restart clears nothing that matters for safety.
 */
public final class SignInServer {
  /** basePath: where the pages are served for the browser, "" at the root or for example "/staff-signin" behind the edge. */
  public record Config(UUID cell, String returnUrl, String redeemSecret, boolean trustForwarded, int attemptsPerMinute, String basePath) {
    /** https, a host of letters, digits, dots and hyphens, an optional port, then a path. The origin is written into a response header, so nothing else is accepted. */
    private static final Pattern RETURN_URL = Pattern.compile("https://[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?(?::[0-9]{1,5})?(?:/[A-Za-z0-9._~/-]*)?");
    /** Scheme, host and port of the return address. */
    String returnOrigin() {
      int path = returnUrl.indexOf('/', "https://".length());
      return path < 0 ? returnUrl : returnUrl.substring(0, path);
    }
    public Config(UUID cell, String returnUrl, String redeemSecret, boolean trustForwarded, int attemptsPerMinute) {
      this(cell, returnUrl, redeemSecret, trustForwarded, attemptsPerMinute, "");
    }
    public Config {
      if (cell == null || returnUrl == null || !RETURN_URL.matcher(returnUrl).matches()) throw new IllegalArgumentException("returnUrl must be https with a plain host name, an optional port and a path");
      if (redeemSecret == null || redeemSecret.length() < 32) throw new IllegalArgumentException("redeem secret must be at least 32 characters");
      if (attemptsPerMinute < 1) throw new IllegalArgumentException("attemptsPerMinute");
      if (basePath == null || !basePath.matches("(/[a-z0-9-]+)*")) throw new IllegalArgumentException("basePath must be empty or like /staff-signin");
    }
  }

  private enum Stage { START, FIRST, PIN, CHANGE }

  private static final class Flow {
    final String id, state, csrf;
    final Instant expires;
    volatile String lang;
    volatile Stage stage = Stage.START;
    volatile String staffId;
    volatile UUID userRef;
    Flow(String id, String state, String csrf, String lang, Instant expires) { this.id = id; this.state = state; this.csrf = csrf; this.lang = lang; this.expires = expires; }
  }

  private record Code(String staffId, UUID userRef, Instant expires) {}

  private static final Pattern STATE = Pattern.compile("[A-Za-z0-9_-]{16,128}");
  private static final String COOKIE = "medicuria_signin";
  private static final Duration FLOW_TTL = Duration.ofMinutes(10), CODE_TTL = Duration.ofSeconds(60);
  private final CredentialStore store;
  private final Config config;
  private final Clock clock;
  private final String policy;
  private final SecureRandom random = new SecureRandom();
  private final Map<String, Flow> flows = new ConcurrentHashMap<>();
  private final Map<String, Code> codes = new ConcurrentHashMap<>();
  private final AddressLimiter attempts;
  private HttpServer http;

  public SignInServer(CredentialStore store, Config config, Clock clock) {
    this.store = store;
    this.config = config;
    this.clock = clock;
    this.policy = contentSecurityPolicy(config);
    this.attempts = new AddressLimiter(config.attemptsPerMinute(), AddressLimiter.DEFAULT_CAPACITY);
  }

  /** Starts listening; returns the port (useful when 0 was asked for). */
  public int start(String host, int port) throws IOException {
    http = HttpServer.create(new InetSocketAddress(host, port), 64);
    http.setExecutor(Executors.newFixedThreadPool(8));
    http.createContext("/", this::route);
    http.start();
    return http.getAddress().getPort();
  }

  public void stop() { if (http != null) http.stop(0); }

  // ---- routing ---------------------------------------------------------------------------------------------------------------

  private void route(HttpExchange x) throws IOException {
    try (x) {
      String path = x.getRequestURI().getPath(), method = x.getRequestMethod();
      sweep();
      if (path.equals("/start") && method.equals("GET")) start(x);
      else if (path.equals("/signin") && method.equals("POST")) limited(x, () -> signIn(x));
      else if (path.equals("/signin/first") && method.equals("POST")) limited(x, () -> setFirst(x));
      else if (path.equals("/signin/pin") && method.equals("POST")) limited(x, () -> setPin(x));
      else if (path.equals("/change-pin") && method.equals("GET")) changePinForm(x);
      else if (path.equals("/change-pin") && method.equals("POST")) limited(x, () -> changePin(x));
      else if (path.equals("/internal/redeem") && method.equals("POST")) redeem(x);
      else if (path.equals("/healthz") && method.equals("GET")) send(x, 200, "text/plain; charset=utf-8", "ok");
      else send(x, 404, "text/plain; charset=utf-8", "Not found");
    } catch (Exception e) {
      // Never include the request in the log: it may hold a secret.
      System.err.println("staff-signin: request failed: " + e.getClass().getSimpleName());
      try { send(x, 500, "text/plain; charset=utf-8", "Sign-in is not available right now. Try again in a moment."); } catch (IOException ignored) { }
    }
  }

  private interface Step { void run() throws Exception; }

  private void limited(HttpExchange x, Step step) throws Exception {
    if (!allow(address(x))) {
      Flow f = flow(x);
      String lang = f == null ? "en" : f.lang;
      html(x, 429, Pages.message(lang, Text.t(lang, "slow.title"), Text.t(lang, "slow.body")));
      return;
    }
    step.run();
  }

  // ---- steps -----------------------------------------------------------------------------------------------------------------

  private void start(HttpExchange x) throws Exception {
    Map<String, String> q = form(x.getRequestURI().getRawQuery());
    String state = q.get("state");
    if (state == null || !STATE.matcher(state).matches()) {
      send(x, 400, "text/plain; charset=utf-8", "This sign-in link is not valid. Go back to Medicuria and start again.");
      return;
    }
    String lang = lang(q.get("lang"), x.getRequestHeaders().getFirst("Accept-Language"));
    Flow f = new Flow(token(), state, token(), lang, clock.instant().plus(FLOW_TTL));
    flows.put(f.id, f);
    x.getResponseHeaders().add("Set-Cookie", COOKIE + "=" + f.id + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600");
    html(x, 200, Pages.signIn(f.lang, f.state, f.csrf, "", null));
  }

  private void signIn(HttpExchange x) throws Exception {
    Map<String, String> p = body(x);
    Flow f = checked(x, p, Stage.START);
    if (f == null) return;
    String typed = p.getOrDefault("staff_id", "");
    var method = "PIN".equals(p.get("method")) ? CredentialStore.Method.PIN : CredentialStore.Method.PASSWORD;
    String secret = p.getOrDefault("secret", "");
    var r = store.signIn(config.cell(), typed, method, secret.toCharArray(), true, clock.instant());
    switch (r.outcome()) {
      case GRANTED -> finish(x, f, r.staffId(), r.userRef());
      case MUST_SET_PASSWORD_AND_PIN -> { f.stage = Stage.FIRST; f.staffId = r.staffId(); f.userRef = r.userRef();
        html(x, 200, Pages.first(f.lang, f.csrf, pinLength(), Map.of())); }
      case MUST_SET_PIN -> { f.stage = Stage.PIN; f.staffId = r.staffId(); f.userRef = r.userRef();
        html(x, 200, Pages.newPin(f.lang, f.csrf, pinLength(), Map.of())); }
      default -> html(x, 401, Pages.signIn(f.lang, f.state, f.csrf, typed, Text.t(f.lang, "refused")));
    }
  }

  private void setFirst(HttpExchange x) throws Exception {
    Map<String, String> p = body(x);
    Flow f = checked(x, p, Stage.FIRST);
    if (f == null) return;
    Map<String, String> errors = new HashMap<>();
    String pw = p.getOrDefault("new_password", ""), pin = p.getOrDefault("new_pin", "");
    if (!pw.equals(p.getOrDefault("new_password2", ""))) errors.put("new_password2", Text.t(f.lang, "pw.mismatch"));
    if (!pin.equals(p.getOrDefault("new_pin2", ""))) errors.put("new_pin2", Text.t(f.lang, "pin.mismatch"));
    if (errors.isEmpty()) {
      var r = store.completeFirstSignIn(config.cell(), f.staffId, p.getOrDefault("current", "").toCharArray(), pw.toCharArray(), pin.toCharArray(), clock.instant());
      if (r == CredentialStore.SetResult.OK) { finish(x, f, f.staffId, f.userRef); return; }
      if (r == CredentialStore.SetResult.NOT_EXPECTED) { forbidden(x); return; }
      errors.put(field(r), Text.t(f.lang, r.name()).replace("{n}", String.valueOf(pinLength())));
    }
    html(x, 422, Pages.first(f.lang, f.csrf, pinLength(), errors));
  }

  private void setPin(HttpExchange x) throws Exception {
    Map<String, String> p = body(x);
    Flow f = checked(x, p, Stage.PIN);
    if (f == null) return;
    Map<String, String> errors = new HashMap<>();
    String pin = p.getOrDefault("new_pin", "");
    if (!pin.equals(p.getOrDefault("new_pin2", ""))) errors.put("new_pin2", Text.t(f.lang, "pin.mismatch"));
    if (errors.isEmpty()) {
      var r = store.setPinAfterReset(config.cell(), f.staffId, p.getOrDefault("current", "").toCharArray(), pin.toCharArray(), clock.instant());
      if (r == CredentialStore.SetResult.OK) { finish(x, f, f.staffId, f.userRef); return; }
      if (r == CredentialStore.SetResult.NOT_EXPECTED) { forbidden(x); return; }
      errors.put(field(r), Text.t(f.lang, r.name()).replace("{n}", String.valueOf(pinLength())));
    }
    html(x, 422, Pages.newPin(f.lang, f.csrf, pinLength(), errors));
  }

  /** Change PIN, reached from My profile. A flow of its own: it signs nobody in and issues no code. */
  private void changePinForm(HttpExchange x) throws Exception {
    String lang = lang(form(x.getRequestURI().getRawQuery()).get("lang"), x.getRequestHeaders().getFirst("Accept-Language"));
    Flow f = new Flow(token(), "", token(), lang, clock.instant().plus(FLOW_TTL));
    f.stage = Stage.CHANGE;
    flows.put(f.id, f);
    x.getResponseHeaders().add("Set-Cookie", COOKIE + "=" + f.id + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600");
    html(x, 200, Pages.changePin(f.lang, f.csrf, pinLength(), "", Map.of()));
  }

  private void changePin(HttpExchange x) throws Exception {
    Map<String, String> p = body(x);
    Flow f = checked(x, p, Stage.CHANGE);
    if (f == null) return;
    String typed = p.getOrDefault("staff_id", ""), pin = p.getOrDefault("new_pin", "");
    Map<String, String> errors = new HashMap<>();
    if (!pin.equals(p.getOrDefault("new_pin2", ""))) errors.put("new_pin2", Text.t(f.lang, "pin.mismatch"));
    int status = 422;
    if (errors.isEmpty()) {
      var r = store.changePin(config.cell(), typed, p.getOrDefault("current", "").toCharArray(), pin.toCharArray(), clock.instant());
      switch (r) {
        case OK -> { flows.remove(f.id); html(x, 200, Pages.done(f.lang, Text.t(f.lang, "change.done.title"), Text.t(f.lang, "change.done.body"))); return; }
        case WRONG_CURRENT_SECRET -> { status = 401; errors.put("current", Text.t(f.lang, "change.refused")); }
        case NOT_EXPECTED -> errors.put("current", Text.t(f.lang, "change.not_expected"));
        default -> errors.put(field(r), Text.t(f.lang, r.name()).replace("{n}", String.valueOf(pinLength())));
      }
    }
    html(x, status, Pages.changePin(f.lang, f.csrf, pinLength(), typed, errors));
  }

  private void redeem(HttpExchange x) throws Exception {
    String auth = x.getRequestHeaders().getFirst("Authorization");
    if (auth == null || !auth.startsWith("Bearer ") || !MessageDigest.isEqual(auth.substring(7).getBytes(StandardCharsets.UTF_8), config.redeemSecret().getBytes(StandardCharsets.UTF_8))) {
      send(x, 401, "application/json", "{\"error\":\"unauthorized\"}");
      return;
    }
    String code = body(x).get("code");
    Code c = code == null ? null : codes.remove(code);
    if (c == null || clock.instant().isAfter(c.expires())) {
      send(x, 400, "application/json", "{\"error\":\"invalid_code\"}");
      return;
    }
    send(x, 200, "application/json", "{\"staff_id\":\"" + c.staffId() + "\",\"user_ref\":\"" + c.userRef() + "\"}");
  }

  // ---- helpers ---------------------------------------------------------------------------------------------------------------

  private void finish(HttpExchange x, Flow f, String staffId, UUID userRef) throws IOException {
    flows.remove(f.id);
    String code = token();
    codes.put(code, new Code(staffId, userRef, clock.instant().plus(CODE_TTL)));
    x.getResponseHeaders().add("Set-Cookie", COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    x.getResponseHeaders().add("Location", config.returnUrl() + "?code=" + code + "&state=" + f.state);
    send(x, 303, "text/plain; charset=utf-8", "");
  }

  /** The flow for this browser, at the expected step, with the form's token; otherwise answers 403 and returns null. */
  private Flow checked(HttpExchange x, Map<String, String> p, Stage stage) throws IOException {
    Flow f = flow(x);
    String csrf = p.get("csrf");
    if (f == null || f.stage != stage || csrf == null || !MessageDigest.isEqual(csrf.getBytes(StandardCharsets.UTF_8), f.csrf.getBytes(StandardCharsets.UTF_8))) {
      forbidden(x);
      return null;
    }
    return f;
  }

  /** Pages post to absolute paths; they are moved under basePath here so the browser reaches this service behind the edge. */
  private void html(HttpExchange x, int status, String page) throws IOException {
    send(x, status, "text/html; charset=utf-8", page.replace(" action=\"/", " action=\"" + config.basePath() + "/"));
  }

  private void forbidden(HttpExchange x) throws IOException {
    html(x, 403, Pages.message("en", "This sign-in page has expired", "Go back to Medicuria and start the sign-in again."));
  }

  private Flow flow(HttpExchange x) {
    String cookies = x.getRequestHeaders().getFirst("Cookie");
    if (cookies == null) return null;
    for (String part : cookies.split(";")) {
      String c = part.strip();
      if (c.startsWith(COOKIE + "=")) {
        Flow f = flows.get(c.substring(COOKIE.length() + 1));
        return f == null || clock.instant().isAfter(f.expires) ? null : f;
      }
    }
    return null;
  }

  private boolean allow(String address) { return attempts.allow(address, clock.instant()); }

  private String address(HttpExchange x) {
    if (config.trustForwarded()) {
      String fwd = x.getRequestHeaders().getFirst("X-Forwarded-For");
      if (fwd != null && !fwd.isBlank()) { String[] hops = fwd.split(","); return hops[hops.length - 1].strip(); }
    }
    return x.getRemoteAddress().getAddress().getHostAddress();
  }

  private void sweep() {
    Instant now = clock.instant();
    flows.values().removeIf(f -> now.isAfter(f.expires));
    codes.values().removeIf(c -> now.isAfter(c.expires()));
  }

  private int pinLength() throws Exception { return store.settings(config.cell()).pinLength(); }

  private static String field(CredentialStore.SetResult r) {
    return switch (r) {
      case WRONG_CURRENT_SECRET -> "current";
      case PASSWORD_TOO_SHORT -> "new_password";
      default -> "new_pin";
    };
  }

  private static String lang(String asked, String accept) {
    if ("fr".equals(asked) || "en".equals(asked)) return asked;
    return accept != null && accept.toLowerCase().startsWith("fr") ? "fr" : "en";
  }

  private String token() {
    byte[] b = new byte[32];
    random.nextBytes(b);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
  }

  private static Map<String, String> body(HttpExchange x) throws IOException {
    return form(new String(x.getRequestBody().readNBytes(8192), StandardCharsets.UTF_8));
  }

  private static Map<String, String> form(String raw) {
    Map<String, String> m = new HashMap<>();
    if (raw == null || raw.isEmpty()) return m;
    for (String part : raw.split("&")) {
      int i = part.indexOf('=');
      if (i > 0) m.putIfAbsent(URLDecoder.decode(part.substring(0, i), StandardCharsets.UTF_8), URLDecoder.decode(part.substring(i + 1), StandardCharsets.UTF_8));
    }
    return m;
  }

  /**
   * Forms post to these pages only. Chrome applies form-action to the redirect that answers a form post too, so the origin the
   * browser is sent back to after sign-in (the configured return address) is listed; without it "Sign in" and "Save and continue"
   * do nothing whenever that address is on another origin than these pages.
   */
  static String contentSecurityPolicy(Config config) {
    return "default-src 'none'; style-src 'unsafe-inline'; img-src data:; form-action 'self' " + config.returnOrigin() + "; base-uri 'none'; frame-ancestors 'none'";
  }

  private void send(HttpExchange x, int status, String type, String body) throws IOException {
    byte[] b = body.getBytes(StandardCharsets.UTF_8);
    var h = x.getResponseHeaders();
    h.set("Content-Type", type);
    h.set("Cache-Control", "no-store");
    h.set("X-Content-Type-Options", "nosniff");
    h.set("Referrer-Policy", "no-referrer");
    h.set("Content-Security-Policy", policy);
    x.sendResponseHeaders(status, b.length == 0 ? -1 : b.length);
    if (b.length > 0) x.getResponseBody().write(b);
  }
}
