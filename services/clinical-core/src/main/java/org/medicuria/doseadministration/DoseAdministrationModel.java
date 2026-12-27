package org.medicuria.doseadministration;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.safety.SafetyRefused;

/**
 * M09 data shapes and the shape of the governed administration policy. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * Standards shape the model only: HL7 FHIR R4 MedicationAdministration, the "five rights" and the independent double-check, ISMP high-alert conventions as configuration flags.
 * No value here is clinical: which units, routes, reason codes, windows and witness rules apply is the content owner's reviewed policy, and an absent policy refuses.
 * Two choices have an install default the policy may replace: the list of body sites and the bedside witness PIN (V1161).
 */
public final class DoseAdministrationModel {
 private DoseAdministrationModel(){}
 public static final String MODULE="M09",INPUT_ID="m09.dose_event",ENTITY_TYPE="medication_dose",AGGREGATE="medication_dose";
 public static final String EVENT_GIVEN="MedicationAdministered",EVENT_NOT_GIVEN="MedicationDoseNotAdministered",EVENT_CORRECTED="MedicationAdministrationCorrected",EVENT_COUNTERSIGNED="MedicationAdministrationCorrectionCountersigned";
 public static final Set<String> NOT_GIVEN=Set.of("OMITTED","REFUSED","HELD"),ENTRY_MODES=Set.of("REALTIME","LATE","DOWNTIME"),PURPOSES=Set.of("ADMINISTRATION","CORRECTION"),CORRECTION_KINDS=Set.of("AMEND","ENTERED_IN_ERROR");
 public static final String CAP_READ="medication:read",CAP_CHECK="medication:check",CAP_ADMINISTER="medication:administer",CAP_OUTCOME="medication:dose:outcome",CAP_WITNESS="medication:witness",CAP_CORRECT="medication:correct",CAP_PROPOSE="medication:policy:propose",CAP_APPROVE="medication:policy:approve";
 static final Pattern SYSTEM=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{0,199}$"),CODE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._\\-]{0,63}$"),REF=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{5,255}$"),TOKEN=Pattern.compile("^[A-Z][A-Z0-9_]{1,63}$");
 static final Pattern REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$"),INPUT=Pattern.compile("^[a-z][a-z0-9_.]{2,63}$"),DOSE=Pattern.compile("^(?:0|[1-9][0-9]{0,11})(?:\\.[0-9]{1,6})?$");

 public record Coded(String system,String code){}
 public record CheckInput(UUID doseId,UUID patientId,long orderVersion,String identityMethod,String scanRef,Coded medication,BigDecimal doseValue,Coded unit,Coded route,String scanUnavailableReason,Instant givenAt,boolean alreadyGiven){
  /** givenAt: when the dose was given, for a dose that is checked and typed in afterwards; null, as older phones send, means now.
   * alreadyGiven: the nurse states that the dose WAS given at that time, also when that was after the late limit: it is then recorded as given late. */
  public CheckInput(UUID doseId,UUID patientId,long orderVersion,String identityMethod,String scanRef,Coded medication,BigDecimal doseValue,Coded unit,Coded route,String scanUnavailableReason){this(doseId,patientId,orderVersion,identityMethod,scanRef,medication,doseValue,unit,route,scanUnavailableReason,null,false);}
  public CheckInput(UUID doseId,UUID patientId,long orderVersion,String identityMethod,String scanRef,Coded medication,BigDecimal doseValue,Coded unit,Coded route){this(doseId,patientId,orderVersion,identityMethod,scanRef,medication,doseValue,unit,route,null);}
 }
 /** Why a scan could not be made. A manual check needs one of these, and a second person. A scan that did not match is not a reason. */
 public static final Set<String> SCAN_UNAVAILABLE=Set.of("SCANNER_UNAVAILABLE","WRISTBAND_UNREADABLE","PRODUCT_CODE_UNREADABLE","VERIFICATION_SERVICE_UNAVAILABLE");
 public record WitnessInput(UUID doseId,UUID patientId,String purpose,UUID checkId){}
 public record AdministerInput(UUID doseId,UUID patientId,UUID checkId,long orderVersion,long safetyRevision,Coded medication,BigDecimal doseValue,Coded unit,Coded route,Coded site,Instant occurredAt,UUID witnessAttestationId,String entryMode,String lateReasonCode,String downtimeRef){}
 /** What the nurse adds when a dose was given, exactly as typed (V1161). Null means not entered. productExpiry is YYYY-MM or YYYY-MM-DD. */
 public record EntryDetails(String batchNumber,String productExpiry,String rate,Integer painScore,String wastedAmount,String comment,String suppliedBy){
  public EntryDetails(String batchNumber,String productExpiry,String rate,Integer painScore,String wastedAmount,String comment){this(batchNumber,productExpiry,rate,painScore,wastedAmount,comment,null);}
  static final EntryDetails NONE=new EntryDetails(null,null,null,null,null,null);
  boolean valid(){return text(batchNumber,64)&&(productExpiry==null||EXPIRY.matcher(productExpiry).matches())&&text(rate,60)&&(painScore==null||painScore>=0&&painScore<=10)&&text(wastedAmount,60)&&text(comment,NOTE_MAX)&&(suppliedBy==null||SUPPLIERS.contains(suppliedBy));}
  /** Who the medicine came from (V1240): the hospital, or the family who bought it. */
  static final Set<String> SUPPLIERS=Set.of("HOSPITAL","FAMILY");
 }
 /** Written by the phone gateway on a dose that a phone sent (V1572). */
 static final String PHONE="PHONE";
 private static final Pattern VEIN=Pattern.compile("^(IV($|[^A-Z])|INTRAVEN|47625008$)"),
  INJECTION=Pattern.compile("^((IM|SC|ID|IO)($|[^A-Z])|INTRAMUSC|SUBCUT|INTRADERM|PARENTER|78421000$|34206005$|372464004$)");
 /** The place on the body is asked for a drip or an injection when the hospital's list has a place for it. The same rule as the web (route-use.mjs); a route nobody recognises asks nothing. */
 static boolean siteAsked(Policy p,Coded route){
  String r=route==null?"":route.code().toUpperCase(Locale.ROOT),use=VEIN.matcher(r).find()?"VEIN":INJECTION.matcher(r).find()?"INJECTION":null;
  return use!=null&&p.administrationSites().stream().anyMatch(s->s.uses().contains(use));
 }
 static final int NOTE_MAX=500;
 private static final Pattern EXPIRY=Pattern.compile("^20[0-9]{2}-(0[1-9]|1[0-2])(-(0[1-9]|[12][0-9]|3[01]))?$");
 /** Optional typed text: absent, or not blank, within max characters and without control characters. */
 static boolean text(String s,int max){return s==null||!s.isBlank()&&s.length()<=max&&s.chars().noneMatch(ch->ch<32||ch==127);}
 static String strip(String s){return s==null?null:s.strip();}
 /** The bedside witness: the second person's identity and the sign-in service's proof that they typed their own PIN for this check. */
 public record BedsideWitnessInput(UUID doseId,UUID patientId,UUID checkId,UUID witnessId,String pinProof){}
 public record NotGivenInput(UUID doseId,UUID patientId,long orderVersion,String outcome,String reasonCode,String escalationRef,Instant reviewAt,Instant occurredAt){}
 public record CorrectionInput(String kind,String reasonCode,BigDecimal doseValue,Coded unit,Coded route,Coded site,Instant occurredAt,UUID witnessAttestationId){}

 /** Decimal doses travel as strings so nothing is lost to binary floating point. Refuses signs, exponents and zero; carries no notion of a clinically valid dose. */
 public static BigDecimal parseDose(String s){
  if(s==null||!DOSE.matcher(s).matches())throw new SafetyRefused("invalid_dose_value");
  BigDecimal d=new BigDecimal(s);
  if(d.signum()<=0)throw new SafetyRefused("invalid_dose_value");
  return new BigDecimal(d.stripTrailingZeros().toPlainString());
 }
 static boolean valid(Coded c){return c!=null&&c.system()!=null&&SYSTEM.matcher(c.system()).matches()&&c.code()!=null&&CODE.matcher(c.code()).matches();}

 /** The reviewed, versioned policy. Every clinical field is required: there is no default for any of them. labels, administrationSites and bedsideWitnessPin are optional. */
 public record Policy(int version,List<String> requiredSafetyInputIds,Set<String> identityMethods,Set<String> manualIdentityMethods,Set<String> doseUnitSystems,Set<String> routeSystems,Set<String> siteSystems,
                      long checkValidSeconds,long earlyToleranceSeconds,long lateToleranceSeconds,long lateEntryAfterSeconds,Set<String> witnessRequiredFlags,boolean correctionWitnessRequired,
                      Set<String> requiredPrivilegeCodes,Map<String,Set<String>> reasonCodes,Set<String> escalationRequiredOutcomes,String downtimeProcedureRef,Map<String,Map<String,String>> labels,
                      List<Site> administrationSites,boolean bedsideWitnessPin){
  public Policy(int version,List<String> requiredSafetyInputIds,Set<String> identityMethods,Set<String> manualIdentityMethods,Set<String> doseUnitSystems,Set<String> routeSystems,Set<String> siteSystems,
                long checkValidSeconds,long earlyToleranceSeconds,long lateToleranceSeconds,long lateEntryAfterSeconds,Set<String> witnessRequiredFlags,boolean correctionWitnessRequired,
                Set<String> requiredPrivilegeCodes,Map<String,Set<String>> reasonCodes,Set<String> escalationRequiredOutcomes,String downtimeProcedureRef){
   this(version,requiredSafetyInputIds,identityMethods,manualIdentityMethods,doseUnitSystems,routeSystems,siteSystems,checkValidSeconds,earlyToleranceSeconds,lateToleranceSeconds,lateEntryAfterSeconds,witnessRequiredFlags,correctionWitnessRequired,requiredPrivilegeCodes,reasonCodes,escalationRequiredOutcomes,downtimeProcedureRef,Map.of(),DEFAULT_SITES,true);
  }
  /**
   * The outcomes for which the nurse must type a message reference and a time. A dose that was not given (OMITTED, for example because the medicine is not there) never
   * needs them, also under a policy approved earlier that names it: the record itself sends the doctor a report (hospital setting m10.doctorReport.doseNotGiven, on by default).
   */
  Set<String> typedReferenceOutcomes(){
   Set<String> out=new TreeSet<>(escalationRequiredOutcomes);out.remove("OMITTED");return out;
  }
 }
 private static final Set<String> POLICY_KEYS=Set.of("requiredSafetyInputIds","identityMethods","manualIdentityMethods","doseUnitSystems","routeSystems","siteSystems","checkValidSeconds","earlyToleranceSeconds","lateToleranceSeconds","lateEntryAfterSeconds","witnessRequiredFlags","correctionWitnessRequired","requiredPrivilegeCodes","reasonCodes","escalationRequiredOutcomes","downtimeProcedureRef");
 private static final Set<String> REASON_KEYS=Set.of("OMITTED","REFUSED","HELD","CORRECTION","LATE");
 /** Optional, part of the reviewed policy: the staff-facing wording of each identity method and reason code, {"CODE":{"en":"...","fr":"..."}}. A code without wording is shown as its code. */
 static final String LABELS="labels";
 /** Optional policy settings with an install default (drawing 3-nurse): the list of sites, and whether a witness may confirm at the bedside with their PIN. */
 static final String SITES="administrationSites",BEDSIDE_WITNESS_PIN="bedsideWitnessPin",SITE_SYSTEM="urn:medicuria:m09:administration-site";
 /** One place on the body or the drip. uses says for which routes it is offered: VEIN (into the vein) and INJECTION (any other injection). */
 public record Site(String code,String en,String fr,Set<String> uses){}
 static final Set<String> SITE_USES=Set.of("VEIN","INJECTION");
 /** The drawn list and order, used until the hospital's policy names its own. */
 static final List<Site> DEFAULT_SITES=List.of(
  new Site("EXISTING_DRIP_LINE","Existing drip line","Perfusion déjà en place",Set.of("VEIN")),
  new Site("LEFT_ARM","Left arm","Bras gauche",SITE_USES),new Site("RIGHT_ARM","Right arm","Bras droit",SITE_USES),
  new Site("ABDOMEN","Abdomen","Abdomen",Set.of("INJECTION")),new Site("THIGH","Thigh","Cuisse",Set.of("INJECTION")));
 private static List<Site> sites(Object o){
  if(!(o instanceof List<?> l)||l.isEmpty()||l.size()>64)throw bad();
  Map<String,Site> out=new LinkedHashMap<>();
  for(Object x:l){
   if(!(x instanceof Map<?,?> m)||!m.keySet().equals(Set.of("code","en","fr","uses"))||!(m.get("code") instanceof String code)||!TOKEN.matcher(code).matches())throw bad();
   Set<String> uses=strings(m.get("uses"),TOKEN,1,SITE_USES.size());
   if(!SITE_USES.containsAll(uses)||out.put(code,new Site(code,words(m.get("en")),words(m.get("fr")),Set.copyOf(uses)))!=null)throw bad();
  }
  return List.copyOf(out.values());
 }
 /** Staff-facing wording inside the policy. */
 private static String words(Object o){
  if(!(o instanceof String w)||!text(w,120)||w.indexOf('<')>=0||w.indexOf('>')>=0)throw bad();
  return w.strip();
 }

 private static SafetyRefused bad(){return new SafetyRefused("invalid_policy");}
 private static LinkedHashSet<String> strings(Object o,Pattern p,int min,int max){
  if(!(o instanceof List<?> l)||l.size()<min||l.size()>max)throw bad();
  LinkedHashSet<String> out=new LinkedHashSet<>();
  for(Object x:l){if(!(x instanceof String s)||!p.matcher(s).matches()||!out.add(s))throw bad();}
  return out;
 }
 private static long seconds(Object o,long min){if(!(o instanceof Long v)||v<min||v>31536000L)throw bad();return v;}
 /** Shape validation only. Meaning belongs to the clinical content owner. */
 public static Policy parsePolicy(int version,Map<String,Object> p){
  if(p==null)throw bad();
  Set<String> keys=new HashSet<>(p.keySet());keys.removeAll(Set.of(LABELS,SITES,BEDSIDE_WITNESS_PIN));
  if(!keys.equals(POLICY_KEYS))throw bad();
  var inputs=strings(p.get("requiredSafetyInputIds"),INPUT,1,64);
  var ids=strings(p.get("identityMethods"),TOKEN,1,16);
  var manual=strings(p.get("manualIdentityMethods"),TOKEN,0,16);
  if(!ids.containsAll(manual))throw bad();
  var units=strings(p.get("doseUnitSystems"),SYSTEM,1,16);var routes=strings(p.get("routeSystems"),SYSTEM,1,16);var sites=strings(p.get("siteSystems"),SYSTEM,0,16);
  long valid=seconds(p.get("checkValidSeconds"),1),early=seconds(p.get("earlyToleranceSeconds"),0),late=seconds(p.get("lateToleranceSeconds"),0),lateEntry=seconds(p.get("lateEntryAfterSeconds"),1);
  var flags=strings(p.get("witnessRequiredFlags"),TOKEN,0,32);
  if(!(p.get("correctionWitnessRequired") instanceof Boolean cw))throw bad();
  var priv=strings(p.get("requiredPrivilegeCodes"),REASON,1,16);
  if(!(p.get("reasonCodes") instanceof Map<?,?> rc)||!rc.keySet().equals(REASON_KEYS))throw bad();
  Map<String,Set<String>> reasons=new HashMap<>();
  for(String k:REASON_KEYS)reasons.put(k,strings(rc.get(k),REASON,1,64));
  var esc=strings(p.get("escalationRequiredOutcomes"),TOKEN,0,3);
  if(!NOT_GIVEN.containsAll(esc))throw bad();
  Object dt=p.get("downtimeProcedureRef");
  if(dt!=null&&!(dt instanceof String s&&REF.matcher(s).matches()))throw bad();
  Map<String,Map<String,String>> labels=new LinkedHashMap<>();
  if(p.containsKey(LABELS)){
   if(!(p.get(LABELS) instanceof Map<?,?> lm)||lm.size()>400)throw bad();
   for(var e:lm.entrySet()){
    if(!(e.getKey() instanceof String code)||!REASON.matcher(code).matches()&&!TOKEN.matcher(code).matches())throw bad();
    if(!(e.getValue() instanceof Map<?,?> t)||!t.keySet().equals(Set.of("en","fr")))throw bad();
    Map<String,String> pair=new LinkedHashMap<>();
    for(String l:List.of("en","fr"))pair.put(l,words(t.get(l)));
    labels.put(code,pair);
   }
  }
  List<Site> siteList=p.containsKey(SITES)?sites(p.get(SITES)):DEFAULT_SITES;
  boolean bedsidePin=true;
  if(p.containsKey(BEDSIDE_WITNESS_PIN)){if(!(p.get(BEDSIDE_WITNESS_PIN) instanceof Boolean allowed))throw bad();bedsidePin=allowed;}
  return new Policy(version,List.copyOf(inputs),ids,manual,units,routes,sites,valid,early,late,lateEntry,flags,cw,priv,reasons,esc,(String)dt,Map.copyOf(labels),siteList,bedsidePin);
 }
}
