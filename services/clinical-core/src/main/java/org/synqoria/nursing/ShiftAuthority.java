package org.synqoria.nursing;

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
 * The production fetcher (an authenticated service call to M24) is an integration-lead wiring item; none is shipped here.
 */
public interface ShiftAuthority {
 record Shift(UUID actorId,UUID shiftId,Instant startsAt,Instant endsAt){}
 /** The shift covering the actor at the instant, or empty when the (valid, fresh) feed lists none. Throws Refused when the feed is unusable. */
 Optional<Shift> covering(UUID actor,Instant at);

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
  private static UUID uuid(Object o){if(!(o instanceof String s)||s.length()>40)throw bad();try{return UUID.fromString(s);}catch(RuntimeException e){throw bad();}}
  /** Parses and validates a feed body against the server clock. */
  public static List<Shift> parse(String text,Instant now,Duration maxAge){
   if(text==null||text.length()>MAX_BODY||maxAge==null||maxAge.isNegative())throw bad();
   Object root;
   try{root=NursingJson.parse(text.getBytes(java.nio.charset.StandardCharsets.UTF_8));}catch(RuntimeException e){throw bad();}
   if(!(root instanceof Map<?,?> m)||!SOURCE.equals(m.get("source"))||!Boolean.FALSE.equals(m.get("carriesPermissions")))throw bad();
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
   return out;
  }
  @Override public Optional<Shift> covering(UUID actor,Instant at){
   String text;
   try{text=body.get();}catch(RuntimeException e){throw bad();}
   List<Shift> shifts=parse(text,clock.instant(),maxAge);
   Shift covering=null;
   for(Shift shift:shifts){
    if(!shift.actorId().equals(actor)||at.isBefore(shift.startsAt())||!at.isBefore(shift.endsAt()))continue;
    if(covering!=null&&!covering.equals(shift))throw bad();
    covering=shift;
   }
   return Optional.ofNullable(covering);
  }
 }
}
