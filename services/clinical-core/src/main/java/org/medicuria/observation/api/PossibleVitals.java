package org.medicuria.observation.api;

import java.math.BigDecimal;
import java.util.Map;

/**
 * The readings no living person can have (launch tests T1 and IP2: a temperature of 55 at triage and of 50 on the ward round were recorded). The one rule
 * of every door that records a vital sign: triage, ward round, nurse, ward record, device. These are limits of the human body and of the instruments, the
 * same in every hospital, so they are not settings; what counts as abnormal stays the hospital's own ranges. A value inside these limits may still be
 * extreme (a pulse of 0 in an arrest, a newborn in distress who breathes 96 times a minute) and is recorded as written. The web forms keep the same figures in apps/web/lib/triage-vitals.mjs (POSSIBLE).
 */
public final class PossibleVitals {
 private PossibleVitals(){}
 private record Limit(BigDecimal low,BigDecimal high){}
 private static Limit of(String low,String high){return new Limit(new BigDecimal(low),new BigDecimal(high));}
 private static final Limit SATURATION=of("0","100");
 private static final Map<String,Limit> LIMITS=Map.of(
  "BODY_TEMPERATURE",of("20","45"),"BP_SYSTOLIC",of("0","300"),"BP_DIASTOLIC",of("0","200"),"HEART_RATE",of("0","300"),
  "RESPIRATORY_RATE",of("0","150"),"SPO2",SATURATION,"SPO2_ROOM_AIR",SATURATION,"SPO2_ON_OXYGEN",SATURATION);
 /** True for a vital sign whose number lies outside what a body can have. Other measurements, and values that are not a number, are not judged here. */
 public static boolean impossible(String code,String value){
  Limit limit=code==null?null:LIMITS.get(code);
  if(limit==null||value==null)return false;
  BigDecimal n;
  try{n=new BigDecimal(value.trim().replace(',','.'));}catch(NumberFormatException notANumber){return false;}
  return n.compareTo(limit.low())<0||n.compareTo(limit.high())>0;
 }
}
