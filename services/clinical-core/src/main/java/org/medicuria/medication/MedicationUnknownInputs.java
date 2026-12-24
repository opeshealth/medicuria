package org.medicuria.medication;

import java.sql.*;
import java.util.*;
import java.util.regex.Pattern;
import org.medicuria.medication.MedicationPorts.*;
import org.medicuria.safety.*;
import org.medicuria.safety.PatientSafetyState.Snapshot;
import org.medicuria.security.TrustedAccessContext;
import org.medicuria.workflowrules.*;

/**
 * Safety information that is missing or unknown when a prescription is signed (V1217; owner, 22 December 2026: the doctor has the final say on
 * treatment and no step may block care). The rules still run and still warn. The same prescriber may go on by naming exactly what is missing; that is
 * kept on the order's append-only assessment. Never a second person. A known conflict is not "missing": a rule that fired keeps its own answer.
 */
final class MedicationUnknownInputs {
 private MedicationUnknownInputs(){}
 /** M07's input id, as the reviewed rule packages name it. */
 static final String ALLERGY_STATUS="m07.allergy_status";
 private static final String NOT_EVALUATED="INDETERMINATE",RULE="rule:";
 private static final Pattern ID=Pattern.compile("^[A-Za-z0-9][A-Za-z0-9_.:\\-]{0,159}$");

 static boolean allowed(Connection c,TrustedAccessContext a) throws SQLException {return WorkflowRules.on(c,a,WorkflowRule.PRESCRIPTION_UNKNOWN_INPUTS_DOCTOR_MAY_PROCEED);}
 /** What the prescriber named, checked for shape; null means nothing was named. */
 static SortedSet<String> named(Collection<String> ids){
  SortedSet<String> out=new TreeSet<>();
  if(ids==null)return out;
  if(ids.size()>64)throw new SafetyRefused("invalid_request");
  for(String id:ids){if(id==null||!ID.matcher(id).matches())throw new SafetyRefused("invalid_request");out.add(id);}
  return out;
 }
 /** A rule that could not be decided because a value it needs is missing (weight, age, kidney function ...). */
 static boolean undecided(Evaluation e){return e!=null&&e.verdict()==Verdict.REVIEW_REQUIRED&&!e.overridable()&&e.findings().stream().anyMatch(f->NOT_EVALUATED.equals(f.severity()));}
 /** A rule that found something, beyond plain information: this is known, so it keeps its own reason or refusal. */
 static boolean fired(Evaluation e){return e!=null&&e.findings().stream().anyMatch(f->!NOT_EVALUATED.equals(f.severity())&&!"INFO".equals(f.severity()));}
 /** Everything that is missing: inputs never recorded, inputs out of date, and rules that could not be decided ("rule:" and the finding code). */
 static List<String> gaps(Snapshot s,Evaluation e){
  SortedSet<String> out=new TreeSet<>(s.missingInputIds());out.addAll(s.staleInputIds());
  if(undecided(e))for(Finding f:e.findings())if(NOT_EVALUATED.equals(f.severity()))out.add(RULE+f.code());
  return List.copyOf(out);
 }
}
