package org.medicuria.portal;

import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Durable, fenced dispatcher for the portal transactional outbox (V340). Several instances may run: dispatch rows are claimed with
 * FOR UPDATE SKIP LOCKED, each claim carries a lease and a monotonically increasing fence, and only the holder of the current fence can
 * acknowledge. Failures back off exponentially and are dead-lettered after a bounded number of attempts (never faked as delivered).
 * Delivery is at-least-once; consumers must be idempotent. Connects as medicuria_portal_dispatcher: it can read the outbox and change
 * dispatch state only. The sink (broker / M37 / HTTP) is supplied by the deployment; nothing is delivered without one.
 */
public final class PortalOutboxDispatcher {
 @FunctionalInterface public interface Connections { Connection open() throws SQLException; }
 @FunctionalInterface public interface Sink { void publish(Event event) throws Exception; }
 public record Event(UUID outboxId,UUID cellId,UUID facilityId,String eventType,UUID aggregateId,String payload,int attempt,String createdAt){}
 public record Claim(Event event,UUID worker,long fence,Instant leaseUntil){}
 /** The receiver could not take the event now. It is tried again without end and never dead-lettered, whatever the attempt count. */
 public static final class Waiting extends java.io.IOException{public Waiting(String message){super(message);}}
 public record RunResult(int delivered,int failed,int deadLettered){}
 private static final Pattern ERROR_CLASS=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private final Connections connections;private final int maxAttempts;private final Duration baseBackoff,maxBackoff,maxAge;private final List<String> types;
 /** The patient's consent choices, however old: a choice is never given up. */
 public PortalOutboxDispatcher(Connections connections,int maxAttempts,Duration baseBackoff,Duration maxBackoff){
  this(connections,maxAttempts,baseBackoff,maxBackoff,List.of("m18.consent_choice.%"),null);
 }
 /**
  * types: SQL LIKE patterns of the events this worker takes. Workers share one table, so each takes only its own. maxAge: events older than this are never
  * started (null: no limit), so that a worker switched on late does not announce what was answered long ago.
  */
 public PortalOutboxDispatcher(Connections connections,int maxAttempts,Duration baseBackoff,Duration maxBackoff,List<String> types,Duration maxAge){
  if(types.isEmpty()||maxAge!=null&&(maxAge.isNegative()||maxAge.isZero()))throw new IllegalArgumentException("dispatcher events");
  this.types=List.copyOf(types);this.maxAge=maxAge;
  if(maxAttempts<1||maxAttempts>100||baseBackoff.isNegative()||baseBackoff.isZero()||maxBackoff.compareTo(baseBackoff)<0)throw new IllegalArgumentException("dispatcher policy");
  this.connections=Objects.requireNonNull(connections);this.maxAttempts=maxAttempts;this.baseBackoff=baseBackoff;this.maxBackoff=maxBackoff;
 }
 private interface Work<T>{T run(Connection c)throws SQLException;}
 private <T> T tx(Work<T> w){
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new IllegalStateException("explicit writable transaction required");
   try{T out=w.run(c);c.commit();return out;}catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){}throw e;}
  }catch(SQLException e){throw new IllegalStateException("outbox_unavailable",e);}
 }
 private static Timestamp ts(Instant t){return Timestamp.from(t);}

 /**
  * Takes the events due for sending, for a limited time. Only this worker's kinds of event are taken. Rows held by another worker are skipped, and the fence number
  * stops a worker that comes back late from changing a row someone else now holds.
  */
 public List<Claim> claim(UUID worker,Instant now,int limit,int leaseSeconds){
  if(worker==null||now==null||limit<1||limit>100||leaseSeconds<1||leaseSeconds>300)throw new IllegalArgumentException("claim policy");
  Instant until=now.plusSeconds(leaseSeconds);
  return tx(c->{
   try(PreparedStatement seed=c.prepareStatement("INSERT INTO medicuria_portal.outbox_dispatch(outbox_id,cell_id,facility_id,created_at) "+
     "SELECT o.event_id,o.cell_id,o.facility_id,o.created_at FROM medicuria_portal.outbox o WHERE o.event_type LIKE ANY(?) AND (?::timestamptz IS NULL OR o.created_at>?::timestamptz) AND NOT EXISTS("+
     "SELECT 1 FROM medicuria_portal.outbox_dispatch d WHERE d.outbox_id=o.event_id) ORDER BY o.created_at,o.event_id LIMIT ? ON CONFLICT DO NOTHING")){
    Timestamp oldest=maxAge==null?null:ts(now.minus(maxAge));
    seed.setQueryTimeout(10);seed.setArray(1,c.createArrayOf("text",types.toArray()));seed.setTimestamp(2,oldest);seed.setTimestamp(3,oldest);seed.setInt(4,limit);seed.executeUpdate();
   }
   List<Claim> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT d.outbox_id,d.cell_id,d.facility_id,o.event_type,o.aggregate_id,o.payload::text,d.attempts,to_char(o.created_at AT TIME ZONE 'UTC','YYYY-MM-DD\"T\"HH24:MI:SS.US\"Z\"'),d.fence "+
     "FROM medicuria_portal.outbox_dispatch d JOIN medicuria_portal.outbox o ON o.event_id=d.outbox_id "+
     "WHERE o.event_type LIKE ANY(?) AND d.delivered_at IS NULL AND d.dead_lettered_at IS NULL AND (d.lease_until IS NULL OR d.lease_until<=?) "+
     "AND (d.next_attempt_at IS NULL OR d.next_attempt_at<=?) ORDER BY d.created_at,d.outbox_id LIMIT ? FOR UPDATE OF d SKIP LOCKED")){
    s.setQueryTimeout(10);s.setArray(1,c.createArrayOf("text",types.toArray()));s.setTimestamp(2,ts(now));s.setTimestamp(3,ts(now));s.setInt(4,limit);
    try(ResultSet r=s.executeQuery()){
     while(r.next()){
      int attempt=r.getInt(7)+1;long fence=r.getLong(9)+1;
      out.add(new Claim(new Event(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),r.getObject(5,UUID.class),r.getString(6),attempt,r.getString(8)),worker,fence,until));
     }
    }
   }
   for(Claim cl:out){
    try(PreparedStatement u=c.prepareStatement("UPDATE medicuria_portal.outbox_dispatch SET lease_owner=?,lease_until=?,fence=?,attempts=? WHERE outbox_id=?")){
     u.setQueryTimeout(10);u.setObject(1,worker);u.setTimestamp(2,ts(until));u.setLong(3,cl.fence());u.setInt(4,cl.event().attempt());u.setObject(5,cl.event().outboxId());u.executeUpdate();
    }
   }
   return out;
  });
 }

 /** False when the lease expired or another worker holds a newer fence (the late worker must not acknowledge). */
 public boolean markDelivered(Claim claim,Instant now){
  return tx(c->{
   try(PreparedStatement u=c.prepareStatement("UPDATE medicuria_portal.outbox_dispatch SET delivered_at=?,lease_owner=NULL,lease_until=NULL,next_attempt_at=NULL,last_error_class=NULL "+
     "WHERE outbox_id=? AND lease_owner=? AND fence=? AND lease_until>? AND delivered_at IS NULL AND dead_lettered_at IS NULL")){
    u.setQueryTimeout(10);u.setTimestamp(1,ts(now));u.setObject(2,claim.event().outboxId());u.setObject(3,claim.worker());u.setLong(4,claim.fence());u.setTimestamp(5,ts(now));
    return u.executeUpdate()==1;
   }
  });
 }

 /** Records a failed attempt (backoff, or dead-letter when the budget is spent). Returns true when dead-lettered. Fenced like delivery. */
 public boolean markFailed(Claim claim,Instant now,String errorClass){return markFailed(claim,now,errorClass,claim.event().attempt()>=maxAttempts);}
 /**
  * Puts the event back with a doubling delay, or sets it aside for good when "dead" is true. Only the current holder may do it. Only a safe error class
  * is stored, never the message.
  */
 private boolean markFailed(Claim claim,Instant now,String errorClass,boolean dead){
  String klass=errorClass!=null&&ERROR_CLASS.matcher(errorClass).matches()?errorClass:"SINK_ERROR";
  long factor=1L<<Math.min(20,Math.max(0,claim.event().attempt()-1));
  Duration backoff=baseBackoff.multipliedBy(factor);if(backoff.compareTo(maxBackoff)>0)backoff=maxBackoff;
  Instant next=now.plus(backoff);
  return tx(c->{
   try(PreparedStatement u=c.prepareStatement("UPDATE medicuria_portal.outbox_dispatch SET lease_owner=NULL,lease_until=NULL,last_error_class=?,next_attempt_at=?,dead_lettered_at=? "+
     "WHERE outbox_id=? AND lease_owner=? AND fence=? AND delivered_at IS NULL AND dead_lettered_at IS NULL")){
    u.setQueryTimeout(10);u.setString(1,klass);u.setTimestamp(2,dead?null:ts(next));u.setTimestamp(3,dead?ts(now):null);
    u.setObject(4,claim.event().outboxId());u.setObject(5,claim.worker());u.setLong(6,claim.fence());
    return u.executeUpdate()==1&&dead;
   }
  });
 }

 /** Sends one batch. A receiver that is still waiting for something does not count towards setting the event aside. */
 public RunResult runOnce(UUID worker,Instant now,int limit,int leaseSeconds,Sink sink){
  int ok=0,failed=0,dead=0;
  for(Claim claim:claim(worker,now,limit,leaseSeconds)){
   try{
    sink.publish(claim.event());
    if(markDelivered(claim,Instant.now().isBefore(now)?now:Instant.now()))ok++;else failed++;
   }catch(Waiting e){
    failed++;markFailed(claim,now,"TARGET_WAITING",false);
   }catch(Exception e){
    failed++;if(markFailed(claim,now,"SINK_ERROR"))dead++;
   }
  }
  return new RunResult(ok,failed,dead);
 }
}
