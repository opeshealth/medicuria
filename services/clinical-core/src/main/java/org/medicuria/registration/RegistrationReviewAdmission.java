package org.medicuria.registration;
import java.time.*;import java.util.*;import org.medicuria.security.TrustedAccessContext;
/**
 * Internal mandatory chain of review checks. A true result is NOT external API write authorization.
 * Reference code: nothing in the running service calls it. Registration runs through PatientRegistryHttpHandler and RegistrationJdbc.
 */
public final class RegistrationReviewAdmission {
 private RegistrationReviewAdmission(){}
 /** True only when a valid proof matches this registrar, command, patient, candidate and revision, and the reviewer is somebody else. */
 public static boolean reviewed(TrustedAccessContext actor,RegistrationCommand cmd,ReviewDecisionProof proof,ReviewDecisionAuthority authority,
    UUID candidateId,long currentRevision,boolean committedAuthoritativeRow,boolean activeFacility,boolean shiftCurrent,boolean grantsCurrent,Instant now){
  return actor!=null&&cmd!=null&&proof!=null&&authority!=null&&candidateId!=null&&now!=null&&committedAuthoritativeRow
   &&RegistrationAuthorization.canRegister(actor,actor.facilityId(),activeFacility,shiftCurrent,grantsCurrent)
   &&proof.tenantId().equals(actor.tenantId())&&proof.facilityId().equals(actor.facilityId())&&proof.registrarId().equals(actor.actorId())
   &&proof.candidateId().equals(candidateId)&&proof.commandId().equals(cmd.commandId())&&proof.patientId().equals(cmd.patientId())&&proof.candidateRevision()==currentRevision&&!proof.reviewerId().equals(actor.actorId())
   &&RegistrationFingerprint.same(proof.fingerprint(),cmd.fingerprintHmac())&&authority.verify(proof,now);
 }
}
