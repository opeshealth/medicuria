package org.medicuria.production;

import java.util.Map;
import javax.crypto.SecretKey;

/**
 * Pluggable key custody. A real KMS/HSM integration implements this and is selected with MEDICURIA_KMS_PROVIDER. No such adapter ships in this repository:
 * it needs provider credentials and a custody decision, so the production profile refuses to start until a deployer supplies one that reports
 * {@link #productionGrade()}. The only built-in implementation is {@link NonProductionFileKmsProvider}, which production refuses.
 */
public interface ClinicalKmsProvider {
 /** The unwrapped AES-256 data key for this id. Throws when the key is unknown, disabled or the KMS cannot answer. Never returns null. */
 SecretKey resolve(String keyId);
 /** False for anything that holds key material outside a managed KMS/HSM. */
 boolean productionGrade();

 /** ServiceLoader entry point. */
 interface Factory { String name(); ClinicalKmsProvider create(Map<String,String> environment); }
}
