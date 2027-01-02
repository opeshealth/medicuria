package org.medicuria.testdeployment;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.security.*;

/**
 * TEST-ONLY identity verifier. It is NOT an OIDC client: there is no discovery, no JWKS fetch and no network. It accepts exactly one thing: a compact
 * RS256 JWS signed by the single synthetic test issuer key that the operator pinned (public modulus + RFC 7638 thumbprint) in the process
 * configuration. Everything else (alg none, other keys, other issuers, other audiences, real-IdP tokens, expired/future tokens, missing
 * {@code synthetic:true}, no MFA claim, unknown claims, non-canonical ids) returns empty, so the admission boundary answers 401.
 * It reuses the repository's strict primitives (OidcCompactEnvelope, OidcSignedPayload, OidcProtectedHeaderFence, OidcKeyRotationFence,
 * OidcTemporalFence) rather than re-implementing signature checks. The name is deliberately conspicuous so it cannot be mistaken for production.
 */
public final class SyntheticTestIdentityVerifier implements TrustedSessionAdmission.IdentityVerifier {
 static final Set<String> CLAIMS=Set.of("iss","aud","sub","tenant_id","facility_id","jti","iat","nbf","exp","auth_time","mfa","synthetic");
 /** The longest a sign-in may last (the staff sign-in's own setting goes up to 24 hours; the issuer ends a session at the hospital's value). */
 static final Duration LONGEST_SIGN_IN=Duration.ofHours(24);
 private final String issuer,audience;private final OidcTrustedRsaJwk key;private final OidcKeyRotationFence rotation;private final Clock clock;

 public SyntheticTestIdentityVerifier(SyntheticDeploymentConfig cfg,Clock clock,Instant keyValidUntil){
  SyntheticDeploymentConfig.requireSyntheticIssuer(cfg);
  this.issuer=cfg.issuer();this.audience=cfg.audience();this.clock=Objects.requireNonNull(clock);
  this.key=new OidcTrustedRsaJwk(cfg.issuerKid(),cfg.issuerModulus(),java.math.BigInteger.valueOf(65537),cfg.issuerThumbprint());
  this.rotation=new OidcKeyRotationFence(List.of(new OidcKeyRotationFence.KeyRecord(cfg.issuerKid(),Instant.EPOCH,Objects.requireNonNull(keyValidUntil),false)));
 }
 private static UUID canonical(Object o){
  if(!(o instanceof String s))throw new IllegalArgumentException("uuid");UUID u=UUID.fromString(s);if(!u.toString().equals(s))throw new IllegalArgumentException("uuid");return u;
 }
 private static Instant instant(Object o){if(!(o instanceof Long l)||l<0||l>4_102_444_800L)throw new IllegalArgumentException("time");return Instant.ofEpochSecond(l);}

 /** The identity in a token of the test issuer, or empty. All claims must be present, none may be added but medicuria_modules_off and medicuria_jobs. */
 @Override public Optional<TrustedSessionAdmission.VerifiedIdentity> verifyOpaqueBearer(String bearer){
  try{
   Instant now=clock.instant();
   var parts=OidcCompactEnvelope.parse(bearer);if(parts.isEmpty())return Optional.empty();
   byte[] headerBytes=parts.get().header();
   Map<String,Object> header=PatientRegistryHttpHandler.parse(headerBytes);
   Optional<byte[]> payloadBytes=OidcSignedPayload.verify(bearer,headerBytes,header,key,rotation,now);
   if(payloadBytes.isEmpty())return Optional.empty();
   Map<String,Object> c=org.medicuria.http.StrictJson.parse(payloadBytes.get(),16,ModulesOff.MAX_TEXT,Set.of(),HeldJobs.LISTS);
   // The two claims that may be missing: one is there only while a clinical module is switched off, the other only for a person with a named job.
   ModulesOff modulesOff=ModulesOff.parse(c.remove(ModulesOff.CLAIM));
   Set<String> jobs=HeldJobs.parse(c.remove(HeldJobs.CLAIM));
   if(!c.keySet().equals(CLAIMS))return Optional.empty();
   if(!issuer.equals(c.get("iss"))||!audience.equals(c.get("aud")))return Optional.empty();
   // Staff sign in with a staff ID and a password or PIN: one factor. The token says so truthfully; it must say it, but either answer is admitted.
   if(!Boolean.TRUE.equals(c.get("synthetic"))||!(c.get("mfa") instanceof Boolean))return Optional.empty();
   if(!(c.get("jti") instanceof String jti)||!jti.matches("[A-Za-z0-9_-]{12,128}"))return Optional.empty();
   Instant iat=instant(c.get("iat")),nbf=instant(c.get("nbf")),exp=instant(c.get("exp")),auth=instant(c.get("auth_time"));
   if(!OidcTemporalFence.current(iat,nbf,exp,auth,now,LONGEST_SIGN_IN)||now.isBefore(nbf))return Optional.empty();
   return Optional.of(new TrustedSessionAdmission.VerifiedIdentity(issuer,audience,canonical(c.get("sub")),canonical(c.get("tenant_id")),canonical(c.get("facility_id")),iat,exp,true,false,modulesOff,jobs));
  }catch(RuntimeException e){return Optional.empty();}
 }
 static byte[] utf8(String s){return s.getBytes(StandardCharsets.UTF_8);}
}
