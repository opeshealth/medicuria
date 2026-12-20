package org.medicuria.triage;

/** V740 accompanying person on the emergency intake: name required, relationship and phone optional, phone digits only. Synthetic values only. */
public final class EmergencyIntakeCompanionTest {
 static int assertions;
 static void ok(boolean condition,String what){assertions++;if(!condition)throw new AssertionError(what);}
 static boolean refused(Runnable r){try{r.run();return false;}catch(IllegalArgumentException e){return true;}}
 public static void main(String[] args){
  var c=new EmergencyIntakeService.Companion("  Test Companion ","Sibling","+237 600 000 000");
  ok(c.name().equals("Test Companion"),"name trimmed");
  ok(c.relationship().equals("Sibling")&&c.phone().equals("+237 600 000 000"),"kept");
  var bare=new EmergencyIntakeService.Companion("Test Companion","  ",null);
  ok(bare.relationship()==null&&bare.phone()==null,"blank optional parts are not recorded");
  ok(refused(()->new EmergencyIntakeService.Companion(" ","Sibling",null)),"name required");
  ok(refused(()->new EmergencyIntakeService.Companion("Test","x","call me")),"phone digits only");
  ok(refused(()->new EmergencyIntakeService.Companion("x".repeat(201),null,null)),"name length");
  ok(TriageIntakeService.emergencyIntake("EMERGENCY_PROVISIONAL")&&TriageIntakeService.emergencyIntake("EMERGENCY_KNOWN"),"both intake kinds are emergencies");
  ok(!TriageIntakeService.emergencyIntake(null)&&!TriageIntakeService.emergencyIntake("ROUTINE"),"other kinds are not");
  System.out.println("EmergencyIntakeCompanionTest: "+assertions+" assertions passed");
 }
}
