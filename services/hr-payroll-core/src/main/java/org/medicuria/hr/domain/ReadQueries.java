package org.medicuria.hr.domain;

import java.util.*;
import org.medicuria.hr.domain.Domain.Violation;

/** Input checks shared by the read-only list endpoints. Pure: no database, no clock. */
public final class ReadQueries {
 private ReadQueries(){}
 /** Longest look-ahead a list accepts: ten years. A request outside 0..MAX_DAYS is refused, never clamped. */
 public static final int MAX_DAYS=3650;
 public static final Set<String> CREDENTIAL_KINDS=Set.of("LICENCE","REGISTRATION","CERTIFICATE","QUALIFICATION","SPECIALITY");

 public static void page(int page,int size){if(page<0||size<1||size>100)throw new Violation("invalid_pagination");}
 /** Null means "no expiry filter". */
 public static Integer withinDays(Integer days){
  if(days==null)return null;
  if(days<0||days>MAX_DAYS)throw new Violation("invalid_query");
  return days;
 }
 /** Comma-separated credential kinds; null or blank means all kinds. Unknown kinds are refused. */
 public static List<String> kinds(String csv){
  if(csv==null||csv.isBlank())return List.of();
  if(csv.length()>80)throw new Violation("invalid_query");
  List<String> out=new ArrayList<>();
  for(String k:csv.split(",")){
   String v=k.strip();
   if(!CREDENTIAL_KINDS.contains(v))throw new Violation("invalid_query");
   if(!out.contains(v))out.add(v);
  }
  return List.copyOf(out);
 }
 /** Optional status filter checked against the allowed values. */
 public static String status(String status,Set<String> allowed){
  if(status==null)return null;
  if(!allowed.contains(status))throw new Violation("invalid_query");
  return status;
 }
}
