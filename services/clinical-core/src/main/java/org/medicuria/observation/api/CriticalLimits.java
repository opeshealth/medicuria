package org.medicuria.observation.api;

import java.math.BigDecimal;
import java.sql.*;
import java.time.LocalDate;
import java.util.*;

/**
 * M06 public read for other modules: the hospital's critical limits in force, and which of them applies to a patient of a given age. The limits are the
 * ones the hospital entered and activated; none is known here, and a sign without a limit is never judged. Runs on the caller's scoped connection.
 */
public final class CriticalLimits {
 private CriticalLimits(){}
 /** {@code fromMonths} (included) to {@code toMonths} (excluded) is the age it is for (V1237); both null: every age. A bound that is not set is null. */
 public record Limit(UUID policyId,String code,String unit,BigDecimal lower,BigDecimal upper,Integer fromMonths,Integer toMonths){
  boolean everyAge(){return fromMonths==null;}
  boolean covers(int months){return !everyAge()&&months>=fromMonths&&months<toMonths;}
  public boolean breachedBy(BigDecimal v){return lower!=null&&v.compareTo(lower)<0||upper!=null&&v.compareTo(upper)>0;}
 }
 /** Every critical limit in force. Empty means the hospital has entered none. */
 public static List<Limit> inForce(Connection c) throws SQLException {
  List<Limit> out=new ArrayList<>();
  try(PreparedStatement s=c.prepareStatement("SELECT policy_id,observation_code,unit,lower_bound,upper_bound,age_from_months,age_to_months FROM observation_policy_versions "
    +"WHERE policy_kind='CRITICAL' AND status='ACTIVE' ORDER BY observation_code,unit,age_from_months NULLS FIRST LIMIT 500")){
   s.setQueryTimeout(5);
   try(ResultSet r=s.executeQuery()){while(r.next())out.add(new Limit(r.getObject(1,UUID.class),r.getString(2),r.getString(3),r.getBigDecimal(4),r.getBigDecimal(5),(Integer)r.getObject(6),(Integer)r.getObject(7)));}
  }
  return out;
 }
 /**
  * The limits that apply at this age: for each code and unit the one entered for the age, else the one for every age. When the age is not recorded,
  * the one for every age, and where the hospital entered only limits by age all of them, so a value is rather looked at once too often than missed.
  */
 public static List<Limit> forAge(List<Limit> all,Integer months){
  Map<String,List<Limit>> by=new LinkedHashMap<>();
  for(Limit l:all)by.computeIfAbsent(l.code()+"\u001f"+l.unit(),k->new ArrayList<>()).add(l);
  List<Limit> out=new ArrayList<>();
  for(var same:by.values()){
   var aged=months==null?List.<Limit>of():same.stream().filter(l->l.covers(months)).toList();
   var every=same.stream().filter(Limit::everyAge).toList();
   out.addAll(!aged.isEmpty()?aged:!every.isEmpty()?every:months==null?same:List.of());
  }
  return out;
 }
 /** Whole months of life after that many days. */
 public static Integer months(Integer ageInDays){return ageInDays==null?null:(int)(ageInDays*12L*400/146097);}
 /** The limits of the patient on that day; the age is the one registration recorded. */
 public static List<Limit> of(Connection c,UUID patient,LocalDate on) throws SQLException {
  var all=inForce(c);
  if(all.stream().allMatch(Limit::everyAge))return all;
  return forAge(all,months(org.medicuria.registration.api.PatientAgeSexReads.of(c,patient).ageInDays(on)));
 }
 /** Whether a limit is meant for a reading: the same unit and code; a limit on SPO2 also reads the room-air and on-oxygen values. */
 public static boolean judges(Limit l,String code,String unit){return judges(l.code(),l.unit(),code,unit);}
 public static boolean judges(String limitCode,String limitUnit,String code,String unit){
  return limitUnit.equals(unit)&&(limitCode.equals(code)||limitCode.equals("SPO2")&&code.startsWith("SPO2_"));
 }
}
