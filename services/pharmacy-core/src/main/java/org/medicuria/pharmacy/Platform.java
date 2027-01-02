package org.medicuria.pharmacy;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.boot.web.servlet.FilterRegistrationBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.Ordered;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataIntegrityViolationException;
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
import org.medicuria.pharmacy.Domain.*;

/** Independent M13 service (GATED BUILD, Issue #71). Never writes M22 stores, M08 orders or M07 safety state. */
@SpringBootApplication
public class Platform {
 public static void main(String[] args){
  if(args.length>0&&"feed-relay".equals(args[0])){FeedRelayMain.launch(Arrays.copyOfRange(args,1,args.length));return;} // same image, no Spring context
  SpringApplication.run(Platform.class,args);
 }

 @Bean Clock clock(){return Clock.systemUTC();}
 @Bean PharmacyModuleGate pharmacyModuleGate(){return PharmacyModuleGate.fromEnvironment();}
 /** Selected only by configuration: with no MEDICURIA_M13_M08_BASE_URL this is the refusing implementation. */
 @Bean ReleaseAuthority releaseAuthority(PharmacyModuleGate gate,Clock clock,tools.jackson.databind.json.JsonMapper json,@Value("${medicuria.pharmacy.issuer}")String issuer){
  return HttpReleaseAuthority.select(System::getenv,gate,clock,json,issuer);
 }
 /** The medicines list, asked for the codes that name one medicine. Not connected without MEDICURIA_M13_M30_BASE_URL. */
 @Bean MedicineList medicineList(Clock clock,tools.jackson.databind.json.JsonMapper json,@Value("${medicuria.pharmacy.issuer}")String issuer){
  return HttpMedicineList.select(System::getenv,clock,json,issuer);
 }
 /** Whether a prescription is paid, asked of billing. Not connected without MEDICURIA_M13_M19_BASE_URL: then no hand-over waits for a payment. */
 @Bean MedicinePayments medicinePayments(Clock clock,tools.jackson.databind.json.JsonMapper json,@Value("${medicuria.pharmacy.issuer}")String issuer){
  return HttpMedicinePayments.select(System::getenv,clock,json,issuer);
 }
 /** The bill of a sale without a prescription, made and read at billing. Not connected without MEDICURIA_M13_M19_BASE_URL: then nothing is sold at the counter. */
 @Bean CounterSaleBilling counterSaleBilling(Clock clock,tools.jackson.databind.json.JsonMapper json,@Value("${medicuria.pharmacy.issuer}")String issuer){
  return HttpCounterSaleBilling.select(System::getenv,clock,json,issuer);
 }
 /** Whether anybody holds the jobs a hospital picks. Not connected without MEDICURIA_M13_STAFF_IDENTITY_*: then a pick is saved unasked. */
 @Bean(destroyMethod="close") PickedJobHolders pickedJobHolders(Db db,PharmacyModuleGate gate){return PickedJobHolders.select(System::getenv).copying(db,gate);}
 /** Checks the second person's own confirmation at the hand-over. Without MEDICURIA_M13_WITNESS_PROOF_KEY_FILE a medicine that needs a witness is refused. */
 @Bean WitnessPin witnessPin(){return WitnessPin.select(System::getenv);}
 @Bean FilterRegistrationBean<PharmacyModuleGate.Filter> pharmacyGateFilter(PharmacyModuleGate gate){return gateRegistration(gate);}

 public static FilterRegistrationBean<PharmacyModuleGate.Filter> gateRegistration(PharmacyModuleGate gate){
  var registration=new FilterRegistrationBean<>(new PharmacyModuleGate.Filter(gate));
  registration.setOrder(Ordered.HIGHEST_PRECEDENCE);
  return registration;
 }

 /**
  * The rights of this service that the token carries. A right this service does not know (another service's, or one of a newer or older release) is left
  * out and named in the log once: it gives nothing, and it does not take the person's other rights away. Without any known right the answer is grant_denied.
  */
 private static final Set<String> UNKNOWN_SEEN=java.util.concurrent.ConcurrentHashMap.newKeySet();
 /**
  * Keeps the rights this service knows and logs each unknown one once, so a newer sign-in service does not lock people out. No known right at all is
  * refused.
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
   String tenantClaim=jwt.getClaimAsString("tenant_id"); // the issuer's mapping of this cell to clinical-core's tenant; absent means this actor can never reach M08
   return new Actor(id,cell,facility,distinct,tenantClaim==null?null:UUID.fromString(tenantClaim),jwt.getTokenValue(),Domain.Jobs.of(jwt.getClaims().get("medicuria_jobs")));
  }catch(IllegalArgumentException|NullPointerException e){throw new Violation("identity_denied");}
 }

 @Configuration(proxyBeanMethods=false)
 @EnableWebSecurity
 public static class Security {
  @Bean SecurityFilterChain pharmacyChain(HttpSecurity http)throws Exception{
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
  @Bean JwtDecoder pharmacyJwtDecoder(@Value("${medicuria.pharmacy.issuer}")String issuer,@Value("${medicuria.pharmacy.audience}")String audience){
   if(!issuer.startsWith("https://")||issuer.length()>512||audience.isBlank()||audience.length()>180)
    throw new IllegalStateException("pharmacy_oidc_not_configured");
   JwtDecoder delegate=JwtDecoders.fromIssuerLocation(issuer);
   if(!(delegate instanceof NimbusJwtDecoder d))throw new IllegalStateException("pharmacy_oidc_decoder_unavailable");
   d.setJwtValidator(validator(issuer,audience));
   return d;
  }
  /** The exchanged clinical-core token is an RFC 9068 access token (typ at+jwt, the profile clinical-core requires), so it takes its own type check; everything else is the same. */
  public static OAuth2TokenValidator<Jwt> exchangedTokenValidator(String issuer,String audience){
   OAuth2TokenValidator<Jwt> aud=jwt->jwt.getAudience()!=null&&jwt.getAudience().contains(audience)
    ?OAuth2TokenValidatorResult.success()
    :OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token","invalid_audience",null));
   OAuth2TokenValidator<Jwt> type=jwt->"at+jwt".equals(jwt.getHeaders().get("typ"))
    ?OAuth2TokenValidatorResult.success()
    :OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token","invalid_type",null));
   return new DelegatingOAuth2TokenValidator<>(new JwtTimestampValidator(),new JwtIssuerValidator(issuer),aud,type);
  }
  public static OAuth2TokenValidator<Jwt> validator(String issuer,String audience){
   OAuth2TokenValidator<Jwt> aud=jwt->jwt.getAudience()!=null&&jwt.getAudience().contains(audience)
    ?OAuth2TokenValidatorResult.success()
    :OAuth2TokenValidatorResult.failure(new OAuth2Error("invalid_token","invalid_audience",null));
   return new DelegatingOAuth2TokenValidator<>(JwtValidators.createDefaultWithIssuer(issuer),aud);
  }
 }

 @RestControllerAdvice
 public static class Errors {
  /** The HTTP status of each refusal code. A code that is not named here is 409. */
  static HttpStatus status(String code){
   return switch(code){
    case "not_found"->HttpStatus.NOT_FOUND;
    case "module_not_authorized","release_authority_unavailable","release_outcome_unknown","service_token_unavailable","database_role_denied","allergy_status_unread","substitute_check_unavailable","witness_pin_unavailable",PickedJobHolders.UNREAD->HttpStatus.SERVICE_UNAVAILABLE;
    case "identity_denied","grant_expired"->HttpStatus.UNAUTHORIZED;
    case "permission_denied","grant_denied","service_access_denied","tenant_not_mapped","tenant_mapping_mismatch","reviewer_must_be_independent","approver_must_be_independent",
     "resolver_must_be_independent","release_approver_must_be_independent","witness_must_be_independent","reconciler_must_be_independent","controlled_needs_two_people","job_not_picked",
     "pharmacist_required","technician_dispensing_off","allergy_needs_pharmacist","witness_pin_refused","witness_not_confirmed"->HttpStatus.FORBIDDEN;
    case "invalid_quantity","invalid_code","invalid_text","invalid_configuration","controlled_needs_witness","controlled_by_name","substitution_dose_required","idempotency_key_required","malformed_request",PickedJobHolders.NOBODY->HttpStatus.UNPROCESSABLE_ENTITY;
    default->HttpStatus.CONFLICT;
   };
  }
  private static ResponseEntity<Map<String,Object>> reply(HttpStatus status,String code,List<String> details){
   return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",code,"details",details));
  }
  @ExceptionHandler(Violation.class)
  public ResponseEntity<Map<String,Object>> violation(Violation v){return reply(status(v.code()),v.code(),v.details());}
  @ExceptionHandler(DuplicateKeyException.class)
  public ResponseEntity<Map<String,Object>> duplicate(DuplicateKeyException e){return reply(HttpStatus.CONFLICT,"duplicate_record",List.of());}
  @ExceptionHandler(DataIntegrityViolationException.class)
  public ResponseEntity<Map<String,Object>> integrity(DataIntegrityViolationException e){return reply(HttpStatus.CONFLICT,"integrity_violation",List.of());}
  @ExceptionHandler({HttpMessageNotReadableException.class,IllegalArgumentException.class})
  public ResponseEntity<Map<String,Object>> malformed(Exception e){return reply(HttpStatus.BAD_REQUEST,"malformed_request",List.of());}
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
  public ResponseEntity<Map<String,Object>> unavailable(DataAccessException e){logFailure(e);return reply(HttpStatus.SERVICE_UNAVAILABLE,"pharmacy_unavailable",List.of());}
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
