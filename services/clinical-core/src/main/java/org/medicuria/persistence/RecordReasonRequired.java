package org.medicuria.persistence;

import java.util.UUID;

/** The record is marked restricted and this person has not said why they open it: the screen asks, records the reason and reads again. Never a refusal. */
public final class RecordReasonRequired extends RuntimeException {
 public static final String CODE="reason_required";
 private final UUID patient;
 public RecordReasonRequired(UUID patient){super(CODE,null,false,false);this.patient=java.util.Objects.requireNonNull(patient);}
 public UUID patient(){return patient;}
 /** The 409 answer. The patient is named because a read by order or visit does not carry the patient the reason is about. */
 public String problem(){return "{\"status\":409,\"code\":\""+CODE+"\",\"patientId\":\""+patient+"\"}";}
}
