package org.medicuria.operations.api;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * Which jobs take a decision: the hospital picks them in the control panel (owner rule: a "who may" setting is a pick of jobs, never on or off).
 * Each pick stands for one decision. It is applied where a person is admitted, at every request, so every step that asks for the right, the
 * approvals page and what the service tells the screens all follow the same answer.
 *
 * {@link #BY_RIGHT} (shipped) keeps the decision with whoever holds the right by Roles and permissions, as before. Without it only the picked jobs
 * decide. Where the director is picked, whoever stands in for the director with that kind of decision decides too (V1941). A pick never lifts a rule
 * about two people: nobody decides what they asked for, unless that rule's own setting says so. PostgreSQL reads the same setting again when a
 * decision is written (V1940, V1941).
 */
public final class DecisionJobs {
 private DecisionJobs(){}
 public static final String BY_RIGHT="BY_RIGHT";
 public static final String MONEY_BACK="money_back_decision_jobs",DISCOUNT="discount_decision_jobs",CREDIT="credit_decision_jobs",TRANSFER="transfer_check_jobs",PURCHASE="purchase_decision_jobs",
  PRICES="price_and_setup_decision_jobs",
  SHIFT="shift_approval_jobs",
  STOCK_REQUEST="stock_request_decision_jobs",
  MAINTENANCE_PLAN="maintenance_plan_decision_jobs",
  EMERGENCY_EXCEPTION="emergency_exception_decision_jobs",
  BLOOD_POLICY="blood_policy_decision_jobs",
  DOCUMENT="document_approval_jobs",
  MESSAGE_ROUTE="message_route_decision_jobs",
  TRANSPORT_EXCEPTION="transport_exception_decision_jobs";
 /** One decision: the prefix of its module's rights, the rights a picked job gets, and the rights a job that is not picked loses. */
 private record Rule(String key,String prefix,List<String> gives,List<String> takes){}
 private static Map.Entry<String,Rule> rule(String key,String prefix,List<String> gives,List<String> takes){return Map.entry(key,new Rule(key,prefix,gives,takes));}
 private static final Map<String,Rule> RULES=Map.ofEntries(
  rule(MONEY_BACK,"m19:",List.of("m19:refund_approve"),List.of("m19:refund_approve")),
  rule(DISCOUNT,"m19:",List.of("m19:discount_approve"),List.of("m19:discount_approve")),
  rule(CREDIT,"m19:",List.of("m19:coverage_approve"),List.of("m19:coverage_approve")),
  rule(TRANSFER,"m19:",List.of("m19:payment_verify"),List.of("m19:payment_verify")),
  rule(PURCHASE,"m21:",List.of("m21:approve"),List.of("m21:approve")),
  rule(PRICES,"m19:",List.of("m19:config_approve","m19:price_approve"),List.of("m19:config_approve","m19:price_approve")),
  rule(SHIFT,"m19:",List.of("m19:shift_approve"),List.of("m19:shift_approve")),
  rule(STOCK_REQUEST,"m22:",List.of("m22:approve"),List.of("m22:approve")),
  rule(MAINTENANCE_PLAN,"m23:",List.of("m23:pm_approve"),List.of("m23:pm_approve")),
  rule(EMERGENCY_EXCEPTION,"m14:",List.of("m14:emergency_approve"),List.of("m14:emergency_approve")),
  rule(BLOOD_POLICY,"m15:",List.of("m15:policy_approve"),List.of("m15:policy_approve")),
  rule(DOCUMENT,"m31:",List.of("m31:approve"),List.of("m31:approve","m31:settings_approve")),
  rule(MESSAGE_ROUTE,"m37:",List.of("m37:approve"),List.of("m37:approve")),
  rule(TRANSPORT_EXCEPTION,"m25:",List.of("m25:resolve"),List.of("m25:resolve")));
 private static final String MONEY_JOBS="JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_FINANCE_MANAGER|JOB_INSURANCE_OFFICER";
 public static final String SHIPPED=BY_RIGHT,MONEY_FORM=form(MONEY_JOBS),TRANSFER_FORM=form(MONEY_JOBS+"|JOB_BILLING_OFFICER|JOB_CASHIER"),
  PURCHASE_FORM=form("JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_FINANCE_MANAGER|JOB_PROCUREMENT_OFFICER|JOB_STOREKEEPER|JOB_PHARMACIST");
 public static final String PRICES_FORM=form("JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_FINANCE_MANAGER|JOB_BILLING_OFFICER|JOB_IT_ADMINISTRATOR");
 public static final String SHIFT_FORM=form("JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_FINANCE_MANAGER|JOB_BILLING_OFFICER");
 public static final String STOCK_REQUEST_FORM=form("JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_FINANCE_MANAGER|JOB_STOREKEEPER|JOB_PROCUREMENT_OFFICER|JOB_PHARMACIST");
 public static final String MAINTENANCE_PLAN_FORM=form("JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_FINANCE_MANAGER|JOB_BIOMEDICAL_TECHNICIAN|JOB_IT_ADMINISTRATOR");
 public static final String EMERGENCY_EXCEPTION_FORM=form("JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_SURGEON|JOB_ANAESTHETIST|JOB_SPECIALIST_DOCTOR|JOB_DOCTOR");
 public static final String BLOOD_POLICY_FORM=form("JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_BLOOD_BANK_SCIENTIST|JOB_LABORATORY_MANAGER");
 public static final String DOCUMENT_FORM=form("JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_RECORDS_OFFICER|JOB_PRIVACY_AUDIT_OFFICER|JOB_IT_ADMINISTRATOR");
 public static final String MESSAGE_ROUTE_FORM=form("JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_IT_ADMINISTRATOR|JOB_RECORDS_OFFICER");
 public static final String TRANSPORT_EXCEPTION_FORM=form("JOB_HOSPITAL_DIRECTOR|JOB_MEDICAL_DIRECTOR|JOB_TRANSPORT_OFFICER");
 private static String form(String jobs){String one="("+BY_RIGHT+"|"+jobs+")";return one+"(,"+one+"){0,6}";}
 /**
  * The stores know their head by the right to approve requests (OpeningStockService.leaderJobs). A pick moves that right, not the job: the two marks
  * keep the answer as it was. They open nothing.
  */
 public static final String HELD_BEFORE="held-before:",BY_PICK="by-pick:";
 /** Does the person hold this right by Roles and permissions, whatever the pick says? */
 public static boolean ownRight(Set<String> permissions,String right){
  return permissions.contains(HELD_BEFORE+right)||permissions.contains(right)&&!permissions.contains(BY_PICK+right);
 }

 /**
  * The same person with the decision rights the hospital's picks leave them. A hospital that picked nothing has no row, and nothing changes. Somebody
  * with no right at all in the module is not let in by a pick. Call it inside a transaction that has the person's hospital set.
  */
 public static Actor apply(Actor a,JdbcTemplate jdbc){
  Set<String> held=new HashSet<>(a.permissions());
  jdbc.query("SELECT s.setting_key,'"+BY_RIGHT+"'=ANY(medicuria_operations.decision_jobs(s.cell_id,s.facility_id,s.module_id,s.setting_key)) AS by_right,"+
   "medicuria_operations.holds_decision_job(s.cell_id,s.facility_id,?,s.module_id,s.setting_key) AS picked,"+
   "medicuria_operations.acts_for_director(s.cell_id,s.facility_id,?) AS acting "+
   "FROM medicuria_operations.facility_settings s WHERE s.cell_id=? AND s.facility_id=? AND s.setting_key=ANY(string_to_array(?,','))",
   row->{
    Rule r=RULES.get(row.getString("setting_key"));
    if(a.permissions().stream().noneMatch(p->p.startsWith(r.prefix())))return;
    boolean byRight=row.getBoolean("by_right"),picked=row.getBoolean("picked");
    // An acting director of the earlier way lost the decisions above on a day they are not named for: a pick never gives them back.
    if(picked&&!row.getBoolean("acting")){for(String right:r.gives())if(held.add(right))held.add(BY_PICK+right);}
    else if(!picked&&!byRight)for(String right:r.takes())if(held.remove(right))held.add(HELD_BEFORE+right);
   },a.actor(),a.actor(),a.cell(),a.facility(),String.join(",",RULES.keySet()));
  return held.equals(a.permissions())?a:new Actor(a.actor(),a.cell(),a.facility(),held);
 }
 /**
  * Nobody gives themselves a decision: refused when this person does not have it now and would have it with the new pick. {@code value} is the stored
  * form (JSON), {@code before} the one in force or null. Another setting passes. Call it inside the scoped transaction that writes the value.
  */
 public static void refuseOwnGain(JdbcTemplate jdbc,Actor a,String key,String before,String value){
  if(!RULES.containsKey(key))return;
  if(Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_operations.decision_job_own_gain(?,?,?,?,?::jsonb,?::jsonb)",Boolean.class,a.cell(),a.facility(),a.actor(),key,before,value)))
   throw new WorkflowViolation("own_access_forbidden");
 }
 /**
  * A pick that leaves the decision to jobs nobody holds would stop it for everybody, so it is refused. Holders are counted as at the decision itself
  * (staff_job_holders, refreshed from the identity service), and only people whose access still runs. {@link #BY_RIGHT} in the pick asks nobody.
  * Call it inside the scoped transaction that asks for, or writes, the value.
  */
 public static void refuseWithoutHolder(JdbcTemplate jdbc,Actor a,String key,String value){
  if(!RULES.containsKey(key))return;
  if(!Boolean.TRUE.equals(jdbc.queryForObject("SELECT medicuria_operations.decision_jobs_have_holder(?,?,?,?::jsonb)",Boolean.class,a.cell(),a.facility(),key,value)))
   throw new WorkflowViolation("picked_jobs_without_holder");
 }
}
