package org.medicuria.reliability;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import tools.jackson.databind.json.JsonMapper;

/**
 * Tells people when an automatic backup fails or does not pass its checks. The notice is an M37 message, created with a service token this
 * service asks from the issuer, for the recipient the deployment names (a staff id or role:KEY). One notice per target and day, and one per
 * failed backup: the command id is derived from them, so a retry every fifteen minutes does not send again. Without configuration nothing is
 * sent and the failure stays in the log and on the Backups screen.
 */
public final class BackupAlerts {
 private BackupAlerts(){}
 static final String TEMPLATE="M40_BACKUP_FAILED";
 private static final Logger LOG=LoggerFactory.getLogger(BackupAlerts.class);
 public interface Sink { boolean send(UUID facility,UUID commandId,String title,String reference); }

 @Configuration(proxyBeanMethods=false)
 static class Wiring {
  /**
   * Sends the notices about failed backups as messages. Without the connection settings nothing is sent and the failure shows on the Backups screen
   * only; the log says so.
   */
  @Bean Sink backupAlertSink(@Value("${medicuria.reliability.notify.origin:}")String origin,@Value("${medicuria.reliability.notify.token-endpoint:}")String endpoint,
   @Value("${medicuria.reliability.notify.client-id:}")String client,@Value("${medicuria.reliability.notify.client-secret-file:}")String secret,
   @Value("${medicuria.reliability.notify.audience:}")String audience,@Value("${medicuria.reliability.notify.recipient:}")String recipient,JsonMapper json,Clock clock){
   if(origin.isBlank()||endpoint.isBlank()||client.isBlank()||secret.isBlank()||audience.isBlank()||recipient.isBlank()){
    LOG.warn("medicuria.reliability.notify.* is not configured: a failed backup is shown on the Backups screen only and no M37 message is sent.");
    return (f,c,t,r)->false;
   }
   return new M37(origin,endpoint,client,Path.of(secret),audience,recipient,json,clock);
  }
 }

 static final class M37 implements Sink {
  private record Held(String token,Instant renewAt){}
  private final URI items,endpoint;private final String client,audience,recipient;private final Path secret;private final JsonMapper json;private final Clock clock;
  private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build();
  private final Map<UUID,Held> held=new ConcurrentHashMap<>();
  M37(String origin,String endpoint,String client,Path secret,String audience,String recipient,JsonMapper json,Clock clock){
   this.items=https(origin).resolve("/api/v1/operations/M37/items");this.endpoint=https(endpoint);
   if(!secret.isAbsolute())throw new IllegalArgumentException("notify client secret file");
   this.client=client;this.secret=secret;this.audience=audience;this.recipient=recipient;this.json=json;this.clock=clock;
  }
  private static URI https(String v){
   URI u=URI.create(v);
   if(!"https".equals(u.getScheme())||u.getHost()==null||u.getRawUserInfo()!=null||u.getRawQuery()!=null||u.getRawFragment()!=null)throw new IllegalArgumentException("HTTPS address required");
   return u;
  }
  private static String enc(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}
  /** The service token for this hospital, kept until one minute before it ends. */
  private String token(UUID facility)throws IOException,InterruptedException{
   Held h=held.get(facility);
   if(h!=null&&clock.instant().isBefore(h.renewAt()))return h.token();
   String password=Files.readString(secret,StandardCharsets.UTF_8).strip();
   if(password.isEmpty())throw new IOException("empty secret");
   String basic=Base64.getEncoder().encodeToString((enc(client)+":"+enc(password)).getBytes(StandardCharsets.UTF_8));
   var answer=http.send(HttpRequest.newBuilder(endpoint).timeout(Duration.ofSeconds(4)).header("Authorization","Basic "+basic).header("Accept","application/json")
    .header("Content-Type","application/x-www-form-urlencoded")
    .POST(HttpRequest.BodyPublishers.ofString("grant_type=client_credentials&audience="+enc(audience)+"&medicuria_facility="+enc(facility.toString()))).build(),HttpResponse.BodyHandlers.ofString());
   if(answer.statusCode()!=200)throw new IOException("token refused");
   var body=json.readTree(answer.body());
   String token=body.path("access_token").asString("");long life=body.path("expires_in").asLong(0);
   if(token.isBlank()||life<=60||life>900)throw new IOException("unusable token");
   held.put(facility,new Held(token,clock.instant().plusSeconds(life-60)));
   return token;
  }
  /** Sends one notice. Answers false when it was not delivered; it never stops the backup itself. */
  @Override public boolean send(UUID facility,UUID commandId,String title,String reference){
   try{
    String body=json.writeValueAsString(Map.of("recordType","MESSAGE","commandId",commandId.toString(),
     "fields",Map.of("title",title,"recipientRef",recipient,"templateRef",TEMPLATE,"channel","internal","severity","critical","escalationRef",reference)));
    var answer=http.send(HttpRequest.newBuilder(items).timeout(Duration.ofSeconds(4)).header("Authorization","Bearer "+token(facility)).header("Accept","application/json")
     .header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
    if(answer.statusCode()==401)held.remove(facility);
    // 409 superseded: M37 already took this command and the message has since moved on.
    boolean sent=answer.statusCode()==201||(answer.statusCode()==409&&answer.body().contains("idempotency_result_superseded"));
    if(!sent)LOG.warn("backup notice refused by M37: HTTP {}",answer.statusCode());
    return sent;
   }catch(InterruptedException e){Thread.currentThread().interrupt();return false;}
   catch(IOException|RuntimeException e){LOG.warn("backup notice not sent: {}",FailureWords.of(e));return false;}
  }
 }
}
