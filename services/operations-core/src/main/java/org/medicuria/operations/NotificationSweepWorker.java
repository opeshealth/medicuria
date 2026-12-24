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
 * Scheduled {@link NotificationDeliveryService#escalateOverdue} for every facility with open messages (V194 m37_sweep_scopes, ids only).
 * OFF unless {@code medicuria.ops.m37-sweep.enabled=true}. Several instances may run at once: the sweep locks with SKIP LOCKED and raises a message once.
 * It needs only the database and makes no remote call. Logs counts and codes only.
 */
@Component
@ConditionalOnProperty(name="medicuria.ops.m37-sweep.enabled",havingValue="true")
public class NotificationSweepWorker implements SmartLifecycle {
 private static final Logger LOG=LoggerFactory.getLogger(NotificationSweepWorker.class);
 /** Recorded as the actor of an automatic escalation; it can only escalate. */
 static final UUID SWEEP_PRINCIPAL=new UUID(0L,0x37L);
 private static final int BATCH=100;
 private final NotificationDeliveryService delivery;
 private final JdbcTemplate jdbc;
 private final long pollMillis;
 private ScheduledExecutorService exec;
 private volatile boolean running;
 public NotificationSweepWorker(NotificationDeliveryService delivery,JdbcTemplate jdbc,@Value("${medicuria.ops.m37-sweep.poll-millis:60000}") long pollMillis){
  this.delivery=delivery;this.jdbc=jdbc;this.pollMillis=Math.max(1000,pollMillis);}
 /** One pass. A facility that fails is logged and does not stop the others. */
 int runOnce(){
  int raised=0;
  for(var a:jdbc.query("SELECT cell_id,facility_id FROM medicuria_operations.m37_sweep_scopes()",
    (r,i)->new OperationWorkflow.Actor(SWEEP_PRINCIPAL,r.getObject(1,UUID.class),r.getObject(2,UUID.class),Set.of("m37:escalate")))){
   try{raised+=delivery.escalateOverdue(a,BATCH);}
   catch(RuntimeException e){LOG.warn("m37 sweep failed for one facility: {}",e.getClass().getSimpleName());}
   // Once a day management hears of a time without anybody on duty (V1333); a failure here never delays the escalations above.
   try{if(delivery.warnDutyGaps(a))LOG.info("m37 duty gap reported");}
   catch(RuntimeException e){LOG.warn("m37 duty check failed for one facility: {}",e.getClass().getSimpleName());}
  }
  return raised;
 }
 @Override public synchronized void start(){
  if(running)return;
  exec=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m37-sweep");t.setDaemon(true);return t;});
  exec.scheduleWithFixedDelay(()->{
   try{int n=runOnce();if(n>0)LOG.info("m37 sweep raised={}",n);}
   catch(RuntimeException e){LOG.warn("m37 sweep pass failed: {}",e.getClass().getSimpleName());}
  },pollMillis,pollMillis,TimeUnit.MILLISECONDS);
  running=true;
 }
 @Override public synchronized void stop(){
  running=false;
  if(exec!=null){exec.shutdown();try{exec.awaitTermination(5,TimeUnit.SECONDS);}catch(InterruptedException e){Thread.currentThread().interrupt();}}
 }
 @Override public boolean isRunning(){return running;}
}
