package org.medicuria.nursing;

import java.math.BigDecimal;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.nursing.NursingDb.Refused;

/**
 * V507 shared ward round (nurse and doctor): the closed list of checks, the fixed answer form of each recorded check, the shape of the
 * hospital's ward-round settings and the evaluation of "is this answer worrying". No database access: {@link WardRoundJdbc} stores, and the
 * V507 insert guard recomputes the same evaluation in PostgreSQL (nursing_ward_check_evaluate) and refuses a row that disagrees.
 *
 * Which answers are worrying and which checks each diagnosis brings are HOSPITAL SETTINGS (nursing_ward_round_settings, registered in
 * registers/facility-settings.d/ward-round.json). Their install defaults live in ONE place, the V507 functions
 * nursing_ward_round_default_diagnosis_checks() and nursing_ward_round_default_worrying_rules(); this class holds none.
 *
 * The answer forms mirror apps/web/components/nursing/ward-round.mjs (CHECKS): field ids and choice lists are the form, not a hospital choice.
 */
public final class WardCheckRules {
 private WardCheckRules(){}
 /** Every check the round can list for a patient (the screen's order). */
 public static final List<String> KINDS=List.of("VITALS","PAIN","OXYGEN","BLOOD_SUGAR","FLUIDS","WOUND","DRIP_LINE","FALLS_SKIN","INCIDENT","DOCTOR_REVIEW");
 /** Checks recorded through ward-check-entries (the others are observations, or the doctor's progress note). */
 public static final List<String> ENTRY_KINDS=List.of("WOUND","DRIP_LINE","FALLS_SKIN","INCIDENT");
 /** Terminology system that marks a care-plan activity or a nursing task as one of the round's checks (code = a KIND). */
 public static final String CODE_SYSTEM="urn:medicuria:ward-check";
 static final int MAX_DIAGNOSIS_KEYS=100,MAX_RULES=60,MAX_CHOICES=20;
 private static final Pattern REASON_CODE=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$");
 private static final Pattern DIAGNOSIS_KEY=Pattern.compile("^(\\*|(ICD-10|ICD-11|SNOMED-CT|LOCAL):[A-Za-z0-9][A-Za-z0-9.\\-]{0,31})$");

 private enum Type{CHOICE,TEXT,INTEGER,DECIMAL}
 private record Field(Type type,boolean required,Set<String> options,int maxLength,BigDecimal min,BigDecimal max){}
 private static Field choice(String... options){return new Field(Type.CHOICE,true,new LinkedHashSet<>(List.of(options)),0,null,null);}
 private static Field text(int max){return new Field(Type.TEXT,true,Set.of(),max,null,null);}
 private static Field integer(long min,long max){return new Field(Type.INTEGER,true,Set.of(),0,BigDecimal.valueOf(min),BigDecimal.valueOf(max));}
 private static Field decimal(boolean required,long max){return new Field(Type.DECIMAL,required,Set.of(),0,BigDecimal.ZERO,BigDecimal.valueOf(max));}
 private static Map<String,Field> form(Object... pairs){Map<String,Field> m=new LinkedHashMap<>();for(int i=0;i<pairs.length;i+=2)m.put((String)pairs[i],(Field)pairs[i+1]);return Collections.unmodifiableMap(m);}
 /** Validation bounds only: a wound is measured in cm (0-100), pain on the 0-10 numeric rating scale. */
 private static final Map<String,Map<String,Field>> FORMS=Map.of(
  "WOUND",form("site",text(80),"kind",choice("SURGICAL","CUT_OR_INJURY","BURN","PRESSURE_SORE","ULCER"),
   "length",decimal(true,100),"width",decimal(true,100),"depth",decimal(false,100),
   "look",choice("CLEAN_HEALING","RED_SWOLLEN","YELLOW_GREEN","BLACK_TISSUE","OPENED_UP"),"exudate",choice("NONE","CLEAR","BLOODY","PUS"),
   "smell",choice("NO","YES"),"pain",integer(0,10),"dressing",text(80),"nextChange",choice("IN_12_HOURS","TOMORROW","IN_2_DAYS","IN_3_DAYS")),
  "DRIP_LINE",form("site",choice("LEFT_HAND","RIGHT_HAND","LEFT_ARM","RIGHT_ARM"),"look",choice("HEALTHY","RED","SWOLLEN","PAINFUL","LEAKING"),
   "running",choice("YES","NO"),"action",choice("NONE","FLUSHED","REPLACED","REMOVED")),
  "FALLS_SKIN",form("fallRisk",choice("LOW","MEDIUM","HIGH"),"skin",choice("HEALTHY","RED","BROKEN"),
   "mobility",choice("WALKS_ALONE","WALKS_WITH_HELP","STAYS_IN_BED"),"protection",choice("BED_RAILS_UP","TURNED_REGULARLY","CALL_BELL_IN_REACH","NONE_NEEDED")),
  "INCIDENT",form("what",choice("FALL","BLEEDING","CONVULSION","BREATHING_DIFFICULTY","LINE_PULLED_OUT","FAMILY_CONCERN","OTHER"),"note",text(1000)));

 public static boolean isKind(String kind){return kind!=null&&KINDS.contains(kind);}
 public static boolean isEntryKind(String kind){return kind!=null&&ENTRY_KINDS.contains(kind);}

 /** A fraction with no fractional part becomes a Long so the canonical text (and digest) of 2 and 2.0 is the same. */
 static Object number(Object v){
  if(v instanceof BigDecimal d){BigDecimal s=d.stripTrailingZeros();if(s.scale()<=0)return s.longValueExact();return s;}
  return v;
 }
 private static BigDecimal decimalOf(Object v){return v instanceof Long l?BigDecimal.valueOf(l):v instanceof BigDecimal d?d:null;}

 /** The answers of one recorded check, validated against the fixed form of its kind; returns a canonical copy (keys sorted). */
 public static Map<String,Object> answers(String kind,Object raw){
  Map<String,Field> form=FORMS.get(kind);
  if(form==null)throw new Refused("invalid_kind");
  if(!(raw instanceof Map<?,?> in))throw new Refused("invalid_answers");
  for(Object k:in.keySet())if(!form.containsKey(String.valueOf(k)))throw new Refused("invalid_answers");
  Map<String,Object> out=new TreeMap<>();
  for(var e:form.entrySet()){
   Object v=in.get(e.getKey());Field f=e.getValue();
   if(v==null){if(f.required())throw new Refused("invalid_answers");continue;}
   switch(f.type()){
    case CHOICE->{if(!(v instanceof String s)||!f.options().contains(s))throw new Refused("invalid_answers");out.put(e.getKey(),s);}
    case TEXT->{
     if(!(v instanceof String s)||s.isBlank()||s.strip().length()>f.maxLength())throw new Refused("invalid_answers");
     String t=s.strip();
     for(int i=0;i<t.length();i++){char c=t.charAt(i);if(c<0x20&&c!='\n')throw new Refused("invalid_answers");}
     out.put(e.getKey(),t);}
    case INTEGER->{if(!(v instanceof Long n)||BigDecimal.valueOf(n).compareTo(f.min())<0||BigDecimal.valueOf(n).compareTo(f.max())>0)throw new Refused("invalid_answers");out.put(e.getKey(),n);}
    case DECIMAL->{
     BigDecimal d=decimalOf(v);
     if(d==null||d.compareTo(f.min())<0||d.compareTo(f.max())>0||d.stripTrailingZeros().scale()>2)throw new Refused("invalid_answers");
     out.put(e.getKey(),number(v));}
   }
  }
  return out;
 }

 /** One worrying-answer rule of the hospital settings: exactly one of anyOf (choice values), atLeast (a number) or always. */
 public record Rule(String kind,String field,List<String> anyOf,BigDecimal atLeast,boolean always,String reason){}
 public record Evaluation(boolean worrying,List<String> reasons){}

 /** Shape AND meaning check of the worrying-answer rules; throws Refused("invalid_settings"). */
 public static List<Rule> rules(Object raw){
  if(!(raw instanceof List<?> list)||list.size()>MAX_RULES)throw new Refused("invalid_settings");
  List<Rule> out=new ArrayList<>();
  for(Object o:list){
   if(!(o instanceof Map<?,?> m))throw new Refused("invalid_settings");
   if(!(m.get("kind") instanceof String kind)||!isEntryKind(kind)||!(m.get("reason") instanceof String reason)||!REASON_CODE.matcher(reason).matches())throw new Refused("invalid_settings");
   Set<String> keys=new TreeSet<>();for(Object k:m.keySet())keys.add(String.valueOf(k));
   if(keys.equals(new TreeSet<>(Set.of("kind","reason","always")))){
    if(!Boolean.TRUE.equals(m.get("always")))throw new Refused("invalid_settings");
    out.add(new Rule(kind,null,null,null,true,reason));continue;
   }
   if(!(m.get("field") instanceof String field))throw new Refused("invalid_settings");
   Field f=FORMS.get(kind).get(field);
   if(f==null)throw new Refused("invalid_settings");
   if(keys.equals(new TreeSet<>(Set.of("kind","reason","field","anyOf")))){
    if(f.type()!=Type.CHOICE||!(m.get("anyOf") instanceof List<?> values)||values.isEmpty()||values.size()>MAX_CHOICES)throw new Refused("invalid_settings");
    List<String> choices=new ArrayList<>();
    for(Object v:values){if(!(v instanceof String s)||!f.options().contains(s)||choices.contains(s))throw new Refused("invalid_settings");choices.add(s);}
    out.add(new Rule(kind,field,List.copyOf(choices),null,false,reason));
   }else if(keys.equals(new TreeSet<>(Set.of("kind","reason","field","atLeast")))){
    BigDecimal d=decimalOf(m.get("atLeast"));
    if((f.type()!=Type.INTEGER&&f.type()!=Type.DECIMAL)||d==null)throw new Refused("invalid_settings");
    out.add(new Rule(kind,field,null,d,false,reason));
   }else throw new Refused("invalid_settings");
  }
  return out;
 }

 /** Per-diagnosis checks: "*" applies to every patient on the round; "SYSTEM:CODE" applies when an active diagnosis code starts with CODE. */
 public static Map<String,List<String>> diagnosisChecks(Object raw){
  if(!(raw instanceof Map<?,?> m)||m.size()>MAX_DIAGNOSIS_KEYS)throw new Refused("invalid_settings");
  Map<String,List<String>> out=new LinkedHashMap<>();
  for(var e:m.entrySet()){
   String key=String.valueOf(e.getKey());
   if(!DIAGNOSIS_KEY.matcher(key).matches()||!(e.getValue() instanceof List<?> l)||l.size()>KINDS.size())throw new Refused("invalid_settings");
   List<String> kinds=new ArrayList<>();
   for(Object k:l){if(!(k instanceof String s)||!isKind(s)||kinds.contains(s))throw new Refused("invalid_settings");kinds.add(s);}
   out.put(key,List.copyOf(kinds));
  }
  return out;
 }

 /** The reasons, in rule order and without repeats, that make these answers worrying. Must match nursing_ward_check_evaluate (V507). */
 public static Evaluation evaluate(List<Rule> rules,String kind,Map<String,Object> answers){
  List<String> reasons=new ArrayList<>();
  for(Rule r:rules){
   if(!r.kind().equals(kind))continue;
   boolean hit;
   if(r.always())hit=true;
   else if(r.anyOf()!=null)hit=answers.get(r.field()) instanceof String s&&r.anyOf().contains(s);
   else{BigDecimal d=decimalOf(answers.get(r.field()));hit=d!=null&&d.compareTo(r.atLeast())>=0;}
   if(hit&&!reasons.contains(r.reason()))reasons.add(r.reason());
  }
  return new Evaluation(!reasons.isEmpty(),List.copyOf(reasons));
 }
}
