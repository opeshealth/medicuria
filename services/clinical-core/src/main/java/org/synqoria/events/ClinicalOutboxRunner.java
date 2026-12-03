package org.synqoria.events;

import java.time.Clock;
import java.time.Duration;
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
 public ClinicalOutboxRunner(ClinicalOutboxDispatcher dispatcher,Set<String> aggregateTypes,ClinicalOutboxDispatcher.Sink sink,Clock clock){this(dispatcher,aggregateTypes,null,sink,clock);}
 /** {@code orderKey}: the payload field whose events go out in revision order, or null. */
 public ClinicalOutboxRunner(ClinicalOutboxDispatcher dispatcher,Set<String> aggregateTypes,String orderKey,ClinicalOutboxDispatcher.Sink sink,Clock clock){
  this.orderKey=orderKey;
  this.dispatcher=Objects.requireNonNull(dispatcher);this.aggregateTypes=Set.copyOf(aggregateTypes);this.sink=Objects.requireNonNull(sink);this.clock=Objects.requireNonNull(clock);
  if(this.aggregateTypes.isEmpty())throw new IllegalArgumentException("aggregate types");
 }
 public ClinicalOutboxDispatcher.RunResult runOnce(){return dispatcher.runOnce(worker,clock.instant(),BATCH,LEASE_SECONDS,aggregateTypes,orderKey,sink);}
 /** Starts a daemon loop; a failed round is logged and retried on the next tick. Closing the result stops it. */
 public AutoCloseable start(Duration period){
  var pool=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"clinical-outbox");t.setDaemon(true);return t;});
  pool.scheduleWithFixedDelay(()->{
   try{runOnce();}
   catch(RuntimeException e){System.getLogger("org.synqoria.events").log(System.Logger.Level.ERROR,"Clinical outbox round failed; it is retried on the next tick");}
  },period.toMillis(),period.toMillis(),TimeUnit.MILLISECONDS);
  return pool::shutdownNow;
 }
}
