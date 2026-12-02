package org.medicuria.medication;

import java.util.*;
import org.medicuria.medication.MedicationModel.*;
import org.medicuria.safety.PatientSafetyState;
import org.medicuria.safety.SafetyRefused;
import org.medicuria.security.TrustedAccessContext;

/**
 * M08 seams. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off] Every default refuses. Production adapters are integration work and carry clinical review; tests inject obviously synthetic ones.
 */
public final class MedicationPorts {
 private MedicationPorts(){}

 /** A resolved M30 formulary entry. highAlert follows the ISMP convention as a configuration flag owned by M30, never decided here. */
 public record ResolvedDrug(String display,String formSystem,String formCode,boolean highAlert,boolean active){}

 /** Drugs and codes are held by reference and validated by M30. M08 keeps no vocabulary. */
 public interface DrugReferencePort {
  ResolvedDrug resolve(TrustedAccessContext a,UUID formularyEntryId,long formularyVersion);
  /** kind is DOSE_UNIT, ROUTE, FREQUENCY, DURATION_UNIT, DISPENSE_UNIT or WEIGHT_UNIT. Refuses when the code is not accepted. */
  void validateCoding(TrustedAccessContext a,String kind,String system,String code);
 }
 public static final DrugReferencePort REFUSING_DRUGS=new DrugReferencePort(){
  @Override public ResolvedDrug resolve(TrustedAccessContext a,UUID id,long v){throw new SafetyRefused("formulary_unavailable");}
  @Override public void validateCoding(TrustedAccessContext a,String kind,String system,String code){throw new SafetyRefused("formulary_unavailable");}
 };

 public enum Verdict{PASS,REVIEW_REQUIRED,REJECT}
 public record Finding(String code,String severity,String detailRef){}
 public record Evaluation(Verdict verdict,List<Finding> findings,boolean overridable){}
 public record RulePackage(int version,String hash,Map<String,Object> payload){}

 /** Runs an approved rule package. Called only with a complete snapshot read under the lock. No evaluator ships: an approved engine and content are Issue #71 inputs. */
 public interface RuleEvaluator { Evaluation evaluate(RulePackage rules,OrderContent order,PatientSafetyState.Snapshot snapshot); }
 public static final RuleEvaluator REFUSING_EVALUATOR=(r,o,s)->{throw new SafetyRefused("rule_evaluator_unconfigured");};
}
