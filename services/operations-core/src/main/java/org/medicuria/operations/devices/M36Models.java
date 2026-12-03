package org.medicuria.operations.devices;

import java.time.Instant;
import java.util.UUID;

/** Strict request DTOs. No client-supplied verdict, state, verifier or reviewer. Opaque references only (no names, no free text). */
public final class M36Models {
 private M36Models(){}
 public record ModelReq(String vendorRef,String modelRef,String protocolRef,UUID commandId){}
 public record DecisionReq(String decision,UUID commandId){}
 public record PolicyReq(Integer maxClockSkewSeconds,Integer heartbeatStaleSeconds,UUID commandId){}
 public record EnrolReq(UUID modelId,String serialRef,String locationRef,String firmwareRef,UUID gatewayId,
                        String credentialRef,UUID commandId){}
 public record DeviceActionReq(String action,long expectedVersion,String reasonCode,String locationRef,UUID commandId){}
 public record MappingReq(String sourceCode,String observationCode,String unit,UUID commandId){}
 public record AssociationReq(UUID deviceId,UUID patientRef,String locationRef,Instant startsAt,UUID commandId){}
 public record AssociationActionReq(String action,UUID commandId){}
 public record IngestReq(UUID deviceId,String sourceCode,String value,String unit,Instant deviceTime,
                         String rawRef,String rawDigest,UUID commandId){}
 public record ReviewReq(String decision,UUID associationId,String noteCode,UUID commandId){}
 public record GatewayReq(String gatewayRef,String locationRef,UUID commandId){}
 public record GatewayReportReq(String statusCode,Integer queueDepth,Integer retryCount,Instant lastDeliveryAt,
                                Integer clockDriftSeconds,String firmwareRef,String errorCode,UUID commandId,
                                UUID diagnosticId,UUID keyId,String signature){
  /** Ordinary heartbeat report: answers no diagnostic request. */
  public GatewayReportReq(String statusCode,Integer queueDepth,Integer retryCount,Instant lastDeliveryAt,
                          Integer clockDriftSeconds,String firmwareRef,String errorCode,UUID commandId){
   this(statusCode,queueDepth,retryCount,lastDeliveryAt,clockDriftSeconds,firmwareRef,errorCode,commandId,null,null,null);
  }
 }
 public record GatewayKeyReq(String publicKey,UUID commandId){}
 public record DiagnosticReq(UUID commandId){}
}
