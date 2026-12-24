package org.medicuria.specialty;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.*;
import java.time.format.DateTimeParseException;
import java.time.temporal.ChronoUnit;
import java.util.*;

/**
 * One area of the hospital statistician contract (docs/statistics/STATISTICS_CONTRACT.md, v1). Pure: no I/O and no clock.
 * It holds aggregates only: an indicator key, a breakdown value and a number. Nothing here can carry a patient, a case or a staff member.
 */
public final class StatisticsReport{
 /** A refused request: 400 invalid_period, 400 invalid_zone or 404 unknown_area. */
 public static final class Refused extends RuntimeException{
  public final String code;public final int status;
  public Refused(String code,int status){super(code,null,false,false);this.code=code;this.status=status;}
 }
 /** Inclusive local dates in {@code zone}; the instants are the half-open range [from 00:00, (to+1 day) 00:00). */
 public record Period(LocalDate from,LocalDate to,String zone,Instant start,Instant end){}

 /** The report period in the given time zone, UTC when none is given. The last day counts in full, and a period is at most 366 days. */
 public static Period period(String from,String to,String zone){
  String name=zone==null||zone.isBlank()?"UTC":zone.strip();
  if(!ZoneId.getAvailableZoneIds().contains(name))throw new Refused("invalid_zone",400);
  ZoneId z=ZoneId.of(name);
  LocalDate f,t;
  try{f=LocalDate.parse(from);t=LocalDate.parse(to);}
  catch(DateTimeParseException|NullPointerException e){throw new Refused("invalid_period",400);}
  if(f.getYear()<1900||t.getYear()>9999||t.isBefore(f)||ChronoUnit.DAYS.between(f,t)>365)throw new Refused("invalid_period",400);
  return new Period(f,t,name,f.atStartOfDay(z).toInstant(),t.plusDays(1).atStartOfDay(z).toInstant());
 }

 private static final Set<String> UNITS=Set.of("COUNT","PERCENT","RATIO","DAYS","HOURS","MINUTES","AMOUNT","QUANTITY");
 private static final Set<String> COUNTS=Set.of("PEOPLE","VISITS","EVENTS","ITEMS","BED_DAYS","MONEY","STOCK");
 private static final Set<String> BREAKDOWNS=Set.of("service","ward","clinic","ageBand","sex","outcome","category","code","codeSystem",
  "modality","priority","product","unit","currency","payer","facility","status","date","rank");
 private static final Set<String> REASONS=Set.of("NO_SOURCE_FIELD","RESTRICTED_SOURCE","MODULE_DISABLED","NEEDS_HOSPITAL_DEFINITION");

 private final String area;private final Period period;private final Instant cutoff;
 private final Map<String,Map<String,Object>> indicators=new LinkedHashMap<>();
 private final List<Map<String,Object>> rows=new ArrayList<>(),notCaptured=new ArrayList<>(),quality=new ArrayList<>();
 private final Set<String> totals=new HashSet<>();

 public StatisticsReport(String area,Period period,Instant cutoff){
  this.area=Objects.requireNonNull(area);this.period=Objects.requireNonNull(period);this.cutoff=Objects.requireNonNull(cutoff);
 }
 private String key(String key){
  if(key==null||!key.startsWith(area+".")||!key.substring(area.length()+1).matches("[a-z][a-z0-9_]*"))
   throw new IllegalArgumentException("statistics_key:"+key);
  return key;
 }
 private static String label(String text){
  if(text==null||text.isBlank())throw new IllegalArgumentException("statistics_label_required");
  return text;
 }
 /** Declares an indicator with its labels. A wrong unit or a repeated key is a programming error and stops the report. */
 public StatisticsReport indicator(String key,String en,String fr,String unit,String counts){
  if(!UNITS.contains(unit)||!COUNTS.contains(counts))throw new IllegalArgumentException("statistics_unit:"+key);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("key",key(key));m.put("en",label(en));m.put("fr",label(fr));m.put("unit",unit);m.put("counts",counts);
  if(indicators.putIfAbsent(key,m)!=null)throw new IllegalArgumentException("statistics_duplicate_indicator:"+key);
  return this;
 }
 /** Adds one figure. Only declared indicators and known breakdowns are accepted, so a report never carries a figure without a label. */
 private void row(String indicator,Map<String,String> breakdown,String value,String numerator,String denominator,String status){
  if(!indicators.containsKey(indicator))throw new IllegalArgumentException("statistics_unknown_indicator:"+indicator);
  Map<String,String> b=new TreeMap<>();
  breakdown.forEach((k,v)->{
   if(!BREAKDOWNS.contains(k)||v==null)throw new IllegalArgumentException("statistics_breakdown:"+k);
   b.put(k,v);
  });
  if(b.isEmpty())totals.add(indicator);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("indicator",indicator);m.put("breakdown",b);m.put("value",value);
  m.put("numerator",numerator);m.put("denominator",denominator);m.put("status",status);
  rows.add(m);
 }
 /** A count from records: zero is a real zero. */
 public StatisticsReport count(String indicator,Map<String,String> breakdown,long value){
  row(indicator,breakdown,Long.toString(value),null,null,"OBSERVED");
  return this;
 }
 /** numerator / denominator, rounded half-up to {@code scale}; multiplied by 100 for a PERCENT indicator. UNDEFINED when the denominator is zero. */
 public StatisticsReport ratio(String indicator,Map<String,String> breakdown,BigDecimal numerator,BigDecimal denominator,int scale){
  boolean percent=indicators.containsKey(indicator)&&"PERCENT".equals(indicators.get(indicator).get("unit"));
  String n=numerator.toPlainString(),d=denominator.toPlainString();
  if(denominator.signum()==0){row(indicator,breakdown,null,n,d,"UNDEFINED");return this;}
  BigDecimal top=percent?numerator.multiply(BigDecimal.valueOf(100)):numerator;
  row(indicator,breakdown,top.divide(denominator,scale,RoundingMode.HALF_UP).toPlainString(),n,d,"OBSERVED");
  return this;
 }
 /** A statistic over {@code observations} eligible records (a median, for example). UNDEFINED when there is none. */
 public StatisticsReport statistic(String indicator,Map<String,String> breakdown,BigDecimal value,long observations){
  if(observations==0||value==null)row(indicator,breakdown,null,null,Long.toString(observations),"UNDEFINED");
  else row(indicator,breakdown,value.toPlainString(),null,Long.toString(observations),"OBSERVED");
  return this;
 }
 /**
  * The facility total (always, a real zero included) and one row for each observed value of each breakdown.
  * {@code cells} are grouped counts: {@code column} holds the count and each name in {@code dims} is both the column and the breakdown key.
  */
 public StatisticsReport spread(String indicator,List<Map<String,Object>> cells,String column,String... dims){
  long total=0;
  Map<String,Map<String,Long>> by=new LinkedHashMap<>();
  for(String d:dims)by.put(d,new TreeMap<>());
  for(Map<String,Object> c:cells){
   long n=c.get(column) instanceof Number x?x.longValue():0;
   if(n==0)continue;
   total+=n;
   for(String d:dims)by.get(d).merge(c.get(d)==null?"unknown":String.valueOf(c.get(d)),n,Long::sum);
  }
  count(indicator,Map.of(),total);
  by.forEach((d,values)->values.forEach((v,n)->count(indicator,Map.of(d,v),n)));
  return this;
 }
 public StatisticsReport notCaptured(String key,String en,String fr,String reason){
  if(!REASONS.contains(reason))throw new IllegalArgumentException("statistics_reason:"+reason);
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("key",key(key));m.put("en",label(en));m.put("fr",label(fr));m.put("reason",reason);
  notCaptured.add(m);
  return this;
 }
 public StatisticsReport quality(String key,String en,String fr,long count){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("key",key(key));m.put("en",label(en));m.put("fr",label(fr));m.put("count",count);
  quality.add(m);
  return this;
 }
 /** The contract's JSON object. Refuses to render an indicator that has no facility total. */
 public Map<String,Object> build(){
  for(String k:indicators.keySet())if(!totals.contains(k))throw new IllegalStateException("statistics_total_missing:"+k);
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("area",area);out.put("from",period.from().toString());out.put("to",period.to().toString());out.put("zone",period.zone());
  out.put("cutoff",cutoff.toString());
  out.put("indicators",List.copyOf(indicators.values()));out.put("rows",List.copyOf(rows));
  out.put("notCaptured",List.copyOf(notCaptured));out.put("quality",List.copyOf(quality));
  return out;
 }
}
