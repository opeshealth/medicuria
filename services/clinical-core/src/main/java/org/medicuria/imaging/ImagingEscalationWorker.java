package org.medicuria.imaging;

import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Consumer;
import java.util.function.Function;
import org.medicuria.events.BackgroundTimers;
import org.medicuria.security.TrustedAccessContext;

/**
 * M12 overdue critical findings, on a schedule. Before this, a finding nobody acknowledged was escalated only when somebody opened a list of critical
 * findings. The worker records the same escalation ({@link ImagingJdbc#escalateOverdue}) every minute; it never closes an alert, and the hand-over to
 * the messages stays with {@link ImagingAlertRelay}. The same round tells the doctor who asked about a scan without a report ({@link ImagingJdbc#tellUnreported}). It acts as a service identity: MEDICURIA_M12_CRITICAL_SWEEP_ACTOR_ID for the facilities in
 * MEDICURIA_M12_CRITICAL_SWEEP_FACILITIES, or, when these are not set, the identity and facilities of the laboratory's critical sweep
 * (MEDICURIA_M11_CRITICAL_SWEEP_*), which does the same work for laboratory values. The time a doctor has to answer is the hospital's imaging setting.
 */
public final class ImagingEscalationWorker {
 static final String CAPABILITY="imaging:critical_sweep";
 public static final String ACTOR="MEDICURIA_M12_CRITICAL_SWEEP_ACTOR_ID",FACILITIES="MEDICURIA_M12_CRITICAL_SWEEP_FACILITIES";
 static final String LAB_ACTOR="MEDICURIA_M11_CRITICAL_SWEEP_ACTOR_ID",LAB_FACILITIES="MEDICURIA_M11_CRITICAL_SWEEP_FACILITIES";
 public static final Duration PERIOD=Duration.ofMinutes(1);
 private final List<TrustedAccessContext> identities;private final Consumer<TrustedAccessContext> sweep;private final ImagingModuleGate gate;
 private ImagingEscalationWorker(UUID tenant,UUID actor,List<UUID> facilities,ImagingModuleGate gate,Consumer<TrustedAccessContext> sweep){
  if(facilities.isEmpty()||facilities.size()>64||new HashSet<>(facilities).size()!=facilities.size())throw new IllegalArgumentException("facilities");
  List<TrustedAccessContext> out=new ArrayList<>();
  for(UUID f:facilities)out.add(new TrustedAccessContext(tenant,f,actor,Set.of(CAPABILITY),Set.of()));
  identities=List.copyOf(out);this.gate=Objects.requireNonNull(gate);this.sweep=Objects.requireNonNull(sweep);
 }
 /** Null, with a warning, when no usable service identity and facilities are configured: escalation then waits until somebody opens the list. */
 public static ImagingEscalationWorker configured(Function<String,String> env,UUID tenant,ImagingModuleGate gate,Consumer<TrustedAccessContext> sweep,List<String> warnings){
  boolean own=!blank(env.apply(ACTOR));
  String actor=env.apply(own?ACTOR:LAB_ACTOR),facilities=blank(env.apply(FACILITIES))?env.apply(LAB_FACILITIES):env.apply(FACILITIES);
  try{
   List<UUID> ids=new ArrayList<>();for(String f:facilities.split(",",-1))ids.add(UUID.fromString(f.strip()));
   return new ImagingEscalationWorker(tenant,UUID.fromString(actor.strip()),ids,gate,sweep);
  }catch(RuntimeException e){
   warnings.add(ACTOR+" and "+FACILITIES+" are not set or not valid, and the laboratory sweep has none either: an overdue critical imaging finding is escalated only when somebody opens the list of critical findings.");
   return null;
  }
 }
 private static boolean blank(String s){return s==null||s.isBlank();}
 /** One round over every facility. A facility that fails does not stop the others. Returns the rounds that ran; none while the module is off. */
 public int runOnce(){
  if(!gate.open()){waiting();return 0;}
  int ran=0;
  for(TrustedAccessContext a:identities){
   try{sweep.accept(a);ran++;BackgroundTimers.done(BackgroundTimers.IMAGING,a.facilityId());}
   catch(RuntimeException e){System.getLogger(ImagingEscalationWorker.class.getName()).log(System.Logger.Level.WARNING,"M12 critical-finding escalation failed for one facility; it is tried again on the next round");}
  }
  return ran;
 }
 /** While the module is off, or another copy does the work, the time of this timer has not begun. */
 private void waiting(){for(var a:identities)BackgroundTimers.waiting(BackgroundTimers.IMAGING,PERIOD,a.facilityId());}
 /** Daemon loop; closing the result stops it. */
 public AutoCloseable start(){
  long ms=PERIOD.toMillis();waiting();
  var pool=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m12-critical-escalation");t.setDaemon(true);return t;});
  pool.scheduleWithFixedDelay(()->{if(org.medicuria.events.BackgroundWorkGate.active())runOnce();else waiting();},ms,ms,TimeUnit.MILLISECONDS);
  return pool::shutdownNow;
 }
}
