package org.medicuria.operations.api;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Which jobs take the large decisions about money and purchases: the hospital picks them in the control panel (owner rule: a "who may" setting is a
 * pick of jobs, never on or off). Each pick stands for one decision right. It is applied where a person is admitted, at every request, so every step
 * that asks for the right, the approvals page and what the service tells the screens all follow the same answer.
 *
 * {@link #BY_RIGHT} (shipped) keeps the decision with whoever holds the right by Roles and permissions, as before. Without it only the picked jobs
 * decide. A pick never lifts a rule about two people: nobody decides what they asked for, unless that rule's own setting says so. PostgreSQL reads
 * the same setting again when a decision is written (V1940).
 */
public final class DecisionJobs {
 private DecisionJobs(){}
 public static final String BY_RIGHT="BY_RIGHT";
 public static final String MONEY_BACK="money_back_decision_jobs",DISCOUNT="discount_decision_jobs",CREDIT="credit_decision_jobs",TRANSFER="transfer_check_jobs",PURCHASE="purchase_decision_jobs";
 private static final Map<String,Map<String,String>> RIGHTS=Map.of(
  "M19",Map.of(MONEY_BACK,"m19:refund_approve",DISCOUNT,"m19:discount_approve",CREDIT,"m19:coverage_approve",TRANSFER,"m19:payment_verify"),
  "M21",Map.of(PURCHASE,"m21:approve"));
 /** The jobs offered for the M19 decisions, and for a purchase. The transfer check also offers the two jobs of the cash desk. */
 private static final String MONEY_JOBS="JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_FINANCE_MANAGER|JOB_INSURANCE_OFFICER";
 public static final String SHIPPED=BY_RIGHT,MONEY_FORM=form(MONEY_JOBS),TRANSFER_FORM=form(MONEY_JOBS+"|JOB_BILLING_OFFICER|JOB_CASHIER"),
  PURCHASE_FORM=form("JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_FINANCE_MANAGER|JOB_PROCUREMENT_OFFICER|JOB_STOREKEEPER|JOB_HEAD_PHARMACIST");
 private static String form(String jobs){String one="("+BY_RIGHT+"|"+jobs+")";return one+"(,"+one+"){0,6}";}

 /** The decision right each setting of a module stands for. */
 static Map<String,String> rights(String module){return RIGHTS.getOrDefault(module,Map.of());}

 /**
  * The same person with the decision rights the hospital's picks leave them. A hospital that picked nothing has no row, and nothing changes. Somebody
  * with no right at all in the module is not let in by a pick. Call it inside a transaction that has the person's hospital set.
  */
 public static Actor apply(Actor a,String module,JdbcTemplate jdbc){
  Map<String,String> rights=rights(module);String prefix=module.toLowerCase(Locale.ROOT)+":";
  if(rights.isEmpty()||a.permissions().stream().noneMatch(p->p.startsWith(prefix)))return a;
  Set<String> held=new HashSet<>(a.permissions());
  jdbc.query("SELECT s.setting_key,'"+BY_RIGHT+"'=ANY(medicuria_operations.decision_jobs(s.cell_id,s.facility_id,s.module_id,s.setting_key)) AS by_right,"+
   "medicuria_operations.holds_decision_job(s.cell_id,s.facility_id,?,s.module_id,s.setting_key) AS picked "+
   "FROM medicuria_operations.facility_settings s WHERE s.cell_id=? AND s.facility_id=? AND s.module_id=? AND s.setting_key=ANY(string_to_array(?,','))",
   row->{
    String right=rights.get(row.getString("setting_key"));
    if(row.getBoolean("picked"))held.add(right);
    else if(!row.getBoolean("by_right"))held.remove(right);
   },a.actor(),a.cell(),a.facility(),module,String.join(",",rights.keySet()));
  return held.equals(a.permissions())?a:new Actor(a.actor(),a.cell(),a.facility(),held);
 }
 /**
  * Nobody gives themselves a decision: refused when this person does not have it now and would have it with the new pick. {@code value} is the stored
  * form (JSON), {@code before} the one in force or null. Another setting passes. Call it inside the scoped transaction that writes the value.
  */
 public static void refuseOwnGain(JdbcTemplate jdbc,Actor a,String module,String key,String before,String value){
  if(!rights(module).containsKey(key))return;
  if(Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_operations.decision_job_own_gain(?,?,?,?,?::jsonb,?::jsonb)",Boolean.class,a.cell(),a.facility(),a.actor(),key,before,value)))
   throw new WorkflowViolation("own_access_forbidden");
 }
}
