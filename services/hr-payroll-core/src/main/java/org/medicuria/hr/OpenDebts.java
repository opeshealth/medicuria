package org.medicuria.hr;

import java.math.BigDecimal;
import java.sql.Date;
import java.time.LocalDate;
import java.util.*;
import org.medicuria.hr.domain.Domain.Actor;
import org.medicuria.hr.domain.Domain.Violation;

/**
 * What a person still owes the hospital, counted the same way by a pay run, a final settlement and a repayment by hand, so that an amount is taken
 * once whichever comes first. A settlement names the debts it takes, with the amount of each, in its stamped rules (debtsTaken: advance id to amount).
 * It holds them while it is entered or checked; at its approval, which is final, they become repayments. Sent back or corrected, it holds nothing.
 */
final class OpenDebts {
 private OpenDebts(){}
 /**
  * SQL, for a pay_advances row named v: what a final settlement holds of it. A settlement of before debtsTaken took everything owed when it was
  * entered, less what runs of that time took; it recorded no repayment, so it still holds that after its approval.
  */
 static final String IN_SETTLEMENT="coalesce((SELECT sum(CASE WHEN f.rules->'debtsTaken' IS NOT NULL THEN coalesce((f.rules->'debtsTaken'->>v.id::text)::numeric,0) "+
  "ELSE greatest(0,v.total_amount-coalesce((SELECT sum(q.amount) FROM medicuria_hr.pay_advance_repayments q WHERE q.advance_id=v.id AND q.run_id IS NULL AND q.created_at<f.created_at),0)"+
  "-coalesce((SELECT sum(d.amount) FROM medicuria_hr.pay_advance_deductions d JOIN medicuria_hr.payroll_runs r ON r.id=d.run_id WHERE d.advance_id=v.id AND d.created_at<f.created_at AND r.status NOT IN ('REJECTED','REVERSED')),0)) END) "+
  "FROM medicuria_hr.final_settlements f WHERE f.staff_id=v.staff_id AND (f.status IN ('ENTERED','CHECKED') OR f.status='APPROVED' AND f.rules->'debtsTaken' IS NULL) "+
  "AND (f.rules->'debtsTaken' IS NOT NULL OR f.advances_owed>0 AND v.decided_at<f.created_at)),0)";
 /** SQL, for a pay_advances row named v: what is owed and neither paid back, nor on its way in a run, nor held by a settlement. */
 static final String LEFT="(v.total_amount-medicuria_hr.advance_in_open_runs(v.id)-coalesce((SELECT sum(p.amount) FROM medicuria_hr.pay_advance_repayments p WHERE p.advance_id=v.id),0)-"+IN_SETTLEMENT+")";

 /** SQL, for a pay_advances row named v: the money was really handed to the person. A court order and union dues have no money to hand over. */
 static final String HANDED_OVER="(v.kind NOT IN ('ADVANCE','LOAN') OR v.paid_out_at IS NOT NULL)";

 /**
  * Locks the approved debts of a person. Always a statement of its own, before the amounts are read: a run and a settlement at the same moment wait
  * for each other here, and the second one then reads what the first one took.
  */
 static void lock(Db db,Object staff){
  db.rows("SELECT id FROM medicuria_hr.pay_advances WHERE staff_id=? AND status='APPROVED' ORDER BY id FOR UPDATE",staff);
 }
 /** What a new settlement takes of each debt: a court order first, and never more than the settlement pays. The rest stays owed. */
 static Map<String,Object> share(List<Map<String,Object>> debts,BigDecimal pays){
  List<Map<String,Object>> order=new ArrayList<>(debts);
  order.sort(Comparator.comparing(d->!"COURT_ORDER".equals(d.get("kind"))));   // stable: the others keep their order of entry
  Map<String,Object> out=new LinkedHashMap<>();BigDecimal rest=pays;
  for(var d:order){
   BigDecimal amount=((BigDecimal)d.get("leftAmount")).min(rest);
   if(amount.signum()<=0)continue;
   out.put(d.get("id").toString(),amount.toPlainString());rest=rest.subtract(amount);
  }
  return out;
 }
 /**
  * At the approval of a settlement: what it took becomes a repayment of each debt, and a debt with nothing left is closed. Refused when a debt was
  * stopped meanwhile, when its money was never handed over (entered before that rule), or when the settlement does not name its debts (entered before this rule): it is sent back and entered again.
  */
 static void repaidBySettlement(Db db,Actor a,UUID cmd,Map<String,Object> settlement){
  Map<?,?> taken=settlement.get("rules") instanceof Map<?,?> r&&r.get("debtsTaken") instanceof Map<?,?> t?t:null;
  if(taken==null){
   if(new BigDecimal(String.valueOf(settlement.get("advancesOwed"))).signum()>0)throw new Violation("settlement_debts_changed");
   return;
  }
  if(taken.isEmpty())return;
  lock(db,settlement.get("staffId"));
  // A person who leaves has no pay after the month of the last day, so this month is never one that a pay run takes.
  LocalDate after=LocalDate.parse(String.valueOf(settlement.get("lastDay"))).withDayOfMonth(1).plusMonths(1);
  for(var e:taken.entrySet()){
   UUID id=UUID.fromString(String.valueOf(e.getKey()));BigDecimal amount=new BigDecimal(String.valueOf(e.getValue()));
   var v=db.one("SELECT v.status,v.version,v.first_month,v.total_amount-coalesce((SELECT sum(p.amount) FROM medicuria_hr.pay_advance_repayments p WHERE p.advance_id=v.id),0) AS owed,"+
    "medicuria_hr.advance_in_open_runs(v.id) AS in_runs,"+HANDED_OVER+" AS handed_over FROM medicuria_hr.pay_advances v WHERE v.id=?",id);
   BigDecimal owed=(BigDecimal)v.get("owed");
   if(!"APPROVED".equals(v.get("status"))||!Boolean.TRUE.equals(v.get("handedOver"))||amount.add((BigDecimal)v.get("inRuns")).compareTo(owed)>0)throw new Violation("settlement_debts_changed");
   LocalDate month=LocalDate.parse(String.valueOf(v.get("firstMonth")));
   if(month.isBefore(after))month=after;
   // one repayment for each month (V526): the next month that nothing uses
   while(!db.rows("SELECT 1 FROM medicuria_hr.pay_advance_repayments WHERE advance_id=? AND repay_month=? UNION ALL SELECT 1 FROM medicuria_hr.pay_advance_deductions d JOIN medicuria_hr.payroll_runs r ON r.id=d.run_id "+
     "WHERE d.advance_id=? AND d.repay_month=? AND r.status IN ('CALCULATED','SUBMITTED','APPROVED')",id,Date.valueOf(month),id,Date.valueOf(month)).isEmpty())month=month.plusMonths(1);
   BigDecimal left=owed.subtract(amount);boolean closes=left.signum()==0;long version=((Number)v.get("version")).longValue();
   db.jdbc.update("INSERT INTO medicuria_hr.pay_advance_repayments(id,cell_id,facility_id,advance_id,repay_month,amount,left_after,recorded_by) VALUES (?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),a.cell(),a.facility(),id,Date.valueOf(month),amount,left,a.id());
   if(closes)db.jdbc.update("UPDATE medicuria_hr.pay_advances SET status='REPAID',version=version+1 WHERE id=?",id);
   db.audit(a,cmd,"PAYADVANCE",id,"REPAY","APPROVED",closes?"REPAID":"APPROVED",closes?version+1:version,Map.of("month",month.toString(),"settlementId",settlement.get("id").toString()));
  }
 }
}
