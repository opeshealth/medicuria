package org.medicuria.longitudinal.inboxops;
import java.util.*;
import java.time.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;
/**
 * Ack must observe durable multi-stream causal receipts and audit/outbox parity. A pure check for reading events from a message broker: it throws when
 * anything is missing or wrong, and the caller supplies trusted facts and the transaction. No broker is connected: only the unit test of this class
 * calls it.
 */
public final class InboxCausalAckBarrier {
 private InboxCausalAckBarrier(){}
 private static void require(boolean condition){if(!condition)throw new SecurityException("clinical event unavailable");}

 public record Proof(Set<UUID> required,Set<UUID> committed,boolean inboxCommitted,boolean auditCommitted,boolean outboxCommitted,boolean projectionCommitted){
  public Proof{required=Set.copyOf(required);committed=Set.copyOf(committed);require(required.size()<=32);}
 }
 public static void acknowledge(Proof p){require(p!=null&&p.committed().containsAll(p.required())&&p.inboxCommitted()&&p.auditCommitted()&&p.outboxCommitted()&&p.projectionCommitted());}

}
