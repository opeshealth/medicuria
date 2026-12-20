package org.medicuria.operations.billing;

import static org.junit.jupiter.api.Assertions.assertDoesNotThrow;
import static org.junit.jupiter.api.Assertions.assertThrows;

import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/** m19:closings_read (director overview) reads closed shifts only; m19:read reads every shift. */
class ShiftClosingsReadTest {
 private static OperationWorkflow.Actor actor(String... p){
  return new OperationWorkflow.Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(p));
 }
 @Test void closingsReadSeesClosedShiftsOnly(){
  var a=actor("m19:closings_read");
  assertDoesNotThrow(()->CashierService.requireShiftRead(a,"CLOSED"));
  assertThrows(WorkflowViolation.class,()->CashierService.requireShiftRead(a,"OPEN"));
  assertThrows(WorkflowViolation.class,()->CashierService.requireShiftRead(a,null));
 }
 @Test void fullReadSeesEveryShift(){
  var a=actor("m19:read");
  assertDoesNotThrow(()->CashierService.requireShiftRead(a,null));
  assertDoesNotThrow(()->CashierService.requireShiftRead(a,"OPEN"));
 }
 @Test void nothingWithoutAGrant(){
  assertThrows(WorkflowViolation.class,()->CashierService.requireShiftRead(actor("m22:read"),"CLOSED"));
 }
}
