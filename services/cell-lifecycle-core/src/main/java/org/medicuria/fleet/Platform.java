package org.medicuria.fleet;

import java.time.Clock;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.SpringApplication;
import org.springframework.boot.autoconfigure.SpringBootApplication;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.context.annotation.ComponentScan;
import org.springframework.context.annotation.FilterType;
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
import org.medicuria.fleet.domain.Domain.*;

/** Separate hospital-cell M39 management-plane service. It never writes clinical, identity or allergy authorities. */
@SpringBootApplication
@ComponentScan(basePackages="org.medicuria.fleet",
 excludeFilters=@ComponentScan.Filter(type=FilterType.REGEX,
  pattern="org\\.medicuria\\.fleet\\.edge\\..*"))
public class Platform {
 /**
  * One program, three uses, chosen by a setting: the management service, the gateway in front of the installations, or the worker that carries write
  * orders to the databases.
  */
 public static void main(String[] args){
  String mode=System.getenv().getOrDefault("MEDICURIA_FLEET_PROCESS_MODE","management");
  switch(mode){
   case "management" -> SpringApplication.run(Platform.class,args);
   case "edge" -> SpringApplication.run(org.medicuria.fleet.edge.EdgeGatewayApp.class,args);
   case "cell-epoch-worker" -> org.medicuria.fleet.edge.CellEpochWorker.launch();
   default -> throw new IllegalStateException("unsupported_fleet_process_mode");
  }
 }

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
   List<String> scope=jwt.getClaimAsStringList("medicuria_tenant_scope");     // absent = platform-wide operator; present = only these tenants
   Set<UUID> tenants=new HashSet<>();
   if(scope!=null){if(scope.isEmpty()||scope.size()>200)throw new Violation("grant_denied");for(String ts:scope)tenants.add(UUID.fromString(ts));}
   String fenceCell=jwt.getClaimAsString("medicuria_fence_cell");             // the one hospital cell of an epoch worker token
   return new Actor(id,cell,facility,distinct,tenants,fenceCell==null?null:UUID.fromString(fenceCell));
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
  @Bean JwtDecoder hrJwtDecoder(@Value("${medicuria.fleet.issuer}")String issuer,
    @Value("${medicuria.fleet.audience}")String audience){
   if(!issuer.startsWith("https://")||issuer.length()>512||audience.isBlank()||audience.length()>180)
    throw new IllegalStateException("fleet_oidc_not_configured");
   JwtDecoder delegate=JwtDecoders.fromIssuerLocation(issuer);
   if(!(delegate instanceof NimbusJwtDecoder d))throw new IllegalStateException("fleet_oidc_decoder_unavailable");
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
    case "stale_version","idempotency_collision","duplicate_record","invalid_transition","cell_not_configurable","stale_placement_epoch","not_qualified","incompatible_release","evidence_mismatch","verification_failed","irreversible","rollout_stopped","integrity_violation","lag_too_high","route_in_migration","stage_not_open","stage_incomplete","health_gate_failed","qualification_incomplete","migration_in_progress","residency_violation","cell_fence_pending","cell_databases_invalid"->HttpStatus.CONFLICT;
    case "route_unavailable"->HttpStatus.SERVICE_UNAVAILABLE;
    case "database_role_denied"->HttpStatus.SERVICE_UNAVAILABLE;
    case "identity_denied","grant_expired"->HttpStatus.UNAUTHORIZED;
    case "permission_denied","grant_denied","approver_must_be_independent","completer_must_be_independent","second_person_required","tenant_scope_denied","cell_scope_denied"->HttpStatus.FORBIDDEN;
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
  @ExceptionHandler(DataAccessException.class)
  public ResponseEntity<Map<String,Object>> unavailable(DataAccessException e){
   logFailure(e);
   return ResponseEntity.status(HttpStatus.SERVICE_UNAVAILABLE).body(Map.of("error","fleet_unavailable","details",List.of()));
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
