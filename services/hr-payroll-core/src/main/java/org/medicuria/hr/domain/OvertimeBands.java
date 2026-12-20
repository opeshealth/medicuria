package org.medicuria.hr.domain;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.*;
import java.time.temporal.IsoFields;
import java.util.*;

/**
 * Splits overtime time into the labour-code bands of V830 (Cameroon practice; every limit is a facility setting):
 * SUNDAY_HOLIDAY for time on a Sunday or public holiday (hospital time zone), NIGHT for time inside the night window,
 * and the remaining day time of each ISO week: the first {@code firstHours} → FIRST_8, the next {@code nextHours} → NEXT_8, the rest → BEYOND_16.
 * A band with no approved rate falls back to the band below it (BEYOND_16 → NEXT_8 → FIRST_8; NIGHT and SUNDAY_HOLIDAY → the week's day band).
 * Pure: no database, so it is unit-tested exactly.
 */
public final class OvertimeBands {
 private OvertimeBands(){}
 public record Interval(Instant from,Instant to){}

 /** Hours per band, in hours with 6 decimals. Only bands with time appear. */
 public static Map<String,BigDecimal> split(List<Interval> overtime,ZoneId zone,Set<LocalDate> holidays,int nightStart,int nightEnd,int firstHours,int nextHours){
  // slice every interval at each local hour boundary so a slice is wholly inside or outside the night window and one date
  List<Interval> slices=new ArrayList<>();
  for(Interval i:overtime){
   Instant a=i.from();
   while(a.isBefore(i.to())){
    ZonedDateTime z=a.atZone(zone);
    Instant next=z.withMinute(0).withSecond(0).withNano(0).plusHours(1).toInstant();
    Instant b=next.isBefore(i.to())?next:i.to();
    slices.add(new Interval(a,b));a=b;
   }
  }
  slices.sort(Comparator.comparing(Interval::from));
  Map<String,Long> seconds=new LinkedHashMap<>();
  Map<String,Long> weekDay=new HashMap<>();   // day overtime already counted in each ISO week
  for(Interval s:slices){
   ZonedDateTime z=s.from().atZone(zone);
   long sec=Duration.between(s.from(),s.to()).getSeconds();
   LocalDate d=z.toLocalDate();int h=z.getHour();
   boolean night=nightStart==nightEnd?false:nightStart<nightEnd?(h>=nightStart&&h<nightEnd):(h>=nightStart||h<nightEnd);
   String band;
   if(d.getDayOfWeek()==DayOfWeek.SUNDAY||holidays.contains(d))band="SUNDAY_HOLIDAY";
   else if(night)band="NIGHT";
   else{
    String wk=d.get(IsoFields.WEEK_BASED_YEAR)+"-"+d.get(IsoFields.WEEK_OF_WEEK_BASED_YEAR);
    long done=weekDay.getOrDefault(wk,0L);
    long first=Math.max(0,Math.min(sec,firstHours*3600L-done));
    long nextPart=Math.max(0,Math.min(sec-first,(long)(firstHours+nextHours)*3600L-done-first));
    long rest=sec-first-nextPart;
    if(first>0)seconds.merge("FIRST_8",first,Long::sum);
    if(nextPart>0)seconds.merge("NEXT_8",nextPart,Long::sum);
    if(rest>0)seconds.merge("BEYOND_16",rest,Long::sum);
    weekDay.put(wk,done+sec);
    continue;
   }
   seconds.merge(band,sec,Long::sum);
  }
  Map<String,BigDecimal> out=new LinkedHashMap<>();
  seconds.forEach((k,v)->{if(v>0)out.put(k,BigDecimal.valueOf(v).divide(BigDecimal.valueOf(3600),6,RoundingMode.HALF_EVEN));});
  return out;
 }

 /** Pays each band at its approved multiplier, moving hours of a band with no rate to its fallback band. Throws when FIRST_8 has no rate. */
 public static List<Domain.OvertimeBand> priced(Map<String,BigDecimal> hours,Map<String,BigDecimal> multiplier){
  Map<String,BigDecimal> h=new LinkedHashMap<>(hours);
  for(String[] f:new String[][]{{"BEYOND_16","NEXT_8"},{"NEXT_8","FIRST_8"},{"NIGHT","FIRST_8"},{"SUNDAY_HOLIDAY","FIRST_8"}}){
   if(h.containsKey(f[0])&&!multiplier.containsKey(f[0])){h.merge(f[1],h.remove(f[0]),BigDecimal::add);}
  }
  List<Domain.OvertimeBand> out=new ArrayList<>();
  for(var e:h.entrySet()){
   BigDecimal m=multiplier.get(e.getKey());
   if(m==null)throw new Domain.Violation("overtime_rate_missing",List.of(e.getKey()));
   out.add(new Domain.OvertimeBand(e.getKey(),e.getValue(),m));
  }
  return out;
 }
}
