package org.medicuria.production;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.*;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;

/**
 * NON-PRODUCTION key adapter: AES-256 keys from a local file or an environment variable. This is NOT key custody: no HSM, no access policy, no audit, no
 * rotation service, and the key material sits in plain sight of anyone who can read the file or the process environment. It exists so the composition root
 * can run in development and test cells. It reports {@code productionGrade()==false}, so the production profile refuses it, and it needs the
 * {@value #ACK_PHRASE} acknowledgement and key ids that start with {@code nonprod-}. Never place real patient data under these keys.
 */
public final class NonProductionFileKmsProvider implements ClinicalKmsProvider {
 public static final String NAME="file-nonprod";
 public static final String ACK_VARIABLE="MEDICURIA_NONPROD_KMS_ACK";
 public static final String ACK_PHRASE="I-ACKNOWLEDGE-THESE-KEYS-ARE-NOT-CUSTODIED";
 private final Map<String,SecretKey> keys;

 private NonProductionFileKmsProvider(Map<String,SecretKey> keys){this.keys=Map.copyOf(keys);}
 private static ProductionStartupRefused no(String code){return new ProductionStartupRefused(code);}

 /** Parses {@code id=base64} entries. Accepts newlines or semicolons so the same format works in a file and in one environment variable. */
 static NonProductionFileKmsProvider parse(String text){
  Map<String,SecretKey> out=new HashMap<>();
  for(String raw:text.split("[;\\r\\n]+")){
   String line=raw.strip();
   if(line.isEmpty()||line.startsWith("#"))continue;
   int eq=line.indexOf('=');
   if(eq<1)throw no("nonprod_kms_entry_invalid");
   String id=line.substring(0,eq).strip();
   if(!id.matches("nonprod-[A-Za-z0-9._-]{1,60}"))throw no("nonprod_kms_key_id_invalid");
   byte[] material;
   try{material=Base64.getDecoder().decode(line.substring(eq+1).strip());}catch(IllegalArgumentException e){throw no("nonprod_kms_key_invalid");}
   Set<Byte> distinct=new HashSet<>();
   for(byte b:material)distinct.add(b);
   if(material.length!=32||distinct.size()<8)throw no("nonprod_kms_key_invalid");
   if(out.putIfAbsent(id,new SecretKeySpec(material,"AES"))!=null)throw no("nonprod_kms_key_duplicate");
  }
  if(out.isEmpty())throw no("nonprod_kms_no_keys");
  return new NonProductionFileKmsProvider(out);
 }

 @Override public SecretKey resolve(String keyId){
  SecretKey k=keys.get(keyId);
  if(k==null)throw new SecurityException("unknown non-production key");
  return k;
 }
 @Override public boolean productionGrade(){return false;}

 public static final class Factory implements ClinicalKmsProvider.Factory {
  @Override public String name(){return NAME;}
  /** Reads the keys from exactly one source and only with the written acknowledgement. */
  @Override public ClinicalKmsProvider create(Map<String,String> env){
   if(!ACK_PHRASE.equals(env.get(ACK_VARIABLE)))throw no("nonprod_kms_acknowledgement_missing");
   String inline=env.get("MEDICURIA_NONPROD_KMS_KEYS"),file=env.get("MEDICURIA_NONPROD_KMS_KEYS_FILE");
   boolean hasInline=inline!=null&&!inline.isBlank(),hasFile=file!=null&&!file.isBlank();
   if(hasInline==hasFile)throw no("nonprod_kms_source_must_be_exactly_one");
   if(hasInline)return parse(inline);
   try{return parse(Files.readString(Path.of(file),StandardCharsets.UTF_8));}
   catch(IOException|java.nio.file.InvalidPathException e){throw no("nonprod_kms_file_unreadable");}
  }
 }
}
