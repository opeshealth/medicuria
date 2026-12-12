package org.medicuria.operations.certificates;

import java.util.List;
import java.util.UUID;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.web.bind.annotation.*;
import org.medicuria.operations.WorkforceAdmission;
import org.medicuria.operations.domain.WorkflowViolation;
import static org.medicuria.operations.certificates.CertificateModels.*;

/**
 * M27 certificates: death certificate (MCCD) on a mortuary case and the medical certificate / sick note. Scope and permissions come from
 * the verified workforce grant only; every write needs an Idempotency-Key header (UUID). Responses carry clinical text and are not cached.
 */
@RestController
@RequestMapping("/api/v1/operations/M27")
public final class CertificateApi {
 private final WorkforceAdmission admission;
 private final CertificateStore store;
 public CertificateApi(WorkforceAdmission admission,CertificateStore store){this.admission=admission;this.store=store;}
 private static UUID key(String k){
  if(k==null)throw new WorkflowViolation("idempotency_key_required");
  try{return UUID.fromString(k.strip());}catch(IllegalArgumentException e){throw new WorkflowViolation("idempotency_key_required");}
 }
 private static <T> ResponseEntity<T> ok(T body){return ResponseEntity.ok().cacheControl(CacheControl.noStore()).body(body);}
 private static <T> ResponseEntity<T> created(T body){return ResponseEntity.status(HttpStatus.CREATED).cacheControl(CacheControl.noStore()).body(body);}

 // death certificate
 @PostMapping("/cases/{id}/death-certificate")
 public ResponseEntity<DeathCertificateView> draftDeath(@PathVariable UUID id,@RequestBody DeathCertificateRequest body,
   @RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){
  return created(store.draftDeathCertificate(admission.requireAuthoritativeGrant(jwt),id,key(k),body));
 }
 @GetMapping("/cases/{id}/death-certificates")
 public ResponseEntity<List<DeathCertificateView>> deathOfCase(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return ok(store.deathCertificatesOfCase(admission.requireAuthoritativeGrant(jwt),id));
 }
 @GetMapping("/death-certificates/{id}")
 public ResponseEntity<DeathCertificateView> death(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return ok(store.deathCertificate(admission.requireAuthoritativeGrant(jwt),id));
 }
 @PostMapping("/death-certificates/{id}/sign")
 public ResponseEntity<DeathCertificateView> signDeath(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,
   @AuthenticationPrincipal Jwt jwt){
  return ok(store.signDeathCertificate(admission.requireAuthoritativeGrant(jwt),id,key(k)));
 }
 @PostMapping("/death-certificates/{id}/amendments")
 public ResponseEntity<DeathCertificateView> amendDeath(@PathVariable UUID id,@RequestBody DeathCertificateRequest body,
   @RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){
  return created(store.amendDeathCertificate(admission.requireAuthoritativeGrant(jwt),id,key(k),body));
 }
 @PostMapping("/death-certificates/{id}/referrals")
 public ResponseEntity<DeathCertificateView> referral(@PathVariable UUID id,@RequestBody ReferralRequest body,
   @RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){
  return ok(store.recordReferral(admission.requireAuthoritativeGrant(jwt),id,key(k),body));
 }
 @PostMapping("/death-certificates/{id}/print")
 public ResponseEntity<PrintedView> printDeath(@PathVariable UUID id,@RequestBody PrintRequest body,
   @RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){
  return ok(store.printDeathCertificate(admission.requireAuthoritativeGrant(jwt),id,key(k),body));
 }

 // medical certificate / sick note
 @PostMapping("/medical-certificates")
 public ResponseEntity<MedicalCertificateView> createMedical(@RequestBody MedicalCertificateRequest body,
   @RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){
  return created(store.createMedicalCertificate(admission.requireAuthoritativeGrant(jwt),key(k),body));
 }
 @GetMapping("/medical-certificates")
 public ResponseEntity<List<MedicalCertificateView>> medicalOfPatient(@RequestParam UUID patientRef,@AuthenticationPrincipal Jwt jwt){
  return ok(store.medicalCertificatesOfPatient(admission.requireAuthoritativeGrant(jwt),patientRef));
 }
 @GetMapping("/medical-certificates/{id}")
 public ResponseEntity<MedicalCertificateView> medical(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return ok(store.medicalCertificate(admission.requireAuthoritativeGrant(jwt),id));
 }
 @PostMapping("/medical-certificates/{id}/sign")
 public ResponseEntity<MedicalCertificateView> signMedical(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,
   @AuthenticationPrincipal Jwt jwt){
  return ok(store.signMedicalCertificate(admission.requireAuthoritativeGrant(jwt),id,key(k)));
 }
 @PostMapping("/medical-certificates/{id}/void")
 public ResponseEntity<MedicalCertificateView> voidMedical(@PathVariable UUID id,@RequestBody VoidRequest body,
   @RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){
  return ok(store.voidMedicalCertificate(admission.requireAuthoritativeGrant(jwt),id,key(k),body));
 }
 @PostMapping("/medical-certificates/{id}/print")
 public ResponseEntity<PrintedView> printMedical(@PathVariable UUID id,@RequestBody PrintRequest body,
   @RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){
  return ok(store.printMedicalCertificate(admission.requireAuthoritativeGrant(jwt),id,key(k),body));
 }

 // print templates and stored copies
 @GetMapping("/certificate-templates")
 public List<TemplateView> templates(@AuthenticationPrincipal Jwt jwt){return store.templates(admission.requireAuthoritativeGrant(jwt));}
 @PostMapping("/certificate-templates")
 public TemplateView createTemplate(@RequestBody TemplateRequest body,@RequestHeader(value="Idempotency-Key",required=false)String k,
   @AuthenticationPrincipal Jwt jwt){
  return store.createTemplate(admission.requireAuthoritativeGrant(jwt),key(k),body);
 }
 @PostMapping("/certificate-templates/{id}/approve")
 public TemplateView approveTemplate(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){
  return store.approveTemplate(admission.requireAuthoritativeGrant(jwt),id,key(k));
 }
 @PostMapping("/certificate-templates/{id}/retire")
 public TemplateView retireTemplate(@PathVariable UUID id,@RequestHeader(value="Idempotency-Key",required=false)String k,@AuthenticationPrincipal Jwt jwt){
  return store.retireTemplate(admission.requireAuthoritativeGrant(jwt),id,key(k));
 }
 @GetMapping("/certificate-documents/{id}")
 public ResponseEntity<PrintedView> document(@PathVariable UUID id,@AuthenticationPrincipal Jwt jwt){
  return ok(store.printedDocument(admission.requireAuthoritativeGrant(jwt),id));
 }
 @GetMapping("/certificate-documents/{id}/verify")
 public ResponseEntity<VerifyView> verify(@PathVariable UUID id,@RequestParam(required=false)String code,@AuthenticationPrincipal Jwt jwt){
  return ok(store.verify(admission.requireAuthoritativeGrant(jwt),id,code));
 }
}
