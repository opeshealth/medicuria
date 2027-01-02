package org.medicuria.auditcore;

import java.time.*;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.dao.*;
import org.springframework.http.*;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.*;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.bind.annotation.*;
import static org.medicuria.auditcore.Rules.*;

/** M34 is not an identity, clinical-data or jurisdictional retention authority. */
@SpringBootApplication
public class AuditPlatform{
 public static void main(String[] args){SpringApplication.run(AuditPlatform.class,args);}
 @Bean Clock clock(){return Clock.systemUTC();}
 /**
  * The rights of this service that the token carries. A right this service does not know (another service's, or one of a newer or older release) is left
  * out and named in the log once: it gives nothing, and it does not take the person's other rights away. Without any known right the answer is grant_denied.
  */
 private static final Set<String> UNKNOWN_SEEN=java.util.concurrent.ConcurrentHashMap.newKeySet();
 /**
  * Keeps the rights this service knows. An unknown right is ignored and logged once (at most 200 different ones), so a newly added right elsewhere does
  * not lock staff out. No known right left means access is refused.
  */
 static Set<String> known(List<?> grants,Set<String> known){
  if(grants==null||grants.isEmpty()||grants.size()>MAX_GRANTS)throw new Problem("grant_denied");
  Set<String> kept=new HashSet<>();
  for(Object grant:grants){
   if(grant instanceof String name&&known.contains(name))kept.add(name);
   else if(UNKNOWN_SEEN.size()<200&&UNKNOWN_SEEN.add(String.valueOf(grant)))
    System.getLogger("org.medicuria.grants").log(System.Logger.Level.WARNING,"a right this service does not know was ignored: "+String.valueOf(grant).replaceAll("[^A-Za-z0-9:._-]","?"));
  }
  if(kept.isEmpty())throw new Problem("grant_denied");
  return kept;
 }
 private static final int MAX_GRANTS=512,MAX_JOBS=20;
 /** The jobs the sign-in issuer names (claim medicuria_jobs). No claim: no named job. Any other shape than the issuer writes refuses the token. */
 private static Set<String> jobs(Object claim){
  if(claim==null)return Set.of();
  if(!(claim instanceof List<?> l)||l.size()>MAX_JOBS)throw new IllegalArgumentException("medicuria_jobs");
  Set<String> out=new java.util.HashSet<>();
  for(Object o:l)if(!(o instanceof String s)||!s.matches("[A-Z][A-Z0-9_]{2,47}")||!out.add(s))throw new IllegalArgumentException("medicuria_jobs");
  return out;
 }

 /**
  * Reads the caller from the verified token: person, installation, facility and rights. The grant must end within the next 15 minutes; an expired or
  * longer grant is refused.
  */
 public static Actor actor(Jwt jwt,Instant now){
  if(jwt==null)throw new Problem("identity_denied");
  try{
   UUID actor=UUID.fromString(jwt.getSubject());
   UUID cell=UUID.fromString(jwt.getClaimAsString("medicuria_cell"));
   UUID facility=UUID.fromString(jwt.getClaimAsString("medicuria_facility"));
   List<String> grants=jwt.getClaimAsStringList("medicuria_permissions");
   Set<String> distinct=known(grants,PERMISSIONS);
   Number expires=jwt.getClaim("medicuria_grant_expires");
   long n=now.getEpochSecond();
   if(expires==null||expires.longValue()<=n||expires.longValue()>n+900)
    throw new Problem("grant_expired");
   return new Actor(actor,cell,facility,distinct,jobs(jwt.getClaim("medicuria_jobs")));
  }catch(IllegalArgumentException|NullPointerException e){throw new Problem("identity_denied");}
 }
 @Configuration(proxyBeanMethods=false) @EnableWebSecurity
 public static class Security{
  @Bean SecurityFilterChain chain(HttpSecurity http)throws Exception{
   http.csrf(AbstractHttpConfigurer::disable)
    .sessionManagement(s->s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
    .authorizeHttpRequests(a->a.anyRequest().authenticated())
    .oauth2ResourceServer(o->o.jwt(Customizer.withDefaults()))
    // Sign-in keys that could not be read say nothing about the person: 503, and the page asks again. Without this the fault ends as 401, "signed out".
    .addFilterBefore((q,r,next)->{
     try{next.doFilter(q,r);}
     catch(org.springframework.security.authentication.AuthenticationServiceException e){
      var a=(jakarta.servlet.http.HttpServletResponse)r;a.setStatus(503);a.setHeader("Cache-Control","no-store");a.setContentType("application/json");
      a.getWriter().write("{\"error\":\"identity_unavailable\"}");
     }
    },org.springframework.security.web.authentication.logout.LogoutFilter.class);
   return http.build();
  }
  /** Accepts tokens only from the configured https issuer and for this service's audience. Without them the service does not start. */
  @Bean JwtDecoder jwtDecoder(@Value("${medicuria.audit.issuer}")String issuer,
          @Value("${medicuria.audit.audience}")String audience){
   if(issuer==null||!issuer.startsWith("https://")||issuer.length()>512||
      audience==null||audience.isBlank()||audience.length()>180)
    throw new IllegalStateException("audit_oidc_not_configured");
   JwtDecoder decoder=JwtDecoders.fromIssuerLocation(issuer);
   if(!(decoder instanceof NimbusJwtDecoder d))
    throw new IllegalStateException("audit_oidc_decoder_missing");
   OAuth2TokenValidator<Jwt> audienceGate=jwt->jwt.getAudience()!=null&&jwt.getAudience().contains(audience)
    ?OAuth2TokenValidatorResult.success()
    :OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token","invalid_audience",null));
   d.setJwtValidator(new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(issuer),audienceGate));
   return d;
  }
 }
 @RestControllerAdvice
 public static class Errors{
  /** Turns a refusal code into its HTTP status; the body carries the code only. A code not listed here answers 422. */
  @ExceptionHandler(Problem.class)
  ResponseEntity<Map<String,String>> problem(Problem e){
   HttpStatus status=switch(e.code()){
    case "identity_denied","grant_expired"->HttpStatus.UNAUTHORIZED;
    case "grant_denied","permission_denied","independent_checker_required","review_job_required","own_access_forbidden"->HttpStatus.FORBIDDEN;
    case "not_found"->HttpStatus.NOT_FOUND;
    case "idempotency_collision","stale_version","invalid_transition","stale_source_sequence",
       "audit_attestation_required","audit_chain_invalid","active_legal_hold",
       "export_expired","export_range_incomplete"->HttpStatus.CONFLICT;
    case "db_role_denied",ReviewHolders.UNREAD->HttpStatus.SERVICE_UNAVAILABLE;
    default->HttpStatus.UNPROCESSABLE_ENTITY;
   };
   return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",e.code()));
  }
  @ExceptionHandler({IllegalArgumentException.class,HttpMessageNotReadableException.class})
  ResponseEntity<Map<String,String>> malformed(Exception e){
   return ResponseEntity.badRequest().header("Cache-Control","no-store").body(Map.of("error","malformed_request"));
  }
  /**
   * Last resort for anything no handler above names: this service's error shape, no class name, message or stack trace in the answer (the trace stays in the server log).
   * Framework, servlet, I/O and security exceptions are passed on untouched so their own status (404, 405, 415, 401, 403 ...) is unchanged.
   */
  @ExceptionHandler(Exception.class)
  ResponseEntity<Map<String,String>> unexpected(Exception e)throws Exception{
   if(e instanceof org.springframework.web.ErrorResponse||e instanceof org.springframework.beans.TypeMismatchException||e instanceof org.springframework.validation.BindException
      ||e instanceof jakarta.servlet.ServletException||e instanceof java.io.IOException||e.getClass().getName().startsWith("org.springframework.security.")
      ||org.springframework.core.annotation.AnnotatedElementUtils.hasAnnotation(e.getClass(),org.springframework.web.bind.annotation.ResponseStatus.class))throw e;
   logFailure(e);
   return ResponseEntity.status(500).header("Cache-Control","no-store").body(Map.of("error","internal_error"));
  }
  @ExceptionHandler(DataAccessException.class)
  ResponseEntity<Map<String,String>> unavailable(DataAccessException e){
   if(!(e instanceof DataIntegrityViolationException))logFailure(e);
   boolean conflict=e instanceof DataIntegrityViolationException;
   return ResponseEntity.status(conflict?HttpStatus.CONFLICT:HttpStatus.SERVICE_UNAVAILABLE)
    .header("Cache-Control","no-store").body(Map.of("error",conflict?"integrity_violation":"audit_database_unavailable"));
  }
  /** What the server log keeps of a failure. Of a database failure only its class and SQLSTATE: the message can hold the values of a row. */
  static void logFailure(Exception e){
   boolean database=e instanceof DataAccessException;String state="unknown";
   for(Throwable t=e;t!=null;t=t.getCause())if(t instanceof java.sql.SQLException s){database=true;state=s.getSQLState();}
   System.Logger log=System.getLogger(Errors.class.getName());
   if(database)log.log(System.Logger.Level.ERROR,"database_failure "+e.getClass().getName()+" SQLSTATE "+state);
   else log.log(System.Logger.Level.ERROR,"unhandled_exception",e);
  }
 }
}
