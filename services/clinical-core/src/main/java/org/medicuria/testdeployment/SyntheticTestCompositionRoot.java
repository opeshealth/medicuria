package org.medicuria.testdeployment;

import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpHandler;
import java.io.IOException;
import java.lang.reflect.Proxy;
import java.sql.*;
import java.time.Clock;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import javax.sql.DataSource;
import org.medicuria.facility.*;
import org.medicuria.http.BearerAdmission;
import org.medicuria.http.ClinicalResponse;
import org.medicuria.longitudinal.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * The one assembly of clinical-core, and the start of its TEST-ONLY mode (Issue #338, M04). The hospital mode (org.medicuria.hospital) builds the same
 * modules through {@link #assemble} with its own {@link InstallationProfile}; everything below about the test mode holds for {@link #run} only.
 * It wires {@link LongitudinalHttpHandler}, {@link BedOccupancyHttpHandler} (guarded) and
 * {@link AdtWorkflowHttpHandler} onto the REAL code paths (restricted-role PostgreSQL, FORCE RLS, AES-GCM aggregate, GatedPlacementGuard) with
 * synthetic stand-ins ONLY for the four inputs that production does not yet have: identity verifier, key custody, roster, consent evidence.
 *
 * <p>It is additive and isolated:
 * <ul>
 * <li>nothing outside {@code org.medicuria.testdeployment} and {@code org.medicuria.hospital} references it, and the default Maven build does not even compile this package
 *     (profile {@code synthetic-test-deployment}); the production profile therefore still has no composition root and fails closed;</li>
 * <li>{@link SyntheticDeploymentConfig#fromEnvironment} must succeed first (three switches, synthetic issuer/audience/key ids, synthetic database name);</li>
 * <li>the database login must be NOSUPERUSER and NOBYPASSRLS and the connected database name must contain {@code synthetic} or {@code test};</li>
 * <li>the mode is decided once at start-up and is never read from a request; every response carries {@code X-Medicuria-Synthetic-Data-Only: true};</li>
 * <li>a conspicuous banner is written to stderr and the system logger at start-up.</li>
 * </ul>
 * Safe-to-enable scope is synthetic data in an isolated test deployment only. It makes no production, clinical or security-acceptance claim.
 */
public final class SyntheticTestCompositionRoot {
 private SyntheticTestCompositionRoot(){}
 public static final String HEADER="X-Medicuria-Synthetic-Data-Only";

 public record Assembly(Map<String,HttpHandler> routes,org.medicuria.boot.ClinicalMvc.Ported mvc,List<String> banner,org.medicuria.events.ClinicalOutboxRunner outbox,org.medicuria.events.ClinicalOutboxRunner laboratoryAlerts,org.medicuria.events.ClinicalOutboxRunner laboratoryProgrammes,org.medicuria.events.ClinicalOutboxRunner ohnMerges){}

 /** The start-up warning that this process holds synthetic data only. */
 public static List<String> banner(SyntheticDeploymentConfig cfg){
  List<String> l=new ArrayList<>();
  String bar="!".repeat(96);
  l.add(bar);
  l.add("!!  Medicuria SYNTHETIC-DATA TEST DEPLOYMENT - NOT FOR REAL PATIENTS - NOT A PRODUCTION AUTHENTICATION PATH");
  l.add("!!  Identity = TEST-ONLY issuer pinned by config ("+cfg.issuer()+"); key custody = config-supplied SYNTHETIC key;");
  l.add("!!  roster and consent evidence = SYNTHETIC file. Never point this at real patient data. Discard the database with the test run.");
  if(cfg.bindsBeyondLoopback())l.add("!!  WARNING: listening on a non-loopback interface ("+cfg.bindHost()+"); keep it on an isolated private network.");
  l.add(bar);
  return List.copyOf(l);
 }

 /** Whether an identity of the file is a member of staff. A failed read is thrown. */
 @FunctionalInterface interface StaffLookup { boolean isStaff(UUID actor,UUID facility); }
 /** Hospital mode: the file may name services only. Somebody known to the identity database as staff refuses the start, and so does an answer that fails. */
 static void requireServicesOnly(SyntheticRoster file,StaffLookup staff){
  for(var line:file.listed()){
   boolean person;
   try{person=staff.isStaff(line.actor(),line.facility());}catch(RuntimeException e){throw new SyntheticDeploymentRefused("staff_identity_unavailable");}
   if(person)throw new SyntheticDeploymentRefused("roster_lists_person");
  }
 }
 static void verifyDatabase(DataSource ds,InstallationProfile cfg){
  try(Connection c=ds.getConnection();Statement s=c.createStatement();
      ResultSet r=s.executeQuery("SELECT r.rolsuper,r.rolbypassrls,current_database() FROM pg_roles r WHERE r.rolname=current_user")){
   if(!r.next())throw new SyntheticDeploymentRefused("database_role_unknown");
   if(r.getBoolean(1)||r.getBoolean(2))throw new SyntheticDeploymentRefused("database_role_unrestricted");
   cfg.requireDatabase(r.getString(3).toLowerCase(Locale.ROOT));
  }catch(SQLException e){throw new SyntheticDeploymentRefused("database_unavailable");}
 }

 /** M03 clearance from M19. The synthetic stack also names its generated cell and tenant; without them a routine call stays refused. */
 private static org.medicuria.triage.TriagePaymentClearance clearance(Function<String,String> env,Clock clock){
  String prefix=org.medicuria.triage.TriagePaymentClearance.PREFIX;Map<String,String> m=new HashMap<>();
  for(String k:List.of("ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE","CELL_ID","TENANT_ID")){String v=env.apply(prefix+k);if(v!=null&&!v.isBlank())m.put(prefix+k,v);}
  if(m.isEmpty())return org.medicuria.triage.TriagePaymentClearance.UNCONFIGURED;
  // The facility payment policy is read from the same map; without copying it every routine call was refused as not configured.
  String policy=env.apply(org.medicuria.triage.TriagePaymentClearance.POLICY_SETTING);
  if(policy!=null&&!policy.isBlank())m.put(org.medicuria.triage.TriagePaymentClearance.POLICY_SETTING,policy);
  String silent=env.apply(org.medicuria.triage.TriagePaymentClearance.SILENT_SETTING);
  if(silent!=null&&!silent.isBlank())m.put(org.medicuria.triage.TriagePaymentClearance.SILENT_SETTING,silent);
  try{return org.medicuria.triage.TriagePaymentClearance.configured(m,UUID.fromString(m.get(prefix+"CELL_ID")),UUID.fromString(m.get(prefix+"TENANT_ID")),clock);}
  catch(RuntimeException e){throw new SyntheticDeploymentRefused("m03_clearance_configuration");}
 }
 /** Billing's answer at the last step of a discharge (V1231), asked with the same clearance identity. */
 private static DischargePaymentClearance dischargePayment(Function<String,String> env,Clock clock){
  String prefix=DischargePaymentClearance.PREFIX;
  Map<String,String> m=clearanceSettings(env);
  if(m.isEmpty())return DischargePaymentClearance.UNCONFIGURED;
  try{return DischargePaymentClearance.configured(m,UUID.fromString(m.get(prefix+"CELL_ID")),UUID.fromString(m.get(prefix+"TENANT_ID")),clock);}
  catch(RuntimeException e){throw new SyntheticDeploymentRefused("m04_discharge_payment_configuration");}
 }
 private static Map<String,String> clearanceSettings(Function<String,String> env){
  return prefixed(env,DischargePaymentClearance.PREFIX,"ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE","CELL_ID","TENANT_ID");
 }
 /** Payment before service (V1249), as in production: billing is asked with the same clearance identity. The log says at start whether it answers. */
 private static org.medicuria.workflowrules.ServicePayment.Billing servicePayment(Function<String,String> env,SyntheticRoster roster,Clock clock){
  String prefix=DischargePaymentClearance.PREFIX;
  Map<String,String> m=clearanceSettings(env);
  try{
   UUID cell=uuidOrNull(m.get(prefix+"CELL_ID")),tenant=uuidOrNull(m.get(prefix+"TENANT_ID"));
   var billing=org.medicuria.workflowrules.ServicePayment.configured(m,cell,tenant,clock);
   org.medicuria.workflowrules.ServicePayment.checkAtStart(m,cell,tenant,tenant==null?List.of():roster.facilities(tenant),clock);
   return billing;
  }catch(RuntimeException e){throw new SyntheticDeploymentRefused("service_payment_configuration");}
 }
 /** Builds the handlers. Validates the database role BEFORE anything is mounted. */
 public static Assembly assemble(InstallationProfile cfg,DataSource ds,Clock clock){return assemble(cfg,ds,clock,org.medicuria.production.ConsentEvidencePort.UNCONFIGURED);}
 public static Assembly assemble(InstallationProfile cfg,DataSource ds,Clock clock,org.medicuria.production.ConsentEvidencePort consent){return assemble(cfg,ds,clock,consent,System::getenv);}
 /** {@code env} supplies only the M07-M12 gate flags. It is read by the production gates on every call, so a module is dark unless its flag and written reference are both set. */
 public static Assembly assemble(InstallationProfile cfg,DataSource ds,Clock clock,org.medicuria.production.ConsentEvidencePort consent,Function<String,String> env){
  Objects.requireNonNull(cfg);Objects.requireNonNull(ds);Objects.requireNonNull(clock);Objects.requireNonNull(consent);Objects.requireNonNull(env);
  // FINDING for any real composition root: the audit chain hashes command instants that PostgreSQL stores at microsecond precision, so a
  // nanosecond clock (Linux, JDK 25) breaks the chain on the next load. The server clock MUST be truncated to microseconds.
  clock=Clock.tick(clock,java.time.Duration.ofNanos(1000));
  cfg.requireIssuer();
  verifyDatabase(ds,cfg);
  final DirectoryCache directoryCache=new DirectoryCache();
  // Staff members added on screen (services/identity/db/staff_onboarding_v1.sql) are not in the file: with the four settings their approved jobs are read
  // from the identity database at each request. Without the settings the file stays the only source.
  var listed=withPatientDirectory(cfg.roster(),ds,directoryCache);
  var staffRights=SyntheticStaffRights.configured(env,System.getenv());
  if(cfg.staffFromIdentityOnly()){
   if(staffRights==null)throw new SyntheticDeploymentRefused("staff_identity_missing");
   requireServicesOnly(listed,staffRights::everHeldAJob);
  }
  var roster=staffRights==null?listed:listed.withStaff(staffRights);
  // The key is read once at start and changes only with a restart, so its end never comes first: with 31 days the service refused everybody a month after
  // its last start. Each token keeps its own short life (OidcTemporalFence).
  var verifier=cfg.identityVerifier(clock,clock.instant().plus(java.time.Duration.ofDays(3650)));
  BearerAdmission bearer=SyntheticRoster.admission(verifier,roster,cfg);
  // Hospital setting MEDICURIA_CLINICAL_CONSENT_CHECK, read as in every other image. On: the privacy service is asked under the purpose agreed for
  // patient.demographics, and a refusal or no answer refuses the request.
  final org.medicuria.production.ConsentEvidencePort consentAnswer=consent;
  final var rosterEvidence=roster.evidence(clock);
  org.medicuria.production.ClinicalConsentCheck.Source evidence=org.medicuria.production.ClinicalConsentCheck.on(env)
   ?new org.medicuria.production.ConsentBackedEvidenceSource(org.medicuria.production.ConsentEvidencePort.asking(consentAnswer,"patient.demographics"))
   :rosterEvidence::resolve;
  var keys=cfg.keys();
  var persistence=new LongitudinalJdbcPersistence(ds,keys);
  EncounterAdmissionGateway gateway=new EncounterAdmissionGateway.CaseStateGateway(new PersistenceStateLoader(persistence));
  BedOccupancyHttpHandler.ScopedConnections scoped=a->()->{
   Connection c=ds.getConnection();
   try{c.setAutoCommit(false);ScopedDbTransaction.bind(c,a);return c;}catch(SQLException|RuntimeException e){try{c.close();}catch(SQLException ignored){}throw e;}
  };
  GatedPlacementGuard.PatientGate patients=(a,p)->new org.medicuria.registration.PatientExistence(()->scoped.forActor(a).open()).requireActive(a,p);
  // New visits also need a living patient; late entries, outcomes and bed work keep the gate above.
  GatedPlacementGuard.PatientGate livingPatients=(a,p)->new org.medicuria.registration.PatientExistence(()->scoped.forActor(a).open()).requireLiving(a,p);
  Map<String,HttpHandler> routes=new LinkedHashMap<>();
  if(cfg.testSupportRoutes())routes.put("/api/v1/clinical/synthetic",new SyntheticSupportHandler(bearer,evidence,new LongitudinalJdbcProvisioning(ds,keys),livingPatients,clock));
  var dischargePayment=dischargePayment(env,clock);
  var servicePayment=servicePayment(env,listed,clock);
  var adtHandler=new AdtWorkflowHttpHandler(bearer,scoped,clock,gateway,patients).withDischargePayment(dischargePayment);
  var wardListSettings=new org.medicuria.wardlist.WardListSettingsHttpHandler(bearer,scoped,clock);
  // The ward-list paths under /api/v1/clinical/adt and the death confirmations are served by Spring MVC (ADR-clinical-core-spring-mvc-2026-12-19).
  routes.put("/api/v1/clinical/adt",adtHandler);
  var deathConfirmations=new org.medicuria.facility.DeathConfirmationHttpHandler(bearer,scoped,clock,gateway,patients);
  // Hospital statistician: read-only facility aggregates on the same scoped connections; needs the capability statistics:read.
  routes.put(org.medicuria.statistics.StatisticsHttpHandler.PATH,new org.medicuria.statistics.StatisticsHttpHandler(bearer,scoped,clock,org.medicuria.statistics.StatisticsAreas.all()));
  // M01 registry shares the /patients prefix with the longitudinal handler; dispatch on the handler's own route test, as ProductionRouter does.
  // M05 note signing as production wires it: the registry gate (professional_authority_grants, filled through the authority-grants API by the credential
  // personas) plus the accepted privilege codes per operation from MEDICURIA_NOTE_SIGNING_CODES. Without that setting every signature is refused, as in production.
  Map<String,Set<String>> noteSigningCodes=org.medicuria.production.ProductionConfig.parseNoteSigningCodes(optionalSetting(env,"MEDICURIA_NOTE_SIGNING_CODES"));
  NoteSigningPolicy signing=noteSigningCodes.isEmpty()?NoteSigningPolicy.denyAll():new NoteSigningPolicy(ProfessionalAuthorityJdbc.scopedRegistryGate(ds),noteSigningCodes);
  // M06 observation governance, as ProductionCompositionRoot wires it: the hospital's active critical limits are read at every capture, a breach is recorded
  // with its alert in the transaction of the measurement, and CriticalAlertRelay (below) hands the alert to M37. With no limit entered nothing is evaluated.
  final Clock observationClock=clock;
  final UUID observationCell=uuidOrNull(env.apply("MEDICURIA_TEST_CELL_ID")),observationTenant=uuidOrNull(env.apply("MEDICURIA_TEST_TENANT_ID"));
  List<String> observationWarnings=new ArrayList<>();
  var quarantineSeal=new org.medicuria.production.ProductionCompositionRoot.QuarantineSeal(keys);
  Function<TrustedAccessContext,org.medicuria.observation.ObservationGovernanceJdbc> observationStore=
    a->new org.medicuria.observation.ObservationGovernanceJdbc(scoped.forActor(a),quarantineSeal::seal,quarantineSeal::open);
  // The reader of the rules in force holds only the permission to read them.
  final UUID policyReader=UUID.nameUUIDFromBytes("medicuria.system.observation-policy-reader".getBytes(java.nio.charset.StandardCharsets.UTF_8));
  org.medicuria.observation.ObservationPorts.PolicySource observationPolicies=org.medicuria.observation.ObservationPorts.PolicySource.of((t,f)->
    observationStore.apply(new TrustedAccessContext(t,f,policyReader,Set.of("observation:policy_read"),Set.of())));
  org.medicuria.observation.ObservationPorts.DeviceVerificationSource deviceRule=(t,f)->
    observationStore.apply(new TrustedAccessContext(t,f,policyReader,Set.of("observation:policy_read"),Set.of())).deviceVerificationRequired();
  var observationSources=org.medicuria.observation.ObservationSources.configured(
    observationSourceSettings(env,observationCell!=null&&observationTenant!=null,observationWarnings),observationCell,observationTenant,observationClock,observationWarnings);
  org.medicuria.observation.ObservationPorts.QuarantineSink quarantineSink=(actor,request)->observationStore.apply(actor).quarantine(actor,request);
  Function<TrustedAccessContext,org.medicuria.observation.ObservationAlertJdbc> observationAlerts=a->new org.medicuria.observation.ObservationAlertJdbc(scoped.forActor(a));
  var chart=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(ds,keys),
    new org.medicuria.observation.ObservationAdmissionGuard(observationSources.terminology(),observationPolicies,observationSources.devices(),deviceRule),
    quarantineSink,org.medicuria.observation.ObservationAlertJdbc::record,signing)
    .workflowRules(org.medicuria.workflowrules.WorkflowRules.reader(scoped)).readAudit(org.medicuria.persistence.RecordReadAudit::writeForChart)
    .openLabour(org.medicuria.nursing.api.PregnancyReads::inLabour);
  // Portal CARE_TEAM_READ (V1140), as in production: opening the chart while the patient withdrew the choice is flagged and recorded, never refused.
  var portalChoices=new org.medicuria.consent.PortalCareTeamChoices(a->scoped.forActor(a).open());
  HttpHandler longitudinal=new LongitudinalHttpHandler(bearer,evidence,chart,clock).portalChoices(portalChoices);
  var portalConsentEvents=new org.medicuria.consent.PortalConsentEventsHttpHandler(bearer,portalChoices,clock);
  // M01 identifier store (TEST-ONLY keys): the synthetic data key seals the envelopes and an HMAC key derived from it makes the identifier tokens, so a clerk's
  // MRN check and the attribute screens answer here as in production instead of identifier_check_unavailable. Searches per minute: m01.registration.patientSearchesPerMinute.
  final byte[] lookupKey=syntheticLookupKey(cfg.fingerprintKey());
  final org.medicuria.registration.PatientAttributeKeys attributeKeys=new org.medicuria.registration.PatientAttributeKeys(){
   @Override public org.medicuria.longitudinal.LongitudinalEnvelopeCrypto.KeyResolver envelope(){return keys;}
   @Override public byte[] hmacKey(){return lookupKey.clone();}};
  java.util.function.Function<TrustedAccessContext,org.medicuria.registration.PatientAttributeService> identifierStore=a->new org.medicuria.registration.PatientAttributeService(()->scoped.forActor(a).open(),attributeKeys);
  // Name search index: written only under the separate indexing role (R030). Without that role's password nothing is indexed.
  var indexRunners=lookupIndexRunners(cfg,env,lookupKey);
  var autoIndex=indexRunners==null?null:new org.medicuria.registration.PatientLookupAutoIndex(indexRunners);
  if(autoIndex==null)System.out.println("The password of the lookup indexer (LOOKUP_INDEXER_DB_PASSWORD) is not configured: patients are not indexed for name search.");
  var patientAttributes=new org.medicuria.registration.PatientAttributeHttpHandler(bearer,identifierStore,indexRunners,clock).autoIndexing(autoIndex);
  var registry=new org.medicuria.registration.PatientRegistryHttpHandler(bearer,a->()->scoped.forActor(a).open(),roster,clock,cfg.fingerprintKey(),org.medicuria.registration.IdentityProofSigner.fromEnvironment(env::apply),org.medicuria.registration.PatientIdentityProofService.attributes(identifierStore),(a,p,t)->identifierStore.apply(a).identityDocuments(a,p,t)).autoIndexing(autoIndex);
  var provisioning=new EncounterProvisioningHttpHandler(bearer,evidence,new LongitudinalJdbcProvisioning(ds,keys),livingPatients,clock);
  // M07-M12 are the production handlers behind the production gates, wired as ProductionCompositionRoot wires them (M11 is not mounted there yet).
  // Governed inputs come from the same settings as production; a connection without its settings keeps the refusing stand-in. The PACS viewer and the scanner worklist refuse until the hospital has an approved PACS connection.
  final Clock moduleClock=clock;
  var medicationGate=new org.medicuria.safety.ModuleGate("M08",env::apply);
  // Service-to-service reads are wired as ProductionCompositionRoot wires them, from the same MEDICURIA_* settings. Each stays on its refusing stand-in
  // unless its complete configuration is present, so a stack without the settings behaves exactly as before.
  final UUID peerCell=uuidOrNull(env.apply("MEDICURIA_TEST_CELL_ID")),peerTenant=uuidOrNull(env.apply("MEDICURIA_TEST_TENANT_ID"));
  final boolean peers=peerCell!=null&&peerTenant!=null;
  Optional<org.medicuria.medication.M30Content> medicationContent=peers
    ?org.medicuria.medication.M30Content.configured(prefixed(env,org.medicuria.medication.M30Content.PREFIX,"ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE","PACKAGE_KEY"),peerCell,peerTenant,moduleClock)
    :Optional.empty();
  var medicationServices=medicationContent.map(org.medicuria.medication.M30MedicationContent::new).map(m->org.medicuria.medication.MedicationHttpHandler.over(medicationGate,m,m,new org.medicuria.production.PrescribingPatientState())).orElseGet(()->org.medicuria.medication.MedicationHttpHandler.refusing(medicationGate));
  // The end of a stay ends its medicines and closes the visit in the same transaction.
  var stayEnding=org.medicuria.facility.api.StayEnding.of(new org.medicuria.medication.MedicationStayEnding(a->()->scoped.forActor(a).open(),medicationServices),new org.medicuria.longitudinal.StayVisits(persistence));
  adtHandler.withStayEnding(stayEnding).withOpenLabour(org.medicuria.nursing.api.PregnancyReads::inLabour);deathConfirmations.withStayEnding(stayEnding);
  // The records office records deaths too: the medicines stop there as on the ward.
  registry.recordedDeaths(new org.medicuria.registration.api.RecordedDeaths(){
   @Override public void stopOrders(java.sql.Connection c,org.medicuria.security.TrustedAccessContext a,java.util.UUID command,java.util.UUID patient,java.time.Instant now)throws java.sql.SQLException{stayEnding.stopMedicines(c,a,command,patient,null,true,now);}
   @Override public void committed(org.medicuria.security.TrustedAccessContext a,java.util.UUID patient){stayEnding.afterCommit(a,patient);}
  });
  var medication=new org.medicuria.medication.MedicationHttpHandler(bearer,a->()->scoped.forActor(a).open(),medicationServices,medicationGate,moduleClock).withServicePayment(servicePayment);
  // As in ProductionCompositionRoot: M08 assesses the prescriptions in force again right after an allergy change or a recorded dose.
  var allergies=new org.medicuria.allergy.AllergyHttpHandler(bearer,a->()->scoped.forActor(a).open(),moduleClock,new org.medicuria.safety.ModuleGate("M07",env::apply),
    (a,command,patient,now)->medicationServices.orders(()->scoped.forActor(a).open()).recheckOthers(a,command,patient,null,now));
  // As in ProductionCompositionRoot: a merge, its reversal, or an allergy given to the other patient changes the allergies of the record in use.
  registry.mergedRecords(new org.medicuria.registration.api.MergedRecords(){
   @Override public void changed(java.sql.Connection c,org.medicuria.security.TrustedAccessContext a,java.util.UUID command,java.util.UUID patient,java.util.UUID other,java.time.Instant now) throws java.sql.SQLException {
    new org.medicuria.allergy.AllergyJdbc(()->scoped.forActor(a).open(),new org.medicuria.safety.ModuleGate("M07",env::apply)).recordsChanged(c,a,command,patient,other,now);
   }
   @Override public void committed(org.medicuria.security.TrustedAccessContext a,java.util.UUID command,java.util.UUID patient,java.time.Instant now){
    medicationServices.orders(()->scoped.forActor(a).open()).recheckOthers(a,command,patient,null,now);
   }
  });
  var doseOrders=new org.medicuria.doseadministration.MedicationDoseOrderAdapter(medicationGate);
  var doses=new org.medicuria.doseadministration.DoseAdministrationHttpHandler(bearer,a->()->scoped.forActor(a).open(),moduleClock,new org.medicuria.safety.ModuleGate("M09",env::apply),
    peers?org.medicuria.doseadministration.DoseAdministrationPorts.configured(doseOrders,medicationContent,prefixed(env,"MEDICURIA_M09_DEVICES_","ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE","PRODUCT_OBSERVATION_CODE","MAX_SCAN_AGE_SECONDS"),peerCell,peerTenant,moduleClock).withWitnessPin(prefixed(env,"MEDICURIA_M09_WITNESS_","PROOF_KEY_FILE"))
      :org.medicuria.doseadministration.DoseAdministrationPorts.ordersOnly(doseOrders),
    (a,command,patient,now)->medicationServices.orders(()->scoped.forActor(a).open()).recheckOthers(a,command,patient,null,now));
  // M10 reads the published M24 roster as a service principal; without MEDICURIA_M10_ROSTER_* every shift-bound command answers shift_authority_unavailable.
  org.medicuria.nursing.NursingHttpHandler.ScopedShifts nursingShifts=peers
    ?org.medicuria.nursing.M24PublishedRoster.configured(prefixed(env,"MEDICURIA_M10_ROSTER_","ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR"),peerCell,peerTenant,moduleClock)
    :caller->org.medicuria.nursing.ShiftAuthority.UNAVAILABLE;
  // The same settings say who leads a department; without them directing department tasks answers department_leads_unavailable.
  var departmentLeads=peers?org.medicuria.nursing.DepartmentLeads.configured(prefixed(env,"MEDICURIA_M10_ROSTER_","ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR"),peerCell,peerTenant,moduleClock):org.medicuria.nursing.DepartmentLeads.UNAVAILABLE;
  var nursing=new org.medicuria.nursing.NursingHttpHandler(bearer,a->()->scoped.forActor(a).open(),nursingShifts,departmentLeads,new org.medicuria.nursing.NursingModuleGate(env::apply),moduleClock);
  var incidents=new org.medicuria.incidents.IncidentHttpHandler(bearer,a->()->scoped.forActor(a).open(),new org.medicuria.nursing.NursingModuleGate(env::apply),moduleClock);
  var maternity=new org.medicuria.nursing.MaternityHttpHandler(bearer,a->()->scoped.forActor(a).open(),new org.medicuria.nursing.NursingModuleGate(env::apply),moduleClock,new org.medicuria.registration.NewbornPatients(),directoryCache::invalidate).withServicePayment(servicePayment)
    // MA7: a woman admitted in labour gets her visit and her bed in the transaction of the labour.
    .withLabourAdmission(new org.medicuria.longitudinal.LabourVisits(persistence,new LongitudinalJdbcProvisioning(ds,keys),ConsultationVisitOpener.reuseWindow(optionalSetting(env,"MEDICURIA_CONSULTATION_VISIT_REUSE_HOURS"))),
      new org.medicuria.facility.LabourBedPlacement(new GatedPlacementGuard(gateway,clock,patients)));
  var laboratory=new org.medicuria.laboratory.LabHttpHandler(bearer,a->()->scoped.forActor(a).open(),moduleClock,new org.medicuria.laboratory.LabModuleGate(env::apply));
  // M11 overdue critical-result escalation on a schedule, when MEDICURIA_M11_CRITICAL_SWEEP_ACTOR_ID and _FACILITIES are set (synthetic tenant only).
  if(peerTenant!=null){
   var sweepWarnings=new java.util.ArrayList<String>();
   // The facilities are made at set-up, so compose.yaml cannot name them: when the list is left empty, every facility of the staff file is swept.
   java.util.function.Function<String,String> sweepEnv=key->{String v=env.apply(key);
    return org.medicuria.laboratory.LabCriticalSweepWorker.FACILITIES.equals(key)&&(v==null||v.isBlank())?String.join(",",listed.facilities(peerTenant)):v;};
   var labSweep=org.medicuria.laboratory.LabCriticalSweepWorker.configured(sweepEnv,peerTenant,a->()->scoped.forActor(a).open(),new org.medicuria.laboratory.LabModuleGate(env::apply),moduleClock,sweepWarnings);
   for(String w:sweepWarnings)System.getLogger("org.medicuria.testdeployment").log(System.Logger.Level.WARNING,w);
   // As in production: the same rounds copy the picked validating jobs to the identity database.
   if(labSweep!=null&&staffRights!=null)labSweep.alsoEachRound(a->staffRights.noteValidatorJobs(a.facilityId(),org.medicuria.laboratory.LabSettingsService.validatorJobsInForce(new org.medicuria.laboratory.LabKernel(()->scoped.forActor(a).open(),new org.medicuria.laboratory.LabModuleGate(env::apply)))));
   if(labSweep!=null)labSweep.start(org.medicuria.laboratory.LabCriticalSweepWorker.period(sweepEnv));
   // M10 task reminders on a schedule, when MEDICURIA_M10_REMINDER_SWEEP_ACTOR_ID, _FACILITIES and _SECONDS are set (V613).
   // An empty facility list means every facility of the staff file, as for the laboratory sweep.
   java.util.function.Function<String,String> reminderEnv=key->{String v=env.apply(key);
    return org.medicuria.nursing.NursingReminderSweepWorker.FACILITIES.equals(key)&&(v==null||v.isBlank())?String.join(",",listed.facilities(peerTenant)):v;};
   var reminderWarnings=new java.util.ArrayList<String>();
   var reminderSweep=org.medicuria.nursing.NursingReminderSweepWorker.configured(reminderEnv,peerTenant,a->()->scoped.forActor(a).open(),nursingShifts,new org.medicuria.nursing.NursingModuleGate(env::apply),moduleClock,reminderWarnings);
   for(String w:reminderWarnings)System.getLogger("org.medicuria.testdeployment").log(System.Logger.Level.WARNING,w);
   if(reminderSweep!=null)reminderSweep.start(org.medicuria.nursing.NursingReminderSweepWorker.period(reminderEnv));
  }
  var imagingGate=org.medicuria.imaging.ImagingModuleGate.fromEnvironment(env::apply);
  // M12 appointment reader (MEDICURIA_M12_SCHEDULING_*): the refusing reader unless the complete configuration is present.
  org.medicuria.imaging.ImagingPorts.SchedulingReadContract imagingAppointments=peers
    ?org.medicuria.imaging.M02AppointmentReader.configured(env,peerCell,peerTenant,moduleClock)
    :new org.medicuria.imaging.ImagingPorts.RefusingSchedulingReadContract();
  // The PACS viewer and the scanner worklist of the hospital, as in production: the connection approved on screen (V190), else the MEDICURIA_M12_* settings;
  // without either both refuse.
  var imagingFacility=peerTenant==null?null:new org.medicuria.imaging.ImagingFacilityConnections(env,a->()->scoped.forActor(a).open(),peerTenant,moduleClock);
  org.medicuria.imaging.ImagingPorts.PacsViewerPort imagingViewer=imagingFacility==null?new org.medicuria.imaging.ImagingPorts.RefusingPacsViewerPort():imagingFacility;
  org.medicuria.imaging.ImagingPorts.ModalityWorklistPort imagingWorklist=imagingFacility==null?new org.medicuria.imaging.ImagingPorts.RefusingModalityWorklistPort():imagingFacility.worklist();
  var imaging=new org.medicuria.imaging.ImagingHttpHandler(bearer,a->()->scoped.forActor(a).open(),
    connections->new org.medicuria.imaging.ImagingJdbc(connections,imagingGate,imagingAppointments,imagingViewer,imagingWorklist).withServicePayment(servicePayment),imagingGate,moduleClock);
  // M12 overdue critical findings every minute, with the identity and the facility rule of the laboratory sweep above.
  if(peerTenant!=null){
   var escalationWarnings=new java.util.ArrayList<String>();
   var imagingEscalation=org.medicuria.imaging.ImagingEscalationWorker.configured(key->{String v=env.apply(key);
     return org.medicuria.laboratory.LabCriticalSweepWorker.FACILITIES.equals(key)&&(v==null||v.isBlank())?String.join(",",listed.facilities(peerTenant)):v;},peerTenant,imagingGate,
     a->{var sweep=new org.medicuria.imaging.ImagingJdbc(()->scoped.forActor(a).open(),imagingGate,imagingAppointments,imagingViewer,imagingWorklist);
      sweep.escalateOverdue(a,moduleClock.instant());sweep.tellUnreported(a,moduleClock.instant());},escalationWarnings);
   for(String w:escalationWarnings)System.getLogger("org.medicuria.testdeployment").log(System.Logger.Level.WARNING,w);
   if(imagingEscalation!=null)imagingEscalation.start();
   // Scanner worklist entries the server did not confirm are sent again, as in production; off unless MEDICURIA_M12_WORKLIST_WORKER_* is set.
   var worklistWarnings=new java.util.ArrayList<String>();
   var worklistWorker=org.medicuria.imaging.ImagingWorklistWorker.configured(env,peerTenant,
     a->new org.medicuria.imaging.ImagingJdbc(()->scoped.forActor(a).open(),imagingGate,imagingAppointments,imagingViewer,imagingWorklist).syncModalityWorklist(a),worklistWarnings);
   for(String w:worklistWarnings)System.getLogger("org.medicuria.testdeployment").log(System.Logger.Level.WARNING,w);
   if(worklistWorker!=null){
    String seconds=env.apply("MEDICURIA_M12_WORKLIST_WORKER_SECONDS");
    worklistWorker.start(java.time.Duration.ofSeconds(seconds!=null&&seconds.matches("[0-9]{1,4}")?Integer.parseInt(seconds):60));
   }
   // The check in front of the study viewer; it answers 503 until the launch settings are complete.
   routes.put("/api/v1/imaging/viewer-gate/",org.medicuria.imaging.ImagingViewerGate.configured(env,a->()->scoped.forActor(a).open(),imagingGate,peerTenant,moduleClock));
  }
  routes.put("/api/v1/clinical/nursing/",nursing);
  routes.put("/api/v1/clinical/lab/",laboratory);
  routes.put("/api/v1/medication/",medication);
  routes.put("/api/v1/imaging/",imaging);
  // Specified-but-unbuilt M01 identity extensions answer 501 as their contract says, as in production.
  var identityExtensions=new org.medicuria.registration.IdentityExtensionStubHttpHandler(bearer,clock);
  routes.put("/api/v1/clinical/cross-facility/",identityExtensions);
  routes.put("/api/v1/clinical/patients",x->{String p=x.getRequestURI().getRawPath();if(org.medicuria.registration.IdentityExtensionStubHttpHandler.handles(p))identityExtensions.handle(x);else if(org.medicuria.allergy.AllergyHttpHandler.handles(p))allergies.handle(x);else if(org.medicuria.doseadministration.DoseAdministrationHttpHandler.handles(p))doses.handle(x);else if(EncounterProvisioningHttpHandler.handles(p))provisioning.handle(x);else if(org.medicuria.registration.PatientAttributeHttpHandler.handles(p))patientAttributes.handle(x);else if(org.medicuria.registration.PatientRegistryHttpHandler.handles(p))registerAndRefresh(x,registry,directoryCache);else longitudinal.handle(x);});
  // The staff read boundary and M03 run on the production handlers. Disclosure is decided by the M32 port only.
  var staffCell=new org.medicuria.production.StaffCellHttpHandler(bearer,ds,consent,clock);
  routes.put("/api/v1/security",staffCell);routes.put("/api/v1/facility",staffCell);routes.put("/api/v1/patients",staffCell);
  var triagePort=new org.medicuria.triage.TriageJdbcPersistence(ds,keys);
  org.medicuria.registration.PatientExistenceAccess.ScopedConnections existenceScope=a->scoped.forActor(a).open();
  var triageGate=new org.medicuria.triage.TriagePatientGate(actor->org.medicuria.registration.PatientExistenceAccess.forCaller(existenceScope,actor));
  var coordinator=new org.medicuria.triage.TriageCommandCoordinator(triagePort,triageGate);
  var emergency=new org.medicuria.triage.EmergencyIntakeHttpHandler(bearer,new org.medicuria.triage.EmergencyIntakeService(triagePort,coordinator,cfg.fingerprintKey()),roster,clock).withEvidence(evidence::resolve);
  // M03 queue, intake, assessment and handover: the production triage handlers, dispatched as ProductionRouter dispatches them.
  var acuity=new org.medicuria.triage.TriageAcuityPolicyJdbc(a->()->scoped.forActor(a).open());
  var reader=new org.medicuria.triage.TriageAuthenticatedReadGateway(triagePort);
  var clearance=clearance(env,clock);
  org.medicuria.triage.TriageCommandHttpHandler.ClinicalEvidenceSource triageEvidence=evidence;
  var eligibility=new org.medicuria.triage.ConsultationEligibility(a->()->scoped.forActor(a).open(),triagePort,
    (t,f,p)->triagePort.caseIdsByPatient(t,f,List.of(p),50,true).getOrDefault(p,List.of()),clearance,acuity,clock,
    org.medicuria.triage.ConsultationEligibility.holdPeriod(optionalSetting(env,"MEDICURIA_CONSULTATION_HOLD_EXPIRY_HOURS")));
  // The hospital's workflow rules (V504), as in production.
  var workflowRules=org.medicuria.workflowrules.WorkflowRules.reader(scoped);
  eligibility.workflowRules(workflowRules);
  var triageCommands=new org.medicuria.triage.TriageCommandHttpHandler(bearer,triageEvidence,new org.medicuria.triage.TriageAuthenticatedCommandGateway(coordinator,acuity,eligibility.atTriage())
    .workflowRules(workflowRules)
    // The hospital's second-clinician setting for the triage priority (V503, off by default), as in production.
    .prioritySecondCheck(a->{try(var c=scoped.forActor(a).open()){return org.medicuria.orderflow.OrderFlowSettings.current(c).triageSecondCheck();}})
    .followedBy((a,c,destination,at)->eligibility.store(a).followTriage(a,c,destination,at))
    .onTriageSigned((a,c,at)->eligibility.releaseAfterTriageSigned(a,c))
    // First delivery: a signature that names a consultation point sends the patient there (the request is written in the signature's own
    // transaction), and the answer says where the patient is.
    .sendingSignedTo(eligibility)
    .alertingEscalations(org.medicuria.triage.TriageEscalationRelay::raise)
    .remindingReassessment(org.medicuria.triage.TriageEscalationRelay::remind)
    // V1237: a signed reading beyond the hospital's own critical limit for the patient's age tells the doctor on duty.
    .alertingCritical((a,patient,at)->{try(var c=scoped.forActor(a).open()){return org.medicuria.observation.api.CriticalLimits.of(c,patient,java.time.LocalDate.ofInstant(at,java.time.ZoneOffset.UTC));}})
    .announcedBy((a,command,triageCase,patient,outcome,at)->new org.medicuria.triage.QueueCalls(()->scoped.forActor(a).open()).triage(a,command,triageCase,patient,outcome,at)),clock)
    .reportingHandoff((a,patient,caseId)->{var h=eligibility.handoff(a,patient,caseId);return new org.medicuria.triage.TriageCommandHttpHandler.Handoff(h.outcome(),h.pointId(),h.waitingReason());});
  wardListSettings.visitDoctor(new org.medicuria.longitudinal.VisitDoctorChange(chart,evidence::resolve));
  // First delivery: starting a consultation opens the visit it is written in (the ticket's, the patient's open one, or a new one).
  var consultationVisits=new ConsultationVisitOpener(new LongitudinalJdbcProvisioning(ds,keys),chart,
    evidence::resolve,livingPatients,a->()->scoped.forActor(a).open(),ConsultationVisitOpener.reuseWindow(optionalSetting(env,"MEDICURIA_CONSULTATION_VISIT_REUSE_HOURS")));
  var consultationHandler=new org.medicuria.triage.ConsultationHttpHandler(bearer,eligibility::store,evidence,triageGate,acuity,clock).reading(triagePort)
    .opening(new org.medicuria.triage.ConsultationHttpHandler.EncounterOpener(){
     @Override public UUID open(TrustedAccessContext a,org.medicuria.triage.ConsultationJdbc.Entry ticket,java.time.Instant at){return open(a,ticket,java.util.Set.of(),at);}
     @Override public UUID open(TrustedAccessContext a,org.medicuria.triage.ConsultationJdbc.Entry ticket,java.util.Set<UUID> finished,java.time.Instant at){return consultationVisits.open(a,ticket.entryId(),ticket.patient(),ticket.encounterId(),finished,at);}
     @Override public void finished(TrustedAccessContext a,org.medicuria.triage.ConsultationJdbc.Entry ticket,java.time.Instant at){consultationVisits.close(a,ticket.patient(),ticket.encounterId(),at);}
     @Override public void takenOver(TrustedAccessContext a,org.medicuria.triage.ConsultationJdbc.Entry ticket,java.util.UUID firstDoctor,java.time.Instant at){consultationVisits.takeOver(a,ticket.patient(),ticket.encounterId(),firstDoctor,at);}
    });
  var queueCalls=new org.medicuria.triage.QueueCallHttpHandler(bearer,a->new org.medicuria.triage.QueueCalls(()->scoped.forActor(a).open()),evidence::resolve,clock);
  var arrivalWarnings=new ArrayList<String>();
  // The hospital's time zone decides which day it is (queue numbers, ages), exactly as in production. An unknown zone refuses the start and says which setting.
  org.medicuria.facility.FacilityZone facilityZone;
  try{facilityZone=org.medicuria.facility.FacilityZone.configured(env,peerCell,peerTenant,clock,arrivalWarnings);}
  catch(IllegalArgumentException invalid){System.err.println(invalid.getMessage());throw new SyntheticDeploymentRefused("facility_time_zone");}
  // My workday at reception (V1156): the day plan's "Mark done" belongs to the hospital's calendar day, as in production.
  registry.hospitalDay(facilityZone::today);
  registry.emergencyArrivals(org.medicuria.triage.api.EmergencyArrivalReads::firstRegistered);
  deathConfirmations.inZone(facilityZone); // a year of the deaths register is a year of the hospital
  // The waiting-room display counts its earlier numbers from midnight in the hospital's zone, as in production.
  queueCalls.inZone(facilityZone::of);
  // "Not in the future" for a birth date, an allergy or a diagnosis means the day in the hospital, not the UTC day.
  org.medicuria.safety.HospitalDay.in(facilityZone::of);
  // Phones of the recent list, of the change history and of the possible duplicates, as in production.
  registry.recentPhones((a,ids,t)->identifierStore.apply(a).primaryPhones(a,ids,t)).patientPhones(identifierStore);
  var arrivalsHandler=new org.medicuria.triage.ConsultationArrivalHttpHandler(bearer,a->()->scoped.forActor(a).open(),eligibility::store,evidence::resolve,triageGate,
    org.medicuria.triage.ConsultationArrivalHttpHandler.selfIdentity(env,null,arrivalWarnings),facilityZone,clock)
    // Charge point RECEPTION: the same M19 clearance reader, asked by arrival id, keeps an identified arrival "At cashier" until its fee clears.
    .withPaymentClearance(eligibility.atReception())
    // Cancelling an arrival closes the triage case opened from it.
    .closingTriage(triagePort)
    // Charge point TRIAGE, as in production: the triage desk's own answer.
    .withTriageHold(eligibility::heldAtTriage)
    // V1157, as in production: appointments marked Arrived, read through the M02 API, and the floor names of the patient phone.
    .withAppointments(org.medicuria.triage.AppointmentReads.configured(prefixed(env,org.medicuria.triage.AppointmentReads.PREFIX,"ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR"),peerCell,peerTenant,clock))
    // As in production: the registered phone of someone who came for an appointment, only for a caller who may read it.
    .withRegisteredPhones(org.medicuria.registration.api.PatientPhoneReads.over(identifierStore))
    .withReceptionSettings(a->org.medicuria.registration.ReceptionSettings.read(()->scoped.forActor(a).open(),a));
  // V1157, as in production: staff on duty today for the doctor and nurse lists of a check-in point.
  consultationHandler.withDutyRoster(org.medicuria.triage.PointDutyRoster.configured(prefixed(env,org.medicuria.triage.PointDutyRoster.PREFIX,"ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR"),peerCell,peerTenant,facilityZone::of,clock),
    a->new org.medicuria.triage.ConsultationArrivals(()->scoped.forActor(a).open()).settings().staffOnDutyOnly());
  // Reception's "Today's queue" (drawing 4): front-desk fields only, behind consultation:arrival, through the same queue store.
  var receptionQueue=new org.medicuria.triage.ReceptionQueueHttpHandler(bearer,a->new org.medicuria.triage.ConsultationArrivals(()->scoped.forActor(a).open()),a->new org.medicuria.triage.QueueCalls(()->scoped.forActor(a).open()),eligibility::store,facilityZone::today,clock);
  // Owner flow 2026-12-09, step 5: age, sex and time waited on the doctor's queue; the whole registered patient for the doctor (audited).
  java.util.function.Function<TrustedAccessContext,org.medicuria.triage.ConsultationPatientFacts> patientFacts=a->new org.medicuria.triage.ConsultationPatientFacts(()->scoped.forActor(a).open(),facilityZone.of(a));
  consultationHandler.withPatientFacts(patientFacts);
  // As in production: laboratory days are hospital days, and its lists carry age and sex.
  // Jobs picked for validating must be held by somebody: answered where staff added on screen are read, otherwise the page warns.
  if(staffRights!=null)laboratory.withJobHolders((a,jobs)->staffRights.anyoneHolds(a.facilityId(),jobs));
  laboratory.inZone(facilityZone::of).withServicePayment(servicePayment).withPatientFacts((a,ids,at)->{
   var out=new java.util.HashMap<java.util.UUID,java.util.Map<String,Object>>();
   patientFacts.apply(a).basics(ids,at).forEach((id,b)->{var m=new java.util.HashMap<String,Object>();m.put("administrativeSex",b.administrativeSex());m.put("ageYears",b.ageYears());m.put("ageEstimated",b.ageEstimated());out.put(id,m);});
   return out;});
  // V531 emergency resuscitation record (drawn 10-emergency "Resuscitation"), same handler as production.
  var resuscitations=new org.medicuria.triage.ResuscitationHttpHandler(bearer,a->new org.medicuria.triage.Resuscitations(()->scoped.forActor(a).open()),triageEvidence,
    (t,f,p)->triagePort.caseIdsByPatient(t,f,List.of(p),50,true).getOrDefault(p,List.of()),facilityZone::of,clock);
  // V640 emergency shift handover, same handler as production.
  var shiftHandovers=new org.medicuria.triage.ShiftHandoverHttpHandler(bearer,a->new org.medicuria.triage.ShiftHandovers(()->scoped.forActor(a).open()),evidence::resolve,
    (t,f,p)->triagePort.caseIdsByPatient(t,f,List.of(p),50,true).getOrDefault(p,List.of()),facilityZone::of,clock);
  var patientCalls=new org.medicuria.triage.PatientCallHttpHandler(bearer,a->new org.medicuria.triage.PatientCalls(()->scoped.forActor(a).open()),evidence::resolve,clock);
  var preAlerts=new org.medicuria.triage.PreAlertHttpHandler(bearer,a->new org.medicuria.triage.PreAlerts(()->scoped.forActor(a).open()),facilityZone::of,clock);
  // V710/V711 emergency case events and settings, same handler as production.
  var emergencyCaseEvents=new org.medicuria.triage.EmergencyCaseEventHttpHandler(bearer,a->new org.medicuria.triage.EmergencyCaseEvents(()->scoped.forActor(a).open()),triageEvidence,
    (t,f,p)->triagePort.caseIdsByPatient(t,f,List.of(p),50,true).getOrDefault(p,List.of()),patientFacts,
    a->new org.medicuria.triage.EmergencySettings(()->scoped.forActor(a).open()),facilityZone::of,clock).closingWith(new org.medicuria.triage.TriageOutcomeClosure(triagePort)).withStayEnding(stayEnding);
  var consultationPatients=new org.medicuria.triage.ConsultationPatientSummaryHttpHandler(bearer,eligibility::store,patientFacts,identifierStore,evidence::resolve,clock);
  var triageIntake=new org.medicuria.triage.TriageIntakeHttpHandler(bearer,triageEvidence,coordinator,clock);
  var triageRead=new org.medicuria.triage.TriageReadHttpHandler(bearer,triageEvidence,reader,clock)
    .reportingHandoff((a,patient,caseId)->{var h=eligibility.handoff(a,patient,caseId);return new org.medicuria.triage.TriageReadHttpHandler.Handoff(h.outcome(),h.pointId(),h.waitingReason(),h.ticketState());});
  var triageWorklist=new org.medicuria.triage.TriageWorklistHttpHandler(bearer,triageEvidence,reader,clock);
  var triageAnnotations=new org.medicuria.triage.TriageQueueAnnotationHttpHandler(bearer,triageEvidence,reader,acuity::active,clock);
  var acuityHandler=new org.medicuria.triage.TriageAcuityPolicyHttpHandler(bearer,acuity,clock);
  routes.put("/api/v1/triage",x->{java.net.URI u=x.getRequestURI();String p=u.getRawPath();
   if(org.medicuria.triage.EmergencyIntakeHttpHandler.PATH.equals(p))registerAndRefresh(x,emergency,directoryCache);
   else if(org.medicuria.triage.TriageAcuityPolicyHttpHandler.handles(p))acuityHandler.handle(x);
   else if(org.medicuria.triage.ConsultationHttpHandler.handles(p))consultationHandler.handle(x);
   else if(org.medicuria.triage.ConsultationPatientSummaryHttpHandler.handles(p))consultationPatients.handle(x);
   else if(org.medicuria.triage.QueueCallHttpHandler.handles(p))queueCalls.handle(x);
   else if(org.medicuria.triage.ConsultationArrivalHttpHandler.handles(p))arrivalsHandler.handle(x);
   else if(org.medicuria.triage.TriageIntakeHttpHandler.route(u)!=null)triageIntake.handle(x);
   else if(org.medicuria.triage.TriageCommandHttpHandler.route(u)!=null)triageCommands.handle(x);
   else if(org.medicuria.triage.TriageWorklistHttpHandler.route(u)!=null)triageWorklist.handle(x);
   else if(org.medicuria.triage.TriageQueueAnnotationHttpHandler.route(u)!=null)triageAnnotations.handle(x);
   else if(org.medicuria.triage.TriageReadHttpHandler.route(u)!=null)triageRead.handle(x);
   else ClinicalResponse.send(x,404,ClinicalResponse.problem(404,"not_found"));});
   routes.put(org.medicuria.triage.TriageFacilityQueueHttpHandler.PATH,new org.medicuria.triage.TriageFacilityQueueHttpHandler(bearer,evidence,triagePort::caseIdsByPatient,new org.medicuria.triage.TriageAuthenticatedReadGateway(triagePort),clock).withPaymentClearance(eligibility.atTriage())
    .askingPaymentWhen(a->org.medicuria.workflowrules.WorkflowRules.enforced(workflowRules,a,org.medicuria.workflowrules.WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION))
    .reportingStandings((a,patient,caseId)->{var h=eligibility.handoff(a,patient,caseId);return new org.medicuria.triage.TriageReadHttpHandler.Handoff(h.outcome(),h.pointId(),h.waitingReason(),h.ticketState());}));
  routes.put("/api/v1/clinical/encounters/worklist",new org.medicuria.longitudinal.EncounterWorklistHttpHandler(bearer,scoped,clock));
  routes.put(org.medicuria.longitudinal.NoteSignatureWorklistHttpHandler.PATH,new org.medicuria.longitudinal.NoteSignatureWorklistHttpHandler(bearer,scoped,clock));
  var consultationSummary=new org.medicuria.longitudinal.ConsultationSummaryHttpHandler(bearer,a->scoped.forActor(a).open(),facilityZone::of,clock).evidence(evidence::resolve);
  var projection=new org.medicuria.facility.BedProjectionStatus(clock);
  var beds=new BedOccupancyHttpHandler(bearer,scoped,clock,new GatedPlacementGuard(gateway,clock,patients),projection).withDischargePayment(dischargePayment).withStayEnding(stayEnding).withStayChecks(org.medicuria.nursing.api.WardCheckTimes::last);
  // V494 nurse shift assignments, as ProductionCompositionRoot wires them (ward manager assigns; "my patients" reads the assigned beds' occupants).
  var nurseAssignments=new org.medicuria.facility.NurseShiftAssignmentHttpHandler(bearer,scoped,clock);
  // The hospital director reads signed notes only when the hospital opened this (note.director_reads).
  var directorNotes=new org.medicuria.longitudinal.DirectorNotesHttpHandler(bearer,evidence,persistence,a->scoped.forActor(a)::open,clock);
  // What the hospital's former system held about a patient (V1697): reading only.
  var formerRecords=new org.medicuria.longitudinal.FormerRecordsHttpHandler(bearer,evidence,a->scoped.forActor(a)::open,clock,facilityZone::of);
  var workflowRulesHandler=new org.medicuria.workflowrules.WorkflowRulesHttpHandler(bearer,scoped,clock);
  var handOffLate=org.medicuria.events.HandoffStatus.lateAfter(env.apply(org.medicuria.events.HandoffStatus.LATE_ENV));
  var handOffs=new org.medicuria.events.HandoffHttpHandler(bearer,a->scoped.forActor(a).open(),clock,handOffLate);
  var restrictedRecords=new org.medicuria.audit.RestrictedRecordsHttpHandler(bearer,a->scoped.forActor(a).open(),clock);
  // M05 diagnoses: the production handler on the same scoped connections, dispatched on its own route test as ProductionRouter does.
  var diagnoses=new DiagnosisHttpHandler(bearer,scoped::forActor,clock);
  // M05 practitioner register, credentials and authority grants: the production handlers on the same scoped connections, so the staff pickers (note reviewer,
  // consultation point staff, referral) answer and the credential personas can fill the register that note signing reads. Native document signatures
  // need MEDICURIA_M05_ATTESTATION_KEY_FILE and _KEY_ID; without them that one route refuses, as in production.
  List<String> attestationWarnings=new ArrayList<>();
  Map<String,String> attestationEnv=new HashMap<>();
  for(String k:List.of("MEDICURIA_M05_ATTESTATION_KEY_FILE","MEDICURIA_M05_ATTESTATION_KEY_ID")){String v=optionalSetting(env,k);if(v!=null)attestationEnv.put(k,v);}
  var practitioners=new PractitionerRegistryHttpHandler(bearer,scoped::forActor,clock,SigningAttestation.configured(attestationEnv,peerCell,attestationWarnings));
  var attachments=new AttachmentAuthorityHttpHandler(bearer,scoped::forActor,clock);
  // M06 critical limits, held measurements, alert worklist and facility alert settings: the production handler and services, as ProductionCompositionRoot wires them.
  var observationGovernance=new org.medicuria.observation.ObservationGovernanceHttpHandler(bearer,observationStore::apply,clock,
    new org.medicuria.observation.ObservationReentryService(observationStore,chart,evidence::resolve),observationAlerts);
  routes.put("/api/v1/clinical",x->{String p=x.getRequestURI().getRawPath();if(org.medicuria.observation.ObservationGovernanceHttpHandler.handles(p))observationGovernance.handle(x);else if(DiagnosisHttpHandler.handles(p))diagnoses.handle(x);else if(PractitionerRegistryHttpHandler.handles(p))practitioners.handle(x);else if(AttachmentAuthorityHttpHandler.handles(p))attachments.handle(x);else if(org.medicuria.allergy.AllergyHttpHandler.handles(p))allergies.handle(x);else if(org.medicuria.doseadministration.DoseAdministrationHttpHandler.handles(p))doses.handle(x);else if(org.medicuria.facility.NurseShiftAssignmentHttpHandler.handles(p))nurseAssignments.handle(x);else if(org.medicuria.workflowrules.WorkflowRulesHttpHandler.handles(p))workflowRulesHandler.handle(x);else beds.handle(x);});
  // The dispatcher role is separate from the runtime role. Without its settings events stay pending in the outbox, and the banner says so.
  org.medicuria.events.ClinicalOutboxRunner outbox=null,laboratoryAlerts=null,laboratoryProgrammes=null,ohnMerges=null;List<String> lines=new ArrayList<>(cfg.banner());lines.addAll(attestationWarnings);lines.addAll(arrivalWarnings);lines.addAll(observationWarnings);
  if(noteSigningCodes.isEmpty())lines.add("MEDICURIA_NOTE_SIGNING_CODES is not configured: every clinical note signature is refused.");
  String outboxUrl=env.apply("MEDICURIA_OUTBOX_DB_URL");
  if(outboxUrl!=null&&!outboxUrl.isBlank()){
   String outboxUser=env.apply("MEDICURIA_OUTBOX_DB_USER"),outboxPassword=env.apply("MEDICURIA_OUTBOX_DB_PASSWORD");
   java.util.Properties outboxConnect=new java.util.Properties();outboxConnect.setProperty("user",outboxUser);outboxConnect.setProperty("password",outboxPassword);
   // Pooled like production (MEDICURIA_DB_POOL_SIZE_OUTBOX, default 4): every poll of every relay used to open a new connection.
   DataSource outboxPool=org.medicuria.persistence.PooledDataSource.secondary("clinical-synthetic-outbox",outboxUrl,outboxConnect,System.getenv(),"MEDICURIA_DB_POOL_SIZE_OUTBOX",4);
   org.medicuria.events.ClinicalOutboxDispatcher.Connections dispatcher=()->{java.sql.Connection c=outboxPool.getConnection();c.setAutoCommit(false);return c;};
   outbox=org.medicuria.facility.BedProjectionOutbox.runner(ds,dispatcher,clock);
   eligibility.runner(dispatcher).start(java.time.Duration.ofSeconds(5));
   // Same relay as production. It asks the synthetic issuer for its own token.
   Map<String,String> alerts=new HashMap<>();
   for(String k:List.of("ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE")){String v=env.apply(org.medicuria.laboratory.LabNotificationRelay.PREFIX+k);if(v!=null&&!v.isBlank())alerts.put(org.medicuria.laboratory.LabNotificationRelay.PREFIX+k,v);}
   String cell=env.apply("MEDICURIA_TEST_CELL_ID"),tenant=env.apply("MEDICURIA_TEST_TENANT_ID");
   if(cell!=null&&tenant!=null)laboratoryAlerts=org.medicuria.laboratory.LabNotificationRelay.configured(alerts,dispatcher,UUID.fromString(cell),UUID.fromString(tenant),clock,lines);
   // Same queue-call relay as production, off unless MEDICURIA_M03_QUEUE_CALLS_* and MEDICURIA_M03_QUEUE_CALL_CHANNELS are set.
   Map<String,String> calls=new HashMap<>();
   for(String k:List.of("ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE")){String v=env.apply(org.medicuria.triage.QueueCallRelay.PREFIX+k);if(v!=null&&!v.isBlank())calls.put(org.medicuria.triage.QueueCallRelay.PREFIX+k,v);}
   String callChannels=env.apply(org.medicuria.triage.QueueCallRelay.CHANNELS);if(callChannels!=null)calls.put(org.medicuria.triage.QueueCallRelay.CHANNELS,callChannels);
   if(cell!=null&&tenant!=null){var queueCallMessages=org.medicuria.triage.QueueCallRelay.configured(calls,dispatcher,UUID.fromString(cell),UUID.fromString(tenant),clock,lines);if(queueCallMessages!=null)queueCallMessages.start(java.time.Duration.ofSeconds(5));}
   // Emergency arrivals open their consent follow-up at M32, as in production; off unless MEDICURIA_M32_FOLLOWUPS_* is set.
   Map<String,String> followups=new HashMap<>();
   for(String k:List.of("ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE")){String v=env.apply(org.medicuria.triage.EmergencyConsentRelay.PREFIX+k);if(v!=null&&!v.isBlank())followups.put(org.medicuria.triage.EmergencyConsentRelay.PREFIX+k,v);}
   if(cell!=null&&tenant!=null){var emergencyConsents=org.medicuria.triage.EmergencyConsentRelay.configured(followups,dispatcher,UUID.fromString(cell),UUID.fromString(tenant),clock,lines);if(emergencyConsents!=null)emergencyConsents.start(java.time.Duration.ofSeconds(5));}
   // Same programmes relay as production, off unless MEDICURIA_M11_PROGRAMMES_* is set.
   Map<String,String> programmes=new HashMap<>();
   String flag=env.apply(org.medicuria.laboratory.LabProgrammeRelay.PREFIX+"SYNTHETIC");if(flag!=null&&!flag.isBlank())programmes.put(org.medicuria.laboratory.LabProgrammeRelay.PREFIX+"SYNTHETIC",flag);
   for(String p:List.of(org.medicuria.laboratory.LabProgrammeRelay.PREFIX,org.medicuria.laboratory.LabProgrammeRelay.READ_PREFIX,org.medicuria.laboratory.LabProgrammeRelay.CODES_PREFIX))
    for(String k:List.of("ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE")){String v=env.apply(p+k);if(v!=null&&!v.isBlank())programmes.put(p+k,v);}
   if(cell!=null&&tenant!=null)laboratoryProgrammes=org.medicuria.laboratory.LabProgrammeRelay.configured(programmes,dispatcher,UUID.fromString(cell),UUID.fromString(tenant),clock,lines);
   // M10 task reminders to the M37 inbox (V613), over MEDICURIA_M10_REMINDERS_* or else the clinical alert connection.
   Map<String,String> reminders=new HashMap<>();
   for(String p:List.of(org.medicuria.nursing.NursingTaskReminderRelay.PREFIX,org.medicuria.nursing.NursingTaskReminderRelay.SHARED_PREFIX))
    for(String k:List.of("ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE")){String v=env.apply(p+k);if(v!=null&&!v.isBlank())reminders.put(p+k,v);}
   if(cell!=null&&tenant!=null){var taskReminders=org.medicuria.nursing.NursingTaskReminderRelay.configured(reminders,dispatcher,UUID.fromString(cell),UUID.fromString(tenant),clock,lines);if(taskReminders!=null)taskReminders.start(java.time.Duration.ofSeconds(5));}
   // Critical imaging findings to the M37 inbox, as in production; off unless MEDICURIA_M06_ALERTS_* is set.
   Map<String,String> imagingAlertEnv=new HashMap<>();
   for(String k:List.of("ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE")){String v=env.apply(org.medicuria.imaging.ImagingAlertRelay.PREFIX+k);if(v!=null&&!v.isBlank())imagingAlertEnv.put(org.medicuria.imaging.ImagingAlertRelay.PREFIX+k,v);}
   if(cell!=null&&tenant!=null){var imagingAlerts=org.medicuria.imaging.ImagingAlertRelay.configured(imagingAlertEnv,dispatcher,a->()->scoped.forActor(a).open(),UUID.fromString(cell),UUID.fromString(tenant),clock,lines);if(imagingAlerts!=null)imagingAlerts.start(java.time.Duration.ofSeconds(5));}
   // A critical vital sign (HND-01), as in production, over the same MEDICURIA_M06_ALERTS_* connection. Without it the alert stays on the worklist and the log says so.
   if(cell!=null&&tenant!=null){var criticalObservations=org.medicuria.observation.CriticalAlertRelay.configured(imagingAlertEnv,dispatcher,observationAlerts,UUID.fromString(cell),UUID.fromString(tenant),clock,lines);if(criticalObservations!=null)criticalObservations.start(java.time.Duration.ofSeconds(5));}
   else lines.add("MEDICURIA_TEST_CELL_ID or MEDICURIA_TEST_TENANT_ID is not configured: a critical observation stays on the alert worklist and no message is sent.");
   if(cell!=null&&tenant!=null){var triageEscalations=org.medicuria.triage.TriageEscalationRelay.configured(imagingAlertEnv,dispatcher,a->scoped.forActor(a).open(),UUID.fromString(cell),UUID.fromString(tenant),clock,lines);if(triageEscalations!=null)triageEscalations.start(java.time.Duration.ofSeconds(5));}
   // A revoked identity proof, or a death, closes the open appointments of that patient at scheduling, as in production; off unless MEDICURIA_M01_SCHEDULING_* is set.
   Map<String,String> schedulingEnv=new HashMap<>();
   for(String k:List.of("ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE")){String v=env.apply(org.medicuria.registration.PatientProofRevocationRelay.PREFIX+k);if(v!=null&&!v.isBlank())schedulingEnv.put(org.medicuria.registration.PatientProofRevocationRelay.PREFIX+k,v);}
   schedulingEnv.putAll(prefixed(env,org.medicuria.registration.PatientProofRevocationRelay.PORTAL_PREFIX,"ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE"));
   schedulingEnv.putAll(prefixed(env,org.medicuria.registration.PatientProofRevocationRelay.OPERATIONS_PREFIX,"ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE"));
   if(cell!=null&&tenant!=null){var identityProofs=org.medicuria.registration.PatientProofRevocationRelay.configured(schedulingEnv,dispatcher,UUID.fromString(cell),UUID.fromString(tenant),clock,lines);if(identityProofs!=null)identityProofs.start(java.time.Duration.ofSeconds(5));}
   // Merges and reversals of patient records reach OHN through the programmes service, as in production; off unless MEDICURIA_M01_PROGRAMMES_* is set.
   Map<String,String> ohnEnv=prefixed(env,org.medicuria.registration.PatientOhnMergeRelay.PREFIX,"ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE","SYNTHETIC");
   ohnEnv=new HashMap<>(ohnEnv);ohnEnv.putAll(prefixed(env,org.medicuria.registration.PatientProofRevocationRelay.OPERATIONS_PREFIX,"ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE"));
   if(cell!=null&&tenant!=null)ohnMerges=org.medicuria.registration.PatientOhnMergeRelay.configured(ohnEnv,dispatcher,UUID.fromString(cell),UUID.fromString(tenant),clock,lines);
   // A serious incident report reaches hospital management, as in production.
   if(cell!=null&&tenant!=null){var incidentAlerts=org.medicuria.incidents.IncidentAlertRelay.configured(imagingAlertEnv,dispatcher,UUID.fromString(cell),UUID.fromString(tenant),clock,lines);if(incidentAlerts!=null)incidentAlerts.start(java.time.Duration.ofSeconds(5));}
   // A proposed limit reaches the reviewer the hospital chose, as in production.
   if(cell!=null&&tenant!=null){var policyProposals=org.medicuria.observation.PolicyProposalRelay.configured(imagingAlertEnv,dispatcher,a->scoped.forActor(a).open(),UUID.fromString(cell),UUID.fromString(tenant),clock,lines);if(policyProposals!=null)policyProposals.start(java.time.Duration.ofSeconds(5));}
   // The pharmacist's question on a prescription reaches the prescriber's messages, as in production.
   if(cell!=null&&tenant!=null){var pharmacyQuestions=org.medicuria.medication.PharmacyQuestionRelay.configured(imagingAlertEnv,dispatcher,UUID.fromString(cell),UUID.fromString(tenant),clock,lines);if(pharmacyQuestions!=null)pharmacyQuestions.start(java.time.Duration.ofSeconds(5));}
   // What a nurse reports to the doctor (V1165), as in production, over the same MEDICURIA_M06_ALERTS_* connection. The M10 switch and its reference are copied as configured.
   Map<String,String> doctorReportEnv=new HashMap<>(imagingAlertEnv);
   for(String k:List.of(org.medicuria.nursing.NursingModuleGate.ENABLED_ENV,org.medicuria.nursing.NursingModuleGate.REF_ENV,org.medicuria.safety.AuthorizationReference.PROFILE_ENV)){String v=env.apply(k);if(v!=null&&!v.isBlank())doctorReportEnv.put(k,v);}
   if(cell!=null&&tenant!=null){var doctorReports=org.medicuria.nursing.NurseDoctorReportRelay.configured(doctorReportEnv,dispatcher,a->()->scoped.forActor(a).open(),UUID.fromString(cell),UUID.fromString(tenant),clock,lines);if(doctorReports!=null)doctorReports.start(java.time.Duration.ofSeconds(5));}
   // A dose given on a ward lowers the stock of its department at the stores, as in production; off unless MEDICURIA_M09_STOCK_* is set.
   if(cell!=null&&tenant!=null){var doseStock=org.medicuria.doseadministration.DoseStockRelay.configured(prefixed(env,org.medicuria.doseadministration.DoseStockRelay.PREFIX,"ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE"),dispatcher,UUID.fromString(cell),UUID.fromString(tenant),clock,lines);if(doseStock!=null)doseStock.start(java.time.Duration.ofSeconds(5));}
   // A caesarean call to theatre (V1242), as in production; off unless MEDICURIA_M14_REQUESTS_* is set.
   Map<String,String> theatreRequests=new HashMap<>();
   for(String k:List.of("ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE")){String v=env.apply(org.medicuria.nursing.CaesareanTheatreRelay.PREFIX+k);if(v!=null&&!v.isBlank())theatreRequests.put(org.medicuria.nursing.CaesareanTheatreRelay.PREFIX+k,v);}
   for(String k:List.of(org.medicuria.nursing.NursingModuleGate.ENABLED_ENV,org.medicuria.nursing.NursingModuleGate.REF_ENV,org.medicuria.safety.AuthorizationReference.PROFILE_ENV)){String v=env.apply(k);if(v!=null&&!v.isBlank())theatreRequests.put(k,v);}
   if(cell!=null&&tenant!=null){var caesareans=org.medicuria.nursing.CaesareanTheatreRelay.configured(theatreRequests,dispatcher,a->()->scoped.forActor(a).open(),new org.medicuria.registration.NewbornPatients(),UUID.fromString(cell),UUID.fromString(tenant),clock,lines);if(caesareans!=null)caesareans.start(java.time.Duration.ofSeconds(5));}
   // The ward hears that theatre moved or cancelled an operation, as in production. An empty facility list means every facility of the staff file.
   if(cell!=null&&tenant!=null){
    Map<String,String> theatreChanges=new HashMap<>(theatreRequests);theatreChanges.putAll(imagingAlertEnv);
    String wards=env.apply(org.medicuria.nursing.NursingReminderSweepWorker.FACILITIES);
    org.medicuria.nursing.TheatreChangeRelay.start(theatreChanges,dispatcher,a->()->scoped.forActor(a).open(),wards==null||wards.isBlank()?String.join(",",listed.facilities(UUID.fromString(tenant))):wards,UUID.fromString(cell),UUID.fromString(tenant),clock,lines);
   }
   // The administrator hears of a hand-off that was refused or is late, as in production.
   if(cell!=null&&tenant!=null){var handOffWatch=org.medicuria.events.HandoffWatch.configured(imagingAlertEnv,dispatcher,UUID.fromString(cell),UUID.fromString(tenant),clock,handOffLate,lines);if(handOffWatch!=null)handOffWatch.start();}
  }else lines.add("MEDICURIA_OUTBOX_DB_URL is not configured: clinical outbox events stay pending, and a critical observation stays on the alert worklist without a message to the doctor.");
  projection.worker(outbox);
  // Endpoints served by Spring MVC, with the same marking as the routes (ADR-clinical-core-spring-mvc-2026-12-19).
  // The doctor's order search with the reviewed results and page settings (V1172/V1173), as in production; each kind only when its own gate is on.
  var orderSearchLab=new org.medicuria.laboratory.LabModuleGate(env::apply);
  var orderSearch=new org.medicuria.longitudinal.OrderSearchHttpHandler(bearer,a->()->scoped.forActor(a).open(),new org.medicuria.longitudinal.OrderSearchHttpHandler.Gates(medicationGate::enabled,orderSearchLab::enabled,imagingGate::open),clock)
   .withStayWork(org.medicuria.production.StayWorks.all(a->()->scoped.forActor(a).open(),orderSearchLab,imagingGate,c->new org.medicuria.imaging.ImagingJdbc(c,imagingGate,imagingAppointments,imagingViewer,imagingWorklist),new org.medicuria.nursing.NursingModuleGate(env::apply),nursingShifts));
  List<Object> controllers=new ArrayList<>(cfg.ownControllers());
  controllers.addAll(List.of(wardListSettings,deathConfirmations,portalConsentEvents,orderSearch,consultationSummary,resuscitations,shiftHandovers,patientCalls,emergencyCaseEvents,preAlerts,incidents,maternity,receptionQueue,handOffs,restrictedRecords,directorNotes,formerRecords));
  var mvc=new org.medicuria.boot.ClinicalMvc.Ported(path->cfg.ownsPath(path)||
    org.medicuria.wardlist.WardListSettingsHttpHandler.owns(path)||org.medicuria.facility.DeathConfirmationHttpHandler.owns(path)
    ||org.medicuria.consent.PortalConsentEventsHttpHandler.owns(path)||org.medicuria.longitudinal.OrderSearchHttpHandler.owns(path)
    ||org.medicuria.longitudinal.ConsultationSummaryHttpHandler.owns(path)||org.medicuria.triage.ResuscitationHttpHandler.owns(path)
    ||org.medicuria.triage.ShiftHandoverHttpHandler.owns(path)||org.medicuria.triage.PatientCallHttpHandler.owns(path)
    ||org.medicuria.triage.EmergencyCaseEventHttpHandler.owns(path)||org.medicuria.triage.PreAlertHttpHandler.owns(path)
    ||org.medicuria.incidents.IncidentHttpHandler.owns(path)||org.medicuria.nursing.MaternityHttpHandler.owns(path)
    ||org.medicuria.triage.ReceptionQueueHttpHandler.owns(path)||org.medicuria.events.HandoffHttpHandler.owns(path)
    ||org.medicuria.audit.RestrictedRecordsHttpHandler.owns(path)||org.medicuria.longitudinal.DirectorNotesHttpHandler.owns(path)
    ||org.medicuria.longitudinal.FormerRecordsHttpHandler.owns(path),
   controllers,cfg.marking());
  final Map<String,String> marking=cfg.marking();
  routes.replaceAll((path,handler)->marked(handler,marking));
  return new Assembly(Collections.unmodifiableMap(routes),mvc,List.copyOf(lines),outbox,laboratoryAlerts,laboratoryProgrammes,ohnMerges);
 }

 /** A command that can add a patient to the registry: afterwards the kept registry read is dropped, so the patient is in the caller's scope for the very next request. */
 private static void registerAndRefresh(HttpExchange x,HttpHandler handler,DirectoryCache cache)throws IOException{
  boolean writes=!"GET".equals(x.getRequestMethod())&&!"HEAD".equals(x.getRequestMethod())&&!"OPTIONS".equals(x.getRequestMethod());
  try{handler.handle(x);}finally{if(writes)cache.invalidate();}
 }
 /**
  * The M06 readers of reviewed codes and units (M30) and of the device register (M36). A package key that is not chosen means that the hospital does not check
  * codes, not that the reader is broken: the reader is then left out, so vital signs are recorded and compared with the critical limits as usual.
  */
 private static Map<String,String> observationSourceSettings(Function<String,String> env,boolean scoped,List<String> warnings){
  if(!scoped)return Map.of();
  Map<String,String> m=prefixed(env,"MEDICURIA_M06_DEVICES_","ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE");
  if(optionalSetting(env,"MEDICURIA_M06_CONTENT_PACKAGE_KEY")!=null)
   m.putAll(prefixed(env,"MEDICURIA_M06_CONTENT_","ORIGIN","ISSUER","AUDIENCE","SERVICE_ACTOR_ID","TOKEN_DIR","TOKEN_ENDPOINT","CLIENT_ID","CLIENT_SECRET_FILE","PACKAGE_KEY"));
  else warnings.add("MEDICURIA_M06_CONTENT_PACKAGE_KEY is not configured: the codes and units of vital signs are not checked. Critical limits still apply.");
  return m;
 }
 private static String optionalSetting(Function<String,String> env,String key){String v=env.apply(key);return v==null||v.isBlank()?null:v.strip();}
 private static UUID uuidOrNull(String v){try{return v==null||v.isBlank()?null:UUID.fromString(v.strip());}catch(IllegalArgumentException e){return null;}}
 /** The settings of one connection, copied from the environment function into the map the production readers take. */
 private static Map<String,String> prefixed(Function<String,String> env,String prefix,String... keys){
  Map<String,String> m=new HashMap<>();
  for(String k:keys){String v=env.apply(prefix+k);if(v!=null&&!v.isBlank())m.put(prefix+k,v);}
  return m;
 }

 /** The marking every answer of the test mode carries; {@link #marked} adds the marking of the mode to legacy answers, Spring MVC to the ported ones. */
 static final Map<String,String> MARKING=Map.of(HEADER,"true","X-Medicuria-Deployment-Mode","synthetic-test-only");
 private static HttpHandler marked(HttpHandler delegate,Map<String,String> marking){
  return x->{marking.forEach((name,value)->x.getResponseHeaders().set(name,value));delegate.handle(x);};
 }

 /** Request threads: 32 by default (as production), 4..256 from MEDICURIA_HTTP_THREADS. Eight threads queued every other request behind a slow list read. */
 static int requestThreads(String raw){
  int n=32;
  try{if(raw!=null&&!raw.isBlank())n=Math.max(4,Math.min(256,Integer.parseInt(raw.trim())));}catch(NumberFormatException ignored){/* default */}
  return n;
 }
 /** Starts the isolated test server. Refuses (throws) before binding a port if any gate fails. Closing the result stops it. */
 public static org.medicuria.boot.ClinicalCoreApplication.Listening start(SyntheticDeploymentConfig cfg,DataSource ds,Clock clock){return start(cfg,ds,clock,System::getenv);}
 /** As {@link #start(SyntheticDeploymentConfig,DataSource,Clock)}, reading the M07-M12 gate flags from {@code env}. */
 public static org.medicuria.boot.ClinicalCoreApplication.Listening start(SyntheticDeploymentConfig cfg,DataSource ds,Clock clock,Function<String,String> env){
  return serve(SyntheticClinicalCoreApplication.class,cfg,assembleAndStartWorkers(cfg,ds,clock,env));
 }
 /**
  * Everything start-up does before a port is opened: the assembly, where every refusal comes from, then the banner and the relays.
  * Run once per process, whichever web server then serves the routes (docs/engineering/clinical-core-spring-boot-migration.md, stage 1).
  */
 public static Assembly assembleAndStartWorkers(InstallationProfile cfg,DataSource ds,Clock clock,Function<String,String> env){
  org.medicuria.production.ConsentEvidencePort consent=org.medicuria.production.ConsentEvidencePort.UNCONFIGURED;
  String m32=System.getenv("MEDICURIA_M32_PROVIDER");
  if(m32!=null&&!m32.isBlank()){
   var factory=org.medicuria.production.ProductionPorts.discover().consent().get(m32);
   if(factory==null)throw new SyntheticDeploymentRefused("m32_provider_unavailable");
   try{consent=factory.create(System.getenv());}catch(RuntimeException e){throw new SyntheticDeploymentRefused("m32_provider_unavailable");}
  }
  try{org.medicuria.events.BackgroundWorkGate.configure(env,ds::getConnection);}
  catch(IllegalArgumentException e){throw new SyntheticDeploymentRefused("background_workers_setting_invalid");}
  Assembly a=assemble(cfg,ds,clock,consent,env);
  for(String line:a.banner()){System.err.println(line);System.getLogger("org.medicuria.testdeployment").log(System.Logger.Level.WARNING,line);}
  if(a.outbox()!=null)a.outbox().start(java.time.Duration.ofSeconds(5));
  if(a.laboratoryAlerts()!=null)a.laboratoryAlerts().start(java.time.Duration.ofSeconds(5));
  if(a.laboratoryProgrammes()!=null)a.laboratoryProgrammes().start(java.time.Duration.ofSeconds(5));
  if(a.ohnMerges()!=null)a.ohnMerges().start(java.time.Duration.ofSeconds(5));
  return a;
 }
 /**
  * Opens the port on Spring Boot. The prefixes are dispatched by one handler that applies the longest matching prefix, and answers 404 when none matches.
  * The server stops at once when the process is told to stop.
  */
 public static org.medicuria.boot.ClinicalCoreApplication.Listening serve(Class<?> application,InstallationProfile cfg,Assembly a){
  return org.medicuria.boot.ClinicalCoreApplication.serve(application,new org.medicuria.boot.PrefixRouter(a.routes()),a.mvc(),cfg.bindHost(),cfg.port(),requestThreads(System.getenv("MEDICURIA_HTTP_THREADS")),0);
 }

 /** patientScope=facility-registered: the registry is read under the caller's own tenant and facility scope, and kept for five seconds. */
 static SyntheticRoster withPatientDirectory(SyntheticRoster roster,DataSource ds){return withPatientDirectory(roster,ds,new DirectoryCache());}
 /** The kept registry reads. {@link #invalidate()} is called when a registration or arrival-creating command is handled, so a patient registered a moment ago is in scope at once. */
 static final class DirectoryCache{
  record Held(long at,java.util.Set<java.util.UUID> ids){}
  final Map<String,Held> held=new java.util.concurrent.ConcurrentHashMap<>();
  final java.util.concurrent.atomic.AtomicLong generation=new java.util.concurrent.atomic.AtomicLong();
  void invalidate(){generation.incrementAndGet();held.clear();}
 }
 /** Lets a roster grant cover every patient registered at its facility. The list is kept for five seconds and dropped after a registration. */
 static SyntheticRoster withPatientDirectory(SyntheticRoster roster,DataSource ds,DirectoryCache dir){
  if(!roster.facilityScope())return roster;
  Map<String,DirectoryCache.Held> cache=dir.held;
  return roster.withDirectory((tenant,facility,actor)->{
   String key=tenant+"|"+facility;DirectoryCache.Held held=cache.get(key);
   if(held!=null&&System.nanoTime()-held.at()<5_000_000_000L)return held.ids();
   // One reading at a time: with tens of thousands of patients, every request that arrives at the end of the five seconds must not read them all again.
   synchronized(dir){
   held=cache.get(key);long now=System.nanoTime();long gen=dir.generation.get();
   if(held!=null&&now-held.at()<5_000_000_000L)return held.ids();
   try(Connection c=ds.getConnection()){
    c.setAutoCommit(false);
    ScopedDbTransaction.bind(c,new org.medicuria.security.TrustedAccessContext(tenant,facility,actor,java.util.Set.of(),java.util.Set.of()));
    java.util.Set<java.util.UUID> ids=new java.util.HashSet<>();
    // Every patient, without a limit: one left out would be "not found" for the doctor who treats them.
    try(var p=c.prepareStatement("SELECT patient_id FROM patient_master_index WHERE tenant_id=? AND home_facility_id=?")){
     p.setFetchSize(5000);p.setObject(1,tenant);p.setObject(2,facility);
     try(var r=p.executeQuery()){while(r.next())ids.add(r.getObject(1,java.util.UUID.class));}
    }
    c.rollback();
    ids=java.util.Set.copyOf(ids);
    // A read that started before an invalidation may predate the new patient: use it once, never keep it.
    if(dir.generation.get()==gen)cache.put(key,new DirectoryCache.Held(now,ids));
    return ids;
   }catch(SQLException e){throw new IllegalStateException("patient_directory_unavailable");}
   }
  });
 }
 /** Connections of medicuria_lookup_indexer to the same database, bound to the scope being indexed. Null when its password is not given. */
 static org.medicuria.registration.PatientAttributeHttpHandler.IndexRunners lookupIndexRunners(InstallationProfile cfg,Function<String,String> env,byte[] key){
  String password=env.apply("MEDICURIA_TEST_LOOKUP_INDEXER_DB_PASSWORD");
  if(password==null||password.isBlank())return null;
  java.util.Properties connect=new java.util.Properties();connect.setProperty("user","medicuria_lookup_indexer");connect.setProperty("password",password.strip());
  DataSource pool=org.medicuria.persistence.PooledDataSource.secondary("clinical-synthetic-indexer",cfg.jdbcUrl(),connect,System.getenv(),"MEDICURIA_DB_POOL_SIZE_LOOKUP_INDEXER",2);
  return actor->new org.medicuria.registration.PatientLookupIndexRunner(()->{
   Connection c=pool.getConnection();
   try{c.setAutoCommit(false);org.medicuria.facility.ScopedDbTransaction.bind(c,actor);return c;}
   catch(SQLException|RuntimeException e){try{c.close();}catch(SQLException ignored){/* the original failure is the one to report */}throw e;}
  },key);
 }
 public static DataSource driverManager(InstallationProfile cfg){
  // Without a login timeout a connection attempt made while the database leader changes can wait for ever.
  DriverManager.setLoginTimeout(10);
  java.util.Properties connect=new java.util.Properties();connect.setProperty("user",cfg.dbUser());connect.setProperty("password",cfg.dbPassword());
  return org.medicuria.persistence.PooledDataSource.create("clinical-synthetic",cfg.jdbcUrl(),connect,System.getenv());
 }

 /**
  * Process entry point. Exits non-zero with a stable refusal code unless every gate passes. The web server is Spring Boot; MEDICURIA_CLINICAL_RUNTIME may be
  * unset or spring, and any other value is a refusal.
  */
 public static void main(String[] args)throws Exception{run(System.getenv(org.medicuria.boot.ClinicalCoreApplication.RUNTIME_SETTING));}
 /**
  * The start-up with the runtime setting given ("spring" or null). The assembly and the relays come first, so a refusal exits 78 before any port is
  * opened, and they run once.
  */
 public static void run(String runtime)throws Exception{
  SyntheticDeploymentConfig cfg;Assembly a;
  try{
   if(!org.medicuria.boot.ClinicalCoreApplication.runtimeAccepted(runtime))throw new SyntheticDeploymentRefused("clinical_runtime_invalid");
   cfg=SyntheticDeploymentConfig.fromEnvironment(System.getenv());
   a=assembleAndStartWorkers(cfg,driverManager(cfg),Clock.systemUTC(),System::getenv);
  }catch(SyntheticDeploymentRefused r){System.err.println(r.getMessage());System.exit(78);return;}
  var host=serve(SyntheticClinicalCoreApplication.class,cfg,a);
  System.err.println("synthetic test deployment listening on "+cfg.bindHost()+":"+host.port()+" (Spring Boot runtime)");
 }

 /**
  * Synthetic-only support routes:
  *   GET  /api/v1/clinical/synthetic/mode                                            (no auth; no data) lets a BFF detect the mode
  *   POST /api/v1/clinical/synthetic/patients/{patientId}/encounters/{encounterId}/provision   (needs capability encounter.provision)
  * Provisioning creates the EMPTY planned case row that production reaches through an unbuilt onboarding service; it is the only way a BFF can
  * start an M04 case in a test cell.
  */
 static final class SyntheticSupportHandler implements HttpHandler {
  private static final String U="[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
  private static final Pattern MODE=Pattern.compile("^/api/v1/clinical/synthetic/mode$");
  private static final Pattern PROVISION=Pattern.compile("^/api/v1/clinical/synthetic/patients/("+U+")/encounters/("+U+")/provision$");
  private final BearerAdmission bearer;private final LongitudinalHttpHandler.ClinicalEvidenceSource evidence;
  private final LongitudinalJdbcProvisioning provisioning;private final GatedPlacementGuard.PatientGate patients;private final Clock clock;
  SyntheticSupportHandler(BearerAdmission bearer,LongitudinalHttpHandler.ClinicalEvidenceSource evidence,LongitudinalJdbcProvisioning provisioning,GatedPlacementGuard.PatientGate patients,Clock clock){
   this.bearer=bearer;this.evidence=evidence;this.provisioning=provisioning;this.patients=patients;this.clock=clock;
  }
  /** Answers which mode this deployment runs in, and opens the clinical record of a new visit for a patient in the caller's scope. */
  @Override public void handle(HttpExchange x)throws IOException{
   UUID rid=UUID.randomUUID();
   try{
    var uri=x.getRequestURI();String path=uri.getRawPath();
    if(uri.getRawQuery()!=null||uri.getRawFragment()!=null||path==null){ClinicalResponse.send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
    if(MODE.matcher(path).matches()){
     if(!x.getRequestMethod().equals("GET")){ClinicalResponse.send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
     ClinicalResponse.send(x,200,"{\"mode\":\"synthetic-test-only\",\"realPatientData\":false,\"authentication\":\"test-issuer-pinned-by-config\"}",rid);return;
    }
    Matcher m=PROVISION.matcher(path);
    if(!m.matches()){ClinicalResponse.send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
    if(!x.getRequestMethod().equals("POST")){ClinicalResponse.send(x,405,ClinicalResponse.problem(405,"method_not_allowed"),rid);return;}
    var h=x.getRequestHeaders();
    for(String n:List.of("Origin","Cookie","Expect","Transfer-Encoding","X-HTTP-Method-Override","X-Tenant-Id","X-Facility-Id","X-Patient-Id","X-Actor-Id","X-Role","X-Capabilities","X-Forwarded-User"))
     if(h.containsKey(n)){ClinicalResponse.send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    var len=h.getFirst("Content-Length");
    if(h.containsKey("Content-Type")||(len!=null&&!len.equals("0"))||x.getRequestBody().readNBytes(1).length!=0){ClinicalResponse.send(x,400,ClinicalResponse.problem(400,"invalid_request"),rid);return;}
    Instant now=clock.instant();
    Optional<TrustedAccessContext> id=bearer.admit(h,now);
    if(id.isEmpty()){ClinicalResponse.send(x,401,ClinicalResponse.problem(401,"authentication_required"),rid);return;}
    UUID patient=UUID.fromString(m.group(1)),encounter=UUID.fromString(m.group(2));
    var proof=evidence.resolve(id.get(),patient,"encounter.provision",now);
    if(proof==null||proof.isEmpty()){ClinicalResponse.send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;}
    try{
     try{patients.requireActive(id.get(),patient);}
     catch(org.medicuria.registration.PatientIdentityJdbc.Refused r){
      if(r.code().equals("patient_merged")||r.code().equals("patient_deceased")){ClinicalResponse.send(x,409,ClinicalResponse.problem(409,r.code()),rid);return;}
      if(r.code().equals("unavailable")){ClinicalResponse.send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);return;}
      ClinicalResponse.send(x,404,ClinicalResponse.problem(404,"not_found"),rid);return;
     }
     provisioning.initialize(id.get(),proof.get(),new ClinicalCaseCore.Scope(id.get().tenantId(),id.get().facilityId(),patient,encounter),now);
     ClinicalResponse.send(x,201,"{\"provisioned\":true}",rid);
    }catch(SecurityException e){ClinicalResponse.send(x,404,ClinicalResponse.problem(404,"not_found"),rid);}
     catch(IllegalStateException e){ClinicalResponse.send(x,409,ClinicalResponse.problem(409,"state_conflict"),rid);}
   }catch(RuntimeException e){org.medicuria.http.FailureLog.logFailure(e);ClinicalResponse.send(x,503,ClinicalResponse.problem(503,"unavailable"),rid);}
  }
 }
 /** The M01 lookup key: HMAC-SHA256 of a fixed label under the fingerprint key. The label is part of every stored search token and never changes. */
 static byte[] syntheticLookupKey(byte[] dataKey){
  try{var mac=javax.crypto.Mac.getInstance("HmacSHA256");mac.init(new javax.crypto.spec.SecretKeySpec(dataKey,"HmacSHA256"));
   return mac.doFinal("medicuria-synthetic-m01-lookup-key".getBytes(java.nio.charset.StandardCharsets.US_ASCII));}
  catch(java.security.GeneralSecurityException e){throw new IllegalStateException(e);}
 }
}
