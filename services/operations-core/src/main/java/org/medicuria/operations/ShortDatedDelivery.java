package org.medicuria.operations;

import java.util.*;
import org.medicuria.operations.domain.WorkflowViolation;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * Who accepts a delivery that expires soon (M22 setting short_dated_acceptance). The hospital picks one of three rules; the rule used is
 * stamped on the receipt line, and PostgreSQL checks the same (V1460). A reason is always needed. Expired goods are refused before this is asked.
 */
final class ShortDatedDelivery {
 static final String KEY="short_dated_acceptance";
 /** The receiver names another person who accepted it. The rule before the setting, and the default. */
 static final String NAMED="OTHER_PERSON_NAMED";
 /** The named person must also release the goods in their own account; until then they stay in intake quarantine. */
 static final String CONFIRMS="OTHER_PERSON_CONFIRMS";
 /** The receiver accepts alone, with the reason. */
 static final String ALONE="RECEIVER_ALONE";
 private ShortDatedDelivery(){}

 /** The rights of which the named person must hold one. To confirm, the person must be able to release goods (m22:adjust). */
 static List<String> rights(String rule){
  return CONFIRMS.equals(rule)?List.of("m22:adjust"):List.of("m21:receive","m22:receive","m22:adjust");
 }
 /** Answers whether a person is active staff of this hospital and holds one of the rights. */
 interface Staff{boolean may(UUID person,List<String> rights);}

 /** Refuses the line, or returns the person to record: empty when the receiver accepts alone, whoever the request names. */
 static UUID accept(String rule,String reason,UUID receiver,UUID person,Staff staff){
  if(reason==null||reason.strip().length()<5)throw new WorkflowViolation("short_dated_receipt_refused");
  if(ALONE.equals(rule))return null;
  if(!NAMED.equals(rule)&&!CONFIRMS.equals(rule))throw new WorkflowViolation("short_dated_receipt_refused");
  if(person==null||person.equals(receiver))throw new WorkflowViolation("short_dated_receipt_refused");
  if(!staff.may(person,rights(rule)))throw new WorkflowViolation("short_dated_person_not_allowed");
  return person;
 }
 /** Only the named person releases goods that wait for their confirmation. Anyone who inspects may still reject them. */
 static void release(String rule,UUID named,UUID person){
  if(CONFIRMS.equals(rule)&&!person.equals(named))throw new WorkflowViolation("short_dated_confirmation_needed");
 }
 /** The rule of this hospital now. Call inside the scoped transaction. */
 static String rule(JdbcTemplate jdbc,UUID cell,UUID facility){
  return String.valueOf(FacilitySettings.valueOrDefault(jdbc,cell,facility,"M22",KEY));
 }
 /** The staff check on the authoritative grants. Being on shift at this moment is not asked: the agreement may come from someone at home. */
 static Staff staff(JdbcTemplate jdbc,UUID cell,UUID facility){
  return (person,rights)->{
   for(String right:rights)if(Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.workforce_grants "
    +"WHERE cell_id=? AND facility_id=? AND actor_id=? AND active AND valid_until>clock_timestamp() AND ?=ANY(permissions))",
    Boolean.class,cell,facility,person,right)))return true;
   return false;
  };
 }
}
