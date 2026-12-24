package org.medicuria.signin;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.util.Base64;
import org.bouncycastle.crypto.generators.Argon2BytesGenerator;
import org.bouncycastle.crypto.params.Argon2Parameters;

/**
 * argon2id hashes for passwords and PINs (spec D4), in the usual PHC string form. OWASP parameters: 19 MiB, 2 passes, 1 lane.
 * A stored hash with weaker parameters, another algorithm or a broken shape never verifies. Secrets are never logged here.
 */
public final class SecretHasher {
  private static final int MEMORY_KIB = 19_456, ITERATIONS = 2, LANES = 1, SALT_BYTES = 16, HASH_BYTES = 32;
  private static final String PREFIX = "$argon2id$v=19$m=" + MEMORY_KIB + ",t=" + ITERATIONS + ",p=" + LANES + "$";
  private static final Base64.Encoder ENC = Base64.getEncoder().withoutPadding();
  private static final Base64.Decoder DEC = Base64.getDecoder();
  /** Hashes worked out at the same time, each with its own memory. Requests that only wait for a slowed answer do not count here. */
  private static final java.util.concurrent.Semaphore AT_ONCE = new java.util.concurrent.Semaphore(8, true);
  private final SecureRandom random = new SecureRandom();
  private final String dummy;

  public SecretHasher() {
    dummy = hash("not-a-real-secret".toCharArray());
  }

  public String hash(char[] secret) {
    byte[] salt = new byte[SALT_BYTES];
    random.nextBytes(salt);
    return PREFIX + ENC.encodeToString(salt) + "$" + ENC.encodeToString(derive(secret, salt, HASH_BYTES));
  }

  public boolean verify(char[] secret, String stored) {
    if (secret == null || stored == null || !stored.startsWith(PREFIX)) return false;
    String[] parts = stored.substring(PREFIX.length()).split("\\$", -1);
    if (parts.length != 2) return false;
    byte[] salt, expected;
    try {
      salt = DEC.decode(parts[0]);
      expected = DEC.decode(parts[1]);
    } catch (IllegalArgumentException e) {
      return false;
    }
    if (salt.length < SALT_BYTES || expected.length < HASH_BYTES) return false;
    return MessageDigest.isEqual(expected, derive(secret, salt, expected.length));
  }

  /** Spends the same time as a real check when the staff ID is unknown, so timing does not reveal which IDs exist. */
  public boolean verifyAgainstNothing(char[] secret) {
    verify(secret, dummy);
    return false;
  }

  private static byte[] derive(char[] secret, byte[] salt, int length) {
    var params = new Argon2Parameters.Builder(Argon2Parameters.ARGON2_id).withVersion(Argon2Parameters.ARGON2_VERSION_13)
        .withMemoryAsKB(MEMORY_KIB).withIterations(ITERATIONS).withParallelism(LANES).withSalt(salt).build();
    var gen = new Argon2BytesGenerator();
    byte[] out = new byte[length];
    byte[] pw = new String(secret).getBytes(StandardCharsets.UTF_8);
    AT_ONCE.acquireUninterruptibly();
    try {
      gen.init(params);
      gen.generateBytes(pw, out);
    } finally {
      AT_ONCE.release();
      java.util.Arrays.fill(pw, (byte) 0);
    }
    return out;
  }
}
