package org.medicuria.statistics;

import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.regex.Pattern;

/** The reporting areas clinical-core answers for, in the order the statistician's screens list them. Areas are stateless, so one instance each serves every request. */
public final class StatisticsAreas {
 private StatisticsAreas(){}

 /**
  * The counting rules that are a hospital's choice. clinical-core has no general facility settings store, so the composition root passes them in
  * ({@link #all(Settings)}); {@link #DEFAULTS} holds the usual health-information defaults and is what {@link #all()} uses until the setting is wired.
  *
  * @param newVisitRule            when a queued visit is NEW rather than a RETURN: {@code CALENDAR_YEAR} (the person's first visit at the facility in the
  *                                calendar year of the visit, the usual HMIS rule), {@code ROLLING_12_MONTHS} (no visit in the 12 months before) or
  *                                {@code EVER} (the person's first visit ever recorded at the facility)
  * @param leftBeforeSeenHours     a visit still waiting, never started, this many hours after it was queued counts as left before being seen (1 to 168)
  * @param earlyDeathHours         first limit of the time from admission to death, in hours (at least 1)
  * @param lateDeathHours          second limit of the time from admission to death, in hours (greater than the first, at most 720)
  * @param diagnosisCodeSystem     the classification the two code lists below belong to (a code_system value of encounter_diagnoses)
  * @param deliveryCodePrefixes    diagnosis code prefixes that mean a delivery took place
  * @param obstetricCodePrefixes   diagnosis code prefixes that mean a condition of pregnancy, childbirth or the puerperium
  * @param censusMethod            how bed-days are counted: {@code EXACT_TIME} (the time in a bed) or {@code MIDNIGHT} (patients and beds at the end of each day)
  */
 public record Settings(String newVisitRule,int leftBeforeSeenHours,int earlyDeathHours,int lateDeathHours,String diagnosisCodeSystem,List<String> deliveryCodePrefixes,List<String> obstetricCodePrefixes,String censusMethod){
  public static final Set<String> CENSUS_METHODS=Set.of("EXACT_TIME","MIDNIGHT");
  public static final Set<String> NEW_VISIT_RULES=Set.of("CALENDAR_YEAR","ROLLING_12_MONTHS","EVER");
  private static final Set<String> CODE_SYSTEMS=Set.of("ICD-10","ICD-11","SNOMED-CT","LOCAL");
  // No LIKE wildcard, quote or space can appear in a prefix; it is always bound as a value and never spliced into SQL.
  private static final Pattern PREFIX=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9.\\-]{0,15}$");
  public Settings {
   if(newVisitRule==null||!NEW_VISIT_RULES.contains(newVisitRule))throw new IllegalArgumentException("new visit rule");
   if(leftBeforeSeenHours<1||leftBeforeSeenHours>168)throw new IllegalArgumentException("left before being seen hours");
   if(earlyDeathHours<1||lateDeathHours<=earlyDeathHours||lateDeathHours>720)throw new IllegalArgumentException("death time limits");
   if(diagnosisCodeSystem==null||!CODE_SYSTEMS.contains(diagnosisCodeSystem))throw new IllegalArgumentException("diagnosis code system");
   if(censusMethod==null||!CENSUS_METHODS.contains(censusMethod))throw new IllegalArgumentException("census method");
   deliveryCodePrefixes=prefixes(deliveryCodePrefixes);obstetricCodePrefixes=prefixes(obstetricCodePrefixes);
  }
  /** The rules with bed-days counted to the minute, as before the method could be chosen. */
  public Settings(String newVisitRule,int leftBeforeSeenHours,int earlyDeathHours,int lateDeathHours,String diagnosisCodeSystem,List<String> deliveryCodePrefixes,List<String> obstetricCodePrefixes){
   this(newVisitRule,leftBeforeSeenHours,earlyDeathHours,lateDeathHours,diagnosisCodeSystem,deliveryCodePrefixes,obstetricCodePrefixes,"EXACT_TIME");
  }
  private static List<String> prefixes(List<String> p){
   List<String> out=List.copyOf(Objects.requireNonNull(p,"code prefixes"));
   if(out.size()>200||out.stream().distinct().count()!=out.size())throw new IllegalArgumentException("code prefixes");
   for(String s:out)if(!PREFIX.matcher(s).matches())throw new IllegalArgumentException("code prefix");
   return out;
  }
  /** The names under which each rule is read from request parameters or a facility setting, in the order of the record. */
  public static final List<String> PARAMETERS=List.of("newVisitRule","leftBeforeSeenHours","earlyDeathHours","lateDeathHours","diagnosisCodeSystem","deliveryCodePrefixes","obstetricCodePrefixes","censusMethod");
  /**
   * The rules from named values (request parameters, or facility settings the caller has read). A name that is absent, null or blank takes the value
   * of {@link StatisticsAreas#DEFAULTS}. Hours are whole numbers in the bounds of the record; a code list is comma-separated, and "-" means an empty
   * list (told apart from "absent"). A name not in {@link #PARAMETERS}, or a value that is present but invalid, is refused with an
   * IllegalArgumentException naming the parameter: it is never silently replaced by the default.
   */
  public static Settings fromParameters(Map<String,String> values){
   Map<String,String> v=values==null?Map.of():values;
   for(String k:v.keySet())if(k==null||!PARAMETERS.contains(k))throw new IllegalArgumentException("unknown statistics setting: "+k);
   Settings d=DEFAULTS;
   String rule=text(v,"newVisitRule",d.newVisitRule());
   if(!NEW_VISIT_RULES.contains(rule))throw new IllegalArgumentException("invalid statistics setting: newVisitRule");
   int lwbs=hours(v,"leftBeforeSeenHours",d.leftBeforeSeenHours(),1,168),early=hours(v,"earlyDeathHours",d.earlyDeathHours(),1,719),late=hours(v,"lateDeathHours",d.lateDeathHours(),2,720);
   if(late<=early)throw new IllegalArgumentException("invalid statistics setting: lateDeathHours must be greater than earlyDeathHours");
   String system=text(v,"diagnosisCodeSystem",d.diagnosisCodeSystem());
   if(!CODE_SYSTEMS.contains(system))throw new IllegalArgumentException("invalid statistics setting: diagnosisCodeSystem");
   String census=text(v,"censusMethod",d.censusMethod());
   if(!CENSUS_METHODS.contains(census))throw new IllegalArgumentException("invalid statistics setting: censusMethod");
   return new Settings(rule,lwbs,early,late,system,codes(v,"deliveryCodePrefixes",d.deliveryCodePrefixes()),codes(v,"obstetricCodePrefixes",d.obstetricCodePrefixes()),census);
  }
  private static String present(Map<String,String> v,String k){String s=v.get(k);return s==null||s.isBlank()?null:s.strip();}
  private static String text(Map<String,String> v,String k,String fallback){String s=present(v,k);return s==null?fallback:s;}
  private static int hours(Map<String,String> v,String k,int fallback,int min,int max){
   String s=present(v,k);if(s==null)return fallback;
   if(!s.matches("[0-9]{1,4}"))throw new IllegalArgumentException("invalid statistics setting: "+k);
   int n=Integer.parseInt(s);
   if(n<min||n>max)throw new IllegalArgumentException("invalid statistics setting: "+k+" must be between "+min+" and "+max);
   return n;
  }
  /** A list of code prefixes from the settings. Absent keeps the default; "-" means an empty list on purpose. */
  private static List<String> codes(Map<String,String> v,String k,List<String> fallback){
   String s=present(v,k);if(s==null)return fallback;
   if(s.equals("-"))return List.of();
   List<String> out=new ArrayList<>();
   for(String part:s.split(",",-1)){
    String c=part.strip();
    if(!PREFIX.matcher(c).matches()||out.contains(c))throw new IllegalArgumentException("invalid statistics setting: "+k);
    out.add(c);
   }
   if(out.size()>200)throw new IllegalArgumentException("invalid statistics setting: "+k);
   return out;
  }
  /** The rules as named values, the inverse of {@link #fromParameters}: for reporting which rules the figures were computed with. */
  public Map<String,String> toParameters(){
   Map<String,String> m=new LinkedHashMap<>();
   m.put("newVisitRule",newVisitRule);m.put("leftBeforeSeenHours",Integer.toString(leftBeforeSeenHours));
   m.put("earlyDeathHours",Integer.toString(earlyDeathHours));m.put("lateDeathHours",Integer.toString(lateDeathHours));
   m.put("diagnosisCodeSystem",diagnosisCodeSystem);
   m.put("deliveryCodePrefixes",deliveryCodePrefixes.isEmpty()?"-":String.join(",",deliveryCodePrefixes));
   m.put("obstetricCodePrefixes",obstetricCodePrefixes.isEmpty()?"-":String.join(",",obstetricCodePrefixes));
   m.put("censusMethod",censusMethod);
   return Collections.unmodifiableMap(m);
  }
 }
 /**
  * Calendar-year new visits, 24 hours for left before being seen, deaths within 24 and 48 hours of admission, and the ICD-10 delivery categories
  * (O80 to O84) and obstetric chapter (O, with A34 obstetrical tetanus). Each is a standard default for the hospital to confirm.
  */
 public static final Settings DEFAULTS=new Settings("CALENDAR_YEAR",24,24,48,"ICD-10",List.of("O80","O81","O82","O83","O84"),List.of("O","A34"));

 private static final List<StatArea> ALL=all(DEFAULTS);
 /** outpatient, triage, inpatient, mortality, maternity, laboratory, imaging, quality, with the default counting rules. */
 public static List<StatArea> all(){return ALL;}
 /** The same areas with a facility's own counting rules. */
 public static List<StatArea> all(Settings s){
  Objects.requireNonNull(s,"settings");
  return List.of(new OutpatientArea(s),new TriageArea(),new InpatientArea(s),new MortalityArea(s),new MaternityArea(s),new LaboratoryArea(),new ImagingArea(),new ClinicalQualityArea());
 }
}
