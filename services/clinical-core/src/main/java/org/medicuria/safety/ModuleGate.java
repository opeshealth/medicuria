package org.medicuria.safety;

import java.util.Objects;
import java.util.function.Function;
import java.util.regex.Pattern;

/**
 * Dark-by-default gate for a gated module (Issue #71). A module acts only when BOTH
 *   MEDICURIA_&lt;MODULE&gt;_ENABLED=true  (exactly the string "true")  AND
 *   MEDICURIA_&lt;MODULE&gt;_AUTHORIZATION_REF=&lt;non-empty reference of the written authorization&gt;
 * are configured. Anything else is the stable refusal {@value #REFUSAL}. In hospital mode a placeholder is no reference ({@link AuthorizationReference}). The reference is recorded in the audit trail of every command.
 * The configured source is read on every call and no decision is cached, but in production that source is the process environment, which cannot change while the process runs: revoking takes effect only when the process is restarted with the new values.
 */
public final class ModuleGate {
 public static final String REFUSAL="module_not_authorized";
 private static final Pattern REF=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{5,255}$");
 private final String module;
 private final Function<String,String> env;
 public ModuleGate(String module,Function<String,String> env){
  if(module==null||!module.matches("M[0-9]{2}"))throw new IllegalArgumentException("module");
  this.module=module;this.env=Objects.requireNonNull(env);
 }
 public static ModuleGate fromEnvironment(String module){return new ModuleGate(module,System::getenv);}
 public String module(){return module;}
 public String enableVariable(){return "MEDICURIA_"+module+"_ENABLED";}
 public String referenceVariable(){return "MEDICURIA_"+module+"_AUTHORIZATION_REF";}
 public boolean enabled(){
  String flag=env.apply(enableVariable()),ref=env.apply(referenceVariable());
  return "true".equals(flag)&&ref!=null&&REF.matcher(ref.strip()).matches()&&AuthorizationReference.accepted(ref,env);
 }
 /** The authorization reference to record, or the stable refusal when the module is not authorized. */
 public String authorizationRef(){
  if(!enabled())throw new SafetyRefused(REFUSAL);
  return env.apply(referenceVariable()).strip();
 }
}
