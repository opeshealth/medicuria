package org.medicuria.production;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.lang.reflect.Proxy;
import java.net.URI;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.security.GeneralSecurityException;
import java.security.SecureRandom;
import java.sql.*;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.UnaryOperator;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.net.ssl.SSLContext;
import javax.sql.DataSource;
import org.medicuria.allergy.AllergyHttpHandler;
import org.medicuria.doseadministration.DoseAdministrationHttpHandler;
import org.medicuria.doseadministration.DoseAdministrationPorts;
import org.medicuria.doseadministration.MedicationDoseOrderAdapter;
import org.medicuria.facility.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.imaging.*;
import org.medicuria.laboratory.LabHttpHandler;
import org.medicuria.laboratory.LabModuleGate;
import org.medicuria.longitudinal.*;
import org.medicuria.medication.*;
import org.medicuria.nursing.*;
import org.medicuria.observation.*;
import org.medicuria.observation.ObservationPorts.*;
import org.medicuria.registration.PatientExistence;
import org.medicuria.registration.PatientExistenceAccess;
import org.medicuria.registration.PatientAttributeHttpHandler;
import org.medicuria.registration.PatientAttributeKeys;
import org.medicuria.registration.PatientAttributeService;
import org.medicuria.registration.PatientLookupIndexRunner;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.safety.ModuleGate;
import org.medicuria.security.*;
import org.medicuria.triage.*;

/**
 * Production composition root for clinical-core. It serves every clinical-core domain handler on the real code paths: restricted-role PostgreSQL, forced RLS and
 * the encrypted aggregates. It accepts no synthetic stand-in and does not use the test-deployment package.
 *
 * <p>Trust inputs: pinned JWKS OIDC verification, a KMS provider, and the M33 roster. All are required and verified before a port is bound. M32 consent and
 * patient care scope are ports that refuse when unconfigured. M07, M08, M09, M10, M11 and M12 stay mounted behind their own enable flags, which answer 503 module_not_authorized
 * unless both the flag and the written authorization reference are set. This class makes no production, clinical or security acceptance claim.
 *
 * <p>The server speaks plain HTTP on an explicit, non-wildcard address: TLS terminates at the cell edge in front of it.
 */
public final class ProductionCompositionRoot {
 private ProductionCompositionRoot(){}
 /** Actor recorded for reading reviewed observation policies, which happens outside any user-owned query. Holds only the policy-read capability. */
 private static final UUID POLICY_READER=UUID.nameUUIDFromBytes("medicuria.system.observation-policy-reader".getBytes(StandardCharsets.UTF_8));

 public record Assembly(HttpHandler router,org.medicuria.boot.ClinicalMvc.Ported mvc,PinnedJwksVerifier verifier,List<String> warnings,org.medicuria.events.ClinicalOutboxRunner outbox,org.medicuria.events.ClinicalOutboxRunner laboratoryAlerts,org.medicuria.events.ClinicalOutboxRunner observationAlerts,org.medicuria.events.ClinicalOutboxRunner identityProofs,org.medicuria.events.ClinicalOutboxRunner laboratoryProgrammes,org.medicuria.events.ClinicalOutboxRunner ohnMerges){}
 @FunctionalInterface private interface Scoped { Connection open(TrustedAccessContext actor)throws SQLException; }

 private static ProductionStartupRefused no(String code){return new ProductionStartupRefused(code);}

 private static void verifyRestrictedRole(DataSource ds,String code){
  try(Connection c=ds.getConnection();Statement s=c.createStatement();
      ResultSet r=s.executeQuery("SELECT r.rolsuper,r.rolbypassrls,r.rolcreaterole,r.rolcreatedb FROM pg_roles r WHERE r.rolname=current_user")){
   if(!r.next())throw no(code+"_role_unknown");
   if(r.getBoolean(1)||r.getBoolean(2)||r.getBoolean(3)||r.getBoolean(4))throw no(code+"_role_unrestricted");
  }catch(SQLException e){throw no(code+"_unavailable");}
 }
 private static void verifySchema(DataSource ds){
  try(Connection c=ds.getConnection();Statement s=c.createStatement();
      ResultSet r=s.executeQuery("SELECT to_regclass('medicuria_longitudinal_cases_quarantine') IS NOT NULL,to_regclass('patient_master_index') IS NOT NULL")){
   if(!r.next()||!r.getBoolean(1)||!r.getBoolean(2))throw no("clinical_database_schema_missing");
  }catch(SQLException e){throw no("clinical_database_unavailable");}
 }
 /**
  * A process that declares M39 placements starts only where every clinical table carries the cell write fence (V145), so a table added without it cannot bypass
  * a migration fence. The placement and epoch themselves are checked by the database in every write transaction.
  */
 private static void verifyCellFence(ProductionConfig cfg,DataSource ds){
  if(cfg.cellPlacements()==null)return;
  try(Connection c=ds.getConnection();Statement s=c.createStatement();
      ResultSet r=s.executeQuery("SELECT count(*),coalesce(current_setting('app.m39_cell_id',true),''),coalesce(current_setting('app.m39_cell_placements',true),'') FROM public.m39_unfenced_clinical_tables()")){
   if(!r.next()||r.getLong(1)!=0)throw no("cell_fence_incomplete");
   if(!cfg.cell().toString().equals(r.getString(2))||!cfg.cellPlacements().equals(r.getString(3)))throw no("cell_placement_not_declared");
  }catch(SQLException e){throw no("cell_fence_unavailable");}
 }
 private static boolean ping(DataSource ds){
  try(Connection c=ds.getConnection();Statement s=c.createStatement();ResultSet r=s.executeQuery("SELECT 1")){return r.next();}catch(SQLException e){return false;}
 }

 private static <T> T select(Map<String,T> known,String name,String code){
  T found=known.get(name);
  if(found==null)throw no(code);
  return found;
 }

 /** AES-256-GCM sealing for quarantined measurements. Format: key-id length, key id, 12-byte nonce, ciphertext, so a sealed value stays openable after rotation. */
 public static final class QuarantineSeal {
  private static final byte[] AAD="medicuria-observation-quarantine-v1".getBytes(StandardCharsets.UTF_8);
  private static final SecureRandom RAND=new SecureRandom();
  private final org.medicuria.longitudinal.LongitudinalEnvelopeCrypto.KeyResolver keys;
  public QuarantineSeal(org.medicuria.longitudinal.LongitudinalEnvelopeCrypto.KeyResolver keys){this.keys=Objects.requireNonNull(keys);}
  /** Encrypts one held value with AES-256-GCM: key id length, key id, 12-byte random nonce, sealed bytes. {@link #open} reads the same order. */
  public byte[] seal(byte[] clear){
   try{
    byte[] id=keys.activeId().getBytes(StandardCharsets.UTF_8),nonce=new byte[12];
    RAND.nextBytes(nonce);
    Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.ENCRYPT_MODE,keys.activeKey(),new GCMParameterSpec(128,nonce));
    c.updateAAD(AAD);
    byte[] sealed=c.doFinal(clear);
    return ByteBuffer.allocate(1+id.length+12+sealed.length).put((byte)id.length).put(id).put(nonce).put(sealed).array();
   }catch(GeneralSecurityException e){throw new IllegalStateException("quarantine sealing unavailable",e);}
  }
  /** Decrypts one held value. A changed byte or an unknown key is refused. */
  public byte[] open(byte[] input){
   try{
    ByteBuffer b=ByteBuffer.wrap(input);
    byte[] id=new byte[Byte.toUnsignedInt(b.get())],nonce=new byte[12];
    b.get(id);b.get(nonce);
    byte[] sealed=new byte[b.remaining()];
    b.get(sealed);
    Cipher c=Cipher.getInstance("AES/GCM/NoPadding");
    c.init(Cipher.DECRYPT_MODE,keys.resolve(new String(id,StandardCharsets.UTF_8)),new GCMParameterSpec(128,nonce));
    c.updateAAD(AAD);
    return c.doFinal(sealed);
   }catch(GeneralSecurityException|RuntimeException e){throw new SecurityException("quarantine payload unavailable",e);}
  }
 }

 /**
  * Verifies every trust input and builds the router. Nothing listens yet, so a refusal here leaves no port bound.
  * The clock is truncated to microseconds because the case audit chain hashes instants that PostgreSQL stores at microsecond precision; a nanosecond clock
  * breaks the chain on the next load of an encounter.
  */
 public static Assembly assemble(ProductionConfig cfg,ProductionPorts ports,DataSource clinical,DataSource rosterDb,PinnedJwksVerifier.JwksFetcher jwks,Clock systemClock){
  Objects.requireNonNull(cfg);Objects.requireNonNull(ports);Objects.requireNonNull(clinical);Objects.requireNonNull(rosterDb);Objects.requireNonNull(jwks);
  Clock clock=Clock.tick(Objects.requireNonNull(systemClock),Duration.ofNanos(1000));
  List<String> warnings=new ArrayList<>();
  Map<String,String> env=cfg.environment();

  ClinicalKmsProvider kms;
  try{kms=select(ports.kms(),cfg.kmsProvider(),"kms_provider_unavailable").create(env);}
  catch(ProductionStartupRefused r){throw r;}
  catch(RuntimeException e){throw no("kms_provider_unavailable");}
  if(cfg.production()&&!kms.productionGrade())throw no("kms_provider_not_production_grade");
  if(!kms.productionGrade())warnings.add("NON-PRODUCTION KEY CUSTODY ("+cfg.kmsProvider()+"): keys are not custodied. Do not store real patient data in this deployment.");

  ConsentEvidencePort consent=ConsentEvidencePort.UNCONFIGURED;
  if(cfg.m32Provider()!=null){
   try{consent=select(ports.consent(),cfg.m32Provider(),"m32_provider_unavailable").create(env);}
   catch(ProductionStartupRefused r){throw r;}
   catch(RuntimeException e){throw no("m32_provider_unavailable");}
  }else warnings.add("M32 consent port is not configured: longitudinal, triage and encounter-provisioning routes refuse every patient.");
  PatientCareScopePort care=PatientCareScopePort.UNCONFIGURED;
  if(cfg.careScopeProvider()!=null){
   try{care=select(ports.careScope(),cfg.careScopeProvider(),"care_scope_provider_unavailable").create(env);}
   catch(ProductionStartupRefused r){throw r;}
   catch(RuntimeException e){throw no("care_scope_provider_unavailable");}
  }else warnings.add("Patient care scope port is not configured: patient-scoped clinical routes refuse every patient.");

  KmsKeyResolver longitudinalKeys,triageKeys,fingerprint,quarantine;
  try{
   longitudinalKeys=new KmsKeyResolver(kms,cfg.longitudinalKeyId(),cfg.retiredKeyIds());
   triageKeys=new KmsKeyResolver(kms,cfg.triageKeyId(),cfg.retiredKeyIds());
   fingerprint=new KmsKeyResolver(kms,cfg.fingerprintKeyId(),Set.of());
   quarantine=new KmsKeyResolver(kms,cfg.quarantineKeyId(),cfg.retiredKeyIds());
  }catch(RuntimeException e){throw no("kms_key_unavailable");}

  verifyRestrictedRole(clinical,"clinical_database");
  verifySchema(clinical);
  verifyCellFence(cfg,clinical);
  verifyRestrictedRole(rosterDb,"roster_database");
  var roster=new WorkforceGrantRoster(rosterDb,cfg.cell(),cfg.tenant(),care,clock);
  try{roster.probe();}catch(SQLException e){throw no("roster_unavailable");}

  var verifier=new PinnedJwksVerifier(cfg.issuer(),cfg.audience(),cfg.jwksUri(),cfg.jwksPins(),jwks,clock,cfg.maxLoginAge());
  try{verifier.refresh();}
  catch(InterruptedException e){Thread.currentThread().interrupt();throw no("oidc_jwks_unavailable");}
  catch(IOException|RuntimeException e){throw no("oidc_jwks_unavailable");}

  BearerAdmission bearer=new BearerAdmission(new ProductionAdmissionBoundary(verifier,roster,roster,cfg.issuer(),cfg.audience()));
  var evidence=ClinicalConsentCheck.source(env::get,consent);

  Scoped scoped=actor->{
   Connection c=clinical.getConnection();
   try{c.setAutoCommit(false);ScopedDbTransaction.bind(c,actor);return c;}
   catch(SQLException|RuntimeException e){try{c.close();}catch(SQLException ignored){/* the original failure is the one to report */}throw e;}
  };

  // Longitudinal aggregate and M06 observation governance. Reviewed ACTIVE policies apply; with none reviewed there is nothing to evaluate. A value that
  // breaches a reviewed critical limit is recorded with its local alert in one transaction; CriticalAlertRelay hands the alert to M37 afterwards.
  var persistence=new LongitudinalJdbcPersistence(clinical,longitudinalKeys);
  var seal=new QuarantineSeal(quarantine);
  UnaryOperator<byte[]> sealer=seal::seal,opener=seal::open;
  java.util.function.Function<TrustedAccessContext,ObservationGovernanceJdbc> governance=
    actor->new ObservationGovernanceJdbc(()->scoped.open(actor),sealer,opener);
  PolicySource policies=PolicySource.of((t,f)->governance.apply(new TrustedAccessContext(t,f,POLICY_READER,Set.of("observation:policy_read"),Set.of())));
  var observationSources=ObservationSources.configured(env,cfg.cell(),cfg.tenant(),clock,warnings);
  ObservationPorts.DeviceVerificationSource deviceRule=(t,f)->governance.apply(new TrustedAccessContext(t,f,POLICY_READER,Set.of("observation:policy_read"),Set.of())).deviceVerificationRequired();
  var guard=new ObservationAdmissionGuard(observationSources.terminology(),policies,observationSources.devices(),deviceRule);
  QuarantineSink sink=(actor,request)->governance.apply(actor).quarantine(actor,request);
  NoteSigningPolicy signing=cfg.noteSigningCodes().isEmpty()?NoteSigningPolicy.denyAll():new NoteSigningPolicy(ProfessionalAuthorityJdbc.scopedRegistryGate(clinical),cfg.noteSigningCodes());
  if(cfg.noteSigningCodes().isEmpty())warnings.add("No note signing codes are configured: every clinical note signature is refused.");
  var longitudinal=new LongitudinalAuthenticatedGateway(persistence,guard,sink,ObservationAlertJdbc::record,signing).openLabour(org.medicuria.nursing.api.PregnancyReads::inLabour);
  // Portal CARE_TEAM_READ (V1140): choices arrive from the portal outbox relay; opening the chart while withdrawn is flagged and recorded, never refused.
  var portalChoices=new org.medicuria.consent.PortalCareTeamChoices(a->scoped.open(a));
  var longitudinalHandler=new LongitudinalHttpHandler(bearer,evidence,longitudinal,clock).portalChoices(portalChoices);
  var portalConsentEvents=new org.medicuria.consent.PortalConsentEventsHttpHandler(bearer,portalChoices,clock);
  java.util.function.Function<TrustedAccessContext,ObservationAlertJdbc> observationAlerts=actor->new ObservationAlertJdbc(()->scoped.open(actor));
  var observationHandler=new ObservationGovernanceHttpHandler(bearer,governance::apply,clock,new ObservationReentryService(governance,longitudinal,evidence),observationAlerts);

  // Placement, ADT and provisioning share the encounter gateway and the M01 patient gate.
  BedOccupancyHttpHandler.ScopedConnections beds=a->()->scoped.open(a);
  EncounterAdmissionGateway encounters=new EncounterAdmissionGateway.CaseStateGateway(new PersistenceStateLoader(persistence));
  GatedPlacementGuard.PatientGate patientGate=(a,p)->new PatientExistence(()->scoped.open(a)).requireActive(a,p);
  // New visits also need a living patient; late entries, outcomes and bed work keep the gate above.
  GatedPlacementGuard.PatientGate livingPatients=(a,p)->new PatientExistence(()->scoped.open(a)).requireLiving(a,p);
  var provisioning=new EncounterProvisioningHttpHandler(bearer,evidence,new LongitudinalJdbcProvisioning(clinical,longitudinalKeys),livingPatients,clock);
  var projection=new BedProjectionStatus(clock);
  // V1231: an unpaid inpatient's bed is freed only once billing is settled; asked of M19 with the clearance identity.
  var dischargePayment=DischargePaymentClearance.configured(env,cfg.cell(),cfg.tenant(),clock);
  var bed=new BedOccupancyHttpHandler(bearer,beds,clock,new GatedPlacementGuard(encounters,clock,patientGate),projection).withDischargePayment(dischargePayment).withStayChecks(org.medicuria.nursing.api.WardCheckTimes::last);
  var adt=new AdtWorkflowHttpHandler(bearer,beds,clock,encounters,patientGate).withDischargePayment(dischargePayment);
  var deathConfirmations=new DeathConfirmationHttpHandler(bearer,beds,clock,encounters,patientGate);
  // V494: nurse shift assignments (the ward manager assigns; "my patients" reads the current occupant of each assigned bed).
  var nurseAssignments=new org.medicuria.facility.NurseShiftAssignmentHttpHandler(bearer,beds,clock);
  // Hospital statistician: read-only facility aggregates on the same scoped connections; needs the permission statistics:read.
  var statistics=new org.medicuria.statistics.StatisticsHttpHandler(bearer,beds,clock,org.medicuria.statistics.StatisticsAreas.all());
  var encounterWorklist=new EncounterWorklistHttpHandler(bearer,beds,clock);
  var noteSignatures=new org.medicuria.longitudinal.NoteSignatureWorklistHttpHandler(bearer,beds,clock);
  DiagnosisHttpHandler.ScopedConnections diagnosesScope=a->()->scoped.open(a);
  var diagnoses=new DiagnosisHttpHandler(bearer,diagnosesScope,clock);
  var attachments=new AttachmentAuthorityHttpHandler(bearer,diagnosesScope,clock);
  var practitioners=new PractitionerRegistryHttpHandler(bearer,diagnosesScope,clock,SigningAttestation.configured(env,cfg.cell(),warnings));
  // M01 attributes and name/birth-date search: both keys are optional configuration. Without them these routes refuse. The search limit is the hospital setting m01.registration.patientSearchesPerMinute.
  PatientAttributeKeys attributeKeys=PatientAttributeKeys.UNCONFIGURED;
  if(cfg.patientAttributeKeyId()!=null&&cfg.patientLookupKeyId()!=null){
   try{var envelopeKeys=new KmsKeyResolver(kms,cfg.patientAttributeKeyId(),cfg.retiredKeyIds());byte[] hmac=new KmsKeyResolver(kms,cfg.patientLookupKeyId(),Set.of()).activeKey().getEncoded();
    attributeKeys=new PatientAttributeKeys(){@Override public org.medicuria.longitudinal.LongitudinalEnvelopeCrypto.KeyResolver envelope(){return envelopeKeys;}@Override public byte[] hmacKey(){return hmac.clone();}};
   }catch(RuntimeException e){throw no("kms_key_unavailable");}
  }else warnings.add("Patient attribute or lookup key is not configured: patient identifiers, contacts, address, aliases and name search refuse.");
  final PatientAttributeKeys patientKeys=attributeKeys;
  PatientAttributeHttpHandler.IndexRunners indexRunners=null;
  if(cfg.lookupIndexerDb()!=null&&PatientAttributeKeys.usable(patientKeys)){
   DataSource indexerDb=driverManager(cfg,cfg.lookupIndexerDb(),"MEDICURIA_DB_POOL_SIZE_LOOKUP_INDEXER",2);verifyRestrictedRole(indexerDb,"lookup_indexer_database");
   indexRunners=actor->new PatientLookupIndexRunner(()->{Connection c=indexerDb.getConnection();try{c.setAutoCommit(false);ScopedDbTransaction.bind(c,actor);return c;}catch(SQLException|RuntimeException e){try{c.close();}catch(SQLException ignored){/* the original failure is the one to report */}throw e;}},patientKeys.hmacKey());
  }
  var autoIndex=indexRunners==null?null:new org.medicuria.registration.PatientLookupAutoIndex(indexRunners);
  if(autoIndex==null)warnings.add("MEDICURIA_LOOKUP_INDEXER_DB_URL or the patient keys are not configured: registered patients are not indexed for name search.");
  var patientAttributes=new PatientAttributeHttpHandler(bearer,a->new PatientAttributeService(()->scoped.open(a),patientKeys),indexRunners,clock).autoIndexing(autoIndex);
  // M01 local identity proofs: without a signing key the proof route refuses; a key that is set but cannot be read refuses start.
  org.medicuria.registration.IdentityProofSigner proofSigner;
  try{proofSigner=org.medicuria.registration.IdentityProofSigner.fromEnvironment(cfg.environment()::get);}catch(IllegalStateException e){throw no("identity_proof_key_invalid");}
  if(proofSigner==null)warnings.add("MEDICURIA_IDENTITY_PROOF_KEY_FILE is not configured: patient identity proofs for booking are refused.");
  var registry=new PatientRegistryHttpHandler(bearer,a->()->scoped.open(a),roster,clock,fingerprint.activeKey().getEncoded(),proofSigner,
   org.medicuria.registration.PatientIdentityProofService.attributes(a->new PatientAttributeService(()->scoped.open(a),patientKeys)),
   (a,p,t)->new PatientAttributeService(()->scoped.open(a),patientKeys).identityDocuments(a,p,t)).autoIndexing(autoIndex)
   // Reception Patients list phone column: decrypted in the attribute service, shown only with patient:attribute-read.
   .recentPhones((a,ids,t)->new PatientAttributeService(()->scoped.open(a),patientKeys).primaryPhones(a,ids,t))
   // The old numbers of the change history and the same-phone part of the possible duplicates, under the same permission.
   .patientPhones(a->new PatientAttributeService(()->scoped.open(a),patientKeys));

  // Triage.
  var triagePort=new TriageJdbcPersistence(clinical,triageKeys);
  PatientExistenceAccess.ScopedConnections existenceScope=scoped::open;
  var triageGate=new TriagePatientGate(actor->PatientExistenceAccess.forCaller(existenceScope,actor));
  var coordinator=new TriageCommandCoordinator(triagePort,triageGate);
  var acuity=new TriageAcuityPolicyJdbc(a->()->scoped.open(a));
  var reader=new TriageAuthenticatedReadGateway(triagePort);
  // Consultation points and queues. Every assignment of a patient passes the eligibility gate (vital signs and payment; emergencies never wait).
  var payment=org.medicuria.triage.TriagePaymentClearance.configured(env,cfg.cell(),cfg.tenant(),clock);
  var eligibility=new org.medicuria.triage.ConsultationEligibility(a->()->scoped.open(a),triagePort,
    (t,f,p)->triagePort.caseIdsByPatient(t,f,List.of(p),50,true).getOrDefault(p,List.of()),payment,acuity,clock,
    // How long a patient who is not yet eligible stays held for a consultation point before the request is closed as expired.
    org.medicuria.triage.ConsultationEligibility.holdPeriod(env.get("MEDICURIA_CONSULTATION_HOLD_EXPIRY_HOURS")));
  // The hospital's workflow rules (V504): which triage blockers apply at this facility, read in the caller's facility scope at every decision.
  var workflowRules=org.medicuria.workflowrules.WorkflowRules.reader(beds);
  var handOffLate=org.medicuria.events.HandoffStatus.lateAfter(env.get(org.medicuria.events.HandoffStatus.LATE_ENV));
  // V513: the note second-review rule (off by default) stamps new drafts at creation in the longitudinal gateway.
  longitudinal.workflowRules(workflowRules).readAudit(org.medicuria.persistence.RecordReadAudit::writeForChart);
  eligibility.workflowRules(workflowRules);
  var triageCommands=new TriageCommandHttpHandler(bearer,evidence,new TriageAuthenticatedCommandGateway(coordinator,acuity,eligibility.atTriage())
    .workflowRules(workflowRules)
    // The hospital's second-clinician setting for the triage priority (V503, off by default), read in the caller's facility scope.
    .prioritySecondCheck(a->{try(var c=scoped.open(a)){return org.medicuria.orderflow.OrderFlowSettings.current(c).triageSecondCheck();}})
    .followedBy((a,c,destination,at)->eligibility.store(a).followTriage(a,c,destination,at))
    .onTriageSigned((a,c,at)->eligibility.releaseAfterTriageSigned(a,c))
    // First delivery: a signature that names a consultation point sends the patient there (the request is written in the signature's own
    // transaction), and the answer says where the patient is.
    .sendingSignedTo(eligibility)
    .alertingEscalations(org.medicuria.triage.TriageEscalationRelay::raise)
    .remindingReassessment(org.medicuria.triage.TriageEscalationRelay::remind)
    // V1237: a signed reading beyond the hospital's own critical limit for the patient's age tells the doctor on duty.
    .alertingCritical((a,patient,at)->{try(var c=scoped.open(a)){return org.medicuria.observation.api.CriticalLimits.of(c,patient,java.time.LocalDate.ofInstant(at,java.time.ZoneOffset.UTC));}})
    // V490: a committed triage call, call again or no answer is recorded with the number and the door, and a call tells the patient.
    .announcedBy((a,command,triageCase,patient,outcome,at)->new org.medicuria.triage.QueueCalls(()->scoped.open(a)).triage(a,command,triageCase,patient,outcome,at)),clock)
    .reportingHandoff((a,patient,caseId)->{var h=eligibility.handoff(a,patient,caseId);return new TriageCommandHttpHandler.Handoff(h.outcome(),h.pointId(),h.waitingReason());});
  // First delivery: starting a consultation opens the visit it is written in (the ticket's, the patient's open one, or a new one).
  var consultationVisits=new ConsultationVisitOpener(new LongitudinalJdbcProvisioning(clinical,longitudinalKeys),longitudinal,evidence,livingPatients,a->()->scoped.open(a),
    ConsultationVisitOpener.reuseWindow(env.get("MEDICURIA_CONSULTATION_VISIT_REUSE_HOURS")));
  var consultationHandler=new org.medicuria.triage.ConsultationHttpHandler(bearer,eligibility::store,evidence,triageGate,acuity,clock).reading(triagePort)
    .opening(new org.medicuria.triage.ConsultationHttpHandler.EncounterOpener(){
     @Override public UUID open(TrustedAccessContext a,org.medicuria.triage.ConsultationJdbc.Entry ticket,java.time.Instant at){return open(a,ticket,java.util.Set.of(),at);}
     @Override public UUID open(TrustedAccessContext a,org.medicuria.triage.ConsultationJdbc.Entry ticket,java.util.Set<UUID> finished,java.time.Instant at){return consultationVisits.open(a,ticket.entryId(),ticket.patient(),ticket.encounterId(),finished,at);}
     @Override public void finished(TrustedAccessContext a,org.medicuria.triage.ConsultationJdbc.Entry ticket,java.time.Instant at){consultationVisits.close(a,ticket.patient(),ticket.encounterId(),at);}
     @Override public void takenOver(TrustedAccessContext a,org.medicuria.triage.ConsultationJdbc.Entry ticket,java.util.UUID firstDoctor,java.time.Instant at){consultationVisits.takeOver(a,ticket.patient(),ticket.encounterId(),firstDoctor,at);}
    });
  // Calling patients (V490): the waiting-room display, the patient's live call, the call history and each point's door.
  var queueCalls=new org.medicuria.triage.QueueCallHttpHandler(bearer,a->new org.medicuria.triage.QueueCalls(()->scoped.open(a)),evidence,clock);
  // Patient arrivals and the day's queue numbers (V484): QR self-registration, gate and triage registration, all into the same gated queue.
  // The hospital's time zone decides which day it is (queue numbers, ages): the hospital's own setting when M02 is connected, else MEDICURIA_FACILITY_TIME_ZONE.
  // An unknown zone, or a half-set connection, refuses the start: the log line names the setting, the exit code stays the stable one.
  org.medicuria.facility.FacilityZone facilityZone;
  try{facilityZone=org.medicuria.facility.FacilityZone.configured(env::get,cfg.cell(),cfg.tenant(),clock,warnings);}
  catch(IllegalArgumentException invalid){System.getLogger("org.medicuria.production").log(System.Logger.Level.ERROR,invalid.getMessage());throw no("facility_time_zone");}
  // The waiting-room display counts its "Earlier · Déjà appelés" numbers (V1154) from midnight in the hospital's zone.
  queueCalls.inZone(facilityZone::of);
  // "Not in the future" for a birth date, an allergy or a diagnosis means the day in the hospital, not the UTC day.
  org.medicuria.safety.HospitalDay.in(facilityZone::of);
  // My workday at reception (V1156): the day plan's "Mark done" belongs to the hospital's calendar day.
  registry.hospitalDay(facilityZone::today);
  registry.emergencyArrivals(org.medicuria.triage.api.EmergencyArrivalReads::firstRegistered);
  deathConfirmations.inZone(facilityZone); // a year of the deaths register is a year of the hospital
  var arrivalsHandler=new org.medicuria.triage.ConsultationArrivalHttpHandler(bearer,a->()->scoped.open(a),eligibility::store,evidence,triageGate,
    org.medicuria.triage.ConsultationArrivalHttpHandler.selfIdentity(env::get,cfg.tenant(),warnings),facilityZone,clock)
    // Charge point RECEPTION: the same M19 clearance reader, asked by arrival id, keeps an identified arrival "At cashier" until its fee clears.
    .withPaymentClearance(eligibility.atReception())
    // Cancelling an arrival closes the triage case opened from it.
    .closingTriage(triagePort)
    // Charge point TRIAGE: the triage desk's own answer, so an unpaid patient held there is "At cashier" at reception too.
    .withTriageHold(eligibility::heldAtTriage)
    // V1157: an M02 appointment marked Arrived becomes an arrival (read through the M02 API); the patient phone words the point's floor.
    .withAppointments(org.medicuria.triage.AppointmentReads.configured(env,cfg.cell(),cfg.tenant(),clock))
    // The registered phone of someone who came for an appointment: opened in M01, only for a caller with patient:attribute-read and the patient in scope.
    .withRegisteredPhones(org.medicuria.registration.api.PatientPhoneReads.over(a->new PatientAttributeService(()->scoped.open(a),patientKeys)))
    .withReceptionSettings(a->org.medicuria.registration.ReceptionSettings.read(()->scoped.open(a),a));
  // V1157: the doctor and nurse lists of a check-in point hold staff on duty today (published M24 roster) unless the hospital switched that off.
  consultationHandler.withDutyRoster(org.medicuria.triage.PointDutyRoster.configured(env,cfg.cell(),cfg.tenant(),facilityZone::of,clock),
    a->new org.medicuria.triage.ConsultationArrivals(()->scoped.open(a)).settings().staffOnDutyOnly());
  // Reception's "Today's queue" (drawing 4): numbers, call facts and payment stage only, behind consultation:arrival; acts through the same queue store.
  var receptionQueue=new org.medicuria.triage.ReceptionQueueHttpHandler(bearer,a->new org.medicuria.triage.ConsultationArrivals(()->scoped.open(a)),a->new org.medicuria.triage.QueueCalls(()->scoped.open(a)),eligibility::store,facilityZone::today,clock);
  // Owner flow 2026-12-09, step 5: the doctor's queue rows carry age, sex and time waited; the patient summary gives the whole registered patient (audited).
  java.util.function.Function<org.medicuria.security.TrustedAccessContext,org.medicuria.triage.ConsultationPatientFacts> patientFacts=a->new org.medicuria.triage.ConsultationPatientFacts(()->scoped.open(a),facilityZone.of(a));
  consultationHandler.withPatientFacts(patientFacts);
  // V720: grouped counts for the clinician's Consultations page (diagnoses this month, consultations by day this week), days in the hospital's zone.
  var consultationSummary=new org.medicuria.longitudinal.ConsultationSummaryHttpHandler(bearer,a->scoped.open(a),facilityZone::of,clock).evidence(evidence::resolve);
  // V531 emergency resuscitation record (drawn 10-emergency "Resuscitation"): start, timed entries, end; append-only.
  var resuscitations=new org.medicuria.triage.ResuscitationHttpHandler(bearer,a->new org.medicuria.triage.Resuscitations(()->scoped.open(a)),evidence,
    (t,f,p)->triagePort.caseIdsByPatient(t,f,List.of(p),50,true).getOrDefault(p,List.of()),facilityZone::of,clock);
  // V640 emergency shift handover (drawn 10-emergency "Shift handover"): write, accept by somebody else; append-only.
  var shiftHandovers=new org.medicuria.triage.ShiftHandoverHttpHandler(bearer,a->new org.medicuria.triage.ShiftHandovers(()->scoped.open(a)),evidence::resolve,
    (t,f,p)->triagePort.caseIdsByPatient(t,f,List.of(p),50,true).getOrDefault(p,List.of()),facilityZone::of,clock);
  // V800 calls to patients (2-doctor result review "Call the patient back"); append-only.
  var patientCalls=new org.medicuria.triage.PatientCallHttpHandler(bearer,a->new org.medicuria.triage.PatientCalls(()->scoped.open(a)),evidence::resolve,clock);
  // V843 ambulance pre-alerts (drawn 10-emergency "Ambulance pre-alerts"); append-only, no patient.
  var preAlerts=new org.medicuria.triage.PreAlertHttpHandler(bearer,a->new org.medicuria.triage.PreAlerts(()->scoped.open(a)),facilityZone::of,clock);
  // V710 emergency case events (drawn 10-emergency: stages, observation beds, outcome, documents, timeline, board counts); append-only.
  var emergencyCaseEvents=new org.medicuria.triage.EmergencyCaseEventHttpHandler(bearer,a->new org.medicuria.triage.EmergencyCaseEvents(()->scoped.open(a)),evidence,
    (t,f,p)->triagePort.caseIdsByPatient(t,f,List.of(p),50,true).getOrDefault(p,List.of()),patientFacts,
    a->new org.medicuria.triage.EmergencySettings(()->scoped.open(a)),facilityZone::of,clock).closingWith(new org.medicuria.triage.TriageOutcomeClosure(triagePort));
  var consultationPatients=new org.medicuria.triage.ConsultationPatientSummaryHttpHandler(bearer,eligibility::store,patientFacts,
    a->new PatientAttributeService(()->scoped.open(a),patientKeys),evidence,clock);
  var triageIntake=new TriageIntakeHttpHandler(bearer,evidence,coordinator,clock);
  var triageRead=new TriageReadHttpHandler(bearer,evidence,reader,clock)
    // The nurse's screen reads again where a case stands: the same rule as the answer to a signature, and it changes nothing.
    .reportingHandoff((a,patient,caseId)->{var h=eligibility.handoff(a,patient,caseId);return new TriageReadHttpHandler.Handoff(h.outcome(),h.pointId(),h.waitingReason(),h.ticketState());});
  var triageWorklist=new TriageWorklistHttpHandler(bearer,evidence,reader,clock);
  var triageFacilityQueue=new org.medicuria.triage.TriageFacilityQueueHttpHandler(bearer,evidence,triagePort::caseIdsByPatient,reader,clock).withPaymentClearance(eligibility.atTriage())
    .askingPaymentWhen(a->org.medicuria.workflowrules.WorkflowRules.enforced(workflowRules,a,org.medicuria.workflowrules.WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION))
    // The lists of signed cases say where each patient stands, by the rule of the single handoff read.
    .reportingStandings((a,patient,caseId)->{var h=eligibility.handoff(a,patient,caseId);return new TriageReadHttpHandler.Handoff(h.outcome(),h.pointId(),h.waitingReason(),h.ticketState());});
  var triageAnnotations=new TriageQueueAnnotationHttpHandler(bearer,evidence,reader,acuity::active,clock);
  var emergency=new EmergencyIntakeHttpHandler(bearer,new EmergencyIntakeService(triagePort,coordinator,fingerprint.activeKey().getEncoded()),roster,clock).withEvidence(evidence);
  var acuityHandler=new TriageAcuityPolicyHttpHandler(bearer,acuity,clock);

  // Gated modules are always mounted. Their own gates answer 503 module_not_authorized before authentication unless the flag and reference are both set.
  var imagingGate=ImagingModuleGate.fromEnvironment(env::get);
  // Each adapter is the refusing one until the facility supplies its complete configuration.
  var imagingAppointments=M02AppointmentReader.configured(env::get,cfg.cell(),cfg.tenant(),clock);
  var imagingViewer=new ImagingFacilityConnections(env::get,a->()->scoped.open(a),cfg.tenant(),clock);
  var imagingWorklist=imagingViewer.worklist();
  var viewerGate=org.medicuria.imaging.ImagingViewerGate.configured(env::get,a->()->scoped.open(a),imagingGate,cfg.tenant(),clock);
  // V1249: a test and a scan wait for their payment; asked of M19 with the clearance identity.
  var servicePayment=org.medicuria.workflowrules.ServicePayment.configured(env,cfg.cell(),cfg.tenant(),clock);
  String paymentFacilities=env.get(org.medicuria.laboratory.LabCriticalSweepWorker.FACILITIES);
  org.medicuria.workflowrules.ServicePayment.checkAtStart(env,cfg.cell(),cfg.tenant(),paymentFacilities==null||paymentFacilities.isBlank()?List.of():List.of(paymentFacilities.strip().split("\\s*,\\s*")),clock);
  var imaging=new ImagingHttpHandler(bearer,a->()->scoped.open(a),
    connections->new ImagingJdbc(connections,imagingGate,imagingAppointments,imagingViewer,imagingWorklist).withServicePayment(servicePayment),imagingGate,clock);
  // M12: unconfirmed scanner worklist entries are retried by the approved M12 service identity, not only by Send again.
  var worklistWorker=ImagingWorklistWorker.configured(env::get,cfg.tenant(),
    a->new ImagingJdbc(()->scoped.open(a),imagingGate,imagingAppointments,imagingViewer,imagingWorklist).syncModalityWorklist(a),warnings);
  if(worklistWorker!=null){
   String seconds=env.get("MEDICURIA_M12_WORKLIST_WORKER_SECONDS");
   worklistWorker.start(java.time.Duration.ofSeconds(seconds!=null&&seconds.matches("[0-9]{1,4}")?Integer.parseInt(seconds):60));
  }

  // M12: overdue critical findings are escalated every minute, also when nobody opens the list.
  var imagingEscalation=ImagingEscalationWorker.configured(env::get,cfg.tenant(),imagingGate,
    a->{var sweep=new ImagingJdbc(()->scoped.open(a),imagingGate,imagingAppointments,imagingViewer,imagingWorklist);
     // The critical findings first and in their own transaction: a fault in the second step never holds them back.
     sweep.escalateOverdue(a,clock.instant());sweep.tellUnreported(a,clock.instant());},warnings);
  if(imagingEscalation!=null)imagingEscalation.start();

  // Read the current published M24 roster for the authenticated caller's facility.
  var nursingShifts=M24PublishedRoster.configured(env,cfg.cell(),cfg.tenant(),clock);
  var nursing=new NursingHttpHandler(bearer,a->()->scoped.open(a),nursingShifts,org.medicuria.nursing.DepartmentLeads.configured(env,cfg.cell(),cfg.tenant(),clock),new NursingModuleGate(env::get),clock);
  var incidents=new org.medicuria.incidents.IncidentHttpHandler(bearer,a->()->scoped.open(a),new NursingModuleGate(env::get),clock);
  var maternity=new org.medicuria.nursing.MaternityHttpHandler(bearer,a->()->scoped.open(a),new NursingModuleGate(env::get),clock,new org.medicuria.registration.NewbornPatients()).withServicePayment(servicePayment)
    // MA7: a woman admitted in labour gets her visit and her bed in the transaction of the labour.
    .withLabourAdmission(new org.medicuria.longitudinal.LabourVisits(persistence,new LongitudinalJdbcProvisioning(clinical,longitudinalKeys),ConsultationVisitOpener.reuseWindow(env.get("MEDICURIA_CONSULTATION_VISIT_REUSE_HOURS"))),
      new org.medicuria.facility.LabourBedPlacement(new GatedPlacementGuard(encounters,clock,patientGate)));

  // M08 reads the active, independently reviewed M30 content when MEDICURIA_M08_CONTENT_* is configured. Otherwise the services refuse (formulary_unavailable, rule_evaluator_unconfigured), even when the gate is open.
  var medicationGate=new ModuleGate("M08",env::get);
  var medicationContent=M30Content.configured(env,cfg.cell(),cfg.tenant(),clock);
  var medicationServices=medicationContent.map(M30MedicationContent::new).map(m->MedicationHttpHandler.over(medicationGate,m,m,new PrescribingPatientState())).orElseGet(()->MedicationHttpHandler.refusing(medicationGate));
  // The end of a stay ends its medicines and closes the visit in the same transaction.
  var stayEnding=org.medicuria.facility.api.StayEnding.of(new org.medicuria.medication.MedicationStayEnding(a->()->scoped.open(a),medicationServices),new org.medicuria.longitudinal.StayVisits(persistence));
  adt.withStayEnding(stayEnding).withOpenLabour(org.medicuria.nursing.api.PregnancyReads::inLabour);deathConfirmations.withStayEnding(stayEnding);bed.withStayEnding(stayEnding);
  // The emergency room and the records office record deaths too: the medicines stop there as on the ward.
  emergencyCaseEvents.withStayEnding(stayEnding);
  registry.recordedDeaths(new org.medicuria.registration.api.RecordedDeaths(){
   @Override public void stopOrders(java.sql.Connection c,org.medicuria.security.TrustedAccessContext a,java.util.UUID command,java.util.UUID patient,java.time.Instant now)throws java.sql.SQLException{stayEnding.stopMedicines(c,a,command,patient,null,true,now);}
   @Override public void committed(org.medicuria.security.TrustedAccessContext a,java.util.UUID patient){stayEnding.afterCommit(a,patient);}
  });
  var medication=new MedicationHttpHandler(bearer,a->()->scoped.open(a),medicationServices,medicationGate,clock).withServicePayment(servicePayment);
  // An allergy change moves the patient's safety revision on: M08 assesses the prescriptions in force again right after it.
  var allergies=new AllergyHttpHandler(bearer,a->()->scoped.open(a),clock,new ModuleGate("M07",env::get),
    (a,command,patient,now)->medicationServices.orders(()->scoped.open(a)).recheckOthers(a,command,patient,null,now));
  // A merge, its reversal, or an allergy given to the other patient changes the allergies of the record in use: the same two steps follow.
  registry.mergedRecords(new org.medicuria.registration.api.MergedRecords(){
   @Override public void changed(java.sql.Connection c,org.medicuria.security.TrustedAccessContext a,java.util.UUID command,java.util.UUID patient,java.util.UUID other,java.time.Instant now) throws java.sql.SQLException {
    new org.medicuria.allergy.AllergyJdbc(()->scoped.open(a),new ModuleGate("M07",env::get)).recordsChanged(c,a,command,patient,other,now);
   }
   @Override public void committed(org.medicuria.security.TrustedAccessContext a,java.util.UUID command,java.util.UUID patient,java.time.Instant now){
    medicationServices.orders(()->scoped.open(a)).recheckOthers(a,command,patient,null,now);
   }
  });

  // M09 reads doses from M08 through the adapter, so it needs both gates. M30 content and M36 bedside verification (MEDICURIA_M09_DEVICES_*) are used only when both are configured; otherwise check and administer refuse, DOWNTIME entry included (downtime_entry_unavailable).
  var doseAdministration=new DoseAdministrationHttpHandler(bearer,a->()->scoped.open(a),clock,new ModuleGate("M09",env::get),DoseAdministrationPorts.configured(new MedicationDoseOrderAdapter(medicationGate),medicationContent,env,cfg.cell(),cfg.tenant(),clock),
    // A recorded dose moves the safety revision on when the hospital's registry lists it: the next dose must not wait for a doctor.
    (a,command,patient,now)->medicationServices.orders(()->scoped.open(a)).recheckOthers(a,command,patient,null,now));

  // M11: the handler answers 503 module_not_authorized before authentication unless the flag and reference are both set.
  var laboratory=new LabHttpHandler(bearer,a->()->scoped.open(a),clock,new LabModuleGate(env::get))
    // Laboratory days are hospital days; age and sex on the laboratory lists come from the same patient facts as the doctor's queue.
    .inZone(facilityZone::of).withServicePayment(servicePayment).withJobHolders((a,jobs)->roster.anyoneHolds(a.tenantId(),a.facilityId(),jobs)).withPatientFacts((a,ids,at)->{
     var out=new java.util.HashMap<java.util.UUID,java.util.Map<String,Object>>();
     patientFacts.apply(a).basics(ids,at).forEach((id,b)->{var m=new java.util.HashMap<String,Object>();m.put("administrativeSex",b.administrativeSex());m.put("ageYears",b.ageYears());m.put("ageEstimated",b.ageEstimated());out.put(id,m);});
     return out;});
  // Doctor order search: composes the M08, M11 and M12 api reads; each kind only when its own gate is on.
  var orderSearchLab=new LabModuleGate(env::get);
  var orderSearch=new org.medicuria.longitudinal.OrderSearchHttpHandler(bearer,a->()->scoped.open(a),new org.medicuria.longitudinal.OrderSearchHttpHandler.Gates(medicationGate::enabled,orderSearchLab::enabled,imagingGate::open),clock)
   .withStayWork(StayWorks.all(a->()->scoped.open(a),orderSearchLab,imagingGate,c->new ImagingJdbc(c,imagingGate,imagingAppointments,imagingViewer,imagingWorklist),new NursingModuleGate(env::get),nursingShifts));
  // M11 overdue critical-result escalation runs on a schedule when MEDICURIA_M11_CRITICAL_SWEEP_ACTOR_ID and _FACILITIES are set; otherwise a warning says it is manual only.
  var labSweep=org.medicuria.laboratory.LabCriticalSweepWorker.configured(env::get,cfg.tenant(),a->()->scoped.open(a),new LabModuleGate(env::get),clock,warnings);
  // With M11 switched on the sweep is required: starting without it would leave unacknowledged critical results to a person remembering to press a button.
  org.medicuria.laboratory.LabCriticalSweepWorker.requireForEnabledLaboratory(new LabModuleGate(env::get),labSweep);
  // The same rounds copy the picked validating jobs to the identity database, which warns when nobody holds them any more.
  if(labSweep!=null)labSweep.alsoEachRound(a->roster.noteValidatorJobs(a.tenantId(),a.facilityId(),org.medicuria.laboratory.LabSettingsService.validatorJobsInForce(new org.medicuria.laboratory.LabKernel(()->scoped.open(a),new LabModuleGate(env::get)))));
  if(labSweep!=null)labSweep.start(org.medicuria.laboratory.LabCriticalSweepWorker.period(env::get));
  // M10 task reminders (V613) on a schedule when MEDICURIA_M10_REMINDER_SWEEP_ACTOR_ID, _FACILITIES and _SECONDS are set; otherwise a warning says the sweep is manual.
  var reminderSweep=org.medicuria.nursing.NursingReminderSweepWorker.configured(env::get,cfg.tenant(),a->()->scoped.open(a),nursingShifts,new NursingModuleGate(env::get),clock,warnings);
  if(reminderSweep!=null)reminderSweep.start(org.medicuria.nursing.NursingReminderSweepWorker.period(env::get));

  // The outbox worker is required once its connection is configured. MEDICURIA_OUTBOX_REQUIRED=true also makes an installation without that connection not ready.
  boolean outboxRequired=cfg.outboxDb()!=null||"true".equals(env.get("MEDICURIA_OUTBOX_REQUIRED"));
  HttpHandler health=x->{
   String path=x.getRequestURI().getRawPath();
   if(!"GET".equals(x.getRequestMethod())){ClinicalResponse.send(x,405,ClinicalResponse.problem(405,"method_not_allowed"));return;}
   if(path.equals("/health/live")){ClinicalResponse.send(x,200,"{\"process\":\"alive\"}");return;}
   boolean ready=verifier.ready()&&ping(clinical)&&ping(rosterDb);
   if(!ready){ClinicalResponse.send(x,503,ClinicalResponse.problem(503,"not_ready"));return;}
   // A required outbox worker that is absent, not started or stalled is a failed component: events, critical alerts and the bed projection are not moving.
   if(!projection.ready(outboxRequired)){ClinicalResponse.send(x,503,"{\"status\":503,\"code\":\"outbox_not_running\",\"bedProjection\":"+projection.readinessJson()+"}");return;}
   ClinicalResponse.send(x,200,"{\"status\":\"ready\",\"bedProjection\":"+projection.readinessJson()+"}");
  };

  // Endpoints served by Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19). Each owns() is the predicate its route had here; the legacy servlet hands
  // those paths to the dispatcher before this router sees them, so the order of the routes below no longer matters for them.
  var wardListSettings=new org.medicuria.wardlist.WardListSettingsHttpHandler(bearer,beds,clock).visitDoctor(new org.medicuria.longitudinal.VisitDoctorChange(longitudinal,evidence));
  var handOffs=new org.medicuria.events.HandoffHttpHandler(bearer,a->scoped.open(a),clock,handOffLate);
  var restrictedRecords=new org.medicuria.audit.RestrictedRecordsHttpHandler(bearer,a->scoped.open(a),clock);
  // The hospital director reads signed notes only when the hospital opened this (note.director_reads).
  var directorNotes=new org.medicuria.longitudinal.DirectorNotesHttpHandler(bearer,evidence,persistence,a->beds.forActor(a)::open,clock);
  // What the hospital's former system held about a patient (V1697): reading only.
  var formerRecords=new org.medicuria.longitudinal.FormerRecordsHttpHandler(bearer,evidence,a->beds.forActor(a)::open,clock,facilityZone::of);
  org.medicuria.boot.ClinicalMvc.Ported mvc=new org.medicuria.boot.ClinicalMvc.Ported(path->
    org.medicuria.wardlist.WardListSettingsHttpHandler.owns(path)||DeathConfirmationHttpHandler.owns(path)
    ||org.medicuria.consent.PortalConsentEventsHttpHandler.owns(path)||org.medicuria.longitudinal.OrderSearchHttpHandler.owns(path)
    ||org.medicuria.longitudinal.ConsultationSummaryHttpHandler.owns(path)||org.medicuria.triage.ResuscitationHttpHandler.owns(path)
    ||org.medicuria.triage.ShiftHandoverHttpHandler.owns(path)||org.medicuria.triage.PatientCallHttpHandler.owns(path)
    ||org.medicuria.triage.EmergencyCaseEventHttpHandler.owns(path)||org.medicuria.triage.PreAlertHttpHandler.owns(path)
    ||org.medicuria.incidents.IncidentHttpHandler.owns(path)||org.medicuria.nursing.MaternityHttpHandler.owns(path)
    ||org.medicuria.triage.ReceptionQueueHttpHandler.owns(path)||org.medicuria.events.HandoffHttpHandler.owns(path)
    ||org.medicuria.audit.RestrictedRecordsHttpHandler.owns(path)||org.medicuria.longitudinal.DirectorNotesHttpHandler.owns(path)
    ||org.medicuria.longitudinal.FormerRecordsHttpHandler.owns(path),
   List.of(wardListSettings,deathConfirmations,portalConsentEvents,orderSearch,consultationSummary,resuscitations,shiftHandovers,patientCalls,
    emergencyCaseEvents,preAlerts,incidents,maternity,receptionQueue,handOffs,restrictedRecords,directorNotes,formerRecords),Map.of());
  List<ProductionRouter.Route> routes=List.of(
    route("health",u->"/health/live".equals(u.getRawPath())||"/health/ready".equals(u.getRawPath()),health),
    route("staff-cell",u->StaffCellHttpHandler.handles(u.getRawPath()),new StaffCellHttpHandler(bearer,clinical,consent,clock)),
    route("adt",u->startsWith(u,"/api/v1/clinical/adt/"),adt),
    route("statistics",u->org.medicuria.statistics.StatisticsHttpHandler.handles(u.getRawPath()),statistics),
    route("allergies",u->AllergyHttpHandler.handles(u.getRawPath()),allergies),
    route("provisioning",u->EncounterProvisioningHttpHandler.handles(u.getRawPath()),provisioning),
    route("longitudinal",u->LongitudinalHttpHandler.handles(u.getRawPath()),longitudinalHandler),
    route("encounter-worklist",u->EncounterWorklistHttpHandler.handles(u.getRawPath()),encounterWorklist),
    route("note-signature-worklist",u->org.medicuria.longitudinal.NoteSignatureWorklistHttpHandler.handles(u.getRawPath()),noteSignatures),
    route("patient-attributes",u->PatientAttributeHttpHandler.handles(u.getRawPath()),patientAttributes),
    route("registry",u->PatientRegistryHttpHandler.handles(u.getRawPath()),registry),
    // Specified-but-unbuilt M01 identity extensions answer 401/403/501 not_implemented_fail_closed as their contract says, never 404.
    route("identity-extension-stubs",u->org.medicuria.registration.IdentityExtensionStubHttpHandler.handles(u.getRawPath()),new org.medicuria.registration.IdentityExtensionStubHttpHandler(bearer,clock)),
    route("beds",u->BedOccupancyHttpHandler.handles(u.getRawPath()),bed),
    route("nurse-assignments",u->org.medicuria.facility.NurseShiftAssignmentHttpHandler.handles(u.getRawPath()),nurseAssignments),
    route("workflow-rules",u->org.medicuria.workflowrules.WorkflowRulesHttpHandler.handles(u.getRawPath()),new org.medicuria.workflowrules.WorkflowRulesHttpHandler(bearer,beds,clock)),
    route("diagnoses",u->DiagnosisHttpHandler.handles(u.getRawPath()),diagnoses),
    route("attachments",u->AttachmentAuthorityHttpHandler.handles(u.getRawPath()),attachments),
    route("practitioners",u->PractitionerRegistryHttpHandler.handles(u.getRawPath()),practitioners),
    route("observation-governance",u->ObservationGovernanceHttpHandler.handles(u.getRawPath()),observationHandler),
    route("triage-emergency",u->EmergencyIntakeHttpHandler.PATH.equals(u.getRawPath()),emergency),
    route("triage-consultation",u->org.medicuria.triage.ConsultationHttpHandler.handles(u.getRawPath()),consultationHandler),
    route("triage-consultation-patients",u->org.medicuria.triage.ConsultationPatientSummaryHttpHandler.handles(u.getRawPath()),consultationPatients),
    route("triage-queue-calls",u->org.medicuria.triage.QueueCallHttpHandler.handles(u.getRawPath()),queueCalls),
    route("triage-arrivals",u->org.medicuria.triage.ConsultationArrivalHttpHandler.handles(u.getRawPath()),arrivalsHandler),
    route("triage-acuity",u->TriageAcuityPolicyHttpHandler.handles(u.getRawPath()),acuityHandler),
    route("triage-intake",u->TriageIntakeHttpHandler.route(u)!=null,triageIntake),
    route("triage-commands",u->TriageCommandHttpHandler.route(u)!=null,triageCommands),
    route("triage-facility-queue",u->org.medicuria.triage.TriageFacilityQueueHttpHandler.handles(u.getRawPath()),triageFacilityQueue),
    route("triage-worklist",u->TriageWorklistHttpHandler.route(u)!=null,triageWorklist),
    route("triage-annotations",u->TriageQueueAnnotationHttpHandler.route(u)!=null,triageAnnotations),
    route("triage-read",u->TriageReadHttpHandler.route(u)!=null,triageRead),
    route("nursing",u->startsWith(u,"/api/v1/clinical/nursing/"),nursing),
    route("laboratory",u->startsWith(u,"/api/v1/clinical/lab/"),laboratory),
    route("medication",u->startsWith(u,"/api/v1/medication/"),medication),
    route("dose-administration",u->DoseAdministrationHttpHandler.handles(u.getRawPath()),doseAdministration),
    route("imaging-viewer-gate",u->org.medicuria.imaging.ImagingViewerGate.handles(u.getRawPath()),viewerGate),
    route("imaging",u->!org.medicuria.imaging.ImagingViewerGate.handles(u.getRawPath())&&startsWith(u,"/api/v1/imaging/"),imaging));
  org.medicuria.events.ClinicalOutboxRunner outbox=null,laboratoryAlerts=null,criticalObservations=null,identityProofs=null,laboratoryProgrammes=null,ohnMerges=null;
  if(cfg.outboxDb()!=null){
   DataSource outboxDb=driverManager(cfg,cfg.outboxDb(),"MEDICURIA_DB_POOL_SIZE_OUTBOX",4);verifyRestrictedRole(outboxDb,"outbox_database");
   outbox=org.medicuria.facility.BedProjectionOutbox.runner(clinical,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),clock);
   // Re-checks patients held back from a consultation queue until vital signs and payment allow them in.
   eligibility.runner(org.medicuria.facility.BedProjectionOutbox.connections(outboxDb)).start(Duration.ofSeconds(5));
   laboratoryAlerts=org.medicuria.laboratory.LabNotificationRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),cfg.cell(),cfg.tenant(),clock,warnings);
   // Off unless MEDICURIA_M03_QUEUE_CALLS_* and MEDICURIA_M03_QUEUE_CALL_CHANNELS are set: a called patient is then told by SMS or push through M37.
   // Off unless MEDICURIA_M10_REMINDERS_* is set: task reminders then stay on the task and no M37 inbox message is sent.
   var taskReminders=org.medicuria.nursing.NursingTaskReminderRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),cfg.cell(),cfg.tenant(),clock,warnings);
   if(taskReminders!=null)taskReminders.start(Duration.ofSeconds(5));
   // Critical imaging findings and their escalation become M37 staff messages, over the alert connection MEDICURIA_M06_ALERTS_*.
   var imagingAlerts=org.medicuria.imaging.ImagingAlertRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),a->()->scoped.open(a),cfg.cell(),cfg.tenant(),clock,warnings);
   if(imagingAlerts!=null)imagingAlerts.start(Duration.ofSeconds(5));
   // An escalation at triage becomes one CRITICAL M37 message to the doctor on duty (copied to hospital management), over the same alert connection.
   var triageEscalations=org.medicuria.triage.TriageEscalationRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),a->scoped.open(a),cfg.cell(),cfg.tenant(),clock,warnings);
   if(triageEscalations!=null)triageEscalations.start(Duration.ofSeconds(5));
   // A serious incident report (the harm levels of the hospital's setting) reaches hospital management, over the same alert connection.
   var incidentAlerts=org.medicuria.incidents.IncidentAlertRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),cfg.cell(),cfg.tenant(),clock,warnings);
   if(incidentAlerts!=null)incidentAlerts.start(Duration.ofSeconds(5));
   // A proposed limit waits for a decision: the reviewer the hospital chose is told, over the same alert connection.
   var policyProposals=org.medicuria.observation.PolicyProposalRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),a->scoped.open(a),cfg.cell(),cfg.tenant(),clock,warnings);
   if(policyProposals!=null)policyProposals.start(Duration.ofSeconds(5));
   // What a nurse reports to the doctor (V1165): sent to M37 over the MEDICURIA_M06_ALERTS_* connection. Without it the reports are kept and stay "not delivered".
   var doctorReports=org.medicuria.nursing.NurseDoctorReportRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),a->()->scoped.open(a),cfg.cell(),cfg.tenant(),clock,warnings);
   if(doctorReports!=null)doctorReports.start(Duration.ofSeconds(5));
   // A dose given on a ward lowers the stock of its department at the stores (operations V1851). Off unless MEDICURIA_M09_STOCK_* is configured: the doses then stay pending.
   var doseStock=org.medicuria.doseadministration.DoseStockRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),cfg.cell(),cfg.tenant(),clock,warnings);
   if(doseStock!=null)doseStock.start(Duration.ofSeconds(5));
   // The pharmacist's question on a prescription reaches the prescriber's messages, over the same alert connection.
   var pharmacyQuestions=org.medicuria.medication.PharmacyQuestionRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),cfg.cell(),cfg.tenant(),clock,warnings);
   if(pharmacyQuestions!=null)pharmacyQuestions.start(Duration.ofSeconds(5));
   var queueCallMessages=org.medicuria.triage.QueueCallRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),cfg.cell(),cfg.tenant(),clock,warnings);
   if(queueCallMessages!=null)queueCallMessages.start(Duration.ofSeconds(5));
   // Emergency arrivals open their consent follow-up at M32, off unless MEDICURIA_M32_FOLLOWUPS_* is set.
   var emergencyConsents=org.medicuria.triage.EmergencyConsentRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),cfg.cell(),cfg.tenant(),clock,warnings);
   if(emergencyConsents!=null)emergencyConsents.start(Duration.ofSeconds(5));
   // A caesarean call opens the theatre request and alerts theatre (V1242), off unless MEDICURIA_M14_REQUESTS_* is set.
   var caesareans=org.medicuria.nursing.CaesareanTheatreRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),a->()->scoped.open(a),new org.medicuria.registration.NewbornPatients(),cfg.cell(),cfg.tenant(),clock,warnings);
   if(caesareans!=null)caesareans.start(Duration.ofSeconds(5));
   // The ward hears that theatre moved or cancelled an operation: read over the same theatre connection, sent over the alert connection.
   org.medicuria.nursing.TheatreChangeRelay.start(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),a->()->scoped.open(a),env.get(org.medicuria.nursing.NursingReminderSweepWorker.FACILITIES),cfg.cell(),cfg.tenant(),clock,warnings);
   // Off unless MEDICURIA_M11_PROGRAMMES_* is configured: verified results then stay pending and nothing reaches the programmes service.
   laboratoryProgrammes=org.medicuria.laboratory.LabProgrammeRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),cfg.cell(),cfg.tenant(),clock,warnings);
   criticalObservations=org.medicuria.observation.CriticalAlertRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),observationAlerts,cfg.cell(),cfg.tenant(),clock,warnings);
   identityProofs=org.medicuria.registration.PatientProofRevocationRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),cfg.cell(),cfg.tenant(),clock,warnings);
   // Off unless MEDICURIA_M01_PROGRAMMES_* is configured: merges and reversals then stay pending and OHN is not told.
   ohnMerges=org.medicuria.registration.PatientOhnMergeRelay.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),cfg.cell(),cfg.tenant(),clock,warnings);
   // The administrator hears of a hand-off that was refused or is late (the same facts stand on the hand-offs list).
   var handOffWatch=org.medicuria.events.HandoffWatch.configured(env,org.medicuria.facility.BedProjectionOutbox.connections(outboxDb),cfg.cell(),cfg.tenant(),clock,handOffLate,warnings);
   if(handOffWatch!=null)handOffWatch.start();
  }else warnings.add("MEDICURIA_OUTBOX_DB is not configured: clinical outbox events stay pending, critical observation alerts stay on the local worklist without an M37 message, and the bed-state projection is not updated.");
  projection.worker(outbox);
  return new Assembly(new ProductionRouter(routes,ROUTE_PROBES),mvc,verifier,List.copyOf(warnings),outbox,laboratoryAlerts,criticalObservations,identityProofs,laboratoryProgrammes,ohnMerges);
 }
 /**
  * Representative request paths handed to the router at start-up: it refuses to be built when two mounted routes claim the same one (dispatch is first-match).
  * A path nobody claims is not an error here; add a path whenever a route is mounted.
  */
 static final List<String> ROUTE_PROBES=List.of(
  "/health/live",
  "/health/ready",
  "/api/v1/security/session",
  "/api/v1/facility/context",
  "/api/v1/patients/00000000-0000-4000-8000-000000000001",
  "/api/v1/security/patient-disclosure",
  "/api/v1/security/encounter-disclosure",
  "/api/v1/clinical/adt/census",
  "/api/v1/clinical/patients/00000000-0000-4000-8000-000000000001/allergies",
  "/api/v1/clinical/allergies/00000000-0000-4000-8000-000000000001",
  "/api/v1/clinical/encounters/worklist",
  "/api/v1/clinical/patients",
  "/api/v1/clinical/patients/00000000-0000-4000-8000-000000000001",
  "/api/v1/clinical/patients/00000000-0000-4000-8000-000000000001/demographics",
  "/api/v1/clinical/patients/merge-requests",
  "/api/v1/clinical/patients/unmerge-requests",
  "/api/v1/clinical/patients/00000000-0000-4000-8000-000000000001/guardian-relationships",
  "/api/v1/clinical/patients/00000000-0000-4000-8000-000000000001/health-id-link",
  "/api/v1/clinical/cross-facility/patient-lookups",
  "/api/v1/clinical/wards",
  "/api/v1/clinical/wards/occupancy",
  "/api/v1/clinical/encounters/00000000-0000-4000-8000-000000000001/bed",
  "/api/v1/clinical/encounters/00000000-0000-4000-8000-000000000001/diagnoses",
  "/api/v1/clinical/encounters/00000000-0000-4000-8000-000000000001/attachments",
  "/api/v1/clinical/practitioners",
  "/api/v1/clinical/practitioners/00000000-0000-4000-8000-000000000001",
  "/api/v1/clinical/signing-attestation",
  "/api/v1/clinical/observation-policies",
  "/api/v1/clinical/observation-quarantine",
  "/api/v1/triage/emergency-intake",
  "/api/v1/triage/acuity-policy",
  "/api/v1/triage/patients/00000000-0000-4000-8000-000000000001/cases/00000000-0000-4000-8000-000000000001/intake",
  "/api/v1/triage/patients/00000000-0000-4000-8000-000000000001/cases/00000000-0000-4000-8000-000000000001/commands",
  "/api/v1/triage/patients/00000000-0000-4000-8000-000000000001/cases/00000000-0000-4000-8000-000000000001",
  "/api/v1/triage/patients/00000000-0000-4000-8000-000000000001/views/FACILITY_QUEUE",
  "/api/v1/triage/patients/00000000-0000-4000-8000-000000000001/queue-annotations",
  "/api/v1/clinical/nursing/tasks",
  "/api/v1/imaging/worklists/requests",
  "/api/v1/medication/worklists/orders",
  "/api/v1/clinical/patients/00000000-0000-4000-8000-000000000001/medication-administration-record",
  "/api/v1/clinical/medication-dose-checks",
  "/api/v1/clinical/medication-administration-policies",
  "/api/v1/clinical/medication-administration-policies/2/approve",
  "/api/v1/clinical/safety-config/SAFETY_INPUT_REGISTRY",
  "/api/v1/clinical/safety-config/SAFETY_INPUT_REGISTRY/2/approve",
  "/api/v1/clinical/lab/worklist",
  "/api/v1/imaging/viewer-gate/x",
  "/api/v1/clinical/patients/00000000-0000-4000-8000-000000000001/encounters/00000000-0000-4000-8000-000000000001/provision",
  "/api/v1/clinical/patients/00000000-0000-4000-8000-000000000001/encounters/00000000-0000-4000-8000-000000000001/commands",
  "/api/v1/clinical/patients/00000000-0000-4000-8000-000000000001/encounters/00000000-0000-4000-8000-000000000001/summary",
  "/api/v1/clinical/notes/awaiting-signature",
  "/api/v1/clinical/nurse-assignments/mine",
  "/api/v1/clinical/wards/00000000-0000-4000-8000-000000000001/nurse-assignments",
  "/api/v1/clinical/patients/search",
  "/api/v1/clinical/patients/attribute-codes",
  "/api/v1/clinical/patients/00000000-0000-4000-8000-000000000001/attributes",
  "/api/v1/clinical/statistics",
  "/api/v1/clinical/statistics/beds/records",
  "/api/v1/triage/consultation-arrivals",
  "/api/v1/triage/consultation-arrivals/self",
  "/api/v1/triage/consultation-points",
  "/api/v1/triage/consultation-queue",
  "/api/v1/triage/consultation-patients/00000000-0000-4000-8000-000000000001",
  "/api/v1/triage/facility-queue",
  "/api/v1/triage/queue-calls/points");
 private static ProductionRouter.Route route(String name,java.util.function.Predicate<URI> owns,HttpHandler handler){return new ProductionRouter.Route(name,owns,handler);}
 private static boolean startsWith(URI u,String prefix){return u.getRawPath()!=null&&u.getRawPath().startsWith(prefix);}

 /** Assembles and starts listening, refusing before the bind if any gate fails. Closing the result stops the web server. */
 public static org.medicuria.boot.ClinicalCoreApplication.Listening start(ProductionConfig cfg,ProductionPorts ports,DataSource clinical,DataSource roster,PinnedJwksVerifier.JwksFetcher jwks,Clock clock){
  return serve(cfg,assembleAndStartWorkers(cfg,ports,clinical,roster,jwks,clock));
 }
 /**
  * Everything start-up does before a port is opened: the assembly, where every refusal comes from, then the hourly key refresh and the relays.
  * Run once per process, whichever web server then serves the router (docs/engineering/clinical-core-spring-boot-migration.md, stage 1).
  */
 public static Assembly assembleAndStartWorkers(ProductionConfig cfg,ProductionPorts ports,DataSource clinical,DataSource roster,PinnedJwksVerifier.JwksFetcher jwks,Clock clock){
  // Before any worker ticks: whether this copy runs the background work, or only the one holding the advisory lock does (several copies behind the edge).
  try{org.medicuria.events.BackgroundWorkGate.configure(System::getenv,clinical::getConnection);}
  catch(IllegalArgumentException e){throw no("background_workers_setting_invalid");}
  Assembly a=assemble(cfg,ports,clinical,roster,jwks,clock);
  for(String w:a.warnings()){System.getLogger("org.medicuria.production").log(System.Logger.Level.WARNING,w);}
  var refresher=Executors.newSingleThreadScheduledExecutor(r->{Thread t=new Thread(r,"jwks-refresh");t.setDaemon(true);return t;});
  refresher.scheduleWithFixedDelay(()->{
   try{a.verifier().refresh();}
   catch(InterruptedException e){Thread.currentThread().interrupt();}
   catch(IOException|RuntimeException e){System.getLogger("org.medicuria.production").log(System.Logger.Level.ERROR,"JWKS refresh failed; the current keyset stays valid only until its window ends");}
  },1,1,TimeUnit.HOURS);
  if(a.outbox()!=null)a.outbox().start(Duration.ofSeconds(5));
  if(a.laboratoryAlerts()!=null)a.laboratoryAlerts().start(Duration.ofSeconds(5));
  if(a.observationAlerts()!=null)a.observationAlerts().start(Duration.ofSeconds(5));
  if(a.identityProofs()!=null)a.identityProofs().start(Duration.ofSeconds(5));
  if(a.ohnMerges()!=null)a.ohnMerges().start(Duration.ofSeconds(5));
  if(a.laboratoryProgrammes()!=null)a.laboratoryProgrammes().start(Duration.ofSeconds(5));
  return a;
 }
 /** Opens the port on Spring Boot: 32 request threads, and requests in flight get 5 seconds to finish when the process is told to stop. */
 static org.medicuria.boot.ClinicalCoreApplication.Listening serve(ProductionConfig cfg,Assembly a){
  return org.medicuria.boot.ClinicalCoreApplication.serve(org.medicuria.boot.ClinicalCoreApplication.class,a.router(),a.mvc(),cfg.bindHost(),cfg.port(),32,5);
 }

 /**
  * Every connection declares the cell and placement epochs this process was started for. The V145 triggers compare them with the locally locked placement in
  * each write transaction. The values come from the process configuration and never from the database, so a process left over from before a switch stays stale.
  */
 static DataSource driverManager(ProductionConfig cfg,ProductionConfig.Database db){
  // Without a login timeout a connection attempt made while the database leader changes can wait for ever.
  DriverManager.setLoginTimeout(10);
  Properties connect=new Properties();
  connect.setProperty("user",db.user());connect.setProperty("password",db.password());
  if(cfg.cellPlacements()!=null)connect.setProperty("options","-c app.m39_cell_id="+cfg.cell()+" -c app.m39_cell_placements="+cfg.cellPlacements());
  // Pooled: the epoch options above are fixed per process, so every pooled connection still carries them.
  return org.medicuria.persistence.PooledDataSource.create("clinical-"+db.user(),db.url(),connect,System.getenv());
 }
 /** A secondary login (roster, outbox, lookup indexer): a small pool of its own, sized by sizeSetting (install setting) or defaultSize. */
 static DataSource driverManager(ProductionConfig cfg,ProductionConfig.Database db,String sizeSetting,int defaultSize){
  DriverManager.setLoginTimeout(10);
  Properties connect=new Properties();
  connect.setProperty("user",db.user());connect.setProperty("password",db.password());
  if(cfg.cellPlacements()!=null)connect.setProperty("options","-c app.m39_cell_id="+cfg.cell()+" -c app.m39_cell_placements="+cfg.cellPlacements());
  return org.medicuria.persistence.PooledDataSource.secondary("clinical-"+db.user(),db.url(),connect,System.getenv(),sizeSetting,defaultSize);
 }

 /**
  * Process entry point. Exits 78 with a stable refusal code unless every gate passes. The web server is Spring Boot; MEDICURIA_CLINICAL_RUNTIME may be
  * unset or spring, and any other value is a refusal.
  */
 public static void main(String[] args)throws Exception{run(System.getenv(org.medicuria.boot.ClinicalCoreApplication.RUNTIME_SETTING));}
 /**
  * The start-up with the runtime setting given ("spring" or null). The assembly and the relays come first, so a refusal exits 78 before any port is
  * opened, and they run once.
  */
 public static void run(String runtime)throws Exception{
  ProductionConfig cfg;Assembly a;
  try{
   if(!org.medicuria.boot.ClinicalCoreApplication.runtimeAccepted(runtime))throw no("clinical_runtime_invalid");
   cfg=ProductionConfig.fromEnvironment(System.getenv());
   a=assembleAndStartWorkers(cfg,ProductionPorts.discover(),driverManager(cfg,cfg.clinicalDb()),driverManager(cfg,cfg.rosterDb(),"MEDICURIA_DB_POOL_SIZE_ROSTER",4),PinnedJwksVerifier.https(SSLContext.getDefault()),Clock.systemUTC());
  }catch(ProductionStartupRefused r){System.err.println("clinical-core refused to start: "+r.code());System.exit(78);return;}
  var host=serve(cfg,a);
  System.err.println("clinical-core listening on "+cfg.bindHost()+":"+host.port()+" (Spring Boot runtime)");
 }
}
