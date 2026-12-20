package org.medicuria.events;

import java.sql.Connection;
import java.sql.SQLException;
import java.util.Locale;
import java.util.Objects;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;
import java.util.function.Function;

/**
 * Decides whether this clinical-core copy runs its background work (outbox relays, M10/M11 sweeps, M12 worklist retry), so two or more copies can
 * serve the API behind the edge without doubling that work.
 *
 * <p>MEDICURIA_CLINICAL_BACKGROUND_WORKERS:
 * <ul>
 * <li>{@code on} (default, unchanged behaviour): this copy always runs them;</li>
 * <li>{@code off}: API only; this copy never runs them (another copy must);</li>
 * <li>{@code leader}: the copy holding the PostgreSQL session advisory lock {@code medicuria.clinical-core.background} runs them. The lock is
 * taken with pg_try_advisory_lock on one dedicated connection and re-checked every MEDICURIA_CLINICAL_BACKGROUND_LEADER_CHECK_SECONDS (2-60,
 * default 5). If the leader dies its session ends, PostgreSQL frees the lock, and a standby takes over at its next check. A leader whose
 * connection fails stops working at once. The lock is released on shutdown.</li>
 * </ul>
 *
 * <p>The gate is a second line, not the guarantee: every claim already uses FOR UPDATE SKIP LOCKED with a lease and fence (outbox) or SKIP LOCKED
 * (sweeps), so a short overlap during takeover never delivers an event twice to the same claim. Unconfigured, the gate is open.
 */
public final class BackgroundWorkGate {
 public static final String SETTING="MEDICURIA_CLINICAL_BACKGROUND_WORKERS";
 public static final String CHECK_SETTING="MEDICURIA_CLINICAL_BACKGROUND_LEADER_CHECK_SECONDS";
 static final String LOCK_NAME="medicuria.clinical-core.background";
 public enum Mode {ON,OFF,LEADER}
 /** Opens the dedicated connection that holds the lock. */
 @FunctionalInterface public interface ConnectionSource {Connection open() throws SQLException;}

 private static volatile Mode mode=Mode.ON;
 private static volatile boolean leader;
 private static Connection held;
 private static ScheduledExecutorService checker;

 private BackgroundWorkGate(){}

 /** True when this copy should do a round of background work now. */
 public static boolean active(){
  return switch(mode){case ON->true;case OFF->false;case LEADER->leader;};
 }
 public static Mode mode(){return mode;}

 /** Reads the setting; an unknown value refuses start-up naming the setting. */
 public static Mode parse(String raw){
  if(raw==null||raw.isBlank())return Mode.ON;
  return switch(raw.trim().toLowerCase(Locale.ROOT)){
   case "on","true","1"->Mode.ON;
   case "off","false","0","api-only"->Mode.OFF;
   case "leader","lock"->Mode.LEADER;
   default->throw new IllegalArgumentException(SETTING+" must be on, off or leader");
  };
 }

 /** Configures the gate once per process, before any worker ticks. Calling it again replaces the earlier configuration. */
 public static synchronized void configure(Function<String,String> env,ConnectionSource connections){
  Objects.requireNonNull(env);
  stop();
  Mode m=parse(env.apply(SETTING));
  mode=m;leader=false;
  System.getLogger("org.medicuria.events").log(System.Logger.Level.INFO,"Clinical background workers: "+m.name().toLowerCase(Locale.ROOT));
  if(m!=Mode.LEADER)return;
  Objects.requireNonNull(connections);
  long seconds=checkSeconds(env.apply(CHECK_SETTING));
  checker=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"clinical-background-leader");t.setDaemon(true);return t;});
  checker.scheduleWithFixedDelay(()->check(connections),0,seconds,TimeUnit.SECONDS);
  Runtime.getRuntime().addShutdownHook(new Thread(BackgroundWorkGate::stop,"clinical-background-release"));
 }

 static long checkSeconds(String raw){
  if(raw==null||raw.isBlank())return 5;
  if(!raw.trim().matches("[0-9]{1,2}"))throw new IllegalArgumentException(CHECK_SETTING+" must be 2-60");
  long s=Long.parseLong(raw.trim());
  if(s<2||s>60)throw new IllegalArgumentException(CHECK_SETTING+" must be 2-60");
  return s;
 }

 private static synchronized void check(ConnectionSource connections){
  try{
   if(held!=null&&leader){
    // Still the leader while the session that holds the lock is alive.
    if(held.isValid(3))return;
    lose("the lock connection was lost");
   }
   if(held==null){held=connections.open();held.setAutoCommit(true);}
   try(var s=held.prepareStatement("SELECT pg_try_advisory_lock(hashtextextended(?,0))")){
    s.setString(1,LOCK_NAME);
    try(var r=s.executeQuery()){r.next();boolean got=r.getBoolean(1);
     if(got&&!leader)System.getLogger("org.medicuria.events").log(System.Logger.Level.INFO,"This clinical-core copy now runs the background workers");
     leader=got;}
   }
   if(!leader){closeHeld();}
  }catch(SQLException|RuntimeException e){
   lose("the leader check failed");
  }
 }
 private static void lose(String why){
  if(leader)System.getLogger("org.medicuria.events").log(System.Logger.Level.WARNING,"This clinical-core copy stopped running the background workers: "+why);
  leader=false;closeHeld();
 }
 private static void closeHeld(){
  Connection c=held;held=null;
  if(c!=null)try{c.close();}catch(SQLException ignored){/* closing ends the session and frees the lock */}
 }
 /** Stops checking and releases the lock (closing the session frees it). */
 public static synchronized void stop(){
  if(checker!=null){checker.shutdownNow();checker=null;}
  if(held!=null&&leader){
   try(var s=held.prepareStatement("SELECT pg_advisory_unlock(hashtextextended(?,0))")){s.setString(1,LOCK_NAME);s.execute();}
   catch(SQLException ignored){/* the close below frees it */}
  }
  leader=false;closeHeld();
 }
}
