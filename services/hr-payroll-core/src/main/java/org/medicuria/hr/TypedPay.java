package org.medicuria.hr;

import java.util.*;
import org.medicuria.hr.domain.Domain.Violation;

/**
 * An amount of pay that a person typed. "25.000" is meant as twenty-five thousand, and as a number it would be kept as 25 without anybody seeing it. So the
 * text is checked, not its value: it has no more figures after the point than its currency has (none for XAF and XOF). Percentages, days, hours, calculated
 * amounts and amounts already stored do not come here. The words shown for the code: apps/web/lib/hr/i18n.ts and components/hr/pay/kit.tsx.
 */
final class TypedPay {
 static final String CODE="amount_has_decimals";
 private TypedPay(){}
 /** Figures allowed after the point. Two when the currency is not known: three figures after a point are thousands. */
 static int decimals(String currency){
  try{int d=Currency.getInstance(currency==null?"":currency.strip()).getDefaultFractionDigits();return d<0?2:d;}catch(IllegalArgumentException unknown){return 2;}
 }
 /** Refuses the texts that carry more decimals than the currency has. A missing text is the caller's own check. */
 static void check(String currency,String... typed){
  int allowed=decimals(currency);
  for(String t:typed){
   if(t==null)continue;
   String s=t.strip();int point=s.indexOf('.');
   if(point>=0&&s.length()-point-1>allowed)throw new Violation(CODE);
  }
 }
 /** The currency a person is paid in: the contract in force first, then the latest one; without a contract, the hospital's. */
 static String ofStaff(Db db,UUID staff){
  var c=db.rows("SELECT currency FROM medicuria_hr.contracts WHERE staff_id=? ORDER BY (status='ACTIVE') DESC,contract_version DESC LIMIT 1",staff);
  return c.isEmpty()?ofHospital(db):String.valueOf(c.getFirst().get("currency")).strip();
 }
 /** The currency of the latest pay month, or of the latest contract; null when the hospital has neither yet. */
 static String ofHospital(Db db){
  var p=db.rows("SELECT currency FROM medicuria_hr.pay_periods ORDER BY period_start DESC LIMIT 1");
  if(p.isEmpty())p=db.rows("SELECT currency FROM medicuria_hr.contracts ORDER BY effective_from DESC LIMIT 1");
  return p.isEmpty()?null:String.valueOf(p.getFirst().get("currency")).strip();
 }
}
