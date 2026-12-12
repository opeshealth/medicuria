package org.medicuria.operations.certificates;

import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.UUID;

/**
 * M27 certificates: the WHO international form of medical certificate of cause of death (MCCD) on a mortuary case and the patient
 * medical certificate / sick note. Coded fields use the closed vocabularies below; ICD-10 codes are stored as typed (format check only).
 */
public final class CertificateModels {
 private CertificateModels(){}
 public static final List<String> PLACES=List.of("HEALTH_FACILITY","HOME","PUBLIC_PLACE","OTHER","UNKNOWN");
 /** WHO manner of death, as used on the hospital form. */
 public static final List<String> MANNERS=List.of("NATURAL","ACCIDENT","SUICIDE","HOMICIDE","PENDING_INVESTIGATION","UNKNOWN");
 /** Manners that need a coroner / police referral reference before the body is handed over. */
 public static final List<String> REFERRAL_MANNERS=List.of("ACCIDENT","SUICIDE","HOMICIDE","PENDING_INVESTIGATION");
 /** WHO MCCD maternal question: NOT_APPLICABLE when the decedent is not a woman of reproductive age. */
 public static final List<String> PREGNANCY=List.of("NOT_APPLICABLE","NOT_PREGNANT","PREGNANT_AT_DEATH","WITHIN_42_DAYS","DAYS_43_TO_1_YEAR","UNKNOWN");
 public static final List<String> REFERRAL_AUTHORITIES=List.of("CORONER","POLICE","PROSECUTOR");
 public static final List<String> MEDICAL_KINDS=List.of("FIT_FOR_WORK","UNFIT_FOR_WORK","ATTENDANCE");

 /** One line of Part I: (a) the condition leading directly to death, then (b)..(d) the antecedent causes. */
 public record CauseLine(String text,String interval,String icd10){}
 /** Draft or amendment body. amendmentReason is required (and only allowed) on an amendment. */
 public record DeathCertificateRequest(Instant deathAt,String placeOfDeath,String placeDetail,String manner,List<CauseLine> causes,
  String contributingConditions,Boolean autopsyRequested,Boolean autopsyPerformed,String pregnancyStatus,String amendmentReason){}
 public record ReferralRequest(String authorityKind,String referralRef){}
 public record MedicalCertificateRequest(UUID patientRef,UUID encounterRef,String kind,LocalDate validFrom,LocalDate validTo,
  String extensionReason,String diagnosis,String diagnosisIcd10,Boolean discloseDiagnosis,String remarks){}
 public record VoidRequest(String reason){}
 public record PrintRequest(String locale,String copy){}
 public record TemplateRequest(String docCode,String locale,String issuerName,String issuerAddress,String footerText,String legalNoticeText){}

 public record ReferralView(UUID referralId,String authorityKind,String referralRef,UUID recordedBy,Instant recordedAt){}
 public record DeathCertificateView(UUID certificateId,UUID caseId,UUID decedentRef,int versionNo,UUID previousCertificateId,
  String amendmentReason,String status,boolean current,Instant deathAt,String placeOfDeath,String placeDetail,String manner,
  List<CauseLine> causes,String contributingConditions,boolean autopsyRequested,boolean autopsyPerformed,String pregnancyStatus,
  boolean referralRequired,List<ReferralView> referrals,boolean releaseBlocked,UUID certifierId,UUID signedBy,Instant signedAt,
  Instant createdAt,String contentSha256){}
 public record MedicalCertificateView(UUID certificateId,UUID patientRef,UUID encounterRef,String kind,LocalDate validFrom,LocalDate validTo,
  long days,String extensionReason,String diagnosis,String diagnosisIcd10,boolean discloseDiagnosis,String remarks,String status,
  UUID certifierId,UUID signedBy,Instant signedAt,UUID voidedBy,Instant voidedAt,String voidReason,Instant createdAt,String contentSha256){}
 public record PrintedView(UUID documentId,String docCode,String locale,UUID sourceId,String copyKind,int copyNo,boolean duplicate,
  String contentDigest,String verificationCode,String html,Instant generatedAt){}
 public record VerifyView(String status,UUID documentId,String docCode,String copyKind,Integer copyNo,String verificationCode,Instant generatedAt){}
 public record TemplateView(UUID templateId,String docCode,String locale,String issuerName,String issuerAddress,String footerText,
  String legalNoticeText,String status,UUID createdBy,UUID approvedBy,boolean proposedByMe){}
}
