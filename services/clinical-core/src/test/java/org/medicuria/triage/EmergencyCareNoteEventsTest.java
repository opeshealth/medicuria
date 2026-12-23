package org.medicuria.triage;

import java.util.*;

/** V840 emergency case event kinds (care note, escalation, second opinion on priority) without a database. Synthetic values only. */
public final class EmergencyCareNoteEventsTest {
 static int assertions;
 static void ok(boolean condition,String what){assertions++;if(!condition)throw new AssertionError(what);}
 static void refused(Runnable r,String what){try{r.run();}catch(IllegalArgumentException e){assertions++;return;}throw new AssertionError(what);}

 public static void main(String[] args){
  ok(EmergencyCaseEvents.KINDS.containsAll(List.of("CARE_NOTE","ESCALATION","SECOND_OPINION")),"V840 kinds accepted");
  ok(Arrays.equals(EmergencyCaseEvents.validate("CARE_NOTE",null,"  Pain eased after analgesia \n"),new String[]{null,"Pain eased after analgesia"}),"care note trimmed");
  refused(()->EmergencyCaseEvents.validate("CARE_NOTE",null,null),"care note needs text");
  refused(()->EmergencyCaseEvents.validate("CARE_NOTE","X","text"),"care note has no code");
  ok(EmergencyCaseEvents.validate("ESCALATION","DOCTOR","Falling pressure")[0].equals("DOCTOR"),"escalate to doctor");
  ok(EmergencyCaseEvents.validate("ESCALATION","CHARGE","Agitated")[0].equals("CHARGE"),"escalate to charge nurse");
  refused(()->EmergencyCaseEvents.validate("ESCALATION","PHARMACY","x"),"unknown escalation target refused");
  refused(()->EmergencyCaseEvents.validate("ESCALATION","DOCTOR",null),"escalation needs a reason");
  ok(EmergencyCaseEvents.validate("SECOND_OPINION","2","Chest pain, under-triaged")[0].equals("2"),"second opinion keeps the level");
  refused(()->EmergencyCaseEvents.validate("SECOND_OPINION",null,"x"),"second opinion needs a level");
  refused(()->EmergencyCaseEvents.validate("SECOND_OPINION","2",null),"second opinion needs a reason");
  ok(EmergencyCaseEvents.validate("POLICE_CASE","PV 12/2026","Police request received")[0].equals("PV 12/2026"),"police case keeps the reference");
  ok(EmergencyCaseEvents.validate("POLICE_CASE",null,"Road accident")[0]==null,"police case without a reference");
  refused(()->EmergencyCaseEvents.validate("POLICE_CASE","PV 12/2026",null),"police case says what was brought");
  refused(()->EmergencyCaseEvents.validate("ORDER",null,"x"),"orders are not case events");
  System.out.println("EmergencyCareNoteEventsTest: "+assertions+" assertions passed");
 }
}
