package org.medicuria.testdeployment;

import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.interfaces.RSAPublicKey;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.Instant;
import java.util.*;

/**
 * TEST-ONLY tooling for the synthetic issuer: generate a throw-away RSA-2048 key pair and mint short-lived tokens for synthetic roster actors.
 * The PRIVATE key never goes to the server; the server only receives the public modulus and thumbprint. Both commands refuse unless the same three
 * test switches as the server are set.
 * <pre>
 *   java -cp ... org.medicuria.testdeployment.SyntheticTestKit generate-key &lt;new-private-key-file&gt; &lt;kid&gt;
 *   java -cp ... org.medicuria.testdeployment.SyntheticTestKit mint &lt;private-key-file&gt; &lt;kid&gt; &lt;actor&gt; &lt;tenant&gt; &lt;facility&gt;
 * </pre>
 */
public final class SyntheticTestKit {
 private SyntheticTestKit(){}
 public record KeyMaterial(KeyPair pair,String kid,String modulusB64Url,String thumbprint){}
 private static final Base64.Encoder B64=Base64.getUrlEncoder().withoutPadding();

 /** A new key pair with the public values the server is configured with. */
 public static KeyMaterial generate(String kid){
  try{
   KeyPairGenerator g=KeyPairGenerator.getInstance("RSA");g.initialize(2048);KeyPair p=g.generateKeyPair();
   RSAPublicKey pub=(RSAPublicKey)p.getPublic();
   String n=B64.encodeToString(unsigned(pub.getModulus())),e=B64.encodeToString(unsigned(pub.getPublicExponent()));
   String canonical="{\"e\":\""+e+"\",\"kty\":\"RSA\",\"n\":\""+n+"\"}";
   String thumb=B64.encodeToString(MessageDigest.getInstance("SHA-256").digest(canonical.getBytes(StandardCharsets.UTF_8)));
   return new KeyMaterial(p,kid,n,thumb);
  }catch(GeneralSecurityException ex){throw new IllegalStateException(ex);}
 }
 private static byte[] unsigned(BigInteger v){byte[] a=v.toByteArray();return a.length>1&&a[0]==0?Arrays.copyOfRange(a,1,a.length):a;}

 /** Mints a compact RS256 JWS in the exact claim set {@link SyntheticTestIdentityVerifier} accepts. {@code authTime} is normally {@code issuedAt}. */
 public static String mint(PrivateKey key,String kid,String issuer,String audience,UUID actor,UUID tenant,UUID facility,Instant issuedAt,long ttlSeconds){
  return mintRaw(key,"{\"alg\":\"RS256\",\"typ\":\"at+jwt\",\"kid\":\""+kid+"\"}",
   "{\"iss\":\""+issuer+"\",\"aud\":\""+audience+"\",\"sub\":\""+actor+"\",\"tenant_id\":\""+tenant+"\",\"facility_id\":\""+facility+"\",\"jti\":\""+
   UUID.randomUUID().toString().replace("-","")+"\",\"iat\":"+issuedAt.getEpochSecond()+",\"nbf\":"+issuedAt.getEpochSecond()+",\"exp\":"+
   (issuedAt.getEpochSecond()+ttlSeconds)+",\"auth_time\":"+issuedAt.getEpochSecond()+",\"mfa\":true,\"synthetic\":true}");
 }
 /** Signs arbitrary header/payload JSON; used by the negative tests to build malformed-but-signed tokens. */
 public static String mintRaw(PrivateKey key,String headerJson,String payloadJson){
  try{
   String input=B64.encodeToString(headerJson.getBytes(StandardCharsets.UTF_8))+"."+B64.encodeToString(payloadJson.getBytes(StandardCharsets.UTF_8));
   Signature s=Signature.getInstance("SHA256withRSA");s.initSign(key);s.update(input.getBytes(StandardCharsets.US_ASCII));
   return input+"."+B64.encodeToString(s.sign());
  }catch(GeneralSecurityException ex){throw new IllegalStateException(ex);}
 }

 /** The two commands of the tool. The private key is written to a new file only, never over an existing one. */
 public static void main(String[] args)throws Exception{
  SyntheticDeploymentConfig.requireTestSwitches(System.getenv());
  if(args.length>=3&&args[0].equals("generate-key")){
   var m=generate(args[2]);
   Files.write(Path.of(args[1]),m.pair().getPrivate().getEncoded(),StandardOpenOption.CREATE_NEW);
   System.out.println("MEDICURIA_TEST_ISSUER_KID="+m.kid());System.out.println("MEDICURIA_TEST_ISSUER_JWK_N="+m.modulusB64Url());
   System.out.println("MEDICURIA_TEST_ISSUER_JWK_THUMBPRINT="+m.thumbprint());
  }else if(args.length==6&&args[0].equals("mint")){
   String issuer=System.getenv("MEDICURIA_TEST_ISSUER"),aud=System.getenv("MEDICURIA_TEST_AUDIENCE");
   SyntheticDeploymentConfig.requireSyntheticIssuer(issuer,System.getenv("MEDICURIA_SYNTHETIC_WEB_HOST"));
   PrivateKey k=KeyFactory.getInstance("RSA").generatePrivate(new PKCS8EncodedKeySpec(Files.readAllBytes(Path.of(args[1]))));
   System.out.println(mint(k,args[2],issuer,aud,UUID.fromString(args[3]),UUID.fromString(args[4]),UUID.fromString(args[5]),Instant.now(),300));
  }else{System.err.println("usage: generate-key <new-private-key-file> <kid> | mint <private-key-file> <kid> <actor> <tenant> <facility>");System.exit(2);}
 }
}
