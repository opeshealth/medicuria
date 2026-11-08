package org.synqoria.insurance;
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
@SpringBootApplication
public class InsuranceApplication{
 public static void main(String[] args){SpringApplication.run(InsuranceApplication.class,args);}
 @Bean Clock clock(){return Clock.systemUTC();}
 /** Fail-closed defaults. A deployment replaces them by defining its own bean (M19 ledger adapter, a configured payer gateway). */
 @Bean @org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean BillingLedgerPort billingLedger(){return new BillingLedgerPort.Unavailable();}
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
  "m20:coverage","m20:eligibility","m20:auth_request","m20:auth_record","m20:claim_prepare","m20:claim_validate",
  "m20:claim_submit","m20:adjudicate","m20:adjudicate_confirm","m20:appeal","m20:appeal_record","m20:settle","m20:cancel");
 public static final class Problem extends RuntimeException{
  public final String code;
  public Problem(String code){super(code);this.code=code;}
 }
 public static Actor actor(Jwt jwt,Instant now){
  try{
   if(jwt==null)throw new Problem("identity_denied");
   UUID id=UUID.fromString(jwt.getSubject());
   UUID cell=UUID.fromString(jwt.getClaimAsString("synqoria_cell"));
   UUID facility=UUID.fromString(jwt.getClaimAsString("synqoria_facility"));
   List<String> perms=jwt.getClaimAsStringList("synqoria_permissions");
   if(perms==null||perms.size()<1||perms.size()>64||new HashSet<>(perms).size()!=perms.size()
     ||!PERMISSIONS.containsAll(perms))throw new Problem("grant_denied");
   Number exp=jwt.getClaim("synqoria_grant_expires");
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
    .oauth2ResourceServer(o->o.jwt(Customizer.withDefaults()));
   return http.build();
  }
  @Bean JwtDecoder decoder(@Value("${synqoria.insurance.issuer}")String issuer,
      @Value("${synqoria.insurance.audience}")String audience){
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
  @ExceptionHandler(Problem.class)
  ResponseEntity<Map<String,String>> problem(Problem e){
   int status=switch(e.code){
    case "identity_denied","grant_expired"->401;
    case "grant_denied","permission_denied","independent_checker_required"->403;
    case "not_found"->404;
    case "invalid_transition","stale_version","idempotency_collision","appeal_already_open",
         "already_settled","duplicate_entry"->409;
    case "db_role_denied","billing_ledger_unavailable","payer_endpoint_not_configured","payer_gateway_failed"->503;
    default->422;
   };
   return ResponseEntity.status(status).header("Cache-Control","no-store").body(Map.of("error",e.code));
  }
  @ExceptionHandler({IllegalArgumentException.class,HttpMessageNotReadableException.class})
  ResponseEntity<Map<String,String>> malformed(Exception e){
   return ResponseEntity.badRequest().body(Map.of("error","malformed_request"));
  }
  @ExceptionHandler(DataAccessException.class)
  ResponseEntity<Map<String,String>> db(DataAccessException e){
   int status=e instanceof DataIntegrityViolationException?409:503;
   return ResponseEntity.status(status).header("Cache-Control","no-store").body(
    Map.of("error",status==409?"integrity_violation":"insurance_database_unavailable"));
  }
 }
}
