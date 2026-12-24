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
 * Starts the payer_chase_days reminder relay only when medicuria.insurance.reminders.base-url (the operations service origin, where M37 runs) is set. Unset, no reminder
 * is raised and nothing leaves M20. A partial configuration stops start-up. Settings (env MEDICURIA_INSURANCE_REMINDERS_*): BASE_URL, TOKEN_ENDPOINT, CLIENT_ID,
 * CLIENT_SECRET_FILE, AUDIENCE, SERVICE_ACTOR_ID, SCOPES (cell:facility,...), MAX_ATTEMPTS, RETRY_SECONDS, LEASE_SECONDS, BATCH, INTERVAL_SECONDS, TIMEOUT_SECONDS.
 */
@Configuration(proxyBeanMethods=false)
@ConditionalOnExpression("'${medicuria.insurance.reminders.base-url:}'!=''")
public class RegisterReminderRelayConfig{
 static String required(String v){if(v==null||v.isBlank())throw new IllegalStateException("m20_reminder_relay_incomplete");return v.strip();}
 static long number(String v){try{return Long.parseLong(required(v));}catch(NumberFormatException e){throw new IllegalStateException("m20_reminder_relay_settings_invalid");}}
 /** Reads the "cell:facility" pairs this relay serves; a malformed pair stops the start-up. */
 static List<RegisterReminderRelay.Scope> scopes(String raw){
  List<RegisterReminderRelay.Scope> out=new ArrayList<>();
  for(String part:required(raw).split(",",-1)){
   String[] p=part.strip().split(":",-1);
   if(p.length!=2)throw new IllegalStateException("m20_reminder_relay_scopes_invalid");
   try{out.add(new RegisterReminderRelay.Scope(UUID.fromString(p[0].strip()),UUID.fromString(p[1].strip())));}
   catch(IllegalArgumentException e){throw new IllegalStateException("m20_reminder_relay_scopes_invalid");}
  }
  return out;
 }
 /**
  * Builds the relay from the deployment settings. A missing value stops the start-up. Redirects are never followed, so the service token stays with the
  * configured host.
  */
 @Bean RegisterReminderRelay registerReminderRelay(InsuranceStore store,InsuranceRegisterStore registers,JdbcTemplate jdbc,JsonMapper json,Clock clock,
   @Value("${medicuria.insurance.reminders.base-url}")String baseUrl,@Value("${medicuria.insurance.reminders.token-endpoint:}")String tokenEndpoint,
   @Value("${medicuria.insurance.reminders.client-id:}")String clientId,@Value("${medicuria.insurance.reminders.client-secret-file:}")String secretFile,
   @Value("${medicuria.insurance.reminders.audience:}")String audience,@Value("${medicuria.insurance.reminders.service-actor-id:}")String actor,@Value("${medicuria.insurance.reminders.scopes:}")String scopes,
   @Value("${medicuria.insurance.reminders.max-attempts:}")String maxAttempts,@Value("${medicuria.insurance.reminders.retry-seconds:}")String retry,@Value("${medicuria.insurance.reminders.lease-seconds:}")String lease,
   @Value("${medicuria.insurance.reminders.batch:}")String batch,@Value("${medicuria.insurance.reminders.timeout-seconds:}")String timeoutSetting)throws java.io.IOException{
  long timeout=number(timeoutSetting);
  String secret=Files.readString(Path.of(required(secretFile))).strip();
  if(secret.isEmpty()||timeout<1)throw new IllegalStateException("m20_reminder_relay_incomplete");
  UUID serviceActor;
  try{serviceActor=UUID.fromString(required(actor));}catch(IllegalArgumentException e){throw new IllegalStateException("m20_reminder_relay_incomplete");}
  var http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(timeout)).followRedirects(HttpClient.Redirect.NEVER).build();
  var bearer=new ServicePrincipalBillingLedgerBearer(URI.create(required(tokenEndpoint)),required(clientId),secret,required(audience),http,clock::instant);
  return new RegisterReminderRelay(store,registers,jdbc,new RegisterReminderRelay.Https(URI.create(baseUrl.strip()),bearer::forFacility,http,json,Duration.ofSeconds(timeout)),
   new RegisterReminderRelay.Settings(serviceActor,scopes(scopes),(int)number(maxAttempts),Duration.ofSeconds(number(retry)),Duration.ofSeconds(number(lease)),(int)number(batch)),clock);
 }
 @Bean(destroyMethod="shutdownNow") ScheduledExecutorService registerReminderWorker(RegisterReminderRelay relay,@Value("${medicuria.insurance.reminders.interval-seconds:}")String intervalSetting){
  long interval=number(intervalSetting);
  if(interval<1)throw new IllegalStateException("m20_reminder_relay_settings_invalid");
  var worker=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m20-register-reminders");t.setDaemon(true);return t;});
  worker.scheduleWithFixedDelay(()->{
   try{relay.runOnce();}
   catch(RuntimeException e){System.getLogger(RegisterReminderRelay.class.getName()).log(System.Logger.Level.ERROR,"m20 reminder round failed: "+e.getClass().getSimpleName());}
  },interval,interval,TimeUnit.SECONDS);
  return worker;
 }
}
