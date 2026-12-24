package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.*;
import java.util.function.Function;

/**
 * Ed25519 signature over each issued authority proof. The private key is a PKCS#8 PEM file mounted from the secret store; its path and key id come from
 * the environment, never from code or the database. Neither setting: issuance is refused. One setting or an unreadable key: the service does not start.
 * Same shape as the M01 identity proof signer, with its own key and prefix.
 */
public final class EvidenceSigner {
 public record Signed(String keyId,String signature){}
 private static final Base64.Encoder B64=Base64.getUrlEncoder().withoutPadding();
 private final String keyId;private final PrivateKey key;
 EvidenceSigner(String keyId,PrivateKey key){
  if(keyId==null||!keyId.matches("[A-Za-z0-9_-]{1,40}")||key==null)throw new IllegalStateException("evidence_signing_key_invalid");
  this.keyId=keyId;this.key=key;
 }
 /** Signs the text and names the key, so a verifier knows which public key to use. */
 public Signed sign(String text){
  try{
   Signature s=Signature.getInstance("Ed25519");s.initSign(key);s.update(text.getBytes(StandardCharsets.UTF_8));
   return new Signed(keyId,B64.encodeToString(s.sign()));
  }catch(GeneralSecurityException e){throw new IllegalStateException("evidence_signing_failed",e);}
 }
 /** For a verifier holding the published public key. */
 public static boolean verify(PublicKey key,String text,String signature){
  try{
   Signature s=Signature.getInstance("Ed25519");s.initVerify(key);s.update(text.getBytes(StandardCharsets.UTF_8));
   return s.verify(Base64.getUrlDecoder().decode(signature));
  }catch(GeneralSecurityException|IllegalArgumentException e){return false;}
 }
 /** The exact text that is signed: version, module, request, proof, scope, approver and the SHA-256 of the canonical claim. */
 public static String text(String module,UUID request,UUID proof,UUID cell,UUID facility,UUID approver,String claimSha256){
  return String.join("\n","medicuria-evidence-v1",module,request.toString(),proof.toString(),cell.toString(),facility.toString(),
   approver.toString(),claimSha256);
 }
 /** Reads {@code <prefix>KEY_FILE} and {@code <prefix>KEY_ID}. Null when neither is set. */
 public static EvidenceSigner fromEnvironment(Function<String,String> env,String prefix){
  String file=env.apply(prefix+"KEY_FILE"),id=env.apply(prefix+"KEY_ID");
  if((file==null||file.isBlank())&&(id==null||id.isBlank()))return null;
  try{
   String pem=Files.readString(Path.of(Objects.requireNonNull(file)),StandardCharsets.US_ASCII);
   byte[] der=Base64.getDecoder().decode(pem.replaceAll("-----(BEGIN|END) PRIVATE KEY-----","").replaceAll("\\s",""));
   return new EvidenceSigner(id,KeyFactory.getInstance("Ed25519").generatePrivate(new PKCS8EncodedKeySpec(der)));
  }catch(java.io.IOException|GeneralSecurityException|RuntimeException e){throw new IllegalStateException("evidence_signing_key_invalid");}
 }
}
