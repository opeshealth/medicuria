package org.medicuria.insurance;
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
 * Starts the insurance service and holds its door: the token must come from the configured issuer for this service, unknown permissions are dropped, and
 * an error answer never shows a class name or a stack trace.
 */
@SpringBootApplication
public class InsuranceApplication{
 public static void main(String[] args){SpringApplication.run(InsuranceApplication.class,args);}
 @Bean Clock clock(){return Clock.systemUTC();}
 /** Fail-closed defaults. A deployment replaces them by defining its own bean (a configured payer gateway); the M19 ledger port is chosen by BillingLedgerConfig. */
 @Bean @org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean PayerGateway payerGateway(){return new PayerGateway.Unconfigured();}
 public record Actor(UUID id,UUID cell,UUID facility,Set<String> permissions){
  public Actor{
   Objects.requireNonNull(id);Objects.requireNonNull(cell);Objects.requireNonNull(facility);
   permissions=Set.copyOf(Objects.requireNonNull(permissions));
  }
  public void require(String permission){
   if(!permissions.contains(permission))throw new Problem("permission_denied");
  }
 }
 public static final Set<String> PERMISSIONS=Set.of("m20:read","m20:configure","m20:payer_activate",
  "m20:coverage","m20:eligibility","m20:auth_request","m20:auth_record","m20:auth_record_officer","m20:claim_prepare","m20:claim_validate",
  "m20:claim_submit","m20:adjudicate","m20:adjudicate_confirm","m20:appeal","m20:appeal_record","m20:settle","m20:cancel",
  // Decides the write-off of a refused claim (drawing 1, Approvals: the finance manager). It never records money received, which is m20:settle.
  "m20:writeoff_decide",
  // The reception desk: the recorded cover of one named patient with the insurer's name, to compare with the card in hand. No list, no claim, no amount.
  "m20:cover_read",
  // The reception desk records the cover of the patient in front of it, only while the hospital's setting reception_records_cover is on (V1303).
  "m20:cover_record_desk",
  // Whoever decides a merge of two patient records: how many covers and open claims the closed record holds. Numbers only.
  MergeCheckApi.RIGHT);
 public static final class Problem extends RuntimeException{
  public final String code;
  public Problem(String code){super(code);this.code=code;}
 }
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
 private static final int MAX_GRANTS=512;

 /**
  * Reads the caller from the verified token: person, installation, facility and rights. The grant must end within the next 15 minutes; an expired or
  * longer grant is refused.
  */
 public static Actor actor(Jwt jwt,Instant now){
  try{
   if(jwt==null)throw new Problem("identity_denied");
   UUID id=UUID.fromString(jwt.getSubject());
   UUID cell=UUID.fromString(jwt.getClaimAsString("medicuria_cell"));
   UUID facility=UUID.fromString(jwt.getClaimAsString("medicuria_facility"));
   Set<String> perms=known(jwt.getClaimAsStringList("medicuria_permissions"),PERMISSIONS);
   Number exp=jwt.getClaim("medicuria_grant_expires");
   if(exp==null||exp.longValue()<=now.getEpochSecond()||exp.longValue()>now.getEpochSecond()+900)
    throw new Problem("grant_expired");
   return new Actor(id,cell,facility,Set.copyOf(perms));
  }catch(IllegalArgumentException|NullPointerException e){throw new Problem("identity_denied");}
 }
 @Configuration(proxyBeanMethods=false) @EnableWebSecurity
 public static class Security{
  @Bean SecurityFilterChain chain(HttpSecurity http)throws Exception{
   http.csrf(AbstractHttpConfigurer::disable).sessionManagement(s->
    s.sessionCreationPolicy(SessionCreationPolicy.STATELESS))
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
  @Bean JwtDecoder decoder(@Value("${medicuria.insurance.issuer}")String issuer,
      @Value("${medicuria.insurance.audience}")String audience){
   if(issuer==null||!issuer.startsWith("https://")||issuer.length()>512||
      audience==null||audience.isBlank())throw new IllegalStateException("m20_oidc_not_configured");
   JwtDecoder candidate=JwtDecoders.fromIssuerLocation(issuer);
   if(!(candidate instanceof NimbusJwtDecoder d))throw new IllegalStateException("m20_oidc_decoder_required");
   d.setJwtValidator(validator(issuer,audience));
   return d;
  }
  /** The exact production validation (issuer, expiry/not-before, audience); shared so tests exercise the real rules with real signatures. */
  public static OAuth2TokenValidator<Jwt> validator(String issuer,String audience){
   OAuth2TokenValidator<Jwt> aud=jwt->jwt.getAudience()!=null&&jwt.getAudience().contains(audience)
    ?OAuth2TokenValidatorResult.success():OAuth2TokenValidatorResult.failure(
     new OAuth2Error("invalid_token","invalid_audience",null));
   return new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(issuer),aud);
  }
 }
 @RestControllerAdvice
 public static class Errors{
  /** Turns a refusal code into its HTTP status; the body carries the code only. A code not listed here answers 422. */
  @ExceptionHandler(Problem.class)
  ResponseEntity<Map<String,String>> problem(Problem e){
   int status=switch(e.code){
    case "identity_denied","grant_expired"->401;
    case "grant_denied","permission_denied","independent_checker_required","answer_recorder_other_job","own_access_forbidden"->403;
    case "not_found"->404;
    case "reception_cover_off","invalid_transition","stale_version","idempotency_collision","appeal_already_open",
         "already_settled","duplicate_entry","bill_already_claimed","bill_changed","writeoff_already_waiting","payer_active_suspend_first"->409;
    case "db_role_denied","billing_ledger_unavailable","payer_endpoint_not_configured","payer_gateway_failed"->503;
    default->422;
   };
   return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",e.code));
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
   int status=e instanceof DataIntegrityViolationException?409:503;
   return ResponseEntity.status(status).header("Cache-Control","no-store").body(
    Map.of("error",status==409?"integrity_violation":"insurance_database_unavailable"));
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
