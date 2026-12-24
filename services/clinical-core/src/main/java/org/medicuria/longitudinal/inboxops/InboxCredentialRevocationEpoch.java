package org.medicuria.longitudinal.inboxops;
import java.util.*;
import java.time.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
/**
 * Trusted issuer revocation epoch and credential validity fence for consumers. A pure check for reading events from a message broker: it throws when
 * anything is missing or wrong, and the caller supplies trusted facts and the transaction. No broker is connected: only the unit test of this class
 * calls it.
 */
public final class InboxCredentialRevocationEpoch {
 private InboxCredentialRevocationEpoch(){}
 private static void require(boolean condition){if(!condition)throw new SecurityException("clinical event unavailable");}

 public record Token(UUID principal,long issuedEpoch,Instant expiresAt){public Token{Objects.requireNonNull(principal);Objects.requireNonNull(expiresAt);require(issuedEpoch>=1);}}
 public static void admit(Token token,long currentEpoch,Set<UUID> revoked,Instant now){
  Objects.requireNonNull(revoked);Objects.requireNonNull(now);
  require(token!=null&&currentEpoch>=1&&token.issuedEpoch()>=currentEpoch&&!revoked.contains(token.principal())&&now.isBefore(token.expiresAt()));
 }

}
