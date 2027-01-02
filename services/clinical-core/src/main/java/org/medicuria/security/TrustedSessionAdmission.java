package org.medicuria.security;
import java.time.Instant;import java.util.*;
/**
 * P03-B0004 adapter admission boundary. IdentityVerifier MUST perform real
 * cryptographic OIDC validation (issuer, audience, algorithm, signature, key
 * rotation, nonce/session, exp/nbf, revocation). Implementations: PinnedJwksVerifier (production) and a test-only verifier that lives with the tests.
 * Claims from an HTTP body/header MUST NOT be passed as a verified identity.
 */
public final class TrustedSessionAdmission {
 public record VerifiedIdentity(String issuer,String audience,UUID actor,UUID tenant,UUID facility,
                                Instant issuedAt,Instant expiresAt,boolean mfa,boolean revoked,ModulesOff modulesOff,Set<String> jobs) {
  public VerifiedIdentity(String issuer,String audience,UUID actor,UUID tenant,UUID facility,Instant issuedAt,Instant expiresAt,boolean mfa,boolean revoked,ModulesOff modulesOff){
   this(issuer,audience,actor,tenant,facility,issuedAt,expiresAt,mfa,revoked,modulesOff,Set.of());
  }
  public VerifiedIdentity(String issuer,String audience,UUID actor,UUID tenant,UUID facility,Instant issuedAt,Instant expiresAt,boolean mfa,boolean revoked){
   this(issuer,audience,actor,tenant,facility,issuedAt,expiresAt,mfa,revoked,ModulesOff.NONE);
  }
  public VerifiedIdentity {
   Objects.requireNonNull(modulesOff);jobs=Set.copyOf(jobs);
   Objects.requireNonNull(issuer);Objects.requireNonNull(audience);Objects.requireNonNull(actor);
   Objects.requireNonNull(tenant);Objects.requireNonNull(facility);
   Objects.requireNonNull(issuedAt);Objects.requireNonNull(expiresAt);
  }
 }
 @FunctionalInterface public interface IdentityVerifier { Optional<VerifiedIdentity> verifyOpaqueBearer(String bearer); }
 @FunctionalInterface public interface PrivilegeSource { Optional<Privileges> forVerifiedIdentity(VerifiedIdentity identity); }
 /**
  * A privilege source that is its own epoch fence and gives no privileges to anybody its fence refuses. When one object is both, the fence is
  * not asked separately: the privilege answer already holds it, and the person's rights are read once per request instead of twice.
  */
 public interface FencedPrivilegeSource extends PrivilegeSource,SessionEpochFence {}
 public record Privileges(Set<String> capabilities,Set<UUID> patientIds,boolean facilityActive,boolean shiftActive) {
  public Privileges {capabilities=Set.copyOf(capabilities);patientIds=FacilityPatients.unchangeable(patientIds);}
 }
 private final IdentityVerifier verifier;private final PrivilegeSource privileges;
 private final String issuer,audience;
 private final SessionEpochFence epochFence;private final boolean singleFactorAdmitted;
 public TrustedSessionAdmission(IdentityVerifier verifier,PrivilegeSource privileges,String issuer,String audience) {
  this(verifier,privileges,issuer,audience,(id,now)->true);
 }
 /** A live backend MUST use this overload with authoritative revocation checks. */
 public TrustedSessionAdmission(IdentityVerifier verifier,PrivilegeSource privileges,String issuer,String audience,SessionEpochFence epochFence){
  this(verifier,privileges,issuer,audience,epochFence,false);
 }
 /** singleFactorAdmitted: the hospital lets in a sign-in that says it was one factor (staff ID with a password or PIN). Without it such a sign-in is refused. */
 public TrustedSessionAdmission(IdentityVerifier verifier,PrivilegeSource privileges,String issuer,String audience,SessionEpochFence epochFence,boolean singleFactorAdmitted){
  this.singleFactorAdmitted=singleFactorAdmitted;
  this.verifier=Objects.requireNonNull(verifier);this.privileges=Objects.requireNonNull(privileges);
  this.epochFence=Objects.requireNonNull(epochFence);
  if(issuer==null||issuer.isBlank()||audience==null||audience.isBlank())throw new IllegalArgumentException("Missing trust pins");
  this.issuer=issuer;this.audience=audience;
 }
 /**
  * Turns a bearer into the caller's context. Refuses another issuer or audience, a revoked or expired token, one that lives over an hour,
  * a changed session epoch, and a person without a running grant: always the same empty answer (HTTP 401).
  * @throws AdmissionUnavailable when the check itself failed (database, time limit, keys). Nobody is let in, and the handler answers 503.
  */
 public Optional<TrustedAccessContext> admit(String opaqueBearer,Instant serverNow) {
  if(opaqueBearer==null||opaqueBearer.length()<16||opaqueBearer.length()>8192||serverNow==null)return Optional.empty();
  try {
   var checked=verifier.verifyOpaqueBearer(opaqueBearer);
   if(checked==null||checked.isEmpty())return Optional.empty();
   var c=checked.get();
   if(!issuer.equals(c.issuer())||!audience.equals(c.audience())||!(c.mfa()||singleFactorAdmitted)||c.revoked()
      ||serverNow.isBefore(c.issuedAt())||!serverNow.isBefore(c.expiresAt())
      ||c.expiresAt().isAfter(c.issuedAt().plusSeconds(3600)))return Optional.empty();
   if(!(epochFence==privileges&&privileges instanceof FencedPrivilegeSource)&&!epochFence.current(c,serverNow))return Optional.empty();
   var grants=privileges.forVerifiedIdentity(c);
   if(grants==null||grants.isEmpty()||!grants.get().facilityActive()||!grants.get().shiftActive())return Optional.empty();
   return Optional.of(new TrustedAccessContext(c.tenant(),c.facility(),c.actor(),c.modulesOff().left(grants.get().capabilities()),grants.get().patientIds(),c.jobs()));
  } catch(AdmissionUnavailable e){throw e;}
    // An inner fault says nothing about the session, so it is never turned into "not signed in".
    catch(RuntimeException e){throw new AdmissionUnavailable("admission",e);}
 }
}
