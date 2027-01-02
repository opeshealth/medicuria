package org.medicuria.hospital;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.nio.file.attribute.PosixFilePermission;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.medicuria.testdeployment.InstallationProfile;

/**
 * The data keys of a hospital: one active key that seals, and retired keys that only open what they sealed. The id of a key is bound into the encryption
 * (LongitudinalEnvelopeCrypto), so an id keeps its bytes for ever. A record is sealed with the active key the next time it is saved.
 */
final class HospitalKeys implements InstallationProfile.Keys {
 private final String activeId;private final Map<String,SecretKey> keys;
 HospitalKeys(String activeId,Map<String,byte[]> bytes){
  Map<String,SecretKey> m=new HashMap<>();bytes.forEach((id,b)->m.put(id,new SecretKeySpec(b,"AES")));
  this.keys=Map.copyOf(m);this.activeId=activeId;
  if(!keys.containsKey(activeId))throw new HospitalDeploymentRefused("data_key_missing");
 }
 @Override public String activeId(){return activeId;}
 @Override public SecretKey activeKey(){return keys.get(activeId);}
 @Override public SecretKey resolve(String keyId){
  SecretKey k=keyId==null?null:keys.get(keyId);
  if(k==null)throw new SecurityException("unknown data key");
  return k;
 }

 /** Reads one key (base64 of 32 bytes) from a regular file that only its owner can read. Where permissions cannot be read, they are not strict. */
 static byte[] read(String file){
  Path p;
  try{p=Path.of(file);}catch(InvalidPathException e){throw new HospitalDeploymentRefused("data_key_file_missing");}
  if(!p.isAbsolute()||!Files.isRegularFile(p,LinkOption.NOFOLLOW_LINKS))throw new HospitalDeploymentRefused("data_key_file_missing");
  try{
   Set<PosixFilePermission> allowed=EnumSet.of(PosixFilePermission.OWNER_READ,PosixFilePermission.OWNER_WRITE);
   if(!allowed.containsAll(Files.getPosixFilePermissions(p,LinkOption.NOFOLLOW_LINKS)))throw new HospitalDeploymentRefused("data_key_file_permissions");
  }catch(UnsupportedOperationException|IOException e){throw new HospitalDeploymentRefused("data_key_file_permissions");}
  byte[] key;
  try{
   if(Files.size(p)>200)throw new HospitalDeploymentRefused("data_key_invalid");
   key=Base64.getDecoder().decode(Files.readString(p,StandardCharsets.US_ASCII).strip());
  }catch(IOException e){throw new HospitalDeploymentRefused("data_key_file_unreadable");}
  catch(IllegalArgumentException e){throw new HospitalDeploymentRefused("data_key_invalid");}
  Set<Byte> distinct=new HashSet<>();for(byte b:key)distinct.add(b);
  if(key.length!=32||distinct.size()<8)throw new HospitalDeploymentRefused("data_key_invalid");
  return key;
 }
}
