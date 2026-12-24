package org.medicuria.operations;

import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Fail-closed consumer contract for the M24 shift-authority feed (GET /api/v1/hr/shift-authority, permission m24:shift_authority_read).
 * The feed lists staff whose shift is in a PUBLISHED roster, is not overtime without authorization and is not on approved leave. It carries NO
 * permissions ("carriesPermissions":false) and therefore can only ever NARROW authority (a driver absent from it must not be assigned or
 * dispatched); it never grants anything. Anything unexpected is rejected: a wrong source, a feed claiming to carry permissions, a snapshot that is
 * stale or from the future, a malformed row, or too many rows. A caller that cannot obtain a valid feed must treat every driver as NOT on shift.
 * The writer that turns this feed into workforce_grants belongs to platform P03 and is intentionally not implemented here.
 */
public final class ShiftAuthorityFeed {
 public static final String SOURCE="M24_PUBLISHED_ROSTER";
 static final Duration MAX_AGE=Duration.ofMinutes(5),SKEW=Duration.ofMinutes(1);
 static final int MAX_SHIFTS=5000,MAX_BODY=2_000_000;
 public record Shift(UUID actorId,UUID shiftId,Instant startsAt,Instant endsAt){}
 private final List<Shift> shifts;
 private ShiftAuthorityFeed(List<Shift> shifts){this.shifts=List.copyOf(shifts);}
 private static WorkflowViolation bad(){return new WorkflowViolation("shift_authority_feed_invalid");}
 private static Instant instant(Object o){
  if(!(o instanceof String s)||s.length()>40)throw bad();
  try{return Instant.parse(s);}catch(RuntimeException e){throw bad();}
 }
 private static UUID uuid(Object o){
  if(!(o instanceof String s)||s.length()>40)throw bad();
  try{return UUID.fromString(s);}catch(RuntimeException e){throw bad();}
 }
 /** Parses and validates a feed body against the server clock. Throws shift_authority_feed_invalid on anything else. */
 public static ShiftAuthorityFeed parse(JsonMapper json,String body,Instant now,Duration maxAge){
  if(body==null||body.length()>MAX_BODY||maxAge==null||maxAge.isNegative())throw bad();
  Map<?,?> m;
  try{m=json.readValue(body,Map.class);}catch(RuntimeException e){throw bad();}
  if(!SOURCE.equals(m.get("source"))||!Boolean.FALSE.equals(m.get("carriesPermissions")))throw bad();
  Instant generated=instant(m.get("generatedAt"));
  if(generated.isAfter(now.plus(SKEW))||generated.isBefore(now.minus(maxAge)))throw bad();
  if(!(m.get("shifts") instanceof List<?> rows)||rows.size()>MAX_SHIFTS)throw bad();
  List<Shift> out=new ArrayList<>();
  for(Object row:rows){
   if(!(row instanceof Map<?,?> r))throw bad();
   Instant from=instant(r.get("starts_at")),to=instant(r.get("ends_at"));
   if(!to.isAfter(from))throw bad();
   out.add(new Shift(uuid(r.get("actor_id")),uuid(r.get("shift_id")),from,to));
  }
  return new ShiftAuthorityFeed(out);
 }
 /**
  * The first moment from {@code from} to {@code until} when none of these people is on shift; empty when the whole time is covered.
  * Shifts that follow each other within a minute count as one.
  */
 public Optional<Instant> firstGap(Collection<UUID> people,Instant from,Instant until){
  Instant covered=from;
  for(Shift s:shifts.stream().filter(s->people.contains(s.actorId())).sorted(Comparator.comparing(Shift::startsAt)).toList()){
   if(s.startsAt().isAfter(covered.plusSeconds(60)))break;
   if(s.endsAt().isAfter(covered))covered=s.endsAt();
  }
  return covered.isBefore(until)?Optional.of(covered):Optional.empty();
 }
 /** The shift that covers the actor at the instant, if the feed lists one. Absence means NOT authorised. */
 public Optional<Shift> coveringShift(UUID actor,Instant at){
  return shifts.stream().filter(s->s.actorId().equals(actor)&&!at.isBefore(s.startsAt())&&at.isBefore(s.endsAt())).findFirst();
 }
}
