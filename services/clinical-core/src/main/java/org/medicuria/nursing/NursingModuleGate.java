package org.medicuria.nursing;

import java.util.Optional;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * M10 GATED BUILD (Issue #71) enablement gate. The module is DISABLED BY DEFAULT and fails closed: it is active only when BOTH
 * MEDICURIA_M10_ENABLED is exactly "true" AND MEDICURIA_M10_AUTHORIZATION_REF is a well-formed, non-empty reference. The reference is recorded
 * on every command ledger row and outbox payload. Evaluated on every request with no cached decision, but in production the source is the process environment, which cannot change while the process runs: revoking takes effect only when the process is restarted with the new values.
 * Setting the flag without a reference, or a reference without the flag, leaves the module refusing everything with 503 module_not_authorized.
 */
public final class NursingModuleGate {
 public static final String ENABLED_ENV="MEDICURIA_M10_ENABLED";
 public static final String REF_ENV="MEDICURIA_M10_AUTHORIZATION_REF";
 public static final String REFUSAL="module_not_authorized";
 private static final Pattern REF=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._:/#-]{2,127}$");
 private final Function<String,String> env;
 public NursingModuleGate(Function<String,String> env){this.env=java.util.Objects.requireNonNull(env);}
 public static NursingModuleGate fromEnvironment(){return new NursingModuleGate(System::getenv);}
 /** The authorization reference when (and only when) the module is enabled and authorized. */
 public Optional<String> authorizationRef(){
  if(!"true".equals(env.apply(ENABLED_ENV)))return Optional.empty();
  String ref=env.apply(REF_ENV);
  if(ref==null)return Optional.empty();
  ref=ref.strip();
  return REF.matcher(ref).matches()&&org.medicuria.safety.AuthorizationReference.accepted(ref,env)?Optional.of(ref):Optional.empty();
 }
 public static boolean wellFormedRef(String ref){return ref!=null&&REF.matcher(ref).matches();}
}
