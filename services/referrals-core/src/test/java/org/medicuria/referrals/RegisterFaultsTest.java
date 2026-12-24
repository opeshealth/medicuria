package org.medicuria.referrals;

import static org.junit.jupiter.api.Assertions.*;

import java.time.Duration;
import java.util.*;
import org.junit.jupiter.api.Test;

/** What counts as a refusal, and what the management reads. Needs no database. */
class RegisterFaultsTest{
 private static boolean refused(int status){return RegisterReminderRelay.refused(new RegisterReminderRelay.Answer(status,null));}
 @Test void onlyANoToThisRequestIsARefusal(){
  for(int s:new int[]{400,404,409,422})assertTrue(refused(s),"HTTP "+s);
  for(int s:new int[]{401,403,408,429,500,503})assertFalse(refused(s),"HTTP "+s);
  assertFalse(RegisterReminderRelay.refused(null),"no answer is no refusal");
 }
 @Test void theMessageNamesTheCaseInBothLanguagesAndFitsTheInbox(){
  UUID id=UUID.randomUUID(),c=UUID.randomUUID();
  for(var kind:RegisterFaults.Kind.values()){
   Map<?,?> f=(Map<?,?>)RegisterFaults.message(new RegisterFaults.Fault(kind,id,c),id).get("fields");
   assertEquals("m16:register/"+c,f.get("escalationRef"));
   assertTrue(String.valueOf(f.get("title")).contains(" / ")&&String.valueOf(f.get("title")).length()<=200);
  }
 }
 @Test void aWrongTimeFallsBackToTheDefault(){
  assertEquals(Duration.ofMinutes(30),RegisterFaults.late("30"));
  for(String s:new String[]{null,"","0","1441","soon"})assertEquals(Duration.ofMinutes(15),RegisterFaults.late(s));
 }
}
