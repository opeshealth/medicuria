package org.medicuria.specialty;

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
 * Starts the hand-off of specialty sessions to billing only when medicuria.specialty.billing.base-url (the operations service origin, where M19 runs) is set.
 * Unset, the sessions wait. A partial configuration stops start-up. Settings (env MEDICURIA_SPECIALTY_BILLING_*): BASE_URL, TOKEN_ENDPOINT, CLIENT_ID,
 * CLIENT_SECRET_FILE, AUDIENCE, SERVICE_ACTOR_ID, SCOPES (cell:facility,...), MAX_ATTEMPTS, RETRY_SECONDS, LEASE_SECONDS, BATCH, INTERVAL_SECONDS, TIMEOUT_SECONDS.
 */
@Configuration(proxyBeanMethods=false)
@ConditionalOnExpression("'${medicuria.specialty.billing.base-url:}'!=''")
public class SpecialtySessionRelayConfig{
 static String required(String v){if(v==null||v.isBlank())throw new IllegalStateException("m17_session_relay_incomplete");return v.strip();}
 static long number(String v){
  try{long n=Long.parseLong(required(v));if(n>=1)return n;}catch(NumberFormatException e){/* refused below */}
  throw new IllegalStateException("m17_session_relay_settings_invalid");
 }
 /** Reads the "cell:facility" pairs this relay serves; a malformed pair stops the start-up. */
 static List<SpecialtySessionRelay.Scope> scopes(String raw){
  List<SpecialtySessionRelay.Scope> out=new ArrayList<>();
  for(String part:required(raw).split(",",-1)){
   String[] p=part.strip().split(":",-1);
   if(p.length!=2)throw new IllegalStateException("m17_session_relay_scopes_invalid");
   try{out.add(new SpecialtySessionRelay.Scope(UUID.fromString(p[0].strip()),UUID.fromString(p[1].strip())));}
   catch(IllegalArgumentException e){throw new IllegalStateException("m17_session_relay_scopes_invalid");}
  }
  return out;
 }
 /**
  * Builds the relay from the deployment settings. A missing value stops the start-up. Redirects are never followed, so the service token stays with the
  * configured host.
  */
 @Bean SpecialtySessionRelay specialtySessionRelay(SpecialtyStore store,JdbcTemplate jdbc,JsonMapper json,Clock clock,
   @Value("${medicuria.specialty.billing.base-url}")String baseUrl,@Value("${medicuria.specialty.billing.token-endpoint:}")String tokenEndpoint,
   @Value("${medicuria.specialty.billing.client-id:}")String clientId,@Value("${medicuria.specialty.billing.client-secret-file:}")String secretFile,
   @Value("${medicuria.specialty.billing.audience:}")String audience,@Value("${medicuria.specialty.billing.service-actor-id:}")String actor,@Value("${medicuria.specialty.billing.scopes:}")String scopes,
   @Value("${medicuria.specialty.billing.max-attempts:}")String maxAttempts,@Value("${medicuria.specialty.billing.retry-seconds:}")String retry,@Value("${medicuria.specialty.billing.lease-seconds:}")String lease,
   @Value("${medicuria.specialty.billing.batch:}")String batch,@Value("${medicuria.specialty.billing.timeout-seconds:}")String timeoutSetting)throws java.io.IOException{
  Duration timeout=Duration.ofSeconds(number(timeoutSetting));
  String secret=Files.readString(Path.of(required(secretFile))).strip();
  if(secret.isEmpty())throw new IllegalStateException("m17_session_relay_incomplete");
  UUID serviceActor;
  try{serviceActor=UUID.fromString(required(actor));}catch(IllegalArgumentException e){throw new IllegalStateException("m17_session_relay_incomplete");}
  var http=HttpClient.newBuilder().connectTimeout(timeout).followRedirects(HttpClient.Redirect.NEVER).build();
  var bearer=new SpecialtySessionRelay.Bearer(URI.create(required(tokenEndpoint)),required(clientId),secret,required(audience),http,json,timeout,clock);
  return new SpecialtySessionRelay(store,jdbc,new SpecialtySessionRelay.Https(URI.create(baseUrl.strip()),bearer::forFacility,http,json,timeout),
   new SpecialtySessionRelay.Settings(serviceActor,scopes(scopes),(int)number(maxAttempts),Duration.ofSeconds(number(retry)),Duration.ofSeconds(number(lease)),(int)number(batch)),clock);
 }
 /**
  * Late and refused sessions told to a person, once a minute. Its own service identity with m37:create only. Unset, or without its secret file, sessions are
  * still handed over and the faults stay in the log: a missing message connection must not stop the clinic.
  */
 @Bean(destroyMethod="shutdownNow") ScheduledExecutorService specialtySessionNotices(SpecialtyStore store,JdbcTemplate jdbc,JsonMapper json,Clock clock,
   @Value("${medicuria.specialty.notices.base-url:}")String baseUrl,@Value("${medicuria.specialty.notices.token-endpoint:}")String tokenEndpoint,@Value("${medicuria.specialty.notices.client-id:}")String clientId,
   @Value("${medicuria.specialty.notices.client-secret-file:}")String secretFile,@Value("${medicuria.specialty.notices.audience:}")String audience,
   @Value("${medicuria.specialty.billing.service-actor-id:}")String actor,@Value("${medicuria.specialty.billing.scopes:}")String scopes,@Value("${MEDICURIA_HAND_OFF_LATE_MINUTES:}")String late){
  var worker=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m17-session-notices");t.setDaemon(true);return t;});
  var log=System.getLogger(SpecialtySessionNotices.class.getName());
  try{
   Duration patience=Duration.ofSeconds(5);
   String secret=Files.readString(Path.of(required(secretFile))).strip();
   var http=HttpClient.newBuilder().connectTimeout(patience).followRedirects(HttpClient.Redirect.NEVER).build();
   var bearer=new SpecialtySessionRelay.Bearer(URI.create(required(tokenEndpoint)),required(clientId),required(secret),required(audience),http,json,patience,clock);
   var notices=new SpecialtySessionNotices(SpecialtySessionNotices.database(store,jdbc,UUID.fromString(required(actor))),
    new SpecialtySessionNotices.Https(URI.create(required(baseUrl)),bearer::forFacility,http,json,patience),scopes(scopes),SpecialtySessionNotices.late(late),clock);
   worker.scheduleWithFixedDelay(()->{
    try{notices.runOnce();}catch(RuntimeException e){log.log(System.Logger.Level.ERROR,"m17 session fault check failed: "+e.getClass().getSimpleName());}
   },1,1,TimeUnit.MINUTES);
  }catch(java.io.IOException|RuntimeException e){log.log(System.Logger.Level.WARNING,"medicuria.specialty.notices.* is not configured: late or refused sessions are written in the log only");}
  return worker;
 }
 /** The payment question of a session (V111), with the same service identity. A person waits for the answer, so it is short. Not a hospital choice. */
 private static final Duration PATIENCE=Duration.ofSeconds(2);
 /** Builds the question to billing "is this session paid?", with a short waiting time because a person is waiting for the answer. */
 @Bean SpecialtyPlannedSessions.Payment specialtySessionPayment(JsonMapper json,Clock clock,@Value("${medicuria.specialty.billing.base-url}")String baseUrl,@Value("${medicuria.specialty.billing.token-endpoint:}")String tokenEndpoint,
   @Value("${medicuria.specialty.billing.client-id:}")String clientId,@Value("${medicuria.specialty.billing.client-secret-file:}")String secretFile,@Value("${medicuria.specialty.billing.audience:}")String audience)throws java.io.IOException{
  String secret=Files.readString(Path.of(required(secretFile))).strip();
  if(secret.isEmpty())throw new IllegalStateException("m17_session_relay_incomplete");
  var http=HttpClient.newBuilder().connectTimeout(PATIENCE).followRedirects(HttpClient.Redirect.NEVER).build();
  var bearer=new SpecialtySessionRelay.Bearer(URI.create(required(tokenEndpoint)),required(clientId),secret,required(audience),http,json,PATIENCE,clock);
  return new SpecialtySessionRelay.Question(URI.create(baseUrl.strip()),bearer::forFacility,http,json,PATIENCE);
 }
 @Bean(destroyMethod="shutdownNow") ScheduledExecutorService specialtySessionWorker(SpecialtySessionRelay relay,@Value("${medicuria.specialty.billing.interval-seconds:}")String intervalSetting){
  long interval=number(intervalSetting);
  var worker=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m17-session-billing");t.setDaemon(true);return t;});
  worker.scheduleWithFixedDelay(()->{
   try{relay.runOnce();}
   catch(RuntimeException e){System.getLogger(SpecialtySessionRelay.class.getName()).log(System.Logger.Level.ERROR,"m17 session round failed: "+e.getClass().getSimpleName());}
  },interval,interval,TimeUnit.SECONDS);
  return worker;
 }
}
