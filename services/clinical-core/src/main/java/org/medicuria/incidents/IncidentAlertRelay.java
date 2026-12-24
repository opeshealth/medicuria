package org.medicuria.incidents;

import java.time.Clock;
import java.time.Duration;
import java.util.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Tells people about incidents, each time with a link that opens the incident itself.
 * A serious incident report reaches hospital management at once. Which harm levels are serious is the hospital's setting (immediateAlertSeverities,
 * V514): the database stamps immediate_alert on the report, and the event of that report becomes one CRITICAL M37 message to the holders of
 * m37.urgentAlertJobs (director and administrator by default), over the same connection as the other clinical alerts.
 * The person an incident is assigned to gets one message as well, unless they assigned it to themselves.
 * Each message is a fixed bilingual sentence: no category, no harm level, no name of a patient or reporter. The report is read on its own page, where
 * the permissions apply. The outbox event id is the M37 command id, so a retry after a lost answer finds the same message.
 * A report that needs no alert, or an event written before this relay told anybody about it, is finished without a message.
 */
public final class IncidentAlertRelay implements ClinicalOutboxDispatcher.Sink {
 /** The existing alert connection to M37 (the one the triage, imaging and observation alerts use). */
 public static final String PREFIX="MEDICURIA_M06_ALERTS_";
 static final String AGGREGATE="nursing_incident",EVENT="nursing_incident.reported",ASSIGNED="nursing_incident.assigned",PATH="/api/v1/operations/connectors/M37/compose",TELL="alertManagement",TELL_ASSIGNEE="tellAssignee";
 /** One address for every reader: the page shows the follow-up steps to those who may take them and the report alone to the person it is given to. */
 static final String PAGE="/workforce/incidents/";
 static final Set<String> PERMISSIONS=Set.of("m37:create");
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000003e1");
 private static final System.Logger LOG=System.getLogger(IncidentAlertRelay.class.getName());
 private final ServiceReader writer;
 IncidentAlertRelay(ServiceReader writer){this.writer=Objects.requireNonNull(writer);}

 /** Null, with a warning, when the alert connection is absent or invalid: the events then stay pending and are sent once it is configured. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  String effect=": a serious incident is on the Incidents page, but no M37 message is sent, and nobody is told that an incident is given to them.";
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))
    return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),Set.of(AGGREGATE),null,
     new IncidentAlertRelay(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock)),clock,null,()->{},Set.of(EVENT,ASSIGNED));
   warnings.add(PREFIX+"* is not configured"+effect);
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid"+effect);}
  return null;
 }
 static Map<String,Object> message(UUID event,UUID incident){
  return Map.of("commandId",event.toString(),"recipientRef","role:HOSPITAL_MANAGEMENT","link",PAGE+incident,
   "title","A serious incident was reported / Un incident grave a été signalé",
   "body","Open the incident to read the report and decide who follows it up. / Ouvrez l’incident pour lire le rapport et décider qui en assure le suivi.","severity","CRITICAL","locale","en");
 }
 static Map<String,Object> assignedMessage(UUID event,UUID incident,UUID person){
  return Map.of("commandId",event.toString(),"recipientRef","staff:"+person,"link",PAGE+incident,
   "title","An incident was given to you to follow up / Un incident vous a été confié pour suivi",
   "body","Open the incident to read the report, then add what you found and did. / Ouvrez l’incident pour lire le rapport, puis ajoutez ce que vous avez constaté et fait.","severity","HIGH","locale","en");
 }
 /** Tells management about a serious report, or the person an incident is given to. An event that does not ask for a message is done without one. */
 @Override public void publish(Event e) throws Exception {
  boolean assigned=ASSIGNED.equals(e.eventType());
  if(!assigned&&!EVENT.equals(e.eventType()))throw new ClinicalOutboxDispatcher.Unavailable("INCIDENT_ALERT_UNMAPPED_EVENT");
  var payload=ContentJson.object(ContentJson.parse(e.payload().getBytes(java.nio.charset.StandardCharsets.UTF_8)));
  if(!Boolean.TRUE.equals(payload.get(assigned?TELL_ASSIGNEE:TELL)))return;
  var sender=new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of());
  try{
   var reply=writer.post(sender,PATH,assigned?assignedMessage(e.eventId(),e.aggregateId(),UUID.fromString((String)payload.get("assigneeId"))):message(e.eventId(),e.aggregateId()));
   var answer=ContentJson.object(reply.body());
   // 409: M37 already holds the message of this command. Only this event uses the command id.
   if(reply.status()==409&&answer.get("error") instanceof String held&&Set.of("idempotency_result_superseded","idempotency_collision").contains(held))return;
   if(reply.status()==201&&"M37".equals(answer.get("module"))&&"MESSAGE".equals(answer.get("recordType"))&&e.facilityId().toString().equals(answer.get("facility")))return;
   throw new IllegalStateException("M37 answer");
  }catch(RuntimeException x){
   LOG.log(System.Logger.Level.ERROR,"Incident alert not handed to M37 (event "+e.eventId()+", attempt "+e.attempt()+"); it is tried again");
   throw new ClinicalOutboxDispatcher.Unavailable("INCIDENT_ALERT_NOT_DELIVERED");
  }
 }
}
