package org.medicuria.laboratory;

import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * M11 build-dark gate (Issue #71). The laboratory module is DISABLED BY DEFAULT: every command and query refuses with {@code module_not_authorized}
 * (HTTP 503) unless BOTH {@code MEDICURIA_M11_ENABLED=true} AND a well-formed non-empty {@code MEDICURIA_M11_AUTHORIZATION_REF} are configured. The
 * reference is recorded in the hash-chained audit row of every command. The configured source is read on every call and no decision is cached, but in
 * production that source is the process environment, which cannot change while the process runs: revoking the reference closes the module only when the
 * process is restarted with the new values.
 */
public final class LabModuleGate {
 public static final String ENABLED_ENV = "MEDICURIA_M11_ENABLED";
 public static final String AUTHORIZATION_REF_ENV = "MEDICURIA_M11_AUTHORIZATION_REF";
 private static final Pattern REF = Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{5,255}$");
 private final Function<String, String> env;

 public LabModuleGate(Function<String, String> env) { this.env = Objects.requireNonNull(env); }
 public static LabModuleGate fromEnvironment() { return new LabModuleGate(System::getenv); }

 /** Present only when the module is explicitly enabled AND authorised. */
 public Optional<String> authorizationRef() {
  String enabled = env.apply(ENABLED_ENV), ref = env.apply(AUTHORIZATION_REF_ENV);
  if (!"true".equals(enabled) || ref == null || !REF.matcher(ref).matches() || !org.medicuria.safety.AuthorizationReference.accepted(ref, env)) return Optional.empty();
  return Optional.of(ref);
 }
 public boolean enabled() { return authorizationRef().isPresent(); }
 /** @throws LabKernel.Refused module_not_authorized when disabled */
 public String require() {
  return authorizationRef().orElseThrow(() -> new LabKernel.Refused("module_not_authorized"));
 }
}
