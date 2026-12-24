package org.medicuria.insurance;

import java.io.IOException;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.function.Function;
import org.springframework.jdbc.core.JdbcTemplate;
import tools.jackson.databind.json.JsonMapper;
import static org.medicuria.insurance.InsuranceApplication.*;

/**
 * M20 to health programmes (FIN) claim relay. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * <p>A submitted claim is queued in claim_relay in the same transaction as its audit and outbox rows (InsuranceStore.submitClaim). This relay takes
 * due rows under the restricted runtime role with FORCE RLS, one configured facility scope at a time, leases them, and posts each as
 * claims.claim.submitted.v1 to the programmes exchange (POST /api/v1/programmes/outbox) with the outbox event id as event id and Idempotency-Key, so a
 * retry after a lost answer is the same command. No HTTP call runs inside a database transaction.
 * <p>Nothing is invented: lines, currency, payer and revision are the submitted claim version; the service date is what the preparer recorded; the
 * eligibility is the one the claim's authorization used or, without one, the ELIGIBLE check of the coverage in force at submission; the provider is the
 * claiming facility. A claim missing any of them is held as not mappable: it stays PENDING with the reason in last_error and is never sent.
 * <p>Fail closed: an outage is retried with back-off for as long as it lasts; a refusal counts as an attempt and the row is dead-lettered once the attempt
 * budget is spent. Delivery and dead-lettering write the audit and outbox rows in the same transaction as the state change.
 */
public final class ClaimProgrammesRelay{
 public static final String DATASET="claims.claim.submitted.v1",PATH="/api/v1/programmes/outbox";
 /** The programmes answer: delivered, refused (with its error code), or unreachable. */
 public record Answer(int status,String error){}
 public static final class Unavailable extends Exception{public Unavailable(String code){super(code);}}
 @FunctionalInterface public interface Exchange{Answer post(UUID cell,UUID facility,Map<String,Object> event,UUID key)throws Unavailable;}
 public record Scope(UUID cell,UUID facility){}
 public record Settings(UUID serviceActor,List<Scope> scopes,boolean synthetic,int maxAttempts,Duration baseBackoff,Duration maxBackoff,Duration lease,int batch){
  public Settings{
   if(serviceActor==null||scopes==null||scopes.isEmpty()||maxAttempts<1||batch<1)throw new IllegalStateException("m20_programmes_relay_settings_invalid");
   scopes=List.copyOf(scopes);
  }
 }
 public record Result(int delivered,int held,int failed,int deadLettered){}
 private record Work(UUID event,UUID claim,int attempts,UUID lease,Map<String,Object> body,String hold){}
 private static final System.Logger LOG=System.getLogger(ClaimProgrammesRelay.class.getName());

 private final InsuranceStore store;private final JdbcTemplate jdbc;private final JsonMapper json;private final Exchange exchange;private final Settings settings;private final Clock clock;
 public ClaimProgrammesRelay(InsuranceStore store,JdbcTemplate jdbc,JsonMapper json,Exchange exchange,Settings settings,Clock clock){
  this.store=Objects.requireNonNull(store);this.jdbc=Objects.requireNonNull(jdbc);this.json=Objects.requireNonNull(json);
  this.exchange=Objects.requireNonNull(exchange);this.settings=Objects.requireNonNull(settings);this.clock=Objects.requireNonNull(clock);
 }
 private Actor actor(Scope s){return new Actor(settings.serviceActor(),s.cell(),s.facility(),Set.of());}
 private static Timestamp ts(Instant i){return Timestamp.from(i);}

 /** One round over every configured facility. */
 public Result runOnce(){
  int ok=0,held=0,failed=0,dead=0;
  for(Scope s:settings.scopes()){
   Instant now=clock.instant();
   List<Work> work;
   try{work=claim(s,now);}catch(RuntimeException e){LOG.log(System.Logger.Level.ERROR,"claim relay could not read facility "+s.facility()+": "+e.getClass().getSimpleName());continue;}
   for(Work w:work){
    if(w.hold()!=null){
     LOG.log(System.Logger.Level.WARNING,"submitted claim "+w.claim()+" is held as not mappable ("+w.hold()+"); it is not sent to the programmes service");
     retry(s,w,now,w.hold(),false);held++;continue;
    }
    Answer a;
    try{a=exchange.post(s.cell(),s.facility(),w.body(),w.event());}
    catch(Unavailable u){retry(s,w,now,u.getMessage(),false);failed++;continue;}
    catch(RuntimeException e){retry(s,w,now,"PROGRAMMES_UNAVAILABLE",false);failed++;continue;}
    if(a.status()>=200&&a.status()<300){if(finish(s,w,"DELIVERED",null))ok++;continue;}
    String code=a.error()==null?"PROGRAMMES_REFUSED":("PROGRAMMES_"+a.error().toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9_]","_"));
    if(code.length()>64)code=code.substring(0,64);
    LOG.log(System.Logger.Level.ERROR,"programmes service refused submitted claim "+w.claim()+" (event "+w.event()+", "+a.status()+" "+a.error()+")");
    failed++;
    if(w.attempts()+1>=settings.maxAttempts()){if(finish(s,w,"DEAD_LETTERED",code))dead++;}
    else retry(s,w,now,code,true);
   }
  }
  return new Result(ok,held,failed,dead);
 }

 /** Leases the due rows of one facility and builds their events, in one scoped transaction. */
 private List<Work> claim(Scope s,Instant now){
  return store.scoped(actor(s),()->{
   var due=jdbc.queryForList("SELECT event_id,claim_id,claim_version,attempts FROM medicuria_insurance.claim_relay WHERE cell_id=? AND facility_id=? AND state='PENDING' "+
    "AND next_attempt_at<=? AND (lease_until IS NULL OR lease_until<=?) ORDER BY created_at,event_id LIMIT ? FOR UPDATE SKIP LOCKED",s.cell(),s.facility(),ts(now),ts(now),settings.batch());
   List<Work> out=new ArrayList<>();
   for(var r:due){
    UUID event=(UUID)r.get("event_id"),claim=(UUID)r.get("claim_id"),lease=UUID.randomUUID();
    jdbc.update("UPDATE medicuria_insurance.claim_relay SET lease_id=?,lease_until=?,version=version+1 WHERE event_id=? AND cell_id=? AND facility_id=?",
     lease,ts(now.plus(settings.lease())),event,s.cell(),s.facility());
    Map<String,Object> body=null;String hold;
    try{body=event(s,event,claim,((Number)r.get("claim_version")).intValue());hold=null;}
    catch(NotMappable n){hold=n.getMessage();}
    out.add(new Work(event,claim,((Number)r.get("attempts")).intValue(),lease,body,hold));
   }
   return out;
  });
 }
 private static final class NotMappable extends RuntimeException{NotMappable(String code){super("NOT_MAPPABLE_"+code,null,false,false);}}

 /** The programmes event for a submitted claim version, from M20's own records only. */
 private Map<String,Object> event(Scope s,UUID event,UUID claimId,int claimVersion){
  var c=jdbc.queryForMap("SELECT * FROM medicuria_insurance.claims WHERE cell_id=? AND facility_id=? AND id=?",s.cell(),s.facility(),claimId);
  var v=jdbc.queryForMap("SELECT lines::text AS lines,currency,authorization_ids FROM medicuria_insurance.claim_versions WHERE cell_id=? AND facility_id=? AND claim_id=? AND claim_version=?",
   s.cell(),s.facility(),claimId,claimVersion);
  var o=jdbc.queryForMap("SELECT o.created_at,a.command_id FROM medicuria_insurance.outbox o JOIN medicuria_insurance.audit_events a ON a.id=o.id WHERE o.id=?",event);
  if(c.get("submitted_at")==null)throw new NotMappable("NOT_SUBMITTED");
  Instant submitted=((Timestamp)c.get("submitted_at")).toInstant();
  if(c.get("service_date")==null)throw new NotMappable("SERVICE_DATE");
  List<UUID> auths=new ArrayList<>();
  try{for(Object x:(Object[])((java.sql.Array)v.get("authorization_ids")).getArray())auths.add((UUID)x);}
  catch(java.sql.SQLException e){throw new IllegalStateException(e);}
  String eligibility;
  if(!auths.isEmpty()){
   var ids=new TreeSet<String>();
   for(UUID a:auths)ids.add(String.valueOf(jdbc.queryForObject("SELECT eligibility_id FROM medicuria_insurance.authorizations WHERE cell_id=? AND facility_id=? AND id=?",UUID.class,s.cell(),s.facility(),a)));
   if(ids.size()!=1)throw new NotMappable("ELIGIBILITY");
   eligibility=ids.first();
  }else{
   var l=jdbc.queryForList("SELECT id FROM medicuria_insurance.eligibility_checks WHERE cell_id=? AND facility_id=? AND coverage_id=? AND decision='ELIGIBLE' AND decided_at<=? AND valid_until>=? "+
    "ORDER BY decided_at DESC,id LIMIT 1",UUID.class,s.cell(),s.facility(),c.get("coverage_id"),ts(submitted),ts(submitted));
   if(l.isEmpty())throw new NotMappable("ELIGIBILITY");
   eligibility=l.getFirst().toString();
  }
  if(auths.size()>1)throw new NotMappable("PREAUTHORIZATION");
  Map<String,Object> p=new TreeMap<>();
  p.put("claim_ref",claimId.toString());p.put("revision",claimVersion);p.put("provider",s.facility().toString());p.put("payer",String.valueOf(c.get("payer_id")));
  p.put("service_date",c.get("service_date").toString());p.put("lines",json.readValue((String)v.get("lines"),List.class));p.put("currency",String.valueOf(v.get("currency")).strip());
  p.put("eligibility_ref",eligibility);
  if(auths.size()==1)p.put("preauthorization_ref",auths.getFirst().toString());
  Map<String,Object> e=new LinkedHashMap<>();
  e.put("eventId",event.toString());e.put("dataset",DATASET);e.put("schemaVersion","1.0.0");e.put("sourceSystem","M20");e.put("sourceRecordRef",claimId.toString());
  e.put("aggregateType","claim");e.put("aggregateRef",claimId.toString());e.put("aggregateVersion",claimVersion);e.put("supersedesEventId",null);e.put("operation","upsert");
  e.put("observedAt",submitted.toString());e.put("recordedAt",((Timestamp)o.get("created_at")).toInstant().toString());e.put("correlationId",String.valueOf(o.get("command_id")));
  e.put("causationId",null);e.put("synthetic",settings.synthetic());e.put("consentSubjectRef",null);e.put("routeId",null);e.put("routeEpoch",null);e.put("payload",p);
  return e;
 }

 /**
  * Puts the row back for a later attempt, with a doubling delay up to the maximum. Only the holder of the current lease may do it. "counts" is false
  * when the attempt must not use up one of the allowed tries.
  */
 private void retry(Scope s,Work w,Instant now,String code,boolean counts){
  int attempts=w.attempts()+(counts?1:0);
  Duration backoff=settings.baseBackoff().multipliedBy(1L<<Math.min(20,Math.max(0,attempts)));
  if(backoff.compareTo(settings.maxBackoff())>0)backoff=settings.maxBackoff();
  Duration delay=backoff;
  store.scoped(actor(s),()->jdbc.update("UPDATE medicuria_insurance.claim_relay SET attempts=?,last_error=?,next_attempt_at=?,lease_id=NULL,lease_until=NULL,version=version+1 "+
   "WHERE event_id=? AND cell_id=? AND facility_id=? AND state='PENDING' AND lease_id=?",attempts,code,ts(now.plus(delay)),w.event(),s.cell(),s.facility(),w.lease()));
 }
 /** Terminal state with its audit and outbox rows in the same transaction. False when another worker took the lease over. */
 private boolean finish(Scope s,Work w,String state,String code){
  return store.scoped(actor(s),()->{
   var r=jdbc.queryForList("SELECT version FROM medicuria_insurance.claim_relay WHERE event_id=? AND cell_id=? AND facility_id=? AND state='PENDING' AND lease_id=? FOR UPDATE",Long.class,
    w.event(),s.cell(),s.facility(),w.lease());
   if(r.isEmpty())return false;
   boolean delivered="DELIVERED".equals(state);
   jdbc.update("UPDATE medicuria_insurance.claim_relay SET state=?,attempts=attempts+?,last_error=?,"+(delivered?"delivered_at":"dead_lettered_at")+"=clock_timestamp(),lease_id=NULL,lease_until=NULL,version=version+1 WHERE event_id=? AND cell_id=? AND facility_id=?",
    state,delivered?0:1,code,w.event(),s.cell(),s.facility());
   UUID audit=UUID.randomUUID();long version=r.getFirst()+1;String action=delivered?"claim.relay_delivered":"claim.relay_dead_lettered";
   jdbc.update("INSERT INTO medicuria_insurance.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
    audit,s.cell(),s.facility(),w.claim(),action,version,settings.serviceActor(),w.event());
   Map<String,Object> p=new LinkedHashMap<>();p.put("id",w.claim().toString());p.put("kind","CLAIM");p.put("relayEvent",w.event().toString());p.put("state",state);
   if(code!=null)p.put("error",code);
   jdbc.update("INSERT INTO medicuria_insurance.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",audit,s.cell(),s.facility(),w.claim(),"m20."+action,json.writeValueAsString(p));
   return true;
  });
 }

 /**
  * HTTPS client of the programmes exchange with a client-credentials token per facility. 2xx is delivered; 400, 409 and 422 are refusals with the
  * programmes error code; anything else, an unreadable answer or no token is unavailable. No redirect is followed.
  */
 public static final class Https implements Exchange{
  private final URI origin;private final Function<UUID,String> token;private final HttpClient http;private final JsonMapper json;private final Duration timeout;
  public Https(URI origin,Function<UUID,String> token,HttpClient http,JsonMapper json,Duration timeout){
   if(http.followRedirects()!=HttpClient.Redirect.NEVER)throw new IllegalStateException("m20_programmes_redirects");
   this.origin=origin;this.token=token;this.http=http;this.json=json;this.timeout=timeout;
  }
  /**
   * Sends one claim event. A 400, 409 or 422 is the receiver's final answer and is returned; everything else, a missing token included, means "try again
   * later" and is thrown.
   */
  @Override public Answer post(UUID cell,UUID facility,Map<String,Object> event,UUID key)throws Unavailable{
   String bearer=token.apply(facility);
   if(bearer==null||bearer.isBlank())throw new Unavailable("PROGRAMMES_TOKEN_UNAVAILABLE");
   try{
    var r=http.send(HttpRequest.newBuilder(origin.resolve(PATH)).timeout(timeout).header("Authorization","Bearer "+bearer).header("Idempotency-Key",key.toString())
     .header("Content-Type","application/json").header("Accept","application/json").POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(event))).build(),
     HttpResponse.BodyHandlers.ofString());
    int st=r.statusCode();
    if(st>=200&&st<300)return new Answer(st,null);
    if(st==400||st==409||st==422){
     Object error=null;
     try{if(json.readValue(r.body(),Map.class) instanceof Map<?,?> m)error=m.get("error");}catch(RuntimeException ignored){}
     return new Answer(st,error==null?null:String.valueOf(error));
    }
    throw new Unavailable("PROGRAMMES_UNAVAILABLE");
   }catch(InterruptedException e){Thread.currentThread().interrupt();throw new Unavailable("PROGRAMMES_UNAVAILABLE");}
   catch(IOException|RuntimeException e){throw new Unavailable("PROGRAMMES_UNAVAILABLE");}
  }
 }
}
