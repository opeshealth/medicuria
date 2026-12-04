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

 @Configuration(proxyBeanMethods=false)
 public static class Defaults {
  @Bean @ConditionalOnMissingBean PatientSessionResolver refusingPatientSession(){
   return jwt->{throw new Problem("patient_identity_unverified");};
  }
  @Bean @ConditionalOnMissingBean ConsentPort refusingConsent(){return (c,f,s,a,sc)->false;}
  @Bean @ConditionalOnMissingBean SlotCatalog unavailableSlots(){
   return (c,f,s,from,to)->{throw new Problem("slots_unavailable");};
  }
  /** Facility time zone owned by M02 (M02-S05), read with MEDICURIA_PORTAL_SCHEDULING_*; MEDICURIA_PORTAL_FACILITY_ZONE is only the fallback. Blank: no zone. */
  @Bean @ConditionalOnMissingBean FacilityZones portalFacilityZones(@org.springframework.beans.factory.annotation.Value("${medicuria.portal.facility-zone:}")String zone,java.time.Clock clock){
   return FacilityZones.from(System.getenv(),"MEDICURIA_PORTAL_",zone,clock);
  }
  @Bean @ConditionalOnMissingBean BillingSource unavailableBilling(){
   return new BillingSource(){
    public Map<String,Object> statement(UUID c,UUID f,UUID s){throw new Problem("billing_unavailable");}
    public Map<String,Object> startPayment(UUID c,UUID f,UUID s,String i,UUID k){throw new Problem("billing_unavailable");}
   };
  }
 }
}
