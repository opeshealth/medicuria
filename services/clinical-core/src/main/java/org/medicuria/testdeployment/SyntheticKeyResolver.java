package org.medicuria.testdeployment;

import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import org.medicuria.longitudinal.LongitudinalEnvelopeCrypto;

/**
 * TEST-ONLY key resolver: one AES-256 key supplied through process configuration under an id that must start with {@code synthetic-test-key-}.
 * This is explicitly NOT key custody (no KMS/HSM, no rotation, no per-tenant keys). Data written under it is synthetic and must be discarded with
 * the test database; it must never be reused for real data.
 */
public final class SyntheticKeyResolver implements LongitudinalEnvelopeCrypto.KeyResolver,org.medicuria.triage.TriageJdbcPersistence.KeyResolver {
 private final String id;private final SecretKey key;
 public SyntheticKeyResolver(SyntheticDeploymentConfig cfg){id=cfg.dataKeyId();key=new SecretKeySpec(cfg.dataKey(),"AES");}
 @Override public String activeId(){return id;}
 @Override public SecretKey activeKey(){return key;}
 @Override public SecretKey resolve(String keyId){if(!id.equals(keyId))throw new SecurityException("unknown synthetic key");return key;}
}
