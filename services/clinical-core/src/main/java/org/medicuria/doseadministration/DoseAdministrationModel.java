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
 */
public final class DoseAdministrationModel {
 private DoseAdministrationModel(){}
 public static final String MODULE="M09",INPUT_ID="m09.dose_event",ENTITY_TYPE="medication_dose",AGGREGATE="medication_dose";
 public static final String EVENT_GIVEN="MedicationAdministered",EVENT_NOT_GIVEN="MedicationDoseNotAdministered",EVENT_CORRECTED="MedicationAdministrationCorrected";
 public static final Set<String> NOT_GIVEN=Set.of("OMITTED","REFUSED","HELD"),ENTRY_MODES=Set.of("REALTIME","LATE","DOWNTIME"),PURPOSES=Set.of("ADMINISTRATION","CORRECTION"),CORRECTION_KINDS=Set.of("AMEND","ENTERED_IN_ERROR");
 public static final String CAP_READ="medication:read",CAP_CHECK="medication:check",CAP_ADMINISTER="medication:administer",CAP_OUTCOME="medication:dose:outcome",CAP_WITNESS="medication:witness",CAP_CORRECT="medication:correct",CAP_PROPOSE="medication:policy:propose",CAP_APPROVE="medication:policy:approve";
 static final Pattern SYSTEM=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{0,199}$"),CODE=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9._\\-]{0,63}$"),REF=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9:/_.\\-]{5,255}$"),TOKEN=Pattern.compile("^[A-Z][A-Z0-9_]{1,63}$");
 static final Pattern REASON=Pattern.compile("^[A-Z][A-Z0-9_]{2,63}$"),INPUT=Pattern.compile("^[a-z][a-z0-9_.]{2,63}$"),DOSE=Pattern.compile("^(?:0|[1-9][0-9]{0,11})(?:\\.[0-9]{1,6})?$");

 public record Coded(String system,String code){}
 public record CheckInput(UUID doseId,UUID patientId,long orderVersion,String identityMethod,String scanRef,Coded medication,BigDecimal doseValue,Coded unit,Coded route,String scanUnavailableReason){
  public CheckInput(UUID doseId,UUID patientId,long orderVersion,String identityMethod,String scanRef,Coded medication,BigDecimal doseValue,Coded unit,Coded route){this(doseId,patientId,orderVersion,identityMethod,scanRef,medication,doseValue,unit,route,null);}
 }
 /** Why a scan could not be made. A manual check needs one of these, and a second person. A scan that did not match is not a reason. */
 public static final Set<String> SCAN_UNAVAILABLE=Set.of("SCANNER_UNAVAILABLE","WRISTBAND_UNREADABLE","PRODUCT_CODE_UNREADABLE","VERIFICATION_SERVICE_UNAVAILABLE");
 public record WitnessInput(UUID doseId,UUID patientId,String purpose,UUID checkId){}
 /** Bedside co-signature (nurse drawing, Medication round): the witness types their own staff ID and PIN on the administering nurse's screen. The PIN travels separately and is never part of a record, a hash or a log. */
 public record BedsideWitnessInput(UUID doseId,UUID patientId,UUID checkId,String witnessStaffId){
  @Override public String toString(){return "BedsideWitnessInput["+doseId+","+patientId+","+checkId+","+witnessStaffId+"]";}
 }
 /** How a witness attestation was made: under the witness's own session (their queue), or on the nurse's screen with the witness's staff ID and PIN. */
 public static final String WITNESS_OWN_SESSION="OWN_SESSION",WITNESS_BEDSIDE_PIN="BEDSIDE_PIN";
 public record AdministerInput(UUID doseId,UUID patientId,UUID checkId,long orderVersion,long safetyRevision,Coded medication,BigDecimal doseValue,Coded unit,Coded route,Coded site,Instant occurredAt,UUID witnessAttestationId,String entryMode,String lateReasonCode,String downtimeRef){}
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

 /** The reviewed, versioned policy. Every field is required: there is no default for any of them. */
 public record Policy(int version,List<String> requiredSafetyInputIds,Set<String> identityMethods,Set<String> manualIdentityMethods,Set<String> doseUnitSystems,Set<String> routeSystems,Set<String> siteSystems,
                      long checkValidSeconds,long earlyToleranceSeconds,long lateToleranceSeconds,long lateEntryAfterSeconds,Set<String> witnessRequiredFlags,boolean correctionWitnessRequired,
                      Set<String> requiredPrivilegeCodes,Map<String,Set<String>> reasonCodes,Set<String> escalationRequiredOutcomes,String downtimeProcedureRef,Map<String,Map<String,String>> labels){
  public Policy(int version,List<String> requiredSafetyInputIds,Set<String> identityMethods,Set<String> manualIdentityMethods,Set<String> doseUnitSystems,Set<String> routeSystems,Set<String> siteSystems,
                long checkValidSeconds,long earlyToleranceSeconds,long lateToleranceSeconds,long lateEntryAfterSeconds,Set<String> witnessRequiredFlags,boolean correctionWitnessRequired,
                Set<String> requiredPrivilegeCodes,Map<String,Set<String>> reasonCodes,Set<String> escalationRequiredOutcomes,String downtimeProcedureRef){
   this(version,requiredSafetyInputIds,identityMethods,manualIdentityMethods,doseUnitSystems,routeSystems,siteSystems,checkValidSeconds,earlyToleranceSeconds,lateToleranceSeconds,lateEntryAfterSeconds,witnessRequiredFlags,correctionWitnessRequired,requiredPrivilegeCodes,reasonCodes,escalationRequiredOutcomes,downtimeProcedureRef,Map.of());
  }
 }
 private static final Set<String> POLICY_KEYS=Set.of("requiredSafetyInputIds","identityMethods","manualIdentityMethods","doseUnitSystems","routeSystems","siteSystems","checkValidSeconds","earlyToleranceSeconds","lateToleranceSeconds","lateEntryAfterSeconds","witnessRequiredFlags","correctionWitnessRequired","requiredPrivilegeCodes","reasonCodes","escalationRequiredOutcomes","downtimeProcedureRef");
 private static final Set<String> REASON_KEYS=Set.of("OMITTED","REFUSED","HELD","CORRECTION","LATE");
 /** Optional, part of the reviewed policy: the staff-facing wording of each identity method and reason code, {"CODE":{"en":"...","fr":"..."}}. A code without wording is shown as its code. */
 static final String LABELS="labels";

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
  Set<String> keys=new HashSet<>(p.keySet());keys.remove(LABELS);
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
    for(String l:List.of("en","fr")){if(!(t.get(l) instanceof String w)||w.isBlank()||w.length()>120||w.chars().anyMatch(ch->ch<32||ch==127||ch=='<'||ch=='>'))throw bad();pair.put(l,w.strip());}
    labels.put(code,pair);
   }
  }
  return new Policy(version,List.copyOf(inputs),ids,manual,units,routes,sites,valid,early,late,lateEntry,flags,cw,priv,reasons,esc,(String)dt,Map.copyOf(labels));
 }
}
