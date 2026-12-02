package org.medicuria.sedm.kms;

import com.sun.net.httpserver.HttpsConfigurator;
import com.sun.net.httpserver.HttpsParameters;
import com.sun.net.httpserver.HttpsServer;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.Map;
import java.util.ServiceLoader;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicReference;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;
import org.medicuria.production.ClinicalKmsProvider;

/** Synthetic TLS protocol fixture. Never included in the production adapter JAR. */
public final class TransitHttpsTest {
    private static void require(boolean condition) { if (!condition) throw new AssertionError("synthetic protocol assertion failed"); }
    private static void deny(Runnable action) {
        try { action.run(); } catch (SecurityException expected) { require("kms_transit_denied".equals(expected.getMessage())); return; }
        throw new AssertionError("denial required");
    }

    public static void main(String[] args) throws Exception {
        Path directory = Path.of(args[0]);
        char[] password = Files.readString(directory.resolve("password.txt")).strip().toCharArray();
        KeyStore keys = KeyStore.getInstance("PKCS12");
        try (var input = Files.newInputStream(directory.resolve("client.p12"))) { keys.load(input, password); }
        KeyManagerFactory kmf = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm()); kmf.init(keys, password);
        TrustManagerFactory tmf = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm()); tmf.init(keys);
        SSLContext ssl = SSLContext.getInstance("TLSv1.3"); ssl.init(kmf.getKeyManagers(), tmf.getTrustManagers(), null);
        Arrays.fill(password, '\0');
        HttpsServer server = HttpsServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        server.setHttpsConfigurator(new HttpsConfigurator(ssl) {
            @Override public void configure(HttpsParameters parameters) {
                var options = ssl.getDefaultSSLParameters(); options.setNeedClientAuth(true); parameters.setSSLParameters(options);
            }
        });
        AtomicReference<String> mode = new AtomicReference<>("ok");
        AtomicInteger decrypts = new AtomicInteger();
        String token = Files.readString(directory.resolve("token.txt")).strip();
        byte[] material = new byte[32]; new java.security.SecureRandom().nextBytes(material);
        server.createContext("/v1/transit/", exchange -> {
            int status = 200;
            String response;
            if (!token.equals(exchange.getRequestHeaders().getFirst("X-Vault-Token"))) {
                status = 403; response = "{\"errors\":[\"fixture denied\"]}";
            } else if (exchange.getRequestURI().getPath().equals("/v1/transit/keys/clinical-key")) {
                response = "{\"data\":{\"type\":\"aes256-gcm96\",\"derived\":true,\"exportable\":" + mode.get().equals("exportable") + ",\"allow_plaintext_backup\":false}}";
            } else if (exchange.getRequestURI().getPath().equals("/v1/transit/decrypt/clinical-key")) {
                decrypts.incrementAndGet();
                String request = new String(exchange.getRequestBody().readAllBytes(), StandardCharsets.UTF_8);
                require(request.contains("\"context\":\"" + Base64.getEncoder().encodeToString("clinical/longitudinal/v1".getBytes(StandardCharsets.UTF_8)) + "\""));
                require(request.contains("vault:v1:"));
                response = switch (mode.get()) {
                    case "denied" -> { status = 403; yield "{\"errors\":[\"fixture denied\"]}"; }
                    case "short" -> "{\"data\":{\"plaintext\":\"AA==\"}}";
                    case "duplicate" -> "{\"data\":{},\"data\":{\"plaintext\":\"" + Base64.getEncoder().encodeToString(material) + "\"}}";
                    case "oversize" -> " ".repeat(70000);
                    default -> "{\"data\":{\"plaintext\":\"" + Base64.getEncoder().encodeToString(material) + "\"}}";
                };
            } else { status = 404; response = "{}"; }
            byte[] body = response.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().set("Content-Type", "application/json");
            exchange.sendResponseHeaders(status, body.length); exchange.getResponseBody().write(body); exchange.close();
        });
        server.start();
        Map<String, String> environment = new HashMap<>();
        environment.put("MEDICURIA_KMS_TRANSIT_ENDPOINT", "https://localhost:" + server.getAddress().getPort());
        environment.put("MEDICURIA_KMS_TRANSIT_CA_FILE", directory.resolve("ca.pem").toString());
        environment.put("MEDICURIA_KMS_TRANSIT_CLIENT_KEYSTORE_FILE", directory.resolve("client.p12").toString());
        environment.put("MEDICURIA_KMS_TRANSIT_CLIENT_PASSWORD_FILE", directory.resolve("password.txt").toString());
        environment.put("MEDICURIA_KMS_TRANSIT_TOKEN_FILE", directory.resolve("token.txt").toString());
        environment.put("MEDICURIA_KMS_TRANSIT_RECEIPTS_FILE", directory.resolve("receipts.txt").toString());
        ClinicalKmsProvider.Factory factory = ServiceLoader.load(ClinicalKmsProvider.Factory.class).stream()
            .map(ServiceLoader.Provider::get).filter(value -> value.name().equals("transit-managed")).findFirst().orElseThrow();
        try {
            var insecure = new HashMap<>(environment); insecure.put("MEDICURIA_KMS_TRANSIT_ENDPOINT", "http://localhost:8200"); deny(() -> factory.create(insecure));
            var provider = factory.create(environment); require(provider.productionGrade());
            require(Arrays.equals(material, provider.resolve("clinical/longitudinal/v1").getEncoded()));
            require(Arrays.equals(material, provider.resolve("clinical/longitudinal/v1").getEncoded())); require(decrypts.get() == 2);
            deny(() -> provider.resolve("unknown/version/v1"));
            deny(() -> provider.resolve("../traversal"));
            for (String value : new String[]{"exportable", "denied", "short", "duplicate", "oversize"}) { mode.set(value); deny(() -> provider.resolve("clinical/longitudinal/v1")); }
            mode.set("ok"); Files.writeString(directory.resolve("token.txt"), "invalid-rotated-fixture-token"); deny(() -> provider.resolve("clinical/longitudinal/v1"));
            Files.writeString(directory.resolve("token.txt"), token);
            server.stop(0); deny(() -> provider.resolve("clinical/longitudinal/v1"));
            System.out.println("{\"controlledScenarios\":11,\"realManagedKms\":false,\"productionAccepted\":false}");
        } finally { server.stop(0); Arrays.fill(material, (byte) 0); }
    }
}
