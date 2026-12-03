package org.medicuria.integrationmanagement;

import java.util.UUID;

/**
 * Contract for outbound partner delivery. The shipped build registers no network adapter:
 * a missing or unknown adapter code is recorded as NOT_CONFIGURED (fail closed). A delivery counts
 * only when an adapter returns DELIVERED with a non-blank partner acknowledgement reference.
 */
public interface OutboundAdapter{
 enum Outcome{DELIVERED,TRANSIENT_FAILURE,PERMANENT_FAILURE}
 record Request(UUID messageId,String partnerCode,String eventType,String payloadSha256,
                String mappingContractSha256,int attemptNo){}
 record Result(Outcome outcome,String ackRef,String errorCode){}
 String code();
 Result send(Request request);
}
