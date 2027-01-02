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
    // No date: never released as sterile. A past date: its sterility has expired (V1071 splits the two codes).
    if(sterileUntil==null)throw new WorkflowViolation("m14_cssd_set_not_sterile");
    if(sterileUntil.isBefore(today))throw new WorkflowViolation("m14_cssd_set_expired");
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
 /** After a failed biological test the machine starts nothing and no load of it is released until a test passes (setting, on as shipped; V1991). */
 static void requireBiologicalTest(String lastResult,boolean failedTestStops){
  if(failedTestStops&&"FAIL".equals(lastResult))throw new WorkflowViolation("m14_cssd_biological_test_failed");
 }
 /**
  * A set sterilised between the last passing biological test and a failed one is not given to a case while the setting is on (V1991). Only an issue with
  * a written reason passes; the service asks the right m14:configure for that reason, and PostgreSQL asks for the reason too.
  */
 static void requireNotToCheckAgain(boolean toCheckAgain,boolean failedTestStops,String emergencyReason){
  if(toCheckAgain&&failedTestStops&&emergencyReason==null)throw new WorkflowViolation("m14_cssd_set_to_check_again");
 }
 /** Step details of a set (V1075): Method and "Visibly clean and dry" when cleaned; pieces counted and "Indicator placed inside" when packed. */
 record StepDetails(String method,Boolean cleanDry,Integer pieces,Boolean indicator,String condition){
  static final StepDetails NONE=new StepDetails(null,null,null,null,null);
  static final Set<String> METHODS=Set.of("MANUAL","WASHER_DISINFECTOR","ULTRASONIC");
  static StepDetails of(Map<String,Object> b){
   String m=b.get("method")==null?null:oneOf(b.get("method"),METHODS,"invalid_method");
   Integer p=null;
   if(b.get("piecesCounted")!=null){if(!(b.get("piecesCounted") instanceof Number n)||n.doubleValue()!=n.intValue()||n.intValue()<0||n.intValue()>500)throw new WorkflowViolation("invalid_pieces");p=n.intValue();}
   String cond=b.get("condition")==null?null:oneOf(b.get("condition"),Set.of("COMPLETE","PIECE_MISSING","PIECE_DAMAGED"),"invalid_condition");
   return new StepDetails(m,b.get("cleanDry") instanceof Boolean x?x:null,p,b.get("indicatorPlaced") instanceof Boolean y?y:null,cond);
  }
 }
 /** "Say which piece." (V1077): a returned set that is not complete needs a note naming the piece. */
 static void requireConditionNote(String condition,String note){
  if(condition!=null&&!"COMPLETE".equals(condition)&&(note==null||note.strip().length()<3))throw new WorkflowViolation("m14_cssd_say_which_piece");
 }
 static void requireStepDetails(String action,StepDetails d,int setPieces){
  if("CLEANED".equals(action)){
   if(d.method()==null)throw new WorkflowViolation("m14_cssd_clean_method_required");
   if(!Boolean.TRUE.equals(d.cleanDry()))throw new WorkflowViolation("m14_cssd_clean_dry_required");
  }else if("PACKED".equals(action)){
   if(!Boolean.TRUE.equals(d.indicator()))throw new WorkflowViolation("m14_cssd_indicator_not_placed");
   if(d.pieces()==null||d.pieces()!=setPieces)throw new WorkflowViolation("m14_cssd_count_mismatch");
  }
 }
}
