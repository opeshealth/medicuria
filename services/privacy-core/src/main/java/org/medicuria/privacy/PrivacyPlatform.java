package org.medicuria.privacy;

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
import static org.medicuria.privacy.Rules.*;

/**
 * Start-up of the consent and privacy service (M32), which other services ask before they use or share a patient's data. It reads the caller from the
 * verified token, secures every address and turns refusal codes into answers. The rules themselves are in the stores.
 */
@SpringBootApplication
public class PrivacyPlatform {
 public static void main(String[] args){SpringApplication.run(PrivacyPlatform.class,args);}
 @Bean Clock clock(){return Clock.systemUTC();}
 private static final Set<String> UNKNOWN_SEEN=java.util.concurrent.ConcurrentHashMap.newKeySet();
 /**
  * The rights of a verified token this service knows. One it does not know gives nothing and is named once in the server log: it must not lock the
  * person out, for a job can get a new right before every service runs the version that knows it. Nothing known at all is a refusal.
  */
 static Set<String> known(List<?> grants){
  if(grants==null||grants.isEmpty()||grants.size()>512)throw new Problem("grant_denied");
  Set<String> kept=new java.util.HashSet<>();
  for(Object grant:grants){
   if(grant instanceof String name&&PERMISSIONS.contains(name))kept.add(name);
   else if(UNKNOWN_SEEN.size()<200&&UNKNOWN_SEEN.add(String.valueOf(grant)))
    System.getLogger("org.medicuria.grants").log(System.Logger.Level.WARNING,"a right this service does not know was ignored: "+String.valueOf(grant).replaceAll("[^A-Za-z0-9:._-]","?"));
  }
  if(kept.isEmpty())throw new Problem("grant_denied");
  return Set.copyOf(kept);
 }
 /**
  * Reads the caller from the verified token: person, installation, facility and rights. The grant must end within the next 15 minutes; an expired or
  * longer grant is refused.
  */
 public static Actor actor(Jwt jwt,Instant now){
  if(jwt==null)throw new Problem("identity_denied");
  try {
   UUID id=UUID.fromString(jwt.getSubject());
   UUID cell=UUID.fromString(jwt.getClaimAsString("medicuria_cell"));
   UUID facility=UUID.fromString(jwt.getClaimAsString("medicuria_facility"));
   List<String> grants=jwt.getClaimAsStringList("medicuria_permissions");
   Set<String> set=known(grants);
   Number until=jwt.getClaim("medicuria_grant_expires");
   long sec=now.getEpochSecond();
   if(until==null||until.longValue()<=sec||until.longValue()>sec+900)
    throw new Problem("grant_expired");
   return new Actor(id,cell,facility,set);
  }catch(IllegalArgumentException|NullPointerException e){throw new Problem("identity_denied");}
 }
 @Configuration(proxyBeanMethods=false)
 @EnableWebSecurity
 public static class Security {
  @Bean SecurityFilterChain privacyFilter(HttpSecurity http)throws Exception{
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
  @Bean JwtDecoder decoder(@Value("${medicuria.privacy.issuer}")String issuer,
                            @Value("${medicuria.privacy.audience}")String audience){
   if(!issuer.startsWith("https://")||issuer.length()>512||audience==null||
      audience.isBlank()||audience.length()>180)throw new IllegalStateException("privacy_oidc_not_configured");
   var decoder=JwtDecoders.fromIssuerLocation(issuer);
   if(!(decoder instanceof NimbusJwtDecoder d))throw new IllegalStateException("privacy_jwt_decoder_missing");
   OAuth2TokenValidator<Jwt> aud=jwt->jwt.getAudience()!=null&&jwt.getAudience().contains(audience)
    ?OAuth2TokenValidatorResult.success()
    :OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token","invalid_audience",null));
   d.setJwtValidator(new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(issuer),aud));
   return d;
  }
 }
 @RestControllerAdvice
 public static class Errors {
  /** Turns a refusal code into its HTTP status; the body carries the code only. A code not listed here answers 422. */
  @ExceptionHandler(Problem.class)
  ResponseEntity<Map<String,String>> problem(Problem x){
   HttpStatus status=switch(x.code()){
    case "identity_denied","grant_expired"->HttpStatus.UNAUTHORIZED;
    case "permission_denied","grant_denied","independent_checker_required"->HttpStatus.FORBIDDEN;
    case "not_found"->HttpStatus.NOT_FOUND;
    case "stale_version","idempotency_collision","invalid_transition","consent_not_active","use_limited",
      "authority_evidence_required","privacy_proof_revoked","legal_hold_active",
      "retention_period_running","retention_policy_required","evidence_request_already_decided","evidence_not_issued",
      "evidence_claim_changed","setting_proposal_open","setting_already_decided"->HttpStatus.CONFLICT;
    case "db_role_denied","evidence_issuer_not_configured","evidence_signing_not_configured",
      "evidence_settings_not_approved"->HttpStatus.SERVICE_UNAVAILABLE;
    default->HttpStatus.UNPROCESSABLE_ENTITY;
   };
   return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",x.code()));
  }
  @ExceptionHandler({HttpMessageNotReadableException.class,IllegalArgumentException.class})
  ResponseEntity<Map<String,String>> malformed(Exception x){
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
  ResponseEntity<Map<String,String>> unavailable(DataAccessException x){
   if(!(x instanceof DataIntegrityViolationException))logFailure(x);
   HttpStatus status=x instanceof DataIntegrityViolationException?HttpStatus.CONFLICT:HttpStatus.SERVICE_UNAVAILABLE;
   return ResponseEntity.status(status).header("Cache-Control","no-store")
    .body(Map.of("error",status==HttpStatus.CONFLICT?"integrity_violation":"privacy_database_unavailable"));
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
