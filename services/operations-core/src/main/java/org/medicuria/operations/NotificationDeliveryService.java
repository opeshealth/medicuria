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
import org.springframework.dao.DataAccessException;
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
public final class NotificationDeliveryService implements org.medicuria.operations.api.SystemMessages,org.medicuria.operations.api.ManagementNotices,
 org.medicuria.operations.api.StaffAnnouncements {
 private static final Logger LOG=LoggerFactory.getLogger(NotificationDeliveryService.class);
 private static final Set<String> STATES=Set.of("QUEUED","SENT","DELIVERED","ACKNOWLEDGED","FAILED",
  "RETRYING","ESCALATED","DEAD_LETTERED");
 private static final Duration BACKPRESSURE=Duration.ofMinutes(2),CONFIG_WAIT=Duration.ofMinutes(10),SKEW=Duration.ofMinutes(5);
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
 private final OnDutyRoster roster;

 public NotificationDeliveryService(OperationsStore store,JdbcTemplate jdbc,OperationsConnectorService connector,
  NotificationDispatcher dispatcher,NotificationRetryPolicy retry,NotificationRateLimiter limiter,
  JsonMapper json,Clock clock,int providerPerMinute,int tenantPerMinute,int recipientPerMinute,RecipientDirectory directory){
  this(store,jdbc,connector,dispatcher,retry,limiter,json,clock,providerPerMinute,tenantPerMinute,recipientPerMinute,directory,OnDutyRoster.UNAVAILABLE);
 }
 public NotificationDeliveryService(OperationsStore store,JdbcTemplate jdbc,OperationsConnectorService connector,
  NotificationDispatcher dispatcher,NotificationRetryPolicy retry,NotificationRateLimiter limiter,
  JsonMapper json,Clock clock,int providerPerMinute,int tenantPerMinute,int recipientPerMinute,RecipientDirectory directory,OnDutyRoster roster){
  this.directory=Objects.requireNonNull(directory);this.roster=Objects.requireNonNull(roster);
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
 /** Locks the delivery job of a message, with an optional extra condition such as the lease. Null when no row fits. */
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
 static final String PORTAL_SMS_WITHDRAWN="portal_sms_withdrawn";
 /** Raises an urgent external message in the local inbox once. The caller holds the job row lock. The transport state is not changed. */
 private boolean raiseLocally(OperationWorkflow.Actor a,UUID item,String code,String trace){
  // A patient's portal SMS withdrawal never loses the message: it is always kept in the local inbox, urgent or not.
  if(!(PORTAL_SMS_WITHDRAWN.equals(code)||escalation(a,item))||jdbc.update("UPDATE medicuria_operations.notification_jobs SET local_escalated_at=clock_timestamp() WHERE cell_id=? "+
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


 /** The control panel's right: the message settings, texts and receivers by job. Whether one person or patient wants messages (setPreference) stays with m37:approve. */
 static final String SETTINGS="m37:settings_manage";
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
 /** V640: the role the front desk's emergency alert reaches; EMERGENCY_NURSE until the hospital sets another. */
 private String emergencyAlertRole(OperationWorkflow.Actor a){
  var r=jdbc.queryForList("SELECT emergency_alert_role FROM medicuria_operations.notification_settings WHERE cell_id=? AND facility_id=?",String.class,a.cell(),a.facility());
  return r.isEmpty()?"EMERGENCY_NURSE":r.getFirst().trim();
 }
 /** V641: the role "alert:doctor-on-duty" reaches (facility setting m37.doctorOnDutyRole, default DOCTOR). */
 private String doctorOnDutyRole(OperationWorkflow.Actor a){
  var r=jdbc.queryForList("SELECT doctor_on_duty_role FROM medicuria_operations.notification_settings WHERE cell_id=? AND facility_id=?",String.class,a.cell(),a.facility());
  return r.isEmpty()?"DOCTOR":r.getFirst().trim();
 }
 public record EmergencyAlertRole(String roleKey,long revision){}
 /** The role that receives the front desk's emergency alert, and the settings revision. Needs m37:deliver. */
 public EmergencyAlertRole getEmergencyAlertRole(OperationWorkflow.Actor a){
  a.require("m37:deliver");
  return store.scoped(a,()->new EmergencyAlertRole(emergencyAlertRole(a),settings(a).revision()));
 }
 /** Changes the emergency alert role (m37:approve, optimistic revision; audited by the V194 trigger). A hospital with no settings row gets one with the safe defaults. */
 public long putEmergencyAlertRole(OperationWorkflow.Actor a,String roleKey,long expectedRevision){
  a.requireAny("m37:approve",SETTINGS);
  if(roleKey==null||!roleKey.matches("[A-Z][A-Z0-9_]{2,63}"))throw new WorkflowViolation("invalid_settings");
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext(?))::text","m37settings|"+a.cell()+"|"+a.facility());
   Settings cur=settings(a);
   if(cur.revision()!=expectedRevision)throw new WorkflowViolation("stale_revision");
   if(cur.revision()==0)jdbc.update("INSERT INTO medicuria_operations.notification_settings(cell_id,facility_id,internal_enabled,email_enabled,"+
    "sms_enabled,push_enabled,default_locale,ack_window_minutes,receipt_wait_minutes,emergency_alert_role,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),cur.internal(),cur.email(),cur.sms(),cur.push(),cur.locale(),cur.ack(),cur.receipt(),roleKey,a.actor());
   else jdbc.update("UPDATE medicuria_operations.notification_settings SET emergency_alert_role=?,revision=revision+1,updated_by=?,updated_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=?",roleKey,a.actor(),a.cell(),a.facility());
   return cur.revision()+1;
  });
 }
 /** The role that stands for the doctor on duty, and the settings revision. Needs m37:deliver. */
 public EmergencyAlertRole getDoctorOnDutyRole(OperationWorkflow.Actor a){
  a.require("m37:deliver");
  return store.scoped(a,()->new EmergencyAlertRole(doctorOnDutyRole(a),settings(a).revision()));
 }
 /** Changes the role a ward nurse's Escalate reaches (m37:approve, optimistic revision; audited by the V194 trigger). A hospital with no settings row gets one with the safe defaults. */
 public long putDoctorOnDutyRole(OperationWorkflow.Actor a,String roleKey,long expectedRevision){
  a.requireAny("m37:approve",SETTINGS);
  if(roleKey==null||!roleKey.matches("[A-Z][A-Z0-9_]{2,63}"))throw new WorkflowViolation("invalid_settings");
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext(?))::text","m37settings|"+a.cell()+"|"+a.facility());
   Settings cur=settings(a);
   if(cur.revision()!=expectedRevision)throw new WorkflowViolation("stale_revision");
   if(cur.revision()==0)jdbc.update("INSERT INTO medicuria_operations.notification_settings(cell_id,facility_id,internal_enabled,email_enabled,"+
    "sms_enabled,push_enabled,default_locale,ack_window_minutes,receipt_wait_minutes,doctor_on_duty_role,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),cur.internal(),cur.email(),cur.sms(),cur.push(),cur.locale(),cur.ack(),cur.receipt(),roleKey,a.actor());
   else jdbc.update("UPDATE medicuria_operations.notification_settings SET doctor_on_duty_role=?,revision=revision+1,updated_by=?,updated_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=?",roleKey,a.actor(),a.cell(),a.facility());
   return cur.revision()+1;
  });
 }
 /** V1278: when a critical message needs a note to be acknowledged; FORM until the hospital sets another. */
 private String criticalNoteRule(OperationWorkflow.Actor a){
  var r=jdbc.queryForList("SELECT critical_acknowledgement_note FROM medicuria_operations.notification_settings WHERE cell_id=? AND facility_id=?",String.class,a.cell(),a.facility());
  return r.isEmpty()?"FORM":r.getFirst();
 }
 public record CriticalNote(String rule,long revision){}
 /** Whether a critical message needs a note when it is acknowledged, and the settings revision. Needs m37:deliver. */
 public CriticalNote getCriticalNote(OperationWorkflow.Actor a){
  a.require("m37:deliver");
  return store.scoped(a,()->new CriticalNote(criticalNoteRule(a),settings(a).revision()));
 }
 /** Changes the note rule (m37:approve, optimistic revision; audited by the V194 trigger). A hospital with no settings row gets one with the safe defaults. */
 public long putCriticalNote(OperationWorkflow.Actor a,String rule,long expectedRevision){
  a.requireAny("m37:approve",SETTINGS);
  if(rule==null||!Set.of("FORM","ALWAYS","OFF").contains(rule))throw new WorkflowViolation("invalid_settings");
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext(?))::text","m37settings|"+a.cell()+"|"+a.facility());
   Settings cur=settings(a);
   if(cur.revision()!=expectedRevision)throw new WorkflowViolation("stale_revision");
   if(cur.revision()==0)jdbc.update("INSERT INTO medicuria_operations.notification_settings(cell_id,facility_id,internal_enabled,email_enabled,"+
    "sms_enabled,push_enabled,default_locale,ack_window_minutes,receipt_wait_minutes,critical_acknowledgement_note,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),cur.internal(),cur.email(),cur.sms(),cur.push(),cur.locale(),cur.ack(),cur.receipt(),rule,a.actor());
   else jdbc.update("UPDATE medicuria_operations.notification_settings SET critical_acknowledgement_note=?,revision=revision+1,updated_by=?,updated_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=?",rule,a.actor(),a.cell(),a.facility());
   return cur.revision()+1;
  });
 }
 public record CriticalRepeat(int minutes,long revision){}
 /** How often a critical alert nobody acknowledged is repeated until the hospital chooses otherwise. */
 private static final int DEFAULT_REPEAT_MINUTES=10;
 private int criticalRepeat(OperationWorkflow.Actor a){
  var r=jdbc.queryForList("SELECT critical_repeat_minutes FROM medicuria_operations.notification_settings WHERE cell_id=? AND facility_id=?",Integer.class,a.cell(),a.facility());
  return r.isEmpty()?DEFAULT_REPEAT_MINUTES:r.getFirst();
 }
 /** The minutes between two calls of an unanswered critical alert, and the settings revision. Needs m37:deliver. */
 public CriticalRepeat getCriticalRepeat(OperationWorkflow.Actor a){
  a.require("m37:deliver");
  return store.scoped(a,()->new CriticalRepeat(criticalRepeat(a),settings(a).revision()));
 }
 /** Changes the interval, 5 to 60 minutes (m37:approve, optimistic revision; audited by the V194 trigger). It cannot be switched off. */
 public long putCriticalRepeat(OperationWorkflow.Actor a,int minutes,long expectedRevision){
  a.requireAny("m37:approve",SETTINGS);
  if(minutes<5||minutes>60)throw new WorkflowViolation("invalid_settings");
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext(?))::text","m37settings|"+a.cell()+"|"+a.facility());
   Settings cur=settings(a);
   if(cur.revision()!=expectedRevision)throw new WorkflowViolation("stale_revision");
   if(cur.revision()==0)jdbc.update("INSERT INTO medicuria_operations.notification_settings(cell_id,facility_id,internal_enabled,email_enabled,"+
    "sms_enabled,push_enabled,default_locale,ack_window_minutes,receipt_wait_minutes,critical_repeat_minutes,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?,?)",
    a.cell(),a.facility(),cur.internal(),cur.email(),cur.sms(),cur.push(),cur.locale(),cur.ack(),cur.receipt(),minutes,a.actor());
   else jdbc.update("UPDATE medicuria_operations.notification_settings SET critical_repeat_minutes=?,revision=revision+1,updated_by=?,updated_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=?",minutes,a.actor(),a.cell(),a.facility());
   return cur.revision()+1;
  });
 }
 /** The delivery settings of the facility: channels, language and waiting times. Needs m37:deliver. */
 public Settings getSettings(OperationWorkflow.Actor a){a.require("m37:deliver");return store.scoped(a,()->settings(a));}
 /** Optimistic revision check prevents lost updates between two administrators. */
 public long putSettings(OperationWorkflow.Actor a,boolean internal,boolean email,boolean sms,boolean push,String locale,
  int ack,int receipt,long expectedRevision){
  a.requireAny("m37:approve",SETTINGS);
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
 /** The share of the provider account given to this facility. Needs m37:deliver. */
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
  a.requireAny("m37:approve",SETTINGS);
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
 /**
  * Saves the sending limits of the facility as a new revision. Needs m37:approve. CRITICAL and EMERGENCY can never be listed as routine, so
  * they always keep the reserved share.
  */
 public long putLimits(OperationWorkflow.Actor a,int facilityPerMinute,int recipient,int reservePercent,List<String> routineSeverities,long expectedRevision){
  a.requireAny("m37:approve",SETTINGS);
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
 /** Schedules a still-QUEUED message for a future instant, at most the hospital's days ahead (M29 message_plan_ahead_days, 30 as shipped). Lease already honours next_attempt_at. */
 public void schedule(OperationWorkflow.Actor a,UUID item,Instant at){
  a.require("m37:retry");
  Instant now=clock.instant();
  if(at==null||at.isBefore(now))throw new WorkflowViolation("invalid_schedule");
  store.scoped(a,()->{
   if(at.isAfter(now.plus(Duration.ofDays(FacilitySettings.number(jdbc,a.cell(),a.facility(),"M29","message_plan_ahead_days")))))throw new WorkflowViolation("invalid_schedule");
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
  * fresh attempts and a new deadline (M29 message_resend_hours); consent, channel settings and template checks all run again at dispatch.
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
    "deliver_by=clock_timestamp()+make_interval(hours=>?) WHERE cell_id=? AND facility_id=? AND item_id=?",
    (int)FacilitySettings.number(jdbc,a.cell(),a.facility(),"M29","message_resend_hours"),a.cell(),a.facility(),item);
   move(a,j,"QUEUED","M37_REDRIVE",null,null,null,UUID.randomUUID().toString());
   return Boolean.TRUE;
  });
 }

 // ---------------------------------------------------------------- orchestrated worker batch
 public record BatchResult(int leased,int sent,int retried,int refused,int deferred){}
 /**
  * Takes up to max due messages and delivers each one. Needs m37:deliver. Internal messages go to inboxes, the others to the provider. Each
  * message has its own transactions, and the provider is called outside any of them; one failure does not stop the batch.
  */
 public BatchResult dispatchBatch(OperationWorkflow.Actor a,int max){
  a.require("m37:deliver");
  List<NotificationLease> leases=connector.leaseNotifications(a,max);
  int sent=0,retried=0,refused=0,deferred=0;
  for(NotificationLease l:leases){
   String trace=UUID.randomUUID().toString();
   try{
    Prepared p=store.scoped(a,()->prepare(a,l));
    // Hospital management gets its own copy first, in its own transaction, so that nothing about it can delay or stop the message itself.
    if("internal".equals(l.channel()))copyToManagement(a,l);
    if(p.refusal()!=null){refuse(a,l.itemId(),l.leaseId(),p.refusal(),trace);refused++;continue;}
    String role=roleKey(l.recipientRef());
    if("internal".equals(l.channel())&&role!=null){
     Caller by=MANAGEMENT.equals(role)?new Caller(null,false):callerOf(a,l.itemId());
     Resolution res=resolveRole(a,role,by.person());
     // A call one person made for help must reach somebody: with nobody left in the role, the jobs of the second call are told at once.
     boolean nobody=by.named()&&res.people().isEmpty();
     if(nobody){
      var more=without(secondCallPeople(a),by.person());
      if(!more.isEmpty())res=new Resolution(role,0,more,"ESCALATION",res.reason(),"job:SECOND_CALL");
     }
     if(deliverToRole(a,l,res,trace))sent++;else deferred++;
     if(nobody)tellCaller(a,l.itemId(),by.person(),res.people().isEmpty()?"nobody":"others");
     continue;
    }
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
 // ---------------------------------------------------------------- urgent alerts to hospital management (V1323, owner decision 22 December 2026)
 /** The built-in role of the people who hold the jobs of m37.urgentAlertJobs. It has no route and never reads the duty roster. */
 static final String MANAGEMENT="HOSPITAL_MANAGEMENT";
 private static final List<String> DEFAULT_ALERT_JOBS=List.of("JOB_HOSPITAL_DIRECTOR","JOB_IT_ADMINISTRATOR");
 /** French words for the relays whose title is English only; a title that already has both languages is kept. */
 private static final Map<String,String> TITLE_FR=Map.of("M06_CRITICAL_OBSERVATION","Constantes vitales critiques en attente d’accusé de réception",
  "M11_CRITICAL_RESULT","Résultat de laboratoire critique en attente d’accusé de réception","M11_CRITICAL_ESCALATED","Résultat de laboratoire critique sans accusé de réception à temps");
 private static final String MANAGEMENT_BODY="Hospital management is told of every urgent clinical alert. The care team has its own alert: acknowledging this message only says that you have read it, "+
  "and the clinical follow-up stays open until a clinician answers. / La direction est informée de chaque alerte clinique urgente. L’équipe soignante a sa propre alerte : accuser réception de ce message "+
  "indique seulement que vous l’avez lu, et le suivi clinique reste ouvert jusqu’à la réponse d’un soignant.";
 private List<String> urgentAlertJobs(OperationWorkflow.Actor a){
  var r=jdbc.queryForList("SELECT array_to_string(urgent_alert_jobs,',') FROM medicuria_operations.notification_settings WHERE cell_id=? AND facility_id=?",String.class,a.cell(),a.facility());
  return r.isEmpty()?DEFAULT_ALERT_JOBS:List.of(r.getFirst().split(","));
 }
 /**
  * Whoever stands in for the hospital director today is copied with the job holders under this word and the code of each decision they were given
  * (services/identity/db/director_stand_in_v1.sql, stand_in_holders). It is no job and gives no right. As the address of a message, for example
  * role:JOB_STAND_IN_LEAVE, it means the hospital director together with whoever stands in for that decision. A message to the director's own job,
  * and a copy of an urgent alert, reaches nobody who stands in: it says of no decision that they were given it.
  */
 static final String STAND_IN="JOB_STAND_IN_";
 private static final String DIRECTOR="JOB_HOSPITAL_DIRECTOR";
 /** Everybody who holds the job now and can open the inbox, on duty or not. */
 private List<UUID> holders(OperationWorkflow.Actor a,String job){
  return jdbc.queryForList("SELECT DISTINCT h.actor_id FROM medicuria_operations.staff_job_holders h JOIN medicuria_operations.workforce_grants g ON g.cell_id=h.cell_id "+
   "AND g.facility_id=h.facility_id AND g.actor_id=h.actor_id WHERE h.cell_id=? AND h.facility_id=? AND h.profile_code=? AND h.active AND h.ends_at>clock_timestamp() "+
   "AND g.active AND g.valid_until>clock_timestamp() AND g.permissions && ARRAY['m37:inbox','m37:acknowledge']::text[] ORDER BY h.actor_id LIMIT 200",UUID.class,a.cell(),a.facility(),job);
 }
 private List<UUID> holdersOf(OperationWorkflow.Actor a,List<String> jobs){
  var out=new LinkedHashSet<UUID>();
  for(String job:jobs)out.addAll(holders(a,job));
  return List.copyOf(out);
 }
 /** The holders of every configured job, in the order of the setting (director first), each person once. */
 private List<UUID> management(OperationWorkflow.Actor a){return holdersOf(a,urgentAlertJobs(a));}

 // ---------------------------------------------------------------- alert roles answered by a job, and the second call (V1333)
 /** Which jobs answer an alert role until the hospital chooses others. A role named after a job (JOB_...) is that job. */
 private static final Map<String,List<String>> DEFAULT_ROLE_JOBS=withTransport(Map.of(
  "DOCTOR",List.of("JOB_DOCTOR","JOB_SPECIALIST_DOCTOR"),
  "EMERGENCY_NURSE",List.of("JOB_TRIAGE_NURSE","JOB_NURSE"),
  "M06_ON_DUTY_TEAM",List.of("JOB_DOCTOR","JOB_NURSE"),
  "MAINTENANCE_TEAM",List.of("JOB_BIOMEDICAL_TECHNICIAN"),
  "INSURANCE_OFFICER",List.of("JOB_INSURANCE_OFFICER"),
  "REFERRAL_COORDINATOR",List.of("JOB_RECEPTIONIST"),
  "OHN_CONNECTION_ADMIN",List.of("JOB_IT_ADMINISTRATOR"),
  // Messages of patients to the hospital, a critical limit that waits for a doctor's review, and a price imaging asks finance to change.
  "PATIENT_PORTAL_DESK",List.of("JOB_RECORDS_OFFICER"),
  "CRITICAL_LIMIT_REVIEWER",List.of("JOB_MEDICAL_DIRECTOR"),
  "IMAGING_PRICE_REVIEWER",List.of("JOB_FINANCE_MANAGER")));
 /** An emergency ambulance request: the transport officer and the crew. */
 private static final String TRANSPORT="TRANSPORT_TEAM";
 private static Map<String,List<String>> withTransport(Map<String,List<String>> others){
  var out=new HashMap<>(others);out.put("TRANSPORT_TEAM",List.of("JOB_TRANSPORT_OFFICER","JOB_DRIVER"));
  return Map.copyOf(out);
 }
 private static final List<String> DEFAULT_ESCALATION_JOBS=List.of("JOB_DOCTOR","JOB_MEDICAL_DIRECTOR");
 private static boolean jobList(List<String> jobs){
  return jobs!=null&&!jobs.isEmpty()&&jobs.size()<=10&&jobs.stream().noneMatch(j->j==null||!j.matches("[A-Z][A-Z0-9_]{2,47}"))&&new HashSet<>(jobs).size()==jobs.size();
 }
 /** Every alert role with its jobs: the installed list, and over it what the hospital chose. */
 private Map<String,List<String>> allRoleJobs(OperationWorkflow.Actor a){
  var out=new TreeMap<>(DEFAULT_ROLE_JOBS);
  var r=jdbc.queryForList("SELECT role_jobs::text FROM medicuria_operations.notification_settings WHERE cell_id=? AND facility_id=?",String.class,a.cell(),a.facility());
  if(!r.isEmpty()&&json.readValue(r.getFirst(),Map.class) instanceof Map<?,?> chosen)for(var e:chosen.entrySet())
   if(e.getValue() instanceof List<?> l)out.put(String.valueOf(e.getKey()),l.stream().map(String::valueOf).toList());
  return out;
 }
 private List<String> roleJobs(OperationWorkflow.Actor a,String role){
  var known=allRoleJobs(a).get(role);
  return known!=null?known:role.startsWith("JOB_")?List.of(role):List.of();
 }
 private List<String> escalationJobs(OperationWorkflow.Actor a){
  var r=jdbc.queryForList("SELECT array_to_string(escalation_jobs,',') FROM medicuria_operations.notification_settings WHERE cell_id=? AND facility_id=?",String.class,a.cell(),a.facility());
  return r.isEmpty()?DEFAULT_ESCALATION_JOBS:List.of(r.getFirst().split(","));
 }
 /** gapFrom: the first moment of the next 24 hours when nobody of these jobs is on the published rota; null when covered, or when the rota could not be read. */
 public record RoleCover(String role,List<String> jobs,int holders,Instant gapFrom){}
 public record AlertCover(List<RoleCover> roles,List<String> escalationJobs,int escalationHolders,boolean rotaRead,long revision,List<RoleCover> otherRoles){}
 /** The roles that receive urgent clinical alerts, who answers them, and whether HR's rota covers the next 24 hours. */
 public AlertCover getAlertCover(OperationWorkflow.Actor a){
  if(!a.permissions().contains("m37:escalate"))a.require("m37:deliver");
  Instant now=clock.instant();
  var rota=roster.published(a.facility(),now);
  return store.scoped(a,()->{
   var roles=new ArrayList<RoleCover>();
   for(String role:new LinkedHashSet<>(List.of(doctorOnDutyRole(a),emergencyAlertRole(a),"M06_ON_DUTY_TEAM"))){
    var jobs=roleJobs(a,role);var people=holdersOf(a,jobs);
    roles.add(new RoleCover(role,jobs,people.size(),rota.flatMap(f->f.firstGap(people,now,now.plus(Duration.ofHours(24)))).orElse(null)));
   }
   var second=escalationJobs(a);
   return new AlertCover(roles,second,holdersOf(a,second).size(),rota.isPresent(),settings(a).revision(),otherRoles(a));
  });
 }
 /** Who answers ordinary messages: these roles, and each group of an announcement (STAFF_ and its code). They wait for nobody on duty, so the rota is not asked. */
 private List<RoleCover> otherRoles(OperationWorkflow.Actor a){
  var jobs=new TreeMap<String,List<String>>();
  DEFAULT_AUDIENCE_JOBS.forEach((code,list)->jobs.put("STAFF_"+code,list));
  allRoleJobs(a).forEach((role,list)->{if(role.startsWith("STAFF_")||Set.of("PATIENT_PORTAL_DESK","CRITICAL_LIMIT_REVIEWER","IMAGING_PRICE_REVIEWER",TRANSPORT).contains(role))jobs.put(role,list);});
  return jobs.entrySet().stream().map(e->new RoleCover(e.getKey(),e.getValue(),holdersOf(a,e.getValue()).size(),null)).toList();
 }
 /** Changes the jobs of the alert roles and of the second call (m37:approve, optimistic revision; audited by the V194 trigger). A role left out keeps what it has. */
 public long putAlertCover(OperationWorkflow.Actor a,Map<String,List<String>> roles,List<String> escalation,long expectedRevision){
  a.requireAny("m37:approve",SETTINGS);
  if(!jobList(escalation)||roles==null||roles.size()>20||roles.entrySet().stream().anyMatch(e->!ROLE.matcher("role:"+e.getKey()).matches()||MANAGEMENT.equals(e.getKey())||!jobList(e.getValue())))
   throw new WorkflowViolation("invalid_settings");
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext(?))::text","m37settings|"+a.cell()+"|"+a.facility());
   Settings cur=settings(a);
   if(cur.revision()!=expectedRevision)throw new WorkflowViolation("stale_revision");
   String chosen=json.writeValueAsString(roles),list=String.join(",",escalation);
   if(cur.revision()==0)jdbc.update("INSERT INTO medicuria_operations.notification_settings(cell_id,facility_id,internal_enabled,email_enabled,"+
    "sms_enabled,push_enabled,default_locale,ack_window_minutes,receipt_wait_minutes,role_jobs,escalation_jobs,updated_by) VALUES(?,?,?,?,?,?,?,?,?,?::jsonb,string_to_array(?,','),?)",
    a.cell(),a.facility(),cur.internal(),cur.email(),cur.sms(),cur.push(),cur.locale(),cur.ack(),cur.receipt(),chosen,list,a.actor());
   else jdbc.update("UPDATE medicuria_operations.notification_settings SET role_jobs=role_jobs||?::jsonb,escalation_jobs=string_to_array(?,','),revision=revision+1,updated_by=?,"+
    "updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=?",chosen,list,a.actor(),a.cell(),a.facility());
   return cur.revision()+1;
  });
 }
 /**
  * Tells hospital management once a day when an alert role has nobody on the published rota at some moment of the next 24 hours. Silent while the
  * rota is not connected. Returns true when a message was written.
  */
 public boolean warnDutyGaps(OperationWorkflow.Actor a){
  a.require("m37:escalate");
  var cover=getAlertCover(a);
  var open=cover.roles().stream().filter(r->cover.rotaRead()&&r.gapFrom()!=null).map(RoleCover::role).toList();
  if(open.isEmpty())return false;
  UUID command=UUID.nameUUIDFromBytes(("m37-duty-gap|"+a.facility()+"|"+clock.instant().truncatedTo(ChronoUnit.DAYS)).getBytes(StandardCharsets.UTF_8));
  return store.scoped(a,()->{
   Integer seen=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.command_idempotency WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
    Integer.class,a.cell(),a.facility(),a.actor(),command);
   if(seen!=null&&seen>0)return Boolean.FALSE;
   message(a,"module:M37",command,"role:"+MANAGEMENT,"Nobody on duty for urgent alerts / Personne de garde pour les alertes urgentes",
    "In the next 24 hours the published rota leaves a time with nobody to answer urgent alerts. Until the rota is completed, every holder of the job is told instead. Open the notification settings to see the time, and the rota to complete it. / "+
    "Dans les prochaines 24 heures, le planning publié laisse un moment sans personne pour répondre aux alertes urgentes. Tant que le planning n’est pas complété, tous les titulaires du poste sont prévenus. "+
    "Ouvrez les réglages des notifications pour voir l’heure, et le planning pour le compléter. ("+String.join(", ",open)+")","HIGH","en",true);
   return Boolean.TRUE;
  });
 }
 /** The second call: a CRITICAL message, or a call a person made for help ({@code called}), that nobody answered in time also reaches the holders of the setting's jobs. Those already told keep it. */
 private void secondCall(OperationWorkflow.Actor a,UUID item,List<UUID> people,boolean called){
  if(!called&&!Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=? "+
   "AND upper(btrim(COALESCE(fields->>'severity','')))='CRITICAL')",Boolean.class,a.cell(),a.facility(),item)))return;
  for(UUID p:people)
   jdbc.update("INSERT INTO medicuria_operations.notification_role_deliveries(cell_id,facility_id,item_id,staff_ref,role_key,route_version,via) VALUES(?,?,?,?,'SECOND_CALL',0,'ESCALATION') "+
    "ON CONFLICT DO NOTHING",a.cell(),a.facility(),item,p);
 }
 /**
  * Who gets the second call: the holders of the setting's jobs, or hospital management while nobody holds one. Read before the sweep's own
  * transaction, so an unreadable list never stops the sweep: the message is still ESCALATED, which puts it in every m37:acknowledge holder's inbox.
  */
 private List<UUID> secondCallPeople(OperationWorkflow.Actor a){
  try{return store.scoped(a,()->{var second=holdersOf(a,escalationJobs(a));return second.isEmpty()?management(a):second;});}
  catch(DataAccessException e){LOG.error("m37.second_call_list_unreadable facility={} error={}",a.facility(),e.getClass().getSimpleName());return List.of();}
 }
 /**
  * A separate message for hospital management about a CRITICAL alert a service raised, whatever becomes of the alert itself (delivered, held or
  * refused). It is separate because one acknowledgement closes a message for all its readers: management must never close the care team's.
  * It names no patient and no value. A message a person wrote is theirs and is not copied. One copy per alert: the command id is the alert's.
  * With no holder at all the copy is held, tried again and shown to m37:acknowledge holders, like any message to a role without people.
  */
 private void copyToManagement(OperationWorkflow.Actor a,NotificationLease l){
  if(("role:"+MANAGEMENT).equals(l.recipientRef()))return;
  try{
   store.scoped(a,()->{
    var rows=jdbc.queryForList("SELECT i.fields->>'title' AS title,i.fields->>'escalationRef' AS reference,n.template_ref FROM medicuria_operations.notification_jobs n JOIN medicuria_operations.items i ON i.cell_id=n.cell_id "+
     "AND i.facility_id=n.facility_id AND i.id=n.item_id WHERE n.cell_id=? AND n.facility_id=? AND n.item_id=? AND upper(btrim(COALESCE(i.fields->>'severity','')))='CRITICAL' "+
     "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g WHERE g.cell_id=i.cell_id AND g.facility_id=i.facility_id AND g.actor_id=i.created_by AND g.active "+
     "AND g.permissions && ARRAY['m37:inbox','m37:acknowledge']::text[])",a.cell(),a.facility(),l.itemId());
    if(rows.isEmpty())return Boolean.FALSE;
    // A reminder of the same observation alert is the same event: management is told of it once.
    String event=(String)rows.getFirst().get("reference");
    UUID command=UUID.nameUUIDFromBytes(("m37-management-copy|"+(event!=null&&event.startsWith(REPEATED)?event:l.itemId())).getBytes(StandardCharsets.UTF_8));
    Integer seen=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.command_idempotency WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
     Integer.class,a.cell(),a.facility(),a.actor(),command);
    if(seen!=null&&seen>0)return Boolean.FALSE;
    String title=(String)rows.getFirst().get("title"),fr=TITLE_FR.get((String)rows.getFirst().get("template_ref"));
    if(title==null||title.isBlank())title="Urgent clinical alert / Alerte clinique urgente";
    else if(fr!=null&&!title.contains(" / "))title=title+" / "+fr;
    if(title.length()>200)title=title.substring(0,200);
    message(a,"module:M37",command,"role:"+MANAGEMENT,title,MANAGEMENT_BODY,"CRITICAL","en",true);
    return Boolean.TRUE;
   });
  }catch(RuntimeException e){LOG.error("m37.management_copy_failed item={} error={}",l.itemId(),e.getClass().getSimpleName());}
 }
 public record JobHolders(String job,int count){}
 public record UrgentAlertReceivers(List<String> jobs,List<JobHolders> holders,long revision){}
 /** The jobs that receive every urgent alert and how many people hold each now: 0 everywhere means nobody in management is told. */
 public UrgentAlertReceivers getUrgentAlertReceivers(OperationWorkflow.Actor a){
  a.require("m37:deliver");
  return store.scoped(a,()->{
   var jobs=urgentAlertJobs(a);
   return new UrgentAlertReceivers(jobs,jobs.stream().map(j->new JobHolders(j,holders(a,j).size())).toList(),settings(a).revision());
  });
 }
 /** Changes the jobs (m37:approve, optimistic revision; audited by the V194 trigger). A hospital with no settings row gets one with the safe defaults. */
 public long putUrgentAlertReceivers(OperationWorkflow.Actor a,List<String> jobs,long expectedRevision){
  a.requireAny("m37:approve",SETTINGS);
  if(jobs==null||jobs.isEmpty()||jobs.size()>10||jobs.stream().anyMatch(j->j==null||!j.matches("[A-Z][A-Z0-9_]{2,47}"))||new HashSet<>(jobs).size()!=jobs.size())
   throw new WorkflowViolation("invalid_settings");
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext(?))::text","m37settings|"+a.cell()+"|"+a.facility());
   Settings cur=settings(a);
   if(cur.revision()!=expectedRevision)throw new WorkflowViolation("stale_revision");
   String list=String.join(",",jobs);
   if(cur.revision()==0)jdbc.update("INSERT INTO medicuria_operations.notification_settings(cell_id,facility_id,internal_enabled,email_enabled,"+
    "sms_enabled,push_enabled,default_locale,ack_window_minutes,receipt_wait_minutes,urgent_alert_jobs,updated_by) VALUES(?,?,?,?,?,?,?,?,?,string_to_array(?,','),?)",
    a.cell(),a.facility(),cur.internal(),cur.email(),cur.sms(),cur.push(),cur.locale(),cur.ack(),cur.receipt(),list,a.actor());
   else jdbc.update("UPDATE medicuria_operations.notification_settings SET urgent_alert_jobs=string_to_array(?,','),revision=revision+1,updated_by=?,updated_at=clock_timestamp() "+
    "WHERE cell_id=? AND facility_id=?",list,a.actor(),a.cell(),a.facility());
   return cur.revision()+1;
  });
 }
 // ---------------------------------------------------------------- the person who called for help
 /** routingRef of a message a service passes on for a person (a ward's call to the doctor): that person's id. */
 private static final String RAISED_BY="raised-by:";
 private static final java.util.regex.Pattern RAISED=java.util.regex.Pattern.compile("raised-by:([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})");
 /** person: who must not be the receiver of their own call. named: a service said so, and the person expects somebody to come. */
 private record Caller(UUID person,boolean named){}
 private Caller callerOf(OperationWorkflow.Actor a,UUID item){
  // The mark counts only from a service or from the person themselves, as in compose: an item made another way cannot keep an alert from a colleague.
  return store.scoped(a,()->jdbc.queryForObject("SELECT COALESCE(i.fields->>'routingRef',''),i.created_by,EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants g "+
   "WHERE g.cell_id=i.cell_id AND g.facility_id=i.facility_id AND g.actor_id=i.created_by AND g.active AND g.permissions && ARRAY['m37:inbox','m37:acknowledge']::text[]) "+
   "FROM medicuria_operations.items i WHERE i.cell_id=? AND i.facility_id=? AND i.id=?",
   (r,n)->{var m=RAISED.matcher(r.getString(1));UUID by=r.getObject(2,UUID.class),person=m.matches()?UUID.fromString(m.group(1)):null;
    boolean named=person!=null&&(person.equals(by)||!r.getBoolean(3));return new Caller(named?person:by,named);},a.cell(),a.facility(),item));
 }
 private static List<UUID> without(List<UUID> people,UUID caller){return people.stream().filter(p->!p.equals(caller)).toList();}
 /** Tells the caller, once per message and outcome, that the call did not reach the doctor, so they telephone. It names no patient. Never stops the call itself. */
 private void tellCaller(OperationWorkflow.Actor a,UUID item,UUID caller,String outcome){
  try{
   UUID command=UUID.nameUUIDFromBytes(("m37-caller|"+outcome+"|"+item).getBytes(StandardCharsets.UTF_8));
   store.scoped(a,()->{
    Integer seen=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.command_idempotency WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?",
     Integer.class,a.cell(),a.facility(),a.actor(),command);
    if(seen!=null&&seen>0)return Boolean.FALSE;
    String title=jdbc.queryForObject("SELECT fields->>'title' FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=?",String.class,a.cell(),a.facility(),item);
    String[] w=switch(outcome){
     case "nobody"->new String[]{"Your call reached nobody: telephone now / Votre appel n’a joint personne : téléphonez maintenant",
      "No other person could be found to receive your call. Call a doctor directly now. / Aucune autre personne n’a pu être trouvée pour recevoir votre appel. Appelez directement un médecin maintenant."};
     case "others"->new String[]{"No doctor on duty received your call: telephone now / Aucun médecin de garde n’a reçu votre appel : téléphonez maintenant",
      "Your call was passed to the people who answer when nobody is on duty. Call a doctor directly as well. / Votre appel a été transmis aux personnes qui répondent quand personne n’est de garde. Appelez aussi directement un médecin."};
     default->new String[]{"Nobody has answered your call yet: telephone now / Personne n’a encore répondu à votre appel : téléphonez maintenant",
      "The time to answer has passed. Your call was passed on to others. Call a doctor directly now. / Le délai de réponse est dépassé. Votre appel a été transmis à d’autres personnes. Appelez directement un médecin maintenant."};
    };
    message(a,"module:M37",command,caller.toString(),w[0],w[1]+(title==null||title.isBlank()?"":" ("+title+")"),"HIGH","en",true);
    return Boolean.TRUE;
   });
  }catch(RuntimeException e){LOG.error("m37.caller_not_told item={} error={}",item,e.getClass().getSimpleName());}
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
 /** True when the patient behind a patient:<uuid> recipient last withdrew SMS in the portal. Call inside the scoped transaction. */
 boolean portalSmsWithdrawn(OperationWorkflow.Actor a,String recipient){
  UUID subject=portalSubject(recipient);
  if(subject==null)return false;
  var r=jdbc.queryForList("SELECT given FROM medicuria_operations.portal_sms_choices WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
   "ORDER BY chosen_at DESC,event_id DESC LIMIT 1",Boolean.class,a.cell(),a.facility(),subject);
  return !r.isEmpty()&&Boolean.FALSE.equals(r.getFirst());
 }
 /** The patient id of a patient:<uuid> recipient, or null for any other reference (staff, contact references that are not a patient id). */
 static UUID portalSubject(String recipient){
  if(recipient==null||!recipient.startsWith("patient:"))return null;
  try{return UUID.fromString(recipient.substring(8));}catch(IllegalArgumentException e){return null;}
 }
 /**
  * Checks whether a leased message may leave and renders its text. A message for outside needs an authorised recipient, consent for the channel
  * and permission for restricted content. A refusal is a code, never an exception.
  */
 private Prepared prepare(OperationWorkflow.Actor a,NotificationLease l){
  Job j=lockJob(a,l.itemId(),"AND lease_id=?",l.leaseId());
  if(j==null)return new Prepared(null,"lease_lost");
  boolean external=!"internal".equals(j.channel());
  if(!settings(a).enabled(j.channel()))return new Prepared(null,"channel_disabled");
  // An inbox belongs to a person. A message nobody could open is refused and raised, not reported as delivered.
  if(!external&&!person(j.recipient())&&roleKey(j.recipient())==null)return new Prepared(null,"recipient_unresolved");
  if(external){
   var denied=directory.refusal(a,j.recipient(),j.channel());
   if(denied.isPresent())return new Prepared(null,denied.get());
   var pref=jdbc.queryForList("SELECT opted_in,allow_restricted FROM medicuria_operations.notification_preferences "+
    "WHERE cell_id=? AND facility_id=? AND recipient_ref=? AND channel=?",a.cell(),a.facility(),j.recipient(),j.channel());
   if(pref.isEmpty())return new Prepared(null,"no_consent");
   if(!Boolean.TRUE.equals(pref.getFirst().get("opted_in")))return new Prepared(null,"recipient_opted_out");
   // Portal SMS choice (V1160, from the m18.consent_choice event): unset means allowed; an explicit withdrawal stops the SMS and the
   // refusal raises the message in the local inbox instead.
   if("sms".equals(j.channel())&&portalSmsWithdrawn(a,j.recipient()))return new Prepared(null,PORTAL_SMS_WITHDRAWN);
   if("RESTRICTED".equals(j.sensitivity())&&!Boolean.TRUE.equals(pref.getFirst().get("allow_restricted")))
    return new Prepared(null,"restricted_content_external_denied");
  }
  List<String> bodies=jdbc.queryForList("SELECT body FROM medicuria_operations.notification_templates "+
   "WHERE cell_id=? AND facility_id=? AND template_ref=? AND active ORDER BY (locale=?) DESC LIMIT 1",String.class,
   a.cell(),a.facility(),j.template(),j.locale()); // a text that exists in the other language only is still sent, never held back
  // The inbox shows the message's own title and words, never the template. A missing text holds back what leaves the hospital, not a colleague's alert.
  if(bodies.isEmpty()){
   if(external)return new Prepared(null,"template_missing");
   LOG.warn("m37.template_missing_internal item={} template={}",j.item(),j.template());
   return new Prepared(INBOX_TEXT,null,escalation(a,j.item()));
  }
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
  catch(WorkflowViolation e){return external?new Prepared(null,e.getMessage()):new Prepared(INBOX_TEXT,null,escalation(a,j.item()));}
 }
 private static final String INBOX_TEXT="Open Medicuria to read this message. / Ouvrez Medicuria pour lire ce message.";
 /**
  * Whether the message the caller sent with this command is in somebody's inbox. Taken by M37 is not the same: a message waits while nobody is in the
  * role, and may be refused. A service asks this before it tells the sender "sent". Only the caller's own command; anything else is not found.
  */
 public Map<String,Object> reached(OperationWorkflow.Actor a,UUID command){
  a.require("m37:create");
  return store.scoped(a,()->{
   var r=jdbc.queryForList("SELECT n.item_id,n.state,n.delivered_at FROM medicuria_operations.command_idempotency k JOIN medicuria_operations.notification_jobs n "+
    "ON n.cell_id=k.cell_id AND n.facility_id=k.facility_id AND n.item_id=k.item_id WHERE k.cell_id=? AND k.facility_id=? AND k.actor_id=? AND k.command_id=?",
    a.cell(),a.facility(),a.actor(),command);
   if(r.isEmpty())throw new WorkflowViolation("not_found");
   String state=String.valueOf(r.getFirst().get("state"));
   return Map.of("itemId",r.getFirst().get("item_id"),"state",state,
    "reached",r.getFirst().get("delivered_at")!=null||Set.of("DELIVERED","ESCALATED","ACKNOWLEDGED").contains(state));
  });
 }

 // ---------------------------------------------------------------- role recipients (role:KEY)
 private static final java.util.regex.Pattern ROLE=java.util.regex.Pattern.compile("role:([A-Z][A-Z0-9_]{2,63})");
 private static final java.util.regex.Pattern STAFF=java.util.regex.Pattern.compile("staff:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}");
 /** The role key of a role:KEY reference, otherwise null. */
 static String roleKey(String recipient){var m=ROLE.matcher(recipient==null?"":recipient);return m.matches()?m.group(1):null;}
 public record RoleRoute(String roleKey,int version,List<UUID> resourceIds,String escalationRef,String status,UUID proposedBy,UUID approvedBy,Boolean namesNobody){
  RoleRoute(String roleKey,int version,List<UUID> resourceIds,String escalationRef,String status,UUID proposedBy,UUID approvedBy){
   this(roleKey,version,resourceIds,escalationRef,status,proposedBy,approvedBy,null);
  }
  RoleRoute naming(Boolean nobody){return new RoleRoute(roleKey,version,resourceIds,escalationRef,status,proposedBy,approvedBy,nobody);}
 }
 private List<RoleRoute> routes(OperationWorkflow.Actor a,String role,String status){
  return jdbc.query("SELECT role_key,version,resource_ids,escalation_ref,status,proposed_by,approved_by FROM medicuria_operations.notification_role_routes "+
   "WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR role_key=?) AND (?::text IS NULL OR status=?) ORDER BY role_key,version DESC LIMIT 200",
   (rs,i)->new RoleRoute(rs.getString(1),rs.getInt(2),List.of((UUID[])rs.getArray(3).getArray()),rs.getString(4),rs.getString(5),
    rs.getObject(6,UUID.class),rs.getObject(7,UUID.class)),a.cell(),a.facility(),role,role,status,status);
 }
 private RoleRoute activeRoute(OperationWorkflow.Actor a,String role){var r=routes(a,role,"ACTIVE");return r.isEmpty()?null:r.getFirst();}
 /**
  * Every route, newest version first. namesNobody is true for an ACTIVE route that names no current member of staff: the people on its shifts of the
  * next 7 days or, when it has no shift, the person asked instead. It is null when that is not known (other statuses, the staff list or the roster
  * could not be read). The roster is asked outside the transaction and for a few seconds at most; the list itself never waits for it longer.
  */
 public List<RoleRoute> listRoleRoutes(OperationWorkflow.Actor a){
  a.require("m37:deliver");
  var all=store.scoped(a,()->routes(a,null,null));
  if(all.stream().noneMatch(r->"ACTIVE".equals(r.status())))return all;
  var staff=staffNow(a);
  if(staff.isEmpty())return all;
  long stop=System.nanoTime()+Duration.ofSeconds(5).toNanos();
  Instant now=clock.instant();
  return all.stream().map(r->{
   if(!"ACTIVE".equals(r.status())||System.nanoTime()>stop)return r;
   var week=roster.rostered(a.cell(),a.facility(),r.resourceIds(),now,now.plus(Duration.ofDays(7)));
   if(week.isEmpty())return r;
   boolean member=week.get().stream().anyMatch(staff.get()::contains);
   return r.naming(!member&&(!week.get().isEmpty()||(r.escalationRef().startsWith("staff:")&&!staff.get().contains(UUID.fromString(r.escalationRef().substring(6))))));
  }).toList();
 }
 /**
  * The people who work here now: a job that has not ended (staff_job_holders, copied from the staff accounts) and an active grant. Empty means that
  * it is not known who works here: the list was never copied or could not be read. The caller then tells more people, never fewer.
  */
 private Optional<Set<UUID>> staffNow(OperationWorkflow.Actor a){
  try{
   var ids=store.scoped(a,()->jdbc.queryForList("SELECT DISTINCT h.actor_id FROM medicuria_operations.staff_job_holders h JOIN medicuria_operations.workforce_grants g ON g.cell_id=h.cell_id "+
    "AND g.facility_id=h.facility_id AND g.actor_id=h.actor_id WHERE h.cell_id=? AND h.facility_id=? AND h.active AND h.ends_at>clock_timestamp() AND g.active AND g.valid_until>clock_timestamp()",
    UUID.class,a.cell(),a.facility()));
   return ids.isEmpty()?Optional.empty():Optional.of(Set.copyOf(ids));
  }catch(DataAccessException e){LOG.error("m37.staff_list_unreadable facility={} error={}",a.facility(),e.getClass().getSimpleName());return Optional.empty();}
 }
 /** Everybody who may answer any escalated message. They stand in for the jobs of a role while it is not known who holds which job. */
 private List<UUID> accountable(OperationWorkflow.Actor a){
  return store.scoped(a,()->jdbc.queryForList("SELECT DISTINCT actor_id FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? AND active "+
   "AND valid_until>clock_timestamp() AND permissions && ARRAY['m37:acknowledge']::text[] ORDER BY actor_id LIMIT 200",UUID.class,a.cell(),a.facility()));
 }
 /** First person of the two-person rule: proposes which M02 resources form the role and who is asked when nobody is on duty. */
 public int proposeRoleRoute(OperationWorkflow.Actor a,String role,List<UUID> resourceIds,String escalationRef,String reason){
  a.requireAny("m37:approve",SETTINGS);
  // The management role is built in (m37.urgentAlertJobs): a route of that name would never be read.
  if(role==null||MANAGEMENT.equals(role)||!ROLE.matcher("role:"+role).matches()||resourceIds==null||resourceIds.isEmpty()||resourceIds.size()>32||resourceIds.stream().anyMatch(Objects::isNull)
     ||new HashSet<>(resourceIds).size()!=resourceIds.size()||escalationRef==null||!(STAFF.matcher(escalationRef).matches()||ROLE.matcher(escalationRef).matches())
     ||escalationRef.equals("role:"+role)||reason==null||reason.strip().length()<5||reason.length()>300)throw new WorkflowViolation("invalid_role_route");
  return store.scoped(a,()->{
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext(?))::text",a.cell()+"|"+a.facility()+"|m37-role|"+role);
   Integer v=jdbc.queryForObject("SELECT COALESCE(MAX(version),0)+1 FROM medicuria_operations.notification_role_routes WHERE cell_id=? AND facility_id=? AND role_key=?",
    Integer.class,a.cell(),a.facility(),role);
   jdbc.update(c->{var p=c.prepareStatement("INSERT INTO medicuria_operations.notification_role_routes(cell_id,facility_id,role_key,version,resource_ids,escalation_ref,reason,proposed_by) VALUES(?,?,?,?,?,?,?,?)");
    p.setObject(1,a.cell());p.setObject(2,a.facility());p.setString(3,role);p.setInt(4,v);p.setArray(5,c.createArrayOf("uuid",resourceIds.toArray()));
    p.setString(6,escalationRef);p.setString(7,reason.strip());p.setObject(8,a.actor());return p;});
   return v;
  });
 }
 /** The hospital lets one person do both steps of this rule of the messages (V1674; PostgreSQL reads the same setting and writes the audit line). */
 private boolean oneMay(OperationWorkflow.Actor a,String key){return FacilitySettings.number(jdbc,a.cell(),a.facility(),"M29",key)==0;}
 /** Second person, unless the hospital lets the proposer do it: activates the proposal; the previous active version is superseded. */
 public void activateRoleRoute(OperationWorkflow.Actor a,String role,int version){
  a.requireAny("m37:activate",SETTINGS);
  store.scoped(a,()->{
   jdbc.queryForObject("SELECT set_config('medicuria.actor',?,true)",String.class,a.actor().toString());
   var rows=jdbc.queryForList("SELECT proposed_by,status FROM medicuria_operations.notification_role_routes WHERE cell_id=? AND facility_id=? AND role_key=? AND version=? FOR UPDATE",
    a.cell(),a.facility(),role,version);
   if(rows.isEmpty())throw new WorkflowViolation("not_found");
   if(!"PROPOSED".equals(rows.getFirst().get("status")))throw new WorkflowViolation("role_route_not_proposed");
   if(a.actor().equals(rows.getFirst().get("proposed_by"))&&!oneMay(a,"message_routes_need_second_person"))throw new WorkflowViolation("maker_checker_required");
   jdbc.update("UPDATE medicuria_operations.notification_role_routes SET status='SUPERSEDED' WHERE cell_id=? AND facility_id=? AND role_key=? AND status='ACTIVE'",
    a.cell(),a.facility(),role);
   jdbc.update("UPDATE medicuria_operations.notification_role_routes SET status='ACTIVE',approved_by=?,approved_at=clock_timestamp() WHERE cell_id=? AND facility_id=? "+
    "AND role_key=? AND version=?",a.actor(),a.cell(),a.facility(),role,version);
   return Boolean.TRUE;
  });
 }
 /**
  * Drawing 15: refuse a proposed route (second person, unless the hospital lets the proposer) or stop an active one, with a reason (5 to 300 characters).
  * Idempotent on commandId: the same command replays without a second decision. The status change is audited by the V202/V1066 trigger
  * in this transaction; the decision row keeps the reason.
  */
 public void decideRoleRoute(OperationWorkflow.Actor a,String role,int version,String decision,String reason,UUID commandId){
  if(!"REJECT".equals(decision)&&!"RETIRE".equals(decision))throw new WorkflowViolation("invalid_decision");
  if("REJECT".equals(decision))a.requireAny("m37:activate",SETTINGS);else a.requireAny("m37:approve",SETTINGS);
  if(commandId==null)throw new WorkflowViolation("command_id_required");
  if(reason==null||reason.strip().length()<5||reason.length()>300)throw new WorkflowViolation("reason_required");
  store.scoped(a,()->{
   Integer seen=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.notification_role_route_decisions WHERE cell_id=? AND facility_id=? AND command_id=?",
    Integer.class,a.cell(),a.facility(),commandId);
   if(seen!=null&&seen>0)return Boolean.TRUE;
   jdbc.queryForObject("SELECT set_config('medicuria.actor',?,true)",String.class,a.actor().toString());
   var rows=jdbc.queryForList("SELECT proposed_by,status FROM medicuria_operations.notification_role_routes WHERE cell_id=? AND facility_id=? AND role_key=? AND version=? FOR UPDATE",
    a.cell(),a.facility(),role,version);
   if(rows.isEmpty())throw new WorkflowViolation("not_found");
   String st=(String)rows.getFirst().get("status");
   if("REJECT".equals(decision)){
    if(!"PROPOSED".equals(st))throw new WorkflowViolation("role_route_not_proposed");
    if(a.actor().equals(rows.getFirst().get("proposed_by"))&&!oneMay(a,"message_routes_need_second_person"))throw new WorkflowViolation("maker_checker_required");
    jdbc.update("UPDATE medicuria_operations.notification_role_routes SET status='REJECTED',approved_by=?,approved_at=clock_timestamp() WHERE cell_id=? AND facility_id=? "+
     "AND role_key=? AND version=?",a.actor(),a.cell(),a.facility(),role,version);
   }else{
    if(!"ACTIVE".equals(st))throw new WorkflowViolation("role_route_not_active");
    jdbc.update("UPDATE medicuria_operations.notification_role_routes SET status='RETIRED' WHERE cell_id=? AND facility_id=? AND role_key=? AND version=?",
     a.cell(),a.facility(),role,version);
   }
   jdbc.update("INSERT INTO medicuria_operations.notification_role_route_decisions(decision_id,cell_id,facility_id,role_key,version,decision,reason,actor_id,command_id) "+
    "VALUES(?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),role,version,decision,reason.strip(),a.actor(),commandId);
   return Boolean.TRUE;
  });
 }
 /** Drawing 15 "Told another way": a dead letter whose content reached the person by another means. The job stays as evidence. */
 public void toldAnotherWay(OperationWorkflow.Actor a,UUID item,String how,UUID commandId){
  a.require("m37:redrive");
  if(commandId==null)throw new WorkflowViolation("command_id_required");
  if(how==null||how.strip().length()<3||how.length()>200)throw new WorkflowViolation("how_required");
  store.scoped(a,()->{
   Integer seen=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.notification_told_another_way WHERE cell_id=? AND facility_id=? AND (command_id=? OR item_id=?)",
    Integer.class,a.cell(),a.facility(),commandId,item);
   if(seen!=null&&seen>0)return Boolean.TRUE;
   Job j=lockJob(a,item,"");
   if(j==null)throw new WorkflowViolation("not_found");
   if(!"DEAD_LETTERED".equals(j.state()))throw new WorkflowViolation("not_dead_lettered");
   jdbc.update("INSERT INTO medicuria_operations.notification_told_another_way(record_id,cell_id,facility_id,item_id,how,actor_id,command_id) VALUES(?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),item,how.strip(),a.actor(),commandId);
   return Boolean.TRUE;
  });
 }
 /** The latest 200 messages that were passed on by other means. Needs m37:redrive, or m37:deliver, which reads the same undelivered messages. */
 public List<Map<String,Object>> toldAnotherWayList(OperationWorkflow.Actor a){
  a.requireAny("m37:redrive","m37:deliver");
  return store.scoped(a,()->jdbc.queryForList("SELECT item_id,how,actor_id,recorded_at FROM medicuria_operations.notification_told_another_way "+
   "WHERE cell_id=? AND facility_id=? ORDER BY recorded_at DESC LIMIT 200",a.cell(),a.facility()));
 }
 private boolean roleMember(OperationWorkflow.Actor a,UUID item){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.notification_role_deliveries WHERE cell_id=? AND facility_id=? "+
   "AND item_id=? AND staff_ref=?)",Boolean.class,a.cell(),a.facility(),item,a.actor()));
 }
 /** Who receives a role message now. people is empty when nobody can be reached; reason is set whenever the role itself had nobody. */
 record Resolution(String role,Integer routeVersion,List<UUID> people,String via,String reason,String escalationRef){}
 /**
  * Network calls happen here, outside every database transaction. Only people with a current workforce grant in this facility count.
  * A route is a list somebody made once, so its people and the person asked instead are checked against the staff of today: whoever holds no job here
  * is left out, and when nobody is left the holders of the role's jobs are told, as if there were no route. While it is not known who works here,
  * the route's people AND the m37:acknowledge holders are told. A message is only held when nobody at all can be found.
  */
 Resolution resolveRole(OperationWorkflow.Actor a,String role){return resolveRole(a,role,null);}
 /** The same without {@code caller}: whoever sends a message to a role they hold themselves is not its receiver. */
 Resolution resolveRole(OperationWorkflow.Actor a,String role,UUID caller){
  if(role.startsWith(STAND_IN)){
   // The director as the hospital's own route and jobs say, and with them whoever stands in for this decision, on duty or not.
   Resolution own=resolveRole(a,DIRECTOR,caller);
   var standing=without(store.scoped(a,()->holders(a,role)),caller);
   if(standing.isEmpty())return own;
   var people=new LinkedHashSet<>(own.people());people.addAll(standing);
   boolean alone=own.people().isEmpty();
   return new Resolution(own.role(),own.routeVersion()==null?Integer.valueOf(0):own.routeVersion(),List.copyOf(people),alone?"ESCALATION":own.via(),own.reason(),alone?"job:"+role:own.escalationRef());
  }
  if(MANAGEMENT.equals(role)){
   var people=store.scoped(a,()->management(a));
   return new Resolution(role,0,people,people.isEmpty()?null:"ROLE",people.isEmpty()?"role_not_addressable":null,null);
  }
  RoleRoute r=store.scoped(a,()->Optional.ofNullable(activeRoute(a,role))).orElse(null);
  // The people of the role's jobs who are on the rota HR published (V1333), together with those of the hospital's own route.
  List<String> jobs=store.scoped(a,()->roleJobs(a,role));
  List<UUID> holders;
  try{holders=store.scoped(a,()->holdersOf(a,jobs));}
  catch(DataAccessException e){if(r==null)throw e;holders=List.of();} // with a route the message still goes out, see staffNow
  boolean held=!holders.isEmpty();
  holders=without(holders,caller);
  final List<UUID> job=holders;
  Optional<Set<UUID>> staff=r==null?Optional.empty():staffNow(a);
  List<UUID> alsoTold=r!=null&&staff.isEmpty()?without(accountable(a),caller):List.of();
  Instant now=clock.instant();
  var rota=holders.isEmpty()?Optional.<ShiftAuthorityFeed>empty():roster.published(a.facility(),now);
  var here=new LinkedHashSet<UUID>();
  Optional<Set<UUID>> listed=r==null?Optional.of(Set.of()):roster.onDuty(a.cell(),a.facility(),r.resourceIds(),now);
  Optional<List<UUID>> onDuty=working(granted(a,listed),staff);
  onDuty.ifPresent(here::addAll);
  rota.ifPresent(f->job.stream().filter(h->f.coveringShift(h,now).isPresent()).forEach(here::add));
  here.remove(caller);
  if(!here.isEmpty())here.addAll(alsoTold);
  if(!here.isEmpty())return new Resolution(role,r==null?0:r.version(),List.copyOf(here),"ROLE",null,r==null?null:r.escalationRef());
  if(r==null){
   if(holders.isEmpty())return new Resolution(role,null,List.of(),null,held?"nobody_on_duty":"role_not_addressable",null);
   // Nobody of these jobs is on the rota, or it cannot be read: everybody who holds the job is told, rather than nobody.
   return new Resolution(role,0,holders,"ESCALATION",rota.isEmpty()?"roster_unavailable":"nobody_on_duty","job:"+jobs.getFirst());
  }
  String reason=onDuty.isEmpty()?"roster_unavailable":"nobody_on_duty";
  // On shift, but nobody of them works here: the list itself is wrong, so the role's own jobs are told and not only the person asked instead.
  boolean strangers=staff.isPresent()&&listed.isPresent()&&!listed.get().isEmpty();
  if(strangers)LOG.warn("m37.route_names_nobody_who_works_here facility={} role={} version={}",a.facility(),role,r.version());
  List<UUID> asked=askedInstead(a,r);
  var target=new LinkedHashSet<>(working(Optional.of(asked),staff).orElse(List.of()));
  target.remove(caller);
  if(strangers||target.isEmpty())target.addAll(holders);
  target.addAll(alsoTold);
  // Nobody holds a job of this role either: too many people is better than nobody.
  if(target.isEmpty()){target.addAll(granted(a,listed).orElse(List.of()));target.addAll(asked);if(!target.isEmpty())target.addAll(accountable(a));target.remove(caller);}
  return new Resolution(role,r.version(),List.copyOf(target),target.isEmpty()?null:"ESCALATION",reason,r.escalationRef());
 }
 /** The people a route asks when nobody of it is on shift, with a current grant. */
 private List<UUID> askedInstead(OperationWorkflow.Actor a,RoleRoute r){
  if(("role:"+MANAGEMENT).equals(r.escalationRef()))try{return store.scoped(a,()->management(a));}catch(DataAccessException e){return List.of();}
  if(r.escalationRef().startsWith("staff:"))return granted(a,Optional.of(Set.of(UUID.fromString(r.escalationRef().substring(6))))).orElse(List.of());
  RoleRoute e=store.scoped(a,()->Optional.ofNullable(activeRoute(a,r.escalationRef().substring(5)))).orElse(null);
  return e==null?List.of():granted(a,roster.onDuty(a.cell(),a.facility(),e.resourceIds(),clock.instant())).orElse(List.of());
 }
 /** Leaves out whoever does not work here now; leaves out nobody while that is not known. */
 private static Optional<List<UUID>> working(Optional<List<UUID>> people,Optional<Set<UUID>> staff){
  return people.map(l->staff.isEmpty()?l:l.stream().filter(staff.get()::contains).toList());
 }
 private Optional<List<UUID>> granted(OperationWorkflow.Actor a,Optional<Set<UUID>> people){
  if(people.isEmpty())return Optional.empty();
  if(people.get().isEmpty())return Optional.of(List.of());
  return Optional.of(store.scoped(a,()->jdbc.queryForList("SELECT DISTINCT actor_id FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? "+
   "AND actor_id=ANY(?::uuid[]) AND active AND valid_until>clock_timestamp() ORDER BY actor_id LIMIT 200",UUID.class,a.cell(),a.facility(),
   people.get().stream().map(UUID::toString).toArray(String[]::new))));
 }
 /**
  * Delivers a role message to everyone resolved, or holds it. A hold is never silent: the hold and the escalation are recorded, with audit and
  * outbox, in the same transaction, and the message is tried again later. Returns true when it was delivered.
  */
 boolean deliverToRole(OperationWorkflow.Actor a,NotificationLease l,Resolution res,String trace){
  return store.scoped(a,()->{
   Job j=lockJob(a,l.itemId(),"AND lease_id=? AND lease_until>clock_timestamp() AND state IN('QUEUED','FAILED','RETRYING')",l.leaseId());
   if(j==null)throw new WorkflowViolation("lease_lost");
   String outcome=res.people().isEmpty()?"HELD":"ESCALATED";
   // The same reason is recorded once, not at every new try.
   String before=jdbc.queryForObject("SELECT COALESCE(last_error_code,'') FROM medicuria_operations.notification_jobs WHERE cell_id=? AND facility_id=? AND item_id=?",
    String.class,a.cell(),a.facility(),j.item());
   if(res.reason()!=null&&!(res.people().isEmpty()&&res.reason().equals(before))){
    jdbc.update("INSERT INTO medicuria_operations.notification_role_holds(hold_id,cell_id,facility_id,item_id,role_key,route_version,reason,escalation_ref,outcome) "+
     "VALUES(?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),a.cell(),a.facility(),j.item(),res.role(),res.routeVersion(),res.reason(),res.escalationRef(),outcome);
    audit(a,j.item(),"M37_ROLE_ESCALATION",j.state(),j.state(),res.reason(),trace);
   }
   if(res.people().isEmpty()){
    // A hold is not a failed delivery: the attempt is given back below, so waiting for a person never uses up the retries.
    writeAttempt(a,j,l.leaseId(),"CONFIG",res.reason(),null,trace,LOCAL_INBOX);
    jdbc.update("UPDATE medicuria_operations.notification_jobs SET delivery_attempts=GREATEST(delivery_attempts-1,0),lease_id=NULL,lease_until=NULL,"+
     "next_attempt_at=?,last_error_code=?,last_error_class='CONFIG',updated_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND item_id=?",
     ts(clock.instant().plus(CONFIG_WAIT)),res.reason(),a.cell(),a.facility(),j.item());
    if(!res.reason().equals(before))audit(a,j.item(),"M37_ROLE_HELD",j.state(),j.state(),res.reason(),trace);
    return Boolean.FALSE;
   }
   for(UUID p:res.people())
    jdbc.update("INSERT INTO medicuria_operations.notification_role_deliveries(cell_id,facility_id,item_id,staff_ref,role_key,route_version,via) VALUES(?,?,?,?,?,?,?) "+
     "ON CONFLICT DO NOTHING",a.cell(),a.facility(),j.item(),p,res.role(),res.routeVersion(),res.via());
   writeAttempt(a,j,l.leaseId(),"ACCEPTED",null,null,trace,LOCAL_INBOX);
   jdbc.update("UPDATE medicuria_operations.notification_jobs SET sent_at=clock_timestamp(),delivered_at=clock_timestamp(),last_error_code=NULL,last_error_class=NULL,"+
    "ack_deadline_at=clock_timestamp()+make_interval(mins=>?) WHERE cell_id=? AND facility_id=? AND item_id=?",settings(a).ack(),a.cell(),a.facility(),j.item());
   move(a,j,"DELIVERED","ROLE".equals(res.via())?"M37_DELIVERED_ROLE":"M37_DELIVERED_ESCALATION",null,null,null,trace);
   return Boolean.TRUE;
  });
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
   // A receipt may come late or out of order: it moves only a message that still waits for it, and is kept in every case.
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
 public void acknowledge(OperationWorkflow.Actor a,UUID item){acknowledge(a,item,null);}
 /**
  * The same acknowledgement with what the person wrote. note null means the screen has no note field; a blank note means a form offered it and it was
  * left empty. For a CRITICAL message the hospital rule (V1278) decides whether a missing note is refused; the rule applied is stamped on the row.
  */
 public void acknowledge(OperationWorkflow.Actor a,UUID item,String note){
  if(note!=null&&note.strip().length()>500)throw new WorkflowViolation("invalid_acknowledgement_note");
  String kept=note==null||note.isBlank()?null:note.strip();
  boolean accountable=a.permissions().contains("m37:acknowledge");
  if(!accountable)a.require("m37:inbox");
  store.scoped(a,()->{
   Job j=lockJob(a,item,"");
   boolean mine=j!=null&&(own(a,j.recipient())||roleMember(a,item));
   if(j==null||(!accountable&&!mine))throw new WorkflowViolation("not_found");
   if("ACKNOWLEDGED".equals(j.state()))return Boolean.TRUE; // idempotent
   // An announcement is one message with many readers: one person's acknowledgement is their own and closes it for nobody else.
   if(announcedTo(a,item)){read(a,j);acknowledgeOwn(a,j);return Boolean.TRUE;}
   boolean local=localEscalated(a,item);
   if(!local&&!Set.of("DELIVERED","ESCALATED").contains(j.state()))throw new WorkflowViolation("not_delivered");
   // The addressed recipient acknowledges a delivered message; once escalated, any accountable m37:acknowledge holder may take it.
   if(!local&&"DELIVERED".equals(j.state())&&!mine)
    throw new WorkflowViolation("notification_recipient_mismatch");
   String rule=criticalNoteRule(a);
   boolean required=critical(a,item)&&("ALWAYS".equals(rule)||("FORM".equals(rule)&&note!=null));
   if(required&&kept==null)throw new WorkflowViolation("acknowledgement_note_required");
   jdbc.update("UPDATE medicuria_operations.notification_jobs SET acknowledged_by=?,acknowledged_at=clock_timestamp(),acknowledgement_note=?,"+
    "acknowledgement_note_required=? WHERE cell_id=? AND facility_id=? AND item_id=?",a.actor(),kept,required,a.cell(),a.facility(),item);
   move(a,j,"ACKNOWLEDGED","M37_ACKNOWLEDGED",null,null,null,UUID.randomUUID().toString());
   return Boolean.TRUE;
  });
 }
 private boolean critical(OperationWorkflow.Actor a,UUID item){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT upper(btrim(COALESCE(fields->>'severity','')))='CRITICAL' FROM medicuria_operations.items "+
   "WHERE cell_id=? AND facility_id=? AND id=?",Boolean.class,a.cell(),a.facility(),item));
 }
 /**
  * Marks messages of the caller's own inbox as read by the caller (the drawn "Mark read" and "Mark all read"). The job keeps its state, so nothing
  * is acknowledged. A message outside the caller's inbox is left out of the answer. Marking again changes and audits nothing.
  */
 public List<UUID> markRead(OperationWorkflow.Actor a,List<UUID> items){
  if(!a.permissions().contains("m37:acknowledge"))a.require("m37:inbox");
  if(items==null||items.isEmpty()||items.size()>100||items.stream().anyMatch(Objects::isNull))throw new WorkflowViolation("invalid_read_request");
  return store.scoped(a,()->{
   List<UUID> done=new ArrayList<>();
   // One order for every caller, so two people marking the same role messages cannot deadlock.
   for(UUID item:new TreeSet<>(items)){
    Job j=lockJob(a,item,"");
    if(j==null||inboxRows(a,null,null,1,item).isEmpty())continue;
    read(a,j);
    done.add(item);
   }
   return done;
  });
 }
 /** The caller's own read mark, once, audited. The caller of this method holds the job row lock. */
 private void read(OperationWorkflow.Actor a,Job j){
  if(jdbc.update("INSERT INTO medicuria_operations.notification_reads(cell_id,facility_id,item_id,actor_id) VALUES(?,?,?,?) ON CONFLICT DO NOTHING",
    a.cell(),a.facility(),j.item(),a.actor())==1)audit(a,j.item(),"M37_READ",j.state(),j.state(),"read",UUID.randomUUID().toString());
 }
 /**
  * The caller's own acknowledgement of an announcement, once: an audit record that leaves the job DELIVERED for the other readers. It is kept apart
  * from the read mark, because "Mark all read" must never quiet a critical message. The caller of this method holds the job row lock.
  */
 private void acknowledgeOwn(OperationWorkflow.Actor a,Job j){
  if(!Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.audit_events WHERE cell_id=? AND facility_id=? AND item_id=? AND actor_id=? "+
    "AND action='M37_ACKNOWLEDGED')",Boolean.class,a.cell(),a.facility(),j.item(),a.actor())))
   audit(a,j.item(),"M37_ACKNOWLEDGED",j.state(),j.state(),"announcement",UUID.randomUUID().toString());
 }
 /**
  * What happened to one message of the caller's inbox, oldest first: RAISED, DELIVERED, READ, FORWARDED, ESCALATED, ACKNOWLEDGED, each with its time,
  * the person (actor_ref; null when the system did it), to whom (to_ref: staff or role; a patient reference is never returned) and the note.
  * An acknowledgement made before V1278 takes its time from the audit record.
  */
 public List<Map<String,Object>> history(OperationWorkflow.Actor a,UUID item){
  if(!a.permissions().contains("m37:acknowledge"))a.require("m37:inbox");
  return store.scoped(a,()->{
   if(inboxRows(a,null,null,1,item).isEmpty())throw new WorkflowViolation("not_found");
   return jdbc.queryForList("WITH j AS (SELECT n.*,COALESCE((SELECT f.from_ref FROM medicuria_operations.notification_forwards f WHERE f.cell_id=n.cell_id AND f.facility_id=n.facility_id "+
    "AND f.item_id=n.item_id ORDER BY f.forwarded_at LIMIT 1),n.recipient_ref) AS first_ref FROM medicuria_operations.notification_jobs n WHERE n.cell_id=? AND n.facility_id=? AND n.item_id=?),"+
    "h(event,occurred_at,actor_ref,to_ref,note,step) AS ("+
    "SELECT 'RAISED'::text,i.created_at,i.created_by::text,NULL::text,NULL::text,1 FROM medicuria_operations.items i JOIN j ON i.cell_id=j.cell_id AND i.facility_id=j.facility_id AND i.id=j.item_id "+
    "UNION ALL SELECT 'DELIVERED',d.delivered_at,NULL,d.staff_ref::text,NULL,2 FROM medicuria_operations.notification_role_deliveries d JOIN j ON d.cell_id=j.cell_id AND d.facility_id=j.facility_id AND d.item_id=j.item_id "+
    "UNION ALL SELECT 'DELIVERED',j.delivered_at,NULL,CASE WHEN j.first_ref LIKE 'patient:%' THEN NULL ELSE j.first_ref END,NULL,2 FROM j WHERE j.delivered_at IS NOT NULL AND NOT EXISTS("+
    "SELECT 1 FROM medicuria_operations.notification_role_deliveries d WHERE d.cell_id=j.cell_id AND d.facility_id=j.facility_id AND d.item_id=j.item_id) "+
    "UNION ALL SELECT 'READ',r.read_at,r.actor_id::text,NULL,NULL,3 FROM medicuria_operations.notification_reads r JOIN j ON r.cell_id=j.cell_id AND r.facility_id=j.facility_id AND r.item_id=j.item_id "+
    "UNION ALL SELECT 'FORWARDED',f.forwarded_at,f.forwarded_by::text,f.to_ref,f.reason,4 FROM medicuria_operations.notification_forwards f JOIN j ON f.cell_id=j.cell_id AND f.facility_id=j.facility_id AND f.item_id=j.item_id "+
    "UNION ALL SELECT 'ESCALATED',COALESCE(j.escalated_at,j.local_escalated_at),NULL,NULL,NULL,5 FROM j WHERE COALESCE(j.escalated_at,j.local_escalated_at) IS NOT NULL "+
    "UNION ALL SELECT 'ACKNOWLEDGED',COALESCE(j.acknowledged_at,(SELECT max(e.occurred_at) FROM medicuria_operations.audit_events e WHERE e.cell_id=j.cell_id AND e.facility_id=j.facility_id "+
    "AND e.item_id=j.item_id AND e.to_status='ACKNOWLEDGED')),j.acknowledged_by::text,NULL,j.acknowledgement_note,6 FROM j WHERE j.state='ACKNOWLEDGED' "+
    // Each reader's own acknowledgement of an announcement (acknowledgeOwn).
    "UNION ALL SELECT 'ACKNOWLEDGED',e.occurred_at,e.actor_id::text,NULL,NULL,6 FROM medicuria_operations.audit_events e JOIN j ON e.cell_id=j.cell_id AND e.facility_id=j.facility_id "+
    "AND e.item_id=j.item_id AND e.action='M37_ACKNOWLEDGED' WHERE j.recipient_ref='role:"+ANNOUNCEMENT+"' AND j.state<>'ACKNOWLEDGED') "+
    "SELECT event,occurred_at,actor_ref,CASE WHEN to_ref LIKE 'staff:%' THEN substr(to_ref,7) ELSE to_ref END AS to_ref,note FROM h ORDER BY occurred_at NULLS LAST,step",
    a.cell(),a.facility(),item);
  });
 }
 /**
  * Drawing 20 "Not my patient: forward": the addressed recipient (or an m37:acknowledge holder once escalated) hands a delivered alert to a
  * named colleague with a reason. The alert keeps its state and its time to answer, so it is still raised to others when the colleague is silent. The
  * colleague must be able to open an inbox here; an announcement has many readers and is not handed on. The forward row is
  * append-only and audited with its outbox event in the same transaction. Same commandId = same forward (idempotent); never to oneself.
  */
 public Map<String,Object> forward(OperationWorkflow.Actor a,UUID item,UUID command,UUID toStaff,String reason){
  boolean accountable=a.permissions().contains("m37:acknowledge");
  if(!accountable)a.require("m37:inbox");
  if(command==null||toStaff==null)throw new WorkflowViolation("invalid_forward");
  if(reason==null||reason.strip().length()<3||reason.strip().length()>500)throw new WorkflowViolation("reason_required");
  if(toStaff.equals(a.actor()))throw new WorkflowViolation("forward_to_self");
  return store.scoped(a,()->{
   var done=jdbc.queryForList("SELECT id,to_ref FROM medicuria_operations.notification_forwards WHERE cell_id=? AND facility_id=? AND command_id=?",
    a.cell(),a.facility(),command);
   if(!done.isEmpty())return Map.<String,Object>of("forwardId",done.getFirst().get("id").toString(),"to",done.getFirst().get("to_ref"),"replay",true);
   Job j=lockJob(a,item,"");
   boolean mine=j!=null&&(own(a,j.recipient())||roleMember(a,item));
   if(j==null||(!accountable&&!mine))throw new WorkflowViolation("not_found");
   if(!Set.of("DELIVERED","ESCALATED").contains(j.state()))throw new WorkflowViolation("not_delivered");
   if("DELIVERED".equals(j.state())&&!mine)throw new WorkflowViolation("notification_recipient_mismatch");
   if(announcedTo(a,item))throw new WorkflowViolation("announcement_not_forwarded");
   if(!Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? AND actor_id=? AND active "+
     "AND valid_until>clock_timestamp() AND permissions && ARRAY['m37:inbox','m37:acknowledge']::text[])",Boolean.class,a.cell(),a.facility(),toStaff)))throw new WorkflowViolation("recipient_unresolved");
   String to="staff:"+toStaff;UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.notification_forwards(id,cell_id,facility_id,item_id,command_id,from_ref,to_ref,reason,forwarded_by) "+
    "VALUES(?,?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),item,command,j.recipient(),to,reason.strip(),a.actor());
   jdbc.update("UPDATE medicuria_operations.notification_jobs SET recipient_ref=? WHERE cell_id=? AND facility_id=? AND item_id=?",
    to,a.cell(),a.facility(),item);
   audit(a,item,"M37_FORWARDED",j.state(),j.state(),"forwarded",UUID.randomUUID().toString());
   return Map.<String,Object>of("forwardId",id.toString(),"to",to,"replay",false);
  });
 }
 private boolean localEscalated(OperationWorkflow.Actor a,UUID item){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT local_escalated_at IS NOT NULL FROM medicuria_operations.notification_jobs WHERE cell_id=? AND facility_id=? "+
   "AND item_id=?",Boolean.class,a.cell(),a.facility(),item));
 }
 /**
  * Calls an unanswered CRITICAL alert again at the hospital's interval until somebody acknowledges it: the bell of every reader rings anew
  * ({@code last_called_at}), and once it was raised, whoever holds a second-call job by now is told too. The message stays one, with one acknowledgement.
  * Management's copy and announcements are for information and are not repeated. An alert from before V1645 stays quiet after one day.
  */
 private void repeatUnanswered(OperationWorkflow.Actor a,List<UUID> second,int max){
  store.scoped(a,()->{
   List<UUID> due=jdbc.queryForList("SELECT n.item_id FROM medicuria_operations.notification_jobs n JOIN medicuria_operations.items i ON i.cell_id=n.cell_id "+
    "AND i.facility_id=n.facility_id AND i.id=n.item_id WHERE n.cell_id=? AND n.facility_id=? AND n.channel='internal' AND n.state IN('DELIVERED','ESCALATED') "+
    "AND n.recipient_ref NOT IN('role:"+MANAGEMENT+"','role:"+ANNOUNCEMENT+"') AND upper(btrim(COALESCE(i.fields->>'severity','')))='CRITICAL' "+
    "AND COALESCE(n.last_called_at,n.delivered_at)<=clock_timestamp()-make_interval(mins=>?) "+
    "AND (n.last_called_at IS NOT NULL OR n.delivered_at>clock_timestamp()-interval '1 day') "+
    "ORDER BY COALESCE(n.last_called_at,n.delivered_at),n.item_id LIMIT ? FOR UPDATE OF n SKIP LOCKED",UUID.class,a.cell(),a.facility(),criticalRepeat(a),max);
   for(UUID id:due){
    Job j=lockJob(a,id,"");
    jdbc.update("UPDATE medicuria_operations.notification_jobs SET last_called_at=clock_timestamp(),call_count=call_count+1 WHERE cell_id=? AND facility_id=? AND item_id=?",
     a.cell(),a.facility(),id);
    if("ESCALATED".equals(j.state()))secondCall(a,id,without(second,callerOf(a,id).person()),false);
    audit(a,id,"M37_CALLED_AGAIN",j.state(),j.state(),"not_acknowledged",UUID.randomUUID().toString());
   }
   return due.size();
  });
 }
 /**
  * Raises overdue deliveries, dead letters and urgent external messages without a confirmed delivery after the acknowledgement window to humans.
  * It needs only the database: no SMS, e-mail, internet or dispatcher. No automatic clinical decision is made.
  */
 public int escalateOverdue(OperationWorkflow.Actor a,int max){
  a.require("m37:escalate");bounded(max);
  List<UUID> second=secondCallPeople(a);
  var unanswered=new LinkedHashMap<UUID,UUID>();
  int raisedNow=store.scoped(a,()->{
   // A routine message its recipient has read needs no acknowledgement (V1278, "Mark all read"), so it is not raised to others. An urgent or
   // critical one is raised until somebody acknowledges it, read or not. A read mark older than the latest forward is the previous recipient's.
   List<UUID> due=jdbc.queryForList("SELECT n.item_id FROM medicuria_operations.notification_jobs n WHERE n.cell_id=? AND n.facility_id=? "+
    // Management's copy is for information: unread, it stays in their inbox and is not raised to the care team, who have the alert itself.
    "AND ((n.state='DELIVERED' AND n.recipient_ref<>'role:"+MANAGEMENT+"' AND n.ack_deadline_at<clock_timestamp() AND NOT EXISTS(SELECT 1 FROM medicuria_operations.notification_reads r "+
    "JOIN medicuria_operations.items i ON i.cell_id=r.cell_id AND i.facility_id=r.facility_id AND i.id=r.item_id "+
    "WHERE r.cell_id=n.cell_id AND r.facility_id=n.facility_id AND r.item_id=n.item_id AND NOT "+OperationsConnectorService.ESCALATION+
    " AND NOT EXISTS(SELECT 1 FROM medicuria_operations.notification_forwards f WHERE f.cell_id=n.cell_id AND f.facility_id=n.facility_id "+
    "AND f.item_id=n.item_id AND f.forwarded_at>r.read_at))) OR (n.state='DEAD_LETTERED' AND n.escalated_at IS NULL)) "+
    "ORDER BY n.updated_at,n.item_id LIMIT ? FOR UPDATE OF n SKIP LOCKED",UUID.class,a.cell(),a.facility(),max);
   for(UUID id:due){
    Job j=lockJob(a,id,"");String trace=UUID.randomUUID().toString();
    Caller by=callerOf(a,id);
    secondCall(a,id,without(second,by.person()),by.named());
    if(by.named())unanswered.put(id,by.person());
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
  unanswered.forEach((id,person)->tellCaller(a,id,person,"unanswered"));
  repeatUnanswered(a,second,max);
  return raisedNow;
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
 /** Messages stand still since undeliveredSince; null while they go out. */
 public record DeliveryState(Instant undeliveredSince,long lateAfterMinutes){}
 /** A value outside 1..1440 is the default. */
 static Duration late(String raw){
  try{int n=Integer.parseInt(raw.trim());if(n>=1&&n<=1440)return Duration.ofMinutes(n);}catch(RuntimeException e){/* the default below */}
  return Duration.ofMinutes(15);
 }
 /**
  * Whether the staff messages of this hospital still go out: the oldest one that is due and waits longer than the set time, when none was delivered after
  * it. One stuck message among delivered ones is a line on the delivery page, not a standstill. A message held because its role names nobody waits
  * on purpose.
  */
 public DeliveryState deliveryState(OperationWorkflow.Actor a,Duration late){
  a.require("m37:deliver");
  return store.scoped(a,()->{
   Timestamp oldest=jdbc.queryForObject("SELECT min(CASE WHEN delivery_attempts=0 THEN GREATEST(created_at,COALESCE(next_attempt_at,created_at)) ELSE created_at END) FROM medicuria_operations.notification_jobs "+
    "WHERE cell_id=? AND facility_id=? AND channel='internal' AND state IN('QUEUED','FAILED','RETRYING') AND last_error_class IS DISTINCT FROM 'CONFIG'",Timestamp.class,a.cell(),a.facility());
   boolean stopped=oldest!=null&&oldest.toInstant().plus(late).isBefore(clock.instant())&&!Boolean.TRUE.equals(jdbc.queryForObject(
    "SELECT EXISTS(SELECT 1 FROM medicuria_operations.notification_jobs WHERE cell_id=? AND facility_id=? AND channel='internal' AND delivered_at>?)",Boolean.class,a.cell(),a.facility(),oldest));
   return new DeliveryState(stopped?oldest.toInstant():null,late.toMinutes());
  });
 }
 /** Messages addressed to the signed-in person, newest first. An m37:acknowledge holder also sees escalated messages of the facility, because an escalation is theirs to take. There is no parameter that names another recipient. The cursor has millisecond precision, as browsers do. */
 public List<Map<String,Object>> inbox(OperationWorkflow.Actor a,String beforeAt,UUID beforeId,int limit){
  return inbox(a,beforeAt,beforeId,limit,null);
 }
 /**
  * The viewer's inbox, newest first, one page at a time. Needs m37:acknowledge or m37:inbox. Date and id are given together so that no message
  * is skipped.
  */
 public List<Map<String,Object>> inbox(OperationWorkflow.Actor a,String beforeAt,UUID beforeId,int limit,UUID itemId){
  if(!a.permissions().contains("m37:acknowledge"))a.require("m37:inbox");
  bounded(limit);
  if((beforeAt==null)!=(beforeId==null))throw new WorkflowViolation("invalid_cursor");
  Instant before;
  try{before=beforeAt==null?null:Instant.parse(beforeAt);}catch(RuntimeException e){throw new WorkflowViolation("invalid_cursor");}
  return store.scoped(a,()->inboxRows(a,before,beforeId,limit,itemId));
 }
 /** The reference of an observation alert (m06:patient/encounter/observation). Each reminder of it is a new message with the same reference. */
 private static final String REPEATED="m06:";
 /** The messages n (with their item i) the viewer sees. Values: the viewer's id, "staff:" and the id, the id, whether they hold m37:acknowledge. */
 private static final String SEEN_BY="(n.recipient_ref IN (?,?) OR EXISTS(SELECT 1 FROM medicuria_operations.notification_role_deliveries d WHERE d.cell_id=n.cell_id "+
  "AND d.facility_id=n.facility_id AND d.item_id=n.item_id AND d.staff_ref=?) OR (? AND (n.state='ESCALATED' OR (n.state<>'ACKNOWLEDGED' AND (n.local_escalated_at IS NOT NULL OR "+
  "(n.state='DEAD_LETTERED' AND "+OperationsConnectorService.ESCALATION+") OR (n.state='QUEUED' AND EXISTS(SELECT 1 FROM medicuria_operations.notification_role_holds h "+
  "WHERE h.cell_id=n.cell_id AND h.facility_id=n.facility_id AND h.item_id=n.item_id AND h.outcome='HELD')))))))";
 /**
  * An observation alert stands once per person in the inbox, on every page: the newest message of it, whether or not that one was acknowledged. The older
  * reminders keep their record and can still be opened by their own address.
  */
 private static final String NEWEST_OF_EVENT="(COALESCE(i.fields->>'escalationRef','') NOT LIKE '"+REPEATED+"%' OR n.item_id IN (SELECT DISTINCT ON (i.created_by,i.fields->>'escalationRef') n.item_id "+
  "FROM medicuria_operations.notification_jobs n JOIN medicuria_operations.items i ON i.cell_id=n.cell_id AND i.facility_id=n.facility_id AND i.id=n.item_id "+
  "WHERE n.cell_id=? AND n.facility_id=? AND i.fields->>'escalationRef' LIKE '"+REPEATED+"%' AND "+SEEN_BY+
  " ORDER BY i.created_by,i.fields->>'escalationRef',date_trunc('milliseconds',n.created_at) DESC,n.item_id DESC))";
 /**
  * The inbox read, inside the caller's scoped transaction. read_at is the caller's own read mark; it is deliberately not called "read", because a
  * screen that offers Acknowledge only on an unread row must keep offering it after the message was read. actionRequired and noteRequired are the
  * server's rules, so no screen decides them.
  * An announcement stays DELIVERED for its other readers, so acknowledged is the caller's own: true once the caller
  * acknowledged it (acknowledged_by and _at are then the caller's), or once the emergency it told of is over, for everybody. It asks for no note,
  * because there is no place to keep one per reader.
  */
 private List<Map<String,Object>> inboxRows(OperationWorkflow.Actor a,Instant before,UUID beforeId,int limit,UUID itemId){
  return jdbc.queryForList("SELECT n.item_id,i.fields->>'title' AS title,i.fields->>'description' AS body,i.created_by AS sender_ref,i.fields->>'severity' AS severity,i.fields->>'escalationRef' AS reference,"+
   "CASE WHEN i.fields->>'routingRef' LIKE 'page:/workforce/%' THEN substr(i.fields->>'routingRef',6) END AS deep_link,"+
   // Every internal message has the template staff-message. Only the system sets a module, a page or raised-by, so the reader learns which are notices.
   // The director's own announcement also carries a module, but its words are the director's.
   "(COALESCE(i.fields->>'routingRef','') ~ '^(module|page|raised-by):' AND NOT(i.fields->>'routingRef'='module:GOV' AND n.recipient_ref='role:"+ANNOUNCEMENT+"')) AS from_system,"+
   "n.template_ref,n.channel,n.state,n.local_escalated_at,n.ack_deadline_at,n.created_at,n.last_called_at,"+
   "(SELECT r.read_at FROM medicuria_operations.notification_reads r WHERE r.cell_id=n.cell_id AND r.facility_id=n.facility_id AND r.item_id=n.item_id AND r.actor_id=?) AS read_at,"+
   "(n.state='ACKNOWLEDGED' OR own.seen_at IS NOT NULL OR COALESCE(ended.stood_down,false)) AS acknowledged,(n.recipient_ref='role:"+ANNOUNCEMENT+"') AS announcement,"+
   "(own.seen_at IS NULL AND NOT COALESCE(ended.stood_down,false) AND (n.state='ESCALATED' OR (n.state<>'ACKNOWLEDGED' AND n.local_escalated_at IS NOT NULL) OR (n.state='DELIVERED' AND "+OperationsConnectorService.ESCALATION+"))) AS \"actionRequired\","+
   "(n.state<>'ACKNOWLEDGED' AND n.recipient_ref<>'role:"+ANNOUNCEMENT+"' AND upper(btrim(COALESCE(i.fields->>'severity','')))='CRITICAL' AND COALESCE((SELECT s.critical_acknowledgement_note FROM medicuria_operations.notification_settings s "+
   "WHERE s.cell_id=n.cell_id AND s.facility_id=n.facility_id),'FORM')<>'OFF') AS \"noteRequired\","+
   "COALESCE(n.acknowledged_by,CASE WHEN own.seen_at IS NOT NULL THEN ?::uuid END) AS acknowledged_by,COALESCE(n.acknowledged_at,own.seen_at) AS acknowledged_at,n.acknowledgement_note FROM medicuria_operations.notification_jobs n "+
   "JOIN medicuria_operations.items i ON i.cell_id=n.cell_id AND i.facility_id=n.facility_id AND i.id=n.item_id "+
   // Both are looked up for announcements only.
   "LEFT JOIN LATERAL (SELECT min(e.occurred_at) AS seen_at FROM medicuria_operations.audit_events e WHERE e.cell_id=n.cell_id AND e.facility_id=n.facility_id AND e.item_id=n.item_id "+
   "AND e.actor_id=? AND e.action='M37_ACKNOWLEDGED') own ON n.recipient_ref='role:"+ANNOUNCEMENT+"' "+
   "LEFT JOIN LATERAL (SELECT "+EmergencyStatus.STOOD_DOWN+" AS stood_down) ended ON n.recipient_ref='role:"+ANNOUNCEMENT+"' "+
   "WHERE n.cell_id=? AND n.facility_id=? AND "+SEEN_BY+" AND (?::uuid IS NOT NULL OR "+NEWEST_OF_EVENT+") AND (?::uuid IS NULL OR n.item_id=?::uuid) AND (?::timestamptz IS NULL OR (date_trunc('milliseconds',n.created_at),n.item_id)<(?::timestamptz,?::uuid)) ORDER BY date_trunc('milliseconds',n.created_at) DESC,n.item_id DESC LIMIT ?",
   a.actor(),a.actor(),a.actor(),a.cell(),a.facility(),a.actor().toString(),"staff:"+a.actor(),a.actor(),a.permissions().contains("m37:acknowledge"),
   itemId,a.cell(),a.facility(),a.actor().toString(),"staff:"+a.actor(),a.actor(),a.permissions().contains("m37:acknowledge"),itemId,itemId,before==null?null:ts(before),before==null?null:ts(before),beforeId,limit);
 }
 /**
  * Messages the signed-in person sent (reception "Sent" tab), newest first, with the same cursor rules and item shape as
  * {@link #inbox}. The extra columns are recipient_ref, because a sender needs to see whom the message went to, and held_reason:
  * why a message to a role is still waiting. A role without an active route is told at once, before the dispatcher has tried.
  * The filter is always the caller's own id (items.created_by): no parameter can name another sender, and FORCE RLS
  * keeps the read inside the caller's cell and facility. Holding m37:create (to send) or m37:inbox (to read) is enough.
  */
 public List<Map<String,Object>> sent(OperationWorkflow.Actor a,String beforeAt,UUID beforeId,int limit){
  if(!a.permissions().contains("m37:create"))a.require("m37:inbox");
  bounded(limit);
  // Both halves of the cursor or neither, exactly as the inbox.
  if((beforeAt==null)!=(beforeId==null))throw new WorkflowViolation("invalid_cursor");
  Instant before;
  try{before=beforeAt==null?null:Instant.parse(beforeAt);}catch(RuntimeException e){throw new WorkflowViolation("invalid_cursor");}
  return store.scoped(a,()->jdbc.queryForList("SELECT n.item_id,i.fields->>'title' AS title,i.fields->>'description' AS body,i.created_by AS sender_ref,i.fields->>'severity' AS severity,i.fields->>'escalationRef' AS reference,"+
   "n.recipient_ref,n.template_ref,n.channel,n.state,n.local_escalated_at,n.ack_deadline_at,n.created_at,"+
   "CASE WHEN n.recipient_ref LIKE 'role:%' AND n.state IN('QUEUED','FAILED','RETRYING') THEN CASE WHEN NOT EXISTS(SELECT 1 FROM medicuria_operations.notification_role_routes r "+
   "WHERE r.cell_id=n.cell_id AND r.facility_id=n.facility_id AND r.role_key=substr(n.recipient_ref,6) AND r.status='ACTIVE') AND NOT(substr(n.recipient_ref,6)=ANY(string_to_array(?,','))) "+
   "THEN 'role_not_addressable' WHEN n.last_error_code IN('nobody_on_duty','roster_unavailable','role_not_addressable') THEN n.last_error_code END END AS held_reason FROM medicuria_operations.notification_jobs n "+
   "JOIN medicuria_operations.items i ON i.cell_id=n.cell_id AND i.facility_id=n.facility_id AND i.id=n.item_id "+
   "WHERE n.cell_id=? AND n.facility_id=? AND i.module_id='M37' AND i.created_by=? "+
   "AND (?::timestamptz IS NULL OR (date_trunc('milliseconds',n.created_at),n.item_id)<(?::timestamptz,?::uuid)) "+
   "ORDER BY date_trunc('milliseconds',n.created_at) DESC,n.item_id DESC LIMIT ?",
   String.join(",",allRoleJobs(a).keySet())+","+MANAGEMENT,a.cell(),a.facility(),a.actor(),before==null?null:ts(before),before==null?null:ts(before),beforeId,limit));
 }
 /** The delivery attempts of one message, newest first. Needs m37:deliver. */
 public List<Map<String,Object>> attempts(OperationWorkflow.Actor a,UUID item,int limit){
  a.require("m37:deliver");bounded(limit);
  return store.scoped(a,()->jdbc.queryForList("SELECT attempt_id,attempt_no,provider,outcome,error_code,trace_id,created_at "+
   "FROM medicuria_operations.notification_attempts WHERE cell_id=? AND facility_id=? AND item_id=? "+
   "ORDER BY created_at DESC,attempt_id LIMIT ?",a.cell(),a.facility(),item,limit));
 }
 /** The provider receipts of one message, newest first. Needs m37:deliver. */
 public List<Map<String,Object>> receipts(OperationWorkflow.Actor a,UUID item,int limit){
  a.require("m37:deliver");bounded(limit);
  return store.scoped(a,()->jdbc.queryForList("SELECT receipt_id,provider,provider_event_id,key_id,event_type,occurred_at,applied,received_at "+
   "FROM medicuria_operations.notification_receipts WHERE cell_id=? AND facility_id=? AND item_id=? "+
   "ORDER BY received_at DESC,receipt_id LIMIT ?",a.cell(),a.facility(),item,limit));
 }

 // ---------------------------------------------------------------- staff compose (reception Messages page)
 /**
  * Compose one internal staff message (the reception desk's New message / Reply). The sender needs
  * {@code m37:create}, the same permission as creating a MESSAGE item through the generic operations
  * API; this endpoint only adds the two things that path cannot do from the browser: choose a plain
  * recipient reference (a staff member or an activated role) and make sure the neutral
  * {@code staff-message} template the dispatcher renders for internal delivery exists and is active.
  * The sender's own words are stored as the item description and read back by the recipient's inbox;
  * they are never used as a template body (template governance stays with m37:approve/activate).
  * One command id per intent: a retry replays the same item. link: a staff page of this web application, or null.
  */
 public OperationWorkflow.Item compose(OperationWorkflow.Actor a,UUID commandId,String recipientRef,
   String title,String body,String severity,String locale){return compose(a,commandId,recipientRef,title,body,severity,locale,null);}
 public OperationWorkflow.Item compose(OperationWorkflow.Actor a,UUID commandId,String recipientRef,
   String title,String body,String severity,String locale,String link){return compose(a,commandId,recipientRef,title,body,severity,locale,link,null);}
 /** raisedBy: the person whose call a service passes on. A person cannot name somebody else: that would keep an alert from a colleague. */
 public OperationWorkflow.Item compose(OperationWorkflow.Actor a,UUID commandId,String recipientRef,
   String title,String body,String severity,String locale,String link,UUID raisedBy){
  a.require("m37:create");
  if(raisedBy!=null&&(link!=null||!raisedBy.equals(a.actor())&&(a.permissions().contains("m37:inbox")||a.permissions().contains("m37:acknowledge"))))throw new WorkflowViolation("invalid_reference");
  // Only an address inside the staff pages: never another site, and no query except the record number of one result or order.
  if(link!=null&&!OperationWorkflow.staffPage(link))throw new WorkflowViolation("invalid_reference");
  return message(a,link!=null?"page:"+link:raisedBy!=null?RAISED_BY+raisedBy:null,commandId,recipientRef,title,body,severity,locale,false);
 }
 /** SystemMessages: a message another module sends through M37's api, recorded as created by onBehalfOf and sent by the module. */
 @Override public UUID sendToStaff(OperationWorkflow.Actor onBehalfOf,String fromModule,UUID commandId,UUID recipientStaff,String title,String body,String locale){
  if(fromModule==null||!fromModule.matches("[A-Z0-9]{2,8}"))throw new WorkflowViolation("invalid_reference");
  if(recipientStaff==null)throw new WorkflowViolation("invalid_recipient");
  return message(onBehalfOf,"module:"+fromModule,commandId,recipientStaff.toString(),title,body,"MEDIUM",locale,true).id();
 }
 /** The page takes the place of the module's mark in routingRef; the message keeps the person the module acts for as its sender. */
 @Override public UUID sendToStaff(OperationWorkflow.Actor onBehalfOf,String fromModule,UUID commandId,UUID recipientStaff,String title,String body,String locale,String page){
  if(!OperationWorkflow.staffPage(page))throw new WorkflowViolation("invalid_reference");
  if(recipientStaff==null)throw new WorkflowViolation("invalid_recipient");
  return message(onBehalfOf,"page:"+page,commandId,recipientStaff.toString(),title,body,"MEDIUM",locale,true).id();
 }
 /** An urgent alert to the jobs of a role. While nobody holds one, management is told as well; the copy of {@link #copyToManagement} covers a sender without an inbox. */
 @Override public void alertRole(OperationWorkflow.Actor onBehalfOf,UUID commandId,String role,String title,String body,String page){
  if(!OperationWorkflow.staffPage(page))throw new WorkflowViolation("invalid_reference");
  message(onBehalfOf,"page:"+page,commandId,"role:"+role,title,body,"CRITICAL","en",true);
  if((onBehalfOf.permissions().contains("m37:inbox")||onBehalfOf.permissions().contains("m37:acknowledge"))&&
    store.scoped(onBehalfOf,()->holdersOf(onBehalfOf,roleJobs(onBehalfOf,role))).isEmpty())
   message(onBehalfOf,"page:"+page,UUID.nameUUIDFromBytes((commandId+"|management").getBytes(StandardCharsets.UTF_8)),"role:"+MANAGEMENT,title,body,"CRITICAL","en",true);
 }
 /** ManagementNotices: a fault another module reports about itself, to the jobs that receive urgent alerts. */
 @Override public void tellManagement(OperationWorkflow.Actor onBehalfOf,String fromModule,UUID commandId,String title,String body){
  if(fromModule==null||!fromModule.matches("[A-Z0-9]{2,8}"))throw new WorkflowViolation("invalid_reference");
  message(onBehalfOf,"module:"+fromModule,commandId,"role:"+MANAGEMENT,title,body,"HIGH","en",true);
  // A change of the hospital's settings that waits: whoever decides these for the director is told by name, because management is not only the director.
  if(!fromModule.equals("M29"))return;
  var told=store.scoped(onBehalfOf,()->management(onBehalfOf));
  for(UUID person:store.scoped(onBehalfOf,()->holders(onBehalfOf,STAND_IN+"HOSPITAL_RULES")))if(!told.contains(person)&&!person.equals(onBehalfOf.actor()))
   message(onBehalfOf,"module:"+fromModule,UUID.nameUUIDFromBytes((commandId+"|stand-in|"+person).getBytes(StandardCharsets.UTF_8)),person.toString(),title,body,"HIGH","en",true);
 }
 @Override public void tellAccountAdministrators(OperationWorkflow.Actor onBehalfOf,UUID commandId,String title,String body,String page){
  if(!OperationWorkflow.staffPage(page))throw new WorkflowViolation("invalid_reference");
  message(onBehalfOf,"page:"+page,commandId,"role:JOB_IT_ADMINISTRATOR",title,body,"MEDIUM","en",true);
 }
 // ---------------------------------------------------------------- announcements to staff (StaffAnnouncements)
 private static final String ANNOUNCEMENT="ANNOUNCEMENT";
 /** One message holds this many characters of an announcement; a longer one goes out in numbered parts, so nobody receives half a text. */
 private static final int PART=1900;
 /** Which jobs a group stands for until the hospital chooses others in the alert-cover setting, under the role STAFF_ and the code of the group. */
 private static final Map<String,List<String>> DEFAULT_AUDIENCE_JOBS=Map.of(
  "OPD",List.of("JOB_RECEPTIONIST","JOB_TRIAGE_NURSE","JOB_NURSE","JOB_DOCTOR","JOB_SPECIALIST_DOCTOR"),
  "ED",List.of("JOB_TRIAGE_NURSE","JOB_NURSE","JOB_DOCTOR"),
  "WRD",List.of("JOB_WARD_MANAGER","JOB_NURSE","JOB_DOCTOR","JOB_SPECIALIST_DOCTOR"),
  "THR",List.of("JOB_SURGEON","JOB_ANAESTHETIST","JOB_THEATRE_NURSE"),
  "MAT",List.of("JOB_WARD_MANAGER","JOB_NURSE","JOB_DOCTOR","JOB_SPECIALIST_DOCTOR"),
  "LAB",List.of("JOB_LABORATORY_MANAGER","JOB_LABORATORY_SCIENTIST","JOB_BLOOD_BANK_SCIENTIST"),
  "IMG",List.of("JOB_RADIOLOGIST","JOB_RADIOGRAPHER"),
  "PHA",List.of("JOB_PHARMACIST","JOB_PHARMACY_TECHNICIAN"));
 @Override public int reach(OperationWorkflow.Actor a,String audience){return store.scoped(a,()->audience(a,audience).size());}
 @Override public Sent announce(OperationWorkflow.Actor a,String fromModule,UUID commandId,String audience,String title,String body){
  return announce(a,fromModule,commandId,audience,title,body,"MEDIUM");
 }
 @Override public Sent announceUrgently(OperationWorkflow.Actor a,String fromModule,UUID commandId,String audience,String title,String body){
  return announce(a,fromModule,commandId,audience,title,body,"CRITICAL");
 }
 private Sent announce(OperationWorkflow.Actor a,String fromModule,UUID commandId,String audience,String title,String body,String severity){
  if(fromModule==null||!fromModule.matches("[A-Z0-9]{2,8}"))throw new WorkflowViolation("invalid_reference");
  if(body==null||body.isBlank())throw new WorkflowViolation("invalid_body");
  return store.scoped(a,()->{
   var people=audience(a,audience);
   if(people.isEmpty())throw new WorkflowViolation("audience_has_nobody");
   var parts=parts(body.strip());
   UUID first=null;
   for(int i=parts.size();i>=1;i--){
    // Written last to first, so the first part is the newest and stands on top of the inbox.
    String mark=parts.size()==1?"":" ("+i+"/"+parts.size()+")";
    UUID command=i==1?commandId:UUID.nameUUIDFromBytes((commandId+"|part|"+i).getBytes(StandardCharsets.UTF_8));
    first=message(a,"module:"+fromModule,command,"role:"+ANNOUNCEMENT,DecisionNotices.cut(title,200-mark.length())+mark,parts.get(i-1),severity,"en",true).id();
    putInInboxes(a,first,people);
   }
   return new Sent(first,people.size());
  });
 }
 /**
  * Delivers at once instead of through the dispatcher: the audience is who works here at the moment of sending, and the inbox is the delivery. There is
  * no acknowledgement deadline, so an announcement somebody did not open is never raised as an unanswered alert.
  */
 private void putInInboxes(OperationWorkflow.Actor a,UUID item,List<UUID> people){
  jdbc.batchUpdate("INSERT INTO medicuria_operations.notification_role_deliveries(cell_id,facility_id,item_id,staff_ref,role_key,route_version,via) VALUES(?,?,?,?,?,0,'ROLE')",
   people.stream().map(p->new Object[]{a.cell(),a.facility(),item,p,ANNOUNCEMENT}).toList());
  Job j=lockJob(a,item,"");
  jdbc.update("UPDATE medicuria_operations.notification_jobs SET sent_at=clock_timestamp(),delivered_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND item_id=?",
   a.cell(),a.facility(),item);
  move(a,j,"DELIVERED","M37_DELIVERED_ROLE",null,null,null,UUID.randomUUID().toString());
 }
 @Override public Map<UUID,Integer> readBy(OperationWorkflow.Actor a,Collection<UUID> messages){
  if(messages.isEmpty())return Map.of();
  Map<UUID,Integer> out=new HashMap<>();
  store.scoped(a,()->{
   jdbc.query("SELECT r.item_id,count(*) FROM medicuria_operations.notification_reads r JOIN medicuria_operations.notification_role_deliveries d ON d.cell_id=r.cell_id "+
    "AND d.facility_id=r.facility_id AND d.item_id=r.item_id AND d.staff_ref=r.actor_id WHERE r.cell_id=? AND r.facility_id=? AND r.item_id=ANY(?::uuid[]) GROUP BY r.item_id",
    rs->{out.put(rs.getObject(1,UUID.class),rs.getInt(2));},a.cell(),a.facility(),messages.stream().map(UUID::toString).toArray(String[]::new));
   return Boolean.TRUE;
  });
  return out;
 }
 private boolean announcedTo(OperationWorkflow.Actor a,UUID item){
  return Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.notification_role_deliveries WHERE cell_id=? AND facility_id=? "+
   "AND item_id=? AND staff_ref=? AND role_key=?)",Boolean.class,a.cell(),a.facility(),item,a.actor(),ANNOUNCEMENT));
 }
 /** The people of an audience who can open an inbox now, without the sender. Everybody means whoever holds a job here, or any inbox while the job list was never copied. */
 private List<UUID> audience(OperationWorkflow.Actor a,String audience){
  String inbox="SELECT DISTINCT g.actor_id FROM medicuria_operations.workforce_grants g WHERE g.cell_id=? AND g.facility_id=? AND g.active AND g.valid_until>clock_timestamp() "+
   "AND g.permissions && ARRAY['m37:inbox','m37:acknowledge']::text[] AND g.actor_id<>?";
  String holder=" AND EXISTS(SELECT 1 FROM medicuria_operations.staff_job_holders h WHERE h.cell_id=g.cell_id AND h.facility_id=g.facility_id AND h.actor_id=g.actor_id "+
   "AND h.active AND h.ends_at>clock_timestamp()";
  if(!ALL_STAFF.equals(audience))
   return jdbc.queryForList(inbox+holder+" AND h.profile_code=ANY(string_to_array(?,','))) ORDER BY g.actor_id",UUID.class,a.cell(),a.facility(),a.actor(),String.join(",",audienceJobs(a,audience)));
  boolean known=Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.staff_job_holders WHERE cell_id=? AND facility_id=?)",Boolean.class,a.cell(),a.facility()));
  return jdbc.queryForList(inbox+(known?holder+")":"")+" ORDER BY g.actor_id",UUID.class,a.cell(),a.facility(),a.actor());
 }
 private List<String> audienceJobs(OperationWorkflow.Actor a,String audience){
  var chosen=allRoleJobs(a).get("STAFF_"+audience);
  return chosen!=null?chosen:DEFAULT_AUDIENCE_JOBS.getOrDefault(audience,List.of());
 }
 /** Cuts a long text at a space or a line end where there is one in the last part of the piece. */
 static List<String> parts(String body){
  var out=new ArrayList<String>();String rest=body;
  while(rest.length()>PART){
   int at=Math.max(rest.lastIndexOf(' ',PART),rest.lastIndexOf('\n',PART));
   if(at<PART/2)at=Character.isHighSurrogate(rest.charAt(PART-1))?PART-1:PART;
   out.add(rest.substring(0,at).strip());rest=rest.substring(at).strip();
  }
  if(!rest.isEmpty())out.add(rest);
  return out;
 }
 /**
  * Creates an internal message. The alert addresses are replaced here by the role the hospital chose. The body stays in the message: the
  * template only says that a message waits.
  */
 private OperationWorkflow.Item message(OperationWorkflow.Actor a,String routing,UUID commandId,String recipientRef,
   String title,String body,String severity,String locale,boolean fromModule){
  if(commandId==null)throw new WorkflowViolation("idempotency_key_required");
  String recipient=recipientRef==null?"":recipientRef.trim();
  if(recipient.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))recipient="staff:"+recipient;
  // "alert:emergency" is the front desk's emergency alert: the role it reaches is the hospital setting (V640, default EMERGENCY_NURSE).
  if(recipient.equals("alert:emergency"))recipient="role:"+store.scoped(a,()->emergencyAlertRole(a));
  // "alert:doctor-on-duty" is the ward record's escalation without an open observation alert: the role is the hospital setting (V641, default DOCTOR).
  if(recipient.equals("alert:doctor-on-duty"))recipient="role:"+store.scoped(a,()->doctorOnDutyRole(a));
  if(!STAFF.matcher(recipient).matches()&&roleKey(recipient)==null)throw new WorkflowViolation("invalid_recipient");
  if(title==null||title.isBlank()||title.length()>200)throw new WorkflowViolation("invalid_title");
  if(body==null||body.isBlank()||body.length()>2000)throw new WorkflowViolation("invalid_body");
  String sev=(severity==null||severity.isBlank())?"MEDIUM":severity.trim().toUpperCase(Locale.ROOT);
  if(!Set.of("LOW","MEDIUM","HIGH","CRITICAL").contains(sev))throw new WorkflowViolation("invalid_severity");
  Map<String,Object> fields=new LinkedHashMap<>();
  fields.put("title",title.trim());fields.put("recipientRef",recipient);fields.put("templateRef","staff-message");
  fields.put("channel","internal");fields.put("description",body.trim());fields.put("severity",sev);
  if(routing!=null)fields.put("routingRef",routing);
  return store.scoped(a,()->{
   // The language the sender names; without one, the hospital's language of messages.
   String loc="fr".equals(locale)||"en".equals(locale)?locale:settings(a).locale();
   jdbc.queryForList("SELECT pg_advisory_xact_lock(hashtext(?))::text",a.cell()+"|"+a.facility()+"|staff-message|"+loc);
   Integer active=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.notification_templates "+
    "WHERE cell_id=? AND facility_id=? AND template_ref='staff-message' AND locale=? AND active",Integer.class,
    a.cell(),a.facility(),loc);
   if(active==null||active==0){
    String neutral="fr".equals(loc)?"Vous avez un nouveau message. Référence {{reference}}.":
     "You have a new message. Reference {{reference}}.";
    NotificationTemplates.validateTemplateBody(neutral);
    Integer v=jdbc.queryForObject("SELECT COALESCE(MAX(version),0)+1 FROM medicuria_operations.notification_templates "+
     "WHERE cell_id=? AND facility_id=? AND template_ref='staff-message' AND locale=?",Integer.class,a.cell(),a.facility(),loc);
    jdbc.update("INSERT INTO medicuria_operations.notification_templates(cell_id,facility_id,template_ref,version,locale,body,active,created_by) "+
     "VALUES(?,?,?,?,?,?,true,?)",a.cell(),a.facility(),"staff-message",v,loc,neutral,a.actor());
   }
   var req=new OperationsApi.NewItem("MESSAGE",fields,commandId);
   var item=fromModule?store.createForModule(a,"M37",req):store.create(a,"M37",req);
   // The delivery was made in the hospital's language: it follows the language of this message. A message that has left keeps its own.
   jdbc.update("UPDATE medicuria_operations.notification_jobs SET locale=? WHERE cell_id=? AND facility_id=? AND item_id=? AND locale<>? AND sent_at IS NULL",
    loc,a.cell(),a.facility(),item.id(),loc);
   return item;
  });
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
 // ---------------------------------------------------------------- per-type preferences (the bell settings of the staff drawings)
  private static final List<String> NOTIFICATION_TYPES=List.of("RESULTS","IMAGING","PATIENTS","APPOINTMENTS","STOCK","TASKS","HANDOVER","MEDICINES","PATIENT_SAFETY","PRESCRIPTIONS","ARRIVALS","CLAIMS","PAYMENTS","APPROVALS","MESSAGES","SYSTEM","OTHER");
  public Map<String,Object> typePreferences(OperationWorkflow.Actor a){
   a.require("m37:inbox");
   return store.scoped(a,()->typePreferencesView(a));
  }
  private Map<String,Object> typePreferencesView(OperationWorkflow.Actor a){
   var rows=jdbc.queryForList("SELECT notification_type,enabled,revision FROM medicuria_operations.notification_type_preferences "+
    "WHERE cell_id=? AND facility_id=? AND actor_id=?",a.cell(),a.facility(),a.actor());
   Map<String,Boolean> stored=new HashMap<>();
   long revision=0;
   for(var r:rows){stored.put(String.valueOf(r.get("notification_type")),Boolean.TRUE.equals(r.get("enabled")));Object rev=r.get("revision");if(rev instanceof Number n)revision=Math.max(revision,n.longValue());}
   List<Map<String,Object>> prefs=new ArrayList<>();
   for(String t:NOTIFICATION_TYPES){Map<String,Object> row=new LinkedHashMap<>();row.put("type",t);row.put("enabled",stored.getOrDefault(t,true));row.put("alwaysOn",false);prefs.add(row);}
   Map<String,Object> out=new LinkedHashMap<>();out.put("actorId",a.actor().toString());out.put("revision",revision);out.put("preferences",prefs);return out;
  }
  public Map<String,Object> setTypePreferences(OperationWorkflow.Actor a,List<NotificationDeliveryApi.TypePreferenceRequest> prefs){
   a.require("m37:inbox");
   if(prefs==null||prefs.isEmpty()||prefs.size()>32)throw new WorkflowViolation("invalid_preference");
   return store.scoped(a,()->{
    for(var p:prefs){
     String type=p==null||p.type()==null?"":p.type().trim().toUpperCase(Locale.ROOT);
     if(type.equals("CRITICAL")||type.equals("URGENT")){if(!p.enabled())throw new WorkflowViolation("always_on_notification_type");continue;}
     if(!NOTIFICATION_TYPES.contains(type))throw new WorkflowViolation("invalid_notification_type");
     jdbc.update("INSERT INTO medicuria_operations.notification_type_preferences(cell_id,facility_id,actor_id,notification_type,enabled,revision,updated_by) "+
      "VALUES(?,?,?,?,?,1,?) ON CONFLICT(cell_id,facility_id,actor_id,notification_type) DO UPDATE SET enabled=EXCLUDED.enabled,"+
      "revision=notification_type_preferences.revision+1,updated_by=EXCLUDED.updated_by,updated_at=clock_timestamp()",
      a.cell(),a.facility(),a.actor(),type,p.enabled(),a.actor());
    }
    return typePreferencesView(a);
   });
  }
  private static boolean wellFormedRecipient(String ref){
  if(ref.startsWith("staff:")){try{UUID.fromString(ref.substring(6));return true;}catch(IllegalArgumentException e){return false;}}
  return ref.startsWith("patient:")&&ref.length()>8&&!ref.substring(8).isBlank();
 }
 /** Adds a new version of a message template. Needs m37:approve. The version is not in use until it is activated. */
 public int registerTemplate(OperationWorkflow.Actor a,String ref,String locale,String body){
  a.requireAny("m37:approve",SETTINGS);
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
 /** One version of a message text. state: ACTIVE is sent now; WAITING is newer than it, or nothing is active; EARLIER is older. mine: the reader wrote it.
  * mayActivate: the second-person rule lets the reader put it in use (not their own, or the hospital lets the author do it). */
 public record TemplateRow(String templateRef,String locale,int version,String body,String state,UUID createdBy,boolean mine,boolean mayActivate,String createdAt){}
 /** The message texts of the facility, newest first. For who writes them (m37:approve) or puts them in use (m37:activate). */
 public List<TemplateRow> listTemplates(OperationWorkflow.Actor a){
  if(!a.permissions().contains("m37:activate"))a.requireAny("m37:approve",SETTINGS);
  return store.scoped(a,()->{
   boolean alone=oneMay(a,"message_texts_need_second_person");
   return jdbc.query("SELECT t.template_ref,t.locale,t.version,t.body,CASE WHEN t.active THEN 'ACTIVE' WHEN t.version>COALESCE((SELECT x.version "+
   "FROM medicuria_operations.notification_templates x WHERE x.cell_id=t.cell_id AND x.facility_id=t.facility_id AND x.template_ref=t.template_ref AND x.locale=t.locale AND x.active),0) "+
   "THEN 'WAITING' ELSE 'EARLIER' END,t.created_by,t.created_at FROM medicuria_operations.notification_templates t WHERE t.cell_id=? AND t.facility_id=? "+
   "ORDER BY t.created_at DESC,t.template_ref,t.locale,t.version DESC LIMIT 500",
   (rs,i)->{UUID author=rs.getObject(6,UUID.class);boolean mine=a.actor().equals(author);
    return new TemplateRow(rs.getString(1),rs.getString(2),rs.getInt(3),rs.getString(4),rs.getString(5),author,mine,alone||!mine,rs.getTimestamp(7).toInstant().toString());},
   a.cell(),a.facility());
  });
 }
 /** Puts a text in use: another person than its author, unless the hospital lets the author do it. PostgreSQL asks the same of the name written here (V1670, V1674). */
 public void activateTemplate(OperationWorkflow.Actor a,String ref,String locale,int version){
  a.requireAny("m37:activate",SETTINGS);
  store.scoped(a,()->{
   var rows=jdbc.queryForList("SELECT created_by FROM medicuria_operations.notification_templates WHERE cell_id=? AND facility_id=? "+
    "AND template_ref=? AND locale=? AND version=? FOR UPDATE",a.cell(),a.facility(),ref,locale,version);
   if(rows.isEmpty())throw new WorkflowViolation("not_found");
   if(a.actor().equals(rows.getFirst().get("created_by"))&&!oneMay(a,"message_texts_need_second_person"))throw new WorkflowViolation("maker_checker_required");
   jdbc.update("UPDATE medicuria_operations.notification_templates SET active=false WHERE cell_id=? AND facility_id=? "+
    "AND template_ref=? AND locale=? AND active",a.cell(),a.facility(),ref,locale);
   jdbc.update("UPDATE medicuria_operations.notification_templates SET active=true,activated_by=? WHERE cell_id=? AND facility_id=? "+
    "AND template_ref=? AND locale=? AND version=?",a.actor(),a.cell(),a.facility(),ref,locale,version);
   return Boolean.TRUE;
  });
 }
}
