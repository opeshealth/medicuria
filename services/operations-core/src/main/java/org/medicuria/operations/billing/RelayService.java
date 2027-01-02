package org.medicuria.operations.billing;

import java.util.*;
import java.util.function.Supplier;
import org.springframework.beans.factory.ListableBeanFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.medicuria.operations.billing.BillingCore.Cmd;
import org.medicuria.operations.billing.EventSink.Envelope;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * M19 outbox relay: at-least-once delivery of {@code m19_outbox} events to approved consumers.
 *
 * Guarantees (all enforced in PostgreSQL, not only here):
 *  - nothing is sent unless an ACTIVE, independently approved consumer matches the event (consumers ship EMPTY);
 *  - one delivery row per (event, consumer); fan-out is idempotent;
 *  - a delivery is LEASED with a bounded lease and a monotonically increasing FENCE; only the holder of the current fence can
 *    complete it, so a stalled worker that wakes up after its lease expired changes nothing ("lease_lost");
 *  - a crash after the sink accepted but before completion re-delivers (at-least-once): consumers dedupe on the event id;
 *  - failures back off exponentially; after {@code maxAttempts} (or a permanent sink answer) the delivery is DEAD and an
 *    append-only dead-letter row is written; a human with m19:relay_admin can requeue it (audited);
 *  - {@code m19_outbox.published_at} is stamped only when EVERY delivery of the event is DELIVERED.
 * The worker discovers facility scopes through the owner-rights function {@code m19_relay_scopes} (ids only); all other work
 * runs per scope under FORCE RLS as the restricted runtime role. Delivery to a sink happens OUTSIDE any database transaction.
 */
@Service
public class RelayService {
 /** Service principal for relay work inside a scope. It is not a person and carries no grants. */
 static final UUID RELAY_PRINCIPAL=new UUID(0L,0x19L);
 public record Scope(UUID cell,UUID facility){OperationWorkflow.Actor actor(){return new OperationWorkflow.Actor(RELAY_PRINCIPAL,cell,facility,Set.of());}}
 public record Leased(Scope scope,Envelope envelope,String owner){}
 public record Stats(int scopes,int fannedOut,int leased,int delivered,int retried,int dead,int leaseLost){}

 private final BillingCore core;
 private final ListableBeanFactory beans;
 private final HttpsEventSink https;
 private final int maxAttempts,leaseSeconds,backoffBaseSeconds,backoffCapSeconds,batch;

 @org.springframework.beans.factory.annotation.Autowired
 public RelayService(BillingCore core,ListableBeanFactory beans,
   @Value("${medicuria.ops.m19-relay.max-attempts:8}") int maxAttempts,
   @Value("${medicuria.ops.m19-relay.lease-seconds:60}") int leaseSeconds,
   @Value("${medicuria.ops.m19-relay.backoff-base-seconds:5}") int backoffBaseSeconds,
   @Value("${medicuria.ops.m19-relay.backoff-cap-seconds:3600}") int backoffCapSeconds,
   @Value("${medicuria.ops.m19-relay.batch:25}") int batch){
  if(maxAttempts<1||leaseSeconds<1||backoffBaseSeconds<0||backoffCapSeconds<backoffBaseSeconds||batch<1||batch>500)throw new IllegalArgumentException("relay_configuration_invalid");
  this.core=core;this.beans=beans;this.https=new HttpsEventSink();
  this.maxAttempts=maxAttempts;this.leaseSeconds=leaseSeconds;this.backoffBaseSeconds=backoffBaseSeconds;this.backoffCapSeconds=backoffCapSeconds;this.batch=batch;
 }
 /** Test seam: replaces the HTTPS sink. */
 RelayService(BillingCore core,ListableBeanFactory beans,HttpsEventSink https,int maxAttempts,int leaseSeconds,int backoffBaseSeconds,int backoffCapSeconds,int batch){
  this.core=core;this.beans=beans;this.https=https;
  this.maxAttempts=maxAttempts;this.leaseSeconds=leaseSeconds;this.backoffBaseSeconds=backoffBaseSeconds;this.backoffCapSeconds=backoffCapSeconds;this.batch=batch;
 }

 // ------------------------------------------------------------------ consumer configuration (maker-checker)
 /**
  * Proposes a receiver of M19 events (DRAFT, nothing is sent yet). Needs m19:config. An HTTPS receiver names the environment variable of its
  * secret; the secret itself is never accepted or stored here.
  */
 public Map<String,Object> createConsumer(Cmd c,Map<String,Object> raw){
  OperationWorkflow.Actor a=c.actor();a.require("m19:config");
  Body b=Body.of(raw,"consumerId","kind","endpointUrl","secretEnv","eventPrefixes");
  return core.command(c,BillingCore.fingerprint("relay.consumer.create","body",new TreeMap<>(raw)),()->{
   String id=b.code("consumerId"),kind=b.text("kind",10);
   if(!List.of("HTTPS","INPROCESS").contains(kind))throw BillingException.bad("invalid_kind");
   Object p=raw.get("eventPrefixes");
   if(!(p instanceof List<?> l)||l.isEmpty()||l.size()>32)throw BillingException.bad("invalid_eventPrefixes");
   String[] prefixes=new String[l.size()];
   for(int i=0;i<prefixes.length;i++){
    if(!(l.get(i) instanceof String s)||!s.matches("m19\\.[a-z0-9_.]{0,60}"))throw BillingException.bad("invalid_eventPrefixes");
    prefixes[i]=s;
   }
   String url=b.optText("endpointUrl",500),secret=b.optText("secretEnv",64);
   if("HTTPS".equals(kind)&&(url==null||secret==null))throw BillingException.bad("endpoint_and_secret_required");
   if(secret!=null&&!secret.startsWith(HttpsEventSink.SECRET_PREFIX))throw BillingException.bad("invalid_secretEnv");
   if("INPROCESS".equals(kind)&&(url!=null||secret!=null))throw BillingException.bad("endpoint_not_allowed");
   try{
    core.jdbc.update("INSERT INTO medicuria_operations.m19_relay_consumers(cell_id,facility_id,consumer_id,kind,endpoint_url,secret_env,event_prefixes,created_by) VALUES(?,?,?,?,?,?,?,?)",
     a.cell(),a.facility(),id,kind,url,secret,prefixes,a.actor());
   }catch(org.springframework.dao.DataIntegrityViolationException e){
    if(String.valueOf(e.getMessage()).contains("m19_rc_https"))throw BillingException.bad("invalid_endpointUrl");
    throw e;
   }
   core.event(c,"RELAY_CONSUMER",UUID.nameUUIDFromBytes(("consumer|"+id).getBytes()),"CREATED",null,"DRAFT",null,Map.of("consumerId",id,"kind",kind));
   return Map.of("consumerId",id,"status","DRAFT");
  });
 }
 /** Starts deliveries to a proposed receiver. Needs m19:config_approve, never the person who proposed it. */
 public Map<String,Object> approveConsumer(Cmd c,String consumerId){
  OperationWorkflow.Actor a=c.actor();a.require("m19:config_approve");
  return core.command(c,BillingCore.fingerprint("relay.consumer.approve","id",consumerId),()->{
   Map<String,Object> r=consumer(a,consumerId);
   if(!"DRAFT".equals(r.get("status")))throw BillingException.conflict("invalid_state");
   if(a.actor().equals(r.get("created_by")))throw BillingException.denied("maker_checker_violation");
   core.jdbc.update("UPDATE medicuria_operations.m19_relay_consumers SET status='ACTIVE',approved_by=?,approved_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND consumer_id=? AND status='DRAFT'",a.actor(),a.cell(),a.facility(),consumerId);
   core.event(c,"RELAY_CONSUMER",UUID.nameUUIDFromBytes(("consumer|"+consumerId).getBytes()),"APPROVED","DRAFT","ACTIVE",null,Map.of("consumerId",consumerId));
   return Map.of("consumerId",consumerId,"status","ACTIVE");
  });
 }
 /** Stops a receiver for good. Needs m19:config; one person is enough, because stopping only withholds data. */
 public Map<String,Object> retireConsumer(Cmd c,String consumerId){
  OperationWorkflow.Actor a=c.actor();a.require("m19:config");
  return core.command(c,BillingCore.fingerprint("relay.consumer.retire","id",consumerId),()->{
   Map<String,Object> r=consumer(a,consumerId);
   if(!"ACTIVE".equals(r.get("status")))throw BillingException.conflict("invalid_state");
   core.jdbc.update("UPDATE medicuria_operations.m19_relay_consumers SET status='RETIRED',retired_at=clock_timestamp() WHERE cell_id=? AND facility_id=? AND consumer_id=? AND status='ACTIVE'",a.cell(),a.facility(),consumerId);
   core.event(c,"RELAY_CONSUMER",UUID.nameUUIDFromBytes(("consumer|"+consumerId).getBytes()),"RETIRED","ACTIVE","RETIRED",null,Map.of("consumerId",consumerId));
   return Map.of("consumerId",consumerId,"status","RETIRED");
  });
 }
 private Map<String,Object> consumer(OperationWorkflow.Actor a,String id){
  List<Map<String,Object>> r=core.jdbc.queryForList("SELECT * FROM medicuria_operations.m19_relay_consumers WHERE cell_id=? AND facility_id=? AND consumer_id=? FOR UPDATE",a.cell(),a.facility(),id);
  if(r.isEmpty())throw BillingException.notFound("not_found");
  return r.getFirst();
 }
 /** The receivers of this facility, retired ones included. Needs m19:read. */
 public List<Map<String,Object>> consumers(OperationWorkflow.Actor a){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT consumer_id AS \"consumerId\",kind,endpoint_url AS \"endpointUrl\",secret_env AS \"secretEnv\",event_prefixes::text AS \"eventPrefixes\",status,created_by AS \"createdBy\",approved_by AS \"approvedBy\" "+
   "FROM medicuria_operations.m19_relay_consumers WHERE cell_id=? AND facility_id=? ORDER BY created_at,consumer_id",a.cell(),a.facility()));
 }

 // ------------------------------------------------------------------ operator views and dead-letter requeue
 /** The last 200 deliveries, optionally of one state. Needs m19:read. */
 public List<Map<String,Object>> deliveries(OperationWorkflow.Actor a,String state){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT (SELECT o.event_type FROM medicuria_operations.m19_outbox o WHERE o.event_id=d.event_id) AS \"eventType\",delivery_id AS \"deliveryId\",event_id AS \"eventId\",consumer_id AS \"consumerId\",state,attempts,requeue_count AS \"requeueCount\",fence,next_attempt_at AS \"nextAttemptAt\","+
   "last_error AS \"lastError\",delivered_at AS \"deliveredAt\",dead_at AS \"deadAt\" FROM medicuria_operations.m19_relay_deliveries d WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR state=?) "+
   "ORDER BY created_at DESC,delivery_id LIMIT 200",a.cell(),a.facility(),state,state));
 }
 /** The last 200 deliveries given up, with the reason. Needs m19:read. */
 public List<Map<String,Object>> deadLetters(OperationWorkflow.Actor a){
  a.require("m19:read");
  return core.scoped(a,()->core.jdbc.queryForList("SELECT dead_letter_id AS \"deadLetterId\",delivery_id AS \"deliveryId\",event_id AS \"eventId\",consumer_id AS \"consumerId\",attempts,reason,dead_at AS \"deadAt\" "+
   "FROM medicuria_operations.m19_relay_dead_letters WHERE cell_id=? AND facility_id=? ORDER BY dead_at DESC LIMIT 200",a.cell(),a.facility()));
 }
 /** Sends a DEAD delivery again from the first attempt. Needs m19:relay_admin and a receiver still ACTIVE; its dead-letter row stays. */
 public Map<String,Object> requeue(Cmd c,UUID deliveryId){
  OperationWorkflow.Actor a=c.actor();a.require("m19:relay_admin");
  return core.command(c,BillingCore.fingerprint("relay.requeue","id",deliveryId),()->{
   List<Map<String,Object>> r=core.jdbc.queryForList("SELECT d.state,k.status AS consumer_status FROM medicuria_operations.m19_relay_deliveries d "+
    "JOIN medicuria_operations.m19_relay_consumers k ON k.cell_id=d.cell_id AND k.facility_id=d.facility_id AND k.consumer_id=d.consumer_id "+
    "WHERE d.cell_id=? AND d.facility_id=? AND d.delivery_id=? FOR UPDATE OF d",a.cell(),a.facility(),deliveryId);
   if(r.isEmpty())throw BillingException.notFound("not_found");
   if(!"DEAD".equals(r.getFirst().get("state")))throw BillingException.conflict("invalid_state");
   if(!"ACTIVE".equals(r.getFirst().get("consumer_status")))throw BillingException.conflict("consumer_not_active");
   core.jdbc.update("UPDATE medicuria_operations.m19_relay_deliveries SET state='PENDING',attempts=0,requeue_count=requeue_count+1,next_attempt_at=clock_timestamp(),dead_at=NULL "+
    "WHERE cell_id=? AND facility_id=? AND delivery_id=? AND state='DEAD'",a.cell(),a.facility(),deliveryId);
   core.event(c,"RELAY_DELIVERY",deliveryId,"REQUEUED","DEAD","PENDING",null,Map.of());
   return Map.of("deliveryId",deliveryId.toString(),"state","PENDING");
  });
 }

 // ------------------------------------------------------------------ worker operations
 /** Facility scopes that have unpublished events or open deliveries (ids only). */
 public List<Scope> scopes(int max){
  return core.jdbc.query("SELECT cell_id,facility_id FROM medicuria_operations.m19_relay_scopes(?)",(rs,i)->new Scope(rs.getObject(1,UUID.class),rs.getObject(2,UUID.class)),max);
 }

 /** Creates the missing (event, consumer) deliveries for unpublished events. Idempotent. */
 public int fanOut(Scope s){
  return core.scoped(s.actor(),()->core.jdbc.update(
   "INSERT INTO medicuria_operations.m19_relay_deliveries(cell_id,facility_id,delivery_id,event_id,consumer_id) "+
   "SELECT o.cell_id,o.facility_id,gen_random_uuid(),o.event_id,k.consumer_id FROM medicuria_operations.m19_outbox o "+
   "JOIN medicuria_operations.m19_relay_consumers k ON k.cell_id=o.cell_id AND k.facility_id=o.facility_id AND k.status='ACTIVE' "+
   "AND EXISTS(SELECT 1 FROM unnest(k.event_prefixes) f WHERE starts_with(o.event_type,f)) "+
   "WHERE o.cell_id=? AND o.facility_id=? AND o.published_at IS NULL "+
   "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_relay_deliveries d WHERE d.cell_id=o.cell_id AND d.facility_id=o.facility_id AND d.event_id=o.event_id AND d.consumer_id=k.consumer_id) "+
   "ORDER BY o.created_at,o.event_id LIMIT ? ON CONFLICT(cell_id,facility_id,event_id,consumer_id) DO NOTHING",
   s.cell(),s.facility(),batch*4));
 }

 /** Leases due deliveries (new fence). Expired leases whose attempts are exhausted are dead-lettered instead of re-leased. */
 public List<Leased> claim(Scope s,String owner){
  return core.scoped(s.actor(),()->{
   List<Map<String,Object>> reaped=core.jdbc.queryForList(
    "UPDATE medicuria_operations.m19_relay_deliveries SET state='DEAD',dead_at=clock_timestamp(),lease_owner=NULL,lease_expires_at=NULL,last_error='lease_expired_attempts_exhausted' "+
    "WHERE cell_id=? AND facility_id=? AND state='LEASED' AND lease_expires_at<=clock_timestamp() AND attempts>=? RETURNING delivery_id,event_id,consumer_id,attempts",s.cell(),s.facility(),maxAttempts);
   for(Map<String,Object> r:reaped)deadLetter(s,r.get("delivery_id"),r.get("event_id"),r.get("consumer_id"),((Number)r.get("attempts")).intValue(),"lease_expired_attempts_exhausted");
   List<Map<String,Object>> rows=core.jdbc.queryForList(
    "WITH due AS (SELECT d.delivery_id FROM medicuria_operations.m19_relay_deliveries d JOIN medicuria_operations.m19_relay_consumers k ON k.cell_id=d.cell_id AND k.facility_id=d.facility_id AND k.consumer_id=d.consumer_id AND k.status='ACTIVE' "+
    "WHERE d.cell_id=? AND d.facility_id=? AND d.attempts<? AND ((d.state='PENDING' AND d.next_attempt_at<=clock_timestamp()) OR (d.state='LEASED' AND d.lease_expires_at<=clock_timestamp())) "+
    "ORDER BY d.next_attempt_at,d.created_at LIMIT ? FOR UPDATE OF d SKIP LOCKED) "+
    "UPDATE medicuria_operations.m19_relay_deliveries d SET state='LEASED',lease_owner=?,lease_expires_at=clock_timestamp()+make_interval(secs=>?),fence=d.fence+1,attempts=d.attempts+1 "+
    "FROM due WHERE d.delivery_id=due.delivery_id AND d.cell_id=? AND d.facility_id=? RETURNING d.delivery_id,d.event_id,d.consumer_id,d.fence,d.attempts",
    s.cell(),s.facility(),maxAttempts,batch,owner,(double)leaseSeconds,s.cell(),s.facility());
   List<Leased> out=new ArrayList<>();
   for(Map<String,Object> r:rows){
    Map<String,Object> ev=core.jdbc.queryForMap("SELECT event_type,entity_type,entity_id,created_at,payload::text AS payload FROM medicuria_operations.m19_outbox WHERE event_id=?",r.get("event_id"));
    Map<String,Object> k=core.jdbc.queryForMap("SELECT endpoint_url,secret_env FROM medicuria_operations.m19_relay_consumers WHERE cell_id=? AND facility_id=? AND consumer_id=?",s.cell(),s.facility(),r.get("consumer_id"));
    out.add(new Leased(s,new Envelope((UUID)r.get("delivery_id"),(UUID)r.get("event_id"),(String)r.get("consumer_id"),(String)ev.get("event_type"),(String)ev.get("entity_type"),(UUID)ev.get("entity_id"),
     s.cell(),s.facility(),((java.sql.Timestamp)ev.get("created_at")).toInstant(),core.decode((String)ev.get("payload")),((Number)r.get("fence")).longValue(),((Number)r.get("attempts")).intValue(),
     (String)k.get("endpoint_url"),(String)k.get("secret_env")),owner));
   }
   return out;
  });
 }

 private void deadLetter(Scope s,Object deliveryId,Object eventId,Object consumerId,int attempts,String reason){
  core.jdbc.update("INSERT INTO medicuria_operations.m19_relay_dead_letters(cell_id,facility_id,dead_letter_id,delivery_id,event_id,consumer_id,attempts,reason) VALUES(?,?,gen_random_uuid(),?,?,?,?,?)",
   s.cell(),s.facility(),deliveryId,eventId,consumerId,attempts,reason);
 }

 /** Records the sink outcome. Returns false when the lease was lost (stale fence or owner): then NOTHING changes. */
 public boolean complete(Leased l,EventSink.Result result){
  Envelope e=l.envelope();Scope s=l.scope();
  return Boolean.TRUE.equals(core.scoped(s.actor(),()->{
   switch(result.kind()){
    case OK->{
     int n=core.jdbc.update("UPDATE medicuria_operations.m19_relay_deliveries SET state='DELIVERED',delivered_at=clock_timestamp(),lease_owner=NULL,lease_expires_at=NULL,last_error=NULL "+
      "WHERE cell_id=? AND facility_id=? AND delivery_id=? AND fence=? AND state='LEASED' AND lease_owner=?",s.cell(),s.facility(),e.deliveryId(),e.fence(),l.owner());
     if(n==0)return false;
     core.jdbc.update("UPDATE medicuria_operations.m19_outbox o SET published_at=clock_timestamp() WHERE o.event_id=? AND o.published_at IS NULL "+
      "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.m19_relay_deliveries d WHERE d.event_id=o.event_id AND d.state<>'DELIVERED')",e.eventId());
     return true;
    }
    case RETRY->{
     if(e.attempt()>=maxAttempts)return die(l,result.code());
     long delay=Math.min(backoffCapSeconds,(long)backoffBaseSeconds<<Math.min(30,Math.max(0,e.attempt()-1)));
     int n=core.jdbc.update("UPDATE medicuria_operations.m19_relay_deliveries SET state='PENDING',lease_owner=NULL,lease_expires_at=NULL,last_error=?,next_attempt_at=clock_timestamp()+make_interval(secs=>?) "+
      "WHERE cell_id=? AND facility_id=? AND delivery_id=? AND fence=? AND state='LEASED' AND lease_owner=?",result.code(),(double)delay,s.cell(),s.facility(),e.deliveryId(),e.fence(),l.owner());
     return n>0;
    }
    default->{return die(l,result.code());}
   }
  }));
 }
 /** Gives a delivery up and writes its dead-letter row. False when this worker no longer holds the lease: then nothing changes. */
 private boolean die(Leased l,String reason){
  Envelope e=l.envelope();Scope s=l.scope();
  int n=core.jdbc.update("UPDATE medicuria_operations.m19_relay_deliveries SET state='DEAD',dead_at=clock_timestamp(),lease_owner=NULL,lease_expires_at=NULL,last_error=? "+
   "WHERE cell_id=? AND facility_id=? AND delivery_id=? AND fence=? AND state='LEASED' AND lease_owner=?",reason,s.cell(),s.facility(),e.deliveryId(),e.fence(),l.owner());
  if(n==0)return false;
  deadLetter(s,e.deliveryId(),e.eventId(),e.consumerId(),e.attempt(),reason);
  return true;
 }

 /** Chooses the sink of a leased delivery and calls it OUTSIDE any transaction. A sink that throws is a retryable failure. */
 EventSink.Result send(Envelope e){
  try{
   boolean http=e.endpointUrl()!=null;
   if(http)return https.deliver(e);
   EventSink sink=beans.getBeansOfType(EventSink.class).get(e.consumerId());
   if(sink==null)return EventSink.Result.retry("sink_not_registered");
   return sink.deliver(e);
  }catch(RuntimeException ex){return EventSink.Result.retry(ex.getClass().getSimpleName());}
 }

 /** One relay pass over a single scope: fan out, lease, deliver outside any transaction, record. */
 public Stats runScope(Scope s,String owner){
  int fan=fanOut(s),leased=0,delivered=0,retried=0,dead=0,lost=0;
  for(Leased l:claim(s,owner)){
   leased++;
   EventSink.Result r=send(l.envelope());
   boolean applied=complete(l,r);
   if(!applied)lost++;
   else switch(r.kind()){case OK->delivered++;case RETRY->{if(l.envelope().attempt()>=maxAttempts)dead++;else retried++;}default->dead++;}
  }
  return new Stats(1,fan,leased,delivered,retried,dead,lost);
 }

 /** One relay pass over every scope with work. Safe to run concurrently in several workers (SKIP LOCKED + fence). */
 public Stats runOnce(String owner){
  int scopes=0,fan=0,leased=0,delivered=0,retried=0,dead=0,lost=0;
  for(Scope s:scopes(100)){
   Stats t=runScope(s,owner);
   scopes++;fan+=t.fannedOut();leased+=t.leased();delivered+=t.delivered();retried+=t.retried();dead+=t.dead();lost+=t.leaseLost();
  }
  return new Stats(scopes,fan,leased,delivered,retried,dead,lost);
 }

 /**
  * Idempotent-consumer helper for IN-PROCESS sinks: runs {@code effect} at most once per (consumer, event id). The inbox row and
  * the effect commit in ONE transaction, so a crash in between re-runs the effect, never half of it. Returns false for a duplicate.
  */
 public boolean consumeOnce(Envelope e,Supplier<Void> effect){
  Scope s=new Scope(e.cell(),e.facility());
  return Boolean.TRUE.equals(core.scoped(s.actor(),()->{
   int n=core.jdbc.update("INSERT INTO medicuria_operations.m19_consumer_inbox(cell_id,facility_id,consumer_id,event_id) VALUES(?,?,?,?) ON CONFLICT DO NOTHING",s.cell(),s.facility(),e.consumerId(),e.eventId());
   if(n==0)return false;
   effect.get();
   return true;
  }));
 }
}
