package org.medicuria.scheduling;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Hospital statistician contract v1 (docs/statistics/STATISTICS_CONTRACT.md): period parsing and the response document. No I/O.
 * Aggregates only: a row is an indicator key, a breakdown of closed keys and decimal strings, so nothing here can carry an identifier or free text.
 */
public final class SchedulingStatisticsReport {
 /** Stable, code-only refusal of a statistics request, with the HTTP status the contract gives it. */
 public static final class Refusal extends RuntimeException {
  private final int status;
  public Refusal(int status,String code){super(code,null,false,false);this.status=status;}
  public int status(){return status;}
  public String code(){return getMessage();}
 }

 public static final int MAX_DAYS=366;
 public static final Set<String> UNITS=Set.of("COUNT","PERCENT","RATIO","DAYS","HOURS","MINUTES","AMOUNT","QUANTITY"),
  COUNTS=Set.of("PEOPLE","VISITS","EVENTS","ITEMS","BED_DAYS","MONEY","STOCK"),
  BREAKDOWNS=Set.of("service","ward","clinic","ageBand","sex","outcome","category","code","codeSystem","modality","priority","product","unit","currency","payer","facility","status","date","rank"),
  REASONS=Set.of("NO_SOURCE_FIELD","RESTRICTED_SOURCE","MODULE_DISABLED","NEEDS_HOSPITAL_DEFINITION");
 private static final Pattern KEY=Pattern.compile("^[a-z]+[.][a-z0-9]+(_[a-z0-9]+)*$");

 /** Inclusive local dates in zone; the instants are the half-open range [from 00:00, (to + 1 day) 00:00). */
 public record Period(LocalDate from,LocalDate to,ZoneId zone){
  /** Reads a period of whole days in a named time zone, UTC when none is given. An offset is not a zone. */
  public static Period parse(String from,String to,String zone){
   LocalDate f,t;
   try{f=LocalDate.parse(from);t=LocalDate.parse(to);}
   catch(DateTimeParseException|NullPointerException e){throw new Refusal(400,"invalid_period");}
   if(t.isBefore(f)||t.toEpochDay()-f.toEpochDay()+1>MAX_DAYS)throw new Refusal(400,"invalid_period");
   if(zone==null||zone.isBlank())return new Period(f,t,ZoneId.of("UTC"));
   if(!ZoneId.getAvailableZoneIds().contains(zone))throw new Refusal(400,"invalid_zone"); // IANA region ids only; offsets are not zones
   return new Period(f,t,ZoneId.of(zone));
  }
  public Instant start(){return from.atStartOfDay(zone).toInstant();}
  public Instant end(){return to.plusDays(1).atStartOfDay(zone).toInstant();}
  public int days(){return (int)(to.toEpochDay()-from.toEpochDay())+1;}
  public LocalDate day(int index){return from.plusDays(index);}
  /** Where local day index begins; dayStart(days()) is the period end. */
  public Instant dayStart(int index){return from.plusDays(index).atStartOfDay(zone).toInstant();}
  /** Index of the local day that holds the instant; negative before the period. */
  public int dayIndex(Instant at){return (int)(LocalDate.ofInstant(at,zone).toEpochDay()-from.toEpochDay());}
  /** How many days of the period had ended (local midnight reached) at the cutoff. */
  public int endedDays(Instant cutoff){
   int n=0;
   while(n<days()&&!dayStart(n+1).isAfter(cutoff))n++;
   return n;
  }
  /** PostgreSQL timestamptz[] literal of every day start, for width_bucket: bucket 0 is before the period, bucket n is day n-1. No zone name reaches the database. */
  public String dayStartsLiteral(){
   StringJoiner j=new StringJoiner(",","{","}");
   for(int i=0;i<days();i++)j.add("\""+dayStart(i)+"\"");
   return j.toString();
  }
 }

 private final String area;
 private final Map<String,Map<String,Object>> indicators=new LinkedHashMap<>();
 private final List<Map<String,Object>> rows=new ArrayList<>(),notCaptured=new ArrayList<>(),quality=new ArrayList<>();
 private final Set<String> seen=new HashSet<>();

 public SchedulingStatisticsReport(String area){this.area=area;}

 private String key(String key){
  if(key==null||!KEY.matcher(key).matches()||!key.startsWith(area+"."))throw new IllegalArgumentException("statistics_key");
  return key;
 }
 private static void label(String en,String fr){if(en==null||en.isBlank()||fr==null||fr.isBlank())throw new IllegalArgumentException("statistics_label");}

 public SchedulingStatisticsReport indicator(String key,String en,String fr,String unit,String counts){
  label(en,fr);
  if(!UNITS.contains(unit)||!COUNTS.contains(counts)||indicators.containsKey(key(key)))throw new IllegalArgumentException("statistics_indicator");
  Map<String,Object> i=new LinkedHashMap<>();
  i.put("key",key);i.put("en",en);i.put("fr",fr);i.put("unit",unit);i.put("counts",counts);
  indicators.put(key,i);
  return this;
 }

 /** Breakdown from key, value pairs; by() is the facility total. */
 public static Map<String,String> by(String...kv){
  Map<String,String> out=new LinkedHashMap<>();
  for(int i=0;i<kv.length;i+=2)out.put(kv[i],kv[i+1]);
  return out;
 }
 /** Exact decimal string: never a float, never exponent notation. */
 public static String decimal(BigDecimal v){return v==null?null:v.signum()==0?"0":v.stripTrailingZeros().toPlainString();}

 /** Adds one figure. An unknown indicator or breakdown, or the same figure twice, is a programming error and stops the report. */
 private SchedulingStatisticsReport row(String indicator,Map<String,String> breakdown,String value,String numerator,String denominator,String status){
  if(!indicators.containsKey(indicator))throw new IllegalArgumentException("statistics_indicator");
  for(var e:breakdown.entrySet())if(!BREAKDOWNS.contains(e.getKey())||e.getValue()==null)throw new IllegalArgumentException("statistics_breakdown");
  if(!seen.add(indicator+"|"+new TreeMap<>(breakdown)))throw new IllegalArgumentException("statistics_duplicate_row");
  Map<String,Object> r=new LinkedHashMap<>();
  r.put("indicator",indicator);r.put("breakdown",new LinkedHashMap<>(breakdown));r.put("value",value);
  r.put("numerator",numerator);r.put("denominator",denominator);r.put("status",status);
  rows.add(r);
  return this;
 }
 /** Counted from records: "0" is a real zero. */
 public SchedulingStatisticsReport count(String indicator,Map<String,String> breakdown,long value){return row(indicator,breakdown,Long.toString(value),null,null,"OBSERVED");}
 public SchedulingStatisticsReport value(String indicator,Map<String,String> breakdown,BigDecimal value){return row(indicator,breakdown,decimal(Objects.requireNonNull(value)),null,null,"OBSERVED");}
 /** A percentage with two decimals; a zero denominator is UNDEFINED with a null value, numerator and denominator still given. */
 public SchedulingStatisticsReport percent(String indicator,Map<String,String> breakdown,long numerator,long denominator){
  if(denominator==0)return row(indicator,breakdown,null,Long.toString(numerator),"0","UNDEFINED");
  String v=BigDecimal.valueOf(numerator).multiply(BigDecimal.valueOf(100)).divide(BigDecimal.valueOf(denominator),2,RoundingMode.HALF_UP).toPlainString();
  return row(indicator,breakdown,v,Long.toString(numerator),Long.toString(denominator),"OBSERVED");
 }

 /**
  * A statistic over {@code observations} eligible records (a mean or a median), with two decimals. With no record it is UNDEFINED with a null value,
  * never zero; the denominator is the number of records it was computed from.
  */
 public SchedulingStatisticsReport statistic(String indicator,Map<String,String> breakdown,BigDecimal value,long observations){
  if(observations==0||value==null)return row(indicator,breakdown,null,null,Long.toString(observations),"UNDEFINED");
  return row(indicator,breakdown,value.setScale(2,RoundingMode.HALF_UP).toPlainString(),null,Long.toString(observations),"OBSERVED");
 }

 /** Says that a figure cannot be given and why, so a missing figure is never read as zero. */
 public SchedulingStatisticsReport notCaptured(String key,String en,String fr,String reason){
  label(en,fr);
  if(!REASONS.contains(reason))throw new IllegalArgumentException("statistics_reason");
  Map<String,Object> n=new LinkedHashMap<>();
  n.put("key",key(key));n.put("en",en);n.put("fr",fr);n.put("reason",reason);
  notCaptured.add(n);
  return this;
 }
 /** Adds a count of records that make the figures less reliable. */
 public SchedulingStatisticsReport quality(String key,String en,String fr,long count){
  label(en,fr);
  Map<String,Object> q=new LinkedHashMap<>();
  q.put("key",key(key));q.put("en",en);q.put("fr",fr);q.put("count",count);
  quality.add(q);
  return this;
 }

 public Map<String,Object> build(Period period,Instant cutoff){
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("area",area);out.put("from",period.from().toString());out.put("to",period.to().toString());out.put("zone",period.zone().getId());
  out.put("cutoff",cutoff.truncatedTo(ChronoUnit.SECONDS).toString());
  out.put("indicators",new ArrayList<>(indicators.values()));out.put("rows",new ArrayList<>(rows));
  out.put("notCaptured",new ArrayList<>(notCaptured));out.put("quality",new ArrayList<>(quality));
  return out;
 }
}
