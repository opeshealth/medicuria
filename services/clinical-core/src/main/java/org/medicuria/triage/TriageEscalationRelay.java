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
import org.medicuria.observation.api.CriticalLimits;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * "Escalate now" at triage reaches people. The escalation writes one outbox event in its own transaction ({@link #raise}), and this relay turns it
 * into one CRITICAL M37 staff message to the doctor on duty (alert:doctor-on-duty, setting m37.doctorOnDutyRole), over the same connection as the
 * other clinical alerts (MEDICURIA_M06_ALERTS_*, permission m37:create). M37 copies every CRITICAL alert of a service to the jobs of
 * m37.urgentAlertJobs (director and administrator by default), also when nobody is found on duty.
 * The event holds identifiers only and the message is a fixed bilingual sentence: no name, no reading, no reason. The case is read on the triage
 * screens, where the permissions apply. The outbox event id is the M37 command id, so a retry after a lost answer finds the same message.
 * A reassessment that is due tells the triage nurses (alert:emergency, setting m37.emergencyAlertRole). Its event is booked with the priority and
 * waits in the outbox until its time; when it comes up, nothing is sent if the patient was reassessed, is with the doctor or has left.
 * A consultation a colleague took over tells the doctor who had started it, and only them, so they do not look for the patient again.
 * Two more events use the same way: a signed reading beyond a critical limit the hospital itself set (no limit is known here), and an emergency arrival.
 */
public final class TriageEscalationRelay implements ClinicalOutboxDispatcher.Sink {
 /** The existing alert connection to M37 (the one the imaging and observation alerts use). */
 public static final String PREFIX="MEDICURIA_M06_ALERTS_";
 static final String AGGREGATE="triage_escalation",EVENT="triage.escalation.raised",PATH="/api/v1/operations/connectors/M37/compose";
 static final String CRITICAL_SIGNED="triage.critical.signed",ARRIVED="triage.emergency.arrived";
 /** Staff pages the alerts open. */
 private static final String QUEUE_PAGE="/workforce/triage/triage-queue",CASE_PAGE="/workforce/triage/triage-reassessment";
 static final String REASSESSMENT="triage_reassessment",REASSESS_DUE="triage.reassessment.due";
 static final String TAKEOVER="consultation_takeover",TAKEN_OVER="consultation.taken_over";
 static final Set<String> PERMISSIONS=Set.of("m37:create");
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000003e0");
 private static final System.Logger LOG=System.getLogger(TriageEscalationRelay.class.getName());
 /** A connection of the service bound to the actor's facility, to see whether a reassessment is still wanted. */
 @FunctionalInterface public interface ScopedConnections { Connection open(TrustedAccessContext actor) throws SQLException; }
 private final ServiceReader writer;
 private final ScopedConnections connections;
 /** For tests of the messages alone: a due reassessment is then always told. */
 TriageEscalationRelay(ServiceReader writer){this.writer=Objects.requireNonNull(writer);this.connections=null;}
 TriageEscalationRelay(ServiceReader writer,ScopedConnections connections){this.writer=Objects.requireNonNull(writer);this.connections=Objects.requireNonNull(connections);}

 /** Null, with a warning, when the alert connection is absent or invalid: the events then stay pending and are sent once it is configured. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,ScopedConnections connections,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  String effect=": an escalation at triage is recorded on the case, but no M37 message is sent.";
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))
    return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),Set.of(AGGREGATE,REASSESSMENT,TAKEOVER),
     new TriageEscalationRelay(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),connections),clock);
   warnings.add(PREFIX+"* is not configured"+effect);
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid"+effect);}
  return null;
 }
 /** Written in the transaction of the escalation (R1220): identifiers only. A repeated command never gets here, so one escalation is one event. */
 public static void raise(Connection c,TrustedAccessContext a,TriageCase after,UUID commandId) throws SQLException {
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,after.id(),(long)after.revision(),EVENT,commandId,ContentJson.canonical(payload(after)));
 }
 /** Written in the transaction of a signature or a finished reassessment when a reading is beyond a critical limit the hospital set (V1237). */
 public static void raiseCritical(Connection c,TrustedAccessContext a,TriageCase after,UUID commandId) throws SQLException {
  write(c,a,after.id(),after.patient(),after.revision(),CRITICAL_SIGNED,commandId);
 }
 /** Written in the transaction of an emergency arrival when the hospital wants the doctor told at once (setting emergencyArrivalAlert). */
 static void raiseArrival(Connection c,TrustedAccessContext a,UUID caseId,UUID patientId,UUID commandId) throws SQLException {
  if(Boolean.TRUE.equals(ArrivalOption.EMERGENCY_ARRIVAL_ALERT.in(c)))write(c,a,caseId,patientId,1L,ARRIVED,commandId);
 }
 /** Booked in the transaction of a priority or a finished reassessment (R1310) when the hospital wants the reminder: it is sent from {@code due} on. */
 public static void remind(Connection c,TrustedAccessContext a,TriageCase after,UUID commandId,java.time.Instant due) throws SQLException {
  if(!Boolean.TRUE.equals(ArrivalOption.REASSESSMENT_ALERT.in(c)))return;
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload,next_attempt_at) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb,?)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),REASSESSMENT,after.id(),(long)after.revision(),REASSESS_DUE,commandId,
   ContentJson.canonical(Map.of("caseId",after.id().toString(),"patientId",after.patient().toString())),due);
 }
 /** Written in the transaction of a takeover: the ticket and the doctor to tell. The reason stays in the audit; it is free text and may name the patient. */
 static void takenOver(Connection c,TrustedAccessContext a,UUID entry,long revision,UUID firstDoctor,UUID commandId) throws SQLException {
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),TAKEOVER,entry,revision,TAKEN_OVER,commandId==null?UUID.randomUUID():commandId,
   ContentJson.canonical(Map.of("entryId",entry.toString(),"firstDoctorId",firstDoctor.toString())));
 }
 /** Whether a due reassessment is no longer wanted: a newer decision has its own reminder, or the patient is with the doctor, or the case is over. */
 private boolean settled(TrustedAccessContext a,Event e) throws SQLException {
  if(connections==null)return false;
  UUID patient=UUID.fromString(String.valueOf(ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8))).get("patientId")));
  try(Connection c=connections.open(a)){
   try{
    SafetySql.query(c,"SELECT set_config('app.patient_id',?,true)",r->1,patient.toString());
    return SafetySql.one(c,TriageJdbcPersistence.REASSESSMENT_WANTED,r->1,e.tenantId(),e.facilityId(),patient,e.aggregateId(),e.aggregateRevision()).isEmpty();
   }finally{c.rollback();}
  }
 }
 private static void write(Connection c,TrustedAccessContext a,UUID caseId,UUID patientId,long revision,String type,UUID commandId) throws SQLException {
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,?,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,caseId,revision,type,commandId,ContentJson.canonical(Map.of("caseId",caseId.toString(),"patientId",patientId.toString(),"severity","CRITICAL")));
 }
 /** Whether the latest reading of a sign, corrected ones left out, is beyond one of these limits of the hospital. Without a limit nothing is judged. */
 static boolean beyond(TriageCase c,List<CriticalLimits.Limit> limits){
  var replaced=new HashSet<UUID>();
  for(var o:c.observations().values())if(o.replaces()!=null)replaced.add(o.replaces());
  var latest=new HashMap<String,TriageCase.Observation>();
  for(var o:c.observations().values())if(!replaced.contains(o.id()))latest.merge(o.code()+"\u001f"+o.unit(),o,(x,y)->y.takenAt().isAfter(x.takenAt())?y:x);
  for(var o:latest.values()){
   java.math.BigDecimal v;try{v=new java.math.BigDecimal(o.value().strip().replace(',','.'));}catch(NumberFormatException words){continue;}
   for(var l:limits)if(CriticalLimits.judges(l,o.code(),o.unit())&&l.breachedBy(v))return true;
  }
  return false;
 }
 static Map<String,Object> payload(TriageCase c){return Map.of("caseId",c.id().toString(),"patientId",c.patient().toString(),"severity","CRITICAL");}
 /** The start of the case number, as staff can read it out; the message carries no patient detail. */
 static String shortCase(UUID caseId){return caseId.toString().substring(0,8).toUpperCase(Locale.ROOT);}
 /** An urgent alert says which case it is about and opens that case; the page checks the reader's rights. */
 private static Map<String,Object> urgent(UUID event,UUID caseId,String page,String en,String fr,String bodyEn,String bodyFr){
  String no=shortCase(caseId);
  return Map.of("commandId",event.toString(),"recipientRef","alert:doctor-on-duty","title",en+" ("+no+") / "+fr+" ("+no+")",
   "body","Case "+no+". "+bodyEn+" / Dossier "+no+". "+bodyFr,"severity","CRITICAL","locale","en","link",page+"?case="+caseId);
 }
 /** The M37 message of one event. An unknown event fails, so it is never marked delivered. */
 static Map<String,Object> message(UUID event,String type,UUID caseId){
  if(CRITICAL_SIGNED.equals(type))return urgent(event,caseId,CASE_PAGE,"Triage: a signed reading is beyond the critical limit","Triage : une mesure signée dépasse la limite critique",
   "Open the triage queue and see the patient's latest readings.","Ouvrez la file de triage et consultez les dernières mesures du patient.");
  if(ARRIVED.equals(type))return urgent(event,caseId,QUEUE_PAGE,"An emergency patient has arrived","Un patient en urgence est arrivé",
   "Open the emergency list: the patient is waiting.","Ouvrez la liste des urgences : le patient attend.");
  if(REASSESS_DUE.equals(type))return Map.of("commandId",event.toString(),"recipientRef","alert:emergency",
   "title","Triage: a waiting patient is due for a new assessment / Triage : un patient en attente doit être réévalué",
   "body","Open the triage queue: the patients to measure again are marked. / Ouvrez la file de triage : les patients à mesurer de nouveau y sont marqués.","severity","HIGH","locale","en");
  if(!EVENT.equals(type))throw new IllegalStateException("unmapped triage escalation event");
  return urgent(event,caseId,CASE_PAGE,"Triage escalation: a patient needs a doctor now","Alerte du triage : un patient a besoin d’un médecin maintenant",
   "Open the triage queue: the patient is marked as escalated.","Ouvrez la file de triage : le patient y est marqué comme signalé.");
 }
 /** The message to the doctor whose consultation a colleague took over: no name, no reason, nothing to do. */
 static Map<String,Object> takeoverMessage(UUID event,String payload){
  UUID doctor=UUID.fromString(String.valueOf(ContentJson.object(ContentJson.parse(payload.getBytes(StandardCharsets.UTF_8))).get("firstDoctorId")));
  return Map.of("commandId",event.toString(),"recipientRef",doctor.toString(),
   "title","A colleague has taken over a consultation you started / Un collègue a repris une consultation que vous aviez commencée",
   "body","Your colleague finishes it now. You have nothing more to do for it. / Votre collègue la termine maintenant. Vous n’avez plus rien à faire pour elle.","severity","MEDIUM","locale","en");
 }
 @Override public void publish(Event e) throws Exception {
  var sender=new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of());
  try{
   if(REASSESS_DUE.equals(e.eventType())&&settled(sender,e))return;
   var reply=writer.post(sender,PATH,TAKEN_OVER.equals(e.eventType())?takeoverMessage(e.eventId(),e.payload()):message(e.eventId(),e.eventType(),e.aggregateId()));
   var answer=ContentJson.object(reply.body());
   // 409: M37 already holds the message of this command (it moved on, or a setting changed since). Only this event uses the command id.
   if(reply.status()==409&&answer.get("error") instanceof String held&&Set.of("idempotency_result_superseded","idempotency_collision").contains(held))return;
   if(reply.status()==201&&"M37".equals(answer.get("module"))&&"MESSAGE".equals(answer.get("recordType"))&&e.facilityId().toString().equals(answer.get("facility")))return;
   throw new IllegalStateException("M37 answer");
  }catch(RuntimeException|SQLException x){
   LOG.log(System.Logger.Level.ERROR,"M03 triage escalation not handed to M37 (event "+e.eventId()+", attempt "+e.attempt()+"); it is tried again");
   throw new ClinicalOutboxDispatcher.Unavailable("TRIAGE_ESCALATION_NOT_DELIVERED");
  }
 }
}
