package org.medicuria.signin;

import jakarta.servlet.http.HttpServletRequest;
import java.time.DateTimeException;
import java.time.Instant;
import java.util.UUID;
import java.util.regex.Pattern;
import org.springframework.http.CacheControl;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PostMapping;

/**
 * The length of a sign-in (V438, contracts/openapi/medicuria-staff-signin-v1.yaml). Sessions are short and the sign-in issuer renews them
 * while the person works; before each renewal it asks here whether the account may go on. The web server reports a sign-out here, so that
 * session is never renewed again. Two callers, each with its own secret; neither can do the other's work.
 */
@Controller
class SessionController {
  private static final Pattern REF = Pattern.compile("[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}");
  static final Pattern SESSION = Pattern.compile("[A-Za-z0-9_-]{16,64}");
  private final SignInServer server;

  SessionController(SignInServer server) { this.server = server; }

  /** For the issuer only. allowed false says no more than that; an answer other than 200 means "not known now" and nothing is renewed. */
  @PostMapping("/internal/session-check")
  ResponseEntity<String> check(HttpServletRequest q) {
    if (!server.issuerCaller(q.getHeader("Authorization"))) return answer(401, "{\"error\":\"unauthorized\"}");
    String ref = q.getParameter("user_ref"), session = q.getParameter("session_id");
    Instant signedIn = instant(q.getParameter("signed_in_at"));
    if (!valid(ref, session) || signedIn == null) return answer(400, "{\"error\":\"invalid_request\"}");
    try {
      var s = server.store().sessionCheck(server.cell(), UUID.fromString(ref), session, signedIn, Instant.now());
      return answer(200, "{\"allowed\":" + s.allowed() + ",\"known\":" + s.known() + ",\"maxHours\":" + s.maxHours() + ",\"idleMinutes\":" + s.idleMinutes() + "}");
    } catch (Exception e) { return unavailable("session check", e); }
  }

  /**
   * For the issuer only: a job account was opened with one click, without the sign-in pages. It is written to the sign-in audit like any other
   * sign-in, so the activity log shows it. Repeating it changes nothing. With opened_account, opened_by and opening_id in place of
   * user_ref a reviewer opened it from their own sign-in: the record then stands under the reviewer, and the answer says so with opened_by, for the
   * issuer opens no job without that word. The account has a name of its own so that an older service refuses the form and writes no wrong record.
   */
  @PostMapping("/internal/session-start")
  ResponseEntity<String> start(HttpServletRequest q) {
    if (!server.issuerCaller(q.getHeader("Authorization"))) return answer(401, "{\"error\":\"unauthorized\"}");
    String by = q.getParameter("opened_by"), opening = q.getParameter("opening_id"), account = q.getParameter("opened_account");
    String ref = by == null ? q.getParameter("user_ref") : account, session = q.getParameter("session_id");
    if (!valid(ref, session) || by == null && (opening != null || account != null) || by != null && (!valid(by, opening) || q.getParameter("user_ref") != null)) return answer(400, "{\"error\":\"invalid_request\"}");
    try {
      server.store().oneClickSignIn(server.cell(), UUID.fromString(ref), session, by == null ? null : UUID.fromString(by), opening, Instant.now());
      return answer(200, by == null ? "{\"recorded\":true}" : "{\"recorded\":true,\"opened_by\":true}");
    } catch (Exception e) { return unavailable("one-click sign-in record", e); }
  }

  /**
   * For the web server only: the same decision about a running session, so it stops using one that was ended elsewhere without waiting for the
   * next renewal. A session with a locked screen (V441) is not allowed either; only the PIN frees it, while the issuer may go on renewing the held
   * token (session-check). Anything but 200 means "not known now", and the web server goes on.
   */
  @PostMapping("/internal/session-state")
  ResponseEntity<String> state(HttpServletRequest q) {
    if (!server.backChannelCaller(q.getHeader("Authorization"))) return answer(401, "{\"error\":\"unauthorized\"}");
    String ref = q.getParameter("user_ref"), session = q.getParameter("session_id");
    Instant signedIn = instant(q.getParameter("signed_in_at"));
    if (!valid(ref, session) || signedIn == null) return answer(400, "{\"error\":\"invalid_request\"}");
    try {
      UUID person = UUID.fromString(ref);
      boolean allowed = server.store().sessionCheck(server.cell(), person, session, signedIn, Instant.now()).allowed() && !server.store().sessionLocked(server.cell(), person, session);
      return answer(200, "{\"allowed\":" + allowed + "}");
    } catch (Exception e) { return unavailable("session state", e); }
  }

  /** For the web server only: the person signed out of this one session. Repeating it changes nothing. */
  @PostMapping("/internal/session-end")
  ResponseEntity<String> end(HttpServletRequest q) {
    if (!server.backChannelCaller(q.getHeader("Authorization"))) return answer(401, "{\"error\":\"unauthorized\"}");
    String ref = q.getParameter("user_ref"), session = q.getParameter("session_id");
    if (!valid(ref, session)) return answer(400, "{\"error\":\"invalid_request\"}");
    try {
      server.store().endSession(server.cell(), UUID.fromString(ref), session, Instant.now());
      return answer(200, "{\"ended\":true}");
    } catch (Exception e) { return unavailable("sign-out", e); }
  }

  /** For the web server only: the screen of this one session is locked now. /internal/unlock ends the lock with the person's own PIN. */
  @PostMapping("/internal/session-lock")
  ResponseEntity<String> lock(HttpServletRequest q) {
    if (!server.backChannelCaller(q.getHeader("Authorization"))) return answer(401, "{\"error\":\"unauthorized\"}");
    String ref = q.getParameter("user_ref"), session = q.getParameter("session_id");
    if (!valid(ref, session)) return answer(400, "{\"error\":\"invalid_request\"}");
    try {
      server.store().lockSession(server.cell(), UUID.fromString(ref), session, Instant.now());
      return answer(200, "{\"locked\":true}");
    } catch (Exception e) { return unavailable("screen lock record", e); }
  }

  private static boolean valid(String ref, String session) {
    return ref != null && REF.matcher(ref).matches() && session != null && SESSION.matcher(session).matches();
  }
  private static Instant instant(String seconds) {
    if (seconds == null || !seconds.matches("[0-9]{1,12}")) return null;
    try { return Instant.ofEpochSecond(Long.parseLong(seconds)); } catch (DateTimeException e) { return null; }
  }
  private static ResponseEntity<String> unavailable(String what, Exception e) {
    System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, what + " not possible (" + e.getClass().getSimpleName() + ")");
    return answer(503, "{\"error\":\"unavailable\"}");
  }
  private static ResponseEntity<String> answer(int status, String body) {
    return ResponseEntity.status(status).cacheControl(CacheControl.noStore()).header("Content-Type", "application/json").body(body);
  }
}
