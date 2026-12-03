package org.medicuria.operations;

import java.util.UUID;

/** Typed outbound seam for M37. Implementations must never report success they did not receive. */
public interface NotificationDispatcher {
 String provider();
 DispatchResult dispatch(DispatchRequest request);

 /** Body is already rendered and privacy-checked. recipientRef is opaque and must never be logged. */
 record DispatchRequest(UUID itemId,UUID cell,UUID facility,int attempt,
  String channel,String recipientRef,String body,String traceId){}

 sealed interface DispatchResult {
  /** Provider ACCEPTED the message. This is NOT delivery; delivery needs a signed receipt. */
  record Accepted(String providerRef) implements DispatchResult{}
  record Transient(String code) implements DispatchResult{}
  record Permanent(String code) implements DispatchResult{}
  /** No usable provider/credentials or local backpressure: fail closed, do not consume an attempt. */
  record NotConfigured(String code) implements DispatchResult{}
 }

 /** Default when no provider contract/credentials exist: explicit integration gate, never a fake send. */
 final class FailClosed implements NotificationDispatcher {
  public String provider(){return "unconfigured";}
  public DispatchResult dispatch(DispatchRequest r){
   return new DispatchResult.NotConfigured("provider_not_configured");
  }
 }
}
