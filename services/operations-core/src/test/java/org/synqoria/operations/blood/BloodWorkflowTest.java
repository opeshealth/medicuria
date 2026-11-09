package org.synqoria.operations.blood;

import java.util.Set;
import java.util.UUID;
import org.junit.jupiter.api.Test;
import org.synqoria.operations.blood.BloodWorkflow.Action;
import org.synqoria.operations.blood.BloodWorkflow.State;
import org.synqoria.operations.domain.OperationWorkflow;
import org.synqoria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

final class BloodWorkflowTest {
 private OperationWorkflow.Actor actor(String...p){return new OperationWorkflow.Actor(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(p));}
 @Test void everyActionRequiresItsPermission(){
  for(Action a:Action.values()){
   var none=actor("m15:read");
   var ex=assertThrows(WorkflowViolation.class,()->BloodWorkflow.authorize(a,a.from.iterator().next(),1,1,none));
   assertEquals("capability_denied",ex.getMessage(),a.name());
   assertDoesNotThrow(()->BloodWorkflow.authorize(a,a.from.iterator().next(),1,1,actor(a.permission)));
  }
 }
 @Test void staleVersionAndWrongStateAreRejected(){
  var a=actor("m15:issue");
  assertEquals("stale_version",assertThrows(WorkflowViolation.class,()->BloodWorkflow.authorize(Action.ISSUE,State.RESERVED,2,1,a)).getMessage());
  assertEquals("invalid_state_transition",assertThrows(WorkflowViolation.class,()->BloodWorkflow.authorize(Action.ISSUE,State.AVAILABLE,1,1,a)).getMessage());
 }
 @Test void noActionLeavesDiscardedOrSkipsStages(){
  for(Action a:Action.values())assertFalse(a.from.contains(State.DISCARDED),a.name());
  assertFalse(Action.ISSUE.from.contains(State.AVAILABLE),"cannot issue without reservation");
  assertFalse(Action.ADMINISTER.from.contains(State.RESERVED),"cannot administer without issue");
  assertFalse(Action.RESERVE.from.contains(State.RECEIVED),"cannot reserve an unscreened unit");
  assertFalse(Action.RESERVE.from.contains(State.QUARANTINED));
  assertEquals(Set.of(State.RETURNED),Action.RETURN_REVIEW.from,"a returned unit requires review");
 }
 @Test void everyPermissionIsDeclared(){
  for(Action a:Action.values())assertTrue(BloodWorkflow.permissions().contains(a.permission),a.permission);
 }
}
