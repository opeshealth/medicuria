package org.medicuria.operations;

import jakarta.servlet.Filter;
import jakarta.servlet.FilterChain;
import jakarta.servlet.ServletException;
import jakarta.servlet.ServletRequest;
import jakarta.servlet.ServletResponse;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.net.URLDecoder;
import java.nio.charset.StandardCharsets;
import java.util.Map;
import java.util.function.Function;
import java.util.regex.Pattern;
import org.springframework.core.Ordered;
import org.springframework.stereotype.Component;

/**
 * Gate for the Issue #71 modules, matching the M07-M13 ModuleGate contract. A closed module answers
 * 503 module_not_authorized, before authentication. Modules in OWNER_ENABLED are open unless MEDICURIA_&lt;M&gt;_ENABLED is
 * exactly "false"; any other gated module is open only when MEDICURIA_&lt;M&gt;_ENABLED is exactly "true" and
 * MEDICURIA_&lt;M&gt;_AUTHORIZATION_REF is a well-formed reference. Read on every request, so revocation is immediate.
 * The code was merged by owner override of Issue #71; independent review remains required before enablement.
 */
@Component
public final class Issue71ModuleGateFilter implements Filter, Ordered {
 public static final String REFUSAL="module_not_authorized";
 private static final Pattern REF=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{5,255}$");
 /** Path prefix to module. */
 static final Map<String,String> GATED=Map.of("/api/v1/operations/M14","M14","/api/v1/operations/M15","M15","/api/v1/operations/M19","M19","/api/v1/operations/M36","M36");
 private final Function<String,String> env;
 public Issue71ModuleGateFilter(){this(System::getenv);}
 Issue71ModuleGateFilter(Function<String,String> env){this.env=env;}
 /**
  * Switched on by the hospital owner's order of 11 December 2026: on unless MEDICURIA_&lt;M&gt;_ENABLED is exactly "false".
  * That order is not the independent clinical review, which is still outstanding.
  */
 static final java.util.Set<String> OWNER_ENABLED=java.util.Set.of("M15","M19","M36");
 /**
  * Whether a gated module is open. Modules in OWNER_ENABLED are open unless switched off; the others need both the switch and a well-formed
  * reference.
  */
 public static boolean authorized(String module,Function<String,String> env){
  String ref=env.apply("MEDICURIA_"+module+"_AUTHORIZATION_REF");
  if(OWNER_ENABLED.contains(module))return !"false".equals(env.apply("MEDICURIA_"+module+"_ENABLED"))&&(ref==null||ref.isBlank()||!placeholderInHospitalMode(ref,env));
  return "true".equals(env.apply("MEDICURIA_"+module+"_ENABLED"))&&ref!=null&&REF.matcher(ref.strip()).matches()&&!placeholderInHospitalMode(ref,env);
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
 /** The gated module for a request URI, "" when ungated, null when the URI cannot be normalised (refused). */
 static String moduleFor(String uri){
  String path;
  try{path=URLDecoder.decode(uri.replaceAll(";[^/]*","").replace("+","%2B"),StandardCharsets.UTF_8).replaceAll("/+","/");}
  catch(IllegalArgumentException e){return null;}
  for(var e:GATED.entrySet())if(path.equals(e.getKey())||path.startsWith(e.getKey()+"/"))return e.getValue();
  return "";
 }
 @Override public int getOrder(){return Ordered.HIGHEST_PRECEDENCE;}
 @Override public void doFilter(ServletRequest request,ServletResponse response,FilterChain chain)throws IOException,ServletException{
  String module=moduleFor(((HttpServletRequest)request).getRequestURI());
  if(module!=null&&(module.isEmpty()||authorized(module,env))){chain.doFilter(request,response);return;}
  var http=(HttpServletResponse)response;
  http.setStatus(503);http.setContentType("application/json");http.setHeader("Cache-Control","no-store");
  http.getWriter().write("{\"error\":\""+REFUSAL+"\"}");
 }
}
