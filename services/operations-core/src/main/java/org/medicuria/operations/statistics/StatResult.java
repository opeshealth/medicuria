package org.medicuria.operations.statistics;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Builds one statistics answer in the shape of the shared contract (docs/statistics/STATISTICS_CONTRACT.md, v1).
 * Aggregates only: an indicator, a breakdown made of coded values, and a figure. Every figure is a decimal STRING or null.
 * A wrong key is a programming error and fails at once, so a malformed answer cannot be sent.
 */
public final class StatResult {
 public enum Unit{COUNT,PERCENT,RATIO,DAYS,HOURS,MINUTES,AMOUNT,QUANTITY}
 /** What one unit of the figure is. */
 public enum Counts{PEOPLE,VISITS,EVENTS,ITEMS,BED_DAYS,MONEY,STOCK}
 public enum Reason{NO_SOURCE_FIELD,RESTRICTED_SOURCE,MODULE_DISABLED,NEEDS_HOSPITAL_DEFINITION}
 static final Set<String> BREAKDOWN_KEYS=Set.of("service","ward","clinic","ageBand","sex","outcome","category","code","codeSystem",
  "modality","priority","product","unit","currency","payer","facility","status","date","rank");
 private static final Pattern KEY=Pattern.compile("[a-z]{1,24}\\.[a-z0-9_]{1,60}");

 private final String area;private final StatPeriod period;private final Instant cutoff;
 private final Map<String,Map<String,Object>> indicators=new LinkedHashMap<>();
 private final List<Map<String,Object>> rows=new ArrayList<>(),notCaptured=new ArrayList<>(),quality=new ArrayList<>();
 private final Set<String> seen=new HashSet<>();

 public StatResult(String area,StatPeriod period,Instant cutoff){
  this.area=Objects.requireNonNull(area);this.period=Objects.requireNonNull(period);this.cutoff=Objects.requireNonNull(cutoff);
 }

 private String key(String key){
  if(key==null||!KEY.matcher(key).matches()||!key.startsWith(area+"."))throw new IllegalArgumentException("statistics_key_invalid");
  return key;
 }
 private static String label(String s){
  if(s==null||s.isBlank())throw new IllegalArgumentException("statistics_label_missing");
  return s;
 }

 /** Declares an indicator this area can produce. Every row must name a declared indicator. */
 public StatResult indicator(String key,String en,String fr,Unit unit,Counts counts){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("key",key(key));m.put("en",label(en));m.put("fr",label(fr));m.put("unit",unit.name());m.put("counts",counts.name());
  if(indicators.putIfAbsent(key,m)!=null)throw new IllegalArgumentException("statistics_indicator_declared_twice");
  return this;
 }

 /** Adds one figure. An undeclared indicator, an unknown breakdown key or the same row twice is a programming error and stops the answer. */
 private void row(String indicator,Map<String,String> breakdown,String value,String numerator,String denominator,String status){
  if(!indicators.containsKey(indicator))throw new IllegalArgumentException("statistics_indicator_not_declared");
  Map<String,String> b=new TreeMap<>();
  for(Map.Entry<String,String> e:breakdown.entrySet()){
   if(!BREAKDOWN_KEYS.contains(e.getKey())||e.getValue()==null||e.getValue().isBlank())throw new IllegalArgumentException("statistics_breakdown_invalid");
   b.put(e.getKey(),e.getValue());
  }
  if(!seen.add(indicator+"|"+b))throw new IllegalArgumentException("statistics_row_repeated");
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("indicator",indicator);m.put("breakdown",b);m.put("value",value);m.put("numerator",numerator);m.put("denominator",denominator);m.put("status",status);
  rows.add(m);
 }
 /** True once a row exists for this indicator and breakdown. */
 public boolean has(String indicator,Map<String,String> breakdown){return seen.contains(indicator+"|"+new TreeMap<>(breakdown));}

 /** A count read from records: zero is a real zero. */
 public StatResult count(String indicator,Map<String,String> breakdown,long value){
  if(value<0)throw new IllegalArgumentException("statistics_count_negative");
  row(indicator,breakdown,Long.toString(value),null,null,"OBSERVED");return this;
 }
 /** An amount held in minor units, written in the currency's own number of decimal places. The breakdown must name the currency. */
 public StatResult amount(String indicator,Map<String,String> breakdown,long minor,int minorDigits){
  if(!breakdown.containsKey("currency"))throw new IllegalArgumentException("statistics_amount_without_currency");
  row(indicator,breakdown,decimal(minor,minorDigits),null,null,"OBSERVED");return this;
 }
 /** A share in percent with one decimal place. A zero denominator gives no value and status UNDEFINED; both parts are still given. */
 public StatResult percent(String indicator,Map<String,String> breakdown,long numerator,long denominator){
  if(numerator<0||denominator<0)throw new IllegalArgumentException("statistics_count_negative");
  String value=denominator==0?null:BigDecimal.valueOf(numerator).multiply(BigDecimal.valueOf(100)).divide(BigDecimal.valueOf(denominator),1,RoundingMode.HALF_UP).toPlainString();
  row(indicator,breakdown,value,Long.toString(numerator),Long.toString(denominator),denominator==0?"UNDEFINED":"OBSERVED");return this;
 }
 /** The facility does not offer this: no value. */
 public StatResult notApplicable(String indicator,Map<String,String> breakdown){row(indicator,breakdown,null,null,null,"NOT_APPLICABLE");return this;}
 /** A record that should exist is absent or incomplete: no value. */
 public StatResult missing(String indicator,Map<String,String> breakdown){row(indicator,breakdown,null,null,null,"MISSING");return this;}

 /** Something the specification asks for that this service cannot produce, with the reason. */
 public StatResult notCaptured(String key,String en,String fr,Reason reason){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("key",key(key));m.put("en",label(en));m.put("fr",label(fr));m.put("reason",reason.name());
  notCaptured.add(m);return this;
 }
 /** A count of records needing attention. Never an identifier. */
 public StatResult quality(String key,String en,String fr,long count){
  if(count<0)throw new IllegalArgumentException("statistics_count_negative");
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("key",key(key));m.put("en",label(en));m.put("fr",label(fr));m.put("count",count);
  quality.add(m);return this;
 }
 /** The module behind this area is switched off: every declared indicator gets a NOT_APPLICABLE total and is listed as not captured. */
 public StatResult moduleDisabled(){
  for(Map<String,Object> i:indicators.values()){
   notApplicable((String)i.get("key"),Map.of());
   notCaptured((String)i.get("key"),(String)i.get("en"),(String)i.get("fr"),Reason.MODULE_DISABLED);
  }
  return this;
 }

 /** Minor units to a plain decimal string: 2200 with 2 digits is "22.00", with 0 digits (XAF) it is "2200". */
 public static String decimal(long minor,int minorDigits){
  if(minorDigits<0||minorDigits>4)throw new IllegalArgumentException("statistics_minor_digits_invalid");
  return BigDecimal.valueOf(minor,minorDigits).toPlainString();
 }

 /** The finished answer in the shape of the contract. */
 public Map<String,Object> toMap(){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("area",area);m.put("from",period.from().toString());m.put("to",period.to().toString());m.put("zone",period.zone().getId());
  m.put("cutoff",cutoff.toString());
  m.put("indicators",List.copyOf(indicators.values()));
  m.put("rows",Collections.unmodifiableList(new ArrayList<>(rows)));
  m.put("notCaptured",List.copyOf(notCaptured));m.put("quality",List.copyOf(quality));
  return m;
 }
}
