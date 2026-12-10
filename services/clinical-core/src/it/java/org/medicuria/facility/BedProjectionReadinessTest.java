package org.medicuria.facility;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.util.Set;
import org.junit.jupiter.api.Test;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxRunner;

/** Readiness of the clinical outbox worker (bed-state projection), without a database: the loop is started with a period it never reaches. */
class BedProjectionReadinessTest {
 private static final class Ticking extends Clock {
  Instant now=Instant.parse("2026-12-10T08:00:00Z");
  @Override public Instant instant(){return now;}
  @Override public ZoneId getZone(){return ZoneId.of("UTC");}
  @Override public Clock withZone(ZoneId z){return this;}
 }
 private final Ticking clock=new Ticking();
 private ClinicalOutboxRunner runner(){
  var dispatcher=new ClinicalOutboxDispatcher(()->{throw new SQLException("no database in this test");},5,Duration.ofSeconds(1),Duration.ofSeconds(30));
  return new ClinicalOutboxRunner(dispatcher,Set.of("bed_placement"),e->{},clock);
 }

 @Test void aRequiredWorkerThatIsAbsentIsNotReady(){
  var status=new BedProjectionStatus(clock);
  assertFalse(status.ready(true));
  assertTrue(status.readinessJson().contains("\"worker\":\"NOT_RUNNING\""),status.readinessJson());
 }
 @Test void aWorkerThatIsNotRequiredNeverFailsReadiness(){
  var status=new BedProjectionStatus(clock);
  assertTrue(status.ready(false),"an installation without the optional outbox connection stays in service");
 }
 @Test void aRequiredWorkerThatWasWiredButNeverStartedIsNotReady(){
  var status=new BedProjectionStatus(clock);status.worker(runner());
  assertFalse(status.ready(true));
 }
 @Test void aRunningWorkerIsReadyAndAStalledOneIsNot()throws Exception{
  var status=new BedProjectionStatus(clock);var runner=runner();status.worker(runner);
  try(var loop=runner.start(Duration.ofHours(1))){
   assertTrue(status.ready(true));
   clock.now=clock.now.plus(ClinicalOutboxRunner.STALL);
   assertTrue(status.ready(true),"exactly at the limit it still counts as running");
   clock.now=clock.now.plusSeconds(1);
   assertFalse(status.ready(true),"no completed round for longer than the limit: the worker has failed");
   assertTrue(status.readinessJson().contains("\"worker\":\"STALLED\""),status.readinessJson());
  }
  assertFalse(status.ready(true),"a stopped worker is not running");
 }
}
