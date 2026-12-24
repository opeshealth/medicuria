package org.medicuria.longitudinal.inboxops;
import java.util.*;
import java.time.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
/**
 * Trusted prerequisite evidence gate for inbox runtime (RLS, OIDC, KMS, Kafka, clock). A pure check for reading events from a message broker: it throws
 * when anything is missing or wrong, and the caller supplies trusted facts and the transaction. No broker is connected: only the unit test of this class
 * calls it.
 */
public final class InboxClinicalDependencyProof {
 private InboxClinicalDependencyProof(){}
 private static void require(boolean condition){if(!condition)throw new SecurityException("clinical event unavailable");}

 public record Proof(boolean rlsVerified,boolean identityVerified,boolean kmsVerified,boolean brokerVerified,boolean clockVerified,Instant expiresAt){public Proof{Objects.requireNonNull(expiresAt);}}
 public static void admit(Proof p,Instant now){require(p!=null&&now!=null&&p.rlsVerified()&&p.identityVerified()&&p.kmsVerified()&&p.brokerVerified()&&p.clockVerified()&&now.isBefore(p.expiresAt()));}

}
