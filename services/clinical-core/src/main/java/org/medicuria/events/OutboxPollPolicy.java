package org.medicuria.events;

import java.time.Duration;
import java.util.Objects;
import java.util.function.Function;

/**
 * How often an outbox relay looks for work. After a round that finds nothing, the wait doubles from {@code idleMin} up to {@code idleMax}; any delivered,
 * failed or dead-lettered event, or a wake-up from the inserting transaction (V1143 NOTIFY), brings it straight back to {@code idleMin}. The undelivered
 * backlog shown on the status pages is recounted after a round that did work or was woken, and otherwise at most every {@code backlogRefresh}.
 * Installation settings read from the process environment (software timing, the same on every facility of the process):
 * MEDICURIA_OUTBOX_POLL_MIN_MS (default 5000, 500..60000), MEDICURIA_OUTBOX_POLL_MAX_MS (default 30000, idleMin..45000, kept under the 60-second stall
 * limit so an idle loop never reads as stalled), MEDICURIA_OUTBOX_BACKLOG_REFRESH_MS (default 60000, 5000..600000). A malformed value keeps the default.
 * Basis: the transactional-outbox polling publisher pattern with exponential idle back-off and LISTEN/NOTIFY wake-up.
 */
public record OutboxPollPolicy(Duration idleMin,Duration idleMax,Duration backlogRefresh){
 public static final String MIN_MS="MEDICURIA_OUTBOX_POLL_MIN_MS",MAX_MS="MEDICURIA_OUTBOX_POLL_MAX_MS",BACKLOG_MS="MEDICURIA_OUTBOX_BACKLOG_REFRESH_MS";
 static final long DEFAULT_MIN_MS=5_000,DEFAULT_MAX_MS=30_000,DEFAULT_BACKLOG_MS=60_000;
 static final long FLOOR_MIN_MS=500,CEILING_MIN_MS=60_000,CEILING_MAX_MS=45_000,FLOOR_BACKLOG_MS=5_000,CEILING_BACKLOG_MS=600_000;
 public OutboxPollPolicy{
  Objects.requireNonNull(idleMin);Objects.requireNonNull(idleMax);Objects.requireNonNull(backlogRefresh);
  if(idleMin.isNegative()||idleMin.isZero()||idleMax.compareTo(idleMin)<0||backlogRefresh.isNegative()||backlogRefresh.isZero())throw new IllegalArgumentException("outbox poll policy");
 }
 /** A fixed period with no idle back-off: the behaviour before V1143. */
 public static OutboxPollPolicy fixed(Duration period){return new OutboxPollPolicy(period,period,period);}
 /** The installation settings, starting from {@code period} as the busy interval when MEDICURIA_OUTBOX_POLL_MIN_MS is not set. */
 public static OutboxPollPolicy configured(Function<String,String> env,Duration period){
  long min=read(env,MIN_MS,period==null?DEFAULT_MIN_MS:period.toMillis(),FLOOR_MIN_MS,CEILING_MIN_MS);
  long max=Math.max(min,read(env,MAX_MS,DEFAULT_MAX_MS,FLOOR_MIN_MS,CEILING_MAX_MS));
  long backlog=read(env,BACKLOG_MS,DEFAULT_BACKLOG_MS,FLOOR_BACKLOG_MS,CEILING_BACKLOG_MS);
  return new OutboxPollPolicy(Duration.ofMillis(min),Duration.ofMillis(max),Duration.ofMillis(backlog));
 }
 private static long read(Function<String,String> env,String key,long fallback,long floor,long ceiling){
  String v=env==null?null:env.apply(key);
  long chosen=fallback;
  if(v!=null&&!v.isBlank()){try{chosen=Long.parseLong(v.trim());}catch(NumberFormatException e){chosen=fallback;}}
  return Math.clamp(chosen,floor,ceiling);
 }
 /** The next idle wait: double the last one, capped at {@code idleMax}. */
 Duration next(Duration last){
  Duration doubled=last.multipliedBy(2);
  return doubled.compareTo(idleMax)>0?idleMax:doubled;
 }
}
