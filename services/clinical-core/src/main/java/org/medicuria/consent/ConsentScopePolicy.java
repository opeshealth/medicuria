package org.medicuria.consent;
import java.time.Instant;import java.util.*;
/**
 * Does one consent record cover this use, now? True only when tenant, facility, patient, purpose and operation all match, the record is in force, and
 * its revocation state was checked recently enough. Anything missing or in doubt is false. It reads no database and does not decide exceptions on
 * another legal basis. The running service does not call it: only its unit test does.
 */
public final class ConsentScopePolicy {
 public record Grant(UUID tenant,UUID facility,UUID patient,UUID consentId,String purpose,String operation,
                     Instant effectiveAt,Instant expiresAt,Instant revokedAt,long revision,String status) {
  public Grant {
   Objects.requireNonNull(tenant);Objects.requireNonNull(facility);Objects.requireNonNull(patient);Objects.requireNonNull(consentId);
   Objects.requireNonNull(purpose);Objects.requireNonNull(operation);Objects.requireNonNull(effectiveAt);Objects.requireNonNull(expiresAt);
   if(!expiresAt.isAfter(effectiveAt)||revision<1||!Set.of("ACTIVE","REVOKED","EXPIRED").contains(status))
    throw new IllegalArgumentException("Invalid consent record");
  }
 }
 /** Every condition must hold; there is no partial match and no default. */
 public static boolean allows(Grant grant,UUID tenant,UUID facility,UUID patient,String purpose,String operation,Instant now,boolean revocationFresh) {
  if(grant==null||tenant==null||facility==null||patient==null||purpose==null||operation==null||now==null||!revocationFresh)return false;
  return grant.tenant().equals(tenant)&&grant.facility().equals(facility)&&grant.patient().equals(patient)
   &&grant.purpose().equals(purpose)&&grant.operation().equals(operation)
   &&"ACTIVE".equals(grant.status())&&grant.revokedAt()==null
   &&!now.isBefore(grant.effectiveAt())&&now.isBefore(grant.expiresAt());
 }
}
