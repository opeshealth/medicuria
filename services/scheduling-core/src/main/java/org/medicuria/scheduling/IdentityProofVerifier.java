package org.medicuria.scheduling;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.spec.X509EncodedKeySpec;
import java.time.Instant;
import java.util.*;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.json.JsonMapper;
import org.medicuria.scheduling.SchedulingApplication.Actor;
import org.medicuria.scheduling.SchedulingApplication.Denied;

/**
 * Checks an identity proof that M01 signed: the key, the signature, this facility, this staff member and the presentation window. No network call and no shared secret.
 * The directory holds one PEM public key per file, named {@code <key id>.pem}; several files allow key rotation. Without a directory every proof is refused.
 */
@Component
public class IdentityProofVerifier {
 public record Verified(UUID proofId,UUID patient,String purpose,String assurance,UUID approvedBy,UUID coApprovedBy,Instant validUntil,int intakeMinutes,boolean registrarAlone){}
 private final Map<String,PublicKey> keys;private static final JsonMapper JSON=JsonMapper.builder().build();
 @org.springframework.beans.factory.annotation.Autowired
 public IdentityProofVerifier(@Value("${medicuria.scheduling.identity-proof-keys-dir:}")String directory){this(load(directory));}
 public IdentityProofVerifier(Map<String,PublicKey> keys){this.keys=Map.copyOf(keys);}
 /** Reads the public keys (one file for each key id). A wrong file stops the start. No folder means no proof is accepted. */
 private static Map<String,PublicKey> load(String directory){
  if(directory==null||directory.isBlank())return Map.of();
  Map<String,PublicKey> out=new HashMap<>();
  try(DirectoryStream<Path> files=Files.newDirectoryStream(Path.of(directory),"*.pem")){
   for(Path f:files){
    String id=f.getFileName().toString().replaceFirst("\\.pem$","");
    if(!id.matches("[A-Za-z0-9_-]{1,40}"))throw new IllegalStateException("m02_identity_proof_key_invalid");
    byte[] der=Base64.getDecoder().decode(Files.readString(f,StandardCharsets.US_ASCII).replaceAll("-----(BEGIN|END) PUBLIC KEY-----","").replaceAll("\\s",""));
    out.put(id,KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(der)));
   }
  }catch(IOException|GeneralSecurityException|IllegalArgumentException e){throw new IllegalStateException("m02_identity_proof_key_invalid");}
  if(out.isEmpty()||out.size()>6)throw new IllegalStateException("m02_identity_proof_key_invalid");
  return out;
 }
 private static UUID id(JsonNode n,String k){JsonNode v=n.get(k);return v==null||v.isNull()?null:UUID.fromString(v.stringValue());}
 private static Instant at(JsonNode n,String k){return Instant.parse(n.get(k).stringValue());}
 /** Checks the signature, the facility, the person it was issued to and its time. That it is used only once is checked in the store. */
 public Verified verify(Actor a,String token,Instant now){
  if(keys.isEmpty())throw new Denied("identity_proof_not_configured");
  try{
   if(token==null||token.length()>4000||!token.matches("m01p1\\.[A-Za-z0-9_-]{1,40}\\.[A-Za-z0-9_-]+\\.[A-Za-z0-9_-]{86}"))throw new Denied("invalid_identity_proof");
   String[] part=token.split("\\.");PublicKey key=keys.get(part[1]);
   if(key==null)throw new Denied("invalid_identity_proof");
   Signature s=Signature.getInstance("Ed25519");s.initVerify(key);s.update(token.substring(0,token.lastIndexOf('.')).getBytes(StandardCharsets.US_ASCII));
   if(!s.verify(Base64.getUrlDecoder().decode(part[3])))throw new Denied("invalid_identity_proof");
   JsonNode n=JSON.readTree(Base64.getUrlDecoder().decode(part[2]));
   if(n.get("v").intValue()!=1||!a.facility().equals(id(n,"facility"))||!a.id().equals(id(n,"actor")))throw new Denied("identity_proof_not_for_you");
   // One minute of clock difference between the two services is accepted at the start of the window, none at its end.
   if(at(n,"issuedAt").isAfter(now.plusSeconds(60))||!now.isBefore(at(n,"presentBy")))throw new Denied("identity_proof_expired");
   Verified v=new Verified(id(n,"proofId"),id(n,"patient"),n.get("purpose").stringValue(),n.get("assurance").stringValue(),id(n,"approvedBy"),id(n,"coApprovedBy"),at(n,"validUntil"),n.get("intakeMinutes").intValue(),
    n.has("registrarAlone")&&n.get("registrarAlone").booleanValue()); // V572: the hospital lets the registrar act alone, as M01 signed it
   if(v.proofId()==null||v.patient()==null||v.approvedBy()==null||v.intakeMinutes()<5||v.intakeMinutes()>60)throw new Denied("invalid_identity_proof");
   return v;
  }catch(GeneralSecurityException|RuntimeException e){if(e instanceof Denied d)throw d;throw new Denied("invalid_identity_proof");}
 }
}
