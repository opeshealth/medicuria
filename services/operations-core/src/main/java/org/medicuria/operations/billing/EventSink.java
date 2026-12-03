package org.medicuria.operations.billing;

import java.time.Instant;
import java.util.Map;
import java.util.UUID;

/**
 * Delivery target of the M19 outbox relay. DELIVERY IS AT-LEAST-ONCE: the same event can reach a sink more than once (lost
 * acknowledgement, lease expiry, requeue), so every consumer MUST be idempotent on {@link Envelope#eventId()}.
 * Contract:
 *  - {@code eventId} is stable across retries and unique per event; dedupe on it (HTTP header {@code Idempotency-Key}).
 *  - {@code fence} grows on every lease of the same delivery; a consumer that tracks it may discard a lower fence than one already seen.
 *  - Events of one entity are created in order but are NOT guaranteed to arrive in order; use {@code createdAt} / entity state, not arrival order.
 *  - A sink returns OK only after durably accepting the event; anything else is retried with backoff, then dead-lettered.
 */
public interface EventSink {
 record Envelope(UUID deliveryId,UUID eventId,String consumerId,String eventType,String entityType,UUID entityId,UUID cell,UUID facility,
   Instant createdAt,Map<String,Object> payload,long fence,int attempt,String endpointUrl,String secretEnv){}
 enum Kind{OK,RETRY,PERMANENT}
 record Result(Kind kind,String code){
  public static Result ok(){return new Result(Kind.OK,null);}
  public static Result retry(String code){return new Result(Kind.RETRY,clip(code));}
  public static Result permanent(String code){return new Result(Kind.PERMANENT,clip(code));}
  private static String clip(String c){String s=c==null||c.isBlank()?"unspecified":c;return s.length()>120?s.substring(0,120):s;}
 }
 Result deliver(Envelope envelope);
}
