package org.medicuria.triage;
import org.medicuria.observation.api.PossibleVitals;
/** Triage refuses a reading no living person can have (launch test T1). The figures are the one rule of every vital-sign door: {@link PossibleVitals}. */
final class TriageVitalLimits {
 private TriageVitalLimits(){}
 /** Refuses a vital sign whose number lies outside what a body can have. Other measurements, and values that are not a number, are not judged here. */
 static void requirePossible(TriageCase.Observation obs){
  if(PossibleVitals.impossible(obs.code(),obs.value()))throw new IllegalArgumentException("observation value impossible");
 }
}
