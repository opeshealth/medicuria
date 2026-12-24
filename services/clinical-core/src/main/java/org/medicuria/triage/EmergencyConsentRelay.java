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
 * A patient taken in at the emergency may be unable to answer the consent question. The intake writes one event in its own transaction, and this relay
 * opens the consent follow-up ("Not possible now") at the privacy service, which allows care for a limited time and keeps the patient on the list of
 * consents still to be collected. A patient whose consent is already in force gets none, and a refusal still blocks: the privacy service decides both.
 * The outbox event id is the idempotency key, so a retry after a lost answer finds the same follow-up. An outage keeps the event pending.
 */
public final class EmergencyConsentRelay implements ClinicalOutboxDispatcher.Sink {
 public static final String PREFIX="MEDICURIA_M32_FOLLOWUPS_";
 static final String AGGREGATE="emergency_consent",EVENT="emergency.consent.not_possible",PATH="/api/v1/privacy/consent-followups";
 static final Set<String> PERMISSIONS=Set.of("m32:consent_followup_open");
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000032a2");
 private final ServiceReader writer;
 EmergencyConsentRelay(ServiceReader writer){this.writer=Objects.requireNonNull(writer);}

 /** Null, with a warning, when the settings are absent or invalid: the events then stay pending and are sent once it is configured. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))
    return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),Set.of(AGGREGATE),
     new EmergencyConsentRelay(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock)),clock);
   warnings.add(PREFIX+"* is not configured: a patient taken in at the emergency gets no consent follow-up, so the chart stays closed until consent is recorded.");
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid: a patient taken in at the emergency gets no consent follow-up, so the chart stays closed until consent is recorded.");}
  return null;
 }
 /** Written in the transaction of the emergency intake: identifiers only. */
 static void raise(Connection c,TrustedAccessContext a,UUID caseId,UUID patientId,UUID commandId) throws SQLException {
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,caseId,1L,EVENT,commandId,ContentJson.canonical(Map.of("caseId",caseId.toString(),"patientId",patientId.toString())));
 }
 /** An unknown event type fails, so it is never marked delivered. */
 static Map<String,Object> request(Event e){
  if(!EVENT.equals(e.eventType()))throw new IllegalStateException("unmapped emergency consent event");
  var p=ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8)));
  return Map.of("subjectRef",UUID.fromString(String.valueOf(p.get("patientId"))).toString(),"reason","EMERGENCY","source","EMERGENCY");
 }
 /** Opens one follow-up. No answer keeps the event waiting; a refusal counts as a failed attempt. */
 @Override public void publish(Event e) throws Exception {
  var body=request(e);
  ServiceReader.Reply reply;
  try{reply=writer.command(new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of()),PATH,e.eventId(),body);}
  catch(SafetyRefused r){throw new ClinicalOutboxDispatcher.Unavailable("M32_UNAVAILABLE");}
  var answer=ContentJson.object(reply.body());
  if((reply.status()!=200&&reply.status()!=201)||!body.get("subjectRef").equals(answer.get("subjectRef")))throw new IllegalStateException("M32 refused the consent follow-up");
 }
}
