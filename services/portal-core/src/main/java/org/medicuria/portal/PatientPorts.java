package org.medicuria.portal;

import java.time.Instant;
import java.util.*;
import org.springframework.boot.autoconfigure.condition.ConditionalOnMissingBean;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.security.oauth2.jwt.Jwt;
import org.medicuria.portal.Rules.Problem;

/** Seams for everything the patient screens need from OTHER authorities. Every default refuses:
 * patient authentication is P03, consent is M32, slots are M02, billing has no owner yet.
 * Nothing here invents a contract; a real adapter replaces the default bean once the owner publishes it. */
public final class PatientPorts {
 private PatientPorts(){}

 /** Verified patient (or proxy) portal account for the current request, as asserted by P03. */
 public record PatientSession(UUID accountId,UUID cell,UUID facility){
  public PatientSession{Objects.requireNonNull(accountId);Objects.requireNonNull(cell);Objects.requireNonNull(facility);}
 }
 public interface PatientSessionResolver {
  /** Must throw Problem("patient_identity_unverified") when the session cannot be proven. */
  PatientSession resolve(Jwt jwt);
 }
 /** M32 consent cross-check. Return true only on a positive, current consent decision. */
 public interface ConsentPort {
  boolean permits(UUID cell,UUID facility,UUID subject,UUID actingAccount,String scope);
 }
 /** M02 free-slot source. */
 public interface SlotCatalog {
  List<Map<String,Object>> slots(UUID cell,UUID facility,String serviceCode,Instant from,Instant to);
 }
 /** Billing/payment source (owner unknown). */
 public interface BillingSource {
  Map<String,Object> statement(UUID cell,UUID facility,UUID subject);
  /** paymentKey is the caller's Idempotency-Key: an implementation must start at most one payment per key, so a retry or double click never pays twice. */
  Map<String,Object> startPayment(UUID cell,UUID facility,UUID subject,String invoiceRef,UUID paymentKey);
 }

 /** Hospital display names for currency codes: the M19 facility setting "currency_display_names" ({code,en,fr}), for this cell and facility only.
  * No other setting is read. An empty list means the portal shows the ISO 4217 code, which is a safe display, so the default does not refuse. */
 public interface CurrencyNamesSource {
  List<Map<String,String>> names(UUID cell,UUID facility);
 }

 /** M03 calling (clinical-core V490): the patient's queue number today and the call to act on now ("queue number N, please go to door X").
  * Answer: {"queueNumber":n|null,"call":{"stage","queueNumber","door","outcome","calledAt"}|null}. Numbers and doors only, no clinical content.
  * The adapter reads clinical-core GET /api/v1/triage/queue-calls/patients/{patientId} with the portal's service identity (queue:patient_status)
  * and must map the portal subject to the M01 patient id; until it is configured the default refuses (queue_status_unavailable). */
 public interface QueueStatusSource {
  Map<String,Object> status(UUID cell,UUID facility,UUID subject);
  QueueStatusSource UNAVAILABLE=(c,f,s)->{throw new Problem("queue_status_unavailable");};
 }

 /** M02 scheduling: the subject's booked appointments (past and cancelled included), read through scheduling's api.
  * Each row: id, serviceCode, status, at (ISO instant). Until an adapter is configured it refuses, and the portal shows its own requests. */
 /** M32 consent before a release to the patient portal. Throws Problem consent_not_given or consent_check_unavailable; never guesses. */
 public interface ReleaseConsentSource {
  void require(UUID cell,UUID facility,UUID subject);
  ReleaseConsentSource UNAVAILABLE=(c,f,s)->{throw new Problem("consent_check_unavailable");};
 }
 public interface AppointmentHistorySource {
  List<Map<String,Object>> history(UUID cell,UUID facility,UUID subject);
  AppointmentHistorySource UNAVAILABLE=(c,f,s)->{throw new Problem("scheduling_history_unavailable");};
 }

 /** M02 scheduling: cancels the booking behind a confirmed portal appointment. Returning means the booking is cancelled, now or earlier; every doubt is
  * a Problem: booking_not_cancellable (the visit has started or is over) or booking_cancel_unavailable (scheduling did not cancel it). */
 @FunctionalInterface public interface BookingCancelSource {
  void cancel(UUID cell,UUID facility,UUID subject,UUID appointment);
  /** No scheduling connection at this hospital: there is no booking the portal could reach, and staff free the place themselves. */
  BookingCancelSource NOT_CONNECTED=(c,f,s,a)->{};
 }

 @Configuration(proxyBeanMethods=false)
 public static class Defaults {
  @Bean @ConditionalOnMissingBean QueueStatusSource unavailableQueueStatus(){return QueueStatusSource.UNAVAILABLE;}
  /** Refuses unless MEDICURIA_PORTAL_PATIENT_SESSION=token. With it, the patient is whoever the sign-in service proved: see {@link #tokenSession}. */
  @Bean @ConditionalOnMissingBean PatientSessionResolver refusingPatientSession(){
   if("token".equals(System.getenv("MEDICURIA_PORTAL_PATIENT_SESSION"))){
    java.time.Clock clock=java.time.Clock.systemUTC();
    return jwt->tokenSession(jwt,clock.instant());
   }
   return jwt->{throw new Problem("patient_identity_unverified");};
  }
  static final String SELF_PERMISSION="patient.self";
  /** The token is already verified (signature, issuer, portal audience) by the resource server. It must be a patient token: subject is the portal
   * account id, cell and facility are named, the only permission is patient.self (never a staff grant) and the grant is short-lived (900 s at most).
   * Whether the account is ACTIVE, and what it may open, stays with PatientStore (account status, proxy grants, consent). */
  static PatientSession tokenSession(Jwt jwt,Instant now){
   try{
    if(jwt==null)throw new Problem("patient_identity_unverified");
    List<String> grants=jwt.getClaimAsStringList("medicuria_permissions");
    if(grants==null||grants.size()!=1||!SELF_PERMISSION.equals(grants.get(0)))throw new Problem("patient_identity_unverified");
    Number until=jwt.getClaim("medicuria_grant_expires");
    long sec=now.getEpochSecond();
    if(until==null||until.longValue()<=sec||until.longValue()>sec+900)throw new Problem("patient_identity_unverified");
    return new PatientSession(UUID.fromString(jwt.getSubject()),UUID.fromString(jwt.getClaimAsString("medicuria_cell")),
     UUID.fromString(jwt.getClaimAsString("medicuria_facility")));
   }catch(IllegalArgumentException|NullPointerException e){throw new Problem("patient_identity_unverified");}
  }
  @Bean @ConditionalOnMissingBean ConsentPort recordedConsent(org.springframework.jdbc.core.JdbcTemplate jdbc){return new RecordedConsent(jdbc);}
  /** For a deployment or a test without a consent source. */
  ConsentPort refusingConsent(){return (c,f,s,a,sc)->false;}
  @Bean @ConditionalOnMissingBean SlotCatalog unavailableSlots(){
   return (c,f,s,from,to)->{throw new Problem("slots_unavailable");};
  }
  /** Facility time zone owned by M02 (M02-S05), read with MEDICURIA_PORTAL_SCHEDULING_*; MEDICURIA_PORTAL_FACILITY_ZONE is only the fallback. Blank: no zone. */
  @Bean @ConditionalOnMissingBean FacilityZones portalFacilityZones(@org.springframework.beans.factory.annotation.Value("${medicuria.portal.facility-zone:}")String zone,java.time.Clock clock){
   return FacilityZones.from(System.getenv(),"MEDICURIA_PORTAL_",zone,clock);
  }
  /** Until an approved portal-to-operations read exists, no names are known and the portal shows currency codes. */
  @Bean @ConditionalOnMissingBean CurrencyNamesSource noCurrencyNames(){return (c,f)->List.of();}
  @Bean @ConditionalOnMissingBean BillingSource unavailableBilling(){
   return new BillingSource(){
    public Map<String,Object> statement(UUID c,UUID f,UUID s){throw new Problem("billing_unavailable");}
    public Map<String,Object> startPayment(UUID c,UUID f,UUID s,String i,UUID k){throw new Problem("billing_unavailable");}
   };
  }
 }
}
