package org.medicuria.operations;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Pure rules of theatre sterilisation (drawing 13-theatre.html, V538): the drawn order of an instrument set, the cycle states and the
 * validation of every request body. No database, no clock of its own: the service passes today's date. The database holds the same rules.
 */
final class M14CssdRules {
 private M14CssdRules(){}
 static final Set<String> SET_STATES=Set.of("DIRTY","CLEAN","PACKED","LOADED","STERILE","ISSUED","QUARANTINE");
 static final Set<String> CYCLE_STATES=Set.of("RUNNING","CHECK","RELEASED","FAILED","RECALLED");
 /** Targets a person may ask for on the set page; LOADED and STERILE are reached only through a cycle. */
 static final Set<String> ADVANCE_TARGETS=Set.of("CLEAN","PACKED","ISSUED","DIRTY");
 static final Set<String> PASS_FAIL=Set.of("PASS","FAIL");

 /** The set event recorded for a manual move, or a refusal code when the drawn order does not allow it. */
 static String advanceAction(String from,String to,LocalDate sterileUntil,LocalDate today,Boolean countOk){
  if(!ADVANCE_TARGETS.contains(to))throw new WorkflowViolation("invalid_target_state");
  return switch(to){
   case "CLEAN"->{if(!"DIRTY".equals(from))throw new WorkflowViolation("m14_cssd_invalid_set_transition");yield "CLEANED";}
   case "PACKED"->{
    if(!"CLEAN".equals(from))throw new WorkflowViolation("m14_cssd_invalid_set_transition");
    if(!Boolean.TRUE.equals(countOk))throw new WorkflowViolation("m14_cssd_count_not_complete");
    yield "PACKED";
   }
   case "ISSUED"->{
    if(!"STERILE".equals(from))throw new WorkflowViolation("m14_cssd_invalid_set_transition");
    if(sterileUntil==null||sterileUntil.isBefore(today))throw new WorkflowViolation("m14_cssd_set_not_sterile");
    yield "ISSUED";
   }
   default->{ // DIRTY: received back from theatre, or a quarantined / expired set sent back to cleaning
    boolean expired="STERILE".equals(from)&&(sterileUntil==null||sterileUntil.isBefore(today));
    if(!("ISSUED".equals(from)||"QUARANTINE".equals(from)||expired))throw new WorkflowViolation("m14_cssd_invalid_set_transition");
    yield "RETURNED";
   }
  };
 }

 static String text(Object o,String err,int min,int max){
  if(!(o instanceof String s))throw new WorkflowViolation(err);
  String t=s.strip();
  if(t.length()<min||t.length()>max||t.chars().anyMatch(c->c<32&&c!='\n'))throw new WorkflowViolation(err);
  return t;
 }
 static String optionalText(Object o,String err,int max){
  if(o==null)return null;
  if(o instanceof String s&&s.isBlank())return null;
  return text(o,err,1,max);
 }
 static int whole(Object o,String err,int min,int max){
  if(!(o instanceof Integer||o instanceof Long))throw new WorkflowViolation(err);
  long v=((Number)o).longValue();
  if(v<min||v>max)throw new WorkflowViolation(err);
  return (int)v;
 }
 static long expectedVersion(Object o){
  if(!(o instanceof Integer||o instanceof Long)||((Number)o).longValue()<1)throw new WorkflowViolation("invalid_version");
  return ((Number)o).longValue();
 }
 static String oneOf(Object o,Set<String> allowed,String err){
  if(!(o instanceof String s)||!allowed.contains(s))throw new WorkflowViolation(err);
  return s;
 }
 static UUID uuid(Object o,String err){
  if(!(o instanceof String s)||s.length()>40)throw new WorkflowViolation(err);
  try{return UUID.fromString(s);}catch(IllegalArgumentException e){throw new WorkflowViolation(err);}
 }
 static String code(Object o,String err){
  String s=text(o,err,2,40);
  if(!s.matches("[A-Z0-9_]{2,40}"))throw new WorkflowViolation(err);
  return s;
 }
 /** A measured value within physical bounds of a steam steriliser record; the hospital reads the pass or fail from the indicator, not from here. */
 static BigDecimal measure(Object o,String err,double min,double max){
  if(!(o instanceof Number n))throw new WorkflowViolation(err);
  double d=n.doubleValue();
  if(Double.isNaN(d)||Double.isInfinite(d)||d<min||d>max)throw new WorkflowViolation(err);
  return new BigDecimal(n.toString());
 }
 /** 1 to 50 different set ids. */
 static List<UUID> setIds(Object o){
  if(!(o instanceof List<?> l)||l.isEmpty()||l.size()>50)throw new WorkflowViolation("invalid_sets");
  var out=new LinkedHashSet<UUID>();
  for(Object x:l)if(!out.add(uuid(x,"invalid_sets")))throw new WorkflowViolation("invalid_sets");
  return List.copyOf(out);
 }
 /** Register paging: null is the first page; 0..1 000 000. */
 static int offset(Integer offset){
  if(offset==null)return 0;
  if(offset<0||offset>1_000_000)throw new WorkflowViolation("invalid_offset");
  return offset;
 }
 static int limit(Integer limit){
  if(limit==null)return 100;
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  return limit;
 }
 /** Steriliser may start a cycle: in service, maintenance not overdue, and (when the hospital requires it) today's daily test passed. */
 static void requireUsable(String state,LocalDate maintenanceDue,LocalDate dailyTestOn,String dailyResult,LocalDate today,boolean dailyTestRequired){
  if(!"IN_SERVICE".equals(state))throw new WorkflowViolation("m14_cssd_steriliser_out_of_service");
  if(maintenanceDue==null||maintenanceDue.isBefore(today))throw new WorkflowViolation("m14_cssd_maintenance_overdue");
  if(dailyTestRequired&&!(today.equals(dailyTestOn)&&"PASS".equals(dailyResult)))throw new WorkflowViolation("m14_cssd_daily_test_missing");
 }
}
