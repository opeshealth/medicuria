package org.medicuria.registration.api;

import java.util.Locale;
import java.util.UUID;

/**
 * M01 public read for other modules: the short record number shown for a patient (the first block of the patient reference, upper case),
 * the same number reception prints on the card and wristband (apps/web lib/registry/patient-search recordNumber). The clear-text local
 * identifiers are kept only as keyed tokens (patient_identifier_tokens), so this is the one record number other modules may show.
 */
public final class PatientRecordNumbers {
 private PatientRecordNumbers(){}
 public static String of(UUID patient){
  if(patient==null)throw new IllegalArgumentException("patient");
  return patient.toString().substring(0,8).toUpperCase(Locale.ROOT);
 }
}
