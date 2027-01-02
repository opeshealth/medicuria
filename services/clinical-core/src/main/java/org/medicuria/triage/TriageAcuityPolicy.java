package org.medicuria.triage;

import java.time.Instant;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * An ACTIVE, reviewed acuity policy for one facility: the closed set of priority labels a clinician may assign, with an optional reassessment
 * interval per label. Nothing in this class encodes a triage scale, label or interval; every value comes from the maker-checker governed store, or from
 * {@link StandardAcuity} while the hospital has confirmed no list: {@code standard} is then true, and every answer that shows a priority says so.
 */
public record TriageAcuityPolicy(UUID policyId,int version,List<Label> labels,boolean standard) {
 /** A list the hospital confirmed. */
 public TriageAcuityPolicy(UUID policyId,int version,List<Label> labels){this(policyId,version,labels,false);}
 public record Label(String code,int rank,String labelEn,String labelFr,Integer reassessAfterSeconds) {}
 public TriageAcuityPolicy {
  if(policyId==null||version<1||labels==null||labels.isEmpty())throw new IllegalArgumentException("acuity policy needs labels");
  labels=List.copyOf(labels);
 }
 /** Source of the facility's ACTIVE policy. Implementations must throw (never return empty) when the store is unreachable. */
 public interface Source { Optional<TriageAcuityPolicy> active(TrustedAccessContext actor); }

 public Optional<Label> label(String code){return labels.stream().filter(l->l.code().equals(code)).findFirst();}

 /** Fail-closed: the label must exist in this policy; otherwise the priority command is refused. */
 public Label require(String code){
  return label(code).orElseThrow(()->new IllegalArgumentException("priority is not a label of the active acuity policy"));
 }

 /**
  * When the next reassessment is due for a case whose priority is {@code code}, measured from {@code basis} (the later of the last priority
  * decision and the last completed reassessment). Empty when the policy defines no interval for the label (no interval is ever assumed).
  */
 public Optional<Instant> reassessmentDueAt(String code,Instant basis){
  if(basis==null)return Optional.empty();
  return label(code).map(Label::reassessAfterSeconds).filter(Objects::nonNull).map(basis::plusSeconds);
 }

 /** Basis for the reassessment clock, derived only from the tamper-evident audit chain of the case. */
 public static Optional<Instant> reassessmentBasis(TriageCase c){
  Instant best=null;
  for(var ch:c.changes()){
   switch(ch.operation()){
    case "CLINICIAN_PRIORITY_SET","CLINICIAN_PRIORITY_REVISED","REASSESSMENT_COMPLETED"->{if(best==null||ch.at().isAfter(best))best=ch.at();}
    default->{}
   }
  }
  return Optional.ofNullable(best);
 }
}
