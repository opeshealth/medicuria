package org.medicuria.triage;

import static org.junit.jupiter.api.Assertions.*;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.*;
import org.junit.jupiter.api.Test;

/** Request rules of patient arrivals (V484) that need no database: routes, answer validation, the self check-in identity and the rate limit. */
class ConsultationArrivalHttpHandlerTest {
 private static final UUID Q1=UUID.fromString("11111111-1111-4111-8111-111111111111"),Q2=UUID.fromString("22222222-2222-4222-8222-222222222222"),
  Q3=UUID.fromString("33333333-3333-4333-8333-333333333333");
 private static final List<ConsultationArrivals.Question> QUESTIONS=List.of(
  new ConsultationArrivals.Question(Q1,null,1,"Reason for the visit","Motif de la visite","TEXT",List.of(),true,true,1),
  new ConsultationArrivals.Question(Q2,null,2,"First visit?","Première visite ?","YES_NO",List.of(),false,true,1),
  new ConsultationArrivals.Question(Q3,null,3,"Insurance","Assurance","CHOICE",List.of(new ConsultationArrivals.Choice("None","Aucune"),new ConsultationArrivals.Choice("Private","Privée")),false,true,1));
 private static Map<String,Object> answer(UUID q,String v){var m=new LinkedHashMap<String,Object>();m.put("questionId",q.toString());m.put("value",v);return m;}

 /** The server step rule for the day counts mirrors the web stepOf (ReceptionPages.tsx) case by case. */
 @Test void dayCountStepsFollowTheReceptionStepRule(){
  assertEquals("TO_CONFIRM",ConsultationArrivals.stepOf("AWAITING_IDENTITY",null,null,null));
  assertEquals("TO_CONFIRM",ConsultationArrivals.stepOf("AWAITING_IDENTITY","AWAITING_PAYMENT",null,"AWAITING_PAYMENT"),"not identified yet wins over the hold");
  assertEquals("REMOVED",ConsultationArrivals.stepOf("CANCELLED",null,"WAITING",null));
  assertEquals("REMOVED",ConsultationArrivals.stepOf("REGISTERED","QUEUED","REMOVED",null));
  assertEquals("AT_CASHIER",ConsultationArrivals.stepOf("REGISTERED","AWAITING_PAYMENT",null,"AWAITING_PAYMENT"));
  assertEquals("AT_CASHIER",ConsultationArrivals.stepOf("REGISTERED","QUEUED","WAITING","AWAITING_PAYMENT"));
  assertEquals("CALLED",ConsultationArrivals.stepOf("REGISTERED","QUEUED","CALLED",null));
  assertEquals("SEEN",ConsultationArrivals.stepOf("REGISTERED","QUEUED","IN_CONSULTATION","AWAITING_PAYMENT"));
  assertEquals("SEEN",ConsultationArrivals.stepOf("REGISTERED","QUEUED","COMPLETED",null));
  assertEquals("WAITING",ConsultationArrivals.stepOf("REGISTERED","AWAITING_TRIAGE",null,null));
  assertEquals("WAITING",ConsultationArrivals.stepOf("REGISTERED","AWAITING_VITALS",null,null));
  assertEquals("WAITING",ConsultationArrivals.stepOf("REGISTERED",null,null,null));
 }

 /** Reception links a patient with its own permission; the hospital scope and the consent proof still decide, and no job gains triage:read. */
 @Test void linkingAPatientAsksForProofOfThePermissionTheCallerUses(){
  UUID patient=UUID.randomUUID(),other=UUID.randomUUID();
  var asked=new ArrayList<String>();
  org.medicuria.longitudinal.LongitudinalHttpHandler.ClinicalEvidenceSource granted=(a,p,c,now)->{asked.add(c);return Optional.of(new org.medicuria.security.TrustedClinicalAccessEvidence(
   a.tenantId(),a.facilityId(),a.actorId(),p,now.minusSeconds(1),now.plusSeconds(60),true,true,true,true,true,true,true,a.capabilities()));};
  org.medicuria.longitudinal.LongitudinalHttpHandler.ClinicalEvidenceSource refused=(a,p,c,now)->Optional.empty();
  Instant now=Instant.parse("2026-12-20T10:00:00Z");
  assertTrue(ConsultationArrivalHttpHandler.covered(granted,caller(patient,"consultation:arrival","triage:intake"),patient,now));
  assertTrue(ConsultationArrivalHttpHandler.covered(granted,caller(patient,"patient:register"),patient,now));
  assertTrue(ConsultationArrivalHttpHandler.covered(granted,caller(patient,"triage:read","triage:intake"),patient,now));
  assertEquals(List.of("triage:intake","patient:register","triage:read"),asked);
  assertFalse(ConsultationArrivalHttpHandler.covered(granted,caller(patient,"triage:intake"),other,now),"outside the caller's patient scope");
  assertFalse(ConsultationArrivalHttpHandler.covered(refused,caller(patient,"triage:intake"),patient,now),"no consent or legal basis");
  assertFalse(ConsultationArrivalHttpHandler.covered(granted,caller(patient,"consultation:arrival"),patient,now),"no permission to link a patient");
  assertEquals(3,asked.size(),"no proof is requested for the callers refused before it");
 }
 private static org.medicuria.security.TrustedAccessContext caller(UUID patient,String... capabilities){
  return new org.medicuria.security.TrustedAccessContext(UUID.randomUUID(),UUID.randomUUID(),UUID.randomUUID(),Set.of(capabilities),Set.of(patient));
 }

 @Test void routesCoverPublicAndStaffPathsOnly(){
  assertTrue(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals"));
  assertTrue(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/self"));
  assertTrue(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/self/point"));
  assertTrue(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/self/status"));
  assertTrue(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/questions"));
  assertTrue(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/questions/"+Q1));
  assertTrue(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/"+Q1+"/identify"));
  assertTrue(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/"+Q1+"/cancel"));
  assertFalse(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/"+Q1));
  assertFalse(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/self/other"));
  assertFalse(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/AAAAAAAA-1111-4111-8111-111111111111/identify"));
  // The two handlers never claim each other's paths.
  assertFalse(ConsultationHttpHandler.handles("/api/v1/triage/consultation-arrivals"));
  assertFalse(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-queue"));
 }

 @Test void answersAreCheckedAgainstTheFacilityQuestionsAndCopyThePrompt(){
  var out=ConsultationArrivalHttpHandler.answers(List.of(answer(Q1,"Cough"),answer(Q2,"YES"),answer(Q3,"1")),QUESTIONS);
  assertEquals(3,out.size());
  assertEquals("Reason for the visit",out.get(0).promptEn());
  assertEquals("Private",out.get(2).valueEn());
  assertEquals("Privée",out.get(2).valueFr());
 }

 /** V1157: the arrival settings and the appointment route. */
 @Test void appointmentAndSettingsRoutesAreServedAndNothingBelowThem(){
  assertTrue(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/from-appointment"));
  assertTrue(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/settings"));
  assertFalse(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/settings/"+Q1));
  assertFalse(ConsultationArrivalHttpHandler.handles("/api/v1/triage/consultation-arrivals/from-appointment/"+Q1));
  for(String code:List.of("point_required","appointment_not_arrived","appointment_not_today"))assertEquals(409,ConsultationArrivalHttpHandler.status(code));
  assertEquals(503,ConsultationArrivalHttpHandler.status("scheduling_unavailable"));
 }

 /** The registered phone belongs to appointment arrivals only: the confirmed patient's, else the booked one's. */
 @Test void onlyAppointmentArrivalsShowARegisteredPhone(){
  UUID booked=UUID.randomUUID(),confirmed=UUID.randomUUID();
  assertEquals(booked,ConsultationArrivalHttpHandler.phoneOwner("APPOINTMENT",null,booked));
  assertEquals(confirmed,ConsultationArrivalHttpHandler.phoneOwner("APPOINTMENT",confirmed,booked));
  assertNull(ConsultationArrivalHttpHandler.phoneOwner("GATE",confirmed,null));
 }
 /** M01 is not even asked for a caller without patient:attribute-read, or for a patient outside the caller's care scope. */
 @Test void registeredPhonesNeedThePermissionAndTheCareScope(){
  UUID patient=UUID.randomUUID();Instant now=Instant.parse("2026-12-20T10:00:00Z");
  var reads=org.medicuria.registration.api.PatientPhoneReads.over(a->{throw new AssertionError("the store must not be opened");});
  assertEquals(Map.of(),reads.phones(caller(patient,"consultation:arrival","triage:intake"),List.of(patient),now));
  assertEquals(Map.of(),reads.phones(caller(patient,"consultation:arrival","patient:attribute-read"),List.of(UUID.randomUUID()),now));
 }

 @Test void removalReasonsAreCodesAndClinicalWordsStayInScope(){
  assertEquals("PATIENT_LEFT",ConsultationArrivalHttpHandler.removal("REGISTERED","reception:PATIENT_LEFT",false).code());
  assertEquals("MOVED",ConsultationArrivalHttpHandler.removal("REGISTERED","moved to another consultation point",false).code());
  assertEquals("Patient left",ConsultationArrivalHttpHandler.removal("CANCELLED","Patient left",false).text());
  assertEquals("sent home",ConsultationArrivalHttpHandler.removal("REGISTERED","sent home",true).text());
  assertNull(ConsultationArrivalHttpHandler.removal("REGISTERED","sent home",false).text());
  assertNull(ConsultationArrivalHttpHandler.removal("REGISTERED",null,true).code());
 }

 @Test void theServiceToPointMappingIsStrict(){
  assertEquals(Map.of("CARDIO","ROOM_1"),ConsultationArrivalHttpHandler.mapping(List.of("CARDIO=ROOM_1")));
  assertEquals(Map.of(),ConsultationArrivalHttpHandler.mapping(null));
  assertThrows(IllegalArgumentException.class,()->ConsultationArrivalHttpHandler.mapping(List.of("CARDIO")));
  assertThrows(IllegalArgumentException.class,()->ConsultationArrivalHttpHandler.mapping(List.of("CARDIO=ROOM_1","CARDIO=ROOM_2")));
 }

 @Test void aRosterLimitsOnlyTheProfessionsItCovers(){
  UUID d1=UUID.randomUUID(),d2=UUID.randomUUID(),n1=UUID.randomUUID();
  var register=List.of(new ConsultationJdbc.Staff(d1,"DOCTOR","A"),new ConsultationJdbc.Staff(d2,"DOCTOR","B"),new ConsultationJdbc.Staff(n1,"NURSE","C"));
  assertEquals(List.of(d1,n1),PointDutyRoster.limit(register,Set.of(d1)).stream().map(ConsultationJdbc.Staff::staffId).toList());
  var zone=java.time.ZoneId.of("Africa/Douala");
  assertEquals(60,PointDutyRoster.minutesLeft(java.time.Instant.parse("2026-12-20T22:00:00Z"),zone));
  assertEquals(1440,PointDutyRoster.minutesLeft(java.time.Instant.parse("2026-12-19T23:00:00Z"),zone));
 }

 @Test void requiredQuestionMustBeAnswered(){
  var refused=assertThrows(ConsultationJdbc.Refused.class,()->ConsultationArrivalHttpHandler.answers(List.of(answer(Q2,"NO")),QUESTIONS));
  assertEquals("answer_required",refused.code());
  assertEquals(422,ConsultationArrivalHttpHandler.status("answer_required"));
  // A blank answer counts as not answered.
  assertThrows(ConsultationJdbc.Refused.class,()->ConsultationArrivalHttpHandler.answers(List.of(answer(Q1,"  ")),QUESTIONS));
 }

 @Test void noQuestionsConfiguredMeansNoAnswersAccepted(){
  assertEquals(List.of(),ConsultationArrivalHttpHandler.answers(null,List.of()));
  assertThrows(IllegalArgumentException.class,()->ConsultationArrivalHttpHandler.answers(List.of(answer(Q1,"x")),List.of()));
 }

 @Test void malformedAnswersAreRefused(){
  assertThrows(IllegalArgumentException.class,()->ConsultationArrivalHttpHandler.answers(List.of(answer(Q1,"a"),answer(Q2,"MAYBE")),QUESTIONS));
  assertThrows(IllegalArgumentException.class,()->ConsultationArrivalHttpHandler.answers(List.of(answer(Q1,"a"),answer(Q3,"2")),QUESTIONS));
  assertThrows(IllegalArgumentException.class,()->ConsultationArrivalHttpHandler.answers(List.of(answer(Q1,"a"),answer(Q1,"b")),QUESTIONS));
  assertThrows(IllegalArgumentException.class,()->ConsultationArrivalHttpHandler.answers(List.of(answer(UUID.randomUUID(),"a")),QUESTIONS));
  assertThrows(IllegalArgumentException.class,()->ConsultationArrivalHttpHandler.answers(List.of(answer(Q1,"<script>")),QUESTIONS));
 }

 @Test void choicesAndNumbersAreStrict(){
  var choice=new LinkedHashMap<String,Object>();choice.put("en","Yes");choice.put("fr","Oui");
  assertEquals(1,ConsultationArrivalHttpHandler.choices(List.of(choice)).size());
  assertThrows(IllegalArgumentException.class,()->ConsultationArrivalHttpHandler.choices(List.of(Map.of("en","Yes"))));
  assertEquals(3,ConsultationArrivalHttpHandler.integer(Map.of("position",new BigDecimal("3")),"position",1,99));
  assertThrows(IllegalArgumentException.class,()->ConsultationArrivalHttpHandler.integer(Map.of("position",new BigDecimal("3.5")),"position",1,99));
  assertThrows(IllegalArgumentException.class,()->ConsultationArrivalHttpHandler.integer(Map.of("position",new BigDecimal("100")),"position",1,99));
 }

 @Test void phoneAndLanguageAreValidated(){
  assertEquals("+237 6 99 00 00 00",ConsultationArrivalHttpHandler.phone(Map.of("phone","+237 6 99 00 00 00")));
  assertNull(ConsultationArrivalHttpHandler.phone(Map.of()));
  assertThrows(IllegalArgumentException.class,()->ConsultationArrivalHttpHandler.phone(Map.of("phone","call me")));
  assertEquals("fr",ConsultationArrivalHttpHandler.language(Map.of("language","fr")));
  assertThrows(IllegalArgumentException.class,()->ConsultationArrivalHttpHandler.language(Map.of("language","de")));
 }

 @Test void selfCheckInIsFailClosedWithoutConfiguration(){
  var warnings=new ArrayList<String>();
  assertNull(ConsultationArrivalHttpHandler.selfIdentity(k->null,UUID.randomUUID(),warnings));
  assertEquals(1,warnings.size());
  UUID tenant=UUID.randomUUID(),facility=UUID.randomUUID(),actor=UUID.randomUUID();
  var env=Map.of(ConsultationArrivalHttpHandler.SELF_ACTOR,actor.toString(),ConsultationArrivalHttpHandler.SELF_FACILITY,facility.toString());
  var identity=ConsultationArrivalHttpHandler.selfIdentity(env::get,tenant,warnings);
  assertNotNull(identity);
  // The identity holds no capability and no patient: it can only record a ticket at a point named by its QR token.
  assertTrue(identity.capabilities().isEmpty());
  assertTrue(identity.permittedPatientIds().isEmpty());
  assertEquals(facility,identity.facilityId());
 }

 @Test void serviceDayZoneDefaultsToUtcWithAWarning(){
  var warnings=new ArrayList<String>();
  assertEquals("UTC",ConsultationArrivalHttpHandler.zone(k->null,warnings).getId());
  assertEquals(1,warnings.size());
  assertEquals("Africa/Douala",ConsultationArrivalHttpHandler.zone(Map.of(ConsultationArrivalHttpHandler.ZONE,"Africa/Douala")::get,warnings).getId());
 }
 @Test void anAppointmentIsNotSentByItselfToAPointWithoutADoctorWhileAnotherHasOne(){
  UUID a=UUID.randomUUID(),b=UUID.randomUUID(),c=UUID.randomUUID();
  var doctor=List.of(new ConsultationJdbc.Staff(UUID.randomUUID(),"DOCTOR","D"));var nurse=List.of(new ConsultationJdbc.Staff(UUID.randomUUID(),"NURSE","N"));
  java.util.function.Function<List<ConsultationJdbc.Staff>,ConsultationJdbc.Point> at=s->new ConsultationJdbc.Point(a,"A","A","A","",true,1,"q",s);
  var withDoctor=new ConsultationJdbc.Point(b,"B","B","B","",true,1,"q",doctor);var closed=new ConsultationJdbc.Point(c,"C","C","C","",false,1,"q",doctor);
  assertFalse(ConsultationArrivalHttpHandler.seesADoctor(a,List.of(at.apply(nurse),withDoctor)));
  assertTrue(ConsultationArrivalHttpHandler.seesADoctor(b,List.of(at.apply(nurse),withDoctor)));
  assertTrue(ConsultationArrivalHttpHandler.seesADoctor(a,List.of(at.apply(doctor),withDoctor)));
  assertTrue(ConsultationArrivalHttpHandler.seesADoctor(a,List.of(at.apply(List.of()),closed)),"no open point has a doctor: the arrival is never held back");
 }
}
