package org.medicuria.events;

import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Durable, fenced dispatcher for the shared transactional outbox on PostgreSQL (replaces the in-memory reference OutboxClaimLedger for production
 * use). Several dispatcher instances may run concurrently: rows are claimed with FOR UPDATE SKIP LOCKED, each claim carries a lease and a monotonically
 * increasing fence, and only the holder of the current fence can acknowledge, so a slow or crashed worker can never mark an event delivered after
 * another worker took over. Failures are retried with exponential backoff and, after a bounded number of attempts, dead-lettered (never silently
 * dropped, never faked as delivered). Delivery is at-least-once: consumers must be idempotent (see ClinicalInboxConsumer).
 * Connects as the dedicated medicuria_outbox_dispatcher role (R006); it can change dispatch state only.
 */
public final class ClinicalOutboxDispatcher {
 @FunctionalInterface public interface Connections { Connection open() throws SQLException; }
 /** Where events go (broker, HTTP, ...). Throwing means "not delivered": the event is retried. */
 @FunctionalInterface public interface Sink { void publish(Event event) throws Exception; }
 /** The destination could not be reached. The event is retried for as long as that lasts and is never dead-lettered for it. */
 public static final class Unavailable extends Exception {
  private final Duration delay;
  public Unavailable(String errorClass){this(errorClass,null);}
  /** delay: when to try again, or null for the dispatcher's own backoff. */
  public Unavailable(String errorClass,Duration delay){super(errorClass);this.delay=delay;}
 }
 /** {@code createdAt}: when the event was written, the same at every attempt; null when the caller did not read it from the outbox. */
 public record Event(UUID tenantId,UUID facilityId,UUID eventId,String aggregateType,UUID aggregateId,long aggregateRevision,String eventType,
                     int schemaVersion,UUID correlationId,String payload,int attempt,Instant createdAt){
  public Event(UUID tenantId,UUID facilityId,UUID eventId,String aggregateType,UUID aggregateId,long aggregateRevision,String eventType,int schemaVersion,UUID correlationId,String payload,int attempt){
   this(tenantId,facilityId,eventId,aggregateType,aggregateId,aggregateRevision,eventType,schemaVersion,correlationId,payload,attempt,null);
  }
 }
 public record Claim(Event event,UUID worker,long fence,Instant leaseUntil){}
 public record RunResult(int delivered,int failed,int deadLettered){}
 private static final Pattern ERROR_CLASS=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private final Connections connections;private final int maxAttempts;private final Duration baseBackoff;private final Duration maxBackoff;
 public ClinicalOutboxDispatcher(Connections connections,int maxAttempts,Duration baseBackoff,Duration maxBackoff){
  if(maxAttempts<1||maxAttempts>100||baseBackoff.isNegative()||baseBackoff.isZero()||maxBackoff.compareTo(baseBackoff)<0)throw new IllegalArgumentException("dispatcher policy");
  this.connections=Objects.requireNonNull(connections);this.maxAttempts=maxAttempts;this.baseBackoff=baseBackoff;this.maxBackoff=maxBackoff;
 }
 /** The connection source, so the runner's wake-up listener uses the same dispatcher role. */
 Connections connections(){return connections;}
 private interface Work<T> { T run(Connection c) throws SQLException; }
 private <T> T tx(Work<T> w){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new IllegalStateException("explicit writable transaction required");
   try{T out=w.run(c);c.commit();return out;}catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){}throw e;}
  }catch(SQLException e){throw new IllegalStateException("outbox_unavailable",e);}
 }
 static Timestamp ts(Instant t){return Timestamp.from(t);}

 /** Claims up to {@code limit} due events for {@code leaseSeconds} (1..300). An expired lease makes a stuck event claimable again with a higher fence. */
 public List<Claim> claim(UUID worker,Instant now,int limit,int leaseSeconds){return claim(worker,now,limit,leaseSeconds,null);}
 /** As above, limited to the given aggregate types when {@code aggregateTypes} is not null. */
 public List<Claim> claim(UUID worker,Instant now,int limit,int leaseSeconds,Set<String> aggregateTypes){return claim(worker,now,limit,leaseSeconds,aggregateTypes,null);}
 /** As above. When {@code orderKey} names a payload field, an event waits until every earlier revision of the same aggregate type and field value is delivered or dead-lettered. */
 public List<Claim> claim(UUID worker,Instant now,int limit,int leaseSeconds,Set<String> aggregateTypes,String orderKey){return claim(worker,now,limit,leaseSeconds,aggregateTypes,orderKey,null);}
 /** As above, limited to the given event types when {@code eventTypes} is not null, so a consumer of one event of an aggregate leaves the others pending. */
 public List<Claim> claim(UUID worker,Instant now,int limit,int leaseSeconds,Set<String> aggregateTypes,String orderKey,Set<String> eventTypes){
  if(worker==null||now==null||limit<1||limit>100||leaseSeconds<1||leaseSeconds>300)throw new IllegalArgumentException("claim policy");
  Instant until=now.plusSeconds(leaseSeconds);
  return tx(c->{
   List<Claim> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload::text,delivery_attempts,fence,created_at "+
     "FROM clinical_outbox o WHERE delivered_at IS NULL AND dead_lettered_at IS NULL AND (lease_until IS NULL OR lease_until<=?) AND (next_attempt_at IS NULL OR next_attempt_at<=?) "+(aggregateTypes==null?"":"AND aggregate_type=ANY(?) ")+(eventTypes==null?"":"AND event_type=ANY(?) ")+
     (orderKey==null?"":"AND NOT EXISTS(SELECT 1 FROM clinical_outbox e WHERE e.tenant_id=o.tenant_id AND e.facility_id=o.facility_id AND e.aggregate_type=o.aggregate_type AND e.payload->>?=o.payload->>? "+
      "AND e.aggregate_revision<o.aggregate_revision AND e.delivered_at IS NULL AND e.dead_lettered_at IS NULL) ")+
     "ORDER BY created_at,event_id LIMIT ? FOR UPDATE OF o SKIP LOCKED")){
    s.setQueryTimeout(10);s.setTimestamp(1,ts(now));s.setTimestamp(2,ts(now));int p=3;if(aggregateTypes!=null)s.setArray(p++,c.createArrayOf("text",aggregateTypes.toArray()));if(eventTypes!=null)s.setArray(p++,c.createArrayOf("text",eventTypes.toArray()));if(orderKey!=null){s.setString(p++,orderKey);s.setString(p++,orderKey);}s.setInt(p,limit);
    try(ResultSet r=s.executeQuery()){
     while(r.next()){
      int attempt=r.getInt(11)+1;long fence=r.getLong(12)+1;
      out.add(new Claim(new Event(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),r.getObject(5,UUID.class),r.getLong(6),r.getString(7),r.getInt(8),r.getObject(9,UUID.class),r.getString(10),attempt,r.getTimestamp(13).toInstant()),worker,fence,until));
     }
    }
   }
   for(Claim cl:out){
    try(PreparedStatement u=c.prepareStatement("UPDATE clinical_outbox SET lease_owner=?,lease_until=?,fence=?,delivery_attempts=? WHERE tenant_id=? AND facility_id=? AND event_id=?")){
     u.setQueryTimeout(10);u.setObject(1,worker);u.setTimestamp(2,ts(until));u.setLong(3,cl.fence());u.setInt(4,cl.event().attempt());
     u.setObject(5,cl.event().tenantId());u.setObject(6,cl.event().facilityId());u.setObject(7,cl.event().eventId());u.executeUpdate();
    }
   }
   return out;
  });
 }

 public record Backlog(long pending,Instant oldestAt){}
 /** Events of these types that no consumer has received, dead letters included unless a later event of the same aggregate was delivered. */
 public Backlog backlog(Set<String> aggregateTypes){
  return tx(c->{
   try(PreparedStatement s=c.prepareStatement("SELECT count(*),min(o.created_at) FROM clinical_outbox o WHERE o.delivered_at IS NULL AND o.aggregate_type=ANY(?) AND NOT EXISTS (SELECT 1 FROM clinical_outbox l "+
     "WHERE l.tenant_id=o.tenant_id AND l.facility_id=o.facility_id AND l.aggregate_type=o.aggregate_type AND l.aggregate_id=o.aggregate_id AND l.aggregate_revision>o.aggregate_revision AND l.delivered_at IS NOT NULL)")){
    s.setQueryTimeout(10);s.setArray(1,c.createArrayOf("text",aggregateTypes.toArray()));
    try(ResultSet r=s.executeQuery()){r.next();Timestamp t=r.getTimestamp(2);return new Backlog(r.getLong(1),t==null?null:t.toInstant());}
   }
  });
 }

 /** Acknowledges delivery. False when the lease expired or another worker holds a newer fence (the late worker must not ack). */
 public boolean markDelivered(Claim claim,Instant now){
  return tx(c->{
   try(PreparedStatement u=c.prepareStatement("UPDATE clinical_outbox SET delivered_at=?,lease_owner=NULL,lease_until=NULL,next_attempt_at=NULL,last_error_class=NULL "+
     "WHERE tenant_id=? AND facility_id=? AND event_id=? AND lease_owner=? AND fence=? AND lease_until>? AND delivered_at IS NULL AND dead_lettered_at IS NULL")){
    u.setQueryTimeout(10);u.setTimestamp(1,ts(now));u.setObject(2,claim.event().tenantId());u.setObject(3,claim.event().facilityId());u.setObject(4,claim.event().eventId());
    u.setObject(5,claim.worker());u.setLong(6,claim.fence());u.setTimestamp(7,ts(now));
    return u.executeUpdate()==1;
   }
  });
 }

 /** Records a failed attempt: backoff then retry, or dead-letter once the attempt budget is spent. Returns true when dead-lettered; fenced like delivery. */
 public boolean markFailed(Claim claim,Instant now,String errorClass){return markFailed(claim,now,errorClass,claim.event().attempt()>=maxAttempts,null);}
 /**
  * Records a failed delivery. The wait doubles up to its limit; without a next attempt the event is given up and waits for an administrator. Only the
  * worker that still holds the claim may write. True only when this call gave the event up.
  */
 private boolean markFailed(Claim claim,Instant now,String errorClass,boolean dead,Duration delay){
  String klass=errorClass!=null&&ERROR_CLASS.matcher(errorClass).matches()?errorClass:"SINK_ERROR";
  long factor=1L<<Math.min(20,Math.max(0,claim.event().attempt()-1));
  Duration backoff=baseBackoff.multipliedBy(factor);if(backoff.compareTo(maxBackoff)>0)backoff=maxBackoff;
  Instant next=now.plus(delay==null?backoff:delay);
  return tx(c->{
   try(PreparedStatement u=c.prepareStatement("UPDATE clinical_outbox SET lease_owner=NULL,lease_until=NULL,last_error_class=?,next_attempt_at=?,dead_lettered_at=? "+
     "WHERE tenant_id=? AND facility_id=? AND event_id=? AND lease_owner=? AND fence=? AND delivered_at IS NULL AND dead_lettered_at IS NULL")){
    u.setQueryTimeout(10);u.setString(1,klass);u.setTimestamp(2,dead?null:ts(next));u.setTimestamp(3,dead?ts(now):null);
    u.setObject(4,claim.event().tenantId());u.setObject(5,claim.event().facilityId());u.setObject(6,claim.event().eventId());u.setObject(7,claim.worker());u.setLong(8,claim.fence());
    return u.executeUpdate()==1&&dead;
   }
  });
 }

 /** One dispatch round: claim, publish each event, acknowledge or fail it. */
 public RunResult runOnce(UUID worker,Instant now,int limit,int leaseSeconds,Sink sink){return runOnce(worker,now,limit,leaseSeconds,null,sink);}
 /** One round over only the given aggregate types when {@code aggregateTypes} is not null. */
 public RunResult runOnce(UUID worker,Instant now,int limit,int leaseSeconds,Set<String> aggregateTypes,Sink sink){return runOnce(worker,now,limit,leaseSeconds,aggregateTypes,null,sink);}
 /** As above, in revision order per {@code orderKey} when it is not null. */
 public RunResult runOnce(UUID worker,Instant now,int limit,int leaseSeconds,Set<String> aggregateTypes,String orderKey,Sink sink){return runOnce(worker,now,limit,leaseSeconds,aggregateTypes,orderKey,null,sink);}
 /** As above, over only the given event types when {@code eventTypes} is not null. */
 public RunResult runOnce(UUID worker,Instant now,int limit,int leaseSeconds,Set<String> aggregateTypes,String orderKey,Set<String> eventTypes,Sink sink){
  int ok=0,failed=0,dead=0;
  for(Claim claim:claim(worker,now,limit,leaseSeconds,aggregateTypes,orderKey,eventTypes)){
   try{
    sink.publish(claim.event());
    if(markDelivered(claim,Instant.now().isBefore(now)?now:Instant.now()))ok++;else failed++;
   }catch(Unavailable e){
    failed++;markFailed(claim,now,e.getMessage(),false,e.delay);
   }catch(Exception e){
    failed++;if(markFailed(claim,now,"SINK_ERROR"))dead++;
   }
  }
  return new RunResult(ok,failed,dead);
 }
}
