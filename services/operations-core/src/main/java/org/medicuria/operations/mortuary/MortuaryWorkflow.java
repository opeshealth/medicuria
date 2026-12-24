package org.medicuria.operations.mortuary;

import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * The order of a mortuary case, pure and without database: RECEIVED, IDENTIFIED, STORED (moves stay STORED), RELEASE_REVIEWED, RELEASE_AUTHORIZED,
 * RELEASED. MortuaryStore asks {@link #decide} before every step. The person who took the body in never takes part in its release.
 */
public final class MortuaryWorkflow {
 private MortuaryWorkflow(){}
 public enum State { RECEIVED, IDENTIFIED, STORED, RELEASE_REVIEWED, RELEASE_AUTHORIZED, RELEASED }
 public enum Action { IDENTIFY, STORE, TRANSFER, REVIEW_RELEASE, AUTHORIZE_RELEASE, HANDOVER }
 public record Snapshot(UUID caseId, UUID cellId, UUID facilityId, UUID decedentRef,
   State state,long version,String currentStorage,UUID intakeActor,UUID lastActor) {}
 public record Decision(State next,String permission,boolean needsStorage,boolean needsReceiver,
                        boolean releaseSafetyCritical) {}
 /**
  * The next state for an action. Refuses another facility, a version changed by somebody else, a wrong state, a missing right, and a release step
  * by the person who did the intake.
  */
 public static Decision decide(Snapshot current,Action action,long version,
                               OperationWorkflow.Actor actor){
  Objects.requireNonNull(current);Objects.requireNonNull(action);Objects.requireNonNull(actor);
  if(!current.cellId().equals(actor.cell())||!current.facilityId().equals(actor.facility()))
   throw new WorkflowViolation("scope_denied");
  if(current.version()!=version)throw new WorkflowViolation("stale_version");
  final Decision next=switch(action){
   case IDENTIFY -> requireState(current,State.RECEIVED,
    new Decision(State.IDENTIFIED,"m27:identify",false,false,false));
   case STORE -> requireState(current,State.IDENTIFIED,
    new Decision(State.STORED,"m27:store",true,true,false));
   case TRANSFER -> requireState(current,State.STORED,
    new Decision(State.STORED,"m27:transfer",true,true,false));
   case REVIEW_RELEASE -> requireState(current,State.STORED,
    new Decision(State.RELEASE_REVIEWED,"m27:review",false,false,true));
   case AUTHORIZE_RELEASE -> requireState(current,State.RELEASE_REVIEWED,
    new Decision(State.RELEASE_AUTHORIZED,"m27:authorize",false,false,true));
   case HANDOVER -> requireState(current,State.RELEASE_AUTHORIZED,
    new Decision(State.RELEASED,"m27:handover",false,false,true));
  };
  actor.require(next.permission());
  if(next.releaseSafetyCritical()&&actor.actor().equals(current.intakeActor()))
   throw new WorkflowViolation("intake_maker_cannot_authorize_release");
  return next;
 }
 private static Decision requireState(Snapshot current,State required,Decision result){
  if(current.state()!=required)throw new WorkflowViolation("invalid_state_transition");
  return result;
 }
 /** A transfer goes to another place and is received by another person than the one who moves the body. */
 public static void validateTransfer(String prior,String destination,UUID actor,UUID recipient){
  if(destination==null||destination.equals(prior) || recipient==null||recipient.equals(actor))
   throw new WorkflowViolation("custody_transfer_requires_independent_receiver");
 }
 /** Reviewer, authorizer and intake person are three different people. */
 public static void requireIndependentApprovers(UUID reviewer,UUID authorizer,UUID intakeActor){
  if(reviewer==null||authorizer==null||reviewer.equals(authorizer)||
     reviewer.equals(intakeActor)||authorizer.equals(intakeActor))
   throw new WorkflowViolation("independent_release_authorization_required");
 }
 public static Set<String> permissions(){
  return Set.of("m27:intake","m27:read","m27:identify","m27:store",
   "m27:transfer","m27:custody_receive","m27:review","m27:authorize",
   "m27:handover","m27:audit","m27:mortality_reference");
 }
}
