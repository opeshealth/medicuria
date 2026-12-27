package org.medicuria.medication;

import java.util.*;
import org.medicuria.medication.MedicationModel.*;
import org.medicuria.safety.ContentPin;
import org.medicuria.safety.PatientSafetyState;
import org.medicuria.safety.SafetyRefused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M08 seams. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off] Every default refuses. Production adapters are integration work and carry clinical review; tests inject obviously synthetic ones.
 */
public final class MedicationPorts {
 private MedicationPorts(){}

 /** A resolved M30 formulary entry. highAlert follows the ISMP convention as a configuration flag owned by M30, never decided here; controlled is the restriction CONTROLLED of the entry. */
 public record ResolvedDrug(String display,String formSystem,String formCode,boolean highAlert,boolean active,boolean controlled){
  public ResolvedDrug(String display,String formSystem,String formCode,boolean highAlert,boolean active){this(display,formSystem,formCode,highAlert,active,false);}
 }

 /** doseLimit: whether an approved rule limits the dose of this entry; null when that is not known. False means that no dose, however high, is stopped. */
 public record EntryRoutes(String entryRoute,List<Coding> choices,List<Coding> weightUnits,Boolean doseLimit){
  public EntryRoutes(String entryRoute,List<Coding> choices,List<Coding> weightUnits){this(entryRoute,choices,weightUnits,null);}
  public EntryRoutes(String entryRoute,List<Coding> choices){this(entryRoute,choices,List.of());}
 }

 /** Drugs and codes are held by reference and validated by M30. M08 keeps no vocabulary. */
 public interface DrugReferencePort {
  ResolvedDrug resolve(TrustedAccessContext a,UUID formularyEntryId,long formularyVersion);
  /** kind is DOSE_UNIT, ROUTE, FREQUENCY, DURATION_UNIT, DISPENSE_UNIT or WEIGHT_UNIT. Refuses when the code is not accepted. */
  void validateCoding(TrustedAccessContext a,String kind,String system,String code);
  /** The route written on this entry, and the routes an order for it may carry. Empty choices: it cannot be prescribed yet. Never a suggestion: the prescriber chooses. */
  default EntryRoutes routes(TrustedAccessContext a,UUID formularyEntryId,long formularyVersion){throw new SafetyRefused("formulary_unavailable");}
  /** One consistent view of the content for one command. */
  default DrugReferencePort forDecision(TrustedAccessContext a){return this;}
 }
 public static final DrugReferencePort REFUSING_DRUGS=new DrugReferencePort(){
  @Override public ResolvedDrug resolve(TrustedAccessContext a,UUID id,long v){throw new SafetyRefused("formulary_unavailable");}
  @Override public void validateCoding(TrustedAccessContext a,String kind,String system,String code){throw new SafetyRefused("formulary_unavailable");}
 };

 public enum Verdict{PASS,REVIEW_REQUIRED,REJECT}
 public record Finding(String code,String severity,String detailRef){}
 /** contentPins is the M30 content the evaluation used. It is stored with the assessment. basis names the patient facts that produced the findings;
  * null when the evaluator does not say, and then an earlier override reason is never carried forward. */
 public record Evaluation(Verdict verdict,List<Finding> findings,boolean overridable,List<ContentPin> contentPins,String basis){
  public Evaluation(Verdict verdict,List<Finding> findings,boolean overridable,List<ContentPin> contentPins){this(verdict,findings,overridable,contentPins,null);}
  public Evaluation(Verdict verdict,List<Finding> findings,boolean overridable){this(verdict,findings,overridable,List.of());}
 }
 /** Read under the patient lock for the rules: active coded allergies as system|code, whether an active allergy has no code, and the formulary entries of other authorized or held orders. */
 public record PatientFacts(List<String> allergyCodes,boolean uncodedAllergy,List<String> activeEntryIds,PatientState state){}
 /** Age, sex and pregnancy as recorded at this hospital; null is "not recorded", never "no". daysSinceDelivery counts from the last birth recorded in the maternity register. */
 public record PatientState(Integer ageDays,Integer ageYears,String sex,Boolean pregnant,java.time.LocalDate dueDate,Integer daysSinceDelivery){
  public static final PatientState UNKNOWN=new PatientState(null,null,null,null,null,null);
  /** The names a reviewed rule may use under "patient". What is not recorded is left out, so a rule that needs it cannot be decided. */
  Map<String,Object> facts(){
   Map<String,Object> m=new HashMap<>();
   if(ageDays!=null)m.put("age_days",ageDays);if(ageYears!=null)m.put("age_years",ageYears);if(sex!=null)m.put("sex",sex);
   if(pregnant!=null)m.put("pregnant",pregnant);if(daysSinceDelivery!=null)m.put("days_since_delivery",daysSinceDelivery);
   return m;
  }
  /** What the screens show. */
  Map<String,Object> json(){return MedicationSupport.map("ageDays",ageDays,"ageYears",ageYears,"sex",sex,"pregnant",pregnant,"dueDate",dueDate==null?null:dueDate.toString(),"daysSinceDelivery",daysSinceDelivery);}
 }
 /** Reads the patient's state on the caller's scoped connection. The composition root supplies it. */
 public interface PatientStatePort {PatientState of(java.sql.Connection c,TrustedAccessContext a,UUID patient,java.time.Instant now) throws java.sql.SQLException;}
 public static final PatientStatePort NO_PATIENT_STATE=(c,a,patient,now)->PatientState.UNKNOWN;
 public record RulePackage(int version,String hash,Map<String,Object> payload){}

 /** Runs an approved rule package. Called with the snapshot read under the lock; it may miss inputs (V1217), and a rule that needs one must then say it could not be decided. No evaluator ships: an approved engine and content are Issue #71 inputs. */
 public interface RuleEvaluator {
  Evaluation evaluate(RulePackage rules,OrderContent order,PatientSafetyState.Snapshot snapshot);
  default Evaluation evaluate(RulePackage rules,OrderContent order,PatientSafetyState.Snapshot snapshot,PatientFacts patient){return evaluate(rules,order,snapshot);}
  /** Called before the patient lock, so an implementation can fetch its content then. It must not throw: a refusal belongs to evaluate. */
  default RuleEvaluator forDecision(TrustedAccessContext a,UUID formularyEntryId,long formularyVersion){return this;}
  /** The same for an order that is already authorized or held: it stays on its own formulary version. */
  default RuleEvaluator forExisting(TrustedAccessContext a,UUID formularyEntryId,long formularyVersion){return forDecision(a,formularyEntryId,formularyVersion);}
  /** Why an existing order on this version must be held (FORMULARY_RECALL or FORMULARY_SERIOUS_RESTRICTION). Empty only when the content owner answered that nothing stops it; no answer refuses. */
  default Optional<String> contentStop(TrustedAccessContext a,UUID formularyEntryId,long formularyVersion){throw new SafetyRefused("formulary_unavailable");}
 }
 public static final RuleEvaluator REFUSING_EVALUATOR=(r,o,s)->{throw new SafetyRefused("rule_evaluator_unconfigured");};
}
