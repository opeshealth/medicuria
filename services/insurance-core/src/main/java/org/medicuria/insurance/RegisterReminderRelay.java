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
 * Drawing 17: the payer_chase_days reminders. Each round, for every configured facility, the register store records the cases that waited longer than the
 * setting in force (one reminder per case version, with its audit and outbox rows), then this relay hands each pending reminder to the M37
 * inbox of role:INSURANCE_OFFICER through M37's MESSAGE workflow (POST /api/v1/operations/M37/items), the path the clinical reminders use. The message
 * carries a fixed title and the case reference only. The reminder id is the M37 command id and Idempotency-Key, so a retry after a lost answer
 * finds the same message. No HTTP call runs inside a database transaction. Off unless medicuria.insurance.reminders.base-url is set (env MEDICURIA_INSURANCE_REMINDERS_*).
 */
public final class RegisterReminderRelay{
 public static final String PATH="/api/v1/operations/M37/items",TEMPLATE="M20_PAYER_CHASE";
 public record Scope(UUID cell,UUID facility){}
 public record Settings(UUID serviceActor,List<Scope> scopes,int maxAttempts,Duration retry,Duration lease,int batch){
  public Settings{if(serviceActor==null||scopes==null||scopes.isEmpty()||maxAttempts<1||batch<1)throw new IllegalStateException("m20_reminder_relay_settings_invalid");scopes=List.copyOf(scopes);}
 }
 public record Answer(int status,String error){}
 @FunctionalInterface public interface Inbox{Answer post(UUID facility,Map<String,Object> body,UUID key)throws IOException;}
 private record Work(UUID id,UUID caseId,int attempts,UUID lease){}
 private static final System.Logger LOG=System.getLogger(RegisterReminderRelay.class.getName());
 private final InsuranceStore store;private final InsuranceRegisterStore registers;private final JdbcTemplate jdbc;private final Inbox inbox;private final Settings settings;private final Clock clock;private final RegisterFaults faults;
 public RegisterReminderRelay(InsuranceStore store,InsuranceRegisterStore registers,JdbcTemplate jdbc,Inbox inbox,Settings settings,Clock clock){
  this.store=store;this.registers=registers;this.jdbc=jdbc;this.inbox=inbox;this.settings=settings;this.clock=clock;
  this.faults=new RegisterFaults(store,jdbc,inbox,settings.serviceActor(),clock);
 }
 private Actor actor(Scope s){return new Actor(settings.serviceActor(),s.cell(),s.facility(),Set.of());}
 private static Timestamp ts(Instant i){return Timestamp.from(i);}
 /** The M37 MESSAGE for one reminder: fixed title, role recipient, the case reference only. */
 static Map<String,Object> message(UUID id,UUID caseId){
  return Map.of("recordType","MESSAGE","commandId",id.toString(),"fields",Map.of("title","Chase the payer / Relancer l\u2019assureur","recipientRef","role:INSURANCE_OFFICER",
   "templateRef",TEMPLATE,"channel","internal","severity","NORMAL","escalationRef","m20:register/"+caseId));
 }
 /**
  * True for an answer that says no to this request. No right yet (401, 403), too slow (408) or too many (429) says nothing about the request: it is tried
  * again without using up an attempt, because an administrator repairs it.
  */
 static boolean refused(Answer a){return a!=null&&a.status()>=400&&a.status()<500&&!Set.of(401,403,408,429).contains(a.status());}
 /** One round: raise, then deliver. Returns the reminders delivered. A facility that fails is logged and does not stop the others. */
 public int runOnce(){
  int delivered=0;
  for(Scope s:settings.scopes()){
   // The same round tries the insurer shares that billing could not take when their claims were sent.
   try{store.retryShares(actor(s),settings.retry());}catch(RuntimeException e){LOG.log(System.Logger.Level.ERROR,"m20 insurer shares not retried for facility "+s.facility()+": "+e.getClass().getSimpleName());}
   try{registers.raiseReminders(actor(s));}catch(RuntimeException e){LOG.log(System.Logger.Level.ERROR,"m20 reminders not raised for facility "+s.facility()+": "+e.getClass().getSimpleName());continue;}
   List<Work> work;
   try{work=lease(s);}catch(RuntimeException e){LOG.log(System.Logger.Level.ERROR,"m20 reminders not read for facility "+s.facility()+": "+e.getClass().getSimpleName());continue;}
   for(Work w:work){
    Answer a;
    try{a=inbox.post(s.facility(),message(w.id(),w.caseId()),w.id());}catch(IOException|RuntimeException e){a=null;}
    if(a!=null&&(a.status()==201||a.status()==200||(a.status()==409&&"idempotency_result_superseded".equals(a.error())))){if(finish(s,w,"DELIVERED",null))delivered++;continue;}
    boolean refused=refused(a);
    String code=a!=null&&a.status()>=400&&a.status()<500?"M37_REFUSED_"+a.status():"M37_UNAVAILABLE";
    if(refused&&w.attempts()+1>=settings.maxAttempts())finish(s,w,"DEAD_LETTERED",code);
    else retry(s,w,code,refused);
   }
   try{faults.look(s);}catch(RuntimeException e){LOG.log(System.Logger.Level.ERROR,"m20 refused reminders not told for facility "+s.facility()+": "+e.getClass().getSimpleName());}
  }
  return delivered;
 }
 /** Takes the due reminders for a limited time. Rows held by another worker are skipped, so two workers never send the same one together. */
 private List<Work> lease(Scope s){
  Instant now=clock.instant();
  return store.scoped(actor(s),()->{
   var due=jdbc.queryForList("SELECT id,case_id,attempts FROM medicuria_insurance.register_reminders WHERE cell_id=? AND facility_id=? AND state='PENDING' AND next_attempt_at<=? "+
    "AND (lease_until IS NULL OR lease_until<=?) ORDER BY created_at,id LIMIT ? FOR UPDATE SKIP LOCKED",s.cell(),s.facility(),ts(now),ts(now),settings.batch());
   List<Work> out=new ArrayList<>();
   for(var r:due){
    UUID id=(UUID)r.get("id"),lease=UUID.randomUUID();
    jdbc.update("UPDATE medicuria_insurance.register_reminders SET lease_id=?,lease_until=? WHERE cell_id=? AND facility_id=? AND id=?",lease,ts(now.plus(settings.lease())),s.cell(),s.facility(),id);
    out.add(new Work(id,(UUID)r.get("case_id"),((Number)r.get("attempts")).intValue(),lease));
   }
   return out;
  });
 }
 /** Puts a reminder back for later, waiting longer after each attempt (up to ten times the base delay). Only the holder of the current lease may do it. */
 private void retry(Scope s,Work w,String code,boolean counts){
  int attempts=w.attempts()+(counts?1:0);
  Instant next=clock.instant().plus(settings.retry().multipliedBy(Math.max(1,Math.min(attempts,10))));
  store.scoped(actor(s),()->jdbc.update("UPDATE medicuria_insurance.register_reminders SET attempts=?,last_error=?,next_attempt_at=?,lease_id=NULL,lease_until=NULL "+
   "WHERE cell_id=? AND facility_id=? AND id=? AND state='PENDING' AND lease_id=?",attempts,code,ts(next),s.cell(),s.facility(),w.id(),w.lease()));
 }
 /** Terminal state with its audit and outbox rows in the same transaction. False when another worker took the lease over. */
 private boolean finish(Scope s,Work w,String state,String code){
  return store.scoped(actor(s),()->{
   int n=jdbc.update("UPDATE medicuria_insurance.register_reminders SET state=?,attempts=attempts+?,last_error=?,delivered_at=CASE WHEN ?='DELIVERED' THEN clock_timestamp() END,lease_id=NULL,lease_until=NULL "+
    "WHERE cell_id=? AND facility_id=? AND id=? AND state='PENDING' AND lease_id=?",state,"DELIVERED".equals(state)?0:1,code,state,s.cell(),s.facility(),w.id(),w.lease());
   if(n!=1)return false;
   UUID ev=UUID.randomUUID();String action="register.reminder_"+state.toLowerCase(Locale.ROOT);
   jdbc.update("INSERT INTO medicuria_insurance.audit_events(id,cell_id,facility_id,aggregate_id,action,version,actor_id,command_id) VALUES(?,?,?,?,?,?,?,?)",
    ev,s.cell(),s.facility(),w.caseId(),action,1L,settings.serviceActor(),w.id());
   jdbc.update("INSERT INTO medicuria_insurance.outbox(id,cell_id,facility_id,aggregate_id,event_type,payload) VALUES(?,?,?,?,?,?::jsonb)",ev,s.cell(),s.facility(),w.caseId(),
    "m20."+action,"{\"reminder\":\""+w.id()+"\",\"state\":\""+state+"\"}");
   return true;
  });
 }
 /** HTTPS client of the M37 items endpoint with a service-principal token per facility. No redirect is followed. */
 public static final class Https implements Inbox{
  private final URI origin;private final Function<UUID,String> token;private final HttpClient http;private final JsonMapper json;private final Duration timeout;
  public Https(URI origin,Function<UUID,String> token,HttpClient http,JsonMapper json,Duration timeout){
   if(http.followRedirects()!=HttpClient.Redirect.NEVER)throw new IllegalStateException("m20_reminder_relay_redirects");
   this.origin=origin;this.token=token;this.http=http;this.json=json;this.timeout=timeout;
  }
  /** Hands one reminder to the notification service. The answer, good or bad, is returned as it is; no answer at all is thrown. */
  @Override public Answer post(UUID facility,Map<String,Object> body,UUID key)throws IOException{
   String bearer=token.apply(facility);
   if(bearer==null||bearer.isBlank())throw new IOException("M37_TOKEN_UNAVAILABLE");
   try{
    var r=http.send(HttpRequest.newBuilder(origin.resolve(PATH)).timeout(timeout).header("Authorization","Bearer "+bearer).header("Idempotency-Key",key.toString())
     .header("Content-Type","application/json").header("Accept","application/json").POST(HttpRequest.BodyPublishers.ofString(json.writeValueAsString(body))).build(),
     HttpResponse.BodyHandlers.ofString());
    Object error=null;
    try{if(json.readValue(r.body(),Map.class) instanceof Map<?,?> m)error=m.get("error");}catch(RuntimeException ignored){}
    return new Answer(r.statusCode(),error==null?null:String.valueOf(error));
   }catch(InterruptedException e){Thread.currentThread().interrupt();throw new IOException("M37_UNAVAILABLE");}
  }
 }
}
