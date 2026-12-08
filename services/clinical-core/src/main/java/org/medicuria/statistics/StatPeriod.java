package org.medicuria.statistics;

import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;
import java.util.Objects;

/**
 * from/to are inclusive local dates in zone; start() inclusive, endExclusive() exclusive instants; cutoff is when the figures are read.
 * The instant range is [from 00:00 in zone, (to+1 day) 00:00 in zone), so a day on which the clocks change is 23 or 25 hours long.
 */
public record StatPeriod(LocalDate from,LocalDate to,ZoneId zone,Instant cutoff) {
 public StatPeriod {
  Objects.requireNonNull(from,"from");Objects.requireNonNull(to,"to");Objects.requireNonNull(zone,"zone");Objects.requireNonNull(cutoff,"cutoff");
  if(to.isBefore(from))throw new IllegalArgumentException("period ends before it starts");
 }
 public Instant start(){return from.atStartOfDay(zone).toInstant();}
 public Instant endExclusive(){return to.plusDays(1).atStartOfDay(zone).toInstant();}
 /** Inclusive day count: from=to is one day. */
 public long days(){return ChronoUnit.DAYS.between(from,to)+1;}
}
