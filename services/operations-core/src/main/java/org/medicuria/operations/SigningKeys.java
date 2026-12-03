package org.medicuria.operations;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.security.spec.*;
import java.time.*;
import java.util.*;
import javax.crypto.Cipher;
import javax.crypto.spec.*;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Key material of the native signature provider: JDK Ed25519 (RFC 8032) signatures, private keys wrapped with AES-256-GCM under a key that the hospital's
 * secret store mounts as a file, and the public keys that verify M05 attestations. Every refusal is fail closed and nothing here is logged.
 */
@Component
public final class SigningKeys {
 static final Duration MAX_SKEW=Duration.ofSeconds(5),MAX_ATTESTATION=Duration.ofSeconds(60);
 record NewKey(byte[] publicKey,byte[] wrapped,byte[] iv,String kekId){}
 private final Map<String,byte[]> keks;private final String kekId;
 private final Map<String,PublicKey> attestors;
 private final JsonMapper json;private final SecureRandom random=new SecureRandom();

 SigningKeys(Map<String,byte[]> keks,String kekId,Map<String,PublicKey> attestors,JsonMapper json){
  this.keks=Map.copyOf(keks);this.kekId=kekId;this.attestors=Map.copyOf(attestors);this.json=json;
 }
 @Autowired public SigningKeys(JsonMapper json,@Value("${medicuria.ops.signing.kek-directory:}")String kekDirectory,@Value("${medicuria.ops.signing.kek-id:}")String kekId,
   @Value("${medicuria.ops.signing.attestation-directory:}")String attestationDirectory){
  this(files(kekDirectory,text->{
    byte[] k=Base64.getDecoder().decode(text);
    if(k.length!=32)throw new IllegalArgumentException("kek");
    return k;
   }),kekId.strip(),files(attestationDirectory,text->publicKey(Base64.getDecoder().decode(text))),json);
 }
 private interface Parser<T>{T parse(String text)throws GeneralSecurityException;}
 /** Each regular file is one key and its name is the key id. A configured directory that cannot be read stops the start. */
 private static <T> Map<String,T> files(String directory,Parser<T> parser){
  var out=new HashMap<String,T>();
  if(directory.isBlank())return out;
  try(var list=Files.list(Path.of(directory.strip()))){
   for(Path p:list.toList()){
    String id=p.getFileName().toString();
    if(!Files.isRegularFile(p)||!id.matches("[A-Za-z0-9_-][A-Za-z0-9._-]{0,79}"))continue;
    out.put(id,parser.parse(Files.readString(p,StandardCharsets.US_ASCII).replaceAll("-----[A-Z ]+-----","").replaceAll("\\s","")));
   }
  }catch(IOException|GeneralSecurityException|IllegalArgumentException e){throw new IllegalStateException("signing_key_directory_invalid");}
  return out;
 }
 private static PublicKey publicKey(byte[] spki)throws GeneralSecurityException{return KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(spki));}
 private static WorkflowViolation unconfigured(){return new WorkflowViolation("native_signing_not_configured");}
 boolean configured(){return keks.containsKey(kekId)&&!attestors.isEmpty();}
 private static byte[] aad(OperationWorkflow.Actor signer,UUID credential,byte[] publicKey){
  return ("medicuria-signer-key-v1|"+signer.cell()+"|"+signer.facility()+"|"+signer.actor()+"|"+credential+"|"+HexFormat.of().formatHex(publicKey)).getBytes(StandardCharsets.US_ASCII);
 }
 private byte[] aes(int mode,String id,byte[] iv,byte[] aad,byte[] in)throws GeneralSecurityException{
  byte[] kek=keks.get(id);
  if(kek==null)throw unconfigured();
  var c=Cipher.getInstance("AES/GCM/NoPadding");c.init(mode,new SecretKeySpec(kek,"AES"),new GCMParameterSpec(128,iv));c.updateAAD(aad);
  return c.doFinal(in);
 }
 NewKey generate(OperationWorkflow.Actor signer,UUID credential){
  if(!keks.containsKey(kekId))throw unconfigured();
  try{
   KeyPair pair=KeyPairGenerator.getInstance("Ed25519").generateKeyPair();
   byte[] iv=new byte[12],pub=pair.getPublic().getEncoded(),secret=pair.getPrivate().getEncoded();random.nextBytes(iv);
   try{return new NewKey(pub,aes(Cipher.ENCRYPT_MODE,kekId,iv,aad(signer,credential,pub),secret),iv,kekId);}
   finally{Arrays.fill(secret,(byte)0);}
  }catch(GeneralSecurityException e){throw new WorkflowViolation("native_signing_unavailable");}
 }
 /** Signs, then verifies with the stored public key, so a damaged or exchanged key never yields a stored signature. */
 byte[] sign(OperationWorkflow.Actor signer,UUID credential,NewKey key,String payload){
  try{
   byte[] secret=aes(Cipher.DECRYPT_MODE,key.kekId(),key.iv(),aad(signer,credential,key.publicKey()),key.wrapped());
   try{
    var s=Signature.getInstance("Ed25519");s.initSign(KeyFactory.getInstance("Ed25519").generatePrivate(new PKCS8EncodedKeySpec(secret)));
    s.update(payload.getBytes(StandardCharsets.UTF_8));byte[] out=s.sign();
    if(!verify(key.publicKey(),payload,out))throw new WorkflowViolation("native_signing_unavailable");
    return out;
   }finally{Arrays.fill(secret,(byte)0);}
  }catch(GeneralSecurityException e){throw new WorkflowViolation("native_signing_unavailable");}
 }
 static boolean verify(byte[] publicKey,String payload,byte[] signature){
  try{
   var s=Signature.getInstance("Ed25519");s.initVerify(publicKey(publicKey));s.update(payload.getBytes(StandardCharsets.UTF_8));
   return s.verify(signature);
  }catch(GeneralSecurityException e){return false;}
 }
 /** Returns the accepted M05 privilege the signer holds now. {@code databaseNow} is the clock of the transaction that will store the signature. */
 String privilege(OperationWorkflow.Actor a,String attestation,Collection<String> accepted,Instant databaseNow,Instant local){
  if(!configured())throw unconfigured();
  if(Duration.between(databaseNow,local).abs().compareTo(MAX_SKEW)>0)throw new WorkflowViolation("signing_clock_fault");
  try{
   if(attestation==null||attestation.length()>16000)throw new IllegalArgumentException();
   String[] part=attestation.split("\\.",-1);
   if(part.length!=3)throw new IllegalArgumentException();
   var decoder=Base64.getUrlDecoder();
   Map<?,?> header=json.readValue(decoder.decode(part[0]),Map.class);
   PublicKey key=attestors.get(String.valueOf(header.get("kid")));
   if(key==null||!"EdDSA".equals(header.get("alg")))throw new IllegalArgumentException();
   var s=Signature.getInstance("Ed25519");s.initVerify(key);s.update((part[0]+"."+part[1]).getBytes(StandardCharsets.US_ASCII));
   if(!s.verify(decoder.decode(part[2])))throw new IllegalArgumentException();
   Map<?,?> c=json.readValue(decoder.decode(part[1]),Map.class);
   long iat=((Number)c.get("iat")).longValue(),exp=((Number)c.get("exp")).longValue(),now=databaseNow.getEpochSecond();
   if(!"medicuria-m05".equals(c.get("iss"))||!"medicuria-document-signing".equals(c.get("aud"))||!a.actor().toString().equals(c.get("sub"))
     ||!a.cell().toString().equals(c.get("cell"))||!a.facility().toString().equals(c.get("facility"))
     ||exp-iat>MAX_ATTESTATION.toSeconds()||iat>now+MAX_SKEW.toSeconds()||exp<=now)throw new IllegalArgumentException();
   for(String code:accepted)if(((Collection<?>)c.get("codes")).contains(code))return code;
  }catch(GeneralSecurityException|RuntimeException e){throw new WorkflowViolation("signing_attestation_invalid");}
  throw new WorkflowViolation("signing_privilege_missing");
 }
}
