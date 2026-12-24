package org.medicuria.scheduling;

import java.io.IOException;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import java.time.*;
import java.util.*;
import javax.net.ssl.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.scheduling.SchedulingApplication.*;

/**
 * Hands reception's messages (V573) to the notification service, after the pass over HR's feed and outside its transaction. A try that fails is
 * made again, later each time; the notice id is the command id there, so a repeat after a lost answer makes no second message.
 *
 * <p>Deployment values: MEDICURIA_SCHEDULING_NOTICES_BASE_URL (unset: off, the list on the page still works), _TOKEN_ENDPOINT, _CLIENT_ID,
 * _CLIENT_SECRET_FILE, _AUDIENCE and _CA_FILE (the hospital's own certificate authority, optional). The principal holds m37:create only.
 */
@Component
public class DeskNotices {
 private static final System.Logger LOG=System.getLogger(DeskNotices.class.getName());
 private static final String T="medicuria_schedule.desk_notices";
 enum Answer{DELIVERED,REFUSED,UNREACHABLE}
 interface Channel{Answer send(UUID facility,Map<String,Object> message)throws InterruptedException;}
 private final SchedulingStore store;private final JdbcTemplate jdbc;private final Channel channel;

 @Autowired
 public DeskNotices(SchedulingStore store,JdbcTemplate jdbc,JsonMapper json,@Value("${MEDICURIA_SCHEDULING_NOTICES_BASE_URL:}")String base,
   @Value("${MEDICURIA_SCHEDULING_NOTICES_TOKEN_ENDPOINT:}")String token,@Value("${MEDICURIA_SCHEDULING_NOTICES_CLIENT_ID:}")String client,
   @Value("${MEDICURIA_SCHEDULING_NOTICES_CLIENT_SECRET_FILE:}")String secretFile,@Value("${MEDICURIA_SCHEDULING_NOTICES_AUDIENCE:}")String audience,
   @Value("${MEDICURIA_SCHEDULING_NOTICES_CA_FILE:}")String caFile){this(store,jdbc,configured(json,base,token,client,secretFile,audience,caFile));}
 /** channel null: not configured, the notices wait. */
 DeskNotices(SchedulingStore store,JdbcTemplate jdbc,Channel channel){this.store=store;this.jdbc=jdbc;this.channel=channel;}
 /** Unreadable settings switch the messages off; they never stop the service. */
 private static Channel configured(JsonMapper json,String base,String token,String client,String secretFile,String audience,String caFile){
  if(base.isBlank()){LOG.log(System.Logger.Level.INFO,"messages to reception wait: MEDICURIA_SCHEDULING_NOTICES_BASE_URL is not set");return null;}
  try{return new Http(json,URI.create(base),URI.create(token),client,Files.readString(Path.of(secretFile)).strip(),audience,http(caFile));}
  catch(Exception e){LOG.log(System.Logger.Level.WARNING,"messages to reception are off: settings unreadable ("+e.getClass().getSimpleName()+")");return null;}
 }

 static Map<String,Object> message(UUID id,int n){
  return Map.of("recipientRef","role:JOB_RECEPTIONIST","severity","MEDIUM","locale","en","commandId",id.toString(),"link","/workforce/scheduling",
   "title","Booked appointments without their doctor / Rendez-vous sans leur médecin",
   "body",(n==1?"1 booked appointment has":n+" booked appointments have")+" no doctor any more. Open Appointments and move them or call the patients.\n"+
    (n==1?"1 rendez-vous n’a":n+" rendez-vous n’ont")+" plus de médecin. Ouvrez Rendez-vous pour les déplacer ou appeler les patients.");
 }
 /** Sends what is due in one hospital; the number delivered. A notice older than a week is old news and stays unsent. */
 int send(Actor a)throws InterruptedException{
  a.require("m02:roster_ingest");
  if(channel==null)return 0;
  // Taken for one try with the time of the next one set first, so two running services do not send it at once.
  var due=store.scoped(a,()->jdbc.queryForList("UPDATE "+T+" SET attempts=attempts+1,next_attempt_at=clock_timestamp()+least(interval '15 minutes',interval '1 minute'*power(2,least(attempts,4))) "+
   "WHERE cell_id=? AND facility_id=? AND state='WAITING' AND next_attempt_at<=clock_timestamp() AND created_at>clock_timestamp()-interval '7 days' RETURNING id,appointments",a.cell(),a.facility()));
  int sent=0;
  for(var n:due){
   Answer x=channel.send(a.facility(),message((UUID)n.get("id"),((Number)n.get("appointments")).intValue()));
   if(x==Answer.UNREACHABLE)continue;
   if(x==Answer.DELIVERED)sent++;
   store.scoped(a,()->jdbc.update("UPDATE "+T+" SET state=?,closed_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=? AND state='WAITING'",x==Answer.DELIVERED?"SENT":"REFUSED",a.cell(),a.facility(),n.get("id")));
  }
  return sent;
 }

 /** The notification service with this service's own credentials (client credentials grant, one token for each hospital). */
 static final class Http implements Channel{
  private final JsonMapper json;private final URI base,tokenEndpoint;private final String client,secret,audience;private final HttpClient http;
  private String token;private UUID tokenFacility;private Instant tokenUntil=Instant.EPOCH;
  Http(JsonMapper json,URI base,URI tokenEndpoint,String client,String secret,String audience,HttpClient http){
   this.json=json;this.base=base;this.tokenEndpoint=tokenEndpoint;this.client=client;this.secret=secret;this.audience=audience;this.http=http;
  }
  private static String enc(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}
  private String bearer(UUID facility)throws IOException,InterruptedException{
   if(token!=null&&facility.equals(tokenFacility)&&Instant.now().isBefore(tokenUntil))return token;
   token=null;
   String form="grant_type=client_credentials&client_id="+enc(client)+"&client_secret="+enc(secret)+"&audience="+enc(audience)+"&medicuria_facility="+facility;
   var r=http.send(HttpRequest.newBuilder(tokenEndpoint).timeout(Duration.ofSeconds(5)).header("Content-Type","application/x-www-form-urlencoded")
    .POST(HttpRequest.BodyPublishers.ofString(form)).build(),HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()!=200||!(json.readValue(r.body(),Object.class) instanceof Map<?,?> m)||!(m.get("access_token") instanceof String t)||!(m.get("expires_in") instanceof Number e))return null;
   token=t;tokenFacility=facility;tokenUntil=Instant.now().plusSeconds(Math.max(0,Math.min(e.longValue()-30,600)));
   return token;
  }
  /** REFUSED only for a message that would never be accepted; everything unclear is tried again. */
  @Override public Answer send(UUID facility,Map<String,Object> message)throws InterruptedException{
   try{
    String bearer=bearer(facility);
    if(bearer==null)return Answer.UNREACHABLE;
    var r=http.send(HttpRequest.newBuilder(base.resolve("/api/v1/operations/connectors/M37/compose")).timeout(Duration.ofSeconds(10)).header("Authorization","Bearer "+bearer)
     .header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(message))).build(),HttpResponse.BodyHandlers.ofString());
    int s=r.statusCode();
    // 409: this id was taken before (a lost answer), so reception has the message.
    if(s==200||s==201||s==409&&r.body().contains("idempotency"))return Answer.DELIVERED;
    if(s==401)token=null;
    return s==400||s==422?Answer.REFUSED:Answer.UNREACHABLE;
   }catch(IOException|RuntimeException e){return Answer.UNREACHABLE;}
  }
 }
 /** Trusts the hospital's own certificate authority when its file is given, otherwise the system's. */
 private static HttpClient http(String caFile)throws Exception{
  var b=HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(4)).followRedirects(HttpClient.Redirect.NEVER);
  if(!caFile.isBlank()){
   var keys=KeyStore.getInstance(KeyStore.getDefaultType());keys.load(null,null);int i=0;
   try(var in=Files.newInputStream(Path.of(caFile))){for(var c:CertificateFactory.getInstance("X.509").generateCertificates(in))keys.setCertificateEntry("ca"+i++,c);}
   var trust=TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());trust.init(keys);
   var tls=SSLContext.getInstance("TLS");tls.init(null,trust.getTrustManagers(),null);b.sslContext(tls);
  }
  return b.build();
 }
}
