package org.medicuria.longitudinal.inboxops;
import java.util.*;
import java.time.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
/**
 * Cross-check source and destination privacy-minimal event fingerprint without content. A pure check for reading events from a message broker: it throws
 * when anything is missing or wrong, and the caller supplies trusted facts and the transaction. No broker is connected: only the unit test of this class
 * calls it.
 */
public final class InboxSourceSinkReconciliation {
 private InboxSourceSinkReconciliation(){}
 private static void require(boolean condition){if(!condition)throw new SecurityException("clinical event unavailable");}

 public record Fingerprint(UUID tenant,UUID facility,UUID patient,UUID encounter,UUID event,long revision,String hash){
  public Fingerprint{Objects.requireNonNull(tenant);Objects.requireNonNull(facility);Objects.requireNonNull(patient);Objects.requireNonNull(encounter);Objects.requireNonNull(event);require(revision>=1&&hash!=null&&hash.matches("[0-9a-f]{64}"));}
 }
 public static void verify(Fingerprint source,Fingerprint sink){require(source!=null&&source.equals(sink));}

}
