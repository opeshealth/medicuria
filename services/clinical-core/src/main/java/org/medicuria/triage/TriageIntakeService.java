package org.medicuria.triage;
import org.medicuria.security.*;
import java.util.*;
import java.time.*;
/** M03 patient arrival intake. No medical priority or medical rules are inferred. */
public final class TriageIntakeService {
 public TriageCase register(TrustedAccessContext actor,TrustedClinicalAccessEvidence proof,UUID caseId,UUID patient,UUID appointment,Instant now){
  if(actor==null||caseId==null||patient==null||now==null)throw new SecurityException("intake unavailable");
  TriageAuthorization.require(actor,proof,actor.tenantId(),actor.facilityId(),patient,"triage:intake",now);
  return new TriageCase(caseId,actor.tenantId(),actor.facilityId(),patient,appointment,null,null,TriageCase.Stage.ARRIVED,1,null,null,null,false,false,false,now,null,Map.of(),Map.of(),List.of());
 }
 public static final Set<String> ARRIVAL_CHANNELS=Set.of("WALK_IN","AMBULANCE","APPOINTMENT","REFERRAL","TRANSFER","PRIVATE_VEHICLE","POLICE","OTHER");
 /** The shape of a way of arriving the hospital added itself (setting emergency.arrival_modes, V711 guard, V1570). */
 private static final java.util.regex.Pattern OWN_WAY=java.util.regex.Pattern.compile("^[A-Za-z0-9][A-Za-z0-9 _./-]{0,39}$");
 /** A way of arriving at the emergency department that can be written down. Whether the hospital uses it is asked from its settings by EmergencyIntakeService. */
 static boolean writable(String way){return way!=null&&OWN_WAY.matcher(way).matches();}
 /** Emergency first arrival for a PROVISIONAL (unverified) patient created in the same transaction: no pre-existing patient-scoped evidence can exist, so the gate is the
  * actor's own capabilities. The aggregate is flagged in its audited state. No acuity or clinical value is inferred. */
 public TriageCase registerEmergencyProvisional(TrustedAccessContext actor,UUID caseId,UUID patient,String arrivalChannel,Instant now){
  if(actor==null||caseId==null||patient==null||now==null||!actor.capabilities().contains("triage:intake")||!actor.capabilities().contains("triage:emergency-intake"))throw new SecurityException("intake unavailable");
  if(!writable(arrivalChannel))throw new IllegalArgumentException("invalid channel");
  return new TriageCase(caseId,actor.tenantId(),actor.facilityId(),patient,null,null,null,TriageCase.Stage.ARRIVED,1,null,null,null,false,false,false,now,null,Map.of(),
    Map.of("intakeKind","EMERGENCY_PROVISIONAL","identityStatus","PROVISIONAL","arrivalChannel",arrivalChannel),List.of());
 }
 /** Emergency arrival of a patient already on file: gated by patient-scoped access evidence like a routine arrival, and carrying the
  * emergency marker (intakeKind=EMERGENCY_KNOWN) so the case is listed and handled as an emergency. No acuity or clinical value is inferred. */
 public TriageCase registerEmergencyKnown(TrustedAccessContext actor,TrustedClinicalAccessEvidence proof,UUID caseId,UUID patient,String arrivalChannel,Instant now){
  if(actor==null||caseId==null||patient==null||now==null||!actor.capabilities().contains("triage:emergency-intake"))throw new SecurityException("intake unavailable");
  if(!writable(arrivalChannel))throw new IllegalArgumentException("invalid channel");
  TriageAuthorization.require(actor,proof,actor.tenantId(),actor.facilityId(),patient,"triage:intake",now);
  return new TriageCase(caseId,actor.tenantId(),actor.facilityId(),patient,null,null,null,TriageCase.Stage.ARRIVED,1,null,null,null,false,false,false,now,null,Map.of(),
    Map.of("intakeKind","EMERGENCY_KNOWN","identityStatus","VERIFIED_ON_FILE","arrivalChannel",arrivalChannel),List.of());
 }
 /** True for both emergency intake kinds. */
 public static boolean emergencyIntake(Object intakeKind){return "EMERGENCY_PROVISIONAL".equals(intakeKind)||"EMERGENCY_KNOWN".equals(intakeKind);}
 public TriageCase recordArrivalReason(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String reason){
  return TriageMutation.change(a,e,c,q,"triage:intake","ARRIVAL_REASON",d->{d.require(TriageCase.Stage.ARRIVED);d.metadata("arrivalReason",reason,500);});
 }
 public TriageCase recordPreferredLanguage(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String language){
  return TriageMutation.change(a,e,c,q,"triage:intake","LANGUAGE",d->{d.requireOpen();d.metadata("preferredLanguage",language,64);});
 }
 public TriageCase requestInterpreter(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String language){
  return TriageMutation.change(a,e,c,q,"triage:intake","INTERPRETER_REQUEST",d->{d.requireOpen();d.metadata("interpreterRequested",language,64);});
 }
 public TriageCase recordAccessibilitySupport(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String support){
  return TriageMutation.change(a,e,c,q,"triage:intake","ACCESSIBILITY_SUPPORT",d->{d.requireOpen();d.metadata("accessibilitySupport",support,200);});
 }
 public TriageCase recordIdentityVerification(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String evidenceReference){
  return TriageMutation.change(a,e,c,q,"triage:intake","IDENTITY_VERIFICATION",d->{d.require(TriageCase.Stage.ARRIVED);d.metadata("identityEvidenceReference",evidenceReference,128);});
 }
 public TriageCase recordArrivalChannel(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String channel){
  return TriageMutation.change(a,e,c,q,"triage:intake","ARRIVAL_CHANNEL",d->{d.require(TriageCase.Stage.ARRIVED);if(!ARRIVAL_CHANNELS.contains(channel))throw new IllegalArgumentException("invalid channel");d.metadata("arrivalChannel",channel,16);});
 }
 public TriageCase recordReferralReference(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String reference){
  return TriageMutation.change(a,e,c,q,"triage:intake","REFERRAL_REFERENCE",d->{d.require(TriageCase.Stage.ARRIVED);if(!"REFERRAL".equals(d.metadata.get("arrivalChannel")))throw new IllegalStateException("referral channel required");d.metadata("referralReference",reference,128);});
 }
 public TriageCase recordAttendantContact(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String reference){
  return TriageMutation.change(a,e,c,q,"triage:intake","ATTENDANT_CONTACT",d->{d.requireOpen();d.metadata("attendantContactReference",reference,128);});
 }
 public TriageCase recordConsentEvidence(TrustedAccessContext a,TrustedClinicalAccessEvidence e,TriageCase c,TriageCommand q,String reference){
  return TriageMutation.change(a,e,c,q,"triage:intake","CONSENT_EVIDENCE",d->{d.requireOpen();d.metadata("consentEvidenceReference",reference,128);});
 }
}
