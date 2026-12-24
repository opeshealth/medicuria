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

 /** Raised when a configured external source (terminology, policy store, device registry) cannot answer. A capture is then recorded as not interpreted; a device claim fails closed. */
 public static final class SourceUnavailableException extends RuntimeException {
  public SourceUnavailableException(String source){super(source+" unavailable");}
 }

 // ---- M30 terminology (contract only) ----
 public enum Lookup { KNOWN, UNKNOWN }
 /** Implemented by the M30 terminology service adapter. The meaning of a code or a UCUM unit is that service's decision, never this module's. */
 public interface TerminologySource {
  Lookup code(String code) throws SourceUnavailableException;
  Lookup unit(String unit) throws SourceUnavailableException;
  /** Whether the unit is reviewed for this code. A source without pairs answers for the unit alone. */
  default Lookup unitFor(String code,String unit) throws SourceUnavailableException {return unit(unit);}
  /** One capture's view of the facility's reviewed content, read before the patient record is locked. */
  default TerminologySource forDecision(UUID tenant,UUID facility) throws SourceUnavailableException {return this;}
  /** The exact reviewed version that answered for this code, kept with the measurement; null when the source has none. */
  default String reference(String code){return null;}
 }

 // ---- reviewed policy (store: ObservationPolicyJdbc) ----
 public enum PolicyKind { REFERENCE_RANGE, PLAUSIBILITY, CRITICAL, STALENESS }
 public record ActivePolicy(UUID policyId,PolicyKind kind,String code,String unit,int version,BigDecimal lower,BigDecimal upper,
                            Integer maxAgeSeconds,Integer maxFutureSkewSeconds){}
 /** Returns only ACTIVE, reviewed policies for the caller's tenant and facility. An empty list means "nothing to evaluate against". */
 public interface PolicySource {
  List<ActivePolicy> active(UUID tenant,UUID facility,String code,String unit) throws SourceUnavailableException;
  /** The policies for one patient: a critical limit entered for an age counts only for patients of that age. A source without ages answers the same for everyone. */
  default List<ActivePolicy> active(UUID tenant,UUID facility,UUID patient,String code,String unit) throws SourceUnavailableException {return active(tenant,facility,code,unit);}
  /** A source that opens the store it reads from for the asked facility. */
  static PolicySource of(java.util.function.BiFunction<UUID,UUID,PolicySource> store){
   return new PolicySource(){
    @Override public List<ActivePolicy> active(UUID t,UUID f,String code,String unit){return store.apply(t,f).active(t,f,code,unit);}
    @Override public List<ActivePolicy> active(UUID t,UUID f,UUID patient,String code,String unit){return store.apply(t,f).active(t,f,patient,code,unit);}
   };
  }
 }
 /** The facility setting "Device readings must be verified" (V1061, default off). Throws SourceUnavailableException when it cannot be read. */
 public interface DeviceVerificationSource {
  boolean required(UUID tenant,UUID facility) throws SourceUnavailableException;
 }

 // ---- M36 device source references (contract only) ----
 public enum DeviceStatus { REGISTERED_ACTIVE, UNKNOWN, REVOKED, UNMAPPED, NOT_ASSOCIATED }
 /** One recorded measurement whose device provenance is claimed. Every value comes from the stored aggregate, never from the request. */
 public record DeviceClaim(UUID tenant,UUID facility,UUID patient,String device,String code,String unit,Instant measuredAt){}
 /** reference names the M36 records that supported a REGISTERED_ACTIVE answer; null when the registry has none. */
 public record DeviceEvidence(DeviceStatus status,String reference){}
 /** Implemented by the M36 device registry adapter (M36DeviceRegistry). */
 public interface DeviceSourceRegistry {
  DeviceStatus status(UUID tenant,UUID facility,String deviceRef) throws SourceUnavailableException;
  /** Provenance of one measurement: the device, its reviewed mapping and its verified patient association. */
  default DeviceEvidence evidence(DeviceClaim c) throws SourceUnavailableException {return new DeviceEvidence(status(c.tenant(),c.facility(),c.device()),null);}
 }

 // ---- local alerts (store: ObservationAlertJdbc) ----
 public enum AlertKind { CRITICAL, INTERPRETATION_UNAVAILABLE }
 /** Identifiers only: no value, code or name. policyId and direction are null unless the kind is CRITICAL; reasonCode names the source that did not answer; recipient is the encounter's responsible clinician or null. */
 public record ObservationAlert(UUID alertId,AlertKind kind,String reasonCode,UUID commandId,UUID patient,UUID encounter,UUID observation,
                                String direction,UUID policyId,Integer policyVersion,UUID recipient,Instant raisedAt){}
 /** Writes the alert and its outbox event on the connection that writes the measurement, so both commit or neither does. No network call is allowed here. */
 @FunctionalInterface public interface AlertSink {
  void record(java.sql.Connection transaction,org.medicuria.security.TrustedAccessContext actor,ObservationAlert alert);
 }

 // ---- quarantine sink ----
 public record QuarantineRequest(UUID commandId,UUID patient,UUID encounter,String operation,String code,String unit,
                                 String reasonCode,UUID policyId,java.util.Map<String,String> inputs,Instant at){}
 public interface QuarantineSink {
  void quarantine(org.medicuria.security.TrustedAccessContext actor,QuarantineRequest request);
 }
}
