package org.medicuria.charts;

import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * The only computations the charts make, kept pure so they can be tested without a database.
 * <ul>
 *  <li>Fluid balance: arithmetic sums of recorded volumes per clock hour, and the running totals over the 24 hours ending at each hour.
 *  No limit, target or alert is applied.</li>
 *  <li>Partograph lines: DISPLAY ONLY. The alert line starts at the first recorded cervical dilatation of 4 cm or more and rises 1 cm per
 *  hour to 10 cm; the action line is the same line 4 hours later (the WHO partograph line rule). Nothing is decided from them.</li>
 * </ul>
 */
public final class ChartMath {
 private ChartMath(){}
 public record Fluid(Instant at,String direction,int ml){}
 public record Dilatation(Instant at,int cm){}
 public static final Duration DAY=Duration.ofHours(24);
 /** First dilatation that starts the lines, in cm. */
 public static final int LINE_START_CM=4;
 /** The action line's offset from the alert line. */
 public static final Duration ACTION_OFFSET=Duration.ofHours(4);

 private static long sum(List<Fluid> all,String direction,Instant from,Instant to){
  long s=0;for(Fluid f:all)if(f.direction().equals(direction)&&!f.at().isBefore(from)&&f.at().isBefore(to))s+=f.ml();return s;
 }
 /**
  * Hour rows for [from,to): hours start at from truncated to the hour (UTC). Entries must already exclude voided ones and should reach back
  * 24 hours before from so the first rows' running totals are complete.
  */
 public static Map<String,Object> fluidChart(List<Fluid> entries,Instant from,Instant to){
  List<Map<String,Object>> rows=new ArrayList<>();
  for(Instant h=from.truncatedTo(ChronoUnit.HOURS);h.isBefore(to);h=h.plus(Duration.ofHours(1))){
   Instant end=h.plus(Duration.ofHours(1));
   long in=sum(entries,"INTAKE",h,end),out=sum(entries,"OUTPUT",h,end);
   long in24=sum(entries,"INTAKE",end.minus(DAY),end),out24=sum(entries,"OUTPUT",end.minus(DAY),end);
   Map<String,Object> r=new LinkedHashMap<>();
   r.put("hourStart",h.toString());r.put("intakeMl",in);r.put("outputMl",out);r.put("balanceMl",in-out);
   r.put("running24hIntakeMl",in24);r.put("running24hOutputMl",out24);r.put("running24hBalanceMl",in24-out24);
   rows.add(r);
  }
  long in=sum(entries,"INTAKE",from,to),out=sum(entries,"OUTPUT",from,to);
  Map<String,Object> totals=new LinkedHashMap<>();totals.put("intakeMl",in);totals.put("outputMl",out);totals.put("balanceMl",in-out);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("from",from.toString());m.put("to",to.toString());m.put("hours",rows);m.put("windowTotals",totals);
  return m;
 }

 /** The alert and action line points, or null when no dilatation of {@value #LINE_START_CM} cm or more is recorded yet. */
 public static Map<String,Object> partographLines(List<Dilatation> observations){
  Dilatation first=null;
  for(Dilatation d:observations)if(d.cm()>=LINE_START_CM&&(first==null||d.at().isBefore(first.at())))first=d;
  if(first==null)return null;
  Instant reach=first.at().plus(Duration.ofHours(10-first.cm()));
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("rule","FIRST_DILATATION_AT_LEAST_4CM_1CM_PER_HOUR_ACTION_PLUS_4H");
  m.put("displayOnly",true);
  m.put("alertLine",List.of(point(first.at(),first.cm()),point(reach,10)));
  m.put("actionLine",List.of(point(first.at().plus(ACTION_OFFSET),first.cm()),point(reach.plus(ACTION_OFFSET),10)));
  return m;
 }
 private static Map<String,Object> point(Instant at,int cm){Map<String,Object> p=new LinkedHashMap<>();p.put("at",at.toString());p.put("cervixCm",(long)cm);return p;}
}
