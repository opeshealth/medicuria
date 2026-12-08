package org.medicuria.operations;

import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/** R-W8-04: the verifier of maintenance work is independent of the assigned technician and of whoever recorded it complete. */
final class MaintenanceGuardsTest {
 private static final UUID TECH=UUID.fromString("11111111-1111-4111-8111-111111111111");
 private static final UUID COMPLETER=UUID.fromString("22222222-2222-4222-8222-222222222222");
 private static final UUID INSPECTOR=UUID.fromString("33333333-3333-4333-8333-333333333333");
 private static String denied(Runnable r){return assertThrows(WorkflowViolation.class,r::run).getMessage();}

 @Test void anIndependentInspectorMayVerify(){
  assertDoesNotThrow(()->MaintenanceGuards.requireIndependentVerifier(INSPECTOR,TECH.toString(),COMPLETER));
  assertDoesNotThrow(()->MaintenanceGuards.requireIndependentVerifier(INSPECTOR,TECH.toString(),TECH));
 }
 @Test void theAssignedTechnicianCannotVerify(){
  assertEquals("verifier_must_be_independent_of_technician",
   denied(()->MaintenanceGuards.requireIndependentVerifier(TECH,TECH.toString().toUpperCase(),COMPLETER)));
  assertEquals("verifier_must_be_independent_of_technician",
   denied(()->MaintenanceGuards.requireIndependentVerifier(INSPECTOR,null,COMPLETER)));
 }
 @Test void whoeverRecordedTheWorkCompleteCannotVerifyIt(){
  assertEquals("verifier_must_be_independent_of_completer",
   denied(()->MaintenanceGuards.requireIndependentVerifier(COMPLETER,TECH.toString(),COMPLETER)));
 }
 @Test void aMissingCompletionRecordFailsClosed(){
  assertEquals("work_completion_not_recorded",
   denied(()->MaintenanceGuards.requireIndependentVerifier(INSPECTOR,TECH.toString(),null)));
 }
}
