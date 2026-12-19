package org.medicuria.operations.domain;

import java.util.*;
import org.junit.jupiter.api.Test;
import static org.junit.jupiter.api.Assertions.*;

/** Drawing 18 work-order and commissioning steps: each exists only from the drawn states, carries its reason, and a resumed order needs its technician. */
final class M23SupportDrawingStepsTest {
 private static boolean step(String from,String action,String to){
  return ModuleCatalog.require("M23").steps().stream().anyMatch(s->s.from().equals(from)&&s.action().equals(action)&&s.to().equals(to));
 }
 @Test void waitingForPartsAndEscalationFollowTheDrawing(){
  assertTrue(step("WORK_ASSIGNED","HOLD_FOR_PARTS","WORK_HELD"));
  assertTrue(step("WORK_HELD","PARTS_ARRIVED","WORK_ASSIGNED"));
  for(String from:List.of("WORK_DRAFT","WORK_OPEN","WORK_ASSIGNED","WORK_HELD"))assertTrue(step(from,"ESCALATE_WORK","WORK_ESCALATED"),from);
  assertTrue(step("WORK_ESCALATED","RESUME_WORK","WORK_ASSIGNED"));
  // never from a finished or verified order
  assertFalse(step("WORK_VERIFIED","ESCALATE_WORK","WORK_ESCALATED"));
  assertFalse(step("WORK_COMPLETE_PENDING_VERIFICATION","HOLD_FOR_PARTS","WORK_HELD"));
 }
 @Test void rejectingAtCommissioningIsAMakerCheckerStep(){
  for(String from:List.of("REGISTERED","COMMISSIONED")){
   var s=ModuleCatalog.require("M23").steps().stream().filter(x->x.from().equals(from)&&x.action().equals("REJECT_COMMISSIONING")).findFirst().orElseThrow();
   assertEquals("COMMISSION_REJECTED",s.to());
   assertTrue(s.makerChecker(),from);
  }
  assertFalse(step("ACTIVE","REJECT_COMMISSIONING","COMMISSION_REJECTED"));
 }
 @Test void reasonsAndTechnicianAreRequired(){
  for(String[] c:new String[][]{{"WORK_ORDER","HOLD_FOR_PARTS"},{"WORK_ORDER","ESCALATE_WORK"},{"ASSET","REJECT_COMMISSIONING"}})
   assertThrows(WorkflowViolation.class,()->OperationalRules.requireFields("M23",c[0],c[1],Map.of()),c[1]);
  assertDoesNotThrow(()->OperationalRules.requireFields("M23","WORK_ORDER","HOLD_FOR_PARTS",Map.of("stepReason","Pump seal on order")));
  assertThrows(WorkflowViolation.class,()->OperationalRules.requireFields("M23","WORK_ORDER","RESUME_WORK",Map.of()));
  assertTrue(ModuleCatalog.require("M23").allowedFields().contains("stepReason"));
 }
}
