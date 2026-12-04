package org.medicuria.operations;

import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.SmartLifecycle;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Delivers queued messages without a person: scheduled {@link NotificationDeliveryService#dispatchBatch} for every facility with a message that is due
 * (V212 m37_dispatch_scopes, ids only). It is the same routine the dispatch button calls, so every rule of that routine holds: channel switches, consent,
 * templates, rate limits, role routing and the retry schedule (a leased message is not due again for five minutes, and at most 20 times).
 * ON unless {@code medicuria.ops.m37-dispatch.enabled=false}. Several instances may run at once: a lease takes a message once (SKIP LOCKED).
 * Logs counts only.
 */
@Component
@ConditionalOnProperty(name="medicuria.ops.m37-dispatch.enabled",havingValue="true")
public class NotificationDispatchWorker implements SmartLifecycle {
 private static final Logger LOG=LoggerFactory.getLogger(NotificationDispatchWorker.class);
 /** Recorded as the actor of an automatic delivery; it can only deliver. */
 static final UUID DISPATCH_PRINCIPAL=new UUID(0L,0x38L);
 private static final int BATCH=25,ROUNDS=8;
 private final NotificationDeliveryService delivery;
 private final JdbcTemplate jdbc;
 private final long pollMillis;
 private ScheduledExecutorService exec;
 private volatile boolean running;
 public NotificationDispatchWorker(NotificationDeliveryService delivery,JdbcTemplate jdbc,@Value("${medicuria.ops.m37-dispatch.poll-millis:10000}") long pollMillis){
  this.delivery=delivery;this.jdbc=jdbc;this.pollMillis=Math.max(1000,pollMillis);}
 /** One pass: how many messages were handed over. A facility that fails is logged and does not stop the others. */
 int runOnce(){
  int sent=0;
  for(var a:jdbc.query("SELECT cell_id,facility_id FROM medicuria_operations.m37_dispatch_scopes()",
    (r,i)->new OperationWorkflow.Actor(DISPATCH_PRINCIPAL,r.getObject(1,UUID.class),r.getObject(2,UUID.class),Set.of("m37:deliver")))){
   try{
    // A full batch means more may be waiting; the bound keeps one busy facility from starving the others.
    for(int round=0;round<ROUNDS;round++){
     var r=delivery.dispatchBatch(a,BATCH);sent+=r.sent();
     if(r.leased()<BATCH)break;
    }
   }catch(RuntimeException e){LOG.warn("m37 automatic delivery failed for one facility: {}",e.getClass().getSimpleName());}
  }
  return sent;
 }
 @Override public synchronized void start(){
  if(running)return;
  exec=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m37-dispatch");t.setDaemon(true);return t;});
  exec.scheduleWithFixedDelay(()->{
   try{int n=runOnce();if(n>0)LOG.info("m37 automatic delivery sent={}",n);}
   catch(RuntimeException e){LOG.warn("m37 automatic delivery pass failed: {}",e.getClass().getSimpleName());}
  },pollMillis,pollMillis,TimeUnit.MILLISECONDS);
  running=true;
 }
 @Override public synchronized void stop(){
  running=false;
  if(exec!=null){exec.shutdown();try{exec.awaitTermination(5,TimeUnit.SECONDS);}catch(InterruptedException e){Thread.currentThread().interrupt();}}
 }
 @Override public boolean isRunning(){return running;}
}
