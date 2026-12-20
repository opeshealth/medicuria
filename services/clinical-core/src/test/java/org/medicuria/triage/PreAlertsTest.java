package org.medicuria.triage;

import java.util.*;

/** V843 ambulance pre-alerts without a database: accepted values, replay digest, route table. Synthetic values only. */
public final class PreAlertsTest {
 static int assertions;
 static void ok(boolean condition,String what){assertions++;if(!condition)throw new AssertionError(what);}
 static void refused(Runnable r,String what){try{r.run();}catch(IllegalArgumentException e){assertions++;return;}throw new AssertionError(what);}

 public static void main(String[] args){
  ok(PreAlerts.text("  Road accident, two adults \n",1000,"what").equals("Road accident, two adults"),"trimmed");
  refused(()->PreAlerts.text("",1000,"what"),"empty refused");
  refused(()->PreAlerts.text("a\u0001b",1000,"what"),"control character refused");
  refused(()->PreAlerts.text("x".repeat(201),200,"from"),"too long refused");
  ok(PreAlerts.minutes(15L)==15&&PreAlerts.minutes(0)==0&&PreAlerts.minutes(1440)==1440,"minutes bounds");
  refused(()->PreAlerts.minutes(1441),"over the 1440 ceiling refused");
  refused(()->PreAlerts.minutes(-1),"negative refused");
  refused(()->PreAlerts.minutes(1.5),"fraction refused");
  refused(()->PreAlerts.minutes("10"),"text refused");
  ok(PreAlerts.digest("a","b",1).equals(PreAlerts.digest("a","b",1)),"digest stable");
  ok(!PreAlerts.digest("a","b",1).equals(PreAlerts.digest("a","b",2)),"digest covers minutes");
  ok(PreAlerts.OUTCOMES.equals(Set.of("ARRIVED","CANCELLED")),"closure outcomes");
  String id="0b8f2c1e-4a6d-4c1b-9e2f-3a4b5c6d7e8f";
  ok(PreAlertHttpHandler.handles("/api/v1/triage/emergency/pre-alerts"),"list route");
  ok(PreAlertHttpHandler.handles("/api/v1/triage/emergency/pre-alerts/"+id+"/close"),"close route");
  ok(!PreAlertHttpHandler.handles("/api/v1/triage/emergency/pre-alerts/"+id),"no single read route");
  ok(!PreAlertHttpHandler.handles("/api/v1/triage/emergency/pre-alerts/"+id.toUpperCase()+"/close"),"upper-case id refused");
  ok(PreAlertHttpHandler.status("already_closed")==409&&PreAlertHttpHandler.status("permission_denied")==403&&PreAlertHttpHandler.status("not_found")==404,"statuses");
  System.out.println("PreAlertsTest: "+assertions+" assertions passed");
 }
}
