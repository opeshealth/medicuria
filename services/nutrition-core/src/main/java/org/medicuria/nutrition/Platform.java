package org.medicuria.nutrition;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.config.Customizer;
import org.springframework.security.config.annotation.web.builders.HttpSecurity;
import org.springframework.security.config.annotation.web.configuration.EnableWebSecurity;
import org.springframework.security.config.annotation.web.configurers.AbstractHttpConfigurer;
import org.springframework.security.config.http.SessionCreationPolicy;
import org.springframework.security.oauth2.core.DelegatingOAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2Error;
import org.springframework.security.oauth2.core.OAuth2TokenValidator;
import org.springframework.security.oauth2.core.OAuth2TokenValidatorResult;
import org.springframework.security.oauth2.jwt.*;
import org.springframework.security.web.SecurityFilterChain;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.medicuria.nutrition.domain.Domain.*;

/** Separate hospital-cell M26 service. It never writes clinical, identity or allergy authorities. */
@SpringBootApplication
public class Platform {
 public static void main(String[] args){SpringApplication.run(Platform.class,args);}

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
  if(grants==null||grants.isEmpty()||grants.size()>MAX_GRANTS)throw new Violation("grant_denied");
  Set<String> kept=new HashSet<>();
  for(Object grant:grants){
   if(grant instanceof String name&&known.contains(name))kept.add(name);
   else if(UNKNOWN_SEEN.size()<200&&UNKNOWN_SEEN.add(String.valueOf(grant)))
    System.getLogger("org.medicuria.grants").log(System.Logger.Level.WARNING,"a right this service does not know was ignored: "+String.valueOf(grant).replaceAll("[^A-Za-z0-9:._-]","?"));
  }
  if(kept.isEmpty())throw new Violation("grant_denied");
  return kept;
 }
 private static final int MAX_GRANTS=512;

 /** Verified JWT (issuer, audience, signature validated by Spring) to scoped actor. */
 public static Actor actorFrom(Jwt jwt,Instant now){
  if(jwt==null)throw new Violation("identity_denied");
  try{
   UUID id=UUID.fromString(jwt.getSubject());
   UUID cell=UUID.fromString(jwt.getClaimAsString("medicuria_cell"));
   UUID facility=UUID.fromString(jwt.getClaimAsString("medicuria_facility"));
   List<String> grants=jwt.getClaimAsStringList("medicuria_permissions");
   Set<String> distinct=known(grants,Perm.ALL);
   Number exp=jwt.getClaim("medicuria_grant_expires");
   long t=now.getEpochSecond();
   if(exp==null||exp.longValue()<=t||exp.longValue()>t+900)throw new Violation("grant_expired");
   return new Actor(id,cell,facility,distinct);
  }catch(IllegalArgumentException|NullPointerException e){throw new Violation("identity_denied");}
 }

 @Configuration(proxyBeanMethods=false)
 @EnableWebSecurity
 public static class Security {
  @Bean SecurityFilterChain nutritionChain(HttpSecurity http)throws Exception{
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
  @Bean JwtDecoder nutritionJwtDecoder(@Value("${medicuria.nutrition.issuer}")String issuer,
    @Value("${medicuria.nutrition.audience}")String audience){
   if(!issuer.startsWith("https://")||issuer.length()>512||audience.isBlank()||audience.length()>180)
    throw new IllegalStateException("nutrition_oidc_not_configured");
   JwtDecoder delegate=JwtDecoders.fromIssuerLocation(issuer);
   if(!(delegate instanceof NimbusJwtDecoder d))throw new IllegalStateException("nutrition_oidc_decoder_unavailable");
   d.setJwtValidator(validator(issuer,audience));
   return d;
  }
  /** The exact production validation (issuer, expiry/not-before, audience); shared so tests exercise the real rules with real signatures. */
  public static OAuth2TokenValidator<Jwt> validator(String issuer,String audience){
   OAuth2TokenValidator<Jwt> aud=jwt->jwt.getAudience()!=null&&jwt.getAudience().contains(audience)
    ?OAuth2TokenValidatorResult.success()
    :OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token","invalid_audience",null));
   return new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(issuer),aud);
  }
 }

 @RestControllerAdvice
 public static class Errors {
  /** The HTTP status of each refusal code. A code not listed here answers 422. */
  static HttpStatus status(String code){
   return switch(code){
    case "not_found"->HttpStatus.NOT_FOUND;
    case "stale_version","setting_not_approved","idempotency_collision","duplicate_record","tray_already_issued","pending_order_exists",
     "approved_order_exists","meal_already_planned","batch_already_planned","invalid_transition",
     "diet_safety_block","identity_mismatch","stale_source_version","source_event_conflict"->HttpStatus.CONFLICT;
    case "facility_time_zone_unavailable","database_role_denied","consent_unavailable","consent_not_configured"->HttpStatus.SERVICE_UNAVAILABLE;
    case "consent_denied"->HttpStatus.FORBIDDEN;
    case "identity_denied","grant_expired"->HttpStatus.UNAUTHORIZED;
    case "permission_denied","grant_denied","approver_must_be_independent","dispatch_must_be_independent",
     "ack_must_be_independent","decider_must_be_independent","resolver_must_be_independent"->HttpStatus.FORBIDDEN;
    default->HttpStatus.UNPROCESSABLE_ENTITY;
   };
  }
  @ExceptionHandler(Violation.class)
  public ResponseEntity<Map<String,Object>> violation(Violation v){
   return ResponseEntity.status(status(v.code())).header("Cache-Control","no-store")
    .body(Map.of("error",v.code(),"details",v.details()));
  }
  @ExceptionHandler(DuplicateKeyException.class)
  public ResponseEntity<Map<String,Object>> duplicate(DuplicateKeyException e){
   return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error","duplicate_record","details",List.of()));
  }
  @ExceptionHandler(org.springframework.dao.DataIntegrityViolationException.class)
  public ResponseEntity<Map<String,Object>> integrity(org.springframework.dao.DataIntegrityViolationException e){
   return ResponseEntity.status(HttpStatus.CONFLICT).body(Map.of("error","integrity_violation","details",List.of()));
  }
  @ExceptionHandler({HttpMessageNotReadableException.class,IllegalArgumentException.class})
  public ResponseEntity<Map<String,Object>> malformed(Exception e){
   return ResponseEntity.badRequest().body(Map.of("error","malformed_request","details",List.of()));
  }
  /**
   * Last resort for anything no handler above names: this service's error shape, no class name, message or stack trace in the answer (the trace stays in the server log).
   * Framework, servlet, I/O and security exceptions are passed on untouched so their own status (404, 405, 415, 401, 403 ...) is unchanged.
   */
  @ExceptionHandler(Exception.class)
  public ResponseEntity<Map<String,Object>> unexpected(Exception e)throws Exception{
   if(e instanceof org.springframework.web.ErrorResponse||e instanceof org.springframework.beans.TypeMismatchException||e instanceof org.springframework.validation.BindException
      ||e instanceof jakarta.servlet.ServletException||e instanceof java.io.IOException||e.getClass().getName().startsWith("org.springframework.security.")
      ||org.springframework.core.annotation.AnnotatedElementUtils.hasAnnotation(e.getClass(),org.springframework.web.bind.annotation.ResponseStatus.class))throw e;
   logFailure(e);
   return ResponseEntity.status(500).header("Cache-Control","no-store").body(Map.of("error","internal_error","details",List.of()));
  }
  @ExceptionHandler(DataAccessException.class)
  public ResponseEntity<Map<String,Object>> unavailable(DataAccessException e){
   logFailure(e);
   return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error","nutrition_unavailable","details",List.of()));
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
