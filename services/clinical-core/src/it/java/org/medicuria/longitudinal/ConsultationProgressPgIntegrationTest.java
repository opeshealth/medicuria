package org.medicuria.longitudinal;

import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.*;
import org.medicuria.triage.ConsultationJdbc;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M05 consultations/progress: the steps of the clinician's own open consultations in one read, with the permission of each read it replaces.
 * Restricted PostgreSQL role; all identities and patients are synthetic.
 */
final class ConsultationProgressPgIntegrationTest {
 private final SafetyPgFixture f=new SafetyPgFixture();
 private static final Set<String> ALL=Set.of("triage:read","triage:receive","note.read","diagnosis:read","lab:read","imaging:read");
 private static final LongitudinalHttpHandler.ClinicalEvidenceSource GIVEN=(a,p,cap,t)->Optional.of(new TrustedClinicalAccessEvidence(a.tenantId(),a.facilityId(),a.actorId(),p,t.minusSeconds(30),t.plusSeconds(60),true,true,true,true,true,true,true,Set.of(cap)));
 private static final LongitudinalHttpHandler.ClinicalEvidenceSource REFUSED=(a,p,cap,t)->Optional.empty();
 private UUID patient,visit;private TrustedAccessContext doctor;

 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();patient=f.patient();visit=UUID.randomUUID();
  doctor=SafetyPgFixture.seeing(f.who(ALL),patient);
  var nurse=SafetyPgFixture.seeing(f.who(Set.of("triage:read","triage:queue")),patient);
  var db=new ConsultationJdbc(f.scoped(nurse));Instant now=Instant.now();
  UUID room=db.create(nurse,UUID.randomUUID(),"ROOM_A","Room A","Salle A","",now).pointId();
  db.assign(nurse,room,new ConsultationJdbc.Staff(doctor.actorId(),"DOCTOR","Synthetic doctor"),now);
  UUID ticket=db.enqueue(nurse,new ConsultationJdbc.NewEntry(patient,room,"REGISTRATION",null,null,null,false,null),now).entryId();
  new ConsultationJdbc(f.scoped(doctor)).act(doctor,ticket,"START",1,null,UUID.randomUUID(),visit,now);
 }
 private String read(TrustedAccessContext a,LongitudinalHttpHandler.ClinicalEvidenceSource evidence)throws Exception{return ConsultationProgressReads.list(x->f.scoped(x).open(),a,evidence,Instant.now());}
 private TrustedAccessContext with(Set<String> caps,Set<UUID> patients){return new TrustedAccessContext(doctor.tenantId(),doctor.facilityId(),doctor.actorId(),caps,patients);}

 @Test void anOpenVisitWithNothingRecordedIsAllNo()throws Exception{
  assertEquals("{\"items\":[{\"patientId\":\""+patient+"\",\"encounterId\":\""+visit+"\",\"notes\":false,\"sent\":false,\"results\":false,\"diagnosis\":false,\"signed\":false}]}",read(doctor,GIVEN));
 }
 @Test void aRecordedDiagnosisFillsItsStepOnly()throws Exception{
  try(var c=SafetyPgFixture.admin()){SafetyPgFixture.exec(c,"INSERT INTO encounter_diagnoses(tenant_id,facility_id,diagnosis_id,command_id,encounter_id,patient_id,code_system,code,display,certainty,diagnosis_role,status,source,recorded_by,recorded_at) VALUES(?,?,?,?,?,?,'ICD-10','E11.9','Synthetic diagnosis','CONFIRMED','PRIMARY','ACTIVE','CLINICIAN_ENTERED',?,now())",
   doctor.tenantId(),doctor.facilityId(),UUID.randomUUID(),UUID.randomUUID(),visit,patient,doctor.actorId());}
  String body=read(doctor,GIVEN);
  assertTrue(body.contains("\"diagnosis\":true")&&body.contains("\"notes\":false")&&body.contains("\"sent\":false"),body);
  assertFalse(body.contains("Synthetic diagnosis"),"yes or no only");
 }
 @Test void aStepWithoutItsPermissionIsNotReadRatherThanNotDone()throws Exception{
  String noAccess=read(doctor,REFUSED);
  assertTrue(noAccess.contains("\"notes\":null")&&noAccess.contains("\"signed\":null")&&noAccess.contains("\"diagnosis\":false"),noAccess);
  String noteOnly=read(with(Set.of("note.read"),Set.of(patient)),GIVEN);
  assertTrue(noteOnly.contains("\"notes\":false")&&noteOnly.contains("\"sent\":null")&&noteOnly.contains("\"results\":null")&&noteOnly.contains("\"diagnosis\":null"),noteOnly);
 }
 @Test void aPatientOutsideTheCareScopeAndAnotherClinicianGetNothing()throws Exception{
  assertEquals("{\"items\":[]}",read(with(ALL,Set.of(UUID.randomUUID())),GIVEN));
  assertEquals("{\"items\":[]}",read(with(ALL,Set.of()),GIVEN));
  assertEquals("{\"items\":[]}",read(SafetyPgFixture.seeing(f.who(ALL),patient),GIVEN));
 }
}
