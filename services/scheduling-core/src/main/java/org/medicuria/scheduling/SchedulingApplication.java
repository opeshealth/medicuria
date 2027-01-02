package org.medicuria.scheduling;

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
 * Starts the appointments service (M02): clinics, slots, bookings, waiting list, roster cover and the hospital's time zone.
 * Holds the signed-in person (Actor), the rights this service knows, the token check and the answer for each refusal.
 * Every request needs a verified token with a cell, a facility and rights that end soon; without them it is refused.
 */
@SpringBootApplication
public class SchedulingApplication {
 public static void main(String[] a){SpringApplication.run(SchedulingApplication.class,a);}
 @Bean Clock clock(){return Clock.systemUTC();}
 public record Actor(UUID id,UUID cell,UUID facility,Set<String> grants){
  public Actor{Objects.requireNonNull(id);Objects.requireNonNull(cell);Objects.requireNonNull(facility);grants=Set.copyOf(grants);}
  public void require(String grant){if(!grants.contains(grant))throw new Denied("permission_denied");}
 }
 public static final Set<String> PERMISSIONS=Set.of("m02:read","m02:resource_write","m02:slot_publish",
  "m02:book","m02:confirm","m02:arrive","m02:fulfil","m02:cancel",
  "m02:no_show","m02:waitlist","m02:offer","m02:waitlist_accept","m02:link",
  "m02:read_patient","m02:facility_settings","m02:roster_ingest","m02:proof_revoke","m02:override_request","m02:remind","m02:slot_block",
  MergeCheckApi.RIGHT, // whoever decides a merge of two patient records: how much the closed record still holds, numbers only
  "m02:statistics_read"); // facility aggregates only (hospital statistician); never implies m02:read or m02:read_patient
 public static final class Denied extends RuntimeException{
  public final String code;public Denied(String code){super(code);this.code=code;}
 }
 private static final Set<String> UNKNOWN_SEEN=java.util.concurrent.ConcurrentHashMap.newKeySet();
 /**
  * The rights of a verified token this service knows. One it does not know gives nothing and is named once in the server log: it must not lock the
  * person out, for a job can get a new right before every service runs the version that knows it. Nothing known at all is a refusal.
  */
 static Set<String> known(List<?> grants){
  if(grants==null||grants.isEmpty()||grants.size()>512)throw new Denied("grant_denied");
  Set<String> kept=new java.util.HashSet<>();
  for(Object grant:grants){
   if(grant instanceof String name&&PERMISSIONS.contains(name))kept.add(name);
   else if(UNKNOWN_SEEN.size()<200&&UNKNOWN_SEEN.add(String.valueOf(grant)))
    System.getLogger("org.medicuria.grants").log(System.Logger.Level.WARNING,"a right this service does not know was ignored: "+String.valueOf(grant).replaceAll("[^A-Za-z0-9:._-]","?"));
  }
  if(kept.isEmpty())throw new Denied("grant_denied");
  return Set.copyOf(kept);
 }
 /** The signed-in person from a verified token. Refused when the rights have ended or would last more than 15 minutes. */
 public static Actor actor(Jwt jwt,Instant now){
  try{
   if(jwt==null)throw new Denied("identity_denied");
   var id=UUID.fromString(jwt.getSubject());
   var cell=UUID.fromString(jwt.getClaimAsString("medicuria_cell"));
   var facility=UUID.fromString(jwt.getClaimAsString("medicuria_facility"));
   List<String> list=jwt.getClaimAsStringList("medicuria_permissions");
   Set<String> rights=known(list);
   Number exp=jwt.getClaim("medicuria_grant_expires");
   if(exp==null||exp.longValue()<=now.getEpochSecond()||exp.longValue()>now.getEpochSecond()+900)
    throw new Denied("grant_expired");
   return new Actor(id,cell,facility,rights);
  }catch(IllegalArgumentException|NullPointerException e){throw new Denied("identity_denied");}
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
  @Bean JwtDecoder decoder(@Value("${medicuria.scheduling.issuer}")String issuer,
                           @Value("${medicuria.scheduling.audience}")String audience){
   if(issuer==null||!issuer.startsWith("https://")||issuer.length()>512||audience==null||audience.isBlank())
    throw new IllegalStateException("m02_oidc_not_configured");
   JwtDecoder x=JwtDecoders.fromIssuerLocation(issuer);
   if(!(x instanceof NimbusJwtDecoder d))throw new IllegalStateException("m02_oidc_decoder_required");
   d.setJwtValidator(validator(issuer,audience));
   return d;
  }
  /** The exact production validation (issuer, expiry/not-before, audience); shared so tests exercise the real rules with real signatures. */
  public static OAuth2TokenValidator<Jwt> validator(String issuer,String audience){
   OAuth2TokenValidator<Jwt> aud=jwt->jwt.getAudience()!=null&&jwt.getAudience().contains(audience)
    ?OAuth2TokenValidatorResult.success():
     OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token","wrong_audience",null));
   return new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(issuer),aud);
  }
 }
 @RestControllerAdvice
 public static class Errors{
  /** The HTTP status of each refusal code. A code that is not named here is 422. */
  @ExceptionHandler(Denied.class)
  ResponseEntity<Map<String,String>> denied(Denied e){
   int status=switch(e.code){
    case "identity_denied","grant_expired"->401;
    // doctor_appointments_off: the hospital switched m02.doctor.mayManageAppointments OFF (V570), so the right is held but not usable.
    case "permission_denied","grant_denied","identity_proof_not_for_you","doctor_appointments_off"->403;
    case "not_found"->404;
    case "stale_version","booking_conflict","invalid_transition","evidence_unavailable",
     "idempotency_collision","slot_not_open","resource_not_active","roster_unavailable",
     "companion_slot_unavailable","offer_expired","slot_in_use","outside_preferred_window",
     "identity_proof_expired","identity_proof_replayed",
     "follow_up_booked","follow_up_offer_open"->409;
    case "identity_proof_not_configured","override_governance_unavailable","reminder_channel_unavailable","proxy_consent_unavailable"->503;
    default->422;
   };
   return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",e.code));
  }
  @ExceptionHandler({HttpMessageNotReadableException.class,IllegalArgumentException.class})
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
  /** A broken database rule is 409; a database that cannot answer is 503. The cause is not shown. */
  @ExceptionHandler(DataAccessException.class)
  ResponseEntity<Map<String,String>> db(DataAccessException e){
   if(!(e instanceof DataIntegrityViolationException))logFailure(e);
   int s=e instanceof DataIntegrityViolationException?409:503;
   return ResponseEntity.status(s).header("Cache-Control","no-store")
    .body(Map.of("error",s==409?"database_conflict":"database_unavailable"));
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
