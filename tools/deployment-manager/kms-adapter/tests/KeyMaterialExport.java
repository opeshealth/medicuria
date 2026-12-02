package org.medicuria.sedm.kms;

import java.nio.file.Files;
import java.nio.file.Path;
import java.security.KeyStore;
import java.util.Base64;

/** Exports only generated test fixture TLS material for the isolated provider server. */
public final class KeyMaterialExport {
    public static void main(String[] args) throws Exception {
        Path directory = Path.of(args[0]);
        char[] password = Files.readString(directory.resolve("password.txt")).strip().toCharArray();
        var keys = KeyStore.getInstance("PKCS12");
        try (var input = Files.newInputStream(directory.resolve("client.p12"))) { keys.load(input, password); }
        byte[] key = keys.getKey("fixture", password).getEncoded();
        String encoded = Base64.getMimeEncoder(64, new byte[]{'\n'}).encodeToString(key);
        Files.writeString(directory.resolve("client-key.pem"), "-----BEGIN PRIVATE KEY-----\n" + encoded + "\n-----END PRIVATE KEY-----\n");
        java.util.Arrays.fill(key, (byte) 0); java.util.Arrays.fill(password, '\0');
    }
}
