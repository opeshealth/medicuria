package org.medicuria.events;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.HashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Semaphore;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;

/**
 * Runs ClinicalOutboxDispatcher on a schedule. It claims only aggregate types with a wired consumer: an event nobody can consume stays pending in the outbox,
 * rather than being marked delivered without a consumer or burning its retries into the dead letter.
 */
public final class ClinicalOutboxRunner {
 private static final int BATCH=50,LEASE_SECONDS=60;
 private final ClinicalOutboxDispatcher dispatcher;private final Set<String> aggregateTypes;private final ClinicalOutboxDispatcher.Sink sink;private final Clock clock;
 private final String orderKey;private final List<Set<String>> priority;private final Runnable before;private final String urgent;private final Set<String> eventTypes;
 private final UUID worker=UUID.randomUUID();
 /** A loop without a completed round for this long no longer counts as running. */
 public static final Duration STALL=Duration.ofSeconds(60);
 public enum State {NOT_RUNNING,STALLED,RUNNING}
 private volatile Instant startedAt,lastRoundAt,backlogAt;private volatile ClinicalOutboxDispatcher.Backlog backlog;
 public ClinicalOutboxRunner(ClinicalOutboxDispatcher dispatcher,Set<String> aggregateTypes,ClinicalOutboxDispatcher.Sink sink,Clock clock){this(dispatcher,aggregateTypes,null,sink,clock);}
 /** {@code orderKey}: the payload field whose events go out in revision order, or null. */
 public ClinicalOutboxRunner(ClinicalOutboxDispatcher dispatcher,Set<String> aggregateTypes,String orderKey,ClinicalOutboxDispatcher.Sink sink,Clock clock){this(dispatcher,aggregateTypes,orderKey,sink,clock,null,()->{});}
 /**
  * {@code urgent}: a type that goes first in every round and whose events do not wait for each other, or null. {@code before} runs at the start of each round.
  * A failure in it is logged and the round goes on, so it can never hold an event back.
  */
 public ClinicalOutboxRunner(ClinicalOutboxDispatcher dispatcher,Set<String> aggregateTypes,String orderKey,ClinicalOutboxDispatcher.Sink sink,Clock clock,String urgent,Runnable before){
  this(dispatcher,aggregateTypes,orderKey,sink,clock,urgent,before,null);
 }
 /** As above; {@code eventTypes}, when not null, limits the claim to those event types so the other events of the aggregate stay pending for their own consumer. */
 public ClinicalOutboxRunner(ClinicalOutboxDispatcher dispatcher,Set<String> aggregateTypes,String orderKey,ClinicalOutboxDispatcher.Sink sink,Clock clock,String urgent,Runnable before,Set<String> eventTypes){
  this.eventTypes=eventTypes==null?null:Set.copyOf(eventTypes);
  this.orderKey=orderKey;this.before=Objects.requireNonNull(before);
  this.dispatcher=Objects.requireNonNull(dispatcher);this.aggregateTypes=Set.copyOf(aggregateTypes);this.sink=Objects.requireNonNull(sink);this.clock=Objects.requireNonNull(clock);
  if(this.aggregateTypes.isEmpty())throw new IllegalArgumentException("aggregate types");
  if(urgent!=null&&!this.aggregateTypes.contains(urgent))throw new IllegalArgumentException("urgent type");
  var rest=new HashSet<>(this.aggregateTypes);rest.remove(urgent);
  priority=urgent==null?List.of(this.aggregateTypes):rest.isEmpty()?List.of(Set.of(urgent)):List.of(Set.of(urgent),Set.copyOf(rest));
  this.urgent=urgent;
 }
 /** One round; the backlog is always recounted. */
 public ClinicalOutboxDispatcher.RunResult runOnce(){return round(null);}
 /**
  * One round. The backlog count (an anti-join over the outbox) is recounted when the round did work, or when {@code backlogRefresh} is null or has
  * passed since the last count, so an idle loop does not recount it every few seconds. A pending event is always claimed: the claim never depends on it.
  */
 private ClinicalOutboxDispatcher.RunResult round(Duration backlogRefresh){
  try{before.run();}
  catch(RuntimeException e){System.getLogger("org.medicuria.events").log(System.Logger.Level.ERROR,"The step before the outbox round failed ("+e.getClass().getName()+"); the round goes on");}
  int ok=0,failed=0,dead=0;
  for(var types:priority){
   var r=dispatcher.runOnce(worker,clock.instant(),BATCH,LEASE_SECONDS,types,urgent!=null&&types.contains(urgent)?null:orderKey,eventTypes,sink);
   ok+=r.delivered();failed+=r.failed();dead+=r.deadLettered();
  }
  var result=new ClinicalOutboxDispatcher.RunResult(ok,failed,dead);
  Instant now=clock.instant(),counted=backlogAt;
  if(backlogRefresh==null||ok+failed+dead>0||backlog==null||counted==null||!counted.plus(backlogRefresh).isAfter(now)){
   backlog=dispatcher.backlog(aggregateTypes);backlogAt=now;
  }
  lastRoundAt=clock.instant();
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
 /**
  * Starts a daemon loop with {@code period} as the busy interval and the installation's idle back-off and wake-up (OutboxPollPolicy, V1143).
  * A failed round is logged and retried on the next tick. Closing the result stops it.
  */
 public AutoCloseable start(Duration period){return start(OutboxPollPolicy.configured(System::getenv,period),true);}
 /**
  * Starts a daemon loop. After a round with nothing delivered, failed or dead-lettered, the wait doubles up to {@code policy.idleMax()}; any work, or a
  * wake-up from a committed insert of one of this runner's types when {@code listen} is true, returns it to {@code policy.idleMin()} and runs at once.
  * An event that failed and waits for its retry counts as work, so retries and held events keep the busy interval.
  */
 public AutoCloseable start(OutboxPollPolicy policy,boolean listen){
  Objects.requireNonNull(policy);
  var wake=new Semaphore(0);
  AutoCloseable subscription=listen?OutboxWakeup.shared(dispatcher.connections()).subscribe(aggregateTypes,wake):()->{};
  var running=new AtomicBoolean(true);
  startedAt=clock.instant();
  Thread loop=new Thread(()->{
   Duration wait=policy.idleMin();
   while(running.get()){
    boolean woken;
    try{woken=wake.tryAcquire(wait.toMillis(),TimeUnit.MILLISECONDS);wake.drainPermits();}
    catch(InterruptedException e){return;}
    if(!running.get())return;
    // A copy that does not run background work (BackgroundWorkGate) stays healthy and idle: another copy claims the events.
    if(!BackgroundWorkGate.active()){lastRoundAt=clock.instant();wait=policy.idleMin();continue;}
    boolean worked=false;
    try{var r=round(woken?null:policy.backlogRefresh());worked=r.delivered()+r.failed()+r.deadLettered()>0;}
    catch(RuntimeException e){System.getLogger("org.medicuria.events").log(System.Logger.Level.ERROR,"Clinical outbox round failed ("+e.getClass().getName()+"); it is retried on the next tick");}
    wait=worked||woken?policy.idleMin():policy.next(wait);
   }
  },"clinical-outbox");
  AutoCloseable stop=()->{running.set(false);startedAt=null;STARTED.remove(this);loop.interrupt();try{subscription.close();}catch(Exception ignored){/* stopping */}};
  LOOPS.add(stop);STARTED.add(this);
  loop.setDaemon(true);loop.start();
  return ()->{LOOPS.remove(stop);stop.close();};
 }
 /** The runners of this process, for the administrator's list of links between services (HandoffStatus). */
 private static final Set<ClinicalOutboxRunner> STARTED=java.util.concurrent.ConcurrentHashMap.newKeySet();
 static List<ClinicalOutboxRunner> started(){return List.copyOf(STARTED);}
 Set<String> aggregateTypes(){return aggregateTypes;}
 /** Null: every event type of the aggregates. */
 Set<String> eventTypes(){return eventTypes;}
 /** Every loop this process started and has not stopped. */
 private static final Set<AutoCloseable> LOOPS=java.util.concurrent.ConcurrentHashMap.newKeySet();
 /** Stops every loop of this process. Called when its web server closes, so a stopped host claims no more events. */
 public static void stopAll(){
  for(var stop:List.copyOf(LOOPS)){
   LOOPS.remove(stop);
   try{stop.close();}catch(Exception e){System.getLogger("org.medicuria.events").log(System.Logger.Level.WARNING,"An outbox loop did not stop cleanly: "+org.medicuria.http.FailureLog.words(e));}
  }
 }
}
