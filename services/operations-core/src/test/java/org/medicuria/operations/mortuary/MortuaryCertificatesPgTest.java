package org.medicuria.operations.mortuary;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.UUID;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.medicuria.operations.certificates.CertificateStore;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.operations.certificates.CertificateModels.*;

/** V511 death certificate (MCCD) and medical certificate / sick note, PostgreSQL 18.6, restricted runtime role, synthetic data. */
final class MortuaryCertificatesPgTest {
 private static void pgOnly(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static String bay(){return "BAY-"+UUID.randomUUID().toString().substring(0,8);}
 private static String code(Runnable r){
  try{r.run();}catch(WorkflowViolation e){return e.getMessage();}
  return "NO_REFUSAL";
 }
 private static CertificateStore certificates(){
  var ds=MortuaryTestFlow.runtime();
  return new CertificateStore(new JdbcTemplate(ds),new DataSourceTransactionManager(ds),JsonMapper.builder().build(),"medicuria_operations_runtime");
 }
 private static DeathCertificateRequest mccd(String manner,String reason){
  return new DeathCertificateRequest(Instant.now().minus(3,ChronoUnit.HOURS),"HEALTH_FACILITY","Ward 3",manner,
   List.of(new CauseLine("Septic shock","2 days","A41.9"),new CauseLine("Community-acquired pneumonia","6 days","J18.9")),
   "Type 2 diabetes mellitus",false,false,"NOT_APPLICABLE",reason);
 }
 private static OperationWorkflow.Actor doctor(MortuaryTestFlow f,UUID id){return f.who(id,"m27:authorize","m27:read");}

 @Test void deathCertificateDraftSignAmendAndSignedRowsAreImmutable(){
  pgOnly();
  var f=new MortuaryTestFlow(ref->PatientIdentityGate.Verdict.VERIFIED);
  var certs=certificates();
  var c=f.receive(UUID.randomUUID());
  UUID doc=UUID.randomUUID(),other=UUID.randomUUID();
  UUID key=UUID.randomUUID();
  var draft=certs.draftDeathCertificate(doctor(f,doc),c.caseId(),key,mccd("NATURAL",null));
  assertEquals("DRAFT",draft.status());assertEquals(1,draft.versionNo());assertEquals(doc,draft.certifierId());
  assertEquals(2,draft.causes().size());assertFalse(draft.referralRequired());
  assertEquals(draft.certificateId(),certs.draftDeathCertificate(doctor(f,doc),c.caseId(),key,mccd("NATURAL",null)).certificateId(),"idempotent replay");
  assertEquals("idempotency_collision",code(()->certs.draftDeathCertificate(doctor(f,doc),c.caseId(),key,mccd("ACCIDENT",null))));
  assertEquals("death_certificate_exists",code(()->certs.draftDeathCertificate(doctor(f,doc),c.caseId(),UUID.randomUUID(),mccd("NATURAL",null))));
  assertEquals("certifier_must_sign",code(()->certs.signDeathCertificate(doctor(f,other),draft.certificateId(),UUID.randomUUID())));
  assertEquals("capability_denied",code(()->certs.signDeathCertificate(f.who(doc,"m27:read"),draft.certificateId(),UUID.randomUUID())));
  var signed=certs.signDeathCertificate(doctor(f,doc),draft.certificateId(),UUID.randomUUID());
  assertEquals("SIGNED",signed.status());assertEquals(doc,signed.signedBy());assertNotNull(signed.signedAt());
  assertEquals("certificate_already_signed",code(()->certs.signDeathCertificate(doctor(f,doc),draft.certificateId(),UUID.randomUUID())));
  assertThrows(DataAccessException.class,()->MortuaryTestFlow.admin().update(
   "UPDATE medicuria_operations.m27_death_certificates SET cause_a='edited' WHERE certificate_id=?",draft.certificateId()),"signed is immutable");
  assertThrows(DataAccessException.class,()->MortuaryTestFlow.admin().update(
   "DELETE FROM medicuria_operations.m27_death_certificates WHERE certificate_id=?",draft.certificateId()),"no deletes");

  assertEquals("amendment_reason_required",code(()->certs.amendDeathCertificate(doctor(f,other),draft.certificateId(),UUID.randomUUID(),mccd("NATURAL",null))));
  var amended=certs.amendDeathCertificate(doctor(f,other),draft.certificateId(),UUID.randomUUID(),mccd("NATURAL","Interval of line (a) corrected"));
  assertEquals(2,amended.versionNo());assertEquals(draft.certificateId(),amended.previousCertificateId());assertEquals("DRAFT",amended.status());
  assertEquals(other,amended.certifierId(),"the correcting doctor certifies the correction");
  var v1=certs.deathCertificate(doctor(f,doc),draft.certificateId());
  assertEquals("SIGNED",v1.status());assertFalse(v1.current());assertEquals(signed.contentSha256(),v1.contentSha256(),"previous version unchanged");
  assertEquals("certificate_superseded",code(()->certs.amendDeathCertificate(doctor(f,doc),draft.certificateId(),UUID.randomUUID(),mccd("NATURAL","again"))));
  assertEquals("certifier_must_sign",code(()->certs.signDeathCertificate(doctor(f,doc),amended.certificateId(),UUID.randomUUID())));
  assertEquals("SIGNED",certs.signDeathCertificate(doctor(f,other),amended.certificateId(),UUID.randomUUID()).status());
  var all=certs.deathCertificatesOfCase(doctor(f,doc),c.caseId());
  assertEquals(2,all.size());assertEquals(2,all.getFirst().versionNo());assertTrue(all.getFirst().current());
 }

 @Test void deathCertificateValidationScopeAndPermission(){
  pgOnly();
  var f=new MortuaryTestFlow(ref->PatientIdentityGate.Verdict.VERIFIED);
  var certs=certificates();
  var c=f.receive(UUID.randomUUID());
  UUID doc=UUID.randomUUID();
  assertEquals("capability_denied",code(()->certs.draftDeathCertificate(f.who(doc,"m27:read"),c.caseId(),UUID.randomUUID(),mccd("NATURAL",null))));
  assertEquals("not_found",code(()->certs.draftDeathCertificate(f.whoElse(UUID.randomUUID(),doc,"m27:authorize"),c.caseId(),UUID.randomUUID(),mccd("NATURAL",null))));
  assertEquals("invalid_manner_of_death",code(()->certs.draftDeathCertificate(doctor(f,doc),c.caseId(),UUID.randomUUID(),mccd("MISADVENTURE",null))));
  assertEquals("invalid_icd10_format",code(()->certs.draftDeathCertificate(doctor(f,doc),c.caseId(),UUID.randomUUID(),
   new DeathCertificateRequest(Instant.now(),"HOME",null,"NATURAL",List.of(new CauseLine("Stroke",null,"not-a-code")),null,false,false,"NOT_APPLICABLE",null))));
  assertEquals("immediate_cause_required",code(()->certs.draftDeathCertificate(doctor(f,doc),c.caseId(),UUID.randomUUID(),
   new DeathCertificateRequest(Instant.now(),"HOME",null,"NATURAL",List.of(),null,false,false,"NOT_APPLICABLE",null))));
  var d=certs.draftDeathCertificate(doctor(f,doc),c.caseId(),UUID.randomUUID(),mccd("NATURAL",null));
  assertEquals("not_found",code(()->certs.deathCertificate(f.whoElse(UUID.randomUUID(),doc,"m27:read"),d.certificateId())));
  assertEquals("not_found",code(()->certs.signDeathCertificate(f.whoElse(UUID.randomUUID(),doc,"m27:authorize"),d.certificateId(),UUID.randomUUID())));
 }

 @Test void unnaturalMannerNeedsAReferralBeforeHandover(){
  pgOnly();
  var f=new MortuaryTestFlow(ref->PatientIdentityGate.Verdict.VERIFIED);
  var certs=certificates();
  var c=f.toStored(UUID.randomUUID(),bay());
  UUID doc=UUID.randomUUID();
  var d=certs.draftDeathCertificate(doctor(f,doc),c.caseId(),UUID.randomUUID(),mccd("HOMICIDE",null));
  assertTrue(d.referralRequired());
  assertFalse(d.releaseBlocked(),"a draft does not fence release");
  var s=certs.signDeathCertificate(doctor(f,doc),d.certificateId(),UUID.randomUUID());
  assertTrue(s.releaseBlocked());
  var authorized=f.authorize(f.review(c));
  assertEquals("coroner_referral_required",code(()->f.handover(authorized)));
  assertEquals("invalid_referral",code(()->certs.recordReferral(doctor(f,doc),d.certificateId(),UUID.randomUUID(),new ReferralRequest("POLICE","bad ref with spaces"))));
  var after=certs.recordReferral(f.who(UUID.randomUUID(),"m27:review"),d.certificateId(),UUID.randomUUID(),new ReferralRequest("POLICE","PJ-2026-0042"));
  assertFalse(after.releaseBlocked());assertEquals(1,after.referrals().size());
  assertEquals("RELEASED",f.handover(authorized).state());
 }

 @Test void naturalDeathDoesNotNeedAReferral(){
  pgOnly();
  var f=new MortuaryTestFlow(ref->PatientIdentityGate.Verdict.VERIFIED);
  var certs=certificates();
  var c=f.receive(UUID.randomUUID());
  UUID doc=UUID.randomUUID();
  var d=certs.signDeathCertificate(doctor(f,doc),certs.draftDeathCertificate(doctor(f,doc),c.caseId(),UUID.randomUUID(),mccd("NATURAL",null)).certificateId(),UUID.randomUUID());
  assertFalse(d.releaseBlocked());
  assertEquals("referral_not_required",code(()->certs.recordReferral(doctor(f,doc),d.certificateId(),UUID.randomUUID(),new ReferralRequest("POLICE","PJ-1"))));
 }

 @Test void sickNoteBoundsSigningVoidAndEmployerCopyHidesDiagnosis(){
  pgOnly();
  var f=new MortuaryTestFlow(null);
  var certs=certificates();
  UUID doc=UUID.randomUUID(),patient=UUID.randomUUID();
  LocalDate from=LocalDate.now();
  assertEquals("certificate_period_required",code(()->certs.createMedicalCertificate(doctor(f,doc),UUID.randomUUID(),
   new MedicalCertificateRequest(patient,null,"UNFIT_FOR_WORK",from,null,null,null,null,null,null))));
  assertEquals("extension_reason_required",code(()->certs.createMedicalCertificate(doctor(f,doc),UUID.randomUUID(),
   new MedicalCertificateRequest(patient,null,"UNFIT_FOR_WORK",from,from.plusDays(90),null,null,null,null,null))));
  assertEquals("certificate_period_too_long",code(()->certs.createMedicalCertificate(doctor(f,doc),UUID.randomUUID(),
   new MedicalCertificateRequest(patient,null,"UNFIT_FOR_WORK",from,from.plusDays(400),"Long recovery",null,null,null,null))));
  assertEquals("invalid_certificate_period",code(()->certs.createMedicalCertificate(doctor(f,doc),UUID.randomUUID(),
   new MedicalCertificateRequest(patient,null,"UNFIT_FOR_WORK",from,from.minusDays(1),null,null,null,null,null))));
  assertEquals("capability_denied",code(()->certs.createMedicalCertificate(f.who(doc,"m27:read"),UUID.randomUUID(),
   new MedicalCertificateRequest(patient,null,"ATTENDANCE",from,null,null,null,null,null,null))));
  var longOne=certs.createMedicalCertificate(doctor(f,doc),UUID.randomUUID(),
   new MedicalCertificateRequest(patient,null,"UNFIT_FOR_WORK",from,from.plusDays(119),"Post-operative recovery after hip replacement",null,null,null,null));
  assertEquals(120,longOne.days());

  var note=certs.createMedicalCertificate(doctor(f,doc),UUID.randomUUID(),
   new MedicalCertificateRequest(patient,UUID.randomUUID(),"UNFIT_FOR_WORK",from,from.plusDays(6),null,"Influenza A","J10.1",null,"Rest at home"));
  assertFalse(note.discloseDiagnosis(),"diagnosis disclosure defaults to false");
  assertEquals(7,note.days());
  assertEquals("certifier_must_sign",code(()->certs.signMedicalCertificate(doctor(f,UUID.randomUUID()),note.certificateId(),UUID.randomUUID())));
  var signed=certs.signMedicalCertificate(doctor(f,doc),note.certificateId(),UUID.randomUUID());
  assertEquals("SIGNED",signed.status());
  assertThrows(DataAccessException.class,()->MortuaryTestFlow.admin().update(
   "UPDATE medicuria_operations.m27_medical_certificates SET diagnosis='edited' WHERE certificate_id=?",note.certificateId()),"signed is immutable");
  assertEquals("not_found",code(()->certs.medicalCertificate(f.whoElse(UUID.randomUUID(),doc,"m27:read"),note.certificateId())));

  // printing fails closed until a facility template is proposed and approved by a different person
  assertEquals("print_template_not_configured",code(()->certs.printMedicalCertificate(doctor(f,doc),note.certificateId(),UUID.randomUUID(),new PrintRequest("en",null))));
  UUID maker=UUID.randomUUID(),checker=UUID.randomUUID();
  var t=certs.createTemplate(f.who(maker,"m27:evidence_configure"),UUID.randomUUID(),new TemplateRequest("M27-MEDCERT","en","Synthetic Test Hospital",null,null,null));
  assertEquals("maker_checker_denied",code(()->certs.approveTemplate(f.who(maker,"m27:evidence_configure"),t.templateId(),UUID.randomUUID())));
  certs.approveTemplate(f.who(checker,"m27:evidence_configure"),t.templateId(),UUID.randomUUID());

  var employer=certs.printMedicalCertificate(doctor(f,doc),note.certificateId(),UUID.randomUUID(),new PrintRequest("en",null));
  assertEquals("EMPLOYER",employer.copyKind());
  assertFalse(employer.html().contains("Influenza"),"employer copy omits the diagnosis");
  assertFalse(employer.html().contains("J10.1"));
  assertTrue(employer.html().contains("Diagnosis not disclosed"));
  var full=certs.printMedicalCertificate(doctor(f,doc),note.certificateId(),UUID.randomUUID(),new PrintRequest("en","FULL"));
  assertTrue(full.html().contains("Influenza A"));
  assertEquals("VALID",certs.verify(doctor(f,doc),employer.documentId(),employer.verificationCode()).status());
  assertEquals("MISMATCH",certs.verify(doctor(f,doc),employer.documentId(),"0000000000000000").status());
  assertEquals("print_template_not_configured",code(()->certs.printMedicalCertificate(doctor(f,doc),note.certificateId(),UUID.randomUUID(),new PrintRequest("fr",null))));

  assertEquals("void_reason_required",code(()->certs.voidMedicalCertificate(doctor(f,doc),note.certificateId(),UUID.randomUUID(),new VoidRequest(" "))));
  assertEquals("VOIDED",certs.voidMedicalCertificate(doctor(f,doc),note.certificateId(),UUID.randomUUID(),new VoidRequest("Issued to the wrong patient")).status());
  assertEquals("certificate_voided",code(()->certs.printMedicalCertificate(doctor(f,doc),note.certificateId(),UUID.randomUUID(),new PrintRequest("en",null))));
  assertEquals(2,certs.medicalCertificatesOfPatient(doctor(f,doc),patient).size());
 }

 @Test void deathCertificatePrintNeedsSignedCurrentVersionAndApprovedTemplate(){
  pgOnly();
  var f=new MortuaryTestFlow(null);
  var certs=certificates();
  var c=f.receive(UUID.randomUUID());
  UUID doc=UUID.randomUUID();
  var d=certs.draftDeathCertificate(doctor(f,doc),c.caseId(),UUID.randomUUID(),mccd("NATURAL",null));
  assertEquals("certificate_not_signed",code(()->certs.printDeathCertificate(doctor(f,doc),d.certificateId(),UUID.randomUUID(),new PrintRequest("fr",null))));
  certs.signDeathCertificate(doctor(f,doc),d.certificateId(),UUID.randomUUID());
  assertEquals("print_template_not_configured",code(()->certs.printDeathCertificate(doctor(f,doc),d.certificateId(),UUID.randomUUID(),new PrintRequest("fr",null))));
  var t=certs.createTemplate(f.who(UUID.randomUUID(),"m27:evidence_configure"),UUID.randomUUID(),new TemplateRequest("M27-MCCD","fr","Hôpital synthétique",null,null,null));
  certs.approveTemplate(f.who(UUID.randomUUID(),"m27:evidence_configure"),t.templateId(),UUID.randomUUID());
  var p1=certs.printDeathCertificate(doctor(f,doc),d.certificateId(),UUID.randomUUID(),new PrintRequest("fr",null));
  assertTrue(p1.html().contains("Certificat médical de cause de décès"));
  assertTrue(p1.html().contains("Septic shock"));
  assertFalse(p1.duplicate());
  assertTrue(certs.printDeathCertificate(doctor(f,doc),d.certificateId(),UUID.randomUUID(),new PrintRequest("fr",null)).duplicate());
  certs.amendDeathCertificate(doctor(f,doc),d.certificateId(),UUID.randomUUID(),mccd("NATURAL","Contributing condition added"));
  assertEquals("certificate_superseded",code(()->certs.printDeathCertificate(doctor(f,doc),d.certificateId(),UUID.randomUUID(),new PrintRequest("fr",null))));
 }
}
