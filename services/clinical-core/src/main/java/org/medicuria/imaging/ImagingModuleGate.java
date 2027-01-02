package org.medicuria.imaging;

import java.util.Objects;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * M12 enablement gate (GATED BUILD, Issue #71). The module is DARK: it acts only when BOTH
 *   MEDICURIA_M12_ENABLED=true  AND  MEDICURIA_M12_AUTHORIZATION_REF=<non-empty reference of the written authorization>
 * are configured. Either one alone, a flag other than the exact text "true", or a reference of the wrong shape keeps every route and every service command refusing with
 * 503 module_not_authorized. The reference is recorded in the audit ledger (imaging_events.authorization_ref) and on every command row.
 * The decision is fixed when the gate is built at startup, so revoking takes effect only when the process is restarted with the new values.
 * The gate never reads clinical configuration; empty governed configuration is a separate refusal (V100/V101 triggers and the service).
 */
public final class ImagingModuleGate {
 public static final String ENABLE_ENV="MEDICURIA_M12_ENABLED";
 public static final String REFERENCE_ENV="MEDICURIA_M12_AUTHORIZATION_REF";
 public static final String REFUSAL="module_not_authorized";
 private static final Pattern REF=Pattern.compile("^[A-Za-z0-9:._/#-]{8,200}$");
 private final String reference;
 private ImagingModuleGate(String reference){this.reference=reference;}
 /** Default and test fixture for "not configured": every call refuses. */
 public static ImagingModuleGate disabled(){return new ImagingModuleGate(null);}
 public static ImagingModuleGate fromEnvironment(Function<String,String> env){
  Objects.requireNonNull(env);
  String flag=env.apply(ENABLE_ENV),ref=env.apply(REFERENCE_ENV);
  if(!"true".equals(flag)||ref==null||!REF.matcher(ref).matches()||!org.medicuria.safety.AuthorizationReference.accepted(ref,env))return disabled();
  return new ImagingModuleGate(ref);
 }
 public static ImagingModuleGate fromSystemEnvironment(){return fromEnvironment(System::getenv);}
 public boolean open(){return reference!=null;}
 /** The authorization reference to stamp on the command, or a module_not_authorized refusal. */
 public String requireAuthorizationReference(){
  if(reference==null)throw new ImagingRefusal(REFUSAL);
  return reference;
 }
}
