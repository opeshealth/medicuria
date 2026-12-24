package org.medicuria.facility;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import javax.sql.DataSource;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.security.TrustedAccessContext;

/**
 * Starts the delivery of bed events to the bed board's own table. Both start-up classes use it. This table is the only receiver inside the process, so
 * only bed events are claimed here; the events of other modules have their own relays.
 */
public final class BedProjectionOutbox {
 private static final UUID CONSUMER=UUID.nameUUIDFromBytes("medicuria.system.bed-projection-consumer".getBytes(StandardCharsets.UTF_8));
 private BedProjectionOutbox(){}

 /** Transactions for the dedicated dispatcher role. */
 public static ClinicalOutboxDispatcher.Connections connections(DataSource dispatcher){
  Objects.requireNonNull(dispatcher);
  return ()->{Connection c=dispatcher.getConnection();try{c.setAutoCommit(false);return c;}catch(SQLException|RuntimeException e){try{c.close();}catch(SQLException ignored){/* the original failure is the one to report */}throw e;}};
 }
 public static ClinicalOutboxRunner runner(DataSource clinical,ClinicalOutboxDispatcher.Connections dispatcher,Clock clock){
  Objects.requireNonNull(clinical);Objects.requireNonNull(clock);
  var outbox=new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(10));
  ClinicalOutboxDispatcher.Sink sink=e->{
   var actor=new TrustedAccessContext(e.tenantId(),e.facilityId(),CONSUMER,Set.of("events:project"),Set.of());
   new BedStateProjectionConsumer(()->{
    Connection c=clinical.getConnection();
    try{c.setAutoCommit(false);ScopedDbTransaction.bind(c,actor);return c;}
    catch(SQLException|RuntimeException failure){try{c.close();}catch(SQLException ignored){/* the original failure is the one to report */}throw failure;}
   }).consume(e.tenantId(),e.facilityId(),e.eventId(),e.aggregateType(),e.aggregateId(),e.aggregateRevision(),e.eventType(),clock.instant());
  };
  return new ClinicalOutboxRunner(outbox,Set.of("bed"),sink,clock);
 }
}
