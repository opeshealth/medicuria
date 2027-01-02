package org.medicuria.integrationmanagement;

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

/**
 * Start-up of the integration service (M35): partners, published interfaces and the messages exchanged with them. It holds the list of rights, reads the
 * caller from the verified token and turns refusal codes into answers. The rules themselves are in the store.
 */
@SpringBootApplication
public class IntegrationApplication{
 public static void main(String[] args){SpringApplication.run(IntegrationApplication.class,args);}
 @Bean Clock clock(){return Clock.systemUTC();}
 public record Actor(UUID id,UUID cell,UUID facility,Set<String> permissions){
  public Actor{
   Objects.requireNonNull(id);Objects.requireNonNull(cell);Objects.requireNonNull(facility);
   permissions=Set.copyOf(Objects.requireNonNull(permissions));
  }
  public void require(String permission){
   if(!permissions.contains(permission))throw new Problem("permission_denied");
  }
 }
 public static final Set<String> PERMISSIONS=Set.of("m35:read","m35:partner_create","m35:partner_verify",
 "m35:partner_enable","m35:partner_suspend","m35:api_create","m35:api_publish",
 "m35:app_request","m35:app_review","m35:mapping_create","m35:mapping_validate",
 "m35:mapping_approve","m35:message_ingest","m35:message_review","m35:replay_request",
 "m35:replay_review","m35:event_type_create","m35:event_type_activate",
 "m35:replay_dispatch","m35:dead_letter_resolve","m35:delivery_worker","m35:configure");
 public static final class Problem extends RuntimeException{
  public final String code;public Problem(String c){super(c);code=c;}
 }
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
  try{
   if(jwt==null)throw new Problem("identity_denied");
   UUID id=UUID.fromString(jwt.getSubject()),cell=UUID.fromString(jwt.getClaimAsString("medicuria_cell")),
    facility=UUID.fromString(jwt.getClaimAsString("medicuria_facility"));
   List<String> ps=jwt.getClaimAsStringList("medicuria_permissions");
   Set<String> rights=known(ps);
   Number exp=jwt.getClaim("medicuria_grant_expires");
   if(exp==null||exp.longValue()<=now.getEpochSecond()||exp.longValue()>now.getEpochSecond()+900)
    throw new Problem("grant_expired");
   return new Actor(id,cell,facility,rights);
  }catch(IllegalArgumentException|NullPointerException e){throw new Problem("identity_denied");}
 }
 @Configuration(proxyBeanMethods=false) @EnableWebSecurity
 public static class Security{
  @Bean SecurityFilterChain filter(HttpSecurity http)throws Exception{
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
  @Bean JwtDecoder decoder(@Value("${medicuria.integrations.issuer}")String issuer,
    @Value("${medicuria.integrations.audience}")String audience){
   if(issuer==null||!issuer.startsWith("https://")||issuer.length()>512||
     audience==null||audience.isBlank())throw new IllegalStateException("m35_oidc_not_configured");
   JwtDecoder candidate=JwtDecoders.fromIssuerLocation(issuer);
   if(!(candidate instanceof NimbusJwtDecoder d))throw new IllegalStateException("m35_oidc_decoder_required");
   OAuth2TokenValidator<Jwt> aud=jwt->jwt.getAudience()!=null&&jwt.getAudience().contains(audience)
    ?OAuth2TokenValidatorResult.success():OAuth2TokenValidatorResult.failure(
     new OAuth2Error("invalid_token","wrong_audience",null));
   d.setJwtValidator(new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(issuer),aud));
   return d;
  }
 }
 @RestControllerAdvice
 public static class Errors{
  /** Turns a refusal code into its HTTP status; the body carries the code only. A code not listed here answers 422. */
  @ExceptionHandler(Problem.class)
  ResponseEntity<Map<String,String>> error(Problem x){
   int status=switch(x.code){
    case "identity_denied","grant_expired"->401;
    case "grant_denied","permission_denied","independent_checker_required","second_person_required"->403;
    case "not_found"->404;
    case "stale_version","invalid_transition","proof_unavailable","partner_not_enabled",
      "api_not_published","idempotency_collision","message_not_quarantined","replay_already_asked",
      "event_type_not_registered","delivery_not_allowed","mapping_not_approved"->409;
    case "db_role_denied"->503;
    default->422;
   };
   return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",x.code));
  }
  @ExceptionHandler({IllegalArgumentException.class,HttpMessageNotReadableException.class})
  ResponseEntity<Map<String,String>> malformed(Exception e){
   return ResponseEntity.badRequest().body(Map.of("error","malformed_request"));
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
  ResponseEntity<Map<String,String>> db(DataAccessException e){
   if(!(e instanceof DataIntegrityViolationException))logFailure(e);
   int s=e instanceof DataIntegrityViolationException?409:503;
   return ResponseEntity.status(s).header("Cache-Control","no-store")
    .body(Map.of("error",s==409?"integrity_violation":"integration_database_unavailable"));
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
