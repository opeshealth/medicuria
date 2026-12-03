package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.NotificationDispatcher.DispatchResult;
import org.medicuria.operations.OperationsConnectorService.NotificationLease;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * M37 durable delivery completion. Builds on the existing lease (OperationsConnectorService) and
 * the existing notification_jobs/items/audit_events/outbox tables; it never sends outside the injected
 * NotificationDispatcher and never marks anything DELIVERED without a verified provider receipt.
 * Business effects are idempotent under at-least-once provider delivery (no exactly-once promise for SMS/e-mail).
 */
public final class NotificationDeliveryService {
 private static final Logger LOG=LoggerFactory.getLogger(NotificationDeliveryService.class);
 private static final Set<String> STATES=Set.of("QUEUED","SENT","DELIVERED","ACKNOWLEDGED","FAILED",
  "RETRYING","ESCALATED","DEAD_LETTERED");
 private static final Duration RECEIPT_WAIT=Duration.ofMinutes(15),ACK_WINDOW=Duration.ofMinutes(30),
  BACKPRESSURE=Duration.ofMinutes(2),CONFIG_WAIT=Duration.ofMinutes(10),SKEW=Duration.ofMinutes(5);
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final OperationsConnectorService connector;
 private final NotificationDispatcher dispatcher;
 private final NotificationRetryPolicy retry;
 private final NotificationRateLimiter limiter;
 private final JsonMapper json;
 private final Clock clock;
 private final int providerPerMinute,tenantPerMinute,recipientPerMinute;
 private final RecipientDirectory directory;

 public NotificationDeliveryService(OperationsStore store,JdbcTemplate jdbc,OperationsConnectorService connector,
  NotificationDispatcher dispatcher,NotificationRetryPolicy retry,NotificationRateLimiter limiter,
  JsonMapper json,Clock clock,int providerPerMinute,int tenantPerMinute,int recipientPerMinute,RecipientDirectory directory){
  this.directory=Objects.requireNonNull(directory);
  this.store=store;this.jdbc=jdbc;this.connector=connector;this.dispatcher=dispatcher;this.retry=retry;
  this.limiter=limiter;this.json=json;this.clock=clock;this.providerPerMinute=providerPerMinute;
  this.tenantPerMinute=tenantPerMinute;this.recipientPerMinute=recipientPerMinute;
 }

 // ---------------------------------------------------------------- helpers
 static String sha(String s){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable");}
 }
 private Timestamp ts(Instant i){return Timestamp.from(i);}
 private static void bounded(int limit){if(limit<1||limit>100)throw new WorkflowViolation("invalid_limit");}

 private record Job(UUID item,String state,int attempts,int max,String channel,String recipient,String template,
  String sensitivity,String locale,UUID lease){}
 private Job lockJob(OperationWorkflow.Actor a,UUID item,String extraWhere,Object...args){
  List<Object> p=new ArrayList<>(List.of(a.cell(),a.facility(),item));p.addAll(Arrays.asList(args));
  List<Job> rows=jdbc.query("SELECT item_id,state,delivery_attempts,max_attempts,channel,recipient_ref,template_ref,"+
   "sensitivity,locale,lease_id FROM medicuria_operations.notification_jobs "+
   "WHERE cell_id=? AND facility_id=? AND item_id=? "+extraWhere+" FOR UPDATE",
   (rs,i)->new Job(rs.getObject("item_id",UUID.class),rs.getString("state"),rs.getInt("delivery_attempts"),
    rs.getInt("max_attempts"),rs.getString("channel"),rs.getString("recipient_ref"),rs.getString("template_ref"),
    rs.getString("sensitivity"),rs.getString("locale"),rs.getObject("lease_id",UUID.class)),p.toArray());
  return rows.isEmpty()?null:rows.getFirst();
 }
 /** Audit + outbox in the caller's transaction; payload never contains recipient, body or free text. */
 private void audit(OperationWorkflow.Actor a,UUID item,String action,String from,String to,String code,
  String traceId){
  long version=Optional.ofNullable(jdbc.queryForObject("SELECT version FROM medicuria_operations.items "+
   "WHERE cell_id=? AND facility_id=? AND id=?",Long.class,a.cell(),a.facility(),item)).orElseThrow();
  UUID event=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.audit_events(event_id,cell_id,facility_id,item_id,module_id,action,"+
   "from_status,to_status,item_version,actor_id,command_id,field_digest) VALUES(?,?,?,?,'M37',?,?,?,?,?,?,?)",
   event,a.cell(),a.facility(),item,action,from,to,version,a.actor(),UUID.randomUUID(),
   sha(item+"|"+action+"|"+from+"|"+to+"|"+(code==null?"":code)+"|"+traceId));
  jdbc.update("INSERT INTO medicuria_operations.outbox(event_id,cell_id,facility_id,item_id,module_id,event_type,"+
   "event_version,payload) VALUES(?,?,?,?,'M37',?,?,?::jsonb)",event,a.cell(),a.facility(),item,action,version,
   json.writeValueAsString(Map.of("itemId",item.toString(),"module","M37","state",to,"code",code==null?"":code,
    "traceId",traceId)));
  // Tamper-evident chain; the caller holds the job row lock, so seq cannot race.
  var last=jdbc.queryForList("SELECT seq,event_hash FROM medicuria_operations.notification_audit_chain WHERE cell_id=? AND facility_id=? "+
   "AND item_id=? ORDER BY seq DESC LIMIT 1",a.cell(),a.facility(),item);
  int seq=last.isEmpty()?1:((Number)last.getFirst().get("seq")).intValue()+1;
  String prev=last.isEmpty()?"0".repeat(64):(String)last.getFirst().get("event_hash");
  jdbc.update("INSERT INTO medicuria_operations.notification_audit_chain(cell_id,facility_id,item_id,seq,event_id,prev_hash,event_hash) "+
   "VALUES(?,?,?,?,?,?,?)",a.cell(),a.facility(),item,seq,event,prev,sha(prev+"|"+event+"|"+action+"|"+from+"|"+to+"|"+(code==null?"":code)));
 }
 /** Recomputes the chain; false means a link was altered, removed or reordered. */
 public boolean verifyAuditChain(OperationWorkflow.Actor a,UUID item){
  a.require("m37:deliver");
  return store.scoped(a,()->{
   var rows=jdbc.queryForList("SELECT c.seq,c.event_id,c.prev_hash,c.event_hash,e.action,e.from_status,e.to_status FROM "+
    "medicuria_operations.notification_audit_chain c JOIN medicuria_operations.audit_events e ON e.cell_id=c.cell_id AND "+
    "e.facility_id=c.facility_id AND e.event_id=c.event_id WHERE c.cell_id=? AND c.facility_id=? AND c.item_id=? ORDER BY c.seq",
    a.cell(),a.facility(),item);
   String prev="0".repeat(64);int n=1;
   for(var r:rows){
    if(((Number)r.get("seq")).intValue()!=n++||!prev.equals(r.get("prev_hash")))return false;
    // the code is bound inside the hash via the outbox payload, so recompute from the stored outbox code
    String code=jdbc.queryForObject("SELECT COALESCE(payload->>'code','') FROM medicuria_operations.outbox WHERE cell_id=? AND facility_id=? AND event_id=?",
     String.class,a.cell(),a.facility(),r.get("event_id"));
    String h=sha(prev+"|"+r.get("event_id")+"|"+r.get("action")+"|"+r.get("from_status")+"|"+r.get("to_status")+"|"+code);
    if(!h.equals(r.get("event_hash")))return false;
    prev=h;
   }
   return !rows.isEmpty();
  });
 }
 // ---------------------------------------------------------------- outbox publisher (at-least-once)
 public interface OutboxSink{void publish(UUID eventId,String eventType,String payloadJson);}
 /** Publishes unpublished M37 events in order; a sink failure stops the batch and leaves the rest for redelivery. */
 public int publishOutbox(OperationWorkflow.Actor a,int max,OutboxSink sink){
  a.require("m37:publish");bounded(max);
  return store.scoped(a,()->{
   var rows=jdbc.queryForList("SELECT event_id,event_type,payload::text AS payload FROM medicuria_operations.outbox "+
    "WHERE cell_id=? AND facility_id=? AND module_id='M37' AND published_at IS NULL ORDER BY created_at,event_id LIMIT ? "+
    "FOR UPDATE SKIP LOCKED",a.cell(),a.facility(),max);
   int done=0;
   for(var r:rows){
    UUID id=(UUID)r.get("event_id");
    try{sink.publish(id,(String)r.get("event_type"),(String)r.get("payload"));}
    catch(RuntimeException e){LOG.warn("m37.outbox sink_failed event={}",id);break;}
    jdbc.update("UPDATE medicuria_operations.outbox SET published_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND event_id=?",
     a.cell(),a.facility(),id);
    done++;
   }
   return done;
  });
 }
 private void syncItem(OperationWorkflow.Actor a,UUID item,String state){
  if(jdbc.update("UPDATE medicuria_operations.items SET status=?,version=version+1,last_actor=?,"+
   "updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M37'",
   state,a.actor(),a.cell(),a.facility(),item)!=1)throw new WorkflowViolation("item_missing");
 }
 /** Moves a job and its workflow item to newState (SENT keeps the item status) and audits it. */
 private void move(OperationWorkflow.Actor a,Job j,String to,String action,String code,String errClass,
  Instant next,String trace){
  boolean terminalDead="DEAD_LETTERED".equals(to);
  jdbc.update("UPDATE medicuria_operations.notification_jobs SET state=?,lease_id=NULL,lease_until=NULL,"+
   "next_attempt_at=?,last_error_code=?,last_error_class=?,"+
   "dead_lettered_at=CASE WHEN ? THEN clock_timestamp() ELSE dead_lettered_at END,"+
   "updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND item_id=?",
   to,next==null?null:ts(next),code,errClass,terminalDead,a.cell(),a.facility(),j.item());
  if(!"SENT".equals(to))syncItem(a,j.item(),to);
  audit(a,j.item(),action,j.state(),to,code,trace);
 }

 // ---------------------------------------------------------------- completion of a leased attempt
 /** Fenced by lease_id and lease expiry: a stale worker can never overwrite a newer lease. */
 public void complete(OperationWorkflow.Actor a,UUID item,UUID leaseId,DispatchResult result,String trace){
  a.require("m37:deliver");
  store.scoped(a,()->{
   Job j=lockJob(a,item,"AND lease_id=? AND lease_until>clock_timestamp() AND state IN('QUEUED','FAILED','RETRYING')",leaseId);
   if(j==null)throw new WorkflowViolation("lease_lost");
   Instant now=clock.instant();
   String outcome,code=null,errClass=null,providerRef=null;
   switch(result){
    case DispatchResult.Accepted r->{outcome="ACCEPTED";providerRef=r.providerRef();}
    case DispatchResult.Transient r->{outcome="TRANSIENT";code=r.code();errClass="TRANSIENT";}
    case DispatchResult.Permanent r->{outcome="PERMANENT";code=r.code();errClass="PERMANENT";}
    case DispatchResult.NotConfigured r->{outcome="CONFIG";code=r.code();errClass="CONFIG";}
   }
   writeAttempt(a,j,leaseId,outcome,code,providerRef,trace);
   LOG.info("m37.attempt trace={} item={} attempt={} outcome={} code={} recipient={}",trace,item,j.attempts(),outcome,code,
    sha(j.recipient()).substring(0,8));
   switch(outcome){
    case "ACCEPTED"->{
     jdbc.update("UPDATE medicuria_operations.notification_jobs SET delivery_ref=? WHERE cell_id=? AND facility_id=? AND item_id=?",
      providerRef,a.cell(),a.facility(),item);
     jdbc.update("UPDATE medicuria_operations.notification_jobs SET sent_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND item_id=?",
      a.cell(),a.facility(),item);
     move(a,j,"SENT","M37_SENT",null,null,now.plus(Duration.ofMinutes(settings(a).receipt())),trace);}
    case "TRANSIENT"->failTransient(a,j,code,trace,now);
    case "PERMANENT"->move(a,j,"DEAD_LETTERED","M37_DEAD_LETTER",code,"PERMANENT",null,trace);
    default->{ // CONFIG / backpressure: do not burn an attempt
     boolean limited="rate_limited".equals(code),escalation=limited&&escalation(a,item);
     String before=limited?jdbc.queryForObject("SELECT COALESCE(last_error_code,'') FROM medicuria_operations.notification_jobs WHERE cell_id=? "+
      "AND facility_id=? AND item_id=?",String.class,a.cell(),a.facility(),item):null;
     jdbc.update("UPDATE medicuria_operations.notification_jobs SET delivery_attempts=GREATEST(delivery_attempts-1,0),"+
      "lease_id=NULL,lease_until=NULL,next_attempt_at=?,last_error_code=?,last_error_class='CONFIG',updated_at=clock_timestamp() "+
      "WHERE cell_id=? AND facility_id=? AND item_id=?",
      ts(escalation?now.truncatedTo(ChronoUnit.MINUTES).plusSeconds(61):now.plus(limited?BACKPRESSURE:CONFIG_WAIT)),code,a.cell(),a.facility(),item);
     // A held message is never silent: the first hold is audited and published, and a hold past the deadline becomes a dead letter,
     // which the escalation sweep raises to people. Without this a message could wait behind the limit for ever.
     if(limited&&late(a,item))move(a,j,"DEAD_LETTERED","M37_DEAD_LETTER","deadline_exceeded","CONFIG",null,trace);
     else if(limited&&!"rate_limited".equals(before))
      audit(a,item,escalation?"M37_ESCALATION_RATE_HELD":"M37_RATE_HELD",j.state(),j.state(),code,trace);}
   }
   if(!"ACCEPTED".equals(outcome))raiseLocally(a,item,code,trace);
   return Boolean.TRUE;
  });
 }
 /** Policy refusal (no consent, opt-out, restricted content, missing template): dead-letter, never sent. */
 public void refuse(OperationWorkflow.Actor a,UUID item,UUID leaseId,String code,String trace){
  a.require("m37:deliver");
  store.scoped(a,()->{
   Job j=lockJob(a,item,"AND lease_id=? AND lease_until>clock_timestamp() AND state IN('QUEUED','FAILED','RETRYING')",leaseId);
   if(j==null)throw new WorkflowViolation("lease_lost");
   writeAttempt(a,j,leaseId,"POLICY",code,null,trace);
   move(a,j,"DEAD_LETTERED","M37_DEAD_LETTER",code,"POLICY",null,trace);
   raiseLocally(a,item,code,trace);
   return Boolean.TRUE;
  });
 }
 /**
  * Internal messages never leave the hospital: the local inbox is the delivery, in one database transaction, with no provider, no provider
  * quota and no internet. Human acknowledgement stays separate.
  */
 private void deliverLocally(OperationWorkflow.Actor a,NotificationLease l,String trace){
  store.scoped(a,()->{
   Job j=lockJob(a,l.itemId(),"AND lease_id=? AND lease_until>clock_timestamp() AND state IN('QUEUED','FAILED','RETRYING')",l.leaseId());
   if(j==null)throw new WorkflowViolation("lease_lost");
   writeAttempt(a,j,l.leaseId(),"ACCEPTED",null,null,trace,LOCAL_INBOX);
   jdbc.update("UPDATE medicuria_operations.notification_jobs SET sent_at=clock_timestamp(),delivered_at=clock_timestamp(),"+
    "ack_deadline_at=clock_timestamp()+make_interval(mins=>?) WHERE cell_id=? AND facility_id=? AND item_id=?",
    settings(a).ack(),a.cell(),a.facility(),l.itemId());
   move(a,j,"DELIVERED","M37_DELIVERED_LOCAL",null,null,null,trace);
   return Boolean.TRUE;
  });
 }
 static final String LOCAL_INBOX="local-inbox";
 /** Raises an urgent external message in the local inbox once. The caller holds the job row lock. The transport state is not changed. */
 private boolean raiseLocally(OperationWorkflow.Actor a,UUID item,String code,String trace){
  if(!escalation(a,item)||jdbc.update("UPDATE medicuria_operations.notification_jobs SET local_escalated_at=clock_timestamp() WHERE cell_id=? "+
    "AND facility_id=? AND item_id=? AND local_escalated_at IS NULL AND channel<>'internal' AND state<>'ACKNOWLEDGED'",a.cell(),a.facility(),item)!=1)return false;
  String state=jdbc.queryForObject("SELECT state FROM medicuria_operations.notification_jobs WHERE cell_id=? AND facility_id=? AND item_id=?",
   String.class,a.cell(),a.facility(),item);
  audit(a,item,"M37_LOCAL_ESCALATION",state,state,code,trace);
  return true;
 }
 private boolean late(OperationWorkflow.Actor a,UUID item){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT COALESCE(deliver_by<clock_timestamp(),false) FROM medicuria_operations.notification_jobs "+
   "WHERE cell_id=? AND facility_id=? AND item_id=?",Boolean.class,a.cell(),a.facility(),item));
 }
 private boolean escalation(OperationWorkflow.Actor a,UUID item){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT "+OperationsConnectorService.ESCALATION+" FROM medicuria_operations.items i "+
   "WHERE i.cell_id=? AND i.facility_id=? AND i.id=?",Boolean.class,a.cell(),a.facility(),item));
 }
 private void failTransient(OperationWorkflow.Actor a,Job j,String code,String trace,Instant now){
  if(late(a,j.item()))move(a,j,"DEAD_LETTERED","M37_DEAD_LETTER","deadline_exceeded","TRANSIENT",null,trace);
  else if(j.attempts()>=j.max())move(a,j,"DEAD_LETTERED","M37_DEAD_LETTER","retries_exhausted:"+code,"TRANSIENT",null,trace);
  else move(a,j,"RETRYING","M37_RETRY",code,"TRANSIENT",now.plus(retry.delayAfter(j.attempts())),trace);
  raiseLocally(a,j.item(),code,trace);
 }
 private void writeAttempt(OperationWorkflow.Actor a,Job j,UUID lease,String outcome,String code,String providerRef,String trace){
  writeAttempt(a,j,lease,outcome,code,providerRef,trace,dispatcher.provider());
 }
 private void writeAttempt(OperationWorkflow.Actor a,Job j,UUID lease,String outcome,String code,String providerRef,String trace,String provider){
  jdbc.update("INSERT INTO medicuria_operations.notification_attempts(attempt_id,cell_id,facility_id,item_id,lease_id,"+
   "attempt_no,provider,outcome,error_code,provider_ref_hash,trace_id,actor_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",
   UUID.randomUUID(),a.cell(),a.facility(),j.item(),lease,Math.max(1,j.attempts()),provider,outcome,code,
   providerRef==null?null:sha(providerRef),trace,a.actor());
 }


 public record Settings(boolean internal,boolean email,boolean sms,boolean push,String locale,int ack,int receipt,long revision){
  boolean enabled(String c){return switch(c){case "internal"->internal;case "email"->email;case "sms"->sms;case "push"->push;default->false;};}
 }
 /** Per-hospital settings. Absent row means safe defaults: internal only, external channels OFF (fail closed). */
 private Settings settings(OperationWorkflow.Actor a){
  var r=jdbc.queryForList("SELECT * FROM medicuria_operations.notification_settings WHERE cell_id=? AND facility_id=?",a.cell(),a.facility());
  if(r.isEmpty())return new Settings(true,false,false,false,"en",30,15,0);
  var m=r.getFirst();
  return new Settings((Boolean)m.get("internal_enabled"),(Boolean)m.get("email_enabled"),(Boolean)m.get("sms_enabled"),
   (Boolean)m.get("push_enabled"),((String)m.get("default_locale")).trim(),((Number)m.get("ack_window_minutes")).intValue(),
   ((Number)m.get("receipt_wait_minutes")).intValue(),((Number)m.get("revision")).longValue());
 }
 public Settings getSettings(OperationWorkflow.Actor a){a.require("m37:deliver");return store.scoped(a,()->settings(a));}
 /** Optimistic revision check prevents lost updates between two administrators. */
 public long putSettings(OperationWorkflow.Actor a,boolean internal,boolean email,boolean sms,boolean push,String locale,
  int ack,int receipt,long expectedRevision){
  a.require("m37:approve");
  if(!Set.of("en","fr").contains(locale)||ack<1||ack>1440||receipt<1||receipt>240)throw new WorkflowViolation("invalid_settings");
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext(?))::text","m37settings|"+a.cell()+"|"+a.facility());
   Settings cur=settings(a);
   if(cur.revision()!=expectedRevision)throw new WorkflowViolation("stale_revision");
   if(cur.revision()==0)jdbc.update("INSERT INTO medicuria_operations.notification_settings(cell_id,facility_id,internal_enabled,email_enabled,"+
    "sms_enabled,push_enabled,default_locale,ack_window_minutes,receipt_wait_minutes,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),internal,email,sms,push,locale,ack,receipt,a.actor());
   else jdbc.update("UPDATE medicuria_operations.notification_settings SET internal_enabled=?,email_enabled=?,sms_enabled=?,push_enabled=?,"+
    "default_locale=?,ack_window_minutes=?,receipt_wait_minutes=?,revision=revision+1,updated_by=?,updated_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=?",internal,email,sms,push,locale,ack,receipt,a.actor(),a.cell(),a.facility());
   return cur.revision()+1;
  });
 }

 /** Share of the provider account for this facility. No row means the facility uses what no facility was promised. */
 public record ProviderAllocation(String provider,int accountPerMinute,int reservePercent,Integer perMinute,long allocatedElsewhere,long revision){}
 public ProviderAllocation getAllocation(OperationWorkflow.Actor a){a.require("m37:deliver");return store.scoped(a,()->allocation(a));}
 private ProviderAllocation allocation(OperationWorkflow.Actor a){
  String p=dispatcher.provider();
  var r=jdbc.queryForList("SELECT per_minute,revision FROM medicuria_operations.notification_provider_allocations WHERE cell_id=? AND facility_id=? AND provider=?",
   a.cell(),a.facility(),p);
  long other=Optional.ofNullable(jdbc.queryForObject("SELECT medicuria_operations.notification_allocated_elsewhere(?)",Long.class,p)).orElseThrow();
  return new ProviderAllocation(p,providerPerMinute,limiter.limits(a,tenantPerMinute,recipientPerMinute).reservePercent(),r.isEmpty()?null:((Number)r.getFirst().get("per_minute")).intValue(),
   other,r.isEmpty()?0:((Number)r.getFirst().get("revision")).longValue());
 }
 /** The sum of all allocations never exceeds the account, so an allocation is a real share and not a wish. */
 public long putAllocation(OperationWorkflow.Actor a,int perMinute,long expectedRevision){
  a.require("m37:approve");
  if(perMinute<0||perMinute>100000)throw new WorkflowViolation("invalid_settings");
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext(?))::text","m37allocation|"+dispatcher.provider());
   ProviderAllocation cur=allocation(a);
   if(cur.revision()!=expectedRevision)throw new WorkflowViolation("stale_revision");
   if(perMinute+cur.allocatedElsewhere()>cur.accountPerMinute())throw new WorkflowViolation("allocation_exceeds_account");
   jdbc.update("INSERT INTO medicuria_operations.notification_provider_allocations(cell_id,facility_id,provider,per_minute,updated_by) VALUES(?,?,?,?,?) "+
    "ON CONFLICT(cell_id,facility_id,provider) DO UPDATE SET per_minute=EXCLUDED.per_minute,revision=notification_provider_allocations.revision+1,"+
    "updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp()",a.cell(),a.facility(),cur.provider(),perMinute,a.actor());
   jdbc.update("INSERT INTO medicuria_operations.notification_allocation_history(cell_id,facility_id,provider,revision,per_minute,actor_id) VALUES(?,?,?,?,?,?)",
    a.cell(),a.facility(),cur.provider(),cur.revision()+1,perMinute,a.actor());
   return cur.revision()+1;
  });
 }

 /** Delivery limits of this facility. Revision 0 means the deployment defaults apply. */
 public NotificationRateLimiter.Limits getLimits(OperationWorkflow.Actor a){a.require("m37:deliver");return store.scoped(a,()->limiter.limits(a,tenantPerMinute,recipientPerMinute));}
 public long putLimits(OperationWorkflow.Actor a,int facilityPerMinute,int recipient,int reservePercent,List<String> routineSeverities,long expectedRevision){
  a.require("m37:approve");
  if(facilityPerMinute<1||facilityPerMinute>100000||recipient<1||recipient>60||reservePercent<5||reservePercent>50||routineSeverities==null||routineSeverities.size()>10)throw new WorkflowViolation("invalid_settings");
  String[] routine=routineSeverities.stream().map(v->v==null?"":v.strip().toUpperCase(Locale.ROOT)).distinct().toArray(String[]::new);
  for(String v:routine)if(!v.matches("[A-Z][A-Z0-9_]{0,19}")||Set.of("CRITICAL","EMERGENCY").contains(v))throw new WorkflowViolation("invalid_settings");
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext(?))::text","m37limits|"+a.cell()+"|"+a.facility());
   long revision=limiter.limits(a,tenantPerMinute,recipientPerMinute).revision();
   if(revision!=expectedRevision)throw new WorkflowViolation("stale_revision");
   jdbc.update(c->{
    var p=c.prepareStatement("INSERT INTO medicuria_operations.notification_limit_settings(cell_id,facility_id,revision,facility_per_minute,recipient_per_minute,reserve_percent,routine_severities,actor_id) VALUES(?,?,?,?,?,?,?,?)");
    p.setObject(1,a.cell());p.setObject(2,a.facility());p.setLong(3,revision+1);p.setInt(4,facilityPerMinute);p.setInt(5,recipient);p.setInt(6,reservePercent);
    p.setArray(7,c.createArrayOf("text",routine));p.setObject(8,a.actor());return p;});
   return revision+1;
  });
 }

 // ---------------------------------------------------------------- scheduling and authorized redrive
 /** Schedules a still-QUEUED message for a future instant (max 30 days). Lease already honours next_attempt_at. */
 public void schedule(OperationWorkflow.Actor a,UUID item,Instant at){
  a.require("m37:retry");
  Instant now=clock.instant();
  if(at==null||at.isBefore(now)||at.isAfter(now.plus(Duration.ofDays(30))))throw new WorkflowViolation("invalid_schedule");
  store.scoped(a,()->{
   Job j=lockJob(a,item,"");
   if(j==null)throw new WorkflowViolation("not_found");
   if(!"QUEUED".equals(j.state())||j.lease()!=null)throw new WorkflowViolation("not_schedulable");
   jdbc.update("UPDATE medicuria_operations.notification_jobs SET next_attempt_at=?,updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND item_id=?",
    ts(at),a.cell(),a.facility(),item);
   audit(a,item,"M37_SCHEDULED","QUEUED","QUEUED",null,UUID.randomUUID().toString());
   return Boolean.TRUE;
  });
 }
 /**
  * Authorized redrive of a dead letter: needs m37:redrive and a written reason. The message returns to QUEUED with
  * fresh attempts and a new deadline; consent, channel settings and template checks all run again at dispatch.
  */
 public void redrive(OperationWorkflow.Actor a,UUID item,String reason){
  a.require("m37:redrive");
  if(reason==null||reason.strip().length()<8||reason.length()>200)throw new WorkflowViolation("reason_required");
  store.scoped(a,()->{
   Job j=lockJob(a,item,"");
   if(j==null)throw new WorkflowViolation("not_found");
   if(!"DEAD_LETTERED".equals(j.state()))throw new WorkflowViolation("not_dead_lettered");
   String prev=jdbc.queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE cell_id=? AND facility_id=? AND item_id=?",
    String.class,a.cell(),a.facility(),item);
   jdbc.update("INSERT INTO medicuria_operations.notification_redrives(redrive_id,cell_id,facility_id,item_id,actor_id,reason,previous_error_code) VALUES(?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),item,a.actor(),reason.strip(),prev);
   jdbc.update("UPDATE medicuria_operations.notification_jobs SET state='QUEUED',delivery_attempts=0,dead_lettered_at=NULL,escalated_at=NULL,local_escalated_at=NULL,delivery_ref=NULL,"+
    "deliver_by=clock_timestamp()+interval '24 hours' WHERE cell_id=? AND facility_id=? AND item_id=?",a.cell(),a.facility(),item);
   move(a,j,"QUEUED","M37_REDRIVE",null,null,null,UUID.randomUUID().toString());
   return Boolean.TRUE;
  });
 }

 // ---------------------------------------------------------------- orchestrated worker batch
 public record BatchResult(int leased,int sent,int retried,int refused,int deferred){}
 public BatchResult dispatchBatch(OperationWorkflow.Actor a,int max){
  a.require("m37:deliver");
  List<NotificationLease> leases=connector.leaseNotifications(a,max);
  int sent=0,retried=0,refused=0,deferred=0;
  for(NotificationLease l:leases){
   String trace=UUID.randomUUID().toString();
   try{
    Prepared p=store.scoped(a,()->prepare(a,l));
    if(p.refusal()!=null){refuse(a,l.itemId(),l.leaseId(),p.refusal(),trace);refused++;continue;}
    if("internal".equals(l.channel())){deliverLocally(a,l,trace);sent++;continue;}
    String rate=rateCheck(a,l,p.escalation());
    if(rate!=null){complete(a,l.itemId(),l.leaseId(),new DispatchResult.NotConfigured(rate),trace);deferred++;continue;}
    DispatchResult r;
    try{r=dispatcher.dispatch(new NotificationDispatcher.DispatchRequest(l.itemId(),a.cell(),a.facility(),
      l.attempt(),l.channel(),l.recipientRef(),p.body(),trace));}
    catch(RuntimeException e){r=new DispatchResult.Transient("dispatcher_exception");}
    complete(a,l.itemId(),l.leaseId(),r,trace);
    switch(r){
     case DispatchResult.Accepted x->sent++;
     case DispatchResult.Transient x->retried++;
     case DispatchResult.Permanent x->refused++;
     case DispatchResult.NotConfigured x->deferred++;
    }
   }catch(WorkflowViolation e){LOG.warn("m37.batch trace={} item={} code={}",trace,l.itemId(),e.getMessage());}
  }
  return new BatchResult(leases.size(),sent,retried,refused,deferred);
 }
 private static boolean person(String recipient){
  try{return UUID.fromString(recipient.startsWith("staff:")?recipient.substring(6):recipient)!=null;}catch(IllegalArgumentException e){return false;}
 }
 private String rateCheck(OperationWorkflow.Actor a,NotificationLease l,boolean escalation){
  return limiter.tryAcquire(a,escalation,dispatcher.provider(),providerPerMinute,tenantPerMinute,sha(l.recipientRef()),recipientPerMinute)
   ?null:"rate_limited";
 }
 private record Prepared(String body,String refusal,boolean escalation){
  Prepared(String body,String refusal){this(body,refusal,false);}
 }
 private Prepared prepare(OperationWorkflow.Actor a,NotificationLease l){
  Job j=lockJob(a,l.itemId(),"AND lease_id=?",l.leaseId());
  if(j==null)return new Prepared(null,"lease_lost");
  boolean external=!"internal".equals(j.channel());
  if(!settings(a).enabled(j.channel()))return new Prepared(null,"channel_disabled");
  // An inbox belongs to a person. A message nobody could open is refused and raised, not reported as delivered.
  if(!external&&!person(j.recipient()))return new Prepared(null,"recipient_unresolved");
  if(external){
   var denied=directory.refusal(a,j.recipient(),j.channel());
   if(denied.isPresent())return new Prepared(null,denied.get());
   var pref=jdbc.queryForList("SELECT opted_in,allow_restricted FROM medicuria_operations.notification_preferences "+
    "WHERE cell_id=? AND facility_id=? AND recipient_ref=? AND channel=?",a.cell(),a.facility(),j.recipient(),j.channel());
   if(pref.isEmpty())return new Prepared(null,"no_consent");
   if(!Boolean.TRUE.equals(pref.getFirst().get("opted_in")))return new Prepared(null,"recipient_opted_out");
   if("RESTRICTED".equals(j.sensitivity())&&!Boolean.TRUE.equals(pref.getFirst().get("allow_restricted")))
    return new Prepared(null,"restricted_content_external_denied");
  }
  List<String> bodies=jdbc.queryForList("SELECT body FROM medicuria_operations.notification_templates "+
   "WHERE cell_id=? AND facility_id=? AND template_ref=? AND locale=? AND active",String.class,
   a.cell(),a.facility(),j.template(),j.locale());
  if(bodies.isEmpty())return new Prepared(null,"template_missing");
  List<Map<String,Object>> f=jdbc.queryForList("SELECT fields->>'severity' AS severity,fields->>'dueAt' AS due "+
   "FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),j.item());
  Map<String,String> vars=new HashMap<>();
  // 4-4 grouping: a digit-heavy item prefix (e.g. 41162742) would otherwise trip the 6+ digit identifier filter and dead-letter a harmless alert
  String idText=j.item().toString();
  vars.put("reference",idText.substring(0,4)+"-"+idText.substring(4,8));
  if(!f.isEmpty()){
   if(f.getFirst().get("severity")!=null)vars.put("severity",f.getFirst().get("severity").toString());
   if(f.getFirst().get("due")!=null)vars.put("dueAt",f.getFirst().get("due").toString());
  }
  try{return new Prepared(NotificationTemplates.render(bodies.getFirst(),vars,j.channel()),null,escalation(a,j.item()));}
  catch(WorkflowViolation e){return new Prepared(null,e.getMessage());}
 }

 // ---------------------------------------------------------------- signed provider receipts
 public enum ReceiptStatus{APPLIED,DUPLICATE,RECORDED_NO_CHANGE}
 /** Caller has ALREADY verified the HMAC (ProviderSignature) over rawBody for exactly this cell/facility. */
 public ReceiptStatus applyReceipt(UUID cell,UUID facility,String provider,String keyId,byte[] rawBody){
  Map<String,Object> m;
  try{@SuppressWarnings("unchecked") Map<String,Object> t=json.readValue(rawBody,Map.class);m=t;}
  catch(RuntimeException e){throw new WorkflowViolation("callback_rejected");}
  String eventId=str(m.get("eventId"),120),ref=str(m.get("providerRef"),160),type=str(m.get("type"),16);
  Instant at;
  try{at=Instant.parse(str(m.get("occurredAt"),40));}catch(RuntimeException e){throw new WorkflowViolation("callback_rejected");}
  if(!Set.of("DELIVERED","FAILED","BOUNCED").contains(type)||at.isAfter(clock.instant().plus(SKEW)))
   throw new WorkflowViolation("callback_rejected");
  String digest=sha(new String(rawBody,StandardCharsets.UTF_8));
  UUID systemId=UUID.nameUUIDFromBytes(("provider:"+provider).getBytes(StandardCharsets.UTF_8));
  OperationWorkflow.Actor a=new OperationWorkflow.Actor(systemId,cell,facility,Set.of("m37:receipt"));
  return store.scoped(a,()->{
   var prior=jdbc.queryForList("SELECT body_digest FROM medicuria_operations.notification_receipts "+
    "WHERE cell_id=? AND facility_id=? AND provider=? AND provider_event_id=?",cell,facility,provider,eventId);
   if(!prior.isEmpty()){
    if(!digest.equals(prior.getFirst().get("body_digest")))throw new WorkflowViolation("receipt_conflict");
    return ReceiptStatus.DUPLICATE;
   }
   UUID item=null;
   var ids=jdbc.queryForList("SELECT item_id FROM medicuria_operations.notification_jobs WHERE cell_id=? AND facility_id=? "+
    "AND delivery_ref=?",UUID.class,cell,facility,ref);
   if(ids.size()!=1)throw new WorkflowViolation("callback_rejected"); // unknown ref or wrong tenant
   item=ids.getFirst();
   Job j=lockJob(a,item,"");
   String trace=UUID.randomUUID().toString();
   boolean applied=false;
   Instant now=clock.instant();
   if("DELIVERED".equals(type)&&Set.of("SENT","RETRYING","FAILED","QUEUED").contains(j.state())){
    jdbc.update("UPDATE medicuria_operations.notification_jobs SET delivered_at=clock_timestamp(),ack_deadline_at=? "+
     "WHERE cell_id=? AND facility_id=? AND item_id=?",ts(now.plus(Duration.ofMinutes(settings(a).ack()))),cell,facility,item);
    move(a,j,"DELIVERED","M37_DELIVERED",null,null,null,trace);applied=true;
   }else if("BOUNCED".equals(type)&&Set.of("SENT","RETRYING","QUEUED").contains(j.state())){
    move(a,j,"DEAD_LETTERED","M37_DEAD_LETTER","provider_bounce","PERMANENT",null,trace);raiseLocally(a,item,"provider_bounce",trace);applied=true;
   }else if("FAILED".equals(type)&&"SENT".equals(j.state())){
    failTransient(a,j,"provider_reported_failure",trace,now);applied=true;
   }
   jdbc.update("INSERT INTO medicuria_operations.notification_receipts(receipt_id,cell_id,facility_id,item_id,provider,"+
    "provider_event_id,key_id,event_type,occurred_at,body_digest,applied) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),cell,facility,item,provider,eventId,keyId,type,ts(at),digest,applied);
   return applied?ReceiptStatus.APPLIED:ReceiptStatus.RECORDED_NO_CHANGE;
  });
 }
 private static String str(Object o,int max){
  if(!(o instanceof String s)||s.isBlank()||s.length()>max)throw new WorkflowViolation("callback_rejected");
  return s;
 }

 // ---------------------------------------------------------------- human acknowledgement / escalation / timeouts
 /** True when the message is addressed to this person: the bare actor id, or the staff: form of the recipient directory. */
 private static boolean own(OperationWorkflow.Actor a,String recipient){
  return a.actor().toString().equals(recipient)||("staff:"+a.actor()).equals(recipient);
 }
 /** Human acknowledgement is separate from transport delivery; delivery never implies clinical review. m37:inbox reaches own messages only. */
 public void acknowledge(OperationWorkflow.Actor a,UUID item){
  boolean accountable=a.permissions().contains("m37:acknowledge");
  if(!accountable)a.require("m37:inbox");
  store.scoped(a,()->{
   Job j=lockJob(a,item,"");
   if(j==null||(!accountable&&!own(a,j.recipient())))throw new WorkflowViolation("not_found");
   if("ACKNOWLEDGED".equals(j.state()))return Boolean.TRUE; // idempotent
   boolean local=localEscalated(a,item);
   if(!local&&!Set.of("DELIVERED","ESCALATED").contains(j.state()))throw new WorkflowViolation("not_delivered");
   // The addressed recipient acknowledges a delivered message; once escalated, any accountable m37:acknowledge holder may take it.
   if(!local&&"DELIVERED".equals(j.state())&&!own(a,j.recipient()))
    throw new WorkflowViolation("notification_recipient_mismatch");
   jdbc.update("UPDATE medicuria_operations.notification_jobs SET acknowledged_by=? WHERE cell_id=? AND facility_id=? AND item_id=?",
    a.actor(),a.cell(),a.facility(),item);
   move(a,j,"ACKNOWLEDGED","M37_ACKNOWLEDGED",null,null,null,UUID.randomUUID().toString());
   return Boolean.TRUE;
  });
 }
 private boolean localEscalated(OperationWorkflow.Actor a,UUID item){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT local_escalated_at IS NOT NULL FROM medicuria_operations.notification_jobs WHERE cell_id=? AND facility_id=? "+
   "AND item_id=?",Boolean.class,a.cell(),a.facility(),item));
 }
 /**
  * Raises overdue deliveries, dead letters and urgent external messages without a confirmed delivery after the acknowledgement window to humans.
  * It needs only the database: no SMS, e-mail, internet or dispatcher. No automatic clinical decision is made.
  */
 public int escalateOverdue(OperationWorkflow.Actor a,int max){
  a.require("m37:escalate");bounded(max);
  return store.scoped(a,()->{
   List<UUID> due=jdbc.queryForList("SELECT item_id FROM medicuria_operations.notification_jobs WHERE cell_id=? AND facility_id=? "+
    "AND ((state='DELIVERED' AND ack_deadline_at<clock_timestamp()) OR (state='DEAD_LETTERED' AND escalated_at IS NULL)) "+
    "ORDER BY updated_at,item_id LIMIT ? FOR UPDATE SKIP LOCKED",UUID.class,a.cell(),a.facility(),max);
   for(UUID id:due){
    Job j=lockJob(a,id,"");String trace=UUID.randomUUID().toString();
    jdbc.update("UPDATE medicuria_operations.notification_jobs SET escalated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND item_id=?",
     a.cell(),a.facility(),id);
    if("DELIVERED".equals(j.state()))move(a,j,"ESCALATED","M37_ESCALATED","ack_deadline_passed",null,null,trace);
    else audit(a,id,"M37_DEAD_LETTER_ESCALATED",j.state(),j.state(),null,trace);
   }
   if(due.size()>=max)return due.size();
   List<UUID> silent=jdbc.queryForList("SELECT n.item_id FROM medicuria_operations.notification_jobs n JOIN medicuria_operations.items i ON i.cell_id=n.cell_id "+
    "AND i.facility_id=n.facility_id AND i.id=n.item_id WHERE n.cell_id=? AND n.facility_id=? AND n.channel<>'internal' AND n.local_escalated_at IS NULL "+
    "AND n.state IN('QUEUED','FAILED','RETRYING','SENT','DEAD_LETTERED') AND "+OperationsConnectorService.ESCALATION+
    " AND n.created_at<clock_timestamp()-make_interval(mins=>?) AND NOT(n.delivery_attempts=0 AND n.last_error_code IS NULL AND "+
    "COALESCE(n.next_attempt_at>clock_timestamp(),false)) ORDER BY n.created_at,n.item_id LIMIT ? FOR UPDATE OF n SKIP LOCKED",
    UUID.class,a.cell(),a.facility(),settings(a).ack(),max-due.size());
   int raised=0;
   for(UUID id:silent)if(raiseLocally(a,id,"delivery_not_confirmed",UUID.randomUUID().toString()))raised++;
   return due.size()+raised;
  });
 }
 /** SENT without a receipt past the wait window is treated as a transient failure (may duplicate: at-least-once). */
 public int expireUnconfirmed(OperationWorkflow.Actor a,int max){
  a.require("m37:retry");bounded(max);
  return store.scoped(a,()->{
   List<UUID> due=jdbc.queryForList("SELECT item_id FROM medicuria_operations.notification_jobs WHERE cell_id=? AND facility_id=? "+
    "AND state='SENT' AND next_attempt_at<clock_timestamp() ORDER BY next_attempt_at,item_id LIMIT ? FOR UPDATE SKIP LOCKED",
    UUID.class,a.cell(),a.facility(),max);
   for(UUID id:due)failTransient(a,lockJob(a,id,""),"receipt_timeout",UUID.randomUUID().toString(),clock.instant());
   return due.size();
  });
 }

 // ---------------------------------------------------------------- reads (bounded keyset pagination)
 public List<Map<String,Object>> queue(OperationWorkflow.Actor a,String state,String afterAt,UUID afterId,int limit){
  a.require("m37:deliver");bounded(limit);
  if(state!=null&&!STATES.contains(state))throw new WorkflowViolation("invalid_state");
  if((afterAt==null)!=(afterId==null))throw new WorkflowViolation("invalid_cursor");
  Instant after;
  try{after=afterAt==null?null:Instant.parse(afterAt);}catch(RuntimeException e){throw new WorkflowViolation("invalid_cursor");}
  return store.scoped(a,()->jdbc.queryForList("SELECT item_id,channel,state,template_ref,delivery_attempts,max_attempts,"+
   "next_attempt_at,last_error_code,last_error_class,local_escalated_at,sent_at,delivered_at,ack_deadline_at,escalated_at,dead_lettered_at,created_at "+
   "FROM medicuria_operations.notification_jobs WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR state=?) "+
   "AND (?::timestamptz IS NULL OR (created_at,item_id)>(?::timestamptz,?::uuid)) ORDER BY created_at,item_id LIMIT ?",
   a.cell(),a.facility(),state,state,after==null?null:ts(after),after==null?null:ts(after),afterId,limit));
 }
 /** Messages addressed to the signed-in person, newest first. An m37:acknowledge holder also sees escalated messages of the facility, because an escalation is theirs to take. There is no parameter that names another recipient. The cursor has millisecond precision, as browsers do. */
 public List<Map<String,Object>> inbox(OperationWorkflow.Actor a,String beforeAt,UUID beforeId,int limit){
  if(!a.permissions().contains("m37:acknowledge"))a.require("m37:inbox");
  bounded(limit);
  if((beforeAt==null)!=(beforeId==null))throw new WorkflowViolation("invalid_cursor");
  Instant before;
  try{before=beforeAt==null?null:Instant.parse(beforeAt);}catch(RuntimeException e){throw new WorkflowViolation("invalid_cursor");}
  return store.scoped(a,()->jdbc.queryForList("SELECT n.item_id,i.fields->>'title' AS title,i.fields->>'severity' AS severity,i.fields->>'escalationRef' AS reference,"+
   "n.template_ref,n.channel,n.state,n.local_escalated_at,n.ack_deadline_at,n.created_at FROM medicuria_operations.notification_jobs n "+
   "JOIN medicuria_operations.items i ON i.cell_id=n.cell_id AND i.facility_id=n.facility_id AND i.id=n.item_id "+
   "WHERE n.cell_id=? AND n.facility_id=? AND (n.recipient_ref IN (?,?) OR (? AND (n.state='ESCALATED' OR (n.state<>'ACKNOWLEDGED' AND (n.local_escalated_at IS NOT NULL OR (n.state='DEAD_LETTERED' AND "+OperationsConnectorService.ESCALATION+")))))) "+
   "AND (?::timestamptz IS NULL OR (date_trunc('milliseconds',n.created_at),n.item_id)<(?::timestamptz,?::uuid)) ORDER BY date_trunc('milliseconds',n.created_at) DESC,n.item_id DESC LIMIT ?",
   a.cell(),a.facility(),a.actor().toString(),"staff:"+a.actor(),a.permissions().contains("m37:acknowledge"),before==null?null:ts(before),before==null?null:ts(before),beforeId,limit));
 }
 public List<Map<String,Object>> attempts(OperationWorkflow.Actor a,UUID item,int limit){
  a.require("m37:deliver");bounded(limit);
  return store.scoped(a,()->jdbc.queryForList("SELECT attempt_id,attempt_no,provider,outcome,error_code,trace_id,created_at "+
   "FROM medicuria_operations.notification_attempts WHERE cell_id=? AND facility_id=? AND item_id=? "+
   "ORDER BY created_at DESC,attempt_id LIMIT ?",a.cell(),a.facility(),item,limit));
 }
 public List<Map<String,Object>> receipts(OperationWorkflow.Actor a,UUID item,int limit){
  a.require("m37:deliver");bounded(limit);
  return store.scoped(a,()->jdbc.queryForList("SELECT receipt_id,provider,provider_event_id,key_id,event_type,occurred_at,applied,received_at "+
   "FROM medicuria_operations.notification_receipts WHERE cell_id=? AND facility_id=? AND item_id=? "+
   "ORDER BY received_at DESC,receipt_id LIMIT ?",a.cell(),a.facility(),item,limit));
 }

 // ---------------------------------------------------------------- consent and template governance
 public void setPreference(OperationWorkflow.Actor a,String recipient,String channel,boolean optedIn,
  boolean allowRestricted,String scope,String locale){
  a.require("m37:approve");
  if(recipient==null||recipient.isBlank()||recipient.length()>160||scope==null||scope.isBlank()||scope.length()>80||
     !Set.of("internal","email","sms","push").contains(channel)||!Set.of("en","fr").contains(locale))
   throw new WorkflowViolation("invalid_preference");
  // External channels: a consent row may only be written for a recipient this hospital can actually reach.
  // Opt-in is checked against the RecipientDirectory (staff roster / fail-closed M01 patient resolver) inside the scoped
  // transaction; an opt-out is always recordable (it only restricts delivery) but must still be a well-formed reference.
  final boolean external=!"internal".equals(channel);
  if(external&&!optedIn&&!wellFormedRecipient(recipient))throw new WorkflowViolation("recipient_unresolved");
  store.scoped(a,()->{
   if(external&&optedIn){
    var denied=directory.refusal(a,recipient,channel);
    if(denied.isPresent())throw new WorkflowViolation(denied.get());
   }
   return jdbc.update("INSERT INTO medicuria_operations.notification_preferences(cell_id,facility_id,recipient_ref,"+
   "channel,opted_in,allow_restricted,consent_scope,locale,updated_by) VALUES(?,?,?,?,?,?,?,?,?) "+
   "ON CONFLICT(cell_id,facility_id,recipient_ref,channel) DO UPDATE SET opted_in=EXCLUDED.opted_in,"+
   "allow_restricted=EXCLUDED.allow_restricted,consent_scope=EXCLUDED.consent_scope,locale=EXCLUDED.locale,"+
   "updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp()",a.cell(),a.facility(),recipient,channel,optedIn,
   optedIn&&allowRestricted,scope,locale,a.actor());
  });
 }
 private static boolean wellFormedRecipient(String ref){
  if(ref.startsWith("staff:")){try{UUID.fromString(ref.substring(6));return true;}catch(IllegalArgumentException e){return false;}}
  return ref.startsWith("patient:")&&ref.length()>8&&!ref.substring(8).isBlank();
 }
 public int registerTemplate(OperationWorkflow.Actor a,String ref,String locale,String body){
  a.require("m37:approve");
  if(ref==null||ref.isBlank()||ref.length()>160||!Set.of("en","fr").contains(locale))throw new WorkflowViolation("template_invalid");
  NotificationTemplates.validateTemplateBody(body);
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext(?))::text",a.cell()+"|"+a.facility()+"|"+ref+"|"+locale);
   Integer v=jdbc.queryForObject("SELECT COALESCE(MAX(version),0)+1 FROM medicuria_operations.notification_templates "+
    "WHERE cell_id=? AND facility_id=? AND template_ref=? AND locale=?",Integer.class,a.cell(),a.facility(),ref,locale);
   jdbc.update("INSERT INTO medicuria_operations.notification_templates(cell_id,facility_id,template_ref,version,locale,body,created_by) "+
    "VALUES(?,?,?,?,?,?,?)",a.cell(),a.facility(),ref,v,locale,body,a.actor());
   return v;
  });
 }
 /** Maker-checker: the activating principal must differ from the author. */
 public void activateTemplate(OperationWorkflow.Actor a,String ref,String locale,int version){
  a.require("m37:activate");
  store.scoped(a,()->{
   var rows=jdbc.queryForList("SELECT created_by FROM medicuria_operations.notification_templates WHERE cell_id=? AND facility_id=? "+
    "AND template_ref=? AND locale=? AND version=? FOR UPDATE",a.cell(),a.facility(),ref,locale,version);
   if(rows.isEmpty())throw new WorkflowViolation("not_found");
   if(a.actor().equals(rows.getFirst().get("created_by")))throw new WorkflowViolation("maker_checker_required");
   jdbc.update("UPDATE medicuria_operations.notification_templates SET active=false WHERE cell_id=? AND facility_id=? "+
    "AND template_ref=? AND locale=? AND active",a.cell(),a.facility(),ref,locale);
   jdbc.update("UPDATE medicuria_operations.notification_templates SET active=true WHERE cell_id=? AND facility_id=? "+
    "AND template_ref=? AND locale=? AND version=?",a.cell(),a.facility(),ref,locale,version);
   return Boolean.TRUE;
  });
 }
}
