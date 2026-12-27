package org.medicuria.operations.devices;

import java.util.Set;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M36 finite-state and classification rules. Pure: no database, no clock, no invented clinical value.
 * Device lifecycle (Architecture v2.1): enrolled -> mapped -> active <-> quarantined; any non-retired -> retired (terminal).
 */
public final class M36Workflow {
 private M36Workflow(){}
 public record DeviceStep(String next,String permission,boolean needsReason,boolean independentOfCreator,
                          boolean independentOfLastActor){}
 /** The next state for an action, with the right it needs and who may not do it. Refuses an action the present state does not allow. */
 public static DeviceStep deviceStep(String state,String action){
  if(state==null||action==null)throw new WorkflowViolation("invalid_device_action");
  return switch(action){
   case "MARK_MAPPED"->require(state,"ENROLLED",new DeviceStep("MAPPED","m36:lifecycle",false,false,false));
   case "ACTIVATE"->require(state,"MAPPED",new DeviceStep("ACTIVE","m36:activate",false,true,false));
   case "QUARANTINE"->require(state,"ACTIVE",new DeviceStep("QUARANTINED","m36:lifecycle",true,false,false));
   case "RELEASE"->require(state,"QUARANTINED",new DeviceStep("ACTIVE","m36:activate",false,false,true));
   case "RETIRE"->{
    if("RETIRED".equals(state))throw new WorkflowViolation("invalid_state_transition");
    yield new DeviceStep("RETIRED","m36:lifecycle",true,false,false);
   }
   case "RELOCATE"->{
    if("RETIRED".equals(state))throw new WorkflowViolation("invalid_state_transition");
    yield new DeviceStep(state,"m36:enrol",false,false,false);
   }
   default->throw new WorkflowViolation("invalid_device_action");
  };
 }
 private static DeviceStep require(String state,String required,DeviceStep step){
  if(!required.equals(state))throw new WorkflowViolation("invalid_state_transition");
  return step;
 }
 public record Classification(String status,String reason){}
 /**
  * First failing safety check wins; a reading is ACCEPTED only when every check passes. maxSkewSeconds==null means NO approved
  * clock policy exists, which quarantines (fail closed) rather than assuming a tolerance.
  */
 public static Classification classify(boolean deviceUsable,boolean mappingApproved,boolean unitMatches,
                                       Integer maxSkewSeconds,long skewSeconds,int matchingAssociations){
  if(!deviceUsable)return new Classification("QUARANTINED","DEVICE_NOT_ACTIVE");
  if(!mappingApproved)return new Classification("QUARANTINED","NO_MAPPING");
  if(!unitMatches)return new Classification("QUARANTINED","UNIT_MISMATCH");
  if(maxSkewSeconds==null)return new Classification("QUARANTINED","CLOCK_POLICY_MISSING");
  if(Math.abs(skewSeconds)>maxSkewSeconds)return new Classification("QUARANTINED","CLOCK_SKEW_EXCEEDED");
  if(matchingAssociations!=1)return new Classification("QUARANTINED","NO_ASSOCIATION");
  return new Classification("ACCEPTED",null);
 }
 /** Unit, mapping and inactive-device faults cannot be repaired by a reviewer (no invented conversion): reject only. */
 public static boolean releasable(String reason){
  return reason!=null&&Set.of("NO_ASSOCIATION","CLOCK_POLICY_MISSING","CLOCK_SKEW_EXCEEDED").contains(reason);
 }
 public static Set<String> permissions(){
  return Set.of("m36:read","m36:model_propose","m36:model_decide","m36:policy_propose","m36:policy_decide","m36:settings_decide","m36:enrol",
   "m36:map_propose","m36:map_decide","m36:lifecycle","m36:activate","m36:associate","m36:verify","m36:ingest",
   "m36:review","m36:gateway","m36:diagnose","m36:audit");
 }
}
