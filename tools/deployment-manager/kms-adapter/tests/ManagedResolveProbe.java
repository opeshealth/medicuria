package org.medicuria.sedm.kms;

import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Map;
import java.util.ServiceLoader;
import org.medicuria.production.ClinicalKmsProvider;

/** Operator-invoked synthetic integration probe, absent from production JAR. */
public final class ManagedResolveProbe {
    public static void main(String[] args) {
        try {
            var factory = ServiceLoader.load(ClinicalKmsProvider.Factory.class).stream().map(ServiceLoader.Provider::get)
                .filter(value -> value.name().equals("transit-managed")).findFirst().orElseThrow();
            var provider = factory.create(Map.copyOf(System.getenv()));
            byte[] key = provider.resolve("clinical/longitudinal/v1").getEncoded();
            String digest = HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(key));
            java.util.Arrays.fill(key, (byte) 0);
            if (!digest.equals(System.getenv("MEDICURIA_TEST_EXPECTED_SHA256"))) throw new SecurityException();
            System.out.println("{\"keyResolutionVerified\":true,\"productionAccepted\":false}");
        } catch (Exception denied) {
            System.out.println("{\"keyResolutionVerified\":false,\"productionAccepted\":false}");
            System.exit(78);
        }
    }
}
