package org.medicuria.observation;

import java.math.BigDecimal;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

/**
 * M06 contracts to other bounded contexts and to the governed policy store. Interfaces and fail-closed behaviour only:
 * no clinical code list, no threshold and no approval is embedded anywhere in this package.
 */
public final class ObservationPorts {
 private ObservationPorts(){}

 /** Raised when a configured external source (terminology, policy store, device registry, escalation) cannot answer. Callers fail closed. */
 public static final class SourceUnavailableException extends RuntimeException {
  public SourceUnavailableException(String source){super(source+" unavailable");}
 }

 // ---- M30 terminology (contract only) ----
 public enum Lookup { KNOWN, UNKNOWN }
 /** Implemented by the M30 terminology service adapter. The meaning of a code or a UCUM unit is that service's decision, never this module's. */
 public interface TerminologySource {
  Lookup code(String code) throws SourceUnavailableException;
  Lookup unit(String unit) throws SourceUnavailableException;
 }

 // ---- reviewed policy (store: ObservationPolicyJdbc) ----
 public enum PolicyKind { REFERENCE_RANGE, PLAUSIBILITY, CRITICAL, STALENESS }
 public record ActivePolicy(UUID policyId,PolicyKind kind,String code,String unit,int version,BigDecimal lower,BigDecimal upper,
                            Integer maxAgeSeconds,Integer maxFutureSkewSeconds){}
 /** Returns only ACTIVE, reviewed policies for the caller's tenant and facility. An empty list means "nothing to evaluate against". */
 public interface PolicySource {
  List<ActivePolicy> active(UUID tenant,UUID facility,String code,String unit) throws SourceUnavailableException;
 }

 // ---- M36 device source references (contract only) ----
 public enum DeviceStatus { REGISTERED_ACTIVE, UNKNOWN, REVOKED }
 /** Implemented by the M36 device registry adapter; M36 is gated (Issue #71), so no production adapter ships. */
 public interface DeviceSourceRegistry {
  DeviceStatus status(UUID tenant,UUID facility,String deviceRef) throws SourceUnavailableException;
 }

 // ---- M37 critical-result escalation (contract only) ----
 /** What M37 receives. Deliberately carries no patient name; the reference is the patient/encounter identifiers inside the verified scope. */
 public record CriticalResultNotice(UUID tenant,UUID facility,UUID patient,UUID encounter,UUID commandId,String code,String unit,
                                    String direction,UUID policyId,int policyVersion,Instant raisedAt){}
 public record EscalationReceipt(String reference){}
 /** Implemented by the M37 notification/escalation adapter. Must be idempotent per commandId (the gateway retries on replay). */
 public interface CriticalResultEscalation {
  EscalationReceipt raise(CriticalResultNotice notice) throws SourceUnavailableException;
 }
 /** Default when M37 is not wired: raising always fails, so a critical-flagged capture is never reported as escalated. */
 public static final class UnavailableEscalation implements CriticalResultEscalation {
  @Override public EscalationReceipt raise(CriticalResultNotice notice){throw new SourceUnavailableException("critical-result escalation");}
 }

 // ---- quarantine sink ----
 public record QuarantineRequest(UUID commandId,UUID patient,UUID encounter,String operation,String code,String unit,
                                 String reasonCode,UUID policyId,java.util.Map<String,String> inputs,Instant at){}
 public interface QuarantineSink {
  void quarantine(org.medicuria.security.TrustedAccessContext actor,QuarantineRequest request);
 }
}
