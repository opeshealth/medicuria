package org.medicuria.statistics;

import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;

/** Breakdown keys and the fixed age and sex groups of the statistics contract (docs/statistics/STATISTICS_CONTRACT.md). */
public final class StatDims {
 private StatDims(){}
 /** The only breakdown keys a row may carry. */
 public static final Set<String> KEYS=Set.of("service","ward","clinic","ageBand","sex","outcome","category","code","codeSystem","modality","priority","product","unit","currency","payer","facility","status","date","rank");
 /** Age bands in reporting order; the age is the age at the event date. */
 public static final List<String> AGE_BANDS=List.of("0-28d","29d-11m","1-4","5-14","15-24","25-49","50-64","65+","unknown");
 /** The only two sexes (owner decision 2026-12-13). A record with no recorded sex is in no sex row: it is counted in the area's "sex not recorded" quality figure. */
 public static final List<String> SEXES=List.of("female","male");

 /** Ordered, unmodifiable map; rejects keys outside the contract's breakdown key list, a repeated key and an odd argument count. A null value is written as "unknown". */
 public static Map<String,String> of(String... keyValuePairs){
  if(keyValuePairs==null||keyValuePairs.length%2!=0)throw new IllegalArgumentException("breakdown needs key and value pairs");
  Map<String,String> m=new LinkedHashMap<>();
  for(int i=0;i<keyValuePairs.length;i+=2){
   String k=keyValuePairs[i],v=keyValuePairs[i+1];
   if(k==null||!KEYS.contains(k))throw new IllegalArgumentException("breakdown key not in the contract: "+k);
   if(m.putIfAbsent(k,v==null?"unknown":v)!=null)throw new IllegalArgumentException("breakdown key repeated: "+k);
  }
  return Collections.unmodifiableMap(m);
 }

 /** The age group of a whole number of years. The bounds are part of the statistics contract, so changing one changes every past comparison. */
 private static String byYears(long years){
  if(years<0)return "unknown";
  if(years<1)return "29d-11m";
  if(years<5)return "1-4";
  if(years<15)return "5-14";
  if(years<25)return "15-24";
  if(years<50)return "25-49";
  if(years<65)return "50-64";
  return "65+";
 }
 /**
  * Contract bands; "unknown" when neither a date of birth nor an estimated age is known, when there is no event date, or when the birth date is after the event.
  * The date of birth wins over the estimate. An estimated age of 0 years is "29d-11m": an estimate in whole years cannot place a child in the first 28 days.
  */
 public static String ageBand(LocalDate dateOfBirth,Integer estimatedAgeYears,LocalDate eventDate){
  if(dateOfBirth!=null){
   if(eventDate==null||dateOfBirth.isAfter(eventDate))return "unknown";
   if(ChronoUnit.DAYS.between(dateOfBirth,eventDate)<=28)return "0-28d";
   return byYears(ChronoUnit.YEARS.between(dateOfBirth,eventDate));
  }
  if(estimatedAgeYears!=null)return byYears(estimatedAgeYears);
  return "unknown";
 }
 /**
  * female or male from the stored administrative sex (the word or its one-letter code, any case); null when no sex is recorded. A value that is
  * neither (an empty field, or a legacy history value) is null too: a sex is never invented, and null is never written as a sex breakdown.
  */
 public static String sex(String administrativeSex){
  if(administrativeSex==null)return null;
  return switch(administrativeSex.strip().toLowerCase(Locale.ROOT)){
   case "female","f"->"female";
   case "male","m"->"male";
   default->null;
  };
 }
 /**
  * SQL fragment (PostgreSQL) giving the contract age band from a date-of-birth expression, an estimated-age expression and an event-date expression.
  * It answers exactly as {@link #ageBand}. The three arguments are SQL written by the area, never caller input: dobExpr and eventDateExpr must be of type
  * date (turn an instant into a local date with AT TIME ZONE first), estimatedAgeExpr a whole number of years; pass "NULL" for one the table does not have.
  */
 public static String ageBandSql(String dobExpr,String estimatedAgeExpr,String eventDateExpr){
  if(dobExpr==null||dobExpr.isBlank()||estimatedAgeExpr==null||estimatedAgeExpr.isBlank()||eventDateExpr==null||eventDateExpr.isBlank())throw new IllegalArgumentException("age band expressions required");
  String d="("+dobExpr+")::date",a="("+estimatedAgeExpr+")::int",e="("+eventDateExpr+")::date";
  return "(CASE WHEN "+d+" IS NOT NULL THEN (CASE WHEN "+e+" IS NULL OR "+d+">"+e+" THEN 'unknown' WHEN ("+e+"-"+d+")<=28 THEN '0-28d' ELSE "+yearsSql("date_part('year',age("+e+","+d+"))")+" END)"
   +" WHEN "+a+" IS NOT NULL THEN (CASE WHEN "+a+"<0 THEN 'unknown' ELSE "+yearsSql(a)+" END) ELSE 'unknown' END)";
 }
 private static String yearsSql(String y){
  return "(CASE WHEN "+y+"<1 THEN '29d-11m' WHEN "+y+"<5 THEN '1-4' WHEN "+y+"<15 THEN '5-14' WHEN "+y+"<25 THEN '15-24' WHEN "+y+"<50 THEN '25-49' WHEN "+y+"<65 THEN '50-64' ELSE '65+' END)";
 }
}
