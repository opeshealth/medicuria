package org.medicuria.operations.billing;

import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

/**
 * Background runner of {@link RelayService#runOnce}. OFF unless {@code medicuria.ops.m19-relay.enabled=true}. Several instances may run
 * at once: leases (SKIP LOCKED) and fences keep them from delivering the same attempt twice. Logs counts and codes only, never payloads.
 */
@Component
@ConditionalOnProperty(name="medicuria.ops.m19-relay.enabled",havingValue="true")
public class RelayWorker implements SmartLifecycle {
 private static final Logger LOG=LoggerFactory.getLogger(RelayWorker.class);
 private final RelayService relay;
 private final long pollMillis;
 private final String owner="relay-"+UUID.randomUUID();
 private ScheduledExecutorService exec;
 private volatile boolean running;
 public RelayWorker(RelayService relay,@Value("${medicuria.ops.m19-relay.poll-millis:2000}") long pollMillis){this.relay=relay;this.pollMillis=Math.max(200,pollMillis);}
 @Override public synchronized void start(){
  if(running)return;
  exec=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m19-relay");t.setDaemon(true);return t;});
  exec.scheduleWithFixedDelay(()->{
   if(!org.medicuria.operations.Issue71ModuleGateFilter.authorized("M19",System::getenv))return; // Issue #71: dark unless M19 is authorized, even with the relay property on
   try{
    RelayService.Stats s=relay.runOnce(owner);
    if(s.leased()>0||s.fannedOut()>0)LOG.info("m19 relay pass scopes={} fannedOut={} leased={} delivered={} retried={} dead={} leaseLost={}",s.scopes(),s.fannedOut(),s.leased(),s.delivered(),s.retried(),s.dead(),s.leaseLost());
   }catch(RuntimeException e){LOG.warn("m19 relay pass failed: {}",e.getClass().getSimpleName());}
  },pollMillis,pollMillis,TimeUnit.MILLISECONDS);
  running=true;
 }
 @Override public synchronized void stop(){
  running=false;
  if(exec!=null){exec.shutdown();try{exec.awaitTermination(5,TimeUnit.SECONDS);}catch(InterruptedException e){Thread.currentThread().interrupt();}}
 }
 @Override public boolean isRunning(){return running;}
}
