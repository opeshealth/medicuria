package org.medicuria.signin;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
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
import java.util.regex.Pattern;
import org.springframework.context.ConfigurableApplicationContext;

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
 *
 * <p>Spring Boot is the web server (SignInApplication); SignInController maps each page to a step here. The JDK HTTP server this class
 * used to start was removed on 2026-12-12.
 */
public final class SignInServer {
  /**
   * basePath: where the pages are served for the browser, "" at the root or for example "/staff-signin" behind the edge.
   * unlockSecret: the web server's own back-channel secret for the screen lock (/internal/unlock, /internal/screen-lock-settings);
   * empty turns those two addresses off (404). It is a different secret from redeemSecret, so the web server cannot redeem sign-in codes.
   */
  public record Config(UUID cell, String returnUrl, String redeemSecret, boolean trustForwarded, int attemptsPerMinute, String basePath, String unlockSecret) {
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
    public Config(UUID cell, String returnUrl, String redeemSecret, boolean trustForwarded, int attemptsPerMinute, String basePath) {
      this(cell, returnUrl, redeemSecret, trustForwarded, attemptsPerMinute, basePath, "");
    }
    public Config {
      if (cell == null || returnUrl == null || !RETURN_URL.matcher(returnUrl).matches()) throw new IllegalArgumentException("returnUrl must be https with a plain host name, an optional port and a path");
      if (redeemSecret == null || redeemSecret.length() < 32) throw new IllegalArgumentException("redeem secret must be at least 32 characters");
      if (attemptsPerMinute < 1) throw new IllegalArgumentException("attemptsPerMinute");
      if (basePath == null || !basePath.matches("(/[a-z0-9-]+)*")) throw new IllegalArgumentException("basePath must be empty or like /staff-signin");
      if (unlockSecret == null) unlockSecret = "";
      if (!unlockSecret.isEmpty() && (unlockSecret.length() < 32 || unlockSecret.equals(redeemSecret))) throw new IllegalArgumentException("unlock secret must be at least 32 characters and differ from the redeem secret");
    }
  }

  private enum Stage { START, FIRST, PIN, CHANGE, RECOVER_ID, RECOVER_CODE }

  private static final class Flow {
    final String id, state, csrf;
    final Instant expires;
    volatile String lang;
    volatile Stage stage = Stage.START;
    volatile String staffId;
    volatile UUID userRef;
    volatile String method;
    Flow(String id, String state, String csrf, String lang, Instant expires) { this.id = id; this.state = state; this.csrf = csrf; this.lang = lang; this.expires = expires; }
  }

  private record Code(String staffId, UUID userRef, Instant expires) {}

  private static final String SCRIPT_HASH = scriptHash();
  private static String scriptHash() {
    try { return "sha256-" + Base64.getEncoder().encodeToString(MessageDigest.getInstance("SHA-256").digest(Pages.SCRIPT.getBytes(StandardCharsets.UTF_8))); }
    catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
  }
  private static final Pattern STATE = Pattern.compile("[A-Za-z0-9_-]{16,128}");
  private static final String COOKIE = "medicuria_signin";
  /** V431: a random id for this browser or phone, kept for five years; only its SHA-256 is stored (sign-in history and device blocks). */
  private static final String DEVICE_COOKIE = "medicuria_device";
  private static final Duration FLOW_TTL = Duration.ofMinutes(10), CODE_TTL = Duration.ofSeconds(60);
  /** Unlock attempts per person per minute: a software ceiling under the hospital's own PIN tries, not a hospital choice. */
  static final int UNLOCKS_PER_MINUTE = 10;
  private static final Pattern USER_REF = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
  private final CredentialStore store;
  private final Config config;
  private final Clock clock;
  private final String policy;
  private final SecureRandom random = new SecureRandom();
  private final Map<String, Flow> flows = new ConcurrentHashMap<>();
  private final Map<String, Code> codes = new ConcurrentHashMap<>();
  private final AddressLimiter attempts;
  /** Screen unlocks all arrive from the web server's one address, so they are limited per person (user_ref) instead. */
  private final AddressLimiter unlockAttempts;
  private ConfigurableApplicationContext http;

  public SignInServer(CredentialStore store, Config config, Clock clock) {
    this.store = store;
    this.config = config;
    this.clock = clock;
    this.policy = contentSecurityPolicy(config);
    this.attempts = new AddressLimiter(config.attemptsPerMinute(), AddressLimiter.DEFAULT_CAPACITY);
    this.unlockAttempts = new AddressLimiter(UNLOCKS_PER_MINUTE, AddressLimiter.DEFAULT_CAPACITY);
  }

  /** Starts the Spring Boot web server on this address; returns the port (useful when 0 was asked for). */
  public int start(String host, int port) {
    http = SignInApplication.start(this, host, port);
    return SignInApplication.port(http);
  }

  public void stop() { if (http != null) http.close(); }

  /** The hospital cell and the web server's back-channel secret, for EmergencyAccessOverviewController (same caller check as the screen lock). */
  UUID cell() { return config.cell(); }
  private volatile StaffTokenVerifier staffTokens;
  /** Checks the token of the person who administers staff; without it that administration is refused (StaffTokenGate). Set before start. */
  public SignInServer withStaffTokens(StaffTokenVerifier v) { this.staffTokens = v; return this; }
  StaffTokenVerifier staffTokens() { return staffTokens; }
  /** The credential store, for the staff account steps that end a suspended or closed person's sessions. */
  CredentialStore store() { return store; }
  /** Is this the web server, by its own shared secret? Always false when no secret is configured. */
  boolean backChannelCaller(String authorization) {
    return !config.unlockSecret().isEmpty() && authorization != null && authorization.startsWith("Bearer ")
        && MessageDigest.isEqual(authorization.substring(7).getBytes(StandardCharsets.UTF_8), config.unlockSecret().getBytes(StandardCharsets.UTF_8));
  }

  /** The sign-in issuer, by its redeem secret: the only caller of /internal/entitlements (StaffAccountController). */
  boolean issuerCaller(String authorization) {
    return !config.redeemSecret().isEmpty() && authorization != null && authorization.startsWith("Bearer ")
        && MessageDigest.isEqual(authorization.substring(7).getBytes(StandardCharsets.UTF_8), config.redeemSecret().getBytes(StandardCharsets.UTF_8));
  }

  private volatile String modulesReadSecret = "";
  /** The secret of services that only read the list of switched-off modules (the patient portal). Empty: nobody. Set before start. */
  public SignInServer withModulesReadSecret(String secret) {
    String s = secret == null ? "" : secret;
    if (!s.isEmpty() && (s.length() < 32 || s.equals(config.unlockSecret()) || s.equals(config.redeemSecret())))
      throw new IllegalArgumentException("the secret for the list of modules must be at least 32 characters and differ from the unlock and redeem secrets");
    this.modulesReadSecret = s;
    return this;
  }
  /** A reader of /internal/modules-off and of nothing else. */
  boolean modulesReader(String authorization) {
    return !modulesReadSecret.isEmpty() && authorization != null && authorization.startsWith("Bearer ")
        && MessageDigest.isEqual(authorization.substring(7).getBytes(StandardCharsets.UTF_8), modulesReadSecret.getBytes(StandardCharsets.UTF_8));
  }

  // ---- routing (the paths and methods are mapped in SignInController) ------------------------------------------------------

  /** One request: the servlet request and response the controller was handed. */
  record Exchange(HttpServletRequest request, HttpServletResponse response) {
    String rawQuery() { return request.getQueryString(); }
    String header(String name) { return request.getHeader(name); }
  }

  interface Page { void serve(Exchange x) throws Exception; }

  /** Every page goes through here: expired flows and codes are dropped, and a failure answers 500 without logging the request. */
  void serve(HttpServletRequest request, HttpServletResponse response, Page page) throws IOException {
    Exchange x = new Exchange(request, response);
    try {
      sweep();
      page.serve(x);
    } catch (Exception e) {
      // Never include the request in the log: it may hold a secret.
      System.err.println("staff-signin: request failed: " + e.getClass().getSimpleName());
      if (!response.isCommitted()) { response.reset(); message(x, 500, lang(null, x.header("Accept-Language")), "down"); }
    }
  }

  void health(Exchange x) throws IOException { send(x, 200, "text/plain; charset=utf-8", "ok"); }

  void notFound(Exchange x) throws IOException { send(x, 404, "text/plain; charset=utf-8", "Not found"); }

  /** Steps that check a secret count against the per-address attempt limit first. */
  Page limited(Page step) { return x -> limited(x, () -> step.serve(x)); }

  private interface Step { void run() throws Exception; }

  /** Runs a step that checks a secret, unless this address used up its attempts of the minute (answer 429). */
  private void limited(Exchange x, Step step) throws Exception {
    if (!allow(address(x))) {
      Flow f = flow(x);
      String lang = f == null ? lang(null, x.header("Accept-Language")) : f.lang;
      html(x, 429, Pages.message(lang, Text.t(lang, "slow.title"), Text.t(lang, "slow.body")));
      return;
    }
    step.run();
  }

  // ---- steps -----------------------------------------------------------------------------------------------------------------

  /**
   * Opens a sign-in: refuses a state of the wrong shape, starts a flow that ends by itself, and sets the flow cookie and, once per browser, the
   * device cookie.
   */
  void start(Exchange x) throws Exception {
    Map<String, String> q = form(x.rawQuery());
    String state = q.get("state");
    if (state == null || !STATE.matcher(state).matches()) {
      message(x, 400, lang(q.get("lang"), x.header("Accept-Language")), "link");
      return;
    }
    String lang = lang(q.get("lang"), x.header("Accept-Language"));
    Flow f = new Flow(token(), state, token(), lang, clock.instant().plus(FLOW_TTL));
    keep(f);
    x.response().addHeader("Set-Cookie", COOKIE + "=" + f.id + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600");
    if (deviceId(x) == null) x.response().addHeader("Set-Cookie", DEVICE_COOKIE + "=" + token() + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=157680000");
    html(x, 200, Pages.signIn(f.lang, f.state, f.csrf, "", null, true));
  }

  /**
   * PIN is the choice lit first. A PIN is digits only, so anything else typed under it is a password: the one-time password of a first
   * sign-in, for example. It is checked as a password in the ordinary way; nothing is tried twice.
   */
  static CredentialStore.Method method(String chosen, String secret) {
    return "PIN".equals(chosen) && secret.matches("[0-9]*") ? CredentialStore.Method.PIN : CredentialStore.Method.PASSWORD;
  }

  /**
   * Checks staff ID and secret. A granted sign-in goes back to the issuer; a person who must still set a password or PIN gets that page first. Every
   * refusal shows the same words, except for the right one-time password after its end: only its holder can get that answer.
   */
  void signIn(Exchange x) throws Exception {
    Map<String, String> p = body(x);
    Flow f = checked(x, p, Stage.START);
    if (f == null) return;
    String typed = p.getOrDefault("staff_id", "");
    String secret = p.getOrDefault("secret", "");
    var method = method(p.get("method"), secret);
    // V431: a blocked device is refused before any secret is checked, with the same words as any refusal; audited.
    if (store.deviceBlocked(config.cell(), deviceHash(x))) {
      store.auditBlockedDevice(config.cell(), typed, clock.instant());
      event(x, null, typed, false);
      html(x, 401, Pages.signIn(f.lang, f.state, f.csrf, typed, Text.t(f.lang, "refused"), method == CredentialStore.Method.PIN));
      return;
    }
    var r = store.signIn(config.cell(), typed, method, secret.toCharArray(), true, deviceHash(x), clock.instant());
    switch (r.outcome()) {
      case GRANTED -> finish(x, f, r.staffId(), r.userRef());
      case MUST_SET_PASSWORD_AND_PIN -> { f.stage = Stage.FIRST; f.staffId = r.staffId(); f.userRef = r.userRef();
        html(x, 200, Pages.first(f.lang, f.csrf, pinLength(), Map.of())); }
      case MUST_SET_PIN -> { f.stage = Stage.PIN; f.staffId = r.staffId(); f.userRef = r.userRef();
        html(x, 200, Pages.newPin(f.lang, f.csrf, pinLength(), Map.of())); }
      case BUSY -> html(x, 429, Pages.signIn(f.lang, f.state, f.csrf, typed, Text.t(f.lang, "busy"), method == CredentialStore.Method.PIN));
      case ONE_TIME_PASSWORD_ENDED -> { event(x, null, typed, false);
        html(x, 401, Pages.signIn(f.lang, f.state, f.csrf, typed, Text.t(f.lang, "ONE_TIME_PASSWORD_ENDED"), method == CredentialStore.Method.PIN)); }
      default -> { event(x, null, typed, false);
        html(x, 401, Pages.signIn(f.lang, f.state, f.csrf, typed, Text.t(f.lang, "refused"), method == CredentialStore.Method.PIN)); }
    }
  }

  /** First sign-in: the person sets their own password and PIN. The sign-in is finished only when the store has accepted both. */
  void setFirst(Exchange x) throws Exception {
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
      if (r == CredentialStore.SetResult.NOT_EXPECTED) { forbidden(x, p); return; }
      errors.put(field(r), Text.t(f.lang, r.name()).replace("{n}", String.valueOf(pinLength())));
    }
    html(x, 422, Pages.first(f.lang, f.csrf, pinLength(), errors));
  }

  /** After a PIN reset: the person confirms with their password and sets a new PIN, then the sign-in is finished. */
  void setPin(Exchange x) throws Exception {
    Map<String, String> p = body(x);
    Flow f = checked(x, p, Stage.PIN);
    if (f == null) return;
    Map<String, String> errors = new HashMap<>();
    String pin = p.getOrDefault("new_pin", "");
    if (!pin.equals(p.getOrDefault("new_pin2", ""))) errors.put("new_pin2", Text.t(f.lang, "pin.mismatch"));
    if (errors.isEmpty()) {
      var r = store.setPinAfterReset(config.cell(), f.staffId, p.getOrDefault("current", "").toCharArray(), pin.toCharArray(), clock.instant());
      if (r == CredentialStore.SetResult.OK) { finish(x, f, f.staffId, f.userRef); return; }
      if (r == CredentialStore.SetResult.NOT_EXPECTED) { forbidden(x, p); return; }
      errors.put(field(r), Text.t(f.lang, r.name()).replace("{n}", String.valueOf(pinLength())));
    }
    html(x, 422, Pages.newPin(f.lang, f.csrf, pinLength(), errors));
  }

  /** Change PIN, reached from My profile. A flow of its own: it signs nobody in and issues no code. */
  void changePinForm(Exchange x) throws Exception {
    String lang = lang(form(x.rawQuery()).get("lang"), x.header("Accept-Language"));
    Flow f = new Flow(token(), "", token(), lang, clock.instant().plus(FLOW_TTL));
    f.stage = Stage.CHANGE;
    keep(f);
    x.response().addHeader("Set-Cookie", COOKIE + "=" + f.id + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600");
    html(x, 200, Pages.changePin(f.lang, f.csrf, pinLength(), "", Map.of()));
  }

  /** Changes the person's own PIN from the sign-in page. It asks for their password and signs nobody in. */
  void changePin(Exchange x) throws Exception {
    Map<String, String> p = body(x);
    Flow f = checked(x, p, Stage.CHANGE);
    if (f == null) return;
    String typed = p.getOrDefault("staff_id", ""), pin = p.getOrDefault("new_pin", "");
    Map<String, String> errors = new HashMap<>();
    if (!pin.equals(p.getOrDefault("new_pin2", ""))) errors.put("new_pin2", Text.t(f.lang, "pin.mismatch"));
    int status = 422;
    if (errors.isEmpty()) {
      var r = store.changePin(config.cell(), typed, p.getOrDefault("current", "").toCharArray(), pin.toCharArray(), deviceHash(x), clock.instant());
      switch (r) {
        case OK -> { flows.remove(f.id); html(x, 200, Pages.done(f.lang, Text.t(f.lang, "change.done.title"), Text.t(f.lang, "change.done.body"))); return; }
        case WRONG_CURRENT_SECRET -> { status = 401; errors.put("current", Text.t(f.lang, "change.refused")); }
        case BUSY -> { status = 429; errors.put("current", Text.t(f.lang, "busy")); }
        case NOT_EXPECTED -> errors.put("current", Text.t(f.lang, "change.not_expected"));
        default -> errors.put(field(r), Text.t(f.lang, r.name()).replace("{n}", String.valueOf(pinLength())));
      }
    }
    html(x, status, Pages.changePin(f.lang, f.csrf, pinLength(), typed, errors));
  }

  // ---- account recovery (drawing 22, G-S02) ----------------------------------------------------------------------------------
  // Step 1 takes the staff ID and how the person will confirm; it answers the same whether or not the ID exists. Step 2 takes the
  // one-time code a supervisor or the IT desk issued and the new PIN or password. No second factor: sign-in stays ID plus PIN or password.

  /** Who may give a recovery code in this hospital: the supervisor, the IT desk, both or nobody (settings). */
  private java.util.List<String> recoveryMethods() throws Exception {
    var rs = store.recoverySettings(config.cell());
    var methods = new java.util.ArrayList<String>(2);
    if (rs.supervisorIssues()) methods.add(CredentialStore.RecoveryIssuer.SUPERVISOR.name());
    if (rs.itDeskIssues()) methods.add(CredentialStore.RecoveryIssuer.IT_DESK.name());
    return methods;
  }

  void recoverForm(Exchange x) throws Exception {
    String lang = lang(form(x.rawQuery()).get("lang"), x.header("Accept-Language"));
    Flow f = new Flow(token(), "", token(), lang, clock.instant().plus(FLOW_TTL));
    f.stage = Stage.RECOVER_ID;
    keep(f);
    x.response().addHeader("Set-Cookie", COOKIE + "=" + f.id + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600");
    html(x, 200, Pages.recoverStart(f.lang, f.csrf, recoveryMethods(), "", "", null));
  }

  /** Takes the staff ID and the way of recovery, and always goes on to the code page, so the answer does not tell whether the ID exists. */
  void recoverStart(Exchange x) throws Exception {
    Map<String, String> p = body(x);
    Flow f = checked(x, p, Stage.RECOVER_ID);
    if (f == null) return;
    String typed = p.getOrDefault("staff_id", "").strip(), how = p.getOrDefault("how", "");
    var methods = recoveryMethods();
    if (typed.isEmpty() || !methods.contains(how)) {
      html(x, 422, Pages.recoverStart(f.lang, f.csrf, methods, typed, how, Text.t(f.lang, "recover.fill")));
      return;
    }
    f.staffId = typed;
    f.method = how;
    f.stage = Stage.RECOVER_CODE;
    html(x, 200, Pages.recoverCode(f.lang, f.csrf, pinLength(), store.recoverySettings(config.cell()).codeMinutes(), Map.of()));
  }

  /** Checks the recovery code and sets the new secret in one step of the store. It does not sign the person in: they sign in again with the new secret. */
  void recoverCode(Exchange x) throws Exception {
    Map<String, String> p = body(x);
    Flow f = checked(x, p, Stage.RECOVER_CODE);
    if (f == null) return;
    String code = p.getOrDefault("code", ""), first = p.getOrDefault("new_secret", ""), second = p.getOrDefault("new_secret2", "");
    Map<String, String> errors = new HashMap<>();
    if (code.isBlank()) errors.put("code", Text.t(f.lang, "recover.fill"));
    if (first.isEmpty()) errors.put("new_secret", Text.t(f.lang, "recover.fill"));
    else if (!first.equals(second)) errors.put("new_secret2", Text.t(f.lang, "recover.mismatch"));
    int status = 422;
    if (errors.isEmpty()) {
      var r = store.recover(config.cell(), f.staffId, code, first.toCharArray(), clock.instant());
      String n = String.valueOf(pinLength());
      switch (r) {
        case OK -> {
          flows.remove(f.id);
          x.response().addHeader("Set-Cookie", COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
          html(x, 200, Pages.recoverDone(f.lang));
          return;
        }
        case REFUSED -> { status = 401; errors.put("code", Text.t(f.lang, "recover.refused")); }
        case ACCOUNT_LOCKED -> { status = 403; errors.put("code", Text.t(f.lang, "recover.locked")); }
        case PASSWORD_TOO_SHORT -> errors.put("new_secret", Text.t(f.lang, "recover.short").replace("{n}", n));
        default -> errors.put("new_secret", Text.t(f.lang, r.name()).replace("{n}", n));
      }
    }
    html(x, status, Pages.recoverCode(f.lang, f.csrf, pinLength(), store.recoverySettings(config.cell()).codeMinutes(), errors));
  }

  /**
   * A supervisor or the IT desk gets a recovery code for a person (contracts/openapi/medicuria-staff-signin-v1.yaml). Only the web server calls
   * it, with its back-channel secret, after it has checked that the signed-in person may issue codes; it names that person as issued_by.
   * The code is in the answer once and is stored only as a hash.
   */
  void issueRecoveryCode(Exchange x) throws Exception {
    if (config.unlockSecret().isEmpty()) { notFound(x); return; }
    if (!unlockCaller(x)) { send(x, 401, "application/json", "{\"error\":\"unauthorized\"}"); return; }
    Map<String, String> p = body(x);
    String ref = p.getOrDefault("user_ref", ""), by = p.getOrDefault("issued_by", ""), reason = p.getOrDefault("reason", "").strip();
    CredentialStore.RecoveryIssuer kind;
    try { kind = CredentialStore.RecoveryIssuer.valueOf(p.getOrDefault("kind", "")); }
    catch (IllegalArgumentException e) { send(x, 400, "application/json", "{\"error\":\"invalid_request\"}"); return; }
    if (!USER_REF.matcher(ref).matches() || !USER_REF.matcher(by).matches() || reason.length() < 5 || reason.length() > 300) {
      send(x, 400, "application/json", "{\"error\":\"invalid_request\"}");
      return;
    }
    try {
      var issued = store.issueRecoveryCode(config.cell(), UUID.fromString(ref), kind, UUID.fromString(by), reason, clock.instant());
      send(x, 200, "application/json", "{\"code\":\"" + issued.code() + "\",\"expiresAt\":\"" + issued.expiresAt() + "\"}");
    } catch (IllegalArgumentException e) {
      send(x, 404, "application/json", "{\"error\":\"unknown_account\"}");
    } catch (IllegalStateException e) {
      send(x, 403, "application/json", "{\"error\":\"refused\"}");
    }
  }

  /** The issuer exchanges the one-time code for the person. The code is removed before it is checked, so it works once only, and it has a short life. */
  void redeem(Exchange x) throws Exception {
    String auth = x.header("Authorization");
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

  /**
   * Screen unlock over the back channel (contracts/openapi/medicuria-staff-signin-v1.yaml). Only the web server calls it, with its
   * unlock secret, for the user_ref of the session it has verified. The answer is ok, refused, or refused with signOut: never why.
   */
  void unlock(Exchange x) throws Exception {
    if (config.unlockSecret().isEmpty()) { notFound(x); return; }
    if (!unlockCaller(x)) { send(x, 401, "application/json", "{\"error\":\"unauthorized\"}"); return; }
    Map<String, String> p = body(x);
    String ref = p.getOrDefault("user_ref", "");
    String pin = p.getOrDefault("pin", "");
    String session = p.get("session_id");
    if (!USER_REF.matcher(ref).matches() || session != null && !SessionController.SESSION.matcher(session).matches()) {
      send(x, 400, "application/json", "{\"error\":\"invalid_request\"}");
      return;
    }
    if (!unlockAttempts.allow("unlock:" + ref.toLowerCase(), clock.instant())) { send(x, 403, "application/json", "{\"result\":\"refused\",\"signOut\":false}"); return; }
    var outcome = store.unlockScreen(config.cell(), UUID.fromString(ref), pin.toCharArray(), session, clock.instant());
    switch (outcome) {
      case OK -> send(x, 200, "application/json", "{\"result\":\"ok\"}");
      case SIGN_OUT -> send(x, 403, "application/json", "{\"result\":\"refused\",\"signOut\":true}");
      default -> send(x, 403, "application/json", "{\"result\":\"refused\",\"signOut\":false}");
    }
  }

  /** Proof lifetime of a PIN step-up (contract /internal/step-up); a protocol constant, the action follows within the same request. */
  static final long STEP_UP_SECONDS = 120;
  private static final Pattern REQUEST_HASH = Pattern.compile("^[0-9a-f]{64}$");
  /** The second person who watches a controlled dose: named by the staff ID they type beside the nurse, not by the session. */
  private static final String WITNESS = "MEDICATION_WITNESS";
  /** The second person when the pharmacy hands over a controlled medicine; also named by the typed staff ID, and their job is checked (WitnessJobs). */
  private static final String PHARMACY_WITNESS = "PHARMACY_WITNESS";
  private static final java.util.Set<String> STEP_UP_PURPOSES = java.util.Set.of("EMERGENCY_ACCESS", WITNESS, PHARMACY_WITNESS);
  /** Names of the derived signing keys. clinical-core and pharmacy-core each hold only their own witness key, so they can sign no other kind of proof. */
  static final String STEP_UP_KEY = "medicuria-pin-step-up-v1", WITNESS_KEY = "medicuria-medication-witness-v1", PHARMACY_WITNESS_KEY = "medicuria-pharmacy-witness-v1";
  /** Whose job allows them to witness at the pharmacy. Until it is given, nobody's job can be read and the check answers unavailable. */
  private volatile WitnessJobs witnessJobs;
  SignInServer withWitnessJobs(WitnessJobs jobs) { this.witnessJobs = jobs; return this; }

  /**
   * PIN step-up over the back channel (contracts/openapi/medicuria-staff-signin-v1.yaml /internal/step-up). Only the web server calls
   * it, with its unlock secret, for the user_ref of the session it has verified. Same failure counter as the screen lock;
   * audited in CredentialStore. On success returns a proof bound to the person, purpose and request hash, valid STEP_UP_SECONDS.
   * MEDICATION_WITNESS and PHARMACY_WITNESS name the person by a typed staff_id instead; an unknown one is refused exactly like a wrong PIN.
   * For MEDICATION_WITNESS the proof also says whether the person's approved job may witness doses (nonce with "JOB-" before it); clinical-core decides what that allows.
   * A dose witness needs access to the hospital now, whatever their job.
   * PHARMACY_WITNESS also needs a clinical job: said only after the right PIN, so it tells nobody else what a person's job is.
   */
  void stepUp(Exchange x) throws Exception {
    if (config.unlockSecret().isEmpty()) { notFound(x); return; }
    if (!unlockCaller(x)) { send(x, 401, "application/json", "{\"error\":\"unauthorized\"}"); return; }
    Map<String, String> p = body(x);
    String ref = p.getOrDefault("user_ref", "");
    String pin = p.getOrDefault("pin", "");
    String purpose = p.getOrDefault("purpose", "");
    String hash = p.getOrDefault("request_hash", "");
    boolean pharmacy = PHARMACY_WITNESS.equals(purpose), witness = pharmacy || WITNESS.equals(purpose), unknown = false;
    if (witness) {
      if (!ref.isEmpty() || p.getOrDefault("staff_id", "").isBlank()) { send(x, 400, "application/json", "{\"error\":\"invalid_request\"}"); return; }
      var account = store.userRefOf(config.cell(), p.get("staff_id"));
      unknown = account.isEmpty();
      ref = account.orElseGet(UUID::randomUUID).toString();   // a reference nobody has: the same PIN work is done, then it is refused
    }
    if (!USER_REF.matcher(ref).matches() || !STEP_UP_PURPOSES.contains(purpose) || !REQUEST_HASH.matcher(hash).matches()) {
      send(x, 400, "application/json", "{\"error\":\"invalid_request\"}"); return;
    }
    if (!unlockAttempts.allow("unlock:" + ref.toLowerCase(), clock.instant())) { send(x, 403, "application/json", "{\"result\":\"refused\",\"signOut\":false}"); return; }
    Instant now = clock.instant();
    var outcome = store.stepUpPin(config.cell(), UUID.fromString(ref), pin.toCharArray(), purpose, now);
    switch (outcome) {
      case OK -> {
        if (pharmacy) {
          boolean may;
          try {
            WitnessJobs jobs = witnessJobs;
            if (jobs == null) throw new IllegalStateException("not_configured");
            may = jobs.mayWitness(UUID.fromString(ref));
          } catch (Exception e) {
            System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "the job of a pharmacy witness could not be read (" + e.getClass().getSimpleName() + ")");
            send(x, 503, "application/json", "{\"error\":\"unavailable\"}"); return;
          }
          if (!may) { send(x, 403, "application/json", "{\"result\":\"refused\",\"signOut\":false,\"reason\":\"not_registered\"}"); return; }
        } else if (witness) {   // a dose: any person who has access now; their register entry or their job is judged by clinical-core
          boolean here;
          try {
            WitnessJobs jobs = witnessJobs;
            here = jobs == null || jobs.mayActNow(UUID.fromString(ref));
          } catch (Exception e) {   // not known is not a yes: the witness confirms from their own sign-in, or the nurse tries again
            System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "the access of a dose witness could not be read (" + e.getClass().getSimpleName() + ")");
            send(x, 503, "application/json", "{\"error\":\"unavailable\"}"); return;
          }
          if (!here) { send(x, 403, "application/json", "{\"result\":\"refused\",\"signOut\":false,\"reason\":\"not_registered\"}"); return; }
        }
        long exp = now.getEpochSecond() + STEP_UP_SECONDS;
        byte[] n = new byte[16]; random.nextBytes(n);
        String payload = "v1|" + ref.toLowerCase() + "|" + purpose + "|" + hash + "|" + exp + "|" + (WITNESS.equals(purpose) && witnessesDosesByJob(ref) ? "JOB-" : "") + Base64.getUrlEncoder().withoutPadding().encodeToString(n);
        send(x, 200, "application/json", "{\"result\":\"ok\",\"proof\":\"" + stepUpProof(config.unlockSecret(), pharmacy ? PHARMACY_WITNESS_KEY : witness ? WITNESS_KEY : STEP_UP_KEY, payload) + "\""
            + (witness ? ",\"user_ref\":\"" + ref.toLowerCase() + "\"" : "") + ",\"expiresAt\":" + exp + "}");
      }
      case SIGN_OUT -> send(x, 403, "application/json", "{\"result\":\"refused\",\"signOut\":" + !unknown + "}");
      default -> send(x, 403, "application/json", "{\"result\":\"refused\",\"signOut\":false}");
    }
  }

  /** A job that cannot be read is never taken for a yes: the proof then says nothing about it and the professional register decides alone. */
  private boolean witnessesDosesByJob(String ref) {
    WitnessJobs jobs = witnessJobs;
    if (jobs == null) return false;
    try { return jobs.mayWitnessDose(UUID.fromString(ref)); }
    catch (Exception e) {
      System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "the job of a dose witness could not be read (" + e.getClass().getSimpleName() + ")");
      return false;
    }
  }

  static String stepUpProof(String secret, String payload) throws Exception { return stepUpProof(secret, STEP_UP_KEY, payload); }
  /** base64url(payload) "." base64url(HMAC-SHA256(HMAC-SHA256(secret, label), payload)). */
  static String stepUpProof(String secret, String label, String payload) throws Exception {
    var b64 = Base64.getUrlEncoder().withoutPadding();
    byte[] key = hmac(secret.getBytes(StandardCharsets.UTF_8), label.getBytes(StandardCharsets.UTF_8));
    byte[] body = payload.getBytes(StandardCharsets.UTF_8);
    return b64.encodeToString(body) + "." + b64.encodeToString(hmac(key, body));
  }
  private static byte[] hmac(byte[] key, byte[] data) throws Exception {
    var mac = javax.crypto.Mac.getInstance("HmacSHA256");
    mac.init(new javax.crypto.spec.SecretKeySpec(key, "HmacSHA256"));
    return mac.doFinal(data);
  }

  /** The two hospital settings the lock screen needs: wrong PINs before sign-out, and idle minutes before the screen locks itself. */
  void screenLockSettings(Exchange x) throws Exception {
    if (config.unlockSecret().isEmpty()) { notFound(x); return; }
    if (!unlockCaller(x)) { send(x, 401, "application/json", "{\"error\":\"unauthorized\"}"); return; }
    var s = store.settings(config.cell());
    send(x, 200, "application/json", "{\"unlockTries\":" + s.screenUnlockTries() + ",\"idleMinutes\":" + s.idleLockMinutes()
        + ",\"emergencyAccessPinRecheck\":" + store.emergencyAccessPinRecheck(config.cell()) + "}");
  }

  /**
   * GET /internal/sessions-valid-after?user_ref=... (contracts/openapi/medicuria-staff-signin-v1.yaml). The web server asks on each
   * session check; a session issued before validAfter is refused, so an account recovery signs out the person's other sessions.
   * validAfter is null when the person never recovered or has no sign-in account here. Same back-channel secret as the screen lock.
   */
  void sessionsValidAfter(Exchange x) throws Exception {
    if (config.unlockSecret().isEmpty()) { notFound(x); return; }
    if (!unlockCaller(x)) { send(x, 401, "application/json", "{\"error\":\"unauthorized\"}"); return; }
    String ref = form(x.rawQuery()).getOrDefault("user_ref", "");
    if (!USER_REF.matcher(ref).matches()) { send(x, 400, "application/json", "{\"error\":\"invalid_request\"}"); return; }
    var after = store.sessionsValidAfter(config.cell(), UUID.fromString(ref));
    send(x, 200, "application/json", "{\"validAfter\":" + after.map(t -> String.valueOf(t.toEpochMilli())).orElse("null") + "}");
  }

  private boolean unlockCaller(Exchange x) {
    String auth = x.header("Authorization");
    return auth != null && auth.startsWith("Bearer ")
        && MessageDigest.isEqual(auth.substring(7).getBytes(StandardCharsets.UTF_8), config.unlockSecret().getBytes(StandardCharsets.UTF_8));
  }

  // ---- helpers ---------------------------------------------------------------------------------------------------------------

  /** V430: one sign-in attempt in the person's history. Never blocks or changes the sign-in answer. */
  private void event(Exchange x, UUID userRef, String typedStaffId, boolean succeeded) {
    try {
      String addr = address(x);
      if (addr != null && !addr.matches("[0-9A-Fa-f:.]{2,45}")) addr = null;
      store.recordSignInEvent(config.cell(), userRef, typedStaffId, succeeded, CredentialStore.deviceLabel(x.header("User-Agent")), addr, deviceHash(x), clock.instant());
    } catch (Exception e) {
      System.err.println("staff-signin: sign-in event not recorded: " + e.getClass().getSimpleName());
    }
  }

  /**
   * GET /internal/sign-ins?user_ref=... (contracts/openapi/medicuria-staff-signin-v1.yaml, V430). The person's own staff ID and last 30 sign-in attempts.
   * Only the web server calls it, with its back-channel secret, for the user_ref of the session it has verified: self only.
   */
  void signIns(Exchange x) throws Exception {
    if (config.unlockSecret().isEmpty()) { notFound(x); return; }
    if (!unlockCaller(x)) { send(x, 401, "application/json", "{\"error\":\"unauthorized\"}"); return; }
    String ref = form(x.rawQuery()).getOrDefault("user_ref", "");
    if (!USER_REF.matcher(ref).matches()) { send(x, 400, "application/json", "{\"error\":\"invalid_request\"}"); return; }
    // The staff ID the person signs in with, for a profile whose staff file is not linked yet. Letters, digits and dashes only.
    String own = store.staffIdOf(config.cell(), UUID.fromString(ref)).filter(StaffId::isValid).orElse(null);
    StringBuilder b = new StringBuilder("{\"staffId\":").append(own == null ? "null" : "\"" + own + "\"").append(",\"items\":[");
    boolean first = true;
    for (var e : store.signInEvents(config.cell(), UUID.fromString(ref))) {
      if (!first) b.append(',');
      first = false;
      b.append("{\"at\":\"").append(e.at()).append("\",\"succeeded\":").append(e.succeeded())
       .append(",\"device\":\"").append(e.device().replace("\\", "").replace("\"", "")).append('"')
       .append(",\"address\":").append(e.address() == null ? "null" : "\"" + e.address() + "\"").append('}');
    }
    send(x, 200, "application/json", b.append("]}").toString());
  }

  /** Ends a successful sign-in: the flow is closed and a one-time code goes to the return address of the configuration, never to one from the request. */
  private void finish(Exchange x, Flow f, String staffId, UUID userRef) throws IOException {
    event(x, userRef, staffId, true);
    flows.remove(f.id);
    String code = token();
    codes.put(code, new Code(staffId, userRef, clock.instant().plus(CODE_TTL)));
    x.response().addHeader("Set-Cookie", COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
    x.response().setHeader("Location", config.returnUrl() + "?code=" + code + "&state=" + f.state);
    send(x, 303, "text/plain; charset=utf-8", "");
  }

  /** The flow for this browser, at the expected step, with the form's token; otherwise answers 403 and returns null. */
  private Flow checked(Exchange x, Map<String, String> p, Stage stage) throws IOException {
    Flow f = flow(x);
    String csrf = p.get("csrf");
    if (f == null || f.stage != stage || csrf == null || !MessageDigest.isEqual(csrf.getBytes(StandardCharsets.UTF_8), f.csrf.getBytes(StandardCharsets.UTF_8))) {
      forbidden(x, p);
      return null;
    }
    return f;
  }

  /** Pages post to absolute paths; they are moved under basePath here so the browser reaches this service behind the edge. */
  private void html(Exchange x, int status, String page) throws IOException {
    send(x, status, "text/html; charset=utf-8", page.replaceAll(" action=\"/(?!login)", java.util.regex.Matcher.quoteReplacement(" action=\"" + config.basePath() + "/")).replace(" href=\"/recover", " href=\"" + config.basePath() + "/recover"));
  }

  /** The page was open too long (or its form code is not ours): said in the language of the page, with the way to start again. */
  private void forbidden(Exchange x, Map<String, String> p) throws IOException { message(x, 403, lang(p.get("lang"), x.header("Accept-Language")), "expired"); }

  private void message(Exchange x, int status, String lang, String key) throws IOException {
    html(x, status, Pages.message(lang, Text.t(lang, key + ".title"), Text.t(lang, key + ".body")));
  }

  /** The flow this browser started, or null when there is none or it has run out. */
  private Flow flow(Exchange x) {
    String cookies = x.header("Cookie");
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

  /** The device id cookie (V431), or null when absent or not of our shape. */
  private static String deviceId(Exchange x) {
    String cookies = x.header("Cookie");
    if (cookies == null) return null;
    for (String part : cookies.split(";")) {
      String c = part.strip();
      if (c.startsWith(DEVICE_COOKIE + "=")) { String v = c.substring(DEVICE_COOKIE.length() + 1); return v.matches("[A-Za-z0-9_-]{43}") ? v : null; }
    }
    return null;
  }
  /** The device cookie is stored and compared as a hash only. */
  static String deviceHash(Exchange x) {
    String id = deviceId(x);
    if (id == null) return null;
    try { return java.util.HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(id.getBytes(StandardCharsets.UTF_8))); }
    catch (java.security.NoSuchAlgorithmException e) { throw new IllegalStateException(e); }
  }

  private boolean allow(String address) {
    Instant now = clock.instant();
    followTries(now);
    return attempts.allow(address, now);
  }
  private volatile Instant triesRead = Instant.EPOCH;
  /** The hospital's own number of tries a minute (V445), read at most every 15 seconds. When it cannot be read, the number in use stays. */
  private void followTries(Instant now) {
    if (Duration.between(triesRead, now).abs().toSeconds() < 15) return;
    triesRead = now;
    try {
      Integer chosen = new AdminSettingsStore(store.connections()).triesPerMinute(cell());
      attempts.setPerMinute(chosen == null ? config.attemptsPerMinute() : Math.max(chosen, AdminSettingsStore.LEAST_TRIES));
    } catch (Exception e) { /* the number in use stays */ }
  }

  /** The caller's address for the attempt limit. Behind the hospital's proxy only the last entry counts, because the proxy itself wrote it. */
  private String address(Exchange x) {
    if (config.trustForwarded()) {
      String fwd = x.header("X-Forwarded-For");
      if (fwd != null && !fwd.isBlank()) { String[] hops = fwd.split(","); return hops[hops.length - 1].strip(); }
    }
    return x.request().getRemoteAddr();
  }

  /** Most sign-ins under way at one time, far above a whole hospital at once; then the oldest page gives way, so nobody new is refused. */
  private static final int MOST_FLOWS = 20_000;
  /** Keeps a flow in memory. When the table is full the oldest flow gives way, so memory stays bounded. */
  private void keep(Flow f) {
    while (flows.size() >= MOST_FLOWS) {
      var oldest = flows.values().stream().min(java.util.Comparator.comparing(v -> v.expires));
      if (oldest.isEmpty()) break;
      flows.remove(oldest.get().id);
    }
    flows.put(f.id, f);
  }

  /** Forgets flows and codes that have run out. */
  private void sweep() {
    Instant now = clock.instant();
    flows.values().removeIf(f -> now.isAfter(f.expires));
    codes.values().removeIf(c -> now.isAfter(c.expires()));
  }

  private int pinLength() throws Exception { return store.settings(config.cell()).pinLength(); }

  private static String field(CredentialStore.SetResult r) {
    return switch (r) {
      case WRONG_CURRENT_SECRET, ONE_TIME_PASSWORD_ENDED -> "current";
      case PASSWORD_TOO_SHORT, PASSWORD_TOO_COMMON -> "new_password";
      default -> "new_pin";
    };
  }

  /** The language the person asked for, else the hospital's own (its profile), else the browser's. */
  private static String lang(String asked, String accept) { return lang(asked, HospitalIdentity.current().language(), accept); }
  static String lang(String asked, String hospital, String accept) {
    if ("fr".equals(asked) || "en".equals(asked)) return asked;
    if (hospital != null) return hospital;
    return accept != null && accept.toLowerCase().startsWith("fr") ? "fr" : "en";
  }

  private String token() {
    byte[] b = new byte[32];
    random.nextBytes(b);
    return Base64.getUrlEncoder().withoutPadding().encodeToString(b);
  }

  private static Map<String, String> body(Exchange x) throws IOException {
    return form(new String(x.request().getInputStream().readNBytes(8192), StandardCharsets.UTF_8));
  }

  /** Reads a form or query. When a name comes twice the first value counts. */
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
    // The one script the pages carry (Pages.SCRIPT) is allowed by its hash; no other script, inline or from a file, can run.
    return "default-src 'none'; script-src '" + SCRIPT_HASH + "'; style-src 'unsafe-inline'; img-src data:; form-action 'self' " + config.returnOrigin() + "; base-uri 'none'; frame-ancestors 'none'";
  }

  /** The one place that writes a response, so every page carries the no-store and content-policy headers. */
  private void send(Exchange x, int status, String type, String body) throws IOException {
    byte[] b = body.getBytes(StandardCharsets.UTF_8);
    HttpServletResponse h = x.response();
    h.setStatus(status);
    h.setHeader("Content-Type", type);
    h.setHeader("Cache-Control", "no-store");
    h.setHeader("X-Content-Type-Options", "nosniff");
    h.setHeader("Referrer-Policy", "no-referrer");
    h.setHeader("Content-Security-Policy", policy);
    h.setContentLength(b.length);
    if (b.length > 0) h.getOutputStream().write(b);
    h.flushBuffer();
  }
}
