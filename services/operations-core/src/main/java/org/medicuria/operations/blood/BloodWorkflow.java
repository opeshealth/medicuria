package org.medicuria.operations.blood;

import java.util.EnumSet;
import java.util.Set;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M15 life of one blood unit, pure and without database: RECEIVED, then AVAILABLE or QUARANTINED after the screening review, RESERVED, ISSUED, then
 * ADMINISTERED or RETURNED; DISCARDED is the end. Each action names the right it needs and the states it may start from. BloodStore asks
 * {@link #authorize} before every step; a new action belongs in this list first.
 */
public final class BloodWorkflow {
 private BloodWorkflow(){}
 public enum State { RECEIVED, QUARANTINED, AVAILABLE, RESERVED, ISSUED, ADMINISTERED, RETURNED, DISCARDED }
 public enum Action {
  RECORD_SCREENING("m15:intake",EnumSet.of(State.RECEIVED)),
  SCREEN_REVIEW("m15:screen_review",EnumSet.of(State.RECEIVED)),
  QUARANTINE("m15:screen_review",EnumSet.of(State.RECEIVED,State.AVAILABLE)),
  DISCARD("m15:discard",EnumSet.of(State.RECEIVED,State.QUARANTINED,State.AVAILABLE,State.RETURNED)),
  RESERVE("m15:reserve",EnumSet.of(State.AVAILABLE)),
  RELEASE_RESERVATION("m15:reserve",EnumSet.of(State.RESERVED)),
  ISSUE("m15:issue",EnumSet.of(State.RESERVED)),
  RETURN("m15:return",EnumSet.of(State.ISSUED)),
  /** Drawn "Receive on the ward" (V1292): another person than the issuer signs for the bag; the unit stays ISSUED. */
  RECEIVE_ON_WARD("m15:custody_receive",EnumSet.of(State.ISSUED)),
  RETURN_REVIEW("m15:return_review",EnumSet.of(State.RETURNED)),
  BEDSIDE_CHECK("m15:bedside_verify",EnumSet.of(State.ISSUED)),
  ADMINISTER("m15:administer",EnumSet.of(State.ISSUED)),
  RECORD_OBSERVATION("m15:monitor",EnumSet.of(State.ADMINISTERED)),
  REPORT_REACTION("m15:monitor",EnumSet.of(State.ADMINISTERED)),
  /** Drawn "Escalate to doctor": tells the doctors again, with a reason, while a reaction is open. */
  ESCALATE_REACTION("m15:monitor",EnumSet.of(State.ADMINISTERED)),
  REVIEW_REACTION("m15:reaction_review",EnumSet.of(State.ADMINISTERED)),
  COMPLETE_TRANSFUSION("m15:monitor",EnumSet.of(State.ADMINISTERED));
  public final String permission; public final Set<State> from;
  Action(String permission,Set<State> from){this.permission=permission;this.from=from;}
 }
 /** Throws for wrong permission, stale version or an action invalid from the current state. */
 public static void authorize(Action action,State current,long actualVersion,long expectedVersion,OperationWorkflow.Actor actor){
  actor.require(action.permission);
  state(action,current,actualVersion,expectedVersion);
 }
 /** Version and state only, for an action whose right was already checked (the second check has two possible rights). */
 public static void state(Action action,State current,long actualVersion,long expectedVersion){
  if(actualVersion!=expectedVersion)throw new WorkflowViolation("stale_version");
  if(!action.from.contains(current))throw new WorkflowViolation("invalid_state_transition");
 }
 public static boolean terminal(State s){return s==State.DISCARDED;}
 public static Set<String> permissions(){
  return Set.of("m15:read","m15:intake","m15:screen_review","m15:discard","m15:reserve","m15:issue","m15:custody_receive",
   "m15:return","m15:return_review","m15:bedside_verify","m15:administer","m15:monitor","m15:reaction_review","m15:audit");
 }
}
