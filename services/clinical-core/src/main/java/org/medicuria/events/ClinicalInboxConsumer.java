package org.medicuria.events;

import java.sql.*;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Idempotent inbox consumption on PostgreSQL: the processed marker and the handler's effects commit in ONE transaction (exactly-once effect on top of
 * the dispatcher's at-least-once delivery). The connection must already be bound to the consuming facility's scope (ScopedDbTransaction); a replay of
 * an already processed event returns DUPLICATE and runs nothing, a failing handler rolls the marker back so the event can be retried.
 */
public final class ClinicalInboxConsumer {
 public enum Outcome { PROCESSED, DUPLICATE }
 @FunctionalInterface public interface Handler { void handle(Connection c) throws SQLException; }
 @FunctionalInterface public interface Connections { Connection open() throws SQLException; }
 private static final Pattern CONSUMER=Pattern.compile("^[a-z][a-z0-9._-]{2,99}$");
 private final Connections connections;
 public ClinicalInboxConsumer(Connections connections){this.connections=Objects.requireNonNull(connections);}

 /** Runs the handler once for each event and consumer. The marker is written first: a parallel copy of the same event waits on it and is then a DUPLICATE. */
 public Outcome process(UUID tenant,UUID facility,String consumerId,UUID eventId,Instant now,Handler handler){
  if(tenant==null||facility==null||eventId==null||now==null||handler==null||consumerId==null||!CONSUMER.matcher(consumerId).matches())throw new IllegalArgumentException("inbox input");
  try(Connection c=connections.open()){
   if(c.getAutoCommit()||c.isReadOnly())throw new IllegalStateException("explicit writable transaction required");
   try{
    int inserted;
    try(PreparedStatement s=c.prepareStatement("INSERT INTO clinical_inbox (tenant_id,facility_id,consumer_id,event_id,received_at) VALUES (?,?,?,?,?) ON CONFLICT DO NOTHING")){
     s.setQueryTimeout(10);s.setObject(1,tenant);s.setObject(2,facility);s.setString(3,consumerId);s.setObject(4,eventId);s.setTimestamp(5,Timestamp.from(now));
     inserted=s.executeUpdate();
    }
    if(inserted==0){
     // the conflicting insert already waited for any in-flight transaction of the same event: it committed, so this is a replay
     c.rollback();return Outcome.DUPLICATE;
    }
    handler.handle(c);
    try(PreparedStatement u=c.prepareStatement("UPDATE clinical_inbox SET processed_at=? WHERE tenant_id=? AND facility_id=? AND consumer_id=? AND event_id=? AND processed_at IS NULL")){
     u.setQueryTimeout(10);u.setTimestamp(1,Timestamp.from(now));u.setObject(2,tenant);u.setObject(3,facility);u.setString(4,consumerId);u.setObject(5,eventId);
     if(u.executeUpdate()!=1)throw new SQLException("inbox marker lost");
    }
    c.commit();return Outcome.PROCESSED;
   }catch(SQLException|RuntimeException e){try{c.rollback();}catch(SQLException ignored){}throw e;}
  }catch(SQLException e){throw new IllegalStateException("inbox_unavailable",e);}
 }
}
