package org.medicuria.facility;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.Objects;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.security.TrustedAccessContext;

/**
 * Says whether the bed-state projection can be trusted, for the occupancy view (one facility) and for readiness (this process).
 * Ward occupancy itself is read from the live placement ledger, so a late projection never makes placement or any other clinical write unavailable:
 * readiness keeps answering 200 for lag and carries the state for monitoring. Only a required worker that is absent or no longer running makes readiness 503.
 */
public final class BedProjectionStatus {
 /** Older unapplied changes than this make the projection STALE; newer ones are a normal CATCHING_UP. */
 static final Duration MAX_LAG=Duration.ofSeconds(60);
 private final Clock clock;
 private volatile ClinicalOutboxRunner worker;
 public BedProjectionStatus(Clock clock){this.clock=Objects.requireNonNull(clock);}
 /** Without a worker (no dispatcher credentials) the state stays NOT_RUNNING. */
 public void worker(ClinicalOutboxRunner runner){worker=runner;}
 private ClinicalOutboxRunner.State workerState(){var w=worker;return w==null?ClinicalOutboxRunner.State.NOT_RUNNING:w.state();}
 /**
  * For readiness. Where the worker is required (the outbox connection is configured, or the installation declares it required), a worker that is absent,
  * was never started or has stalled is a failed component and this process is not ready. Lag alone (CATCHING_UP, STALE) is not a failure. Liveness never asks.
  */
 public boolean ready(boolean required){return !required||workerState()==ClinicalOutboxRunner.State.RUNNING;}
 private static String state(ClinicalOutboxRunner.State worker,long pending,Instant oldest,Instant now){
  if(worker==ClinicalOutboxRunner.State.NOT_RUNNING)return "NOT_RUNNING";
  if(worker==ClinicalOutboxRunner.State.STALLED||(oldest!=null&&oldest.plus(MAX_LAG).isBefore(now)))return "STALE";
  return pending>0?"CATCHING_UP":"CURRENT";
 }
 private static long lag(Instant oldest,Instant now){return oldest==null?0:Math.max(0,Duration.between(oldest,now).toSeconds());}

 /** Lag of the caller's facility, measured now. UNKNOWN when it cannot be measured; it never fails the occupancy read. */
 Map<String,Object> facility(TrustedAccessContext a,BedOccupancyJdbc beds){
  var w=workerState();
  Map<String,Object> m=new LinkedHashMap<>();
  try{
   var p=beds.projectionBacklog(a);Instant now=clock.instant();
   m.put("state",state(w,p.pending(),p.oldestAt(),now));m.put("worker",w.name());m.put("pendingChanges",p.pending());
   m.put("lagSeconds",lag(p.oldestAt(),now));m.put("lastAppliedAt",p.lastAppliedAt()==null?null:p.lastAppliedAt().toString());
  }catch(BedOccupancyJdbc.Refused e){
   m.put("state",w==ClinicalOutboxRunner.State.NOT_RUNNING?"NOT_RUNNING":"UNKNOWN");m.put("worker",w.name());m.put("pendingChanges",null);m.put("lagSeconds",null);m.put("lastAppliedAt",null);
  }
  return m;
 }

 /** Whole-cell figures for readiness and monitoring, from the worker's last round. They are null unless the worker is running, because old figures are not current ones. */
 public String readinessJson(){
  var runner=worker;var w=workerState();Instant now=clock.instant(),last=runner==null?null:runner.lastRoundAt();
  var b=w==ClinicalOutboxRunner.State.RUNNING?runner.backlog():null;
  String state=b==null&&w==ClinicalOutboxRunner.State.RUNNING?"UNKNOWN":state(w,b==null?0:b.pending(),b==null?null:b.oldestAt(),now);
  return "{\"state\":\""+state+"\",\"worker\":\""+w+"\",\"pendingChanges\":"+(b==null?"null":b.pending())+",\"lagSeconds\":"+(b==null?"null":lag(b.oldestAt(),now))
   +",\"lastRoundAt\":"+(last==null?"null":"\""+last+"\"")+"}";
 }
}
