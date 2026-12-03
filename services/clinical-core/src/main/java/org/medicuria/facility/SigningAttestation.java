package org.medicuria.facility;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.spec.PKCS8EncodedKeySpec;
import java.time.*;
import java.util.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * States, for at most one minute, which M05 privileges the caller holds right now, as a compact JWS (RFC 7515) signed with Ed25519 (RFC 8037, "EdDSA").
 * The operations service verifies it before it makes a native document signature, so M05 stays the only registry of privileges and no service reads another's
 * database. Without a configured key it refuses.
 */
public final class SigningAttestation {
 static final Duration LIFE=Duration.ofSeconds(60),MAX_SKEW=Duration.ofSeconds(5);
 public static final SigningAttestation UNCONFIGURED=new SigningAttestation(null,null,null);
 private final PrivateKey key;private final String keyId;private final UUID cell;
 SigningAttestation(PrivateKey key,String keyId,UUID cell){this.key=key;this.keyId=keyId;this.cell=cell;}
 /** Reads an unencrypted PKCS#8 key (PEM or base64) from the mounted secret named by MEDICURIA_M05_ATTESTATION_KEY_FILE; MEDICURIA_M05_ATTESTATION_KEY_ID names it. */
 public static SigningAttestation configured(Map<String,String> env,UUID cell,List<String> warnings){
  String file=env.get("MEDICURIA_M05_ATTESTATION_KEY_FILE"),id=env.get("MEDICURIA_M05_ATTESTATION_KEY_ID");
  if(file==null||file.isBlank()||id==null||!id.matches("[A-Za-z0-9._-]{1,80}")){
   warnings.add("MEDICURIA_M05_ATTESTATION_KEY_FILE or _KEY_ID is not configured: native document signatures are refused.");
   return UNCONFIGURED;
  }
  try{
   String text=Files.readString(Path.of(file.strip()),StandardCharsets.US_ASCII).replaceAll("-----[A-Z ]+-----","").replaceAll("\\s","");
   return new SigningAttestation(KeyFactory.getInstance("Ed25519").generatePrivate(new PKCS8EncodedKeySpec(Base64.getDecoder().decode(text))),id,cell);
  }catch(IOException|GeneralSecurityException|RuntimeException e){
   warnings.add("The M05 attestation key cannot be read: native document signatures are refused.");
   return UNCONFIGURED;
  }
 }
 private static String b64(byte[] v){return Base64.getUrlEncoder().withoutPadding().encodeToString(v);}
 /** {@code local} is this process's clock; a difference from the database clock is a clock fault and nothing is attested. */
 public String issue(TrustedAccessContext a,PractitionerRegistryJdbc.Current current,Instant local){
  if(key==null)throw new PractitionerRegistryJdbc.Refused("attestation_not_configured");
  if(Duration.between(current.databaseTime(),local).abs().compareTo(MAX_SKEW)>0)throw new PractitionerRegistryJdbc.Refused("clock_fault");
  if(current.codes().isEmpty())throw new PractitionerRegistryJdbc.Refused("no_current_privilege");
  long from=current.databaseTime().getEpochSecond();
  // every value is a UUID, a number or a shape-checked code, so no character needs escaping
  String claims="{\"iss\":\"medicuria-m05\",\"aud\":\"medicuria-document-signing\",\"sub\":\""+a.actorId()+"\",\"cell\":\""+cell+"\",\"facility\":\""+a.facilityId()+
   "\",\"codes\":[\""+String.join("\",\"",current.codes())+"\"],\"iat\":"+from+",\"exp\":"+(from+LIFE.toSeconds())+",\"jti\":\""+UUID.randomUUID()+"\"}";
  String input=b64(("{\"alg\":\"EdDSA\",\"kid\":\""+keyId+"\"}").getBytes(StandardCharsets.UTF_8))+"."+b64(claims.getBytes(StandardCharsets.UTF_8));
  try{
   Signature s=Signature.getInstance("Ed25519");s.initSign(key);s.update(input.getBytes(StandardCharsets.US_ASCII));
   return input+"."+b64(s.sign());
  }catch(GeneralSecurityException e){throw new PractitionerRegistryJdbc.Refused("unavailable");}
 }
}
