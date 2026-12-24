package org.medicuria.operations.devices;

import org.junit.jupiter.api.Test;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.junit.jupiter.api.Assertions.*;

/**
 * The life of a medical device connection, from enrolled to retired, and the rules for quarantine and release. Needs no
 * database.
 */
final class M36WorkflowTest {
 @Test void lifecycleFollowsEnrolledMappedActiveQuarantinedRetired(){
  assertEquals("MAPPED",M36Workflow.deviceStep("ENROLLED","MARK_MAPPED").next());
  assertEquals("ACTIVE",M36Workflow.deviceStep("MAPPED","ACTIVATE").next());
  assertEquals("QUARANTINED",M36Workflow.deviceStep("ACTIVE","QUARANTINE").next());
  assertEquals("ACTIVE",M36Workflow.deviceStep("QUARANTINED","RELEASE").next());
  for(String s:new String[]{"ENROLLED","MAPPED","ACTIVE","QUARANTINED"})
   assertEquals("RETIRED",M36Workflow.deviceStep(s,"RETIRE").next());
 }
 @Test void invalidTransitionsAndRetiredTerminalAreRejected(){
  assertThrows(WorkflowViolation.class,()->M36Workflow.deviceStep("ENROLLED","ACTIVATE"));
  assertThrows(WorkflowViolation.class,()->M36Workflow.deviceStep("MAPPED","QUARANTINE"));
  assertThrows(WorkflowViolation.class,()->M36Workflow.deviceStep("ACTIVE","MARK_MAPPED"));
  for(String a:new String[]{"MARK_MAPPED","ACTIVATE","QUARANTINE","RELEASE","RETIRE","RELOCATE"})
   assertThrows(WorkflowViolation.class,()->M36Workflow.deviceStep("RETIRED",a));
  assertEquals("invalid_device_action",assertThrows(WorkflowViolation.class,()->M36Workflow.deviceStep("ACTIVE","DELETE")).getMessage());
 }
 @Test void independenceRulesAreDeclared(){
  assertTrue(M36Workflow.deviceStep("MAPPED","ACTIVATE").independentOfCreator());
  assertTrue(M36Workflow.deviceStep("QUARANTINED","RELEASE").independentOfLastActor());
  assertTrue(M36Workflow.deviceStep("ACTIVE","QUARANTINE").needsReason());
 }
 @Test void classificationIsFailClosedAndOrdered(){
  assertEquals("DEVICE_NOT_ACTIVE",M36Workflow.classify(false,true,true,60,0,1).reason());
  assertEquals("NO_MAPPING",M36Workflow.classify(true,false,false,60,0,1).reason());
  assertEquals("UNIT_MISMATCH",M36Workflow.classify(true,true,false,60,0,1).reason());
  assertEquals("CLOCK_POLICY_MISSING",M36Workflow.classify(true,true,true,null,0,1).reason());
  assertEquals("CLOCK_SKEW_EXCEEDED",M36Workflow.classify(true,true,true,60,61,1).reason());
  assertEquals("CLOCK_SKEW_EXCEEDED",M36Workflow.classify(true,true,true,60,-61,1).reason());
  assertEquals("NO_ASSOCIATION",M36Workflow.classify(true,true,true,60,0,0).reason());
  assertEquals("NO_ASSOCIATION",M36Workflow.classify(true,true,true,60,0,2).reason());
  var ok=M36Workflow.classify(true,true,true,60,60,1);
  assertEquals("ACCEPTED",ok.status());assertNull(ok.reason());
 }
 @Test void onlyEvidenceResolvableReasonsAreReleasable(){
  assertTrue(M36Workflow.releasable("NO_ASSOCIATION"));
  assertTrue(M36Workflow.releasable("CLOCK_SKEW_EXCEEDED"));
  assertTrue(M36Workflow.releasable("CLOCK_POLICY_MISSING"));
  assertFalse(M36Workflow.releasable("UNIT_MISMATCH"));
  assertFalse(M36Workflow.releasable("NO_MAPPING"));
  assertFalse(M36Workflow.releasable("DEVICE_NOT_ACTIVE"));
  assertFalse(M36Workflow.releasable(null));
 }
}
