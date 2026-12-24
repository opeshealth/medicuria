package org.medicuria.production;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import javax.crypto.SecretKey;
import org.medicuria.longitudinal.LongitudinalEnvelopeCrypto;
import org.medicuria.triage.TriageJdbcPersistence;

/** One key purpose over a {@link ClinicalKmsProvider}: one active id for sealing plus an explicit allow-list of ids that may still be opened. */
public final class KmsKeyResolver implements LongitudinalEnvelopeCrypto.KeyResolver,TriageJdbcPersistence.KeyResolver {
 private final ClinicalKmsProvider kms;private final String activeId;private final Set<String> allowed;
 private final Map<String,SecretKey> cache=new ConcurrentHashMap<>();

 /** Loads the active key now, so a missing or malformed key refuses start-up rather than the first request. */
 public KmsKeyResolver(ClinicalKmsProvider kms,String activeId,Set<String> retiredIds){
  this.kms=Objects.requireNonNull(kms);this.activeId=Objects.requireNonNull(activeId);
  Set<String> ids=new HashSet<>(retiredIds);ids.add(activeId);this.allowed=Set.copyOf(ids);
  activeKey();
 }
 @Override public String activeId(){return activeId;}
 @Override public SecretKey activeKey(){return resolve(activeId);}
 /** The key of an allowed id. Refuses any other id and anything but AES-256. Keys are kept in memory for the life of the process. */
 @Override public SecretKey resolve(String keyId){
  if(keyId==null||!allowed.contains(keyId))throw new SecurityException("key id not allowed");
  return cache.computeIfAbsent(keyId,id->{
   SecretKey k=kms.resolve(id);
   if(k==null||!"AES".equalsIgnoreCase(k.getAlgorithm())||k.getEncoded()==null||k.getEncoded().length!=32)throw new SecurityException("AES-256 key required");
   return k;
  });
 }
}
