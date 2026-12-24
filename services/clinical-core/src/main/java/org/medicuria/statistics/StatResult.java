package org.medicuria.statistics;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import java.util.regex.Pattern;

/**
 * Mutable builder for one area's answer; toJson() renders the contract's response object (docs/statistics/STATISTICS_CONTRACT.md).
 * Misuse is refused when it happens: an indicator must be declared with indicator() before a row uses it, unit, counts, status and reason come from
 * the contract's lists, breakdown keys from {@link StatDims#KEYS}, and one indicator and breakdown combination is written once. Not thread-safe.
 */
public final class StatResult {
 public static final Set<String> UNITS=Set.of("COUNT","PERCENT","RATIO","DAYS","HOURS","MINUTES","AMOUNT","QUANTITY");
 public static final Set<String> COUNTS=Set.of("PEOPLE","VISITS","EVENTS","ITEMS","BED_DAYS","MONEY","STOCK");
 public static final Set<String> STATUSES=Set.of("OBSERVED","MISSING","NOT_APPLICABLE","UNDEFINED");
 public static final Set<String> REASONS=Set.of("NO_SOURCE_FIELD","RESTRICTED_SOURCE","MODULE_DISABLED","NEEDS_HOSPITAL_DEFINITION");
 private static final Pattern AREA=Pattern.compile("^[a-z][a-z0-9_]{1,31}$");
 private static final Pattern KEY=Pattern.compile("^[a-z][a-z0-9_]{1,31}\\.[a-z][a-z0-9_]{0,79}$");
 private record Indicator(String key,String en,String fr,String unit,String counts){}
 private record Row(String indicator,Map<String,String> breakdown,BigDecimal value,BigDecimal numerator,BigDecimal denominator,String status){}
 private record Gap(String key,String en,String fr,String reason){}
 private record Check(String key,String en,String fr,long count){}

 private final String area;private final StatPeriod period;
 private final Map<String,Indicator> indicators=new LinkedHashMap<>();
 private final List<Row> rows=new ArrayList<>();private final Set<String> written=new HashSet<>();
 private final Map<String,Gap> gaps=new LinkedHashMap<>();private final Map<String,Check> checks=new LinkedHashMap<>();

 public StatResult(String area,StatPeriod period){
  if(area==null||!AREA.matcher(area).matches())throw new IllegalArgumentException("area key");
  this.area=area;this.period=Objects.requireNonNull(period,"period");
 }
 public String area(){return area;}
 public StatPeriod period(){return period;}

 private static String key(String k){if(k==null||!KEY.matcher(k).matches())throw new IllegalArgumentException("key must be <area>.<snake_case>: "+k);return k;}
 private static String label(String s){if(s==null||s.isBlank())throw new IllegalArgumentException("label required");return s.strip();}

 /** Declares an indicator this area can produce. Every row must name a declared indicator. */
 public StatResult indicator(String key,String en,String fr,String unit,String counts){
  key(key);
  if(unit==null||!UNITS.contains(unit))throw new IllegalArgumentException("unit not in the contract: "+unit);
  if(counts==null||!COUNTS.contains(counts))throw new IllegalArgumentException("counts not in the contract: "+counts);
  if(indicators.putIfAbsent(key,new Indicator(key,label(en),label(fr),unit,counts))!=null)throw new IllegalStateException("indicator declared twice: "+key);
  return this;
 }
 /** The one place a row is added. Refuses an undeclared indicator, an unknown breakdown, a missing value and a row written twice. */
 private StatResult add(String indicator,Map<String,String> breakdown,BigDecimal value,BigDecimal numerator,BigDecimal denominator,String status){
  if(indicator==null||!indicators.containsKey(indicator))throw new IllegalStateException("indicator not declared: "+indicator);
  if(status==null||!STATUSES.contains(status))throw new IllegalArgumentException("status not in the contract: "+status);
  if(status.equals("OBSERVED")==(value==null))throw new IllegalArgumentException(status.equals("OBSERVED")?"an observed row needs a value":"only an observed row carries a value");
  Map<String,String> b=new LinkedHashMap<>();
  if(breakdown!=null)for(var e:breakdown.entrySet()){
   if(e.getKey()==null||!StatDims.KEYS.contains(e.getKey()))throw new IllegalArgumentException("breakdown key not in the contract: "+e.getKey());
   b.put(e.getKey(),e.getValue()==null?"unknown":e.getValue());
  }
  if(!written.add(indicator+"\u0000"+new TreeMap<>(b)))throw new IllegalStateException("row written twice: "+indicator+" "+b);
  rows.add(new Row(indicator,b,value,numerator,denominator,status));
  return this;
 }
 /** One row with an explicit status. OBSERVED needs a value; MISSING, NOT_APPLICABLE and UNDEFINED carry none. */
 public StatResult row(String indicator,Map<String,String> breakdown,BigDecimal value,String status){return add(indicator,breakdown,value,null,null,status);}
 /** value=numerator/denominator (x100 if percent), rounded half up to scale; status UNDEFINED with null value when the denominator is zero. Numerator and denominator are always given. */
 public StatResult rate(String indicator,Map<String,String> breakdown,BigDecimal numerator,BigDecimal denominator,int scale,boolean percent){
  if(numerator==null||denominator==null)throw new IllegalArgumentException("a rate needs its numerator and denominator");
  if(scale<0||scale>6)throw new IllegalArgumentException("scale");
  if(denominator.signum()==0)return add(indicator,breakdown,null,numerator,denominator,"UNDEFINED");
  BigDecimal n=percent?numerator.multiply(BigDecimal.valueOf(100)):numerator;
  return add(indicator,breakdown,n.divide(denominator,scale,RoundingMode.HALF_UP),numerator,denominator,"OBSERVED");
 }
 /** A counted figure, status OBSERVED; 0 is a real zero. */
 public StatResult count(String indicator,Map<String,String> breakdown,long value){return add(indicator,breakdown,BigDecimal.valueOf(value),null,null,"OBSERVED");}
 /** Status MISSING, null value: a record that should exist is absent or incomplete. */
 public StatResult missing(String indicator,Map<String,String> breakdown){return add(indicator,breakdown,null,null,null,"MISSING");}
 /** Status NOT_APPLICABLE, null value: the facility does not offer this. */
 public StatResult notApplicable(String indicator,Map<String,String> breakdown){return add(indicator,breakdown,null,null,null,"NOT_APPLICABLE");}
 /** An indicator the specification asks for that this service cannot produce. */
 public StatResult notCaptured(String key,String en,String fr,String reason){
  key(key);
  if(reason==null||!REASONS.contains(reason))throw new IllegalArgumentException("reason not in the contract: "+reason);
  if(gaps.putIfAbsent(key,new Gap(key,label(en),label(fr),reason))!=null)throw new IllegalStateException("not-captured entry written twice: "+key);
  return this;
 }
 /** The English or French label of a declared indicator. */
 String label(String indicator,boolean french){
  Indicator i=indicators.get(indicator);if(i==null)throw new IllegalStateException("indicator not declared: "+indicator);
  return french?i.fr():i.en();
 }
 /** A count of records needing attention (no identifiers). */
 public StatResult quality(String key,String en,String fr,long count){
  key(key);
  if(count<0)throw new IllegalArgumentException("count");
  if(checks.putIfAbsent(key,new Check(key,label(en),label(fr),count))!=null)throw new IllegalStateException("quality entry written twice: "+key);
  return this;
 }

 static String json(String s){
  if(s==null)return "null";StringBuilder b=new StringBuilder(s.length()+2).append('"');
  for(int k=0;k<s.length();k++){char c=s.charAt(k);switch(c){case '"'->b.append("\\\"");case '\\'->b.append("\\\\");case '\n'->b.append("\\n");case '\r'->b.append("\\r");case '\t'->b.append("\\t");
   default->{if(c<0x20||c==0x7f||c==0x2028||c==0x2029||Character.isSurrogate(c)&&!paired(s,k))b.append(String.format("\\u%04x",(int)c));else b.append(c);}}}
  return b.append('"').toString();
 }
 private static boolean paired(String s,int k){
  char c=s.charAt(k);
  return Character.isHighSurrogate(c)?k+1<s.length()&&Character.isLowSurrogate(s.charAt(k+1)):k>0&&Character.isHighSurrogate(s.charAt(k-1));
 }
 private static String number(BigDecimal v){return v==null?"null":"\""+v.toPlainString()+"\"";}

 /** The contract's response object. Numbers are plain decimal strings, never floats and never in exponent form. */
 public String toJson(){
  StringBuilder b=new StringBuilder(256+rows.size()*96);
  b.append("{\"area\":").append(json(area)).append(",\"from\":").append(json(period.from().toString())).append(",\"to\":").append(json(period.to().toString()))
   .append(",\"zone\":").append(json(period.zone().getId())).append(",\"cutoff\":").append(json(period.cutoff().toString())).append(",\"indicators\":[");
  boolean f=true;
  for(Indicator i:indicators.values()){if(!f)b.append(',');f=false;
   b.append("{\"key\":").append(json(i.key())).append(",\"en\":").append(json(i.en())).append(",\"fr\":").append(json(i.fr())).append(",\"unit\":").append(json(i.unit())).append(",\"counts\":").append(json(i.counts())).append('}');}
  b.append("],\"rows\":[");f=true;
  for(Row r:rows){if(!f)b.append(',');f=false;
   b.append("{\"indicator\":").append(json(r.indicator())).append(",\"breakdown\":{");boolean g=true;
   for(var e:r.breakdown().entrySet()){if(!g)b.append(',');g=false;b.append(json(e.getKey())).append(':').append(json(e.getValue()));}
   b.append("},\"value\":").append(number(r.value())).append(",\"numerator\":").append(number(r.numerator())).append(",\"denominator\":").append(number(r.denominator())).append(",\"status\":").append(json(r.status())).append('}');}
  b.append("],\"notCaptured\":[");f=true;
  for(Gap g:gaps.values()){if(!f)b.append(',');f=false;
   b.append("{\"key\":").append(json(g.key())).append(",\"en\":").append(json(g.en())).append(",\"fr\":").append(json(g.fr())).append(",\"reason\":").append(json(g.reason())).append('}');}
  b.append("],\"quality\":[");f=true;
  for(Check c:checks.values()){if(!f)b.append(',');f=false;
   b.append("{\"key\":").append(json(c.key())).append(",\"en\":").append(json(c.en())).append(",\"fr\":").append(json(c.fr())).append(",\"count\":").append(c.count()).append('}');}
  return b.append("]}").toString();
 }
}
