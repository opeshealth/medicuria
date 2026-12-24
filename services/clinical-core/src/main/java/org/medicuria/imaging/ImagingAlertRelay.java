package org.medicuria.imaging;

import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.facility.api.WardTeamReads;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Tells people about a critical imaging finding (08-H8): the clinical outbox events that report submission and escalation already write become M37
 * staff messages, over the same connection as the critical observation alerts (MEDICURIA_M06_ALERTS_*, permission m37:create), so no new account is
 * needed. It claims these event types only:
 *  - imaging.critical_finding: to the doctor who ordered the examination and, for a patient in a bed, to the responsible doctor;
 *  - imaging.critical_finding_escalated: to the hospital's escalation role (imaging settings), or to the doctors on duty when none is set;
 *  - imaging.report_verified and imaging.report_amended: to the doctor who ordered the examination and, for a patient in a
 *    bed, to the responsible doctor and the nurses on duty. A report older than a day is not announced.
 * The message is a fixed bilingual sentence, never a name, an examination or a finding: the alert itself is read on the imaging screen, where the
 * permissions apply. A finding acknowledged meanwhile sends nothing. The outbox event id is the M37 command id, so a retry after a lost answer finds
 * the same message. A failed hand-over is tried again; the local alert (V509) stays open whatever happens here.
 */
public final class ImagingAlertRelay implements ClinicalOutboxDispatcher.Sink {
 /** The existing alert connection to M37 (the one CriticalAlertRelay uses). */
 public static final String PREFIX="MEDICURIA_M06_ALERTS_";
 static final String FINDING="imaging.critical_finding",ESCALATED="imaging.critical_finding_escalated",VERIFIED="imaging.report_verified",AMENDED="imaging.report_amended";
 private static final Set<String> REPORTS=Set.of(VERIFIED,AMENDED);
 static final Set<String> PERMISSIONS=Set.of("m37:create");
 static final String PATH="/api/v1/operations/connectors/M37/compose";
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000012d0");
 private static final System.Logger LOG=System.getLogger(ImagingAlertRelay.class.getName());
 private final ServiceReader writer;private final ImagingHttpHandler.ScopedConnections connections;private final Clock clock;
 ImagingAlertRelay(ServiceReader writer,ImagingHttpHandler.ScopedConnections connections,Clock clock){
  this.clock=Objects.requireNonNull(clock);this.writer=Objects.requireNonNull(writer);this.connections=Objects.requireNonNull(connections);
 }
 /** Null, with a warning, when the alert connection is absent or invalid: the alerts stay on the imaging lists and no event is claimed. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,ImagingHttpHandler.ScopedConnections connections,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  String effect=": critical imaging findings stay on the imaging and doctor lists, but no M37 message is sent.";
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX))){
    var relay=new ImagingAlertRelay(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),connections,clock);
    return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),Set.of("imaging","imaging_critical"),null,relay,clock,null,()->{},Set.of(FINDING,ESCALATED,VERIFIED,AMENDED));
   }
   warnings.add(PREFIX+"* is not configured"+effect);
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid"+effect);}
  return null;
 }

 /** The doctor's results inbox opens on the request named here; a nurse reads the report in the imaging requests. */
 static final String DOCTOR_PAGE="/workforce/laboratory/critical-result-acknowledgement?result=",NURSE_PAGE="/workforce/radiology/imaging-requests";
 /** The M37 message of one event. An unknown event fails, so it is never marked delivered. */
 static Map<String,Object> message(UUID event,String type,Map<String,Object> payload){
  String to,title;
  switch(type){
   case FINDING->{to=UUID.fromString(String.valueOf(payload.get("requestingClinicianId"))).toString();title="Critical imaging finding: please acknowledge / Résultat d’imagerie critique : accusez réception";}
   case ESCALATED->{
    Object role=payload.get("escalateToRoleCode");
    to=role instanceof String r&&!r.isBlank()?"role:"+r:"alert:doctor-on-duty";
    title="Critical imaging finding not acknowledged in time / Résultat d’imagerie critique sans accusé de réception à temps";
   }
   case VERIFIED,AMENDED->{
    to=UUID.fromString(String.valueOf(payload.get("requestingClinicianId"))).toString();
    title=AMENDED.equals(type)?"Imaging report corrected / Compte rendu d’imagerie corrigé":"Imaging report ready / Compte rendu d’imagerie prêt";
    return Map.of("commandId",event.toString(),"recipientRef",to,"title",title,"body","Open your results inbox to read it. / Ouvrez vos résultats pour le lire.","severity",AMENDED.equals(type)?"HIGH":"MEDIUM","locale","en",
     "link",DOCTOR_PAGE+UUID.fromString(String.valueOf(payload.get("requestId"))));
   }
   default->throw new IllegalStateException("unmapped imaging event");
  }
  return Map.of("commandId",event.toString(),"recipientRef",to,"title",title,
   "body","Open the critical findings list in Imaging to read it and acknowledge it. / Ouvrez la liste des résultats critiques en imagerie pour le lire et accuser réception.","severity","CRITICAL","locale","en");
 }
 /** The same message for the people who look after a patient in a bed: the responsible doctor and the nurses on duty for it. One command id per person, so a retry repeats nothing. */
 static Map<String,Object> wardMessage(Map<String,Object> message,UUID event,UUID staff,boolean nurse){
  var out=new HashMap<>(message);
  out.put("commandId",UUID.nameUUIDFromBytes((event+"|"+staff).getBytes(StandardCharsets.UTF_8)).toString());out.put("recipientRef",staff.toString());
  if(nurse){out.put("link",NURSE_PAGE);out.put("body","Open the imaging requests to read it. / Ouvrez les demandes d’imagerie pour le lire.");}
  return out;
 }
 private List<WardTeamReads.Member> ward(TrustedAccessContext a,Map<String,Object> p) throws SQLException {
  try(Connection c=connections.forActor(a).open()){
   try{return WardTeamReads.onDutyFor(c,a.tenantId(),a.facilityId(),UUID.fromString(String.valueOf(p.get("patientId"))),clock.instant());}
   finally{c.rollback();}
  }
 }
 /** Nothing to announce: the report was read already, or it was verified more than a day ago (it is still in the results inbox). */
 private boolean settled(TrustedAccessContext a,Map<String,Object> p) throws SQLException {
  try(Connection c=connections.forActor(a).open()){
   try(var s=c.prepareStatement("SELECT v.verified_at<now()-interval '1 day' OR EXISTS (SELECT 1 FROM imaging_events e WHERE e.request_id=v.request_id AND e.event_type='REPORT_ACKNOWLEDGED' AND e.detail->>'versionId'=v.version_id::text) FROM imaging_report_versions v WHERE v.version_id=?")){
    s.setQueryTimeout(5);s.setObject(1,UUID.fromString(String.valueOf(p.get("reportVersionId"))));
    try(var r=s.executeQuery()){return r.next()&&r.getBoolean(1);}
   }finally{c.rollback();}
  }
 }
 /** True when somebody acknowledged the finding already; a finding with no alert row yet (before V509) is still told. */
 private boolean acknowledged(TrustedAccessContext a,Event e,Map<String,Object> p) throws SQLException {
  boolean finding=FINDING.equals(e.eventType());
  UUID id=UUID.fromString(String.valueOf(p.get(finding?"reportVersionId":"alertId")));
  try(Connection c=connections.forActor(a).open()){
   try(var s=c.prepareStatement(finding?"SELECT status FROM imaging_critical_alerts WHERE report_version_id=?":"SELECT status FROM imaging_critical_alerts WHERE alert_id=?")){
    s.setQueryTimeout(5);s.setObject(1,id);
    try(var r=s.executeQuery()){return r.next()&&"ACKNOWLEDGED".equals(r.getString(1));}
   }finally{c.rollback();}
  }
 }
 /**
  * Tells the doctor who asked, then the ward. A message that was already acknowledged or settled is not sent. Every failure is tried again, because a
  * critical finding must not get lost.
  */
 @Override public void publish(Event e) throws Exception {
  var sender=new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of());
  try{
   var payload=ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8)));
   var message=message(e.eventId(),e.eventType(),payload);
   if(REPORTS.contains(e.eventType())?settled(sender,payload):acknowledged(sender,e,payload))return;
   // The doctor who asked first: a problem with a ward message must not hold theirs back.
   hand(e,sender,message);
   // After a handover the doctor who asked may be off duty: a critical finding also goes to the doctor who answers for the stay now. The nurses hear of the report.
   boolean finding=FINDING.equals(e.eventType());
   if(finding||REPORTS.contains(e.eventType()))for(var member:ward(sender,payload))
    if(!(finding&&member.nurse())&&!member.staff().toString().equals(message.get("recipientRef")))hand(e,sender,wardMessage(message,e.eventId(),member.staff(),member.nurse()));
  }catch(RuntimeException|SQLException x){
   LOG.log(System.Logger.Level.ERROR,"M12 imaging message not handed over (event "+e.eventId()+", attempt "+e.attempt()+"); it is tried again");
   throw new ClinicalOutboxDispatcher.Unavailable("IMAGING_ALERT_NOT_DELIVERED");
  }
 }
 private void hand(Event e,TrustedAccessContext sender,Map<String,Object> message){
   var reply=writer.post(sender,PATH,message);
   var answer=ContentJson.object(reply.body());
   // 409: M37 already holds the message of this command (it moved on, or a setting changed since). Only this event uses the command id.
   if(reply.status()==409&&answer.get("error") instanceof String held&&Set.of("idempotency_result_superseded","idempotency_collision").contains(held))return;
   if(reply.status()==201&&"M37".equals(answer.get("module"))&&"MESSAGE".equals(answer.get("recordType"))&&e.facilityId().toString().equals(answer.get("facility")))return;
   throw new IllegalStateException("M37 answer");
 }
}
