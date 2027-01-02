package org.medicuria.pharmacy;

import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.util.Objects;
import java.util.Optional;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.springframework.web.filter.OncePerRequestFilter;
import org.medicuria.pharmacy.Domain.Violation;

/**
 * M13 build-dark gate (Issue #71). DISABLED BY DEFAULT: every route and command refuses with module_not_authorized (HTTP 503) unless BOTH
 * MEDICURIA_M13_ENABLED=true AND a well-formed non-empty MEDICURIA_M13_AUTHORIZATION_REF are configured. The reference is recorded in the audit chain of every
 * command. The configured source is read on every call and no decision is cached, but in production that source is the process environment, which cannot
 * change while the process runs: revoking the reference closes the module only when the process is restarted with the new values.
 */
public final class PharmacyModuleGate {
 public static final String ENABLED_ENV="MEDICURIA_M13_ENABLED", AUTHORIZATION_REF_ENV="MEDICURIA_M13_AUTHORIZATION_REF";
 private static final Pattern REF=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{5,255}$");
 private final Function<String,String> env;

 public PharmacyModuleGate(Function<String,String> env){this.env=Objects.requireNonNull(env);}
 public static PharmacyModuleGate fromEnvironment(){return new PharmacyModuleGate(System::getenv);}

 /** The authorisation reference, only when the module is switched on and the reference has the right form. Empty means the module is off. */
 public Optional<String> authorizationRef(){
  String enabled=env.apply(ENABLED_ENV),ref=env.apply(AUTHORIZATION_REF_ENV);
  if(!"true".equals(enabled)||ref==null||!REF.matcher(ref).matches()||placeholderInHospitalMode(ref,env))return Optional.empty();
  return Optional.of(ref);
 }
 private static final java.util.Set<String> PLACEHOLDER_WORDS=java.util.Set.of("synthetic","synth","test","tests","testing","ci","example","sample","todo","tbd","dummy","fake","demo","none","null");
 /** In hospital mode (MEDICURIA_PROFILE=hospital) a value that only fills the place is no reference. Same rule as AuthorizationReference of clinical-core. */
 static boolean placeholderInHospitalMode(String reference,Function<String,String> env){
  String profile=env.apply("MEDICURIA_PROFILE");
  if(profile==null||!"hospital".equalsIgnoreCase(profile.strip()))return false;
  String lower=reference==null?"":reference.toLowerCase(java.util.Locale.ROOT),joined=lower.replaceAll("[^\\p{L}0-9]","");
  if(joined.chars().distinct().count()<3)return true;
  for(String s:new String[]{"synthetic","notauthori","unauthori","changeme","replaceme","placeholder"})if(joined.contains(s))return true;
  for(String word:lower.split("[^\\p{L}0-9]+"))if(PLACEHOLDER_WORDS.contains(word.replaceAll("[0-9]+$","")))return true;
  return false;
 }
 public String require(){return authorizationRef().orElseThrow(()->new Violation("module_not_authorized"));}

 /** Runs before authentication, so a disabled module gives the same stable refusal to everyone. */
 public static final class Filter extends OncePerRequestFilter {
  private final PharmacyModuleGate gate;
  public Filter(PharmacyModuleGate gate){this.gate=gate;}
  @Override protected boolean shouldNotFilter(HttpServletRequest request){return !request.getRequestURI().startsWith("/api/v1/pharmacy");}
  @Override protected void doFilterInternal(HttpServletRequest request,HttpServletResponse response,FilterChain chain)throws ServletException,IOException{
   if(gate.authorizationRef().isEmpty()){
    response.setStatus(503);response.setHeader("Cache-Control","no-store");response.setContentType("application/json");
    response.getWriter().write("{\"error\":\"module_not_authorized\",\"details\":[]}");
    return;
   }
   chain.doFilter(request,response);
  }
 }
}
