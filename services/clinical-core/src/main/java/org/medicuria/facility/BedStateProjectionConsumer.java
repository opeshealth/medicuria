package org.medicuria.facility;

import java.sql.PreparedStatement;
import java.sql.Timestamp;
import java.time.Instant;
import java.util.Set;
import java.util.UUID;
import org.medicuria.events.ClinicalInboxConsumer;

/**
 * Event-specific consumer of the bed-authority outbox events (aggregate type {@code bed}, V024/R004) on top of the generic idempotent
 * {@link ClinicalInboxConsumer}: it maintains {@code bed_state_projection} (V042). The inbox marker and the projection write commit together, a
 * redelivered event is a DUPLICATE with no effect, and an out-of-order older revision never moves the projection back (it only counts as applied).
 * Events of other aggregates or types are consumed without effect. The connection supplier must hand out connections bound to the consuming
 * facility's scope (ScopedDbTransaction); the dispatcher-to-consumer transport is the Sink seam of ClinicalOutboxDispatcher.
 */
public final class BedStateProjectionConsumer {
 public static final String CONSUMER_ID="m04.bed-state-projection";
 private static final Set<String> TYPES=Set.of("bed.assigned","bed.released","bed.out_of_service","bed.in_service");
 private final ClinicalInboxConsumer inbox;
 public BedStateProjectionConsumer(ClinicalInboxConsumer.Connections connections){this.inbox=new ClinicalInboxConsumer(connections);}

 /** Applies one bed event once. An event that arrives late counts, but never replaces the state of a newer revision. */
 public ClinicalInboxConsumer.Outcome consume(UUID tenant,UUID facility,UUID eventId,String aggregateType,UUID aggregateId,long revision,String eventType,Instant now){
  return inbox.process(tenant,facility,CONSUMER_ID,eventId,now,c->{
   if(!"bed".equals(aggregateType)||!TYPES.contains(eventType)||aggregateId==null||revision<1)return;
   try(PreparedStatement s=c.prepareStatement(
     "INSERT INTO bed_state_projection (tenant_id,facility_id,bed_id,last_event_type,last_revision,last_event_id,events_applied,updated_at) VALUES (?,?,?,?,?,?,1,?) "
    +"ON CONFLICT (tenant_id,facility_id,bed_id) DO UPDATE SET "
    +"last_event_type=CASE WHEN EXCLUDED.last_revision>bed_state_projection.last_revision THEN EXCLUDED.last_event_type ELSE bed_state_projection.last_event_type END, "
    +"last_event_id=CASE WHEN EXCLUDED.last_revision>bed_state_projection.last_revision THEN EXCLUDED.last_event_id ELSE bed_state_projection.last_event_id END, "
    +"last_revision=GREATEST(EXCLUDED.last_revision,bed_state_projection.last_revision), "
    +"events_applied=bed_state_projection.events_applied+1, updated_at=EXCLUDED.updated_at")){
    s.setQueryTimeout(10);s.setObject(1,tenant);s.setObject(2,facility);s.setObject(3,aggregateId);s.setString(4,eventType);s.setLong(5,revision);s.setObject(6,eventId);s.setTimestamp(7,Timestamp.from(now));
    s.executeUpdate();
   }
  });
 }
}
