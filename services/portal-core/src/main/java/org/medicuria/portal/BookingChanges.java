package org.medicuria.portal;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import org.medicuria.portal.Rules.*;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.context.SmartLifecycle;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;

/**
 * A booking the desk moved or cancelled reaches the patient's confirmed appointment here. Once a minute this class reads the changes of the last days from
 * scheduling's outbox (GET /api/v1/scheduling/appointments/changes) and brings each appointment that carries the booking's reference to the booking's present
 * time or to "cancelled", with its audit and outbox rows in the same transaction. An appointment that already says the same is left alone, so a change read
 * twice does nothing. The booking must belong to the same patient.
 *
 * Uses the connection of SchedulingAppointmentHistory and the installation this portal serves (MEDICURIA_PORTAL_PRIVACY_CELL_ID and _FACILITY_ID, as
 * RecordCopyRequests). Without them it does not run. A move needs the guard of V1571; before it a move is refused by the database and tried again.
 */
@Component
public class BookingChanges implements SmartLifecycle {
 private static final Logger LOG=LoggerFactory.getLogger(BookingChanges.class);
 /** The newest change of one booking, with its present time and state. */
 public record Change(UUID id,UUID booking,UUID patient,boolean cancelled,Instant startsAt,Instant changedAt){}
 /** The changes of the hospital, page by page; every doubt is an exception. */
 @FunctionalInterface public interface Source{
  List<Change> changes(UUID cell,UUID facility)throws Exception;
  Source NOT_CONNECTED=(c,f)->{throw new IllegalStateException("scheduling_not_connected");};
 }
 private static final int INTERVAL_SECONDS=60;
 /** A cancellation this fresh may be the patient's own, which this portal is still writing down. */
 private static final Duration OWN_CANCEL=Duration.ofMinutes(1);
 private final PortalStore store;private final JdbcTemplate jdbc;private final Clock clock;private final Source source;private final UUID cell,facility;
 private ScheduledExecutorService timer;

 @Autowired public BookingChanges(PortalStore store,JdbcTemplate jdbc,Clock clock,Source source){
  this(store,jdbc,clock,source,id("CELL_ID"),id("FACILITY_ID"));
 }
 BookingChanges(PortalStore store,JdbcTemplate jdbc,Clock clock,Source source,UUID cell,UUID facility){
  this.store=store;this.jdbc=jdbc;this.clock=clock;this.source=source;this.cell=cell;this.facility=facility;
 }
 private static UUID id(String key){
  String v=System.getenv("MEDICURIA_PORTAL_PRIVACY_"+key);
  return v==null||v.isBlank()?null:UUID.fromString(v.strip());
 }

 /** One round; returns how many appointments changed. One that is refused does not stop the others. */
 int runOnce()throws Exception{
  int changed=0;
  for(Change c:source.changes(cell,facility)){
   if(c.cancelled()&&c.changedAt().isAfter(clock.instant().minus(OWN_CANCEL)))continue;
   try{changed+=apply(c);}
   catch(RuntimeException e){LOG.warn("portal.booking_change not written: {}",e.getClass().getSimpleName());}
  }
  return changed;
 }
 private int apply(Change c){
  // The actor is the service itself, never a person.
  Actor service=new Actor(facility,cell,facility,Set.of());
  UUID command=UUID.nameUUIDFromBytes(("booking-change|"+c.id()).getBytes(StandardCharsets.UTF_8));
  return store.scoped(service,()->{
   var due=jdbc.queryForList("SELECT id,version FROM medicuria_portal.appointment_requests WHERE cell_id=? AND facility_id=? AND subject_ref=? "+
    "AND status='CONFIRMED' AND lower(appointment_ref)=? AND (? OR starts_at<>?) FOR UPDATE",cell,facility,c.patient(),c.booking().toString(),c.cancelled(),Timestamp.from(c.startsAt()));
   for(var r:due){
    UUID id=(UUID)r.get("id");long version=((Number)r.get("version")).longValue();
    if(c.cancelled())store.step(service,command,"appointment_requests","appointment",id,version,"BOOKING_CANCELLED","status='CANCELLED',cancelled_by=?,cancel_reason='BOOKING_CANCELLED'",facility);
    // The check-in window moves with the visit.
    else store.step(service,command,"appointment_requests","appointment",id,version,"BOOKING_MOVED",
     "checkin_opens_at=checkin_opens_at+(?::timestamptz-starts_at),checkin_closes_at=checkin_closes_at+(?::timestamptz-starts_at),starts_at=?",
     Timestamp.from(c.startsAt()),Timestamp.from(c.startsAt()),Timestamp.from(c.startsAt()));
   }
   return due.size();
  });
 }

 @Override public synchronized void start(){
  if(timer!=null)return;
  if(source==Source.NOT_CONNECTED||cell==null||facility==null){
   LOG.warn("MEDICURIA_PORTAL_SCHEDULING_* or the hospital of the portal is not configured: a booking the desk moves keeps its old date in the portal");return;
  }
  timer=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"portal-booking-changes");t.setDaemon(true);return t;});
  timer.scheduleWithFixedDelay(()->{
   try{runOnce();}catch(Exception e){LOG.warn("portal.booking_change unavailable: {}",e.getClass().getSimpleName());}
  },INTERVAL_SECONDS,INTERVAL_SECONDS,TimeUnit.SECONDS);
 }
 @Override public synchronized void stop(){if(timer!=null){timer.shutdownNow();timer=null;}}
 @Override public synchronized boolean isRunning(){return timer!=null;}
}
