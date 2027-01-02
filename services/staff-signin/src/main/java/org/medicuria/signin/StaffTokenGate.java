package org.medicuria.signin;

import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.nio.charset.StandardCharsets;
import java.util.function.Predicate;
import java.util.function.Supplier;
import java.util.Set;
import java.util.UUID;
import org.springframework.web.servlet.HandlerInterceptor;
import org.springframework.web.servlet.HandlerMapping;

/**
 * Staff administration (/internal/workforce/...) is done by a person, so the web server also sends that person's own service token. The person
 * and facility named in the call must be the ones the issuer signed; the web server's secret alone opens nothing here. It stands before every
 * handler of that address, chosen by the matched pattern and not by the text of the address, so a new handler or another spelling is covered too.
 */
final class StaffTokenGate implements HandlerInterceptor {
  static final String HEADER = "X-Medicuria-Staff-Token";
  /** The signed rights of the person, for the handlers. Set here only: an attribute cannot be sent by a caller. */
  static final String RIGHTS = StaffTokenGate.class.getName() + ".rights";
  private static final String GUARDED = "/internal/workforce/";
  /**
   * Addresses that no signed-in person calls. staff-names: names for the activity log, where the audit service has already decided which people the
   * reader may see, and nobody is named as acting. approved-accounts, leavings, sign-in-use and job-held: the HR service, which its handlers recognise by a secret of its own;
   * the web server's secret is refused there. audit-reviewers: the audit service, the same way with its own secret.
   */
  private static final Set<String> SERVICES = Set.of("/internal/workforce/staff-names", "/internal/workforce/approved-accounts", "/internal/workforce/leavings/{orderId}", "/internal/workforce/sign-in-use", "/internal/workforce/job-held",
      "/internal/workforce/audit-reviewers");
  private final Predicate<String> webServer;
  private final Supplier<UUID> cell;
  private final StaffTokenVerifier verifier;

  StaffTokenGate(Predicate<String> webServer, Supplier<UUID> cell, StaffTokenVerifier verifier) { this.webServer = webServer; this.cell = cell; this.verifier = verifier; }

  @Override public boolean preHandle(HttpServletRequest q, HttpServletResponse r, Object handler) throws Exception {
    String pattern = String.valueOf(q.getAttribute(HandlerMapping.BEST_MATCHING_PATTERN_ATTRIBUTE));
    if (!pattern.startsWith(GUARDED) || SERVICES.contains(pattern)) return true;
    if (!webServer.test(q.getHeader("Authorization"))) return refuse(r, 401, "unauthorized");
    if (verifier == null) return refuse(r, 503, "not_configured");
    StaffTokenVerifier.Person person;
    try { person = verifier.check(q.getHeader(HEADER), cell.get()); }
    catch (StaffTokenVerifier.KeysUnavailable e) {
      System.getLogger("medicuria.signin").log(System.Logger.Level.WARNING, "staff administration refused: the keys of the sign-in issuer cannot be read (" + e.getCause().getClass().getSimpleName() + ")");
      return refuse(r, 503, "unavailable");
    }
    if (person == null) return refuse(r, 401, "staff_token_required");
    // Before the first parameter is read: names are written with accents.
    q.setCharacterEncoding("UTF-8");
    if (!only(q, "actor_ref", person.ref()) || !only(q, "facility_id", person.facility())) return refuse(r, 403, "actor_mismatch");
    q.setAttribute(RIGHTS, person.rights());
    return true;
  }
  /** Named once, and the same: a second value could be the one a handler reads. */
  private static boolean only(HttpServletRequest q, String name, UUID expected) {
    String[] v = q.getParameterValues(name);
    return v != null && v.length == 1 && expected.toString().equalsIgnoreCase(v[0]);
  }
  private static boolean refuse(HttpServletResponse r, int status, String code) throws java.io.IOException {
    r.setStatus(status);
    r.setHeader("Cache-Control", "no-store");
    r.setContentType("application/json");
    r.getOutputStream().write(("{\"error\":\"" + code + "\"}").getBytes(StandardCharsets.UTF_8));
    return false;
  }
}
