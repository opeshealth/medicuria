package org.medicuria.nutrition;

import java.sql.*;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Durable, fenced relay for the M26 transactional outbox (V002). Several instances may run: rows are claimed with FOR UPDATE SKIP LOCKED,
 * each claim carries a lease and a monotonically increasing fence, and only the holder of the current fence can acknowledge, so a slow or
 * crashed worker can never mark an event published after another worker took over. Failures back off exponentially and are dead-lettered
 * after a bounded number of attempts (never faked as published). Delivery is at-least-once: consumers must be idempotent.
 * Connects as medicuria_nutrition_dispatcher (changes dispatch state only). The sink (broker / M37 / HTTP) is supplied by the deployment.
 */
public final class NutritionOutboxDispatcher {
 @FunctionalInterface public interface Connections { Connection open() throws SQLException; }
 @FunctionalInterface public interface Sink { void publish(Event event) throws Exception; }
 public record Event(UUID eventId,UUID cellId,UUID facilityId,String eventType,UUID aggregateId,String payload,int attempt){}
 public record Claim(Event event,UUID worker,long fence,Instant leaseUntil){}
 public record RunResult(int delivered,int failed,int deadLettered){}
 private static final Pattern ERROR_CLASS=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private final Connections connections;private final int maxAttempts;private final Duration baseBackoff,maxBackoff;
 public NutritionOutboxDispatcher(Connections connections,int maxAttempts,Duration baseBackoff,Duration maxBackoff){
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
  * Takes the events due for sending, for a limited time. Rows held by another worker are skipped, and the fence number stops a worker that comes back
  * late from changing a row someone else now holds.
  */
 public List<Claim> claim(UUID worker,Instant now,int limit,int leaseSeconds){
  if(worker==null||now==null||limit<1||limit>100||leaseSeconds<1||leaseSeconds>300)throw new IllegalArgumentException("claim policy");
  Instant until=now.plusSeconds(leaseSeconds);
  return tx(c->{
   List<Claim> out=new ArrayList<>();
   try(PreparedStatement s=c.prepareStatement("SELECT event_id,cell_id,facility_id,event_type,aggregate_id,payload::text,attempts,fence "+
     "FROM medicuria_nutrition.outbox WHERE published_at IS NULL AND dead_lettered_at IS NULL AND (lease_until IS NULL OR lease_until<=?) "+
     "AND (next_attempt_at IS NULL OR next_attempt_at<=?) ORDER BY created_at,event_id LIMIT ? FOR UPDATE SKIP LOCKED")){
    s.setQueryTimeout(10);s.setTimestamp(1,ts(now));s.setTimestamp(2,ts(now));s.setInt(3,limit);
    try(ResultSet r=s.executeQuery()){
     while(r.next()){
      int attempt=r.getInt(7)+1;long fence=r.getLong(8)+1;
      out.add(new Claim(new Event(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),r.getObject(5,UUID.class),r.getString(6),attempt),worker,fence,until));
     }
    }
   }
   for(Claim cl:out){
    try(PreparedStatement u=c.prepareStatement("UPDATE medicuria_nutrition.outbox SET lease_owner=?,lease_until=?,fence=?,attempts=? WHERE event_id=?")){
     u.setQueryTimeout(10);u.setObject(1,worker);u.setTimestamp(2,ts(until));u.setLong(3,cl.fence());u.setInt(4,cl.event().attempt());u.setObject(5,cl.event().eventId());u.executeUpdate();
    }
   }
   return out;
  });
 }

 /** False when the lease expired or another worker holds a newer fence (the late worker must not acknowledge). */
 public boolean markPublished(Claim claim,Instant now){
  return tx(c->{
   try(PreparedStatement u=c.prepareStatement("UPDATE medicuria_nutrition.outbox SET published_at=?,lease_owner=NULL,lease_until=NULL,next_attempt_at=NULL,last_error_class=NULL "+
     "WHERE event_id=? AND lease_owner=? AND fence=? AND lease_until>? AND published_at IS NULL AND dead_lettered_at IS NULL")){
    u.setQueryTimeout(10);u.setTimestamp(1,ts(now));u.setObject(2,claim.event().eventId());u.setObject(3,claim.worker());u.setLong(4,claim.fence());u.setTimestamp(5,ts(now));
    return u.executeUpdate()==1;
   }
  });
 }

 /** Records a failed attempt (backoff, or dead-letter when the budget is spent). Returns true when dead-lettered. Fenced like publication. */
 public boolean markFailed(Claim claim,Instant now,String errorClass){
  String klass=errorClass!=null&&ERROR_CLASS.matcher(errorClass).matches()?errorClass:"SINK_ERROR";
  boolean dead=claim.event().attempt()>=maxAttempts;
  long factor=1L<<Math.min(20,Math.max(0,claim.event().attempt()-1));
  Duration backoff=baseBackoff.multipliedBy(factor);if(backoff.compareTo(maxBackoff)>0)backoff=maxBackoff;
  Instant next=now.plus(backoff);
  return tx(c->{
   try(PreparedStatement u=c.prepareStatement("UPDATE medicuria_nutrition.outbox SET lease_owner=NULL,lease_until=NULL,last_error_class=?,next_attempt_at=?,dead_lettered_at=? "+
     "WHERE event_id=? AND lease_owner=? AND fence=? AND published_at IS NULL AND dead_lettered_at IS NULL")){
    u.setQueryTimeout(10);u.setString(1,klass);u.setTimestamp(2,dead?null:ts(next));u.setTimestamp(3,dead?ts(now):null);
    u.setObject(4,claim.event().eventId());u.setObject(5,claim.worker());u.setLong(6,claim.fence());
    return u.executeUpdate()==1&&dead;
   }
  });
 }

 public RunResult runOnce(UUID worker,Instant now,int limit,int leaseSeconds,Sink sink){
  int ok=0,failed=0,dead=0;
  for(Claim claim:claim(worker,now,limit,leaseSeconds)){
   try{
    sink.publish(claim.event());
    if(markPublished(claim,Instant.now().isBefore(now)?now:Instant.now()))ok++;else failed++;
   }catch(Exception e){
    failed++;if(markFailed(claim,now,"SINK_ERROR"))dead++;
   }
  }
  return new RunResult(ok,failed,dead);
 }
}
