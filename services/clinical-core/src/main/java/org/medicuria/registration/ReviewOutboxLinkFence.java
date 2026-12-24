package org.medicuria.registration;
import java.util.UUID;
/**
 * P05-B0037: audit/outbox metadata linkage before any restricted transaction.
 * Reference code: nothing in the running service calls it. Registration runs through PatientRegistryHttpHandler and RegistrationJdbc.
 */
public final class ReviewOutboxLinkFence {
 private ReviewOutboxLinkFence(){}
 /** True when the outbox event belongs to this command, version and audit digest. */
 public static boolean linked(ReviewOutboxDescriptor event,ReviewCommandEnvelope command,long version,String auditDigest){
  if(event==null||command==null||auditDigest==null)return false;
  return event.tenant().equals(command.tenant())&&event.facility().equals(command.facility())
   &&event.commandId().equals(command.command())&&event.version()==version&&version>0
   &&event.auditDigest().equals(auditDigest)&&event.kind()!=null;
 }
}
