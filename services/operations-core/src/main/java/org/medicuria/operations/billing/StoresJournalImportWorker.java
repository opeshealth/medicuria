package org.medicuria.operations.billing;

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
 * Brings the stores journals into the ledger by itself ({@link StoresJournalImportService#runAutomatic}) for every facility that has one waiting.
 * The hospital's interval is the M19 setting stores_journal_import_minutes (0 = off). Several instances may run at once: one takes the turn.
 * Logs counts and codes only.
 */
@Component
@ConditionalOnProperty(name="medicuria.ops.stores-journal-import.enabled",havingValue="true",matchIfMissing=true)
public class StoresJournalImportWorker implements SmartLifecycle {
 private static final Logger LOG=LoggerFactory.getLogger(StoresJournalImportWorker.class);
 private final StoresJournalImportService journals;
 private final long pollMillis;
 private ScheduledExecutorService exec;
 private volatile boolean running;
 public StoresJournalImportWorker(StoresJournalImportService journals,@Value("${medicuria.ops.stores-journal-import.poll-millis:60000}") long pollMillis){this.journals=journals;this.pollMillis=Math.max(1000,pollMillis);}
 /** One pass. A facility that fails is logged and does not stop the others. */
 int runOnce(){
  int imported=0;
  for(var a:journals.scopes(100)){
   try{imported+=Math.max(0,journals.runAutomatic(a));}
   catch(RuntimeException e){LOG.warn("m19 stores journal import failed for one facility: {}",e.getClass().getSimpleName());}
  }
  return imported;
 }
 @Override public synchronized void start(){
  if(running)return;
  exec=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m19-stores-journal");t.setDaemon(true);return t;});
  exec.scheduleWithFixedDelay(()->{
   if(!org.medicuria.operations.Issue71ModuleGateFilter.authorized("M19",System::getenv))return; // Issue #71: dark unless M19 is authorized
   try{int n=runOnce();if(n>0)LOG.info("m19 stores journals imported={}",n);}
   catch(RuntimeException e){LOG.warn("m19 stores journal pass failed: {}",e.getClass().getSimpleName());}
  },pollMillis,pollMillis,TimeUnit.MILLISECONDS);
  running=true;
 }
 @Override public synchronized void stop(){
  running=false;
  if(exec!=null){exec.shutdown();try{exec.awaitTermination(5,TimeUnit.SECONDS);}catch(InterruptedException e){Thread.currentThread().interrupt();}}
 }
 @Override public boolean isRunning(){return running;}
}
