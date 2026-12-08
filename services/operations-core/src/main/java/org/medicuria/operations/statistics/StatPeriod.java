package org.medicuria.operations.statistics;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.temporal.ChronoUnit;

/**
 * A reporting period (statistics contract v1): {@code from} and {@code to} are inclusive local dates in {@code zone};
 * the figures cover the half-open instant range [from 00:00 in zone, (to + 1 day) 00:00 in zone). At most 366 days.
 */
public record StatPeriod(LocalDate from,LocalDate to,ZoneId zone,Instant start,Instant end){
 public static final int MAX_DAYS=366;

 /** A missing zone is UTC. Refuses with invalid_zone or invalid_period; a refusal never repeats the value received. */
 public static StatPeriod parse(String from,String to,String zone){
  ZoneId z=zone(zone);
  if(from==null||to==null)throw StatisticsException.invalidPeriod();
  LocalDate f,t;
  try{f=LocalDate.parse(from);t=LocalDate.parse(to);}catch(DateTimeException e){throw StatisticsException.invalidPeriod();}
  if(t.isBefore(f)||ChronoUnit.DAYS.between(f,t)+1>MAX_DAYS)throw StatisticsException.invalidPeriod();
  try{return new StatPeriod(f,t,z,f.atStartOfDay(z).toInstant(),t.plusDays(1).atStartOfDay(z).toInstant());}
  catch(DateTimeException|ArithmeticException e){throw StatisticsException.invalidPeriod();}
 }

 /** Only a region id from the time-zone database, or UTC: an offset such as +01:00 is not an IANA zone. */
 private static ZoneId zone(String zone){
  if(zone==null||zone.isEmpty())return ZoneId.of("UTC");
  if(zone.length()>64||!("UTC".equals(zone)||ZoneId.getAvailableZoneIds().contains(zone)))throw StatisticsException.invalidZone();
  try{return ZoneId.of(zone);}catch(DateTimeException e){throw StatisticsException.invalidZone();}
 }
}
