package org.medicuria.registration;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.safety.SafetyRefused;
import org.medicuria.safety.ServiceReader;
import org.medicuria.security.TrustedAccessContext;

/**
 * Carries an M01 identity change to the scheduling service (M02): when a merge or its reversal revokes the proofs of a patient here
 * (PatientIdentityProofService, event patient.identity.proofs_revoked), M02 revokes its own copies of that patient's proofs too.
 * The message holds the patient reference and the event id only. The event id is both the Idempotency-Key and M02's inbox id, so a retry after a lost
 * answer revokes nothing twice. An M02 outage keeps the event pending for as long as it lasts; only this event type is claimed, so the other
 * patient events stay pending for their own consumers.
 */
public final class PatientProofRevocationRelay implements ClinicalOutboxDispatcher.Sink {
 public static final String PREFIX="MEDICURIA_M01_SCHEDULING_";
 static final Set<String> PERMISSIONS=Set.of("m02:proof_revoke");
 /** A patient was marked as having died (V1241): scheduling cancels the future appointments, the waiting list entries and with them the reminders. */
 static final String DEATH="patient.death_marked";
 static final String EVENT="patient.identity.proofs_revoked",PATH="/api/v1/scheduling/patient-proofs/revocations";
 private static final UUID SENDER=UUID.nameUUIDFromBytes("medicuria.system.m01-proof-revocation-relay".getBytes(StandardCharsets.UTF_8));
 private static final System.Logger LOG=System.getLogger(PatientProofRevocationRelay.class.getName());
 private final ServiceReader scheduling;
 PatientProofRevocationRelay(ServiceReader scheduling){this.scheduling=Objects.requireNonNull(scheduling);}

 /** Null, with a warning, when the settings are absent or invalid: the events then stay pending and nothing is claimed. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))return runner(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),dispatcher,clock);
   warnings.add(PREFIX+"* is not configured: identity proof revocations stay pending and the scheduling service keeps its copies until it is.");
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid: identity proof revocations stay pending and the scheduling service keeps its copies until it is.");}
  return null;
 }
 static ClinicalOutboxRunner runner(ServiceReader scheduling,ClinicalOutboxDispatcher.Connections dispatcher,Clock clock){
  return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(5)),Set.of("patient","patient_death"),null,
   new PatientProofRevocationRelay(scheduling),clock,null,()->{},Set.of(EVENT,DEATH));
 }

 @Override public void publish(ClinicalOutboxDispatcher.Event e) throws Exception {
  boolean death=DEATH.equals(e.eventType())&&"patient_death".equals(e.aggregateType());
  if(!death&&(!EVENT.equals(e.eventType())||!"patient".equals(e.aggregateType())))throw new IllegalStateException("not an identity proof revocation");
  ServiceReader.Reply reply;
  try{
   reply=scheduling.command(new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of()),PATH,e.eventId(),
    Map.of("patientRef",e.aggregateId().toString(),"reason",death?"DECEASED":"IDENTITY_CHANGED","sourceEventId",e.eventId().toString()));
  }catch(SafetyRefused r){
   LOG.log(System.Logger.Level.WARNING,"M02 unavailable for identity proof revocation (event "+e.eventId()+", attempt "+e.attempt()+"); it is retried");
   throw new ClinicalOutboxDispatcher.Unavailable("M02_UNAVAILABLE");
  }
  if(reply.status()!=200)throw new IllegalStateException("M02 refused the revocation");
 }
}
