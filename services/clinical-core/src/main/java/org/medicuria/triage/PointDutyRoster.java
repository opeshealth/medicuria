package org.medicuria.triage;

import java.time.*;
import java.util.*;
import java.util.function.Function;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;

/**
 * Who is on duty for the rest of today, from the published M24 roster (GET /api/v1/hr/shift-authority), for the doctor and nurse lists of a check-in
 * point (drawing 4-reception: "Only staff on duty today are listed"). Empty means there is no roster to go by (not connected, unreadable or no
 * published shift today): the caller then lists everyone, so setting up a point is never blocked by HR data. It is a list filter only: it grants
 * nothing and refuses nothing.
 */
@FunctionalInterface public interface PointDutyRoster {
 Optional<Set<UUID>> today(TrustedAccessContext actor);

 /** The same M24 service credential the nursing shift checks use; its one permission is m24:shift_authority_read. */
 String PREFIX="MEDICURIA_M10_ROSTER_";
 Set<String> PERMISSIONS=Set.of("m24:shift_authority_read");
 PointDutyRoster NONE=actor->Optional.empty();

 static PointDutyRoster configured(Map<String,String> env,UUID cell,UUID tenant,Function<TrustedAccessContext,ZoneId> zone,Clock clock){
  if(cell==null||tenant==null||env.keySet().stream().noneMatch(k->k.startsWith(PREFIX)))return NONE;
  try{return over(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),zone,clock);}
  catch(RuntimeException invalid){
   System.getLogger("m03.duty-roster").log(System.Logger.Level.WARNING,PREFIX+"* is incomplete or invalid: check-in points list all staff");
   return NONE;
  }
 }
 /** Whole minutes from now to the end of the hospital's day, inside the 1 to 1440 the M24 feed accepts. */
 static long minutesLeft(Instant now,ZoneId zone){
  Instant midnight=LocalDate.ofInstant(now,zone).plusDays(1).atStartOfDay(zone).toInstant();
  return Math.max(1,Math.min(1440,Duration.between(now,midnight).toMinutes()));
 }
 /** Reads who is on duty until midnight, hospital time. Any failure is empty, so the list is then not filtered. */
 static PointDutyRoster over(ServiceReader m24,Function<TrustedAccessContext,ZoneId> zone,Clock clock){
  return actor->{
   try{
    if(!(m24.get(actor,"/api/v1/hr/shift-authority?horizonMinutes="+minutesLeft(clock.instant(),zone.apply(actor))).orElse(null) instanceof Map<?,?> feed)
       ||!"M24_PUBLISHED_ROSTER".equals(feed.get("source"))||!(feed.get("shifts") instanceof List<?> shifts)||shifts.isEmpty())return Optional.empty();
    var on=new HashSet<UUID>();
    for(Object row:shifts)if(row instanceof Map<?,?> shift&&shift.get("actor_id") instanceof String who)on.add(UUID.fromString(who));
    return on.isEmpty()?Optional.empty():Optional.of(Set.copyOf(on));
   }catch(RuntimeException unreadable){return Optional.empty();}
  };
 }
 /**
  * The people to list. A roster counts for a profession when at least one of its members is on it today: that profession is then limited to those on
  * duty, and a profession nobody has rostered keeps everyone. The list keeps its order.
  */
 static List<ConsultationJdbc.Staff> limit(List<ConsultationJdbc.Staff> register,Set<UUID> onDuty){
  var rostered=new HashSet<String>();
  for(var s:register)if(onDuty.contains(s.staffId()))rostered.add(String.valueOf(s.role()));
  return register.stream().filter(s->onDuty.contains(s.staffId())||!rostered.contains(String.valueOf(s.role()))).toList();
 }
}
