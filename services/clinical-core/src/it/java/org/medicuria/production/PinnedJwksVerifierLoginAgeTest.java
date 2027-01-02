package org.medicuria.production;

import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.medicuria.security.AdmissionUnavailable;
import org.medicuria.security.OidcTemporalFence;
import static org.junit.jupiter.api.Assertions.*;

/** Login age and token freshness are separate limits: a fresh token from an older login is admitted up to the configured limit and not beyond. No database is needed. */
class PinnedJwksVerifierLoginAgeTest {
 private static final String ISSUER="https://idp.synthetic.invalid/realm",AUDIENCE="medicuria-clinical",KID="pinned-key-0001";
 private static final Instant NOW=Instant.parse("2026-11-09T12:00:00Z");
 private static final Duration LIMIT=Duration.ofSeconds(3600);
 private static KeyPair key;
 private static PinnedJwksVerifier verifier;

 private static String b64(byte[] b){return Base64.getUrlEncoder().withoutPadding().encodeToString(b);}
 private static String modulus(){
  byte[] raw=((RSAPublicKey)key.getPublic()).getModulus().toByteArray();
  return b64(raw[0]==0?Arrays.copyOfRange(raw,1,raw.length):raw);
 }
 @BeforeAll static void keys()throws Exception{
  var gen=KeyPairGenerator.getInstance("RSA");gen.initialize(2048);key=gen.generateKeyPair();
  String thumb=b64(MessageDigest.getInstance("SHA-256").digest(("{\"e\":\"AQAB\",\"kty\":\"RSA\",\"n\":\""+modulus()+"\"}").getBytes(StandardCharsets.UTF_8)));
  byte[] jwks=("{\"keys\":[{\"kty\":\"RSA\",\"use\":\"sig\",\"alg\":\"RS256\",\"kid\":\""+KID+"\",\"n\":\""+modulus()+"\",\"e\":\"AQAB\"}]}").getBytes(StandardCharsets.UTF_8);
  verifier=new PinnedJwksVerifier(ISSUER,AUDIENCE,URI.create(ISSUER+"/jwks"),Map.of(KID,thumb),u->jwks,Clock.fixed(NOW,ZoneOffset.UTC),LIMIT);
  verifier.refresh();
 }
 private static String token(long iatOffset,long expOffset,long authOffset)throws Exception{return token(iatOffset,expOffset,authOffset,"");}
 private static String token(long iatOffset,long expOffset,long authOffset,String more)throws Exception{
  long now=NOW.getEpochSecond();
  String claims="{\"iss\":\""+ISSUER+"\",\"aud\":\""+AUDIENCE+"\",\"sub\":\""+UUID.randomUUID()+"\",\"tenant_id\":\""+UUID.randomUUID()+"\",\"facility_id\":\""+UUID.randomUUID()
   +"\",\"jti\":\""+UUID.randomUUID().toString().replace("-","")+"\",\"iat\":"+(now+iatOffset)+",\"nbf\":"+(now+iatOffset)+",\"exp\":"+(now+expOffset)+",\"auth_time\":"+(now+authOffset)+",\"mfa\":true"+more+"}";
  String header="{\"alg\":\"RS256\",\"typ\":\"at+jwt\",\"kid\":\""+KID+"\"}";
  String input=b64(header.getBytes(StandardCharsets.UTF_8))+"."+b64(claims.getBytes(StandardCharsets.UTF_8));
  var sig=Signature.getInstance("SHA256withRSA");sig.initSign(key.getPrivate());sig.update(input.getBytes(StandardCharsets.US_ASCII));
  return input+"."+b64(sig.sign());
 }
 private static boolean admitted(long iatOffset,long expOffset,long authOffset)throws Exception{return verifier.verifyOpaqueBearer(token(iatOffset,expOffset,authOffset)).isPresent();}

 @Test void aLoginOlderThanTheOldFiveMinutesIsAdmittedWithinTheLimit()throws Exception{
  assertTrue(admitted(0,600,0),"control");
  assertTrue(admitted(0,600,-301));
  assertTrue(admitted(0,600,-600),"an exchange ten minutes after login");
  assertTrue(admitted(-100,500,-940),"a cached token whose login has aged 840 seconds and more");
  assertTrue(admitted(0,600,-3600),"exactly at the limit");
 }
 @Test void aLoginPastTheLimitIsRefused()throws Exception{
  assertFalse(admitted(0,600,-3601));
  assertFalse(admitted(0,600,-86400));
 }
 @Test void theListOfSwitchedOffModulesIsReadFromTheToken()throws Exception{
  assertEquals(org.medicuria.security.ModulesOff.NONE,verifier.verifyOpaqueBearer(token(0,600,0)).orElseThrow().modulesOff());
  var off=verifier.verifyOpaqueBearer(token(0,600,0,",\"medicuria_modules_off\":\"medication: !medication:administer\"")).orElseThrow().modulesOff();
  assertEquals(Set.of("medication:administer","bed:read"),off.left(Set.of("medication:administer","medication:prescribe","bed:read")));
  assertTrue(verifier.verifyOpaqueBearer(token(0,600,0,",\"medicuria_modules_off\":\"*\"")).isEmpty());
 }
 /** The jobs of the person: optional, in one strict form, and never a right. */
 @Test void theJobsOfThePersonAreReadFromTheToken()throws Exception{
  assertEquals(Set.of(),verifier.verifyOpaqueBearer(token(0,600,0)).orElseThrow().jobs(),"an issuer that does not send it yet");
  assertEquals(Set.of("JOB_NURSE","JOB_LABORATORY_SCIENTIST"),verifier.verifyOpaqueBearer(token(0,600,0,",\"medicuria_jobs\":[\"JOB_NURSE\",\"JOB_LABORATORY_SCIENTIST\"]")).orElseThrow().jobs());
  assertTrue(verifier.verifyOpaqueBearer(token(0,600,0,",\"azp\":\"a\",\"sid\":\"b\",\"scope\":\"c\",\"client_id\":\"d\",\"medicuria_modules_off\":\"lab:\",\"medicuria_jobs\":[\"JOB_NURSE\"]")).isPresent(),"every optional claim at once");
  StringBuilder twenty=new StringBuilder("\"JOB_0\"");for(int i=1;i<20;i++)twenty.append(",\"JOB_").append(i).append('"');
  assertEquals(20,verifier.verifyOpaqueBearer(token(0,600,0,",\"medicuria_jobs\":["+twenty+"]")).orElseThrow().jobs().size());
  for(String bad:List.of("\"JOB_NURSE\"","[]","[\"job_nurse\"]","[\"AB\"]","[\"JOB_NURSE\",\"JOB_NURSE\"]","[1]","[\"*\"]","[\"A"+"B".repeat(48)+"\"]","["+twenty+",\"JOB_20\"]"))
   assertTrue(verifier.verifyOpaqueBearer(token(0,600,0,",\"medicuria_jobs\":"+bad)).isEmpty(),bad);
  assertTrue(verifier.verifyOpaqueBearer(token(0,600,0,",\"scope\":[\"JOB_NURSE\"]")).isEmpty(),"no other claim may be a list");
 }
 /** No keys, or keys that have run out, say nothing about the token: 503 and not "signed out". A bad token is still refused once there are keys. */
 @Test void withoutValidKeysNoTokenIsJudged()throws Exception{
  String token=token(0,600,0);
  var none=new PinnedJwksVerifier(ISSUER,AUDIENCE,URI.create(ISSUER+"/jwks"),Map.of(KID,"pin"),u->{throw new java.io.IOException("issuer down");},Clock.fixed(NOW,ZoneOffset.UTC),LIMIT);
  assertThrows(java.io.IOException.class,none::refresh);
  assertThrows(AdmissionUnavailable.class,()->none.verifyOpaqueBearer(token));
  assertTrue(verifier.verifyOpaqueBearer("not-a-token-but-long-enough").isEmpty());
 }
 @Test void aFutureAuthTimeIsRefused()throws Exception{
  assertFalse(admitted(0,600,1),"after now and after iat");
  assertFalse(admitted(0,600,60));
  assertFalse(admitted(20,600,10),"before a slightly future iat but still after now");
 }
 @Test void tokenFreshnessIsUnchangedByAnAgedLogin()throws Exception{
  assertFalse(admitted(-700,-1,-700),"expired");
  assertFalse(admitted(-10,0,-10),"expires now");
  assertFalse(admitted(0,3601,0),"lifetime over one hour");
  assertFalse(admitted(31,600,0),"issued beyond the skew");
 }
 @Test void theLimitIsRequiredAndPositive(){
  Instant iat=NOW,exp=NOW.plusSeconds(600),auth=NOW.minusSeconds(10);
  assertFalse(OidcTemporalFence.current(iat,iat,exp,auth,NOW,null));
  assertFalse(OidcTemporalFence.current(iat,iat,exp,auth,NOW,Duration.ZERO));
  assertFalse(OidcTemporalFence.current(iat,iat,exp,auth,NOW,Duration.ofSeconds(-1)));
  assertTrue(OidcTemporalFence.current(iat,iat,exp,auth,NOW,Duration.ofSeconds(10)));
  assertThrows(IllegalArgumentException.class,()->new PinnedJwksVerifier(ISSUER,AUDIENCE,URI.create(ISSUER+"/jwks"),Map.of(),u->new byte[0],Clock.systemUTC(),Duration.ZERO));
  assertThrows(NullPointerException.class,()->new PinnedJwksVerifier(ISSUER,AUDIENCE,URI.create(ISSUER+"/jwks"),Map.of(),u->new byte[0],Clock.systemUTC(),null));
 }
 @Test void theRecentAuthenticationProfileStaysAtFiveMinutes(){
  Instant iat=NOW,exp=NOW.plusSeconds(600);
  assertTrue(OidcTemporalFence.current(iat,iat,exp,NOW.minusSeconds(300),NOW));
  assertFalse(OidcTemporalFence.current(iat,iat,exp,NOW.minusSeconds(301),NOW));
 }
}
