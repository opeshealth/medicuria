package org.medicuria.insurance;

import java.net.URI;
import java.net.http.HttpClient;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnExpression;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;

/**
 * Starts the programmes claim relay only when {@code medicuria.insurance.programmes.base-url} is set. Unset, submitted claims stay PENDING in claim_relay
 * and nothing leaves M20. A partial or invalid configuration stops start-up: a half-configured relay would look enabled and send nothing.
 * Settings (env MEDICURIA_INSURANCE_PROGRAMMES_*): BASE_URL, TOKEN_ENDPOINT, CLIENT_ID, CLIENT_SECRET_FILE, AUDIENCE, SERVICE_ACTOR_ID,
 * SCOPES (cell:facility,... the facilities this process relays for), SYNTHETIC (true|false), and the delivery settings MAX_ATTEMPTS, BACKOFF_SECONDS,
 * MAX_BACKOFF_SECONDS, LEASE_SECONDS, BATCH, INTERVAL_SECONDS, TIMEOUT_SECONDS.
 */
@Configuration(proxyBeanMethods=false)
@ConditionalOnExpression("'${medicuria.insurance.programmes.base-url:}'!=''")
public class ClaimProgrammesRelayConfig{
 /** Reads the "cell:facility" pairs this relay serves. A malformed or repeated pair stops the start-up, so a facility is never left out silently. */
 static List<ClaimProgrammesRelay.Scope> scopes(String raw){
  List<ClaimProgrammesRelay.Scope> out=new ArrayList<>();
  for(String part:raw.split(",",-1)){
   String[] p=part.strip().split(":",-1);
   if(p.length!=2)throw new IllegalStateException("m20_programmes_relay_scopes_invalid");
   try{out.add(new ClaimProgrammesRelay.Scope(UUID.fromString(p[0].strip()),UUID.fromString(p[1].strip())));}
   catch(IllegalArgumentException e){throw new IllegalStateException("m20_programmes_relay_scopes_invalid");}
  }
  if(new HashSet<>(out).size()!=out.size())throw new IllegalStateException("m20_programmes_relay_scopes_invalid");
  return out;
 }
 static long seconds(String v){
  try{return Long.parseLong(required(v));}catch(NumberFormatException e){throw new IllegalStateException("m20_programmes_relay_settings_invalid");}
 }
 static String required(String v){if(v==null||v.isBlank())throw new IllegalStateException("m20_programmes_relay_incomplete");return v.strip();}

 /**
  * Builds the relay from the deployment settings. Any missing or inconsistent value stops the start-up instead of running half configured. Redirects are
  * never followed, so the service token stays with the configured host.
  */
 @Bean ClaimProgrammesRelay claimProgrammesRelay(InsuranceStore store,JdbcTemplate jdbc,JsonMapper json,Clock clock,
   @Value("${medicuria.insurance.programmes.base-url}")String baseUrl,@Value("${medicuria.insurance.programmes.token-endpoint:}")String tokenEndpoint,
   @Value("${medicuria.insurance.programmes.client-id:}")String clientId,@Value("${medicuria.insurance.programmes.client-secret-file:}")String secretFile,
   @Value("${medicuria.insurance.programmes.audience:}")String audience,@Value("${medicuria.insurance.programmes.service-actor-id:}")String actor,
   @Value("${medicuria.insurance.programmes.scopes:}")String scopes,@Value("${medicuria.insurance.programmes.synthetic:}")String synthetic,
   @Value("${medicuria.insurance.programmes.max-attempts}")int maxAttempts,@Value("${medicuria.insurance.programmes.backoff-seconds:}")String backoffSetting,
   @Value("${medicuria.insurance.programmes.max-backoff-seconds:}")String maxBackoffSetting,@Value("${medicuria.insurance.programmes.lease-seconds:}")String leaseSetting,
   @Value("${medicuria.insurance.programmes.batch}")int batch,@Value("${medicuria.insurance.programmes.timeout-seconds:}")String timeoutSetting)throws java.io.IOException{
  long backoff=seconds(backoffSetting),maxBackoff=seconds(maxBackoffSetting),lease=seconds(leaseSetting),timeout=seconds(timeoutSetting);
  BillingLedgerConfig.validate(baseUrl.strip());BillingLedgerConfig.validate(required(tokenEndpoint));
  if(!Set.of("true","false").contains(required(synthetic)))throw new IllegalStateException("m20_programmes_relay_incomplete");
  String secret=Files.readString(Path.of(required(secretFile))).strip();
  if(secret.isEmpty())throw new IllegalStateException("m20_programmes_relay_incomplete");
  UUID serviceActor;
  try{serviceActor=UUID.fromString(required(actor));}catch(IllegalArgumentException e){throw new IllegalStateException("m20_programmes_relay_incomplete");}
  if(backoff<1||maxBackoff<backoff||lease<1||timeout<1)throw new IllegalStateException("m20_programmes_relay_settings_invalid");
  var http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(timeout)).followRedirects(HttpClient.Redirect.NEVER).build();
  var bearer=new ServicePrincipalBillingLedgerBearer(URI.create(tokenEndpoint.strip()),required(clientId),secret,required(audience),http,clock::instant);
  return new ClaimProgrammesRelay(store,jdbc,json,new ClaimProgrammesRelay.Https(URI.create(baseUrl.strip()),bearer::forFacility,http,json,Duration.ofSeconds(timeout)),
   new ClaimProgrammesRelay.Settings(serviceActor,scopes(required(scopes)),Boolean.parseBoolean(synthetic),maxAttempts,Duration.ofSeconds(backoff),Duration.ofSeconds(maxBackoff),
    Duration.ofSeconds(lease),batch),clock);
 }
 @Bean(destroyMethod="shutdownNow") ScheduledExecutorService claimProgrammesRelayWorker(ClaimProgrammesRelay relay,@Value("${medicuria.insurance.programmes.interval-seconds:}")String intervalSetting){
  long interval=seconds(intervalSetting);
  if(interval<1)throw new IllegalStateException("m20_programmes_relay_settings_invalid");
  var worker=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m20-programmes-claim-relay");t.setDaemon(true);return t;});
  worker.scheduleWithFixedDelay(()->{
   try{relay.runOnce();}
   catch(RuntimeException e){System.getLogger(ClaimProgrammesRelay.class.getName()).log(System.Logger.Level.ERROR,"claim relay round failed: "+e.getClass().getSimpleName());}
  },interval,interval,TimeUnit.SECONDS);
  return worker;
 }
}
