package org.medicuria.http;
import org.medicuria.security.*;
import java.time.Instant;
import java.util.*;
/** The rule for reading a patient record: the audit entry is stored first, then the data may leave. {@link ClinicalHttpGateway} reads patients through it. */
public final class AuditedPatientAccess {
 @FunctionalInterface public interface AuditSink {boolean commit(UUID actor,UUID tenant,UUID facility,UUID patient,String operation,Instant occurredAt);}
 public enum Status {OK,NOT_DISCLOSED,UNAVAILABLE}
 public record Result(Status status,PatientRecordEnvelope patient) {public Result {if((status==Status.OK)!=(patient!=null))throw new IllegalArgumentException("patient disclosure integrity");}}
 private final PatientReadService service;private final AuditSink audit;
 public AuditedPatientAccess(PatientReadService service,AuditSink audit){this.service=Objects.requireNonNull(service);this.audit=Objects.requireNonNull(audit);}
 /** When the audit entry cannot be stored the answer is UNAVAILABLE and no patient data is returned. */
 public Result read(TrustedAccessContext caller,UUID id,Instant now){
  var outcome=service.read(caller,id,now);
  if(outcome.status()==PatientReadService.Status.SERVICE_UNAVAILABLE)return new Result(Status.UNAVAILABLE,null);
  if(outcome.status()!=PatientReadService.Status.OK)return new Result(Status.NOT_DISCLOSED,null);
  try {
   if(!audit.commit(caller.actorId(),caller.tenantId(),caller.facilityId(),id,"patient:read",now))return new Result(Status.UNAVAILABLE,null);
  } catch(RuntimeException e){return new Result(Status.UNAVAILABLE,null);}
  return new Result(Status.OK,outcome.record());
 }
}
