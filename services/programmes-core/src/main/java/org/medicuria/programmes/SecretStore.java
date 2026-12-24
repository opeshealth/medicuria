package org.medicuria.programmes;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.*;
import java.security.spec.PKCS8EncodedKeySpec;
import java.security.spec.X509EncodedKeySpec;
import java.util.Base64;
import java.util.UUID;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.medicuria.programmes.Domain.Violation;

/**
 * Reads exchange secrets from the mounted secret directory. A file is named {@code <facility id>.<reference>}, so one hospital can never name the secret of another.
 * Values are read at use, so a rotated secret works without a restart. Nothing here is stored, logged or returned by the API.
 */
@Component
public class SecretStore {
 private final Path dir;
 public SecretStore(@Value("${medicuria.programmes.secrets-dir}")String dir){this.dir=Path.of(dir).toAbsolutePath().normalize();}
 /** The file of one secret of one facility. The name must have the fixed form, so it cannot leave the folder. */
 private Path file(UUID facility,String ref){
  if(ref==null||!Domain.SECRET_REF.matcher(ref).matches())throw new Violation("secret_not_set");
  return dir.resolve(facility+"."+ref);
 }
 boolean isSet(UUID facility,String ref){return ref!=null&&Files.isRegularFile(file(facility,ref));}
 byte[] bytes(UUID facility,String ref){
  try{
   Path f=file(facility,ref);
   if(Files.size(f)>65536)throw new Violation("secret_not_set");
   return Files.readAllBytes(f);
  }catch(IOException e){throw new Violation("secret_not_set");}
 }
 /**
  * When the client certificate of {@code ref} stops being valid: the earliest end date among the certificates that have a private key in the
  * PKCS#12 file. Null when no file is there. A file that cannot be opened is certificate_invalid.
  */
 java.time.Instant certificateExpiry(UUID facility,String ref){
  if(!isSet(facility,ref))return null;
  try{
   char[] pass=text(facility,ref+"-pass").toCharArray();
   java.security.KeyStore ks=java.security.KeyStore.getInstance("PKCS12");
   ks.load(new java.io.ByteArrayInputStream(bytes(facility,ref)),pass);
   java.time.Instant first=null;
   for(String alias:java.util.Collections.list(ks.aliases()))
    if(ks.isKeyEntry(alias)&&ks.getCertificate(alias) instanceof java.security.cert.X509Certificate x){
     java.time.Instant end=x.getNotAfter().toInstant();
     if(first==null||end.isBefore(first))first=end;
    }
   if(first==null)throw new Violation("certificate_invalid");
   return first;
  }catch(java.security.GeneralSecurityException|IOException e){throw new Violation("certificate_invalid");}
 }
 String text(UUID facility,String ref){
  String s=new String(bytes(facility,ref),StandardCharsets.UTF_8).strip();
  if(s.isEmpty())throw new Violation("secret_not_set");
  return s;
 }
 private static byte[] pem(String s){return Base64.getMimeDecoder().decode(s.replaceAll("-----[A-Z ]+-----",""));}
 /** Ed25519 signature of the canonical envelope, as {@code <key reference>;ed25519;<base64>}. */
 String sign(UUID facility,String ref,String canonical){
  try{
   Signature s=Signature.getInstance("Ed25519");
   s.initSign(KeyFactory.getInstance("Ed25519").generatePrivate(new PKCS8EncodedKeySpec(pem(text(facility,ref)))));
   s.update(canonical.getBytes(StandardCharsets.UTF_8));
   return ref+";ed25519;"+Base64.getEncoder().encodeToString(s.sign());
  }catch(GeneralSecurityException|IllegalArgumentException e){throw new Violation("signing_key_invalid");}
 }
 /** ES256 client assertion of RFC 7523: iss and sub are the client id, aud the token address, a fresh jti, at most 60 seconds of life. */
 String assertion(UUID facility,String ref,String client,String audience,java.time.Instant now){
  try{
   var b64=Base64.getUrlEncoder().withoutPadding();
   String head=b64.encodeToString(Domain.canonical(java.util.Map.of("alg","ES256","typ","JWT","kid",ref)).getBytes(StandardCharsets.UTF_8));
   long t=now.getEpochSecond();
   String body=b64.encodeToString(Domain.canonical(java.util.Map.of("iss",client,"sub",client,"aud",audience,"jti",java.util.UUID.randomUUID().toString(),"iat",t,"exp",t+60)).getBytes(StandardCharsets.UTF_8));
   Signature s=Signature.getInstance("SHA256withECDSAinP1363Format");
   s.initSign(KeyFactory.getInstance("EC").generatePrivate(new PKCS8EncodedKeySpec(pem(text(facility,ref)))));
   s.update((head+"."+body).getBytes(StandardCharsets.UTF_8));
   return head+"."+body+"."+b64.encodeToString(s.sign());
  }catch(GeneralSecurityException|IllegalArgumentException e){throw new Violation("signing_key_invalid");}
 }
 /** Checks the signature of the other side. Any fault is false. */
 boolean verify(UUID facility,String ref,String canonical,String signature){
  try{
   String[] p=signature==null?new String[0]:signature.split(";",-1);
   if(p.length!=3||!"ed25519".equals(p[1]))return false;
   Signature s=Signature.getInstance("Ed25519");
   s.initVerify(KeyFactory.getInstance("Ed25519").generatePublic(new X509EncodedKeySpec(pem(text(facility,ref)))));
   s.update(canonical.getBytes(StandardCharsets.UTF_8));
   return s.verify(Base64.getDecoder().decode(p[2]));
  }catch(GeneralSecurityException|IllegalArgumentException e){return false;}
 }
}
