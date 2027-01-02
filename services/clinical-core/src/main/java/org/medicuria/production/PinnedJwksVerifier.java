package org.medicuria.production;

import java.io.IOException;
import java.io.InputStream;
import java.math.BigInteger;
import java.net.URI;
import java.net.http.*;
import java.time.*;
import java.util.*;
import javax.net.ssl.SSLContext;
import org.medicuria.registration.PatientRegistryHttpHandler;
import org.medicuria.security.*;

/**
 * Production OIDC access-token verifier. The JWKS is fetched over HTTPS from the configured endpoint, but the network is not the trust root: a key is accepted
 * only when its kid is listed in the operator's pin set AND its RFC 7638 thumbprint equals the pinned value. Unpinned keys in the document are ignored; a pinned
 * kid with a different key fails the whole refresh. An IdP key rotation therefore needs a configuration change, on purpose.
 *
 * <p>Token profile (RS256, typ at+jwt, exactly alg/typ/kid in the header; a flat claim object with a string {@code aud}): required
 * iss, aud, sub, tenant_id, facility_id, jti, iat, nbf, exp, auth_time, mfa; optional and ignored azp, sid, scope, client_id; optional medicuria_modules_off ({@link ModulesOff})
 * and medicuria_jobs ({@link HeldJobs}). Anything else is refused.
 * Identifiers must be canonical lower-case UUIDs, mfa must be true and {@link OidcTemporalFence} applies with the configured login-age limit (MEDICURIA_OIDC_MAX_LOGIN_AGE_SECONDS).
 * Tokens are bearer credentials reused across requests, so no jti replay fence applies here; revocation is the roster check on every admission.
 */
public final class PinnedJwksVerifier implements TrustedSessionAdmission.IdentityVerifier {
 @FunctionalInterface public interface JwksFetcher { byte[] fetch(URI uri)throws IOException,InterruptedException; }
 private static final Set<String> REQUIRED=Set.of("iss","aud","sub","tenant_id","facility_id","jti","iat","nbf","exp","auth_time","mfa");
 private static final Set<String> OPTIONAL=Set.of("azp","sid","scope","client_id",ModulesOff.CLAIM,HeldJobs.CLAIM);
 private static final Duration VALIDITY=Duration.ofHours(6);
 private record Keys(OidcPinnedKeyset set,OidcKeyRotationFence rotation,Instant validUntil){}

 private final String issuer,audience;private final URI jwks;private final Map<String,String> pins;private final JwksFetcher fetcher;private final Clock clock;private final Duration maxLoginAge;
 private volatile Keys keys;

 public PinnedJwksVerifier(String issuer,String audience,URI jwks,Map<String,String> pins,JwksFetcher fetcher,Clock clock,Duration maxLoginAge){
  this.issuer=Objects.requireNonNull(issuer);this.audience=Objects.requireNonNull(audience);this.jwks=Objects.requireNonNull(jwks);
  this.pins=Map.copyOf(pins);this.fetcher=Objects.requireNonNull(fetcher);this.clock=Objects.requireNonNull(clock);
  this.maxLoginAge=Objects.requireNonNull(maxLoginAge);
  if(maxLoginAge.isNegative()||maxLoginAge.isZero())throw new IllegalArgumentException("maxLoginAge");
 }

 /** Replaces the keyset. Throws, leaving the previous keyset to run out its validity, when the document is unreachable, malformed or contradicts a pin. */
 public void refresh()throws IOException,InterruptedException{
  Instant now=clock.instant(),until=now.plus(VALIDITY);
  List<OidcTrustedRsaJwk> accepted=new ArrayList<>();
  for(var k:JwksDocument.parse(fetcher.fetch(jwks))){
   String pin=pins.get(k.kid());
   if(pin==null)continue;
   var d=Base64.getUrlDecoder();
   accepted.add(new OidcTrustedRsaJwk(k.kid(),new BigInteger(1,d.decode(k.modulus())),new BigInteger(1,d.decode(k.exponent())),pin));
  }
  if(accepted.isEmpty())throw new IllegalStateException("no pinned key published");
  var records=accepted.stream().map(k->new OidcKeyRotationFence.KeyRecord(k.kid(),now.minusSeconds(1),until,false)).toList();
  keys=new Keys(new OidcPinnedKeyset(accepted,now.minusSeconds(1),until),new OidcKeyRotationFence(records),until);
 }
 /** True while a verified keyset is inside its validity window. */
 public boolean ready(){Keys k=keys;return k!=null&&clock.instant().isBefore(k.validUntil());}

 private static UUID canonical(Object o){
  if(!(o instanceof String s))throw new IllegalArgumentException("uuid");
  UUID u=UUID.fromString(s);
  if(!u.toString().equals(s))throw new IllegalArgumentException("uuid");
  return u;
 }
 private static Instant instant(Object o){
  if(!(o instanceof Long l)||l<0||l>4_102_444_800L)throw new IllegalArgumentException("time");
  return Instant.ofEpochSecond(l);
 }

 /**
  * The verified identity of a bearer token, or empty. No reason is given to the caller: a detail would help someone who tries tokens.
  * @throws AdmissionUnavailable while no valid sign-in keys are held (not fetched yet, or run out): no token can be judged then.
  */
 @Override public Optional<TrustedSessionAdmission.VerifiedIdentity> verifyOpaqueBearer(String bearer){
  Keys k=keys;Instant now=clock.instant();
  if(k==null||!now.isBefore(k.validUntil()))throw new AdmissionUnavailable("sign-in keys",null);
  try{
   var parts=OidcCompactEnvelope.parse(bearer);
   if(parts.isEmpty())return Optional.empty();
   byte[] headerBytes=parts.get().header();
   Map<String,Object> header=PatientRegistryHttpHandler.parse(headerBytes);
   if(!(header.get("kid") instanceof String kid))return Optional.empty();
   var key=k.set().resolve(kid,now,Set.of());
   if(key.isEmpty())return Optional.empty();
   var payload=OidcSignedPayload.verify(bearer,headerBytes,header,key.get(),k.rotation(),now);
   if(payload.isEmpty())return Optional.empty();
   Map<String,Object> c=org.medicuria.http.StrictJson.parse(payload.get(),REQUIRED.size()+OPTIONAL.size(),ModulesOff.MAX_TEXT,Set.of(),HeldJobs.LISTS);
   if(!c.keySet().containsAll(REQUIRED))return Optional.empty();
   for(String name:c.keySet())if(!REQUIRED.contains(name)&&!OPTIONAL.contains(name))return Optional.empty();
   if(!issuer.equals(c.get("iss"))||!audience.equals(c.get("aud"))||!Boolean.TRUE.equals(c.get("mfa")))return Optional.empty();
   if(!(c.get("jti") instanceof String jti)||!jti.matches("[A-Za-z0-9_-]{12,128}"))return Optional.empty();
   Instant iat=instant(c.get("iat")),nbf=instant(c.get("nbf")),exp=instant(c.get("exp")),auth=instant(c.get("auth_time"));
   if(!OidcTemporalFence.current(iat,nbf,exp,auth,now,maxLoginAge)||now.isBefore(nbf))return Optional.empty();
   return Optional.of(new TrustedSessionAdmission.VerifiedIdentity(issuer,audience,canonical(c.get("sub")),canonical(c.get("tenant_id")),canonical(c.get("facility_id")),iat,exp,true,false,ModulesOff.parse(c.get(ModulesOff.CLAIM)),HeldJobs.parse(c.get(HeldJobs.CLAIM))));
  }catch(RuntimeException e){return Optional.empty();}
 }

 /** HTTPS only, no redirects, bounded time and size. */
 public static JwksFetcher https(SSLContext tls){
  HttpClient client=HttpClient.newBuilder().sslContext(tls).followRedirects(HttpClient.Redirect.NEVER).connectTimeout(Duration.ofSeconds(5)).build();
  return uri->{
   if(!"https".equals(uri.getScheme()))throw new IOException("https required");
   HttpResponse<InputStream> r=client.send(HttpRequest.newBuilder(uri).timeout(Duration.ofSeconds(10)).GET().build(),HttpResponse.BodyHandlers.ofInputStream());
   try(InputStream in=r.body()){
    if(r.statusCode()!=200)throw new IOException("jwks status");
    byte[] body=in.readNBytes(262_145);
    if(body.length>262_144)throw new IOException("jwks too large");
    return body;
   }
  };
 }
}
