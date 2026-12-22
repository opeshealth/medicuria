package org.medicuria.triage;

import java.nio.charset.StandardCharsets;
import java.sql.Connection;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * "Escalate now" at triage reaches people. The escalation writes one outbox event in its own transaction ({@link #raise}), and this relay turns it
 * into one CRITICAL M37 staff message to the doctor on duty (alert:doctor-on-duty, setting m37.doctorOnDutyRole), over the same connection as the
 * other clinical alerts (MEDICURIA_M06_ALERTS_*, permission m37:create). M37 copies every CRITICAL alert of a service to the jobs of
 * m37.urgentAlertJobs (director and administrator by default), also when nobody is found on duty.
 * The event holds identifiers only and the message is a fixed bilingual sentence: no name, no reading, no reason. The case is read on the triage
 * screens, where the permissions apply. The outbox event id is the M37 command id, so a retry after a lost answer finds the same message.
 * No clinical limit is applied here: a person decided to escalate.
 */
public final class TriageEscalationRelay implements ClinicalOutboxDispatcher.Sink {
 /** The existing alert connection to M37 (the one the imaging and observation alerts use). */
 public static final String PREFIX="MEDICURIA_M06_ALERTS_";
 static final String AGGREGATE="triage_escalation",EVENT="triage.escalation.raised",PATH="/api/v1/operations/connectors/M37/compose";
 static final Set<String> PERMISSIONS=Set.of("m37:create");
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000003e0");
 private static final System.Logger LOG=System.getLogger(TriageEscalationRelay.class.getName());
 private final ServiceReader writer;
 TriageEscalationRelay(ServiceReader writer){this.writer=Objects.requireNonNull(writer);}

 /** Null, with a warning, when the alert connection is absent or invalid: the events then stay pending and are sent once it is configured. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  String effect=": an escalation at triage is recorded on the case, but no M37 message is sent.";
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))
    return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),Set.of(AGGREGATE),
     new TriageEscalationRelay(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock)),clock);
   warnings.add(PREFIX+"* is not configured"+effect);
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid"+effect);}
  return null;
 }
 /** Written in the transaction of the escalation (R1220): identifiers only. A repeated command never gets here, so one escalation is one event. */
 public static void raise(Connection c,TrustedAccessContext a,TriageCase after,UUID commandId) throws SQLException {
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,after.id(),(long)after.revision(),EVENT,commandId,ContentJson.canonical(payload(after)));
 }
 static Map<String,Object> payload(TriageCase c){return Map.of("caseId",c.id().toString(),"patientId",c.patient().toString(),"severity","CRITICAL");}
 /** The M37 message of one event. An unknown event fails, so it is never marked delivered. */
 static Map<String,Object> message(UUID event,String type){
  if(!EVENT.equals(type))throw new IllegalStateException("unmapped triage escalation event");
  return Map.of("commandId",event.toString(),"recipientRef","alert:doctor-on-duty",
   "title","Triage escalation: a patient needs a doctor now / Alerte du triage : un patient a besoin d’un médecin maintenant",
   "body","Open the triage queue: the patient is marked as escalated. / Ouvrez la file de triage : le patient y est marqué comme signalé.","severity","CRITICAL","locale","en");
 }
 @Override public void publish(Event e) throws Exception {
  var sender=new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of());
  try{
   var reply=writer.post(sender,PATH,message(e.eventId(),e.eventType()));
   var answer=ContentJson.object(reply.body());
   // 409: M37 already holds the message of this command (it moved on, or a setting changed since). Only this event uses the command id.
   if(reply.status()==409&&answer.get("error") instanceof String held&&Set.of("idempotency_result_superseded","idempotency_collision").contains(held))return;
   if(reply.status()==201&&"M37".equals(answer.get("module"))&&"MESSAGE".equals(answer.get("recordType"))&&e.facilityId().toString().equals(answer.get("facility")))return;
   throw new IllegalStateException("M37 answer");
  }catch(RuntimeException x){
   LOG.log(System.Logger.Level.ERROR,"M03 triage escalation not handed to M37 (event "+e.eventId()+", attempt "+e.attempt()+"); it is tried again");
   throw new ClinicalOutboxDispatcher.Unavailable("TRIAGE_ESCALATION_NOT_DELIVERED");
  }
 }
}
