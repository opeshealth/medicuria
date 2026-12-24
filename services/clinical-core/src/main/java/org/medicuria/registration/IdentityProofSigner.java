package org.medicuria.registration;

import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.spec.PKCS8EncodedKeySpec;
import java.util.*;

/**
 * Signs the identity proofs Medicuria issues itself, so a service with its own database (M02) can check one without a shared secret or an external identity service.
 * The format is {@code m01p1.<key id>.<base64url JSON>.<base64url Ed25519 signature>}. The signature covers everything before the last dot.
 */
public interface IdentityProofSigner {
 String sign(String payloadJson);

 /** A signer with one Ed25519 private key. The key id travels in the proof so the reader picks the matching public key. */
 static IdentityProofSigner ed25519(String keyId,PrivateKey key){
  if(keyId==null||!keyId.matches("[A-Za-z0-9_-]{1,40}"))throw new IllegalArgumentException("identity proof key id");
  return json->{
   try{
    Base64.Encoder b=Base64.getUrlEncoder().withoutPadding();
    String head="m01p1."+keyId+"."+b.encodeToString(json.getBytes(StandardCharsets.UTF_8));
    Signature s=Signature.getInstance("Ed25519");s.initSign(key);s.update(head.getBytes(StandardCharsets.US_ASCII));
    return head+"."+b.encodeToString(s.sign());
   }catch(GeneralSecurityException e){throw new IllegalStateException("identity proof signing failed",e);}
  };
 }
 /** Null when neither setting is present: every proof request is then refused. A half-set or unreadable key refuses start. */
 static IdentityProofSigner fromEnvironment(java.util.function.Function<String,String> env){
  String file=env.apply("MEDICURIA_IDENTITY_PROOF_KEY_FILE"),id=env.apply("MEDICURIA_IDENTITY_PROOF_KEY_ID");
  if((file==null||file.isBlank())&&(id==null||id.isBlank()))return null;
  try{
   String pem=Files.readString(Path.of(Objects.requireNonNull(file)),StandardCharsets.US_ASCII);
   byte[] der=Base64.getDecoder().decode(pem.replaceAll("-----(BEGIN|END) PRIVATE KEY-----","").replaceAll("\\s",""));
   return ed25519(id,KeyFactory.getInstance("Ed25519").generatePrivate(new PKCS8EncodedKeySpec(der)));
  }catch(java.io.IOException|GeneralSecurityException|RuntimeException e){throw new IllegalStateException("identity_proof_key_invalid");}
 }
}
