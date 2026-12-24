package org.medicuria.nursing;

import java.time.Clock;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Function;
import org.medicuria.security.TrustedAccessContext;

/**
 * Runs the M10 task reminder sweep ({@link NursingTaskReminders#remindDue}) on a fixed delay as the approved M10 service identity
 * (MEDICURIA_M10_REMINDER_SWEEP_ACTOR_ID, holding nursing_task:remind only) for the listed facilities (MEDICURIA_M10_REMINDER_SWEEP_FACILITIES),
 * every MEDICURIA_M10_REMINDER_SWEEP_SECONDS (30-900). Same shape as the M11 critical-result sweep. Without the settings it does not start and a
 * warning says reminders are sent only when someone runs the sweep (POST /tasks/reminder-sweep).
 */
public final class NursingReminderSweepWorker {
 public static final String ACTOR="MEDICURIA_M10_REMINDER_SWEEP_ACTOR_ID",FACILITIES="MEDICURIA_M10_REMINDER_SWEEP_FACILITIES",SECONDS="MEDICURIA_M10_REMINDER_SWEEP_SECONDS";
 static final int MIN_SECONDS=30,MAX_SECONDS=900,BATCH=200;
 private static final System.Logger LOG=System.getLogger(NursingReminderSweepWorker.class.getName());
 private final List<TrustedAccessContext> identities;private final Function<TrustedAccessContext,List<UUID>> sweep;

 NursingReminderSweepWorker(UUID tenant,UUID actor,List<UUID> facilities,Function<TrustedAccessContext,List<UUID>> sweep){
  if(facilities.isEmpty()||facilities.size()>64||new HashSet<>(facilities).size()!=facilities.size())throw new IllegalArgumentException("facilities");
  List<TrustedAccessContext> out=new ArrayList<>();
  for(UUID f:facilities)out.add(new TrustedAccessContext(tenant,f,actor,Set.of(NursingTaskReminders.SWEEP),Set.of()));
  identities=List.copyOf(out);this.sweep=Objects.requireNonNull(sweep);
 }
 /** The worker, or null with a warning when the settings are missing or wrong. Bad settings never stop the service from starting. */
 public static NursingReminderSweepWorker configured(Function<String,String> env,UUID tenant,NursingHttpHandler.ScopedConnections connections,NursingModuleGate gate,Clock clock,List<String> warnings){
  String actor=env.apply(ACTOR),facilities=env.apply(FACILITIES);
  if(blank(actor)&&blank(facilities)){warnings.add(ACTOR+" and "+FACILITIES+" are not set: task reminders are sent only when someone runs the reminder sweep.");return null;}
  if(period(env)==null){warnings.add(SECONDS+" is not a whole number of seconds between "+MIN_SECONDS+" and "+MAX_SECONDS+": task reminders are sent only when someone runs the reminder sweep.");return null;}
  try{
   List<UUID> ids=new ArrayList<>();for(String f:facilities.split(",",-1))ids.add(UUID.fromString(f.strip()));
   Objects.requireNonNull(connections);Objects.requireNonNull(gate);Objects.requireNonNull(clock);
   return new NursingReminderSweepWorker(tenant,UUID.fromString(actor.strip()),ids,a->gate.authorizationRef().map(ref->new NursingTaskReminders(connections.forActor(a)::open,ref).remindDue(a,BATCH,clock.instant())).orElse(null));
  }catch(RuntimeException e){warnings.add(ACTOR+" and "+FACILITIES+" must both be set and valid: task reminders are sent only when someone runs the reminder sweep.");return null;}
 }
 private static boolean blank(String s){return s==null||s.isBlank();}
 /** The interval, or null when it is missing or outside the allowed range. */
 public static Duration period(Function<String,String> env){
  String v=env.apply(SECONDS);
  if(v==null||!v.strip().matches("[0-9]{1,4}"))return null;
  int n=Integer.parseInt(v.strip());
  return n<MIN_SECONDS||n>MAX_SECONDS?null:Duration.ofSeconds(n);
 }
 /** One round over every facility; one failing facility does not stop the others. Returns the rounds that ran. */
 public int runOnce(){
  int ran=0;
  for(TrustedAccessContext a:identities){
   try{if(sweep.apply(a)!=null)ran++;}
   catch(RuntimeException e){LOG.log(System.Logger.Level.WARNING,"M10 task reminder sweep failed for one facility; it is tried again on the next round");}
  }
  return ran;
 }
 /** Starts the sweep on its own daemon thread. Closing the result stops it. */
 public AutoCloseable start(Duration period){
  long ms=Objects.requireNonNull(period,"period").toMillis();
  var pool=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"m10-reminder-sweep");t.setDaemon(true);return t;});
  // Two copies of the service may run; only the active one does background work.
  pool.scheduleWithFixedDelay(()->{if(org.medicuria.events.BackgroundWorkGate.active())runOnce();},ms,ms,TimeUnit.MILLISECONDS);
  return pool::shutdownNow;
 }
 List<TrustedAccessContext> identities(){return identities;}
}
