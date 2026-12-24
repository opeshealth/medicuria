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
 /** The mark was taken back. Only the portal uses it: cancelled appointments stay cancelled. */
 static final String DEATH_CORRECTED="patient.death_mark_corrected";
 /** The patient portal (M18) closes the account and the family's access after a death, and opens them again when the mark is taken back. Optional. */
 public static final String PORTAL_PREFIX="MEDICURIA_M01_PORTAL_";
 static final Set<String> PORTAL_PERMISSIONS=Set.of("m18:death_mark");
 static final String PORTAL_PATH="/api/v1/portal/patient-deaths";
 static final String EVENT="patient.identity.proofs_revoked",PATH="/api/v1/scheduling/patient-proofs/revocations";
 private static final UUID SENDER=UUID.nameUUIDFromBytes("medicuria.system.m01-proof-revocation-relay".getBytes(StandardCharsets.UTF_8));
 private static final System.Logger LOG=System.getLogger(PatientProofRevocationRelay.class.getName());
 private final ServiceReader scheduling;
 /** Null when this hospital has no portal, or it is not connected yet. */
 private final ServiceReader portal;
 PatientProofRevocationRelay(ServiceReader scheduling,ServiceReader portal){this.scheduling=Objects.requireNonNull(scheduling);this.portal=portal;}

 /** Null, with a warning, when the settings are absent or invalid: the events then stay pending and nothing is claimed. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))
    return runner(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),portal(env,cell,tenant,clock,warnings),dispatcher,clock);
   warnings.add(PREFIX+"* is not configured: identity proof revocations stay pending and the scheduling service keeps its copies until it is.");
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid: identity proof revocations stay pending and the scheduling service keeps its copies until it is.");}
  return null;
 }
 /** A wrong portal setting never stops the cancelling of appointments: it is only named. */
 private static ServiceReader portal(Map<String,String> env,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PORTAL_PREFIX)))return new ServiceReader.Https(env,PORTAL_PREFIX,PORTAL_PERMISSIONS,cell,tenant,clock);
   warnings.add(PORTAL_PREFIX+"* is not configured: a recorded death does not close the patient's portal account or the family's access.");
  }catch(IllegalArgumentException e){warnings.add(PORTAL_PREFIX+"* is invalid: a recorded death does not close the patient's portal account or the family's access.");}
  return null;
 }
 static ClinicalOutboxRunner runner(ServiceReader scheduling,ClinicalOutboxDispatcher.Connections dispatcher,Clock clock){return runner(scheduling,null,dispatcher,clock);}
 static ClinicalOutboxRunner runner(ServiceReader scheduling,ServiceReader portal,ClinicalOutboxDispatcher.Connections dispatcher,Clock clock){
  return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(5)),Set.of("patient","patient_death"),null,
   new PatientProofRevocationRelay(scheduling,portal),clock,null,()->{},portal==null?Set.of(EVENT,DEATH):Set.of(EVENT,DEATH,DEATH_CORRECTED));
 }

 /**
  * Tells scheduling to revoke its copies, and the portal when a death is marked or corrected.
  * No answer keeps the event waiting. Every retry carries the same event id.
  */
 @Override public void publish(ClinicalOutboxDispatcher.Event e) throws Exception {
  if(portal!=null&&DEATH_CORRECTED.equals(e.eventType())&&"patient_death".equals(e.aggregateType())){tellPortal(e,false);return;}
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
  if(death&&portal!=null)tellPortal(e,true);
 }
 /** After an outage the whole event is sent again; scheduling recognises the repeat by the event id. */
 private void tellPortal(ClinicalOutboxDispatcher.Event e,boolean deceased) throws Exception {
  ServiceReader.Reply reply;
  try{
   reply=portal.command(new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of()),PORTAL_PATH,e.eventId(),
    Map.of("patientRef",e.aggregateId().toString(),"revision",e.aggregateRevision(),"deceased",deceased,"sourceEventId",e.eventId().toString()));
  }catch(SafetyRefused r){
   LOG.log(System.Logger.Level.WARNING,"M18 unavailable for a death mark (event "+e.eventId()+", attempt "+e.attempt()+"); it is retried");
   throw new ClinicalOutboxDispatcher.Unavailable("M18_UNAVAILABLE");
  }
  if(reply.status()!=200)throw new IllegalStateException("M18 refused the death mark");
 }
}
