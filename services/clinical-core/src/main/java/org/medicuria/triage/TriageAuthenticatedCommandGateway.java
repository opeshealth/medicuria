package org.medicuria.triage;

import org.medicuria.security.*;
import java.util.*;
import java.util.function.UnaryOperator;

/** Authenticated application command gateway. Requires server-verified actor/evidence; not an HTTP endpoint. */
public final class TriageAuthenticatedCommandGateway {
 /** @param observations one set of vital signs (OBSERVATION_SET); null for every other action */
 public record Input(String action,String text,UUID reference,TriageCase.Observation observation,List<TriageCase.Observation> observations) {
  public Input(String action,String text,UUID reference,TriageCase.Observation observation){this(action,text,reference,observation,null);}
  public Input {observations=observations==null?null:List.copyOf(observations);if(action==null||!action.matches("[A-Z_]{2,80}")||text!=null&&text.length()>4000)throw new IllegalArgumentException("invalid triage action");}
  public static Input simple(String action){return new Input(action,null,null,null);}
  public static Input text(String action,String value){return new Input(action,value,null,null);}
  public static Input reference(String action,UUID value){return new Input(action,null,value,null);}
  public static Input observation(String action,TriageCase.Observation value){return new Input(action,null,null,value);}
  // The set is added only where there is one, so the fingerprint of every other command stays what it was.
  String canonical(){return "action="+action+"|text="+(text==null?"null":text.length()+":"+text)+"|ref="+reference+"|observation="+observation+(observations==null?"":"|observations="+observations);}
 }
 private final TriageCommandCoordinator coordinator;
 private final TriageIntakeService intake=new TriageIntakeService();
 private final TriageQueueService queue=new TriageQueueService();
 private final TriageAssessmentService assessment=new TriageAssessmentService();
 private final TriagePriorityService priority=new TriagePriorityService();
 private final TriageHandoverService handover=new TriageHandoverService();
 private final TriageAcuityPolicy.Source acuity;
 private final TriagePaymentClearance clearance;
 /** Test-only (package-private): priority is an unvalidated label and QUEUE_CALL skips the first-look/payment rule. Unreachable from the composition roots, which live in other packages. */
 TriageAuthenticatedCommandGateway(TriageCommandCoordinator coordinator){this(coordinator,null,null,true);}
 /** Test-only (package-private): acuity policy enforced, payment clearance skipped. */
 TriageAuthenticatedCommandGateway(TriageCommandCoordinator coordinator,TriageAcuityPolicy.Source acuity){this(coordinator,Objects.requireNonNull(acuity),null,true);}
 /** Production constructor: every argument is required. A priority must be a label of the facility ACTIVE acuity policy; a routine call also needs the first look and a live M19 payment clearance. An emergency never waits for either. */
 public TriageAuthenticatedCommandGateway(TriageCommandCoordinator coordinator,TriageAcuityPolicy.Source acuity,TriagePaymentClearance clearance){this(coordinator,Objects.requireNonNull(acuity,"acuity policy source required"),Objects.requireNonNull(clearance,"payment clearance required"),false);}
 private TriageAuthenticatedCommandGateway(TriageCommandCoordinator coordinator,TriageAcuityPolicy.Source acuity,TriagePaymentClearance clearance,boolean testOnly){this.coordinator=Objects.requireNonNull(coordinator);this.acuity=acuity;this.clearance=clearance;}
 private TriageAcuityPolicy activePolicy(TrustedAccessContext actor){
  return acuity.active(actor).orElseThrow(()->new IllegalArgumentException("no active acuity policy for this facility"));
 }
 public TriageCommandCoordinator.Result execute(TrustedAccessContext actor,TrustedClinicalAccessEvidence proof,TriagePersistencePort.Scope scope,TriageCommand command,Input input){
  var result=run(actor,proof,scope,command,input);
  announce(actor,scope,command,input);
  return result;
 }
 /** Records a committed triage call for the patient's notification and the waiting-room display (QueueCalls.triage, V490). */
 @FunctionalInterface public interface CallAnnouncer { void announce(TrustedAccessContext actor,UUID command,UUID caseId,UUID patient,String outcome,java.time.Instant now); }
 private volatile CallAnnouncer announcer;
 public TriageAuthenticatedCommandGateway announcedBy(CallAnnouncer callAnnouncer){this.announcer=callAnnouncer;return this;}
 /** QUEUE_CALL, QUEUE_RECALL and QUEUE_PATIENT_UNAVAILABLE become a call record after the case is committed; a failure there never undoes the call. */
 static String callOutcome(String action){
  return switch(action){case "QUEUE_CALL"->"CALLED";case "QUEUE_RECALL"->"RECALLED";case "QUEUE_PATIENT_UNAVAILABLE"->"NO_ANSWER";default->null;};
 }
 private void announce(TrustedAccessContext actor,TriagePersistencePort.Scope scope,TriageCommand command,Input input){
  var to=announcer;String outcome=callOutcome(input.action());
  if(to==null||outcome==null)return;
  try{to.announce(actor,command.commandId(),scope.caseId(),scope.patient(),outcome,command.trustedNow());}
  catch(RuntimeException e){System.err.println("triage call was not announced: "+e.getClass().getSimpleName());}
 }
 /**
  * Runs one command: input shape, permission, hospital policy, then the change with its audit and outbox rows.
  * A retry of the same command answers the stored result.
  */
 private TriageCommandCoordinator.Result run(TrustedAccessContext actor,TrustedClinicalAccessEvidence proof,TriagePersistencePort.Scope scope,TriageCommand command,Input input){
  if(input==null)throw new IllegalArgumentException("triage input required");
  validateInput(input);
  String cap=capability(input.action());
  boolean priorityAction=input.action().equals("CLINICIAN_PRIORITY_SET")||input.action().equals("CLINICIAN_PRIORITY_REVISED");
  final TriageAcuityPolicy policy=acuity!=null&&priorityAction?activePolicy(actor):null;
  if(policy!=null)policy.require(input.text());
  final String policyTag=policy==null?null:policy.policyId()+"@v"+policy.version();
  if(input.action().equals("PAYMENT_CHECK")){
   if(clearance==null)throw new IllegalArgumentException("unsupported triage operation");
   // the caller is authorized before M19 is asked, and M19 is asked before the case is locked
   TriageAuthorization.require(actor,proof,scope.tenant(),scope.facility(),scope.patient(),cap,command.trustedNow());
   var answer=clearance.current(actor,scope.patient(),scope.caseId());
   return coordinator.mutate(actor,proof,scope,command,cap,input.action(),input.canonical(),c->queue.recordPaymentCheck(actor,proof,c,command,answer));
  }
  if(input.action().equals("QUEUE_CALL")&&clearance!=null){
   // The hospital's workflow rules (V504), read before the case is locked; a rule that cannot be read keeps its check.
   boolean firstLook=org.medicuria.workflowrules.WorkflowRules.enforced(rules,actor,org.medicuria.workflowrules.WorkflowRule.TRIAGE_FIRST_LOOK_BEFORE_CALL);
   boolean pay=org.medicuria.workflowrules.WorkflowRules.enforced(rules,actor,org.medicuria.workflowrules.WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION);
   try{return coordinator.mutate(actor,proof,scope,command,cap,input.action(),input.canonical(),c->queue.call(actor,proof,c,command,null,firstLook,pay));}
   catch(TriageRoutineCallRefused first){
    if(!first.code().equals(TriageRoutineCallRefused.ASK))throw first;
    // the first attempt rolled back, so no case lock is held while M19 is read
    var answer=clearance.current(actor,scope.patient(),scope.caseId());
    return coordinator.mutate(actor,proof,scope,command,cap,input.action(),input.canonical(),c->queue.call(actor,proof,c,command,answer,firstLook,pay));
   }
  }
  // The case ends together with the patient's tickets and the arrival, or not at all.
  if(input.action().equals("PATIENT_LEFT"))
   return coordinator.mutate(actor,proof,scope,command,cap,input.action(),input.canonical(),c->queue.recordPatientLeft(actor,proof,c,command),
    (transaction,after)->TriageCaseEnd.left(transaction,actor,after,command.trustedNow()));
  UnaryOperator<TriageCase> action=switch(input.action()) {
   case "ARRIVAL_REASON" -> c->intake.recordArrivalReason(actor,proof,c,command,input.text());
   case "LANGUAGE" -> c->intake.recordPreferredLanguage(actor,proof,c,command,input.text());
   case "INTERPRETER_REQUEST" -> c->intake.requestInterpreter(actor,proof,c,command,input.text());
   case "ACCESSIBILITY_SUPPORT" -> c->intake.recordAccessibilitySupport(actor,proof,c,command,input.text());
   case "IDENTITY_VERIFICATION" -> c->intake.recordIdentityVerification(actor,proof,c,command,input.text());
   case "ARRIVAL_CHANNEL" -> c->intake.recordArrivalChannel(actor,proof,c,command,input.text());
   case "REFERRAL_REFERENCE" -> c->intake.recordReferralReference(actor,proof,c,command,input.text());
   case "ATTENDANT_CONTACT" -> c->intake.recordAttendantContact(actor,proof,c,command,input.text());
   case "CONSENT_EVIDENCE" -> c->intake.recordConsentEvidence(actor,proof,c,command,input.text());
   case "FIRST_LOOK" -> c->queue.firstLook(actor,proof,c,command,input.text());
   case "QUEUE_ENQUEUE" -> c->queue.enqueue(actor,proof,c,command,input.reference());
   case "QUEUE_CALL" -> c->queue.call(actor,proof,c,command);
   case "QUEUE_RECALL" -> c->queue.recall(actor,proof,c,command);
   case "QUEUE_RETURN" -> c->queue.returnToWaiting(actor,proof,c,command);
   case "QUEUE_PAUSE" -> c->queue.pause(actor,proof,c,command);
   case "QUEUE_RESUME" -> c->queue.resume(actor,proof,c,command);
   case "QUEUE_MOVE_STATION" -> c->queue.moveStation(actor,proof,c,command,input.reference());
   case "QUEUE_PATIENT_UNAVAILABLE" -> c->queue.recordPatientUnavailable(actor,proof,c,command);
   case "SAFETY_HOLD" -> c->queue.placeSafetyHold(actor,proof,c,command);
   case "SAFETY_HOLD_RELEASE" -> c->queue.releaseSafetyHold(actor,proof,c,command);
   case "ASSESSMENT_BEGIN" -> c->assessment.begin(actor,proof,c,command);
   case "OBSERVATION_RECORD" -> c->assessment.recordObservation(actor,proof,c,command,input.observation());
   case "OBSERVATION_SET" -> c->assessment.recordObservationSet(actor,proof,c,command,input.observations());
   case "OBSERVATION_CORRECTION" -> c->assessment.correctObservation(actor,proof,c,command,input.observation());
   case "ASSESSMENT_NARRATIVE" -> c->assessment.recordFreeText(actor,proof,c,command,input.text());
   case "ASSESSMENT_DEVICE_SOURCE" -> c->assessment.recordSourceDevice(actor,proof,c,command,input.text());
   case "PATIENT_STATEMENT" -> c->assessment.recordPatientStatement(actor,proof,c,command,input.text());
   case "ALLERGY_REVIEW_REFERENCE" -> c->assessment.recordAllergyReviewEvidence(actor,proof,c,command,input.text());
   case "ASSESSMENT_ATTEST" -> c->assessment.attestAssessment(actor,proof,c,command);
   case "ASSESSMENT_ADDENDUM" -> c->assessment.recordAssessmentAddendum(actor,proof,c,command,input.text());
   case "MEASUREMENT_DECLINED" -> c->assessment.recordDeclinedMeasurement(actor,proof,c,command,input.text());
   case "CLINICIAN_PRIORITY_SET" -> c->priority.setClinicianPriority(actor,proof,c,command,input.text(),policyTag,secondCheckOn(actor));
   case "CLINICIAN_PRIORITY_REVISED" -> c->priority.reviseClinicianPriority(actor,proof,c,command,input.text(),policyTag);
   case "REASSESSMENT_REQUESTED" -> c->priority.requestReassessment(actor,proof,c,command);
   case "REASSESSMENT_STARTED" -> c->priority.beginReassessment(actor,proof,c,command);
   case "REASSESSMENT_DOCUMENTED" -> c->priority.recordReassessment(actor,proof,c,command,input.text());
   case "REASSESSMENT_SEND_TO" -> c->priority.recordReassessmentSendTo(actor,proof,c,command,input.text());
   case "REASSESSMENT_COMPLETED" -> c->priority.completeReassessment(actor,proof,c,command);
   case "ESCALATION_RAISED" -> c->priority.raiseManualEscalation(actor,proof,c,command);
   case "ESCALATION_ACKNOWLEDGED" -> c->priority.acknowledgeEscalation(actor,proof,c,command);
   case "ESCALATION_RESOLVED" -> c->priority.resolveEscalation(actor,proof,c,command);
   case "PRIORITY_EVIDENCE_LINK" -> c->priority.recordPriorityEvidence(actor,proof,c,command,input.text());
   case "CLINICIAN_ASSIGNMENT" -> c->handover.assignClinician(actor,proof,c,command,input.reference());
   case "CLINICIAN_REASSIGNMENT" -> c->handover.reassignClinician(actor,proof,c,command,input.reference());
   case "HANDOVER_REQUEST" -> c->handover.requestHandover(actor,proof,c,command);
   case "HANDOVER_ACCEPT" -> c->handover.acceptHandover(actor,proof,c,command);
   case "HANDOVER_REJECT" -> c->handover.rejectHandover(actor,proof,c,command);
   case "HANDOVER_NOTE" -> c->handover.recordHandoverNote(actor,proof,c,command,input.text());
   case "RECEIVER_ACKNOWLEDGEMENT" -> c->handover.documentReceiverAcknowledgement(actor,proof,c,command);
   case "HANDOVER_FINALIZED" -> c->handover.finalizeHandover(actor,proof,c,command);
   case "TRIAGE_CLOSED" -> c->handover.closeTriage(actor,proof,c,command);
   case "HANDOVER_DESTINATION" -> c->handover.recordDestination(actor,proof,c,command,input.text());
   default -> throw new IllegalArgumentException("unsupported triage operation");
  };
  if(input.action().equals("ASSESSMENT_ATTEST")){
   UnaryOperator<TriageCase> attest=action;
   TriageCommandCoordinator.Joined send=null;
   // First delivery, sign and send: the consultation point given with the signature is stored as a held request and its outbox event in
   // the transaction that records the signature. A refused or repeated signature therefore writes nothing, and a recorded one cannot lose
   // its request (the outbox relay still finds it). Sending needs the same permission as sending by hand, checked before anything is
   // read or written. The routine payment rule and the emergency bypass decide when the patient appears, as before.
   if(input.reference()!=null){
    var to=destination;
    if(to==null)throw new IllegalArgumentException("triage command argument shape invalid");
    TriageAuthorization.require(actor,proof,scope.tenant(),scope.facility(),scope.patient(),cap,command.trustedNow());
    if(!actor.capabilities().contains("triage:queue")&&!actor.capabilities().contains("triage:handover"))throw new SecurityException("clinical resource unavailable");
    // Asked before the case is locked and kept, not thrown: the transaction first answers a case the caller cannot see (404), a repeat of
    // a recorded signature (its first answer) and a stale revision; only then is a signature refused for its destination, before it is applied.
    final RuntimeException refused=to.refusal(actor,input.reference());
    UnaryOperator<TriageCase> sign=action;
    attest=c->{if(refused!=null)throw refused;return sign.apply(c);};
    send=(transaction,after)->to.record(transaction,actor,after,input.reference(),command.trustedNow());
   }
   send=withCritical(actor,scope,command,send);
   var signed=new TriageCase[1];
   UnaryOperator<TriageCase> checked=attest;
   var result=coordinator.mutate(actor,proof,scope,command,cap,input.action(),input.canonical(),c->signed[0]=checked.apply(c),send);
   // Owner flow 2026-12-09, step 4: once the signature is committed, the patient is released to the doctor's queue they are held for, at
   // once. Not for a repeat, which changes nothing. A failure here never undoes the signature; the eligibility relay re-checks the hold.
   var follow=signedFollower;
   if(signed[0]!=null&&follow!=null)try{follow.signed(actor,signed[0],command.trustedNow());}
   catch(RuntimeException e){System.err.println("consultation queue did not follow a signed triage: "+e.getClass().getSimpleName());}
   return result;
  }
  // The alert event of an escalation is written in the escalation's own transaction: both are recorded, or neither; a repeat writes nothing.
  var alert=escalationAlert;
  if(input.action().equals("ESCALATION_RAISED")){
   var raised=new TriageCase[1];
   UnaryOperator<TriageCase> raise=action;
   TriageCommandCoordinator.Joined joined=alert==null?null:(transaction,after)->alert.raise(transaction,actor,after,command.commandId());
   var result=coordinator.mutate(actor,proof,scope,command,cap,input.action(),input.canonical(),c->raised[0]=raise.apply(c),joined);
   // An escalated patient is an emergency: the doctor's queue shows it at once, and a patient held for payment is let through.
   // A failure here never undoes the escalation; the eligibility relay re-checks the hold.
   if(raised[0]!=null){
    var queueFollower=follower;var release=signedFollower;
    if(queueFollower!=null)try{queueFollower.follow(actor,raised[0],false,command.trustedNow());}
    catch(RuntimeException e){System.err.println("consultation queue did not follow an escalation: "+e.getClass().getSimpleName());}
    if(release!=null)try{release.signed(actor,raised[0],command.trustedNow());}
    catch(RuntimeException e){System.err.println("held consultation request was not checked after an escalation: "+e.getClass().getSimpleName());}
   }
   return result;
  }
  boolean destination=input.action().equals("HANDOVER_DESTINATION");
  if(input.action().equals("REASSESSMENT_COMPLETED"))return coordinator.mutate(actor,proof,scope,command,cap,input.action(),input.canonical(),action,withReminder(actor,command,null,withCritical(actor,scope,command,null)));
  var reminder=priorityAction?withReminder(actor,command,policy,null):null;
  if(follower==null||!destination&&!priorityAction)return coordinator.mutate(actor,proof,scope,command,cap,input.action(),input.canonical(),action,reminder);
  var changed=new TriageCase[1];
  UnaryOperator<TriageCase> recorded=action;
  var result=coordinator.mutate(actor,proof,scope,command,cap,input.action(),input.canonical(),c->changed[0]=recorded.apply(c),reminder);
  // After the case is committed the consultation queue follows it. A failure here never undoes or hides the recorded decision.
  if(changed[0]!=null)try{follower.follow(actor,changed[0],destination,command.trustedNow());}
  catch(RuntimeException e){System.err.println("consultation queue did not follow a triage command: "+e.getClass().getSimpleName());}
  return result;
 }
 /** Keeps the consultation queue in step with a committed triage command (ConsultationJdbc.followTriage). */
 @FunctionalInterface public interface QueueFollower { void follow(TrustedAccessContext actor,TriageCase after,boolean destinationRecorded,java.time.Instant now); }
 private volatile QueueFollower follower;
 public TriageAuthenticatedCommandGateway followedBy(QueueFollower queueFollower){this.follower=queueFollower;return this;}
 /** Runs after a triage assessment is signed and committed (ConsultationEligibility.releaseAfterTriageSigned). */
 @FunctionalInterface public interface SignedFollower { void signed(TrustedAccessContext actor,TriageCase after,java.time.Instant now); }
 /**
  * The hospital's second-clinician setting (V503), read for the caller's facility when a priority is set. Without a reader (tests and older
  * compositions) the check stays on; a reader that fails also keeps it on, so an unreadable setting never removes a safeguard.
  */
 /** The hospital's workflow rules (V504). Without them the catalogue defaults apply; both composition roots wire the facility's own rules. */
 private volatile org.medicuria.workflowrules.WorkflowRules.Reader rules=org.medicuria.workflowrules.WorkflowRules.DEFAULTS;
 public TriageAuthenticatedCommandGateway workflowRules(org.medicuria.workflowrules.WorkflowRules.Reader reader){this.rules=java.util.Objects.requireNonNull(reader);return this;}
 public interface SecondCheckSetting { boolean on(TrustedAccessContext actor) throws Exception; }
 private volatile SecondCheckSetting secondCheck;
 public TriageAuthenticatedCommandGateway prioritySecondCheck(SecondCheckSetting setting){this.secondCheck=setting;return this;}
 private boolean secondCheckOn(TrustedAccessContext actor){
  var setting=secondCheck;
  if(setting==null)return true;
  try{return setting.on(actor);}catch(Exception unreadable){return true;}
 }
 private volatile SignedFollower signedFollower;
 public TriageAuthenticatedCommandGateway onTriageSigned(SignedFollower follower){this.signedFollower=follower;return this;}
 /** The consultation point a signed triage is sent to (ConsultationEligibility). */
 public interface SignDestination {
  /** Asked before the signature: the refusal for a point that is unknown or closed (an IllegalArgumentException, answered 422), or null. Handed back, not thrown. */
  RuntimeException refusal(TrustedAccessContext actor,UUID pointId);
  /** Stores the request to send on the transaction that records the signature: both are committed, or neither. */
  void record(java.sql.Connection signature,TrustedAccessContext actor,TriageCase signed,UUID pointId,java.time.Instant now) throws java.sql.SQLException;
 }
 /** Tells people about a manual escalation (TriageEscalationRelay.raise), on the transaction that records it. */
 @FunctionalInterface public interface EscalationAlert { void raise(java.sql.Connection escalation,TrustedAccessContext actor,TriageCase after,UUID command) throws java.sql.SQLException; }
 private volatile EscalationAlert escalationAlert;
 public TriageAuthenticatedCommandGateway alertingEscalations(EscalationAlert alert){this.escalationAlert=alert;return this;}
 /** The hospital's critical limits for this patient; empty when it has set none. */
 @FunctionalInterface public interface PatientLimits { List<org.medicuria.observation.api.CriticalLimits.Limit> of(TrustedAccessContext actor,UUID patient,java.time.Instant now) throws Exception; }
 private volatile PatientLimits patientLimits;
 public TriageAuthenticatedCommandGateway alertingCritical(PatientLimits limits){this.patientLimits=limits;return this;}
 /**
  * The work joined to a signature, with the alert of a reading beyond the hospital's own critical limit added. The limits are read before the case is
  * locked; when they cannot be read the nurse still signs, and the reading screen's own reminder stands.
  */
 private TriageCommandCoordinator.Joined withCritical(TrustedAccessContext actor,TriagePersistencePort.Scope scope,TriageCommand command,TriageCommandCoordinator.Joined first){
  var source=patientLimits;
  if(source==null)return first;
  List<org.medicuria.observation.api.CriticalLimits.Limit> limits;
  try{limits=source.of(actor,scope.patient(),command.trustedNow());}
  catch(Exception unreadable){System.err.println("critical limits were not read for a triage signature: "+unreadable.getClass().getSimpleName());return first;}
  if(limits.isEmpty())return first;
  return (transaction,after)->{
   if(first!=null)first.with(transaction,after);
   if(TriageEscalationRelay.beyond(after,limits))TriageEscalationRelay.raiseCritical(transaction,actor,after,command.commandId());
  };
 }
 /** Books the message that says a reassessment is due (TriageEscalationRelay.remind), on the transaction that starts its clock. */
 @FunctionalInterface public interface ReassessmentAlert { void remind(java.sql.Connection decision,TrustedAccessContext actor,TriageCase after,UUID command,java.time.Instant due) throws java.sql.SQLException; }
 private volatile ReassessmentAlert reassessmentAlert;
 public TriageAuthenticatedCommandGateway remindingReassessment(ReassessmentAlert alert){this.reassessmentAlert=alert;return this;}
 /**
  * The work joined to a priority or a finished reassessment, with the reminder of the next one added. The time is the hospital's own (its active
  * acuity policy); a level without a time books nothing, and a policy that cannot be read never stops the nurse.
  */
 private TriageCommandCoordinator.Joined withReminder(TrustedAccessContext actor,TriageCommand command,TriageAcuityPolicy known,TriageCommandCoordinator.Joined first){
  var alert=reassessmentAlert;
  if(alert==null||acuity==null)return first;
  TriageAcuityPolicy read=known;
  if(read==null)try{read=acuity.active(actor).orElse(null);}
  catch(RuntimeException unreadable){System.err.println("the acuity policy was not read for a reassessment reminder: "+unreadable.getClass().getSimpleName());}
  if(read==null)return first;
  final TriageAcuityPolicy inForce=read;
  return (transaction,after)->{
   if(first!=null)first.with(transaction,after);
   if(after.clinicianPriority()==null)return;
   var due=TriageAcuityPolicy.reassessmentBasis(after).flatMap(basis->inForce.reassessmentDueAt(after.clinicianPriority(),basis));
   if(due.isPresent())alert.remind(transaction,actor,after,command.commandId(),due.get());
  };
 }
 private volatile SignDestination destination;
 public TriageAuthenticatedCommandGateway sendingSignedTo(SignDestination signDestination){this.destination=signDestination;return this;}
 /** Refuses an input that carries more or less than its action needs. */
 private static void validateInput(Input input){
  // ASSESSMENT_ATTEST may carry the consultation point the patient is sent to; without one it signs only, as before.
  if(input.action().equals("ASSESSMENT_ATTEST")){
   if(input.observation()!=null||input.observations()!=null||input.text()!=null)throw new IllegalArgumentException("triage command argument shape invalid");
   return;
  }
  boolean needsRef=switch(input.action()){
   case "QUEUE_ENQUEUE","QUEUE_MOVE_STATION","CLINICIAN_ASSIGNMENT","CLINICIAN_REASSIGNMENT" -> true;
   default -> false;
  };
  boolean needsObs=input.action().equals("OBSERVATION_RECORD")||input.action().equals("OBSERVATION_CORRECTION");
  boolean needsText=switch(input.action()){
   case "ARRIVAL_REASON","LANGUAGE","INTERPRETER_REQUEST","ACCESSIBILITY_SUPPORT","IDENTITY_VERIFICATION","ARRIVAL_CHANNEL","REFERRAL_REFERENCE","ATTENDANT_CONTACT","CONSENT_EVIDENCE", "ASSESSMENT_NARRATIVE","ASSESSMENT_DEVICE_SOURCE","PATIENT_STATEMENT","ALLERGY_REVIEW_REFERENCE","ASSESSMENT_ADDENDUM","MEASUREMENT_DECLINED","CLINICIAN_PRIORITY_SET","CLINICIAN_PRIORITY_REVISED","REASSESSMENT_DOCUMENTED","REASSESSMENT_SEND_TO","PRIORITY_EVIDENCE_LINK","HANDOVER_NOTE","HANDOVER_DESTINATION","FIRST_LOOK" -> true;
   default -> false;
  };
  if((input.reference()!=null)!=needsRef||(input.observation()!=null)!=needsObs||(input.observations()!=null)!=input.action().equals("OBSERVATION_SET")||(input.text()!=null)!=needsText||needsText&&!TriageCase.safe(input.text(),4000))throw new IllegalArgumentException("triage command argument shape invalid");
 }
 /** The permission an action needs. A new action must be listed here, or it is refused. */
 public static String capability(String action){return switch(action){
  case "ARRIVAL_REASON","LANGUAGE","INTERPRETER_REQUEST","ACCESSIBILITY_SUPPORT","IDENTITY_VERIFICATION","ARRIVAL_CHANNEL","REFERRAL_REFERENCE","ATTENDANT_CONTACT","CONSENT_EVIDENCE" -> "triage:intake";
  case "QUEUE_ENQUEUE","QUEUE_CALL","QUEUE_RECALL","QUEUE_RETURN","QUEUE_PAUSE","QUEUE_RESUME","QUEUE_MOVE_STATION","QUEUE_PATIENT_UNAVAILABLE","PATIENT_LEFT","PAYMENT_CHECK" -> "triage:queue";
  case "SAFETY_HOLD","SAFETY_HOLD_RELEASE" -> "triage:manage";
  case "FIRST_LOOK","ASSESSMENT_BEGIN","OBSERVATION_RECORD","OBSERVATION_SET","OBSERVATION_CORRECTION","ASSESSMENT_NARRATIVE","ASSESSMENT_DEVICE_SOURCE","PATIENT_STATEMENT","ALLERGY_REVIEW_REFERENCE","MEASUREMENT_DECLINED","ESCALATION_RAISED" -> "triage:assess";
  case "ASSESSMENT_ATTEST","ASSESSMENT_ADDENDUM" -> "triage:sign";
  case "CLINICIAN_PRIORITY_SET","CLINICIAN_PRIORITY_REVISED","REASSESSMENT_REQUESTED","REASSESSMENT_STARTED","REASSESSMENT_DOCUMENTED","REASSESSMENT_SEND_TO","REASSESSMENT_COMPLETED","ESCALATION_ACKNOWLEDGED","ESCALATION_RESOLVED","PRIORITY_EVIDENCE_LINK" -> "triage:prioritize";
  case "CLINICIAN_ASSIGNMENT","CLINICIAN_REASSIGNMENT","HANDOVER_REQUEST","HANDOVER_NOTE","HANDOVER_FINALIZED","TRIAGE_CLOSED","HANDOVER_DESTINATION" -> "triage:handover";
  case "HANDOVER_ACCEPT","HANDOVER_REJECT","RECEIVER_ACKNOWLEDGEMENT" -> "triage:receive";
  default -> throw new IllegalArgumentException("unsupported triage action");
 };}
}
