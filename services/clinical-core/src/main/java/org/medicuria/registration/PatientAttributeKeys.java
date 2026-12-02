package org.medicuria.registration;

import org.medicuria.longitudinal.LongitudinalEnvelopeCrypto;

/**
 * Key custody port for M01 attributes and name/birth-date search. No key ships with the product: {@link #UNCONFIGURED} is the default and every route it backs refuses.
 * A deployer supplies a dedicated envelope key and a dedicated HMAC key (at least 32 bytes), normally through the KMS provider.
 */
public interface PatientAttributeKeys {
 /** AES-256 envelope keys; null when not configured. */
 LongitudinalEnvelopeCrypto.KeyResolver envelope();
 /** HMAC key for identifier tokens, command fingerprints and search; null when not configured. */
 byte[] hmacKey();
 PatientAttributeKeys UNCONFIGURED=new PatientAttributeKeys(){
  @Override public LongitudinalEnvelopeCrypto.KeyResolver envelope(){return null;}
  @Override public byte[] hmacKey(){return null;}
 };
 static boolean usable(PatientAttributeKeys k){byte[] h=k==null?null:k.hmacKey();return h!=null&&h.length>=32&&k.envelope()!=null;}
}
