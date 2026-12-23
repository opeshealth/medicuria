package org.medicuria.triage;

/** A new arrival, triage case or queue entry for a patient who is marked as having died: 409 patient_deceased. A wrong mark is corrected in the patient's registration record. */
public final class TriagePatientDeceased extends RuntimeException {
 private static final long serialVersionUID=1L;
 static final String CODE=org.medicuria.registration.api.DeathMarks.REFUSAL;
 public TriagePatientDeceased(){super(CODE,null,false,false);}
}
