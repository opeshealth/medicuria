package org.medicuria.reliability;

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
import org.medicuria.reliability.domain.Domain.*;

/** Separate hospital-cell M40 service. It never writes clinical, identity or allergy authorities. */
@SpringBootApplication
@org.springframework.scheduling.annotation.EnableScheduling
public class Platform {
 public static void main(String[] args){SpringApplication.run(Platform.class,args);}

 @Bean Clock clock(){return Clock.systemUTC();}

 private static final Set<String> UNKNOWN_SEEN=java.util.concurrent.ConcurrentHashMap.newKeySet();
 /**
  * The rights of a verified token this service knows. One it does not know gives nothing and is named once in the server log: it must not lock the
  * person out, for a job can get a new right before every service runs the version that knows it. Nothing known at all is a refusal.
  */
 static Set<String> known(List<?> grants){
  if(grants==null||grants.isEmpty()||grants.size()>512)throw new Violation("grant_denied");
  Set<String> kept=new java.util.HashSet<>();
  for(Object grant:grants){
   if(grant instanceof String name&&Perm.ALL.contains(name))kept.add(name);
   else if(UNKNOWN_SEEN.size()<200&&UNKNOWN_SEEN.add(String.valueOf(grant)))
    System.getLogger("org.medicuria.grants").log(System.Logger.Level.WARNING,"a right this service does not know was ignored: "+String.valueOf(grant).replaceAll("[^A-Za-z0-9:._-]","?"));
  }
  if(kept.isEmpty())throw new Violation("grant_denied");
  return Set.copyOf(kept);
 }
 /** Verified JWT (issuer, audience, signature validated by Spring) to scoped actor. */
 public static Actor actorFrom(Jwt jwt,Instant now){
  if(jwt==null)throw new Violation("identity_denied");
  try{
   UUID id=UUID.fromString(jwt.getSubject());
   UUID cell=UUID.fromString(jwt.getClaimAsString("medicuria_cell"));
   UUID facility=UUID.fromString(jwt.getClaimAsString("medicuria_facility"));
   List<String> grants=jwt.getClaimAsStringList("medicuria_permissions");
   Set<String> distinct=known(grants);
   Number exp=jwt.getClaim("medicuria_grant_expires");
   long t=now.getEpochSecond();
   if(exp==null||exp.longValue()<=t||exp.longValue()>t+900)throw new Violation("grant_expired");
   return new Actor(id,cell,facility,distinct);
  }catch(IllegalArgumentException|NullPointerException e){throw new Violation("identity_denied");}
 }

 @Configuration(proxyBeanMethods=false)
 @EnableWebSecurity
 public static class Security {
  @Bean SecurityFilterChain hrChain(HttpSecurity http)throws Exception{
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
  @Bean JwtDecoder hrJwtDecoder(@Value("${medicuria.reliability.issuer}")String issuer,
    @Value("${medicuria.reliability.audience}")String audience){
   if(!issuer.startsWith("https://")||issuer.length()>512||audience.isBlank()||audience.length()>180)
    throw new IllegalStateException("reliability_oidc_not_configured");
   JwtDecoder delegate=JwtDecoders.fromIssuerLocation(issuer);
   if(!(delegate instanceof NimbusJwtDecoder d))throw new IllegalStateException("reliability_oidc_decoder_unavailable");
   OAuth2TokenValidator<Jwt> aud=jwt->jwt.getAudience()!=null&&jwt.getAudience().contains(audience)
    ?OAuth2TokenValidatorResult.success()
    :OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token","invalid_audience",null));
   d.setJwtValidator(new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(issuer),aud));
   return d;
  }
 }

 @RestControllerAdvice
 public static class Errors {
  /** The HTTP status of each refusal code. A code not listed here answers 422. */
  static HttpStatus status(String code){
   return switch(code){
    case "not_found"->HttpStatus.NOT_FOUND;
    case "backup_already_running","stale_version","idempotency_collision","duplicate_record","invalid_transition","backup_not_verified","wal_gap","restore_target_mismatch","objects_unreconciled","effects_unreconciled","fencing_not_confirmed","validation_incomplete","not_verified","integrity_violation","target_out_of_range","already_exists","exercise_mismatch","backup_tampered","restore_target_not_empty","restore_schema_mismatch","restore_checksum_mismatch"->HttpStatus.CONFLICT;
    case "backup_key_unavailable","backup_credentials_unavailable","backup_storage_unavailable","backup_destination_unavailable","restore_target_unavailable","restore_role_not_restricted","backup_reader_not_restricted","restore_failed"->HttpStatus.SERVICE_UNAVAILABLE;
    case "database_role_denied"->HttpStatus.SERVICE_UNAVAILABLE;
    case "identity_denied","grant_expired"->HttpStatus.UNAUTHORIZED;
    case "permission_denied","grant_denied","approver_must_be_independent","verifier_must_be_independent","reopener_must_be_independent","second_person_required"->HttpStatus.FORBIDDEN;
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
   return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error","reliability_unavailable","details",List.of()));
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
