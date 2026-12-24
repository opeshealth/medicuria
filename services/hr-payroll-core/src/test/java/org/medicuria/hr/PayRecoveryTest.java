package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.hr.domain.Domain.*;
import org.medicuria.hr.domain.PayRecovery;
import org.medicuria.hr.domain.PayRecovery.Debt;

/** What a pay run takes back for advances and court orders. All amounts are SYNTHETIC. */
class PayRecoveryTest {
 static BigDecimal n(String s){return new BigDecimal(s);}
 static PayLine pay(String gross,String deductions){
  return new PayLine("XAF",n(gross),n(deductions),n(gross).subtract(n(deductions)),n("1000"),List.of(new LineItem("BASIC","EARNING",n(gross)),new LineItem("TAX","DEDUCTION",n(deductions))));
 }
 static Debt debt(String kind,String monthly,String left){return new Debt(UUID.randomUUID(),kind,n(monthly),n(left));}
 static PayRecovery.Result take(PayLine l,Debt...d){return PayRecovery.take(l,List.of(d),0,RoundingMode.HALF_UP);}

 @Test void eachDebtIsItsOwnLineAndThePayslipStillAddsUp(){
  var r=take(pay("400000","40000"),debt("ADVANCE","50000","100000"),debt("LOAN","20000","20000"));
  assertEquals(List.of("BASIC","TAX","PAYBACK_ADVANCE","PAYBACK_LOAN"),r.line().items().stream().map(LineItem::code).toList());
  assertEquals(n("110000"),r.line().totalDeductions());
  assertEquals(n("290000"),r.line().net());
  assertEquals(n("400000"),r.line().gross(),"what is taken back changes neither gross nor the employer's charges");
  assertEquals(n("1000"),r.line().employerCharges());
 }
 @Test void theLastMonthTakesOnlyWhatIsLeft(){
  var d=debt("ADVANCE","50000","12000");
  assertEquals(Map.of(d.id(),n("12000")),take(pay("400000","0"),d).taken());
 }
 @Test void roundingNeverTakesMoreThanIsOwed(){
  var d=debt("ADVANCE","50000","333.60");
  assertEquals(Map.of(d.id(),n("333")),take(pay("400000","0"),d).taken());
 }
 @Test void aCourtOrderComesFirstAndPayNeverGoesBelowZero(){
  var advance=debt("ADVANCE","80000","80000");var court=debt("COURT_ORDER","60000","600000");
  var r=take(pay("100000","10000"),advance,court);
  assertEquals(n("60000"),r.taken().get(court.id()));
  assertEquals(n("30000"),r.taken().get(advance.id()),"the rest stays owed for the next month");
  assertEquals(0,r.line().net().signum());
 }
 @Test void nothingOwedOrNothingToTakeFromAddsNoLine(){
  assertEquals(pay("400000","0"),take(pay("400000","0"),debt("LOAN","50000","0")).line());
  var none=take(pay("40000","40000"),debt("LOAN","50000","50000"));
  assertTrue(none.taken().isEmpty());assertEquals(2,none.line().items().size());
 }
}
