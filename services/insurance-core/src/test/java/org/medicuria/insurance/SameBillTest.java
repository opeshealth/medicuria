package org.medicuria.insurance;

import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** The rule alone; InsuranceRegisterPgTest proves it through the service and the database. */
class SameBillTest{
 private static final String BILL="1 x Consultation = 5000\n2 x Dressing = 2000";
 private static boolean again(String charges,String answer,String note,Long paid,boolean appealed){
  return SameBill.asksAgain(charges,List.of(new SameBill.Earlier(BILL,answer,note,paid,appealed)));
 }
 @Test void aClaimThatWaitsWasSentOrPaidHoldsItsCharges(){
  for(String answer:new String[]{null,"SENT","DONE"})assertTrue(again(BILL,answer,null,null,false),String.valueOf(answer));
  assertTrue(again("  2 X  dressing = 2000\r\n1 x Scan = 9000","SENT",null,null,false),"one charge is enough; capitals and spaces do not matter");
  assertTrue(again(BILL,"ALERT","500 · Part only",null,false));assertTrue(again(BILL,"ALERT","Part only",500L,false));
 }
 @Test void aRefusedClaimGivesItsChargesBackUnlessItIsAppealed(){
  assertFalse(again(BILL,"ALERT","Not covered",null,false));assertFalse(again(BILL,"ALERT","0 · Not covered",0L,false));
  assertTrue(again(BILL,"ALERT","Not covered",null,true));
 }
 @Test void otherChargesAreFree(){
  assertFalse(again("1 x Scan = 9000","SENT",null,null,false));assertFalse(SameBill.asksAgain(BILL,List.of()));assertFalse(again("",null,null,null,false));
 }
}
