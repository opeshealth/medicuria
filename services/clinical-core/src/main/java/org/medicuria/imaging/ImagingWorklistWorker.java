package org.medicuria.imaging;

import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Function;
import org.medicuria.security.TrustedAccessContext;

/**
 * M12 background retry of scanner worklist entries the server has not confirmed. Before this, a person pressed Send again after an outage (M12-S03/S04).
 * It acts as the approved M12 service identity (MEDICURIA_M12_WORKLIST_WORKER_ACTOR_ID): the worklist rows and the event ledger name that actor, as they name the
 * person who presses Send again. The identity holds imaging:schedule only and only for the listed facilities; its id must be registered and approved in M33 as a
 * service principal like any other. Each round runs the same bounded, lease-guarded sync as the button (25 entries, stops at the first server failure), so a
 * person and the worker never send one entry twice at the same time. Without both settings the worker does not start and the button remains the way.
 */
public final class ImagingWorklistWorker {
 static final String CAPABILITY="imaging:schedule";
 private final List<TrustedAccessContext> identities;private final Function<TrustedAccessContext,Map<String,Object>> sync;
 ImagingWorklistWorker(UUID tenant,UUID actor,List<UUID> facilities,Function<TrustedAccessContext,Map<String,Object>> sync){
  if(facilities.isEmpty()||facilities.size()>64||new HashSet<>(facilities).size()!=facilities.size())throw new IllegalArgumentException("facilities");
  List<TrustedAccessContext> out=new ArrayList<>();
  for(UUID f:facilities)out.add(new TrustedAccessContext(tenant,f,actor,Set.of(CAPABILITY),Set.of()));
  identities=List.copyOf(out);this.sync=Objects.requireNonNull(sync);
 }
 /** Null when the deployment did not name a service identity and facilities. A half or malformed configuration is a warning, not a guess. */
 public static ImagingWorklistWorker configured(Function<String,String> env,UUID tenant,Function<TrustedAccessContext,Map<String,Object>> sync,List<String> warnings){
  String actor=env.apply("MEDICURIA_M12_WORKLIST_WORKER_ACTOR_ID"),facilities=env.apply("MEDICURIA_M12_WORKLIST_WORKER_FACILITIES");
  if(blank(actor)&&blank(facilities))return null;
  try{
   List<UUID> ids=new ArrayList<>();for(String f:facilities.split(",",-1))ids.add(UUID.fromString(f.strip()));
   return new ImagingWorklistWorker(tenant,UUID.fromString(actor.strip()),ids,sync);
  }catch(RuntimeException e){
   warnings.add("MEDICURIA_M12_WORKLIST_WORKER_ACTOR_ID and MEDICURIA_M12_WORKLIST_WORKER_FACILITIES must both be set and valid: unconfirmed worklist entries wait for Send again.");
   return null;
  }
 }
 private static boolean blank(String s){return s==null||s.isBlank();}
 /** One round over every facility. A facility that fails does not stop the others. Returns how many entries were confirmed. */
 public int runOnce(){
  int confirmed=0;
  for(TrustedAccessContext a:identities){
   try{Object n=sync.apply(a).get("confirmed");if(n instanceof Number x)confirmed+=x.intValue();}
   catch(RuntimeException e){System.getLogger(ImagingWorklistWorker.class.getName()).log(System.Logger.Level.WARNING,"M12 worklist retry round failed for one facility; it is tried again on the next round");}
  }
  return confirmed;
 }
 /** Daemon loop; closing the result stops it. The period is bounded to 15 seconds .. 15 minutes. */
 public AutoCloseable start(Duration period){
  long ms=Math.clamp(period.toMillis(),15_000L,900_000L);
  var pool=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m12-worklist-retry");t.setDaemon(true);return t;});
  pool.scheduleWithFixedDelay(()->{if(org.medicuria.events.BackgroundWorkGate.active())runOnce();},ms,ms,TimeUnit.MILLISECONDS);
  return pool::shutdownNow;
 }
}
