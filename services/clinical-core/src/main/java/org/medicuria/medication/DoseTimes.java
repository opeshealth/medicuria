package org.medicuria.medication;

import java.math.BigDecimal;
import java.time.*;
import java.util.*;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Turns the frequency of a signed ward order into the times of its doses. Nothing clinical is decided here: how often a medicine is given is the
 * prescriber's coded frequency, and the clock times are the hospital's own round times ("institution specified times" of the HL7 v3 GTSAbbreviation
 * codes). A frequency that is not understood gives no times: the round then says so, and a person enters them.
 */
public final class DoseTimes {
 private DoseTimes(){}
 /** No order gets more dose rows than this in one go. */
 public static final int MOST=100;
 /** The hospital's round times in force. */
 public record Rounds(List<LocalTime> once,List<LocalTime> twice,List<LocalTime> thrice,List<LocalTime> fourTimes,List<LocalTime> bedtime,int daysAhead){}
 /** Defaults: the day in equal intervals, once a day in the morning. */
 public static final Rounds DEFAULT=new Rounds(parse("08:00"),parse("08:00,20:00"),parse("06:00,14:00,22:00"),parse("00:00,06:00,12:00,18:00"),parse("22:00"),14);

 private static final Set<String> ONCE_A_DAY=Set.of("ONCE_DAILY","DAILY","QD","OD","EVERY_DAY","ONCE_A_DAY"),
  TWICE=Set.of("TWICE_DAILY","BID","BD","TWICE_A_DAY"),THRICE=Set.of("THREE_TIMES_DAILY","TID","TDS","THREE_TIMES_A_DAY"),
  FOUR=Set.of("FOUR_TIMES_DAILY","QID","QDS","FOUR_TIMES_A_DAY"),NIGHT=Set.of("BEDTIME","AT_BEDTIME","HS","NIGHTLY","ONCE_NIGHTLY","AT_NIGHT"),
  SINGLE=Set.of("STAT","ONCE","SINGLE_DOSE","ONE_TIME");
 private static final Pattern EVERY=Pattern.compile("^(?:EVERY_([1-9][0-9]?)_HOURS?|Q([1-9][0-9]?)H)$");

 static String normal(String code){return code==null?"":code.strip().toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]+","_").replaceAll("^_|_$","");}
 public static boolean single(String frequency){return SINGLE.contains(normal(frequency));}

 /** "08:00,20:00" to times, in order and without a repeat; anything else throws. */
 public static List<LocalTime> parse(String text){
  if(text==null||!text.matches("([01][0-9]|2[0-3]):[0-5][0-9](,([01][0-9]|2[0-3]):[0-5][0-9]){0,11}"))throw new IllegalArgumentException("times");
  List<LocalTime> out=Arrays.stream(text.split(",")).map(LocalTime::parse).toList();
  for(int i=1;i<out.size();i++)if(!out.get(i).isAfter(out.get(i-1)))throw new IllegalArgumentException("times");
  return out;
 }
 /** Hours between two doses of an every-N-hours frequency, or 0. */
 private static int hours(String code){
  Matcher m=EVERY.matcher(code);
  if(!m.matches())return 0;
  int n=Integer.parseInt(m.group(1)!=null?m.group(1):m.group(2));
  return n<=72?n:0;
 }
 private static List<LocalTime> clock(String code,Rounds r){
  return ONCE_A_DAY.contains(code)?r.once():TWICE.contains(code)?r.twice():THRICE.contains(code)?r.thrice():FOUR.contains(code)?r.fourTimes():NIGHT.contains(code)?r.bedtime():null;
 }
 /** Whether this frequency can be turned into times at all. */
 public static boolean understood(String frequency){String c=normal(frequency);return SINGLE.contains(c)||hours(c)>0||clock(c,DEFAULT)!=null;}

 /**
  * The first dose of an order signed at this moment, to show to the prescriber before the signature: null when the frequency gives no times. The same rules as
  * {@link #from}, so what is shown is what the order then gets (a signature some minutes later moves "now" with it).
  */
 public static Instant first(String frequency,String priority,Instant now,Rounds rounds,ZoneId zone){
  var times=from(frequency,priority,null,null,now,now,rounds,zone);
  return times.isEmpty()?null:times.getFirst();
 }
 /** The prescribed time between two doses: every N hours, or the day divided by the number of doses a day. Null when it is not known, also for a dose ordered once. */
 public static Duration interval(String frequency){
  String c=normal(frequency);int every=hours(c);
  if(every>0)return Duration.ofHours(every);
  var clock=clock(c,DEFAULT);
  return clock==null?null:Duration.ofMinutes(1440L/clock.size());
 }

 /** The end of the course that started then: empty when the order has no duration; null when its unit is not understood. */
 public static Optional<Instant> courseEnd(Instant start,BigDecimal duration,String unit,ZoneId zone){
  if(duration==null)return Optional.empty();
  String u=normal(unit);
  int perUnit=Set.of("H","HOUR","HOURS").contains(u)?1:Set.of("D","DAY","DAYS").contains(u)?24:Set.of("W","WK","WEEK","WEEKS").contains(u)?168:0;
  if(perUnit==0||duration.signum()<=0||duration.compareTo(BigDecimal.valueOf(3660))>0)return null;
  long minutes=duration.multiply(BigDecimal.valueOf(perUnit*60L)).setScale(0,java.math.RoundingMode.CEILING).longValueExact();
  long days=minutes/1440;
  return Optional.of(start.atZone(zone).plusDays(days).toInstant().plus(Duration.ofMinutes(minutes%1440)));
 }

 /**
  * The doses due from now on, oldest first. Empty when the frequency or the unit of the duration is not understood, or when the course is over.
  * routine: the next round times. Any other priority: the first dose now, then the same number of doses a day at equal intervals; a bedtime dose waits for bedtime.
  * courseStart is the first signature, so signing again after a pause never makes the course longer.
  */
 public static List<Instant> from(String frequency,String priority,BigDecimal duration,String durationUnit,Instant courseStart,Instant now,Rounds rounds,ZoneId zone){return from(frequency,priority,duration,durationUnit,courseStart,null,now,rounds,zone);}
 /**
  * last is the due time of the latest dose the order already had, or the time it was given when that is later; null when it had none. Doses at equal intervals then go on from it: the next one is due one interval
  * after it and never earlier than now, so running out of times never brings a dose too early.
  */
 public static List<Instant> from(String frequency,String priority,BigDecimal duration,String durationUnit,Instant courseStart,Instant last,Instant now,Rounds rounds,ZoneId zone){
  String code=normal(frequency);
  if(SINGLE.contains(code))return List.of(now);
  Optional<Instant> end=courseEnd(courseStart,duration,durationUnit,zone);
  if(end==null)return List.of();
  Instant until=end.orElseGet(()->now.atZone(zone).plusDays(rounds.daysAhead()).toInstant());
  List<LocalTime> clock=clock(code,rounds);int every=hours(code);
  if(clock==null&&every==0)return List.of();
  boolean soon=!"routine".equals(priority)&&!NIGHT.contains(code);
  List<Instant> out=new ArrayList<>();
  if(soon||every>0){
   Duration step=every>0?Duration.ofHours(every):Duration.ofMinutes(1440L/clock.size());
   Instant t=now;
   if(last!=null){
    t=last.plus(step);
    if(t.isBefore(now)){if(soon)t=now;else while(t.isBefore(now))t=t.plus(step);}
   }else if(!soon){ // counted from the morning round of today
    t=now.atZone(zone).toLocalDate().atTime(rounds.once().getFirst()).atZone(zone).toInstant();
    while(!t.minus(step).isBefore(now))t=t.minus(step);
    while(t.isBefore(now))t=t.plus(step);
   }
   for(;t.isBefore(until)&&out.size()<MOST;t=t.plus(step))out.add(t);
   return List.copyOf(out);
  }
  LocalDate today=now.atZone(zone).toLocalDate();
  for(int day=0;out.size()<MOST;day++)
   for(LocalTime at:clock){
    Instant t=today.plusDays(day).atTime(at).atZone(zone).toInstant();
    if(!t.isBefore(until)||out.size()>=MOST)return List.copyOf(out);
    if(!t.isBefore(now))out.add(t);
   }
  return List.copyOf(out);
 }
}
