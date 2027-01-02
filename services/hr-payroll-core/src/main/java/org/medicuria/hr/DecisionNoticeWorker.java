package org.medicuria.hr;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;
import org.medicuria.hr.domain.Domain.Actor;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;
import tools.jackson.databind.json.JsonMapper;

/**
 * Hands the notices of {@link DecisionNotices} to the notification service (M37 compose), outside the transaction of the decision. A try that
 * fails is made again, later each time and at most every 15 minutes; a repeat after a lost answer makes no second message.
 * Logs counts and codes only.
 *
 * <p>Deployment values: MEDICURIA_HR_NOTICES_BASE_URL (unset: off, notices wait), _TOKEN_ENDPOINT, _CLIENT_ID, _CLIENT_SECRET_FILE, _AUDIENCE and
 * _CA_FILE (the hospital's own certificate authority, optional). The principal holds m37:create only.
 */
@Component
@ConditionalOnProperty(name="medicuria.hr.decision-notice-worker.enabled",havingValue="true",matchIfMissing=true)
public class DecisionNoticeWorker implements SmartLifecycle {
 private static final System.Logger LOG=System.getLogger(DecisionNoticeWorker.class.getName());
 /** One of recipient (a person) and job (everybody who holds it, and for the director whoever stands in for the decision asked for) is given. */
 record Notice(UUID id,UUID facility,UUID recipient,String job,String title,String body,String link){}
 enum Answer{DELIVERED,REFUSED,UNREACHABLE}
 interface Channel{ Answer send(Notice n)throws InterruptedException; }

 private final Db db;private final Channel channel;private final long pollMillis;
 private ScheduledExecutorService exec;private volatile boolean running;
 @Autowired
 public DecisionNoticeWorker(Db db,JsonMapper json,@Value("${MEDICURIA_HR_NOTICES_BASE_URL:}")String base,@Value("${MEDICURIA_HR_NOTICES_TOKEN_ENDPOINT:}")String token,
   @Value("${MEDICURIA_HR_NOTICES_CLIENT_ID:}")String client,@Value("${MEDICURIA_HR_NOTICES_CLIENT_SECRET_FILE:}")String secretFile,
   @Value("${MEDICURIA_HR_NOTICES_AUDIENCE:}")String audience,@Value("${MEDICURIA_HR_NOTICES_CA_FILE:}")String caFile,
   @Value("${medicuria.hr.decision-notice-worker.poll-millis:15000}")long pollMillis){
  this(db,configured(json,base,token,client,secretFile,audience,caFile),pollMillis);
 }
 /** channel null: not configured, nothing is sent and the notices wait. */
 DecisionNoticeWorker(Db db,Channel channel,long pollMillis){this.db=db;this.channel=channel;this.pollMillis=Math.max(1000,pollMillis);}
 /** Unreadable settings switch the notices off; they never stop the HR service. */
 private static Channel configured(JsonMapper json,String base,String token,String client,String secretFile,String audience,String caFile){
  if(base.isBlank())return null;
  try{return new Http(json,URI.create(base),URI.create(token),client,Files.readString(Path.of(secretFile)).strip(),audience,http(caFile));}
  catch(Exception e){LOG.log(System.Logger.Level.WARNING,"decision notices are off: settings unreadable ("+e.getClass().getSimpleName()+")");return null;}
 }

 /**
  * The address at the notification service. JOB_STAND_IN_ and a decision is the hospital director together with whoever stands in for that decision
  * (operations NotificationDeliveryService.resolveRole); the director alone is the job itself.
  */
 static String address(String job,String decision){return decision==null?job:"JOB_STAND_IN_"+decision;}

 /** One pass; the number of messages delivered. */
 public int runOnce()throws InterruptedException{
  if(channel==null)return 0;
  record Due(Actor actor,UUID id){}
  List<Due> due=db.jdbc.query("SELECT cell_id,facility_id,id,decided_by FROM medicuria_hr.decision_notices_due(25)",
   (r,n)->new Due(new Actor(r.getObject(4,UUID.class),r.getObject(1,UUID.class),r.getObject(2,UUID.class),Set.of()),r.getObject(3,UUID.class)));
  int sent=0;
  for(Due d:due){
   // taken for one try, with the time of the next one set first, so two running services do not send it at once
   List<Map<String,Object>> taken=db.scoped(d.actor(),()->db.rows("UPDATE medicuria_hr.decision_notices SET attempts=attempts+1,next_attempt_at=clock_timestamp()+least(interval '15 minutes',interval '1 minute'*power(2,least(attempts,4))) "+
    "WHERE id=? AND state='WAITING' AND next_attempt_at<=clock_timestamp() RETURNING recipient,recipient_job,decision,title,body,link",d.id()));
   if(taken.isEmpty())continue;
   Map<String,Object> x=taken.getFirst();
   Answer a=channel.send(new Notice(d.id(),d.actor().facility(),(UUID)x.get("recipient"),address((String)x.get("recipientJob"),(String)x.get("decision")),(String)x.get("title"),(String)x.get("body"),(String)x.get("link")));
   if(a==Answer.DELIVERED)sent++;
   db.scoped(d.actor(),()->a==Answer.UNREACHABLE?db.jdbc.update("UPDATE medicuria_hr.decision_notices SET last_error='UNREACHABLE' WHERE id=? AND state='WAITING'",d.id())
    :db.jdbc.update("UPDATE medicuria_hr.decision_notices SET state=?,closed_at=clock_timestamp(),last_error=NULL WHERE id=? AND state='WAITING'",a==Answer.DELIVERED?"SENT":"REFUSED",d.id()));
  }
  return sent;
 }

 /** The notification service with this service's own credentials (client credentials grant, one token for each facility). */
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
   HttpResponse<String> r=http.send(HttpRequest.newBuilder(tokenEndpoint).timeout(Duration.ofSeconds(5)).header("Content-Type","application/x-www-form-urlencoded")
    .POST(HttpRequest.BodyPublishers.ofString(form)).build(),HttpResponse.BodyHandlers.ofString());
   if(r.statusCode()!=200||!(json.readValue(r.body(),Object.class) instanceof Map<?,?> m)||!(m.get("access_token") instanceof String t)||!(m.get("expires_in") instanceof Number e))return null;
   token=t;tokenFacility=facility;tokenUntil=Instant.now().plusSeconds(Math.max(0,Math.min(e.longValue()-30,600)));
   return token;
  }
  /** REFUSED only for a message that would never be accepted; everything unclear is tried again. */
  @Override public Answer send(Notice n)throws InterruptedException{
   try{
    String bearer=bearer(n.facility());
    if(bearer==null)return Answer.UNREACHABLE;
    String body=json.writeValueAsString(Map.of("recipientRef",n.job()==null?"staff:"+n.recipient():"role:"+n.job(),"title",n.title(),"body",n.body(),"severity","MEDIUM","locale","en","commandId",n.id().toString(),"link",n.link()));
    HttpResponse<String> r=http.send(HttpRequest.newBuilder(base.resolve("/api/v1/operations/connectors/M37/compose")).timeout(Duration.ofSeconds(10))
     .header("Authorization","Bearer "+bearer).header("Content-Type","application/json").POST(HttpRequest.BodyPublishers.ofString(body)).build(),HttpResponse.BodyHandlers.ofString());
    int s=r.statusCode();
    // 409: this id was taken before (a lost answer), so the person has the message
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

 @Override public synchronized void start(){
  if(running)return;
  running=true;
  if(channel==null){LOG.log(System.Logger.Level.INFO,"decision notices wait: MEDICURIA_HR_NOTICES_BASE_URL is not set");return;}
  exec=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m24-decision-notices");t.setDaemon(true);return t;});
  exec.scheduleWithFixedDelay(()->{
   try{int n=runOnce();if(n>0)LOG.log(System.Logger.Level.INFO,"decision notices: "+n+" sent");}
   catch(InterruptedException e){Thread.currentThread().interrupt();}
   catch(RuntimeException e){LOG.log(System.Logger.Level.WARNING,"decision notices not sent this time: "+e.getClass().getSimpleName());}
  },pollMillis,pollMillis,TimeUnit.MILLISECONDS);
  // the reminder of the pay day is written like any other notice and sent by the pass above
  exec.scheduleWithFixedDelay(()->{
   try{PayCalendar.remind(db);}
   catch(RuntimeException e){LOG.log(System.Logger.Level.WARNING,"pay day reminder not written this time: "+e.getClass().getSimpleName());}
  },1,60,TimeUnit.MINUTES);
 }
 @Override public synchronized void stop(){
  running=false;
  if(exec!=null){exec.shutdown();try{exec.awaitTermination(5,TimeUnit.SECONDS);}catch(InterruptedException e){Thread.currentThread().interrupt();}exec=null;}
 }
 @Override public boolean isRunning(){return running;}
}
