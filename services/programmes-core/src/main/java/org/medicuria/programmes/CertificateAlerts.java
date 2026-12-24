package org.medicuria.programmes;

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
import org.springframework.stereotype.Component;
import org.medicuria.programmes.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Tells the two people who set up the active OHN connection, and the OHN connection administrator role, when its client certificate is about to expire, has expired or cannot be read.
 * One M37 internal message per recipient and stage (warning period, seven days, one day, expired, unreadable), so nobody is told the same thing twice.
 * The message carries a fixed title only: no address, key or certificate content. If M37 cannot take it, the same message is offered again on the next pass.
 */
@Component
public class CertificateAlerts {
 /** Hands one message to M37. False when M37 is not connected or does not take it; the caller tries again later. */
 public interface Sink { boolean send(Actor a,UUID commandId,String recipient,String title,String severity,String reference); }
 private static final Logger LOG=LoggerFactory.getLogger(CertificateAlerts.class);
 /** The M37 role that also gets every notice, so it still arrives when both people have left. The hospital routes it to staff in M37 (two people); until then M37 holds the message and raises it to its escalation readers. */
 public static final String ROLE="role:OHN_CONNECTION_ADMIN";
 private record Due(String stage,String title,String severity,String reference,List<UUID> people,String key){}
 private final Db db;private final Governance governance;private final Sink sink;
 private final Set<UUID> handed=ConcurrentHashMap.newKeySet();
 public CertificateAlerts(Db db,Governance governance,Sink sink){this.db=db;this.governance=governance;this.sink=sink;}

 /** How urgent the warning is; null when the certificate needs none. */
 static String stage(String state,Long daysLeft){
  return switch(state){
   case "EXPIRED"->"EXPIRED";
   case "UNREADABLE"->"UNREADABLE";
   case "EXPIRING"->daysLeft<=1?"ONE_DAY":daysLeft<=7?"SEVEN_DAYS":"WARNING";
   default->null;
  };
 }
 static String title(String stage){
  return switch(stage){
   case "EXPIRED"->"OHN connection certificate has expired: sending to OHN will fail until it is replaced";
   case "UNREADABLE"->"OHN connection certificate cannot be read: check the certificate file";
   case "ONE_DAY"->"OHN connection certificate expires within one day";
   case "SEVEN_DAYS"->"OHN connection certificate expires within seven days";
   default->"OHN connection certificate is about to expire";
  };
 }

 /** One pass for one facility. Returns how many messages M37 took in this pass. */
 public int check(Actor a){
  Due due=db.scoped(a,()->Optional.ofNullable(due(a))).orElse(null);
  if(due==null)return 0;
  int taken=0;
  var recipients=new ArrayList<String>();
  for(UUID p:due.people())recipients.add(p.toString());
  recipients.add(ROLE);
  for(String person:recipients){
   UUID command=UUID.nameUUIDFromBytes(("ohn-certificate|"+a.facility()+"|"+due.key()+"|"+person).getBytes(StandardCharsets.UTF_8));
   if(handed.contains(command))continue;
   boolean ok;
   try{ok=sink.send(a,command,person,due.title(),due.severity(),due.reference());}catch(RuntimeException e){ok=false;}
   if(ok){handed.add(command);taken++;}
   else LOG.warn("OHN certificate notice ({}) of facility {} was not taken by M37; it is offered again",due.stage(),a.facility());
  }
  return taken;
 }

 /**
  * The warning that is due now, or null. It goes to the people who made and approved the connection. The last part of the key makes each stage warn
  * once.
  */
 private Due due(Actor a){
  if(FacilitySettings.current(db).get("certificate_notify")!=1)return null;
  var c=Governance.active(db);
  if(c==null)return null;
  var cert=governance.certificate(a,(String)c.get("certificateRef"));
  String stage=stage((String)cert.get("state"),(Long)cert.get("daysLeft"));
  if(stage==null)return null;
  var people=new ArrayList<UUID>();
  for(String k:List.of("createdBy","approvedBy"))if(c.get(k) instanceof UUID u&&!people.contains(u))people.add(u);
  boolean urgent=!stage.equals("WARNING");
  // A renewed certificate has another expiry date, so its warnings start again.
  return new Due(stage,title(stage),urgent?"HIGH":"NORMAL","programmes:connection/"+c.get("id")+"/certificate",people,c.get("id")+"|"+cert.get("expiresAt")+"|"+stage);
 }

 @Configuration(proxyBeanMethods=false)
 static class Wiring {
  @Bean Sink certificateAlertSink(@Value("${medicuria.programmes.notify.origin:}")String origin,@Value("${medicuria.programmes.notify.token-endpoint:}")String endpoint,
   @Value("${medicuria.programmes.notify.client-id:}")String client,@Value("${medicuria.programmes.notify.client-secret-file:}")String secret,
   @Value("${medicuria.programmes.notify.audience:}")String audience,JsonMapper json,Clock clock){
   if(origin.isBlank()||endpoint.isBlank()||client.isBlank()||secret.isBlank()||audience.isBlank()){
    LOG.warn("medicuria.programmes.notify.* is not configured: certificate expiry is shown on the connection screen only and no M37 message is sent.");
    return (a,id,recipient,title,severity,reference)->false;
   }
   return new M37(origin,endpoint,client,Path.of(secret),audience,json,clock);
  }
 }

 /** HTTPS to M37 with a short-lived service token from the hospital's issuer (client credentials). The token is held in memory and the secret is read again for each renewal. */
 static final class M37 implements Sink {
  private record Held(String token,Instant renewAt){}
  private final URI items,endpoint;private final String client,audience;private final Path secret;private final JsonMapper json;private final Clock clock;
  private final HttpClient http=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER).build();
  private final Map<UUID,Held> held=new ConcurrentHashMap<>();
  M37(String origin,String endpoint,String client,Path secret,String audience,JsonMapper json,Clock clock){
   this.items=https(origin).resolve("/api/v1/operations/M37/items");this.endpoint=https(endpoint);
   if(!secret.isAbsolute())throw new IllegalArgumentException("notify client secret file");
   this.client=client;this.secret=secret;this.audience=audience;this.json=json;this.clock=clock;
  }
  private static URI https(String v){
   URI u=URI.create(v);
   if(!"https".equals(u.getScheme())||u.getHost()==null||u.getRawUserInfo()!=null||u.getRawQuery()!=null||u.getRawFragment()!=null)throw new IllegalArgumentException("HTTPS address required");
   return u;
  }
  private static String enc(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}
  /** A token for the notification service, renewed a minute before it ends. */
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
  @Override public boolean send(Actor a,UUID commandId,String recipient,String title,String severity,String reference){
   try{
    String body=json.writeValueAsString(Map.of("recordType","MESSAGE","commandId",commandId.toString(),
     "fields",Map.of("title",title,"recipientRef",recipient,"templateRef","OHN_CERTIFICATE_EXPIRY","channel","internal","severity",severity,"escalationRef",reference)));
    var answer=http.send(HttpRequest.newBuilder(items).timeout(Duration.ofSeconds(4)).header("Authorization","Bearer "+token(a.facility())).header("Accept","application/json")
     .header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
    if(answer.statusCode()==401)held.remove(a.facility());
    // 409 superseded: M37 already took this command and the message has since moved on.
    return answer.statusCode()==201||(answer.statusCode()==409&&answer.body().contains("idempotency_result_superseded"));
   }catch(InterruptedException e){Thread.currentThread().interrupt();return false;}
   catch(IOException|RuntimeException e){return false;}
  }
 }
}
