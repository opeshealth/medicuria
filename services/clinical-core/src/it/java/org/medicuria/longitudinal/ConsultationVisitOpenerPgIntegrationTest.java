package org.medicuria.longitudinal;

import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import java.util.concurrent.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.sql.DataSource;
import org.junit.jupiter.api.*;
import org.medicuria.facility.GatedPlacementGuard;
import org.medicuria.safety.SafetyPgFixture;
import org.medicuria.security.*;
import static org.junit.jupiter.api.Assertions.*;

/**
 * First delivery, Start opens the visit (docs/engineering/first-delivery-triage-to-consultation.md, section 2): the visit a consultation is written
 * in is the one on the ticket, else the patient's open visit touched within the reuse window, else a new one derived from the ticket; it ends
 * active, once, however often and however concurrently it is asked for. Actual opener, provisioning, gateway and persistence on PostgreSQL as the
 * restricted runtime role. All identities, grants and patients are synthetic.
 */
final class ConsultationVisitOpenerPgIntegrationTest {
 private static DataSource source(){
  return (DataSource)java.lang.reflect.Proxy.newProxyInstance(DataSource.class.getClassLoader(),new Class<?>[]{DataSource.class},(p,m,a)->{
   if(m.getName().equals("getConnection")&&(a==null||a.length==0))return SafetyPgFixture.runtime();
   throw new UnsupportedOperationException(m.getName());
  });
 }
 private static final SecretKey KEY=new SecretKeySpec(new byte[]{1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32},"AES");
 private static final LongitudinalEnvelopeCrypto.KeyResolver KEYS=new LongitudinalEnvelopeCrypto.KeyResolver(){
  public String activeId(){return "test-worklist-key";} public SecretKey activeKey(){return KEY;}
  public SecretKey resolve(String id){if(!activeId().equals(id))throw new SecurityException();return KEY;}};
 /** The doctor who starts consultations. The last two permissions are only used to close a visit in the test that needs a closed one. */
 private static final Set<String> CAPS=Set.of("encounter.provision","encounter.write","encounter.read","encounter.assign","encounter.discharge.authorize");
 private static final Duration DAY=Duration.ofHours(24);

 private final SafetyPgFixture f=new SafetyPgFixture();
 /** The permissions for which the evidence source answers "no current access", for every actor. */
 private final Set<String> withheld=ConcurrentHashMap.newKeySet();
 private UUID patient;
 private TrustedAccessContext doctor;
 private LongitudinalJdbcProvisioning provisioning;
 private LongitudinalAuthenticatedGateway gateway;

 @BeforeEach void setup() throws Exception {
  Assumptions.assumeTrue(SafetyPgFixture.enabled());
  f.base();
  patient=f.patient();
  doctor=SafetyPgFixture.seeing(f.who(CAPS),patient);
  provisioning=new LongitudinalJdbcProvisioning(source(),KEYS);
  gateway=new LongitudinalAuthenticatedGateway(new LongitudinalJdbcPersistence(source(),KEYS),NoteSigningPolicy.denyAll());
 }

 /** The stored event time is kept to the microsecond, so every trusted time used here is one the database returns unchanged. */
 private static Instant tick(){return Instant.now().truncatedTo(ChronoUnit.MICROS);}
 private static TrustedClinicalAccessEvidence proof(TrustedAccessContext a,UUID p,Instant t){
  return new TrustedClinicalAccessEvidence(a.tenantId(),a.facilityId(),a.actorId(),p,t.minusSeconds(30),t.plusSeconds(60),true,true,true,true,true,true,true,a.capabilities());
 }
 private ConsultationVisitOpener opener(Duration reuse){return opener(GatedPlacementGuard.PatientGate.NONE,reuse);}
 private ConsultationVisitOpener opener(GatedPlacementGuard.PatientGate patients,Duration reuse){
  return new ConsultationVisitOpener(provisioning,gateway,
    (a,p,cap,t)->withheld.contains(cap)?Optional.<TrustedClinicalAccessEvidence>empty():Optional.of(proof(a,p,t)),
    patients,a->f.scoped(a),reuse);
 }
 private ClinicalCaseCore.Scope scope(TrustedAccessContext a,UUID visit){return new ClinicalCaseCore.Scope(a.tenantId(),a.facilityId(),patient,visit);}
 private LongitudinalAuthenticatedGateway.CaseSummary stored(UUID visit){
  Instant t=tick();
  return gateway.summary(doctor,proof(doctor,patient,t),scope(doctor,visit),t);
 }
 private void provision(UUID visit){
  Instant t=tick();
  provisioning.initialize(doctor,proof(doctor,patient,t),scope(doctor,visit),t);
 }
 private void command(UUID visit,String operation,Map<String,String> inputs){
  long revision=stored(visit).revision();
  Instant t=tick();
  gateway.command(doctor,proof(doctor,patient,t),scope(doctor,visit),new ClinicalCaseCore.Command(UUID.randomUUID(),revision,t),operation,inputs,t);
 }
 /** A visit of the patient that is in progress, opened the way staff open one: provisioned, checked in, made active. */
 private UUID activeVisit(){
  UUID visit=UUID.randomUUID();
  provision(visit);command(visit,"encounter.checkin",Map.of());command(visit,"encounter.activate",Map.of());
  assertEquals(ClinicalCaseCore.Stage.ACTIVE,stored(visit).stage());
  return visit;
 }
 private long visitsOf(UUID p)throws Exception{return SafetyPgFixture.count("SELECT count(*) FROM encounter_worklist_index WHERE patient_id=?",p);}
 private long indexed(UUID visit,String stage)throws Exception{
  return SafetyPgFixture.count("SELECT count(*) FROM encounter_worklist_index WHERE facility_id=? AND encounter_id=? AND stage=?",f.fac,visit,stage);
 }
 private long recorded(UUID visit,String action)throws Exception{
  return SafetyPgFixture.count("SELECT count(*) FROM medicuria_longitudinal_events_quarantine WHERE facility_id=? AND encounter_id=? AND action=?",f.fac,visit,action);
 }

 private long responsibleFor(UUID visit,TrustedAccessContext who)throws Exception{
  return SafetyPgFixture.count("SELECT count(*) FROM encounter_worklist_index WHERE encounter_id=? AND responsible_clinician=?",visit,who.actorId());
 }

 /** A visit without a responsible clinician refuses a discharge plan: started from the queue, it could never be closed. */
 @Test void theDoctorWhoStartsIsResponsibleAndCanCloseTheVisit()throws Exception{
  UUID visit=opener(DAY).open(doctor,UUID.randomUUID(),patient,null,tick());
  assertEquals(1,responsibleFor(visit,doctor));
  command(visit,"encounter.submit_discharge_plan",Map.of("plan","Synthetic plan"));
  command(visit,"encounter.authorize_discharge",Map.of("authority","Synthetic responsible doctor"));
  assertEquals(ClinicalCaseCore.Stage.DISCHARGED,stored(visit).stage());
 }

 @Test void aColleagueWhoContinuesTheVisitDoesNotReplaceTheResponsibleDoctor()throws Exception{
  UUID visit=opener(DAY).open(doctor,UUID.randomUUID(),patient,null,tick());
  var colleague=SafetyPgFixture.seeing(f.who(CAPS),patient);
  assertEquals(visit,opener(DAY).open(colleague,UUID.randomUUID(),patient,visit,tick()));
  assertEquals(1,responsibleFor(visit,doctor));
  assertEquals(1,recorded(visit,"encounter.assign_clinician"));
 }

 /** Taking the consultation over takes the visit over too, once; a third doctor's visit and a colleague without the right change nothing. */
 @Test void aColleagueWhoTakesTheConsultationOverAnswersForTheVisit()throws Exception{
  UUID visit=opener(DAY).open(doctor,UUID.randomUUID(),patient,null,tick());
  var colleague=SafetyPgFixture.seeing(f.who(CAPS),patient);
  var helper=SafetyPgFixture.seeing(f.who(Set.of("encounter.write","encounter.read")),patient);
  opener(DAY).takeOver(helper,patient,visit,doctor.actorId(),tick());
  assertEquals(1,responsibleFor(visit,doctor),"without the right to assign the visit keeps its doctor");
  opener(DAY).takeOver(colleague,patient,visit,UUID.randomUUID(),tick());
  assertEquals(1,responsibleFor(visit,doctor),"the visit answers to somebody else than the doctor taken over from");
  opener(DAY).takeOver(colleague,patient,visit,doctor.actorId(),tick());
  assertEquals(1,responsibleFor(visit,colleague));assertEquals(1,recorded(visit,"encounter.change_responsible"));
  opener(DAY).takeOver(colleague,patient,visit,doctor.actorId(),tick());
  assertEquals(1,recorded(visit,"encounter.change_responsible"),"asked again it changes nothing");
 }

 @Test void aStarterWhoMayNotAssignOpensTheVisitWithoutAResponsibleDoctor()throws Exception{
  var starter=SafetyPgFixture.seeing(f.who(Set.of("encounter.provision","encounter.write","encounter.read")),patient);
  UUID visit=opener(DAY).open(starter,UUID.randomUUID(),patient,null,tick());
  assertEquals(ClinicalCaseCore.Stage.ACTIVE,stored(visit).stage());
  assertEquals(0,recorded(visit,"encounter.assign_clinician"));
 }

 @Test void aTicketWithoutAVisitOpensItsOwnAndLeavesItActive()throws Exception{
  UUID ticket=UUID.randomUUID();
  UUID visit=opener(DAY).open(doctor,ticket,patient,null,tick());
  assertEquals(ConsultationVisitOpener.visitFor(ticket),visit);
  assertEquals(ClinicalCaseCore.Stage.ACTIVE,stored(visit).stage());
  assertEquals(1,indexed(visit,"ACTIVE"));
  assertEquals(1,visitsOf(patient));
 }

 @Test void askingAgainForTheSameTicketFindsTheSameVisitAndChangesNothing()throws Exception{
  UUID ticket=UUID.randomUUID();
  UUID visit=opener(DAY).open(doctor,ticket,patient,null,tick());
  assertNotNull(visit);
  long revision=stored(visit).revision();
  String head=stored(visit).auditHead();
  // Once as the first call was made (a retried request), once as the ticket now names its visit.
  assertEquals(visit,opener(DAY).open(doctor,ticket,patient,null,tick()));
  assertEquals(visit,opener(DAY).open(doctor,ticket,patient,visit,tick()));
  assertEquals(revision,stored(visit).revision());
  assertEquals(head,stored(visit).auditHead());
  assertEquals(1,visitsOf(patient));
  assertEquals(1,recorded(visit,"encounter.checkin"));
  assertEquals(1,recorded(visit,"encounter.activate"));
 }

 @Test void aVisitLeftPlannedByAnInterruptedStartIsFinished()throws Exception{
  UUID ticket=UUID.randomUUID(),visit=ConsultationVisitOpener.visitFor(ticket);
  // The first attempt stopped after the visit was created.
  provision(visit);
  assertEquals(1,indexed(visit,"PLANNED"));
  assertEquals(visit,opener(DAY).open(doctor,ticket,patient,null,tick()));
  assertEquals(ClinicalCaseCore.Stage.ACTIVE,stored(visit).stage());
  assertEquals(1,indexed(visit,"ACTIVE"));
  assertEquals(1,visitsOf(patient));
 }

 @Test void aVisitLeftCheckedInByAnInterruptedStartIsFinished()throws Exception{
  UUID ticket=UUID.randomUUID(),visit=ConsultationVisitOpener.visitFor(ticket);
  // The first attempt stopped after the check-in.
  provision(visit);command(visit,"encounter.checkin",Map.of());
  assertEquals(ClinicalCaseCore.Stage.PLANNED,stored(visit).stage());
  assertEquals(visit,opener(DAY).open(doctor,ticket,patient,null,tick()));
  assertEquals(ClinicalCaseCore.Stage.ACTIVE,stored(visit).stage());
  assertEquals(1,indexed(visit,"ACTIVE"));
  assertEquals(1,recorded(visit,"encounter.checkin"),"the check-in is not repeated");
  assertEquals(1,visitsOf(patient));
 }

 @Test void theActiveVisitOnTheTicketIsUsedAndNoOtherIsOpened()throws Exception{
  UUID onTicket=activeVisit();
  long revision=stored(onTicket).revision();
  UUID ticket=UUID.randomUUID();
  // A reuse window of zero: the visit is used because the ticket names it, not because it was touched recently.
  assertEquals(onTicket,opener(Duration.ZERO).open(doctor,ticket,patient,onTicket,tick()));
  assertEquals(revision+1,stored(onTicket).revision(),"only the responsible doctor is added");
  assertEquals(1,responsibleFor(onTicket,doctor));
  assertEquals(1,visitsOf(patient));
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM encounter_worklist_index WHERE encounter_id=?",ConsultationVisitOpener.visitFor(ticket)));
 }

 @Test void thePatientsOpenVisitTouchedWithinTheReuseWindowIsContinued()throws Exception{
  UUID open=activeVisit();
  long revision=stored(open).revision();
  assertEquals(open,opener(DAY).open(doctor,UUID.randomUUID(),patient,null,tick()));
  assertEquals(revision+1,stored(open).revision(),"only the responsible doctor is added");
  assertEquals(1,visitsOf(patient));
 }

 @Test void anOpenVisitOlderThanTheReuseWindowIsLeftAloneAndANewOneIsOpened()throws Exception{
  UUID old=activeVisit();
  long revision=stored(old).revision();
  try(var c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"UPDATE encounter_worklist_index SET updated_at=updated_at-interval '25 hours' WHERE encounter_id=?",old);
  }
  UUID ticket=UUID.randomUUID();
  UUID visit=opener(DAY).open(doctor,ticket,patient,null,tick());
  assertEquals(ConsultationVisitOpener.visitFor(ticket),visit);
  assertNotEquals(old,visit);
  assertEquals(ClinicalCaseCore.Stage.ACTIVE,stored(visit).stage());
  assertEquals(revision,stored(old).revision(),"the earlier visit was not touched");
  assertEquals(2,visitsOf(patient));
 }

 @Test void aReuseWindowOfZeroHoursNeverContinuesAnEarlierVisit()throws Exception{
  UUID earlier=activeVisit();
  UUID ticket=UUID.randomUUID();
  UUID visit=opener(Duration.ZERO).open(doctor,ticket,patient,null,tick());
  assertEquals(ConsultationVisitOpener.visitFor(ticket),visit);
  assertNotEquals(earlier,visit);
  assertEquals(1,indexed(visit,"ACTIVE"));
  assertEquals(2,visitsOf(patient));
 }

 /** Setting m03.consultation.visitReuseHours of one facility. */
 private void reuseHours(UUID facility,int hours)throws Exception{
  try(var c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"INSERT INTO consultation_arrival_settings(tenant_id,facility_id,version,command_id,reason_code,changed_by,changed_at,options) VALUES(?,?,1,?,'HOSPITAL_POLICY',?,now(),jsonb_build_object('visitReuseHours',?::integer))",
    f.tenant,facility,UUID.randomUUID(),doctor.actorId(),hours);
  }
 }
 private UUID visitOf25HoursAgo()throws Exception{
  UUID old=activeVisit();
  try(var c=SafetyPgFixture.admin()){
   SafetyPgFixture.exec(c,"UPDATE encounter_worklist_index SET updated_at=updated_at-interval '25 hours' WHERE encounter_id=?",old);
  }
  return old;
 }
 @Test void theHospitalsOwnHoursContinueAnOlderVisit()throws Exception{
  UUID old=visitOf25HoursAgo();
  reuseHours(f.fac,48);
  assertEquals(old,opener(DAY).open(doctor,UUID.randomUUID(),patient,null,tick()));
  assertEquals(1,visitsOf(patient));
 }
 @Test void theHoursOfAnotherFacilityChangeNothingHere()throws Exception{
  UUID old=visitOf25HoursAgo();
  reuseHours(f.fac2,48);
  assertNotEquals(old,opener(DAY).open(doctor,UUID.randomUUID(),patient,null,tick()));
  assertEquals(2,visitsOf(patient));
 }
 @Test void aHospitalThatChoosesZeroHoursAlwaysOpensANewVisit()throws Exception{
  UUID earlier=activeVisit();
  reuseHours(f.fac,0);
  assertNotEquals(earlier,opener(DAY).open(doctor,UUID.randomUUID(),patient,null,tick()));
  assertEquals(2,visitsOf(patient));
 }

 @Test void aClosedVisitOnTheTicketIsNeverReopened()throws Exception{
  UUID closed=activeVisit();
  command(closed,"encounter.assign_clinician",Map.of("clinicianId",doctor.actorId().toString()));
  command(closed,"encounter.submit_discharge_plan",Map.of("plan","Synthetic clinician-authored discharge plan"));
  command(closed,"encounter.authorize_discharge",Map.of("authority","Verified responsible clinician attestation"));
  assertEquals(ClinicalCaseCore.Stage.DISCHARGED,stored(closed).stage());
  long revision=stored(closed).revision();
  UUID ticket=UUID.randomUUID();
  UUID visit=opener(DAY).open(doctor,ticket,patient,closed,tick());
  assertEquals(ConsultationVisitOpener.visitFor(ticket),visit);
  assertNotEquals(closed,visit);
  assertEquals(ClinicalCaseCore.Stage.ACTIVE,stored(visit).stage());
  assertEquals(ClinicalCaseCore.Stage.DISCHARGED,stored(closed).stage());
  assertEquals(revision,stored(closed).revision());
  assertEquals(2,visitsOf(patient));
 }

 @Test void withoutCurrentAccessToOpenAVisitNothingIsOpened()throws Exception{
  withheld.add("encounter.provision");
  assertNull(opener(DAY).open(doctor,UUID.randomUUID(),patient,null,tick()));
  assertEquals(0,visitsOf(patient));
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM medicuria_longitudinal_cases_quarantine WHERE patient_id=?",patient));
 }

 @Test void withoutCurrentAccessToReadVisitsNothingIsOpenedOrReturned()throws Exception{
  UUID open=activeVisit();
  long revision=stored(open).revision();
  withheld.add("encounter.read");
  assertNull(opener(DAY).open(doctor,UUID.randomUUID(),patient,null,tick()));
  // Not even the visit the ticket names.
  assertNull(opener(DAY).open(doctor,UUID.randomUUID(),patient,open,tick()));
  withheld.clear();
  assertEquals(revision,stored(open).revision());
  assertEquals(1,visitsOf(patient));
 }

 @Test void twoStartsOfTheSameTicketAtTheSameMomentOpenOneVisit()throws Exception{
  UUID ticket=UUID.randomUUID(),expected=ConsultationVisitOpener.visitFor(ticket);
  ConsultationVisitOpener shared=opener(DAY);
  var pool=Executors.newFixedThreadPool(2);
  var go=new CountDownLatch(1);
  try{
   Callable<UUID> start=()->{go.await();return shared.open(doctor,ticket,patient,null,tick());};
   var one=pool.submit(start);var two=pool.submit(start);
   go.countDown();
   assertEquals(expected,one.get(60,TimeUnit.SECONDS));
   assertEquals(expected,two.get(60,TimeUnit.SECONDS));
  }finally{pool.shutdownNow();}
  assertEquals(ClinicalCaseCore.Stage.ACTIVE,stored(expected).stage());
  assertEquals(1,visitsOf(patient));
  assertEquals(1,indexed(expected,"ACTIVE"));
  // One check-in and one activation, whichever of the two made each.
  assertEquals(1,recorded(expected,"encounter.checkin"));
  assertEquals(1,recorded(expected,"encounter.activate"));
  // And one responsible doctor.
  assertEquals(1,recorded(expected,"encounter.assign_clinician"));
  assertEquals(3,stored(expected).revision());
 }

 @Test void anotherFacilityNeitherReadsNorContinuesThisFacilitysVisit()throws Exception{
  UUID ticket=UUID.randomUUID();
  UUID visit=opener(DAY).open(doctor,ticket,patient,null,tick());
  assertEquals(ConsultationVisitOpener.visitFor(ticket),visit);
  long revision=stored(visit).revision();
  // The same job, with the same patient in its care scope, in another facility of the hospital group.
  var elsewhere=SafetyPgFixture.seeing(f.who(f.tenant,f.fac2,CAPS),patient);
  // As a start of this ticket would be asked for: the ticket, the patient and the visit the ticket names.
  assertNull(opener(DAY).open(elsewhere,ticket,patient,visit,tick()));
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM encounter_worklist_index WHERE facility_id=?",f.fac2));
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM medicuria_longitudinal_cases_quarantine WHERE facility_id=?",f.fac2));
  // For a ticket of its own, the other facility is not offered this facility's open visit.
  UUID own=opener(DAY).open(elsewhere,UUID.randomUUID(),patient,null,tick());
  assertNotEquals(visit,own);
  // This facility's visit is as it was, and remains its only one.
  assertEquals(revision,stored(visit).revision());
  assertEquals(1,SafetyPgFixture.count("SELECT count(*) FROM encounter_worklist_index WHERE facility_id=? AND patient_id=?",f.fac,patient));
  assertEquals(3,SafetyPgFixture.count("SELECT count(*) FROM medicuria_longitudinal_events_quarantine WHERE facility_id=? AND patient_id=?",f.fac,patient));
 }

 @Test void theReuseWindowSettingIsAWholeNumberOfHoursFromZeroToSevenHundredAndTwenty(){
  assertEquals(Duration.ofHours(24),ConsultationVisitOpener.reuseWindow(null));
  assertEquals(Duration.ofHours(24),ConsultationVisitOpener.reuseWindow(""));
  assertEquals(Duration.ofHours(24),ConsultationVisitOpener.reuseWindow("   "));
  assertEquals(Duration.ZERO,ConsultationVisitOpener.reuseWindow("0"));
  assertEquals(Duration.ofHours(720),ConsultationVisitOpener.reuseWindow("720"));
  for(String refused:List.of("721","-1","abc"))assertThrows(IllegalArgumentException.class,()->ConsultationVisitOpener.reuseWindow(refused),refused);
 }

 // ---- Starting a consultation never fails because of its visit (review finding of 2026-12-12, kept as regression tests).

 /**
  * Both composition roots give the opener the M01 patient gate (PatientExistence.requireActive). It refuses with PatientIdentityJdbc.Refused, which is
  * not a SecurityException; the opener used to let it through and the Start that asked answered 503 service_unavailable. A caller who may not open
  * a visit gets no visit and the consultation still starts. Here the gate refuses because the doctor does not hold patient:read; a merged patient
  * identity takes the same path.
  */
 @Test void aRefusalByThePatientGateOpensNothingAndIsNotAFailure()throws Exception{
  GatedPlacementGuard.PatientGate register=(a,p)->new org.medicuria.registration.PatientExistence(()->f.scoped(a).open()).requireActive(a,p);
  assertFalse(doctor.capabilities().contains("patient:read"));
  assertNull(opener(register,DAY).open(doctor,UUID.randomUUID(),patient,null,tick()));
  assertEquals(0,visitsOf(patient));
  assertEquals(0,SafetyPgFixture.count("SELECT count(*) FROM medicuria_longitudinal_cases_quarantine WHERE patient_id=?",patient));
 }

 @Test void aVisitIndexThatCannotBeReadOpensNothingAndIsNotAFailure()throws Exception{
  var down=new ConsultationVisitOpener(provisioning,gateway,(a,p,cap,t)->Optional.of(proof(a,p,t)),GatedPlacementGuard.PatientGate.NONE,
    a->()->{throw new java.sql.SQLException("synthetic outage of the visit index");},DAY);
  assertNull(down.open(doctor,UUID.randomUUID(),patient,null,tick()));
  assertEquals(0,visitsOf(patient));
 }

 @Test void anAccessSourceThatFailsOpensNothingAndIsNotAFailure()throws Exception{
  var failing=new ConsultationVisitOpener(provisioning,gateway,(a,p,cap,t)->{throw new IllegalStateException("synthetic outage of the access source");},
    GatedPlacementGuard.PatientGate.NONE,a->f.scoped(a),DAY);
  assertNull(failing.open(doctor,UUID.randomUUID(),patient,null,tick()));
  assertEquals(0,visitsOf(patient));
 }

 /** The server clock has nanoseconds; a visit's stored times keep microseconds. The start time is cut to what the store returns unchanged. */
 @Test void aStartTimeWithNanosecondsOpensTheVisitAndASecondAskFindsIt()throws Exception{
  UUID ticket=UUID.randomUUID();
  Instant precise=tick().plusNanos(789);
  UUID visit=opener(DAY).open(doctor,ticket,patient,null,precise);
  assertEquals(ConsultationVisitOpener.visitFor(ticket),visit);
  assertEquals(ClinicalCaseCore.Stage.ACTIVE,stored(visit).stage());
  assertEquals(visit,opener(DAY).open(doctor,ticket,patient,null,tick().plusNanos(123)));
  assertEquals(1,visitsOf(patient));
  assertEquals(1,recorded(visit,"encounter.checkin"));
  assertEquals(1,recorded(visit,"encounter.activate"));
 }

 /**
  * A stay in hospital is not a consultation visit. A visit has no stored class; an approved admission on its summary is what tells an inpatient
  * stay apart, so an open visit whose admission was approved is not continued when it is only found by looking for the patient's open visits.
  */
 @Test void anOpenVisitWhoseAdmissionWasApprovedIsNotContinuedAsTheConsultationVisit()throws Exception{
  UUID stay=activeVisit();
  command(stay,"encounter.request_admission",Map.of("reason","Synthetic admission"));
  // Approved by a second person, as the admission rule requires.
  var approver=SafetyPgFixture.seeing(f.who(Set.of("encounter.read","encounter.write","encounter.admission.approve")),patient);
  long requested=stored(stay).revision();
  Instant t=tick();
  gateway.command(approver,proof(approver,patient,t),scope(approver,stay),new ClinicalCaseCore.Command(UUID.randomUUID(),requested,t),"encounter.approve_admission",Map.of(),t);
  assertTrue(stored(stay).admissionApproved());
  long revision=stored(stay).revision();
  UUID ticket=UUID.randomUUID();
  UUID visit=opener(DAY).open(doctor,ticket,patient,null,tick());
  assertEquals(ConsultationVisitOpener.visitFor(ticket),visit);
  assertNotEquals(stay,visit);
  assertEquals(ClinicalCaseCore.Stage.ACTIVE,stored(visit).stage());
  assertEquals(revision,stored(stay).revision(),"the stay was not touched");
  assertEquals(2,visitsOf(patient));
  // The visit staff linked to the ticket is used whatever it is.
  assertEquals(stay,opener(DAY).open(doctor,UUID.randomUUID(),patient,stay,tick()));
  assertEquals(2,visitsOf(patient));
 }

 /** An admission that was only requested has not made the visit a stay: it is still continued. */
 @Test void anOpenVisitWhoseAdmissionWasOnlyRequestedIsStillContinued()throws Exception{
  UUID open=activeVisit();
  command(open,"encounter.request_admission",Map.of("reason","Synthetic admission"));
  assertFalse(stored(open).admissionApproved());
  assertEquals(open,opener(DAY).open(doctor,UUID.randomUUID(),patient,null,tick()));
  assertEquals(1,visitsOf(patient));
 }
 /** The ward and the visit name one doctor: a change on the ward reaches the visit, an accepted handover reaches the ward, and an old page undoes nothing. */
 @Test void theDoctorChosenOnTheWardAnswersForTheVisit()throws Exception{
  UUID visit=opener(DAY).open(doctor,UUID.randomUUID(),patient,null,tick());
  var second=SafetyPgFixture.seeing(f.who(CAPS),patient);
  var ward=SafetyPgFixture.seeing(f.who(union(CAPS,"medication:prescribe","nursing_task:read")),patient);
  var nurse=SafetyPgFixture.seeing(f.who(Set.of("nursing_task:perform","nursing_task:read")),patient);
  var visits=new VisitDoctorChange(gateway,(a,p,cap,t)->Optional.of(proof(a,p,t)));
  // The ward wrote nothing yet: the read names the doctor of the visit beside the empty details.
  try(var c=f.scoped(ward).open()){var read=org.medicuria.wardlist.StayDetails.read(c,ward,visit,patient,null,tick());c.rollback();
   assertNull(read.get("details"));assertEquals(0,read.get("revision"));assertEquals(doctor.actorId().toString(),read.get("visitDoctorId"));}
  UUID command=UUID.randomUUID();
  var first=new org.medicuria.wardlist.StayDetails.Change(command,0,"Synthetic",second.actorId(),"","","FULL_TREATMENT",doctor.actorId(),true);
  assertEquals(1,stay(ward,visit,first,visits).revision());assertEquals(1,responsibleFor(visit,second),"results now go to the doctor chosen on the ward");
  assertTrue(stay(ward,visit,first,visits).replayed());assertEquals(1,recorded(visit,"encounter.change_responsible"),"the repeat changes nothing");
  command(visit,"encounter.change_responsible",Map.of("clinicianId",doctor.actorId().toString()));
  assertEquals(doctor.actorId().toString(),shownDoctor(ward,visit),"an accepted handover shows on the ward");
  var oldPage=new org.medicuria.wardlist.StayDetails.Change(UUID.randomUUID(),1,"Synthetic",second.actorId(),"Soft","","FULL_TREATMENT",second.actorId(),true);
  assertEquals(2,stay(nurse,visit,oldPage,visits).revision());assertEquals(1,responsibleFor(visit,doctor),"saving the diet on an old page does not undo the handover");
  var other=new org.medicuria.wardlist.StayDetails.Change(UUID.randomUUID(),2,"Synthetic",second.actorId(),"Soft","","FULL_TREATMENT",doctor.actorId(),true);
  assertEquals(3,stay(nurse,visit,other,visits).revision(),"whoever may record the details may still name another doctor");
  assertEquals(second.actorId().toString(),shownDoctor(ward,visit),"the ward keeps its own entry");assertEquals(1,responsibleFor(visit,doctor),"but only the right to assign moves the visit");
  var diet=new org.medicuria.wardlist.StayDetails.Change(UUID.randomUUID(),3,"Synthetic",second.actorId(),"Liquid","","FULL_TREATMENT",second.actorId(),true);
  assertEquals(4,stay(ward,visit,diet,visits).revision());assertEquals(1,responsibleFor(visit,doctor),"a diet edit never moves the visit, also by a person who may assign");
  assertEquals(second.actorId().toString(),shownDoctor(ward,visit),"and the ward keeps its own entry");
  assertEquals(doctor.actorId().toString(),String.valueOf(details(ward,visit).get("visitDoctorId")),"the read says who gets the results");
  var settled=new org.medicuria.wardlist.StayDetails.Change(UUID.randomUUID(),4,"Synthetic",second.actorId(),"Liquid","","FULL_TREATMENT",doctor.actorId(),true);
  assertEquals(5,stay(ward,visit,settled,visits).revision());assertEquals(1,responsibleFor(visit,second),"naming the doctor settles it");
  assertFalse(details(ward,visit).containsKey("visitDoctorId"),"one doctor: nothing more to say");
 }
 /** No doctor chosen and the answer lost: the repeat carries the doctor of the visit, which the page has read meanwhile. It is the same command. */
 @Test void anAdmissionRepeatedAfterALostAnswerIsNotRefused()throws Exception{
  UUID visit=opener(DAY).open(doctor,UUID.randomUUID(),patient,null,tick());
  var second=SafetyPgFixture.seeing(f.who(CAPS),patient);
  var ward=SafetyPgFixture.seeing(f.who(union(CAPS,"medication:prescribe","nursing_task:read")),patient);
  var visits=new VisitDoctorChange(gateway,(a,p,cap,t)->Optional.of(proof(a,p,t)));
  UUID command=UUID.randomUUID();
  assertEquals(1,stay(ward,visit,new org.medicuria.wardlist.StayDetails.Change(command,0,"Synthetic",null,"","","FULL_TREATMENT",null,true),visits).revision());
  assertEquals(doctor.actorId().toString(),shownDoctor(ward,visit));
  assertTrue(stay(ward,visit,new org.medicuria.wardlist.StayDetails.Change(command,1,"Synthetic",doctor.actorId(),"","","FULL_TREATMENT",doctor.actorId(),true),visits).replayed());
  var another=new org.medicuria.wardlist.StayDetails.Change(command,1,"Synthetic",second.actorId(),"","","FULL_TREATMENT",doctor.actorId(),true);
  assertEquals("command_id_reused",assertThrows(org.medicuria.wardlist.StayDetails.Refused.class,()->stay(ward,visit,another,visits)).code(),"another doctor is another command");
 }
 private static Set<String> union(Set<String> a,String... more){var s=new HashSet<>(a);s.addAll(List.of(more));return s;}
 private org.medicuria.wardlist.StayDetails.Outcome stay(TrustedAccessContext a,UUID visit,org.medicuria.wardlist.StayDetails.Change ch,VisitDoctorChange visits)throws Exception{
  try(var c=f.scoped(a).open()){
   try{var o=org.medicuria.wardlist.StayDetails.record(c,a,visit,patient,ch,tick(),visits);c.commit();return o;}catch(Exception e){c.rollback();throw e;}
  }
 }
 private Map<?,?> details(TrustedAccessContext a,UUID visit)throws Exception{
  try(var c=f.scoped(a).open()){var read=org.medicuria.wardlist.StayDetails.read(c,a,visit,patient,null,tick());c.rollback();return (Map<?,?>)read.get("details");}
 }
 private String shownDoctor(TrustedAccessContext a,UUID visit)throws Exception{return String.valueOf(details(a,visit).get("responsibleDoctorId"));}
}
