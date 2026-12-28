package org.medicuria.triage;
import java.math.BigDecimal;
import java.util.Map;
/**
 * The readings no living person can have (launch test T1: a temperature of 55 or a saturation of 150 % was recorded once "confirmed").
 * These are limits of the human body and of the instruments, the same in every hospital, so they are not settings; what counts as abnormal
 * stays the hospital's own ranges. A value inside these limits may still be extreme (a pulse of 0 in an arrest) and is recorded as written.
 * The web form keeps the same figures in apps/web/lib/triage-vitals.mjs (POSSIBLE).
 */
final class TriageVitalLimits {
 private TriageVitalLimits(){}
 private record Limit(BigDecimal low,BigDecimal high){}
 private static Limit of(String low,String high){return new Limit(new BigDecimal(low),new BigDecimal(high));}
 private static final Limit SATURATION=of("0","100");
 private static final Map<String,Limit> LIMITS=Map.of(
  "BODY_TEMPERATURE",of("20","45"),"BP_SYSTOLIC",of("0","300"),"BP_DIASTOLIC",of("0","200"),"HEART_RATE",of("0","300"),
  "RESPIRATORY_RATE",of("0","80"),"SPO2",SATURATION,"SPO2_ROOM_AIR",SATURATION,"SPO2_ON_OXYGEN",SATURATION);
 /** Refuses a vital sign whose number lies outside what a body can have. Other measurements, and values that are not a number, are not judged here. */
 static void requirePossible(TriageCase.Observation obs){
  Limit limit=LIMITS.get(obs.code());
  if(limit==null)return;
  BigDecimal n;
  try{n=new BigDecimal(obs.value().trim().replace(',','.'));}catch(NumberFormatException notANumber){return;}
  if(n.compareTo(limit.low())<0||n.compareTo(limit.high())>0)throw new IllegalArgumentException("observation value impossible");
 }
}
