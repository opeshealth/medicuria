package org.medicuria.nursing;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.function.Supplier;

/**
 * Shift linkage for M10 through the M24 shift-authority feed CONTRACT (GET /api/v1/hr/shift-authority, permission m24:shift_authority_read),
 * consumed exactly as the M25 operations-core ShiftAuthorityFeed does: source M24_PUBLISHED_ROSTER, "carriesPermissions":false, a generation time
 * that is neither stale nor from the future, bounded rows. The feed can only NARROW authority (an actor absent from it is not on shift); it
 * never grants anything. Fail closed: if the feed cannot be obtained or validated, {@link #covering} throws Refused("shift_authority_unavailable")
 * and the calling command is refused. M24 publishes each employee's user reference as actor_id. Distinct covering shifts leave the clinical assignment ambiguous.
 * Production reads the facility roster through M24PublishedRoster for each shift-bound command.
 */
public interface ShiftAuthority {
 record Shift(UUID actorId,UUID shiftId,Instant startsAt,Instant endsAt){}
 /** The shift covering the actor at the instant, or empty when the (valid, fresh) feed lists none. Throws Refused when the feed is unusable. */
 Optional<Shift> covering(UUID actor,Instant at);

 /** What the roster and HR say about a person now; the words are those the database keeps on a handover (V1385). */
 record Standing(String check,UUID shiftId){
  static final Standing NOT_ON_ROSTER=new Standing("NOT_ON_ROSTER",null),ROSTER_UNREADABLE=new Standing("ROSTER_UNREADABLE",null),WITHHELD=new Standing("WITHHELD",null);
 }
 /**
  * For a step that may go on without a verified shift: told apart are no shift, a roster that cannot be read, and a person whom HR has stopped
  * (suspended, left, licence run out). {@link #covering} answers the first and the last alike.
  */
 default Standing standing(UUID actor,Instant at){
  try{return covering(actor,at).map(s->new Standing("VERIFIED",s.shiftId())).orElse(Standing.NOT_ON_ROSTER);}
  catch(NursingDb.Refused r){if("shift_authority_unavailable".equals(r.code()))return Standing.ROSTER_UNREADABLE;throw r;}
 }

 /** Default wiring: no feed configured, so nobody is ever on shift and every shift-bound command is refused. */
 ShiftAuthority UNAVAILABLE=(actor,at)->{throw new NursingDb.Refused("shift_authority_unavailable");};

 final class Feed implements ShiftAuthority {
  public static final String SOURCE="M24_PUBLISHED_ROSTER";
  /** Mirrors the M25 consumer's bound; callers may choose a stricter one, never a looser one than their own risk review allows. */
  public static final Duration DEFAULT_MAX_AGE=Duration.ofMinutes(5);
  static final Duration SKEW=Duration.ofMinutes(1);
  static final int MAX_SHIFTS=5000,MAX_BODY=2_000_000;
  private final Supplier<String> body;private final Clock clock;private final Duration maxAge;
  public Feed(Supplier<String> body,Clock clock,Duration maxAge){
   this.body=Objects.requireNonNull(body);this.clock=Objects.requireNonNull(clock);
   if(maxAge==null||maxAge.isNegative()||maxAge.isZero())throw new IllegalArgumentException("maxAge");
   this.maxAge=maxAge;
  }
  private static NursingDb.Refused bad(){return new NursingDb.Refused("shift_authority_unavailable");}
  private static Instant instant(Object o){if(!(o instanceof String s)||s.length()>40)throw bad();try{return Instant.parse(s);}catch(RuntimeException e){throw bad();}}
  private static UUID uuid(Object o){if(!(o instanceof String s)||s.length()>40)throw bad();try{var id=UUID.fromString(s);if(!id.toString().equals(s))throw bad();return id;}catch(RuntimeException e){throw bad();}}
  private record Snapshot(List<Shift> published,List<Shift> withheld,Set<UUID> stopped){}
  /** Shifts of the feed. A published shift approved by the person who works it is refused. */
  private static List<Shift> rows(Object value,boolean published,Instant generated){
   if(!(value instanceof List<?> list)||list.size()>MAX_SHIFTS)throw bad();
   List<Shift> shifts=new ArrayList<>(list.size());
   for(Object row:list){
    if(!(row instanceof Map<?,?> r))throw bad();
    UUID actor=uuid(r.get("actor_id"));
    Instant from=instant(r.get("starts_at")),to=instant(r.get("ends_at"));
    if(!to.isAfter(from))throw bad();
    if(published&&(actor.equals(uuid(r.get("approved_by")))||instant(r.get("approved_at")).isAfter(generated.plus(SKEW))))throw bad();
    shifts.add(new Shift(actor,uuid(r.get("shift_id")),from,to));
   }
   return shifts;
  }
  /** The people HR has stopped, with or without a shift. An HR service of an earlier release sends no such list: its withheld shifts then name them. */
  private static Set<UUID> stopped(Map<?,?> feed){
   Object list=feed.get("notAllowedToWork");
   boolean earlier=list==null;
   if(earlier)list=feed.get("withheld");
   if(!(list instanceof List<?> people)||people.size()>MAX_SHIFTS)throw bad();
   Set<UUID> out=new HashSet<>();
   for(Object row:people){
    if(!(row instanceof Map<?,?> r))throw bad();
    if(!earlier||"STAFF_NOT_ACTIVE".equals(r.get("reason")))out.add(uuid(r.get("actor_id")));
   }
   return out;
  }
  /** Reads the feed text. An answer that is too old, from the future, too large or says it carries permissions is refused as a whole. */
  private static Snapshot snapshot(String text,Instant now,Duration maxAge){
   if(text==null||text.length()>MAX_BODY||maxAge==null||maxAge.isNegative()||maxAge.isZero())throw bad();
   Object root;
   try{root=NursingJson.parse(text.getBytes(java.nio.charset.StandardCharsets.UTF_8),MAX_BODY,MAX_SHIFTS*17+24);}catch(RuntimeException e){throw bad();}
   if(!(root instanceof Map<?,?> m)||!SOURCE.equals(m.get("source"))||!Boolean.FALSE.equals(m.get("carriesPermissions")))throw bad();
   if(!(m.get("validForSeconds") instanceof Long ttl)||ttl<1||ttl>DEFAULT_MAX_AGE.toSeconds())throw bad();
   Instant generated=instant(m.get("generatedAt"));
   if(generated.isAfter(now.plus(SKEW))||!now.isBefore(generated.plusSeconds(ttl))||!now.isBefore(generated.plus(maxAge)))throw bad();
   var published=rows(m.get("shifts"),true,generated);
   var withheld=rows(m.get("withheld"),false,generated);
   if(published.size()+withheld.size()>MAX_SHIFTS)throw bad();
   return new Snapshot(published,withheld,stopped(m));
  }
  /** Returns published shift intervals, excluding any interval contradicted by a withheld row for that actor. */
  public static List<Shift> parse(String text,Instant now,Duration maxAge){
   Snapshot snapshot=snapshot(text,now,maxAge);
   if(snapshot.withheld().isEmpty())return List.copyOf(snapshot.published());
   Map<UUID,List<Shift>> withheldByActor=new HashMap<>();
   for(var shift:snapshot.withheld())withheldByActor.computeIfAbsent(shift.actorId(),ignored->new ArrayList<>()).add(shift);
   return snapshot.published().stream().filter(shift->withheldByActor.getOrDefault(shift.actorId(),List.of()).stream()
    .noneMatch(other->shift.startsAt().isBefore(other.endsAt())&&other.startsAt().isBefore(shift.endsAt()))).toList();
  }
  private static boolean covers(Shift shift,UUID actor,Instant at){
   return shift.actorId().equals(actor)&&!at.isBefore(shift.startsAt())&&at.isBefore(shift.endsAt());
  }
  private Snapshot read(){
   String text;
   try{text=body.get();}catch(RuntimeException e){throw bad();}
   return snapshot(text,clock.instant(),maxAge);
  }
  /** One read of the feed answers both questions, and HR's stop comes before any shift. */
  @Override public Standing standing(UUID actor,Instant at){
   Snapshot snapshot;
   try{snapshot=read();}catch(NursingDb.Refused unreadable){return Standing.ROSTER_UNREADABLE;}
   if(snapshot.stopped().contains(actor))return Standing.WITHHELD;
   ShiftAuthority same=(who,when)->covering(snapshot,who,when);
   return same.standing(actor,at);
  }
  @Override public Optional<Shift> covering(UUID actor,Instant at){return covering(read(),actor,at);}
  /** The shift that covers a person now, or empty. A shift HR withholds counts as no shift; two different shifts at once are refused. */
  private static Optional<Shift> covering(Snapshot snapshot,UUID actor,Instant at){
   if(snapshot.withheld().stream().anyMatch(shift->covers(shift,actor,at)))return Optional.empty();
   Shift covering=null;
   for(Shift shift:snapshot.published()){
    if(!covers(shift,actor,at))continue;
    if(covering!=null&&!covering.equals(shift))throw bad();
    covering=shift;
   }
   return Optional.ofNullable(covering);
  }
 }
}
