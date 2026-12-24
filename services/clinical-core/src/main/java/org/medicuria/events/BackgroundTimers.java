package org.medicuria.events;

import java.time.*;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

/**
 * When the timed work of this process last ran for each hospital: escalation of critical laboratory values, of critical imaging findings and of critical
 * nursing tasks, and the reading of theatre's changes for the wards. A round that fails is only logged; without this a timer that fails every time looks the same as one with nothing to do. In memory:
 * after a restart a timer has one full delay to show itself.
 */
public final class BackgroundTimers{
 public static final String LAB="LAB_CRITICAL",IMAGING="IMAGING_CRITICAL",NURSING="NURSING_TASKS",THEATRE="THEATRE_CHANGES";
 record State(String kind,Duration period,Instant since,Instant last){
  /** Late: no good round for the set time after the one that was due. */
  boolean late(Instant now,Duration late){return (last==null?since:last).plus(period).plus(late).isBefore(now);}
 }
 private record Key(String kind,UUID facility){}
 private static final Map<Key,State> TIMERS=new ConcurrentHashMap<>();
 private BackgroundTimers(){}
 /** The timer starts, or waits while another copy of the service does the work: its time counts from now. */
 public static void waiting(String kind,Duration period,UUID facility){waiting(kind,period,facility,Instant.now());}
 static void waiting(String kind,Duration period,UUID facility,Instant now){TIMERS.put(new Key(kind,facility),new State(kind,period,now,null));}
 /** A round for this hospital ended well. */
 public static void done(String kind,UUID facility){done(kind,facility,Instant.now());}
 static void done(String kind,UUID facility,Instant now){TIMERS.computeIfPresent(new Key(kind,facility),(k,s)->new State(kind,s.period(),s.since(),now));}
 /** The timers of one hospital. */
 static List<State> of(UUID facility){
  return TIMERS.entrySet().stream().filter(e->e.getKey().facility().equals(facility)).map(Map.Entry::getValue).sorted(Comparator.comparing(State::kind)).toList();
 }
 /** Per hospital, how many timers are late. */
 static Map<UUID,Long> late(Instant now,Duration late){
  Map<UUID,Long> out=new TreeMap<>();
  TIMERS.forEach((k,s)->{if(s.late(now,late))out.merge(k.facility(),1L,Long::sum);});
  return out;
 }
 static void clear(){TIMERS.clear();}
}
