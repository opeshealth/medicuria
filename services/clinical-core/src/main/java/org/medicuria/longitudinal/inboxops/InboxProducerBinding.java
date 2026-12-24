package org.medicuria.longitudinal.inboxops;
import java.util.*;
import java.time.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
/**
 * Authenticated producer identity, tenant/facility binding and event type grant. A pure check for reading events from a message broker: it throws when
 * anything is missing or wrong, and the caller supplies trusted facts and the transaction. No broker is connected: only the unit test of this class
 * calls it.
 */
public final class InboxProducerBinding {
 private InboxProducerBinding(){}
 private static void require(boolean condition){if(!condition)throw new SecurityException("clinical event unavailable");}

 public record Grant(UUID producer,UUID tenant,UUID facility,Set<String> types,Instant expiresAt,boolean revoked) {
   public Grant {Objects.requireNonNull(producer);Objects.requireNonNull(tenant);Objects.requireNonNull(facility);types=Set.copyOf(types);Objects.requireNonNull(expiresAt);require(!types.isEmpty()&&types.size()<=32);}
 }
 public static void admit(Grant g,UUID producer,UUID tenant,UUID facility,String type,Instant now){
  Objects.requireNonNull(g);Objects.requireNonNull(now);
  require(!g.revoked()&&g.producer().equals(producer)&&g.tenant().equals(tenant)&&g.facility().equals(facility)&&g.types().contains(type)&&now.isBefore(g.expiresAt()));
 }

}
