package org.medicuria.statistics;

import java.time.*;

/** Period boundaries: inclusive local dates become a half-open instant range in the caller's zone, also across a clock change. */
public class StatPeriodTest {
 static int n;static void yes(boolean b){n++;if(!b)throw new AssertionError("period check "+n);}
 static boolean refused(Runnable r){try{r.run();return false;}catch(IllegalArgumentException|NullPointerException e){return true;}}
 public static void main(String[] args){
  Instant cut=Instant.parse("2026-12-08T11:02:00Z");
  // UTC: one day is exactly that day.
  var utc=new StatPeriod(LocalDate.parse("2026-12-01"),LocalDate.parse("2026-12-08"),ZoneId.of("UTC"),cut);
  yes(utc.start().equals(Instant.parse("2026-12-01T00:00:00Z")));
  yes(utc.endExclusive().equals(Instant.parse("2026-12-09T00:00:00Z")));
  yes(utc.days()==8);
  yes(utc.cutoff().equals(cut));
  // Africa/Douala is UTC+1 all year: local midnight is 23:00 the evening before in UTC.
  var douala=new StatPeriod(LocalDate.parse("2026-12-01"),LocalDate.parse("2026-12-01"),ZoneId.of("Africa/Douala"),cut);
  yes(douala.start().equals(Instant.parse("2026-11-30T23:00:00Z")));
  yes(douala.endExclusive().equals(Instant.parse("2026-12-01T23:00:00Z")));
  yes(douala.days()==1);
  yes(Duration.between(douala.start(),douala.endExclusive()).toHours()==24);
  // Europe/Paris, clocks go forward on 2026-03-29: that local day is 23 hours long.
  var spring=new StatPeriod(LocalDate.parse("2026-03-29"),LocalDate.parse("2026-03-29"),ZoneId.of("Europe/Paris"),cut);
  yes(spring.start().equals(Instant.parse("2026-03-28T23:00:00Z")));
  yes(spring.endExclusive().equals(Instant.parse("2026-03-29T22:00:00Z")));
  yes(Duration.between(spring.start(),spring.endExclusive()).toHours()==23);
  yes(spring.days()==1);
  // Clocks go back on 2026-10-25: 25 hours, still one day.
  var autumn=new StatPeriod(LocalDate.parse("2026-10-25"),LocalDate.parse("2026-10-25"),ZoneId.of("Europe/Paris"),cut);
  yes(autumn.start().equals(Instant.parse("2026-10-24T22:00:00Z")));
  yes(autumn.endExclusive().equals(Instant.parse("2026-10-25T23:00:00Z")));
  yes(Duration.between(autumn.start(),autumn.endExclusive()).toHours()==25);
  yes(autumn.days()==1);
  // A period across the change: end of one period is the start of the next, nothing counted twice or lost.
  var before=new StatPeriod(LocalDate.parse("2026-03-01"),LocalDate.parse("2026-03-28"),ZoneId.of("Europe/Paris"),cut);
  yes(before.endExclusive().equals(spring.start()));
  // A leap year is 366 days.
  yes(new StatPeriod(LocalDate.parse("2028-01-01"),LocalDate.parse("2028-12-31"),ZoneId.of("UTC"),cut).days()==366);
  yes(new StatPeriod(LocalDate.parse("2026-01-01"),LocalDate.parse("2026-12-31"),ZoneId.of("UTC"),cut).days()==365);
  // Misuse.
  yes(refused(()->new StatPeriod(LocalDate.parse("2026-12-02"),LocalDate.parse("2026-12-01"),ZoneId.of("UTC"),cut)));
  yes(refused(()->new StatPeriod(null,LocalDate.parse("2026-12-01"),ZoneId.of("UTC"),cut)));
  yes(refused(()->new StatPeriod(LocalDate.parse("2026-12-01"),null,ZoneId.of("UTC"),cut)));
  yes(refused(()->new StatPeriod(LocalDate.parse("2026-12-01"),LocalDate.parse("2026-12-01"),null,cut)));
  yes(refused(()->new StatPeriod(LocalDate.parse("2026-12-01"),LocalDate.parse("2026-12-01"),ZoneId.of("UTC"),null)));
  System.out.println("PASS: "+n+" statistics period assertions");
 }
}
