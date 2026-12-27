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
 * Hands each approved M01 merge (patient.merged) and each approved reversal (patient.unmerged) to the health programmes service
 * (POST /api/v1/programmes/identity/merge-notices), which tells OHN through the exchange outbox when both patients hold an OHN Health ID link.
 * The message holds the two patient references, the kind and the synthetic flag only. The outbox event id is the Idempotency-Key, so a retry after a lost
 * answer tells nothing twice. Only these two event types are claimed, so the other patient events stay pending for their own consumers. A programmes outage
 * keeps the event pending for as long as it lasts; a refusal is dead-lettered after 10 attempts. Off unless MEDICURIA_M01_PROGRAMMES_* is configured.
 */
public final class PatientOhnMergeRelay implements ClinicalOutboxDispatcher.Sink {
 public static final String PREFIX="MEDICURIA_M01_PROGRAMMES_";
 static final Set<String> PERMISSIONS=Set.of("programmes:outbox:command"),EVENTS=Set.of("patient.merged","patient.unmerged");
 static final String PATH="/api/v1/programmes/identity/merge-notices";
 private static final UUID SENDER=UUID.nameUUIDFromBytes("medicuria.system.m01-ohn-merge-relay".getBytes(StandardCharsets.UTF_8));
 private static final System.Logger LOG=System.getLogger(PatientOhnMergeRelay.class.getName());
 private final ServiceReader programmes;private final boolean synthetic;private final Clock clock;
 /** Blood bank and theatre follow the merge ({@link PatientProofRevocationRelay#OPERATIONS_PREFIX}); null while the operations service is not connected. */
 private final ServiceReader operations;
 PatientOhnMergeRelay(ServiceReader programmes,boolean synthetic,Clock clock){this(programmes,null,synthetic,clock);}
 PatientOhnMergeRelay(ServiceReader programmes,ServiceReader operations,boolean synthetic,Clock clock){this.programmes=Objects.requireNonNull(programmes);this.operations=operations;this.synthetic=synthetic;this.clock=Objects.requireNonNull(clock);}

 /** Null, with a warning, when the settings are absent or invalid: the events then stay pending and nothing is claimed. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX))){
    String flag=ServiceReader.Https.required(env,PREFIX+"SYNTHETIC");
    if(!Set.of("true","false").contains(flag))throw new IllegalArgumentException("synthetic flag");
    return runner(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),PatientProofRevocationRelay.operations(env,cell,tenant,clock,warnings),Boolean.parseBoolean(flag),dispatcher,clock);
   }
   warnings.add(PREFIX+"* is not configured: patient merges and reversals stay pending and OHN is not told of them.");
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid: patient merges and reversals stay pending and OHN is not told of them.");}
  return null;
 }
 static ClinicalOutboxRunner runner(ServiceReader programmes,boolean synthetic,ClinicalOutboxDispatcher.Connections dispatcher,Clock clock){return runner(programmes,null,synthetic,dispatcher,clock);}
 static ClinicalOutboxRunner runner(ServiceReader programmes,ServiceReader operations,boolean synthetic,ClinicalOutboxDispatcher.Connections dispatcher,Clock clock){
  return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(5)),Set.of("patient"),null,
   new PatientOhnMergeRelay(programmes,operations,synthetic,clock),clock,null,()->{},EVENTS);
 }

 /** The hand-over of one event. The other patient comes from the event (payload targetPatientId); an event without it cannot be told. */
 Map<String,Object> request(ClinicalOutboxDispatcher.Event e){
  if(!EVENTS.contains(e.eventType())||!"patient".equals(e.aggregateType()))throw new IllegalStateException("not a patient merge or reversal");
  var m=java.util.regex.Pattern.compile("\"targetPatientId\"\\s*:\\s*\"([0-9a-fA-F-]{36})\"").matcher(e.payload()==null?"":e.payload());
  if(!m.find())throw new IllegalStateException("merge event without the other patient");
  Map<String,Object> body=new TreeMap<>();
  body.put("kind","patient.merged".equals(e.eventType())?"MERGED":"UNMERGED");body.put("sourcePatientRef",e.aggregateId().toString());
  body.put("targetPatientRef",UUID.fromString(m.group(1)).toString());body.put("occurredAt",(e.createdAt()!=null?e.createdAt():clock.instant()).toString());   // the time of the merge itself, so a retry sends the same notice
  body.put("synthetic",synthetic);
  return body;
 }

 /** Sends one notice. No answer keeps the event waiting; a refusal counts as a failed attempt. */
 @Override public void publish(ClinicalOutboxDispatcher.Event e) throws Exception {
  var body=request(e);
  // First, because it is inside the hospital. No answer here never keeps the notice from the programmes service: the event waits and is sent again, and both know a repeat by its id.
  Exception waits=null;
  if(operations!=null)try{PatientProofRevocationRelay.tellOperations(operations,e,String.valueOf(body.get("kind")),UUID.fromString((String)body.get("targetPatientRef")));}
  catch(Exception notYet){waits=notYet;}
  ServiceReader.Reply reply;
  try{reply=programmes.command(new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of()),PATH,e.eventId(),body);}
  catch(SafetyRefused r){
   LOG.log(System.Logger.Level.WARNING,"programmes service unavailable for patient merge notice (event "+e.eventId()+", attempt "+e.attempt()+"); it is retried");
   throw new ClinicalOutboxDispatcher.Unavailable("PROGRAMMES_UNAVAILABLE");
  }
  if(reply.status()==200||reply.status()==201){if(waits!=null)throw waits;return;}
  LOG.log(System.Logger.Level.ERROR,"programmes service refused patient merge notice (event "+e.eventId()+", status "+reply.status()+"); it is dead-lettered after 10 attempts");
  throw new IllegalStateException("programmes refused the merge notice");
 }
}
