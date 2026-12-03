package org.medicuria.sedm.kms;

import java.io.IOException;
import java.io.InputStream;
import java.net.ProxySelector;
import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.nio.ByteBuffer;
import java.nio.charset.CodingErrorAction;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.Path;
import java.nio.file.attribute.PosixFilePermission;
import java.security.KeyStore;
import java.security.cert.CertificateFactory;
import java.time.Duration;
import java.util.Arrays;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionStage;
import java.util.concurrent.Flow;
import java.io.ByteArrayOutputStream;
import javax.crypto.SecretKey;
import javax.crypto.spec.SecretKeySpec;
import javax.net.ssl.KeyManagerFactory;
import javax.net.ssl.SSLContext;
import javax.net.ssl.TrustManagerFactory;
import org.medicuria.production.ClinicalKmsProvider;

/**
 * Local managed wrapping-key custody through the OpenBao/Vault transit API.
 * The adapter does not create a KMS, generate substitute keys, or cache DEKs.
 */
public final class TransitKmsProvider implements ClinicalKmsProvider {
    private static final int RESPONSE_LIMIT = 65_536;
    private static final Pattern KEY_ID = Pattern.compile("[A-Za-z0-9._:/-]{1,128}");
    private static final Pattern SEGMENT = Pattern.compile("[A-Za-z0-9_-]{1,64}");
    private static final Pattern CIPHERTEXT = Pattern.compile("vault:v[1-9][0-9]{0,8}:[A-Za-z0-9+/=]{16,16384}");
    private final URI endpoint;
    private final String mount;
    private final Path tokenFile;
    private final Path projectedRoot;
    private final Map<String, Receipt> receipts;
    private final HttpClient client;

    private record Receipt(String transitKey, String ciphertext) {}

    public static final class Factory implements ClinicalKmsProvider.Factory {
        @Override public String name() { return "transit-managed"; }
        @Override public ClinicalKmsProvider create(Map<String, String> environment) {
            return new TransitKmsProvider(environment);
        }
    }

    private TransitKmsProvider(Map<String, String> environment) {
        try {
            endpoint = URI.create(required(environment, "ENDPOINT"));
            if (!"https".equals(endpoint.getScheme()) || endpoint.getHost() == null ||
                endpoint.getUserInfo() != null || endpoint.getQuery() != null || endpoint.getFragment() != null ||
                !(endpoint.getPath().isEmpty() || endpoint.getPath().equals("/"))) {
                throw denied();
            }
            mount = environment.getOrDefault("MEDICURIA_KMS_TRANSIT_MOUNT", "transit");
            if (!SEGMENT.matcher(mount).matches()) throw denied();
            tokenFile = Path.of(required(environment, "TOKEN_FILE"));
            String projected = environment.get("MEDICURIA_KMS_TRANSIT_PROJECTED_ROOT");
            projectedRoot = projected == null || projected.isBlank() ? null : Path.of(projected);
            // Validate custody at startup and re-read the token on each request for rotation.
            token();
            receipts = readReceipts(Path.of(required(environment, "RECEIPTS_FILE")), projectedRoot);
            var context = sslContext(environment);
            client = HttpClient.newBuilder().sslContext(context)
                .connectTimeout(Duration.ofSeconds(3)).followRedirects(HttpClient.Redirect.NEVER)
                .proxy(ProxySelector.of(null)).build();
        } catch (Exception error) {
            // Do not propagate HTTP bodies, paths, passwords, keys or credentials.
            throw denied();
        }
    }

    @Override public boolean productionGrade() {
        // This implementation unwraps only through authenticated managed transit custody.
        // Independent provider, custody and hospital acceptance are separate release gates.
        return true;
    }

    @Override public SecretKey resolve(String keyId) {
        byte[] plain = null;
        try {
            if (keyId == null || !KEY_ID.matcher(keyId).matches()) throw denied();
            Receipt receipt = receipts.get(keyId);
            if (receipt == null) throw denied();
            Map<String, Object> metadata = request("GET", "keys/" + receipt.transitKey(), null);
            Map<String, Object> keyData = object(metadata.get("data"));
            if (!"aes256-gcm96".equals(keyData.get("type")) || !Boolean.TRUE.equals(keyData.get("derived")) ||
                !Boolean.FALSE.equals(keyData.get("exportable")) ||
                !Boolean.FALSE.equals(keyData.get("allow_plaintext_backup"))) throw denied();
            String context = Base64.getEncoder().encodeToString(keyId.getBytes(StandardCharsets.UTF_8));
            String payload = "{\"ciphertext\":\"" + receipt.ciphertext() + "\",\"context\":\"" + context + "\"}";
            Map<String, Object> response = request("POST", "decrypt/" + receipt.transitKey(), payload);
            Object encoded = object(response.get("data")).get("plaintext");
            if (!(encoded instanceof String value) || value.length() != 44) throw denied();
            plain = Base64.getDecoder().decode(value);
            if (plain.length != 32) throw denied();
            return new SecretKeySpec(plain, "AES");
        } catch (Exception error) {
            throw denied();
        } finally {
            if (plain != null) Arrays.fill(plain, (byte) 0);
        }
    }

    private Map<String, Object> request(String method, String operation, String payload) throws Exception {
        String root = endpoint.toString();
        if (root.endsWith("/")) root = root.substring(0, root.length() - 1);
        URI target = URI.create(root + "/v1/" + mount + "/" + operation);
        var builder = HttpRequest.newBuilder(target).timeout(Duration.ofSeconds(5))
            .header("X-Vault-Token", token()).header("Accept", "application/json");
        if ("GET".equals(method) && payload == null) builder.GET();
        else if ("POST".equals(method) && payload != null) builder.header("Content-Type", "application/json").POST(HttpRequest.BodyPublishers.ofString(payload));
        else throw denied();
        HttpResponse<byte[]> response = client.send(builder.build(), ignored -> new BoundedBody());
        if (response.statusCode() != 200 || !response.headers().firstValue("Content-Type").orElse("").startsWith("application/json")) throw denied();
        return TransitJson.decode(response.body());
    }

    private static final class BoundedBody implements HttpResponse.BodySubscriber<byte[]> {
        private final CompletableFuture<byte[]> result = new CompletableFuture<>();
        private final ByteArrayOutputStream bytes = new ByteArrayOutputStream();
        private Flow.Subscription subscription;
        @Override public CompletionStage<byte[]> getBody() { return result; }
        @Override public void onSubscribe(Flow.Subscription value) { subscription = value; value.request(1); }
        @Override public void onNext(List<ByteBuffer> buffers) {
            for (ByteBuffer buffer : buffers) {
                if (bytes.size() + buffer.remaining() > RESPONSE_LIMIT) {
                    subscription.cancel(); result.completeExceptionally(denied()); return;
                }
                while (buffer.hasRemaining()) bytes.write(buffer.get());
            }
            subscription.request(1);
        }
        @Override public void onError(Throwable error) { result.completeExceptionally(denied()); }
        @Override public void onComplete() { result.complete(bytes.toByteArray()); }
    }

    private String token() throws IOException {
        String token = text(custodiedFile(tokenFile, 4096, projectedRoot)).strip();
        if (token.length() < 16 || token.length() > 2048 || !token.matches("[A-Za-z0-9._-]+")) throw denied();
        return token;
    }

    private static String required(Map<String, String> environment, String setting) {
        String value = environment.get("MEDICURIA_KMS_TRANSIT_" + setting);
        if (value == null || value.isBlank() || value.length() > 4096) throw denied();
        return value;
    }

    private static SSLContext sslContext(Map<String, String> environment) throws Exception {
        String projected = environment.get("MEDICURIA_KMS_TRANSIT_PROJECTED_ROOT");
        Path projectedRoot = projected == null || projected.isBlank() ? null : Path.of(projected);
        byte[] caBytes = custodiedFile(Path.of(required(environment, "CA_FILE")), 131072, projectedRoot);
        var certificates = CertificateFactory.getInstance("X.509").generateCertificates(new java.io.ByteArrayInputStream(caBytes));
        if (certificates.isEmpty()) throw denied();
        var trust = KeyStore.getInstance("PKCS12"); trust.load(null, null);
        int number = 0;
        for (var certificate : certificates) trust.setCertificateEntry("ca-" + number++, certificate);
        var trustManagers = TrustManagerFactory.getInstance(TrustManagerFactory.getDefaultAlgorithm());
        trustManagers.init(trust);
        char[] password = text(custodiedFile(Path.of(required(environment, "CLIENT_PASSWORD_FILE")), 4096, projectedRoot)).strip().toCharArray();
        byte[] keystoreBytes = custodiedFile(Path.of(required(environment, "CLIENT_KEYSTORE_FILE")), 262144, projectedRoot);
        try {
            var keys = KeyStore.getInstance("PKCS12");
            keys.load(new java.io.ByteArrayInputStream(keystoreBytes), password);
            var keyManagers = KeyManagerFactory.getInstance(KeyManagerFactory.getDefaultAlgorithm());
            keyManagers.init(keys, password);
            var context = SSLContext.getInstance("TLSv1.3");
            context.init(keyManagers.getKeyManagers(), trustManagers.getTrustManagers(), null);
            return context;
        } finally {
            Arrays.fill(password, '\0');
            Arrays.fill(keystoreBytes, (byte) 0);
        }
    }

    private static Map<String, Receipt> readReceipts(Path path, Path projectedRoot) throws IOException {
        String text = text(custodiedFile(path, 131072, projectedRoot));
        Map<String, Receipt> result = new LinkedHashMap<>();
        for (String line : text.split("\\R")) {
            if (line.isBlank() || line.startsWith("#")) continue;
            String[] entry = line.split("=", 2);
            if (entry.length != 2 || !KEY_ID.matcher(entry[0]).matches()) throw denied();
            String[] receipt = entry[1].split("\\|", -1);
            if (receipt.length != 2 || !SEGMENT.matcher(receipt[0]).matches() ||
                !CIPHERTEXT.matcher(receipt[1]).matches() || result.putIfAbsent(entry[0], new Receipt(receipt[0], receipt[1])) != null) throw denied();
            if (result.size() > 128) throw denied();
        }
        if (result.isEmpty()) throw denied();
        return Map.copyOf(result);
    }

    static byte[] privateFile(Path path, int limit) throws IOException {
        if (!path.isAbsolute() || !Files.isRegularFile(path, LinkOption.NOFOLLOW_LINKS) || Files.isSymbolicLink(path) || Files.size(path) > limit) throw denied();
        var view = Files.getFileAttributeView(path, java.nio.file.attribute.PosixFileAttributeView.class, LinkOption.NOFOLLOW_LINKS);
        if (view != null) {
            Set<PosixFilePermission> permissions = view.readAttributes().permissions();
            for (var permission : permissions) {
                if (permission.name().startsWith("GROUP_") || permission.name().startsWith("OTHERS_")) throw denied();
            }
        } else {
            var acl = Files.getFileAttributeView(path, java.nio.file.attribute.AclFileAttributeView.class, LinkOption.NOFOLLOW_LINKS);
            if (acl == null) throw denied();
            var owner = acl.getOwner();
            for (var entry : acl.getAcl()) {
                if (entry.type() == java.nio.file.attribute.AclEntryType.ALLOW && !entry.principal().equals(owner)) throw denied();
            }
        }
        try (InputStream input = Files.newInputStream(path, LinkOption.NOFOLLOW_LINKS)) {
            byte[] data = input.readNBytes(limit + 1);
            if (data.length > limit) throw denied();
            return data;
        }
    }

    static byte[] custodiedFile(Path path, int limit, Path projectedRoot) throws IOException {
        if (projectedRoot == null) return privateFile(path, limit);
        // Kubernetes Secret volumes use kubelet-owned atomic symlinks. Accept
        // them only within an explicitly configured, protected Linux mount.
        if (!path.isAbsolute() || !projectedRoot.isAbsolute() ||
            !path.normalize().startsWith(projectedRoot.normalize())) throw denied();
        Path root = projectedRoot.toRealPath();
        Path resolved = path.toRealPath();
        if (!resolved.startsWith(root) || !Files.isRegularFile(resolved, LinkOption.NOFOLLOW_LINKS) || Files.size(resolved) > limit) throw denied();
        for (Path current = resolved; current != null && current.startsWith(root); current = current.getParent()) {
            if (!Integer.valueOf(0).equals(Files.getAttribute(current, "unix:uid", LinkOption.NOFOLLOW_LINKS))) throw denied();
            Set<PosixFilePermission> permissions = Files.getPosixFilePermissions(current, LinkOption.NOFOLLOW_LINKS);
            if (permissions.contains(PosixFilePermission.GROUP_WRITE) || permissions.contains(PosixFilePermission.OTHERS_WRITE)) throw denied();
            if (current.equals(resolved) && (permissions.contains(PosixFilePermission.OTHERS_READ) ||
                permissions.contains(PosixFilePermission.OWNER_WRITE))) throw denied();
        }
        try (InputStream input = Files.newInputStream(resolved, LinkOption.NOFOLLOW_LINKS)) {
            byte[] data = input.readNBytes(limit + 1);
            if (data.length > limit) throw denied();
            return data;
        }
    }

    private static String text(byte[] bytes) {
        try {
            return StandardCharsets.UTF_8.newDecoder().onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT).decode(ByteBuffer.wrap(bytes)).toString();
        } catch (Exception error) { throw denied(); }
    }

    @SuppressWarnings("unchecked")
    private static Map<String, Object> object(Object value) {
        if (!(value instanceof Map<?, ?>)) throw denied();
        return (Map<String, Object>) value;
    }

    private static SecurityException denied() { return new SecurityException("kms_transit_denied"); }
}
