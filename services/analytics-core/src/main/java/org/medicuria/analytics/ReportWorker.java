package org.medicuria.analytics;

import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;
import org.medicuria.analytics.domain.Domain.*;

/**
 * Does by itself what stood ready and was called by nobody: starts the reports whose schedule is due, makes the queued reports (those a person asked for
 * too), and removes the file of an export whose time has passed. Each piece runs in its facility under row-level security, with its audit record.
 * Several instances may run at once: a schedule and a queued report are taken with SKIP LOCKED, and an export expires once. A hospital stops a single
 * schedule on the Report schedules page. Logs counts and codes only.
 */
@Component
@ConditionalOnProperty(name="medicuria.analytics.report-worker.enabled",havingValue="true",matchIfMissing=true)
public class ReportWorker implements SmartLifecycle {
 private static final Logger LOG=LoggerFactory.getLogger(ReportWorker.class);
 /** Recorded as the person of automatic work. Nobody signs in with it. */
 static final UUID REPORT_PRINCIPAL=new UUID(0L,0x28L);
 private static final int BATCH=10;
 private final ReportService reports;
 private final long pollMillis;
 private ScheduledExecutorService exec;
 private volatile boolean running;
 public ReportWorker(ReportService reports,@Value("${medicuria.analytics.report-worker.poll-millis:60000}")long pollMillis){this.reports=reports;this.pollMillis=Math.max(1000,pollMillis);}

 /** The worker in one facility, holding only the rights of the step it is about to take. */
 private static Actor actor(ReportService.Due d,Set<String> rights){return new Actor(REPORT_PRINCIPAL,d.cell(),d.facility(),rights);}
 /** One pass. A step that fails is logged and does not stop the next one. Returns how many steps were done. */
 int runOnce(){
  int done=0;
  for(ReportService.Due d:reports.due(100)){
   // A schedule is only taken by somebody who holds the right of its report, and a report may name any right of this module. The run is only queued here;
   // whoever opens its result is asked for that right again.
   if(d.schedules())done+=step("schedules",()->reports.runDue(actor(d,Perm.ALL),UUID.randomUUID()));
   if(d.schedules()||d.runs())done+=step("reports",()->reports.processQueued(actor(d,Set.of(Perm.REPORT_RUN)),UUID.randomUUID(),BATCH));
   if(d.exports())done+=step("exports",()->reports.expireDue(actor(d,Set.of(Perm.EXPORT_APPROVE)),UUID.randomUUID()));
  }
  return done;
 }
 private static int step(String name,Supplier<Db.Reply> work){
  try{work.get();return 1;}
  catch(RuntimeException e){LOG.warn("m28 {} failed for one facility: {}",name,e instanceof Violation v?v.code():e.getClass().getSimpleName());return 0;}
 }
 @Override public synchronized void start(){
  if(running)return;
  exec=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m28-reports");t.setDaemon(true);return t;});
  exec.scheduleWithFixedDelay(()->{
   try{int n=runOnce();if(n>0)LOG.info("m28 report pass steps={}",n);}
   catch(RuntimeException e){LOG.warn("m28 report pass failed: {}",e.getClass().getSimpleName());}
  },pollMillis,pollMillis,TimeUnit.MILLISECONDS);
  running=true;
 }
 @Override public synchronized void stop(){
  running=false;
  if(exec!=null){exec.shutdown();try{exec.awaitTermination(5,TimeUnit.SECONDS);}catch(InterruptedException e){Thread.currentThread().interrupt();}}
 }
 @Override public boolean isRunning(){return running;}
}
