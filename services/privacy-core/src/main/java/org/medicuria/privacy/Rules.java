package org.medicuria.privacy;

import java.time.Instant;
import java.util.*;

/** Invariant rules only. Patient identity, legal bases and grant issuance are external authorities. */
public final class Rules {
 private Rules(){}
 public record Actor(UUID id,UUID cell,UUID facility,Set<String> permissions){
  public Actor {
   Objects.requireNonNull(id);Objects.requireNonNull(cell);Objects.requireNonNull(facility);
   permissions=Set.copyOf(Objects.requireNonNull(permissions));
  }
  public void require(String permission){
   if(!permissions.contains(permission))throw new Problem("permission_denied");
  }
  /** A step on the settings of the privacy module: the office's right for it, or the control panel's right. */
  public void requireSetting(String officeRight){if(!permissions.contains(SETTINGS))require(officeRight);}
  /** The privacy office's own lists: the right to read, and one right of the office's work. */
  public void requireOffice(){
   require("m32:read");
   if(Collections.disjoint(permissions,OFFICE))throw new Problem("permission_denied");
  }
  /** The consents of the whole hospital: the office, and those who check, activate or withdraw consents. One patient's consents need m32:read only. */
  public void requireConsentList(){
   require("m32:read");
   if(Collections.disjoint(permissions,OFFICE)&&Collections.disjoint(permissions,CONSENT_CHECKERS))throw new Problem("permission_denied");
  }
 }
 /** The control panel's right: the consent settings and the retention periods. Not among the office's rights, so it opens no case, no consent and no list that names a patient. */
 public static final String SETTINGS="m32:settings_manage";
 /** The rights of the privacy office's work. The rights of a desk or of the care team (reading, writing down a consent, asking for one later) are not among them. */
 static final Set<String> OFFICE=Set.of("m32:case_create","m32:case_review","m32:disclosure_request","m32:disclosure_review","m32:disclosure_account",
  "m32:retention_manage","m32:retention_review","m32:hold_manage","m32:erasure_request","m32:erasure_review","m32:erasure_fulfil",
  "m32:evidence_request","m32:evidence_issue");
 static final Set<String> CONSENT_CHECKERS=Set.of("m32:directive_verify","m32:directive_activate","m32:directive_revoke");
 public static final Set<String> PERMISSIONS=Set.of("m32:read","m32:directive_create",
  // Narrow desk permissions: record a consent for care; report that consent could not be taken (the emergency intake's service account).
  "m32:care_consent_record","m32:consent_followup_open",
  "m32:directive_verify","m32:directive_activate","m32:directive_revoke",
  "m32:disclosure_request","m32:disclosure_review","m32:policy_evaluate",
  "m32:case_create","m32:case_review","m32:retention_manage","m32:retention_review",
  "m32:hold_manage","m32:erasure_request","m32:erasure_review","m32:erasure_fulfil",
  "m32:disclosure_account","m32:evidence_request","m32:evidence_issue","m32:evidence_configure",SETTINGS);
 public static final class Problem extends RuntimeException {
  private final String code;
  public Problem(String code){super(code);this.code=code;}
  public String code(){return code;}
 }
 public record Directive(UUID subjectRef,String purpose,String recipient,String operation,
                         Instant effectiveAt,Instant expiresAt,String evidenceRef,String interpreterRef,String withdrawalRef){
  public Directive(UUID subjectRef,String purpose,String recipient,String operation,Instant effectiveAt,Instant expiresAt){
   this(subjectRef,purpose,recipient,operation,effectiveAt,expiresAt,null,null,null);
  }
  public Directive{
   evidenceRef=optionalRef(evidenceRef);interpreterRef=optionalRef(interpreterRef);withdrawalRef=optionalRef(withdrawalRef);
   Objects.requireNonNull(subjectRef);
   purpose=code(purpose);recipient=code(recipient);operation=code(operation);
   Objects.requireNonNull(effectiveAt);Objects.requireNonNull(expiresAt);
   if(!expiresAt.isAfter(effectiveAt))throw new Problem("invalid_effective_window");
  }
 }
 public record Version(long expectedVersion){
  public Version{if(expectedVersion<1)throw new Problem("invalid_version");}
 }
 public record Verification(long expectedVersion,UUID evidenceId){
  public Verification{if(expectedVersion<1||evidenceId==null)throw new Problem("invalid_evidence");}
 }
 public record Disclosure(UUID subjectRef,UUID directiveId,String purpose,String recipient,String operation,String recordClass){
  public Disclosure{
   Objects.requireNonNull(subjectRef);Objects.requireNonNull(directiveId);
   purpose=code(purpose);recipient=code(recipient);operation=code(operation);
   recordClass=code(recordClass);
  }
 }
 public record Decision(long expectedVersion,boolean approve,String reason){
  public Decision{
   if(expectedVersion<1)throw new Problem("invalid_version");
   reason=code(reason);
  }
 }
 public record PrivacyCase(UUID subjectRef,String category,String reason){
  public PrivacyCase{
   Objects.requireNonNull(subjectRef);
   category=code(category);reason=code(reason);
   if(!Set.of("ACCESS","CORRECTION","COMPLAINT","INCIDENT","OBJECTION","RESTRICTION","PORTABILITY").contains(category))
    throw new Problem("invalid_case_category");
  }
 }
 /** What is known about a data breach (an INCIDENT case). A correction is a new entry; only when it was found and what kinds of data are asked for. */
 public record Breach(java.time.Instant foundAt,String dataKinds,Integer peopleCount,java.time.Instant authorityToldAt,java.time.Instant personsToldAt,String measures){
  public Breach{
   if(foundAt==null||dataKinds==null||dataKinds.isBlank()||dataKinds.length()>500||(measures!=null&&measures.length()>2000)||
      (peopleCount!=null&&peopleCount<0)||(authorityToldAt!=null&&authorityToldAt.isBefore(foundAt))||(personsToldAt!=null&&personsToldAt.isBefore(foundAt)))
    throw new Problem("invalid_breach");
   dataKinds=dataKinds.strip();measures=measures==null||measures.isBlank()?null:measures.strip();
  }
 }
 public record RetentionPolicy(String recordClass,int retentionDays,String disposition,String basisRef){
  public RetentionPolicy{
   recordClass=code(recordClass);
   if(retentionDays<0||retentionDays>73000)throw new Problem("invalid_retention_days");
   if(!Set.of("ERASE","ANONYMIZE").contains(disposition))throw new Problem("invalid_disposition");
   basisRef=ref(basisRef);
  }
 }
 public record LegalHold(UUID subjectRef,String recordClass,String reason,String basisRef){
  public LegalHold{
   Objects.requireNonNull(subjectRef);
   if(recordClass!=null)recordClass=code(recordClass);
   reason=code(reason);basisRef=ref(basisRef);
  }
 }
 public record ErasureRequest(UUID subjectRef,String recordClass,Instant recordReferenceDate){
  public ErasureRequest{
   Objects.requireNonNull(subjectRef);Objects.requireNonNull(recordReferenceDate);
   recordClass=code(recordClass);
  }
 }
 public record Fulfilment(long expectedVersion,String fulfilmentRef){
  public Fulfilment{
   if(expectedVersion<1)throw new Problem("invalid_version");
   fulfilmentRef=ref(fulfilmentRef);
  }
 }
 public static String ref(String input){
  if(input==null||input.strip().length()<3||input.length()>160)throw new Problem("invalid_reference");
  return input;
 }
 public static String optionalRef(String input){
  return input==null||input.isBlank()?null:ref(input);
 }
 public static String code(String input){
  if(input==null||!input.matches("[A-Z][A-Z0-9_]{1,63}"))throw new Problem("invalid_code");
  return input;
 }
 public static void transition(String previous,String next){
  boolean permitted=switch(previous){
   case "DRAFT"->"VERIFIED".equals(next);
   case "VERIFIED"->"ACTIVE".equals(next);
   case "ACTIVE"->Set.of("REVOKED","EXPIRED","SUPERSEDED").contains(next);
   default->false;
  };
  if(!permitted)throw new Problem("invalid_transition");
 }
 public static boolean allowed(String status,Instant effective,Instant expiry,Instant now,boolean proofFresh){
  return proofFresh&&"ACTIVE".equals(status)&&!now.isBefore(effective)&&now.isBefore(expiry);
 }
}
