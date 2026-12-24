package org.medicuria.triage;
import org.medicuria.security.*;
import java.util.*;
/** Only an explicitly authorized clinician may assign or change urgency. No algorithmic medical rules. */
public final class TriagePriorityService {
 public TriageCase setClinicianPriority(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String priority){return setClinicianPriority(a,e,c,q,priority,null,true);}
 /** @param policyTag acuity policy version the label was validated against (audit traceability), or null when unenforced */
 public TriageCase setClinicianPriority(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String priority,String policyTag){return setClinicianPriority(a,e,c,q,priority,policyTag,true);}
 /** @param secondCheck the hospital's setting (V503): true requires a clinician other than the signer; false lets the signer set it. */
 public TriageCase setClinicianPriority(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String priority,String policyTag,boolean secondCheck){
  return TriageMutation.change(a,e,c,q,"triage:prioritize","CLINICIAN_PRIORITY_SET",d->{d.require(TriageCase.Stage.ASSESSED);if(!d.signed||!TriageCase.safe(priority,64))throw new IllegalStateException("signed assessment and explicit priority required");boolean selfApproved=secondCheck&&requireSeparateSigner(a,c);d.priority=priority;if(selfApproved)d.metadata("prioritySignerOverride","EMERGENCY",64);d.stage=TriageCase.Stage.PRIORITIZED;if(policyTag!=null)d.metadata("priorityPolicy",policyTag,128);d.metadata("prioritySetBy",a.actorId().toString(),64);});
 }
 /** Refusal code: the actor who signed the assessment may not also set its clinician priority. */
 public static final String MAKER_CHECKER="maker_checker_required";
 /**
  * Separation of duties (maker-checker), when the hospital keeps it on (V503 setting, off by default): the clinician priority must be set by someone other than the person who signed
  * the assessment ({@code attestedBy}). A signed case with no recorded signer fails closed. An emergency case
  * (emergency intake, EMERGENCY first look, or an open manual escalation) is never held: the same person may proceed,
  * and the case records {@code prioritySignerOverride=EMERGENCY} so the self-approval is visible in audit.
  * @return true when the emergency exemption was used by the signer
  */
 static boolean requireSeparateSigner(TrustedAccessContext a,TriageCase c){
  String signer=c.metadata().get("attestedBy");
  boolean same=signer==null||signer.equals(a.actorId().toString());
  if(!same)return false;
  if(TriageQueueService.emergency(c))return true;
  throw new TriageRoutineCallRefused(MAKER_CHECKER);
 }
 public TriageCase reviseClinicianPriority(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String newPriority){return reviseClinicianPriority(a,e,c,q,newPriority,null);}
 public TriageCase reviseClinicianPriority(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String newPriority,String policyTag){
  return TriageMutation.change(a,e,c,q,"triage:prioritize","CLINICIAN_PRIORITY_REVISED",d->{d.require(TriageCase.Stage.PRIORITIZED,TriageCase.Stage.ASSIGNED);TriageMutation.requireRationale(q);if(!TriageCase.safe(newPriority,64)||newPriority.equals(d.priority))throw new IllegalArgumentException("new priority required");d.priority=newPriority;if(policyTag!=null)d.metadata("priorityPolicy",policyTag,128);d.metadata("priorityRevisionReason",q.rationale(),500);});
 }
 public TriageCase requestReassessment(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:prioritize","REASSESSMENT_REQUESTED",d->{d.require(TriageCase.Stage.ASSESSED,TriageCase.Stage.PRIORITIZED,TriageCase.Stage.ASSIGNED);TriageMutation.requireRationale(q);if(d.metadata.containsKey("reassessmentRequestedAt"))throw new IllegalStateException("request pending");d.metadata("reassessmentRequestedAt",q.trustedNow().toString(),64);d.metadata("reassessmentRequestReason",q.rationale(),500);});
 }
 public TriageCase beginReassessment(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:prioritize","REASSESSMENT_STARTED",d->{d.require(TriageCase.Stage.ASSESSED,TriageCase.Stage.PRIORITIZED,TriageCase.Stage.ASSIGNED);if(!d.metadata.containsKey("reassessmentRequestedAt")||d.metadata.containsKey("reassessmentStartedAt"))throw new IllegalStateException("request required");d.metadata("reassessmentStartedAt",q.trustedNow().toString(),64);});
 }
 public TriageCase recordReassessment(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String clinicianNarrative){
  return TriageMutation.change(a,e,c,q,"triage:prioritize","REASSESSMENT_DOCUMENTED",d->{d.require(TriageCase.Stage.ASSESSED,TriageCase.Stage.PRIORITIZED,TriageCase.Stage.ASSIGNED);if(!d.metadata.containsKey("reassessmentStartedAt"))throw new IllegalStateException("reassessment not started");d.metadata("reassessmentNarrative",clinicianNarrative,2000);});
 }
 /** Re-triage "Send to": the consultation point (its id) the nurse sends the patient to after reassessment. Stored on the audited case; the
  * consultation queue keeps its own routing. Recorded while the reassessment is open, before REASSESSMENT_COMPLETED. */
 public TriageCase recordReassessmentSendTo(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String pointId){
  if(pointId==null||!pointId.matches("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"))throw new IllegalArgumentException("consultation point id");
  return TriageMutation.change(a,e,c,q,"triage:prioritize","REASSESSMENT_SEND_TO",d->{d.require(TriageCase.Stage.ASSESSED,TriageCase.Stage.PRIORITIZED,TriageCase.Stage.ASSIGNED);if(!d.metadata.containsKey("reassessmentStartedAt"))throw new IllegalStateException("reassessment not started");d.metadata("reassessmentSendTo",pointId,36);});
 }
 public TriageCase completeReassessment(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:prioritize","REASSESSMENT_COMPLETED",d->{d.require(TriageCase.Stage.ASSESSED,TriageCase.Stage.PRIORITIZED,TriageCase.Stage.ASSIGNED);if(!d.metadata.containsKey("reassessmentNarrative"))throw new IllegalStateException("reassessment documentation required");d.reassessment=q.trustedNow();d.metadata.remove("reassessmentStartedAt");d.metadata.remove("reassessmentRequestedAt");d.metadata.remove("reassessmentNarrative");});
 }
 /** Asking for help is part of the assessment (triage:assess); setting a priority stays triage:prioritize. */
 public TriageCase raiseManualEscalation(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:assess","ESCALATION_RAISED",d->{d.requireOpen();TriageMutation.requireRationale(q);if(d.escalation!=null)throw new IllegalStateException("escalation already active");d.escalation=q.rationale();d.metadata("escalationRaisedBy",a.actorId().toString(),64);});
 }
 public TriageCase acknowledgeEscalation(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:prioritize","ESCALATION_ACKNOWLEDGED",d->{d.requireOpen();if(d.escalation==null||d.metadata.containsKey("escalationAcknowledgedBy"))throw new IllegalStateException("no active unacknowledged escalation");d.metadata("escalationAcknowledgedBy",a.actorId().toString(),64);});
 }
 public TriageCase resolveEscalation(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q){
  return TriageMutation.change(a,e,c,q,"triage:prioritize","ESCALATION_RESOLVED",d->{d.requireOpen();if(d.escalation==null||!d.metadata.containsKey("escalationAcknowledgedBy"))throw new IllegalStateException("escalation acknowledgment required");TriageMutation.requireRationale(q);d.escalation=null;d.metadata.remove("escalationAcknowledgedBy");d.metadata.remove("escalationRaisedBy");d.metadata("escalationResolutionReason",q.rationale(),500);});
 }
 public TriageCase recordPriorityEvidence(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String evidenceRef){
  return TriageMutation.change(a,e,c,q,"triage:prioritize","PRIORITY_EVIDENCE_LINK",d->{d.require(TriageCase.Stage.PRIORITIZED,TriageCase.Stage.ASSIGNED);d.metadata("priorityEvidenceRef",evidenceRef,128);});
 }
}
