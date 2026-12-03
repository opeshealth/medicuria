package org.medicuria.events;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/**
 * Runs ClinicalOutboxDispatcher on a schedule. It claims only aggregate types with a wired consumer: an event nobody can consume stays pending in the outbox,
 * rather than being marked delivered without a consumer or burning its retries into the dead letter.
 */
public final class ClinicalOutboxRunner {
 private static final int BATCH=50,LEASE_SECONDS=60;
 private final ClinicalOutboxDispatcher dispatcher;private final Set<String> aggregateTypes;private final ClinicalOutboxDispatcher.Sink sink;private final Clock clock;
 private final String orderKey;
 private final UUID worker=UUID.randomUUID();
 /** A loop without a completed round for this long no longer counts as running. */
 public static final Duration STALL=Duration.ofSeconds(60);
 public enum State {NOT_RUNNING,STALLED,RUNNING}
 private volatile Instant startedAt,lastRoundAt;private volatile ClinicalOutboxDispatcher.Backlog backlog;
 public ClinicalOutboxRunner(ClinicalOutboxDispatcher dispatcher,Set<String> aggregateTypes,ClinicalOutboxDispatcher.Sink sink,Clock clock){this(dispatcher,aggregateTypes,null,sink,clock);}
 /** {@code orderKey}: the payload field whose events go out in revision order, or null. */
 public ClinicalOutboxRunner(ClinicalOutboxDispatcher dispatcher,Set<String> aggregateTypes,String orderKey,ClinicalOutboxDispatcher.Sink sink,Clock clock){
  this.orderKey=orderKey;
  this.dispatcher=Objects.requireNonNull(dispatcher);this.aggregateTypes=Set.copyOf(aggregateTypes);this.sink=Objects.requireNonNull(sink);this.clock=Objects.requireNonNull(clock);
  if(this.aggregateTypes.isEmpty())throw new IllegalArgumentException("aggregate types");
 }
 public ClinicalOutboxDispatcher.RunResult runOnce(){
  var result=dispatcher.runOnce(worker,clock.instant(),BATCH,LEASE_SECONDS,aggregateTypes,orderKey,sink);
  backlog=dispatcher.backlog(aggregateTypes);lastRoundAt=clock.instant();
  return result;
 }
 /** State of the loop in this process. A round that cannot reach the database does not complete, so an outage shows as STALLED. */
 public State state(){
  Instant started=startedAt,last=lastRoundAt;
  if(started==null)return State.NOT_RUNNING;
  Instant seen=last==null||last.isBefore(started)?started:last;
  return seen.plus(STALL).isBefore(clock.instant())?State.STALLED:State.RUNNING;
 }
 public Instant lastRoundAt(){return lastRoundAt;}
 /** What was still undelivered when the last round completed, or null before the first one. */
 public ClinicalOutboxDispatcher.Backlog backlog(){return backlog;}
 /** Starts a daemon loop; a failed round is logged and retried on the next tick. Closing the result stops it. */
 public AutoCloseable start(Duration period){
  var pool=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"clinical-outbox");t.setDaemon(true);return t;});
  startedAt=clock.instant();
  pool.scheduleWithFixedDelay(()->{
   try{runOnce();}
   catch(RuntimeException e){System.getLogger("org.medicuria.events").log(System.Logger.Level.ERROR,"Clinical outbox round failed; it is retried on the next tick");}
  },period.toMillis(),period.toMillis(),TimeUnit.MILLISECONDS);
  return ()->{startedAt=null;pool.shutdownNow();};
 }
}
