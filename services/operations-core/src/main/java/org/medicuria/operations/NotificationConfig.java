package org.medicuria.operations;

import java.net.*;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;

/**
 * Wiring only. Without medicuria.ops.notify.provider-url the dispatcher is FailClosed (explicit integration gate)
 * and without callback-keys the signed-receipt endpoint rejects everything.
 */
@Configuration(proxyBeanMethods=false)
public class NotificationConfig {
 @Bean NotificationDispatcher notificationDispatcher(
  @Value("${medicuria.ops.notify.provider-name:provider}")String name,
  @Value("${medicuria.ops.notify.provider-url:}")String url,
  @Value("${medicuria.ops.notify.allowed-hosts:}")String hosts,
  @Value("${medicuria.ops.notify.bearer:}")String bearer,JsonMapper json){
  if(url.isBlank())return new NotificationDispatcher.FailClosed();
  Set<String> allowed=new HashSet<>();
  for(String h:hosts.split(","))if(!h.isBlank())allowed.add(h.trim().toLowerCase(Locale.ROOT));
  return new HttpsNotificationDispatcher(name,URI.create(url),allowed,bearer,Duration.ofSeconds(3),Duration.ofSeconds(10),
   host->{try{return List.of(InetAddress.getAllByName(host));}catch(UnknownHostException e){throw new IllegalStateException("provider_endpoint_rejected");}},json);
 }
 @Bean NotificationRetryPolicy notificationRetryPolicy(){return NotificationRetryPolicy.standard();}
 /** Shared by all instances. The provider limit is the account ceiling shared by all facilities (V191); the others apply per minute within one cell and facility. every instance must be deployed with the same values. */
 @Bean NotificationRateLimiter notificationRateLimiter(OperationsStore store,JdbcTemplate jdbc,
  @Value("${medicuria.ops.notify.escalation-reserve-percent:20}")int reserve){return new NotificationRateLimiter(store,jdbc,reserve);}
 /** Format: keyId=base64secret(>=32 bytes),keyId2=... ; empty means callbacks are disabled (fail closed). */
 @Bean ProviderSignatures providerSignature(@Value("${medicuria.ops.notify.callback-keys:}")String spec){
  if(spec.isBlank())return new ProviderSignatures(Optional.empty());
  Map<String,byte[]> keys=new HashMap<>();
  for(String part:spec.split(",")){
   String[] kv=part.trim().split("=",2);
   if(kv.length!=2)throw new IllegalStateException("callback_keys_invalid");
   keys.put(kv[0],Base64.getDecoder().decode(kv[1]));
  }
  return new ProviderSignatures(Optional.of(new ProviderSignature(keys,Duration.ofMinutes(5))));
 }
 @Bean TransportTrackingService transportTrackingService(OperationsStore store,JdbcTemplate jdbc,JsonMapper json){
  return new TransportTrackingService(store,jdbc,json,Clock.systemUTC());
 }
 @Bean NotificationDeliveryService notificationDeliveryService(OperationsStore store,JdbcTemplate jdbc,
  OperationsConnectorService connector,NotificationDispatcher dispatcher,NotificationRetryPolicy retry,
  NotificationRateLimiter limiter,JsonMapper json,RecipientDirectory directory,OnDutyRoster roster,
  @Value("${medicuria.ops.notify.provider-per-minute:120}")int provider,
  @Value("${medicuria.ops.notify.tenant-per-minute:300}")int tenant,
  @Value("${medicuria.ops.notify.recipient-per-minute:6}")int recipient){
  return new NotificationDeliveryService(store,jdbc,connector,dispatcher,retry,limiter,json,Clock.systemUTC(),
   provider,tenant,recipient,directory,roster);
 }
 /**
  * Role recipients (role:KEY) are resolved through the M02 roster read model. Without roster-url and roster-token-dir every role message is
  * held and its escalation recorded (fail closed); nothing is dropped. The token directory holds one {facilityId}.jwt with m02:read.
  */
 @Bean OnDutyRoster onDutyRoster(@Value("${medicuria.ops.notify.roster-url:}")String url,
  @Value("${medicuria.ops.notify.roster-token-dir:}")String tokenDir,
  @Value("${medicuria.ops.notify.roster-timeout-seconds:5}")int timeout,
  // HR's published rota: with rota-url and rota-token-dir ({facilityId}.jwt with m24:shift_authority_read) alerts reach the people HR has on duty.
  @Value("${medicuria.ops.notify.rota-url:}")String rotaUrl,@Value("${medicuria.ops.notify.rota-token-dir:}")String rotaTokenDir,JsonMapper json){
  OnDutyRoster routes=url.isBlank()||tokenDir.isBlank()?OnDutyRoster.UNAVAILABLE
   :new OnDutyRoster.M02Http(URI.create(url),java.nio.file.Path.of(tokenDir),Duration.ofSeconds(timeout),json);
  if(rotaUrl.isBlank()||rotaTokenDir.isBlank())return routes;
  return new OnDutyRoster.WithPublished(routes,new OnDutyRoster.M24Http(URI.create(rotaUrl),java.nio.file.Path.of(rotaTokenDir),Duration.ofSeconds(timeout),json));
 }
 /** Staff via the workforce roster; patients via the M01 contact seam, which stays fail-closed until M01 exposes a contract. */
 @Bean RecipientDirectory.PatientContactResolver patientContactResolver(){return RecipientDirectory.PatientContactResolver.FAIL_CLOSED;}
 @Bean RecipientDirectory recipientDirectory(JdbcTemplate jdbc,RecipientDirectory.PatientContactResolver patients){
  return new RecipientDirectory.Scoped(jdbc,patients);
 }
}
