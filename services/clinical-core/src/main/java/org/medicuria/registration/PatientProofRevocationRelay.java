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
 /** The mark was taken back: scheduling asks reception to book the cancelled appointments again, and the portal opens the account again. */
 static final String DEATH_CORRECTED="patient.death_mark_corrected";
 /** The patient portal (M18) closes the account and the family's access after a death, and opens them again when the mark is taken back. Optional. */
 public static final String PORTAL_PREFIX="MEDICURIA_M01_PORTAL_";
 static final Set<String> PORTAL_PERMISSIONS=Set.of("m18:death_mark");
 static final String PORTAL_PATH="/api/v1/portal/patient-deaths";
 static final String EVENT="patient.identity.proofs_revoked",PATH="/api/v1/scheduling/patient-proofs/revocations";
 /** Theatre, the blood bank and transport (operations-core) hear of a death and of its correction. Optional, as the portal. */
 public static final String OPERATIONS_PREFIX="MEDICURIA_M01_OPERATIONS_";
 static final Set<String> OPERATIONS_PERMISSIONS=Set.of("m37:patient_facts");
 static final String OPERATIONS_PATH="/api/v1/operations/patient-facts";
 private static final UUID SENDER=UUID.nameUUIDFromBytes("medicuria.system.m01-proof-revocation-relay".getBytes(StandardCharsets.UTF_8));
 private static final System.Logger LOG=System.getLogger(PatientProofRevocationRelay.class.getName());
 private final ServiceReader scheduling;
 /** Null when this hospital has no portal, or it is not connected yet. */
 private final ServiceReader portal;
 /** Null when the operations service is not connected yet. */
 private final ServiceReader operations;
 PatientProofRevocationRelay(ServiceReader scheduling,ServiceReader portal){this(scheduling,portal,null);}
 PatientProofRevocationRelay(ServiceReader scheduling,ServiceReader portal,ServiceReader operations){this.scheduling=Objects.requireNonNull(scheduling);this.portal=portal;this.operations=operations;}

 /** Null, with a warning, when the settings are absent or invalid: the events then stay pending and nothing is claimed. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))
    return runner(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),portal(env,cell,tenant,clock,warnings),operations(env,cell,tenant,clock,warnings),dispatcher,clock);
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
 /** As for the portal: a wrong setting is named and never stops the rest. */
 static ServiceReader operations(Map<String,String> env,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(OPERATIONS_PREFIX)))return new ServiceReader.Https(env,OPERATIONS_PREFIX,OPERATIONS_PERMISSIONS,cell,tenant,clock);
   warnings.add(OPERATIONS_PREFIX+"* is not configured: theatre, the blood bank and transport do not hear of deaths and merged records.");
  }catch(IllegalArgumentException e){warnings.add(OPERATIONS_PREFIX+"* is invalid: theatre, the blood bank and transport do not hear of deaths and merged records.");}
  return null;
 }
 static ClinicalOutboxRunner runner(ServiceReader scheduling,ClinicalOutboxDispatcher.Connections dispatcher,Clock clock){return runner(scheduling,null,null,dispatcher,clock);}
 static ClinicalOutboxRunner runner(ServiceReader scheduling,ServiceReader portal,ServiceReader operations,ClinicalOutboxDispatcher.Connections dispatcher,Clock clock){
  return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(5)),Set.of("patient","patient_death"),null,
   new PatientProofRevocationRelay(scheduling,portal,operations),clock,null,()->{},Set.of(EVENT,DEATH,DEATH_CORRECTED));
 }

 /**
  * Tells scheduling what changed, and the portal when a death is marked or corrected.
  * No answer keeps the event waiting. Every retry carries the same event id.
  */
 @Override public void publish(ClinicalOutboxDispatcher.Event e) throws Exception {
  boolean mark="patient_death".equals(e.aggregateType()),death=mark&&DEATH.equals(e.eventType()),corrected=mark&&DEATH_CORRECTED.equals(e.eventType());
  if(!death&&!corrected&&(!EVENT.equals(e.eventType())||!"patient".equals(e.aggregateType())))throw new IllegalStateException("not an identity proof revocation");
  ServiceReader.Reply reply;
  try{
   reply=scheduling.command(new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of()),PATH,e.eventId(),
    Map.of("patientRef",e.aggregateId().toString(),"reason",death?"DECEASED":corrected?"DEATH_CORRECTED":"IDENTITY_CHANGED","sourceEventId",e.eventId().toString()));
  }catch(SafetyRefused r){
   LOG.log(System.Logger.Level.WARNING,"M02 unavailable for identity proof revocation (event "+e.eventId()+", attempt "+e.attempt()+"); it is retried");
   throw new ClinicalOutboxDispatcher.Unavailable("M02_UNAVAILABLE");
  }
  if(reply.status()!=200)throw new IllegalStateException("M02 refused the revocation");
  // One service that does not answer never keeps the news from the other: the event waits and is sent again, and each knows a repeat by the event id.
  Exception waits=null;
  if((death||corrected)&&operations!=null)try{tellOperations(operations,e,death?"DECEASED":"DEATH_CORRECTED",null);}catch(Exception notYet){waits=notYet;}
  if((death||corrected)&&portal!=null)tellPortal(e,death);
  if(waits!=null)throw waits;
 }
 /** One fact about a patient record for the operations service; the event id keeps a repeat from counting twice. Also used by {@link PatientOhnMergeRelay}. */
 static void tellOperations(ServiceReader operations,ClinicalOutboxDispatcher.Event e,String kind,UUID kept) throws Exception {
  Map<String,Object> body=new TreeMap<>(Map.of("patientRef",e.aggregateId().toString(),"kind",kind,"revision",e.aggregateRevision(),"sourceEventId",e.eventId().toString()));
  if(kept!=null)body.put("keptRef",kept.toString());
  ServiceReader.Reply reply;
  try{reply=operations.command(new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of()),OPERATIONS_PATH,e.eventId(),body);}
  catch(SafetyRefused r){
   LOG.log(System.Logger.Level.WARNING,"operations unavailable for a patient fact (event "+e.eventId()+", attempt "+e.attempt()+"); it is retried");
   throw new ClinicalOutboxDispatcher.Unavailable("OPERATIONS_UNAVAILABLE");
  }
  if(reply.status()!=200)throw new IllegalStateException("operations refused the patient fact");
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
