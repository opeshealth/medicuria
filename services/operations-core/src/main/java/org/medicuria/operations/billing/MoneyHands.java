package org.medicuria.operations.billing;

import java.util.LinkedHashSet;
import java.util.List;
import java.util.Set;
import org.medicuria.operations.api.FacilitySettingValues;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Who may pay a supplier bill, who may carry cash to the bank and who may lock a month: the hospital picks the jobs in the control panel (owner
 * rule: a "who may" setting is a pick among the leaders, never on or off). Four M19 settings, each a list of jobs separated by commas:
 * supplier_bill_payer, cash_banking_by, month_lock_by and, for the unpaid bill of a pharmacy counter sale, counter_sale_cancel_by.
 *
 * The service does not carry the name of a job, only the verified rights of the caller; a job is told by the right only that job holds, as the
 * stores do (StockApprovers). Nothing the browser sends is read for this. A pick opens the one step and nothing else: it gives no drawer, so a
 * leader without one pays by bank or mobile money and moves only cash that was already counted. Every method runs inside the caller's scoped
 * transaction.
 */
final class MoneyHands {
 private MoneyHands(){}
 static final String PAYER="supplier_bill_payer",BANKING="cash_banking_by",MONTH="month_lock_by",SALE_CANCEL="counter_sale_cancel_by";
 /** The same form as the settings carry (FacilitySettings): one to three of the jobs, each once in effect. */
 private static final String JOB="(CASHIER|FINANCE_MANAGER|DIRECTOR)",FORM=JOB+"(,"+JOB+"){0,2}",
  SALE_JOB="(COUNTER_SALE|CASHIER|FINANCE_MANAGER|DIRECTOR)",SALE_FORM=SALE_JOB+"(,"+SALE_JOB+"){0,3}";
 private static String shipped(String key){return SALE_CANCEL.equals(key)?"COUNTER_SALE":MONTH.equals(key)?"FINANCE_MANAGER":"CASHIER,FINANCE_MANAGER";}

 /**
  * The jobs a person holds, told by their rights: whoever holds a drawer (m19:cashier: the cashier, and the billing officer where the hospital
  * gave that job the right), the finance manager (m19:finance_manager), the hospital director (m19:cash_bank_read without the finance marker),
  * and whoever sells at the pharmacy counter (m19:counter_sale), a pick only counter_sale_cancel_by offers.
  */
 static Set<String> jobs(OperationWorkflow.Actor a){
  Set<String> p=a.permissions(),out=new LinkedHashSet<>();
  if(p.contains("m19:cashier"))out.add("CASHIER");
  if(p.contains("m19:finance_manager"))out.add("FINANCE_MANAGER");
  else if(p.contains("m19:cash_bank_read"))out.add("DIRECTOR");
  if(p.contains("m19:counter_sale"))out.add("COUNTER_SALE");
  return out;
 }
 /** The jobs the hospital picked. A stored text that lost its form counts as the shipped pick. */
 static List<String> picked(BillingCore core,OperationWorkflow.Actor a,String key){
  String v=String.valueOf(FacilitySettingValues.storedOrDefault(core.jdbc,a.cell(),a.facility(),"M19",key)).strip();
  return List.of((v.matches(SALE_CANCEL.equals(key)?SALE_FORM:FORM)?v:shipped(key)).split(","));
 }
 /** Whether one of this person's jobs is picked for the step. */
 static boolean may(BillingCore core,OperationWorkflow.Actor a,String key){
  Set<String> mine=jobs(a);
  for(String job:picked(core,a,key))if(mine.contains(job))return true;
  return false;
 }
 /** Refused (403 not_picked:&lt;setting&gt;) unless one of this person's jobs is picked for the step. */
 static void require(BillingCore core,OperationWorkflow.Actor a,String key){
  if(!may(core,a,key))throw BillingException.denied("not_picked:"+key);
 }
}
