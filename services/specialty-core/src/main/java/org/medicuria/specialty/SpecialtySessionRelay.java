package org.medicuria.specialty;

import java.io.IOException;
import java.net.URI;
import java.net.URLEncoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Function;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.specialty.SpecialtyApplication.*;

/**
 * Hands each recorded specialty session to billing (POST /api/v1/operations/M19/billing/specialty-sessions), the same way the insurance service hands over
 * its reminders. The hand-off row was written with the assessment (V110). The outbox event id is the Idempotency-Key and billing keeps a session once, so a
 * retry after a lost answer adds nothing to the bill. Billing receives the session, the patient, the specialty and the time, never what was written.
 * No HTTP call runs inside a database transaction. Off unless medicuria.specialty.billing.base-url is set (env MEDICURIA_SPECIALTY_BILLING_*).
 */
public final class SpecialtySessionRelay{
 public static final String PATH="/api/v1/operations/M19/billing/specialty-sessions";
 public record Scope(UUID cell,UUID facility){}
 public record Settings(UUID serviceActor,List<Scope> scopes,int maxAttempts,Duration retry,Duration lease,int batch){
  public Settings{if(serviceActor==null||scopes==null||scopes.isEmpty()||maxAttempts<1||batch<1)throw new IllegalStateException("m17_session_relay_settings_invalid");scopes=List.copyOf(scopes);}
 }
 @FunctionalInterface public interface Billing{
  int post(UUID facility,Map<String,Object> body,UUID key)throws IOException;
  /** A booked session that does not take place (V111). */
  default int cancel(UUID facility,Map<String,Object> body,UUID key)throws IOException{throw new IOException("M19_UNAVAILABLE");}
 }
 private record Work(UUID event,UUID session,Map<String,Object> body,int attempts,UUID lease){}
 private static final System.Logger LOG=System.getLogger(SpecialtySessionRelay.class.getName());
 private final SpecialtyStore store;private final JdbcTemplate jdbc;private final Billing billing;private final Settings settings;private final Clock clock;
 public SpecialtySessionRelay(SpecialtyStore store,JdbcTemplate jdbc,Billing billing,Settings settings,Clock clock){
  this.store=store;this.jdbc=jdbc;this.billing=billing;this.settings=settings;this.clock=clock;
 }
 private Actor actor(Scope s){return new Actor(settings.serviceActor(),s.cell(),s.facility(),Set.of());}
 private static Timestamp ts(Instant i){return Timestamp.from(i);}
 /** One round. Returns the sessions delivered. A facility that fails is logged and does not stop the others. */
 public int runOnce(){
  int delivered=0;
  for(Scope s:settings.scopes()){
   List<Work> work;
   try{work=lease(s);}catch(RuntimeException e){LOG.log(System.Logger.Level.ERROR,"m17 sessions not read for facility "+s.facility()+": "+e.getClass().getSimpleName());continue;}
   for(Work w:work){
    int status;
    try{status=billing.post(s.facility(),w.body(),w.event());}catch(IOException|RuntimeException e){status=0;}
    if(status==200||status==201){if(finish(s,w,"DELIVERED",null))delivered++;continue;}
    // Only an answer about the session itself counts as an attempt. A service that is down, or a right not given yet, is asked again for as long as it takes.
    boolean refused=status==400||status==409||status==422;
    String code=status>=400&&status<500?"M19_REFUSED_"+status:"M19_UNAVAILABLE";
    if(refused&&w.attempts()+1>=settings.maxAttempts())finish(s,w,"DEAD_LETTERED",code);
    else retry(s,w,code,refused);
   }
   try{delivered+=planned(s);}catch(RuntimeException e){LOG.log(System.Logger.Level.ERROR,"m17 booked sessions not handed over for facility "+s.facility()+": "+e.getClass().getSimpleName());}
  }
  return delivered;
 }
 /** Between the two times billing is told of a cancelled session: long enough for a pricing that was running to end. Not a hospital choice. */
 private static final Duration AGAIN=Duration.ofMinutes(2);
 private record Booked(UUID id,boolean cancelled,int told,int attempts,Map<String,Object> body){}
 /**
  * Sessions the patient is here for (V111): told to billing before they take place, and told again when they do not. Billing keeps a session once by its id,
  * so two workers doing the same row do no harm and no lease is needed. A cancellation goes out only after billing has the session.
  */
 private int planned(Scope s){
  Instant now=clock.instant();int done=0;
  List<Booked> due=store.scoped(actor(s),()->jdbc.query("SELECT p.id,p.billed,p.cancel_told,p.attempts,p.planned_at,p.ended_at,e.patient_ref,e.package_code FROM medicuria_specialty.planned_sessions p "+
    "JOIN medicuria_specialty.episodes e ON e.cell_id=p.cell_id AND e.facility_id=p.facility_id AND e.id=p.episode_id "+
    "WHERE p.cell_id=? AND p.facility_id=? AND p.next_attempt_at<=? AND (p.billed='PENDING' OR p.billed='DELIVERED' AND p.state='CANCELLED' AND p.cancel_told<2) ORDER BY p.next_attempt_at,p.id LIMIT ?",(r,n)->{
     UUID id=r.getObject(1,UUID.class);boolean cancelled=!"PENDING".equals(r.getString(2));
     return new Booked(id,cancelled,r.getInt(3),r.getInt(4),cancelled?Map.of("sessionId",id.toString(),"cancelledAt",r.getTimestamp(6).toInstant().toString())
      :Map.of("sessionId",id.toString(),"patientRef",r.getString(7),"specialtyCode",r.getString(8),"recordedAt",r.getTimestamp(5).toInstant().toString()));
    },s.cell(),s.facility(),ts(now),settings.batch()));
  for(Booked b:due){
   // Its own key for each message, the same one for each retry of it.
   UUID key=UUID.nameUUIDFromBytes(("m17-booked|"+b.id()+"|"+(b.cancelled()?"cancel"+b.told():"book")).getBytes(StandardCharsets.UTF_8));
   int status;
   try{status=b.cancelled()?billing.cancel(s.facility(),b.body(),key):billing.post(s.facility(),b.body(),key);}catch(IOException|RuntimeException e){status=0;}
   boolean ok=status==200||status==201,refused=status==400||status==409||status==422;
   String code=ok?null:status>=400&&status<500?"M19_REFUSED_"+status:"M19_UNAVAILABLE";
   int attempts=ok?0:b.attempts()+(refused?1:0);
   boolean dead=refused&&attempts>=settings.maxAttempts();
   Instant next=clock.instant().plus(ok?AGAIN:settings.retry().multipliedBy(Math.max(1,Math.min(attempts,10))));
   int changed=store.scoped(actor(s),()->{
    String where=" WHERE cell_id=? AND facility_id=? AND id=? AND ";
    int n=b.cancelled()
     ?jdbc.update("UPDATE medicuria_specialty.planned_sessions SET cancel_told=?,attempts=?,last_error=?,next_attempt_at=?"+where+"billed='DELIVERED' AND cancel_told=?",ok?b.told()+1:dead?2:b.told(),attempts,code,ts(next),s.cell(),s.facility(),b.id(),b.told())
     // A session cancelled meanwhile is told to billing in the next round, not two minutes later.
     :jdbc.update("UPDATE medicuria_specialty.planned_sessions SET billed=?,attempts=?,last_error=?,next_attempt_at=?"+where+"billed='PENDING'",ok?"DELIVERED":dead?"DEAD_LETTERED":"PENDING",ok?0:attempts,code,ts(ok?now:next),s.cell(),s.facility(),b.id());
    if(n==1&&(ok||dead))store.audit(actor(s),key,b.id(),(b.cancelled()?"SESSION_CANCELLATION_":"SESSION_BILLING_")+(ok?"DELIVERED":"DEAD_LETTERED"),1,"m17.session."+(b.cancelled()?"cancellation_":"billing_")+(ok?"delivered":"dead_lettered"),Map.of("id",b.id().toString()));
    return n;
   });
   if(ok)done+=changed;
  }
  return done;
 }
 /**
  * Takes the finished sessions due for billing, for a limited time. Rows held by another worker are skipped, so a session is not sent twice at the same
  * moment.
  */
 private List<Work> lease(Scope s){
  Instant now=clock.instant();
  return store.scoped(actor(s),()->{
   var due=jdbc.queryForList("SELECT h.event_id,h.assessment_id,h.attempts,s.recorded_at,e.patient_ref,e.package_code FROM medicuria_specialty.session_handoffs h "+
    "JOIN medicuria_specialty.assessments s ON s.cell_id=h.cell_id AND s.facility_id=h.facility_id AND s.id=h.assessment_id "+
    "JOIN medicuria_specialty.episodes e ON e.cell_id=s.cell_id AND e.facility_id=s.facility_id AND e.id=s.episode_id "+
    "WHERE h.cell_id=? AND h.facility_id=? AND h.state='PENDING' AND h.next_attempt_at<=? AND (h.lease_until IS NULL OR h.lease_until<=?) "+
    "ORDER BY h.created_at,h.event_id LIMIT ? FOR UPDATE OF h SKIP LOCKED",s.cell(),s.facility(),ts(now),ts(now),settings.batch());
   List<Work> out=new ArrayList<>();
   for(var r:due){
    UUID event=(UUID)r.get("event_id"),session=(UUID)r.get("assessment_id"),lease=UUID.randomUUID();
    jdbc.update("UPDATE medicuria_specialty.session_handoffs SET lease_id=?,lease_until=? WHERE cell_id=? AND facility_id=? AND event_id=?",
     lease,ts(now.plus(settings.lease())),s.cell(),s.facility(),event);
    out.add(new Work(event,session,Map.of("sessionId",session.toString(),"patientRef",r.get("patient_ref").toString(),
     "specialtyCode",(String)r.get("package_code"),"recordedAt",((Timestamp)r.get("recorded_at")).toInstant().toString()),((Number)r.get("attempts")).intValue(),lease));
   }
   return out;
  });
 }
 /** Puts a session back for later, waiting longer after each attempt (up to ten times the base delay). Only the holder of the current lease may do it. */
 private void retry(Scope s,Work w,String code,boolean counts){
  int attempts=w.attempts()+(counts?1:0);
  Instant next=clock.instant().plus(settings.retry().multipliedBy(Math.max(1,Math.min(attempts,10))));
  store.scoped(actor(s),()->jdbc.update("UPDATE medicuria_specialty.session_handoffs SET attempts=?,last_error=?,next_attempt_at=?,lease_id=NULL,lease_until=NULL "+
   "WHERE cell_id=? AND facility_id=? AND event_id=? AND state='PENDING' AND lease_id=?",attempts,code,ts(next),s.cell(),s.facility(),w.event(),w.lease()));
 }
 /** Terminal state with its audit and outbox rows in the same transaction. False when another worker took the lease over. */
 private boolean finish(Scope s,Work w,String state,String code){
  return store.scoped(actor(s),()->{
   int n=jdbc.update("UPDATE medicuria_specialty.session_handoffs SET state=?,attempts=attempts+?,last_error=?,delivered_at=CASE WHEN ?='DELIVERED' THEN clock_timestamp() END,lease_id=NULL,lease_until=NULL "+
    "WHERE cell_id=? AND facility_id=? AND event_id=? AND state='PENDING' AND lease_id=?",state,"DELIVERED".equals(state)?0:1,code,state,s.cell(),s.facility(),w.event(),w.lease());
   if(n!=1)return false;
   store.audit(actor(s),w.event(),w.session(),"SESSION_BILLING_"+state,1,"m17.session.billing_"+state.toLowerCase(Locale.ROOT),Map.of("id",w.session().toString(),"state",state));
   return true;
  });
 }
 /** HTTPS client of the billing endpoint with its own service-principal token per facility. No redirect is followed. Returns the HTTP status. */
 public static final class Https implements Billing{
  private final URI origin;private final Function<UUID,String> token;private final HttpClient http;private final JsonMapper json;private final Duration timeout;
  public Https(URI origin,Function<UUID,String> token,HttpClient http,JsonMapper json,Duration timeout){
   if(http.followRedirects()!=HttpClient.Redirect.NEVER)throw new IllegalStateException("m17_session_relay_redirects");
   this.origin=origin;this.token=token;this.http=http;this.json=json;this.timeout=timeout;
  }
  /** Posts one session to billing with its own idempotency key, so a repeat makes no second charge. */
  @Override public int post(UUID facility,Map<String,Object> body,UUID key)throws IOException{return send(PATH,facility,body,key);}
  @Override public int cancel(UUID facility,Map<String,Object> body,UUID key)throws IOException{return send(PATH+"/cancellations",facility,body,key);}
  private int send(String path,UUID facility,Map<String,Object> body,UUID key)throws IOException{
   String bearer=token.apply(facility);
   if(bearer==null||bearer.isBlank())throw new IOException("M19_TOKEN_UNAVAILABLE");
   try{
    return http.send(HttpRequest.newBuilder(origin.resolve(path)).timeout(timeout).header("Authorization","Bearer "+bearer).header("Idempotency-Key",key.toString())
     .header("Content-Type","application/json").header("Accept","application/json").POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build(),
     HttpResponse.BodyHandlers.discarding()).statusCode();
   }catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException("M19_UNAVAILABLE");}
  }
 }
 /** Asks billing whether a session is paid (GET payment-states). Only a billing service that is down gives no answer; one that refuses has not confirmed a payment. */
 public static final class Question implements SpecialtyPlannedSessions.Payment{
  private static final String STATES="/api/v1/operations/M19/billing/payment-states?kind=SPECIALTY&ref=";
  private final URI origin;private final Function<UUID,String> token;private final HttpClient http;private final JsonMapper json;private final Duration timeout;
  public Question(URI origin,Function<UUID,String> token,HttpClient http,JsonMapper json,Duration timeout){this.origin=origin;this.token=token;this.http=http;this.json=json;this.timeout=timeout;}
  /**
   * Asks billing whether the session is paid. No answer returns null and the patient is treated; an answer that cannot be understood makes the session
   * wait.
   */
  @Override public SpecialtyPlannedSessions.Answer read(UUID facility,UUID session,UUID patient){
   String bearer=token.apply(facility);
   if(bearer==null||bearer.isBlank())return null;
   HttpResponse<String> r;
   try{r=http.send(HttpRequest.newBuilder(origin.resolve(STATES+session+"&patient="+patient)).timeout(timeout).header("Authorization","Bearer "+bearer).header("Accept","application/json").GET().build(),HttpResponse.BodyHandlers.ofString());}
   catch(InterruptedException e){Thread.currentThread().interrupt();return null;}
   catch(IOException e){LOG.log(System.Logger.Level.WARNING,"payment of a session not answered, it goes on: "+e.getClass().getSimpleName());return null;}
   if(Set.of(502,503,504).contains(r.statusCode())){LOG.log(System.Logger.Level.WARNING,"payment of a session not answered, it goes on: "+r.statusCode());return null;}
   try{
    if(r.statusCode()==200)return answer(json.readValue(r.body(),Map.class),session,patient);
   }catch(RuntimeException e){/* said below */}
   LOG.log(System.Logger.Level.WARNING,"payment of a session not understood, it waits: "+r.statusCode());
   return new SpecialtyPlannedSessions.Answer(null,null,false,false);
  }
  /** Reads the payment state of this session, and whether this patient pays later, from billing's answer. */
  static SpecialtyPlannedSessions.Answer answer(Map<?,?> m,UUID session,UUID patient){
   String state=null;boolean later=m.get("paysLater") instanceof List<?> who&&who.contains(patient.toString());
   for(Object x:(List<?>)m.get("items"))if(x instanceof Map<?,?> i&&session.toString().equals(i.get("ref"))){state=(String)i.get("paymentState");later|=Boolean.TRUE.equals(i.get("paysLater"));}
   return new SpecialtyPlannedSessions.Answer(m.get("waits") instanceof Boolean w?w:null,state,later,Boolean.TRUE.equals(m.get("paysLaterKnown")));
  }
 }
 /** Client-credentials token of the service principal for one facility, kept until shortly before it ends. Any failure gives no token. */
 public static final class Bearer{
  private record Cached(String token,Instant until){}
  private final URI endpoint;private final String clientId,clientSecret,audience;private final HttpClient http;private final JsonMapper json;private final Duration timeout;private final Clock clock;
  private final Map<UUID,Cached> cache=new ConcurrentHashMap<>();
  public Bearer(URI endpoint,String clientId,String clientSecret,String audience,HttpClient http,JsonMapper json,Duration timeout,Clock clock){
   this.endpoint=endpoint;this.clientId=clientId;this.clientSecret=clientSecret;this.audience=audience;this.http=http;this.json=json;this.timeout=timeout;this.clock=clock;
  }
  private static String enc(String v){return URLEncoder.encode(v,StandardCharsets.UTF_8);}
  /** The service token for this hospital, kept for at most ten minutes. Null when no token can be had. */
  public String forFacility(UUID facility){
   Instant now=clock.instant();
   Cached c=cache.get(facility);
   if(c!=null&&c.until().isAfter(now))return c.token();
   try{
    String form="grant_type=client_credentials&client_id="+enc(clientId)+"&client_secret="+enc(clientSecret)+"&audience="+enc(audience)+"&medicuria_facility="+enc(facility.toString());
    var r=http.send(HttpRequest.newBuilder(endpoint).timeout(timeout).header("Content-Type","application/x-www-form-urlencoded")
     .POST(HttpRequest.BodyPublishers.ofString(form)).build(),HttpResponse.BodyHandlers.ofString());
    if(r.statusCode()!=200)return null;
    Map<?,?> answer=json.readValue(r.body(),Map.class);
    if(!(answer.get("access_token") instanceof String t)||t.isBlank()||!(answer.get("expires_in") instanceof Number life)||life.longValue()<60)return null;
    cache.put(facility,new Cached(t,now.plusSeconds(Math.min(life.longValue()-30,600))));
    return t;
   }catch(InterruptedException e){Thread.currentThread().interrupt();return null;}
   catch(IOException|RuntimeException e){return null;}
  }
 }
}
