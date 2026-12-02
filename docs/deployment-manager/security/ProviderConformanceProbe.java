package org.medicuria.sedm.security;

import java.io.OutputStream;
import java.io.PrintStream;
import java.time.Duration;
import java.util.Arrays;
import java.util.Map;
import java.util.ServiceLoader;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import javax.crypto.SecretKey;
import org.medicuria.production.ClinicalKmsProvider;

/**
 * Explicit operator-invoked probe of the existing production KMS SPI.
 * No provider, credentials, trust root or replacement key is manufactured.
 * A successful SPI probe is not independent key-custody acceptance.
 */
public final class ProviderConformanceProbe {
    private static final Duration DEADLINE = Duration.ofSeconds(15);

    private ProviderConformanceProbe() {}

    private record Result(String code, boolean providerDeclaresManagedCustody,
                          boolean keyResolutionVerified) {}

    private static Result inspect(String providerName, String[] keyIds) {
        ClinicalKmsProvider.Factory selected = null;
        for (var factory : ServiceLoader.load(ClinicalKmsProvider.Factory.class)) {
            if (providerName.equals(factory.name())) {
                if (selected != null) {
                    return new Result("provider_name_ambiguous", false, false);
                }
                selected = factory;
            }
        }
        if (selected == null) {
            return new Result("provider_unavailable", false, false);
        }
        var provider = selected.create(Map.copyOf(System.getenv()));
        if (provider == null || !provider.productionGrade()) {
            return new Result("provider_not_managed_custody", false, false);
        }
        for (String keyId : keyIds) {
            SecretKey key = provider.resolve(keyId);
            if (key == null || !"AES".equalsIgnoreCase(key.getAlgorithm())) {
                return new Result("key_contract_invalid", true, false);
            }
            byte[] encoding = key.getEncoded();
            try {
                if (encoding == null || encoding.length != 32) {
                    return new Result("key_contract_invalid", true, false);
                }
            } finally {
                if (encoding != null) {
                    Arrays.fill(encoding, (byte) 0);
                }
            }
        }
        return new Result("spi_resolution_verified", true, true);
    }

    public static void main(String[] arguments) {
        Result result = new Result("invalid_probe_input", false, false);
        boolean valid = arguments.length >= 2 && arguments.length <= 33
                && arguments[0].matches("[A-Za-z0-9._-]{1,80}");
        for (int i = 1; i < arguments.length; i++) {
            valid &= arguments[i].matches("[A-Za-z0-9._:/-]{1,128}");
        }
        PrintStream output = System.out;
        PrintStream error = System.err;
        if (valid) {
            var executor = Executors.newSingleThreadExecutor(task -> {
                Thread thread = new Thread(task, "sedm-kms-probe");
                thread.setDaemon(true);
                return thread;
            });
            // A provider may accidentally log credentials. The standalone probe
            // suppresses its process streams and emits only the bounded result.
            try (var suppressed = new PrintStream(OutputStream.nullOutputStream())) {
                System.setOut(suppressed);
                System.setErr(suppressed);
                try {
                    String providerName = arguments[0];
                    String[] keyIds = Arrays.copyOfRange(arguments, 1, arguments.length);
                    result = executor.submit(() -> inspect(providerName, keyIds))
                            .get(DEADLINE.toMillis(), TimeUnit.MILLISECONDS);
                } catch (java.util.concurrent.TimeoutException unavailable) {
                    result = new Result("provider_deadline_exceeded", false, false);
                } catch (Exception unavailable) {
                    result = new Result("provider_resolution_denied", false, false);
                } finally {
                    executor.shutdownNow();
                    System.setOut(output);
                    System.setErr(error);
                }
            }
        }
        output.printf("{\"schema\":\"medicuria.sedm.kms-spi-probe.v1\","
                        + "\"code\":\"%s\",\"providerDeclaresManagedCustody\":%s,"
                        + "\"keyResolutionVerified\":%s,\"productionAccepted\":false}%n",
                result.code(), result.providerDeclaresManagedCustody(),
                result.keyResolutionVerified());
        if (!result.keyResolutionVerified()) {
            System.exit(78);
        }
    }
}
