package org.medicuria.imaging;

import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Tells people about a critical imaging finding (08-H8): the clinical outbox events that report submission and escalation already write become M37
 * staff messages, over the same connection as the critical observation alerts (MEDICURIA_M06_ALERTS_*, permission m37:create), so no new account is
 * needed. It claims two event types only:
 *  - imaging.critical_finding: to the doctor who ordered the examination;
 *  - imaging.critical_finding_escalated: to the hospital's escalation role (imaging settings), or to the ordering doctor again when none is set.
 * The message is a fixed bilingual sentence, never a name, an examination or a finding: the alert itself is read on the imaging screen, where the
 * permissions apply. A finding acknowledged meanwhile sends nothing. The outbox event id is the M37 command id, so a retry after a lost answer finds
 * the same message. A failed hand-over is tried again; the local alert (V509) stays open whatever happens here.
 */
public final class ImagingAlertRelay implements ClinicalOutboxDispatcher.Sink {
 /** The existing alert connection to M37 (the one CriticalAlertRelay uses). */
 public static final String PREFIX="MEDICURIA_M06_ALERTS_";
 static final String FINDING="imaging.critical_finding",ESCALATED="imaging.critical_finding_escalated";
 static final Set<String> PERMISSIONS=Set.of("m37:create");
 static final String PATH="/api/v1/operations/connectors/M37/compose";
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000012d0");
 private static final System.Logger LOG=System.getLogger(ImagingAlertRelay.class.getName());
 private final ServiceReader writer;private final ImagingHttpHandler.ScopedConnections connections;
 ImagingAlertRelay(ServiceReader writer,ImagingHttpHandler.ScopedConnections connections){
  this.writer=Objects.requireNonNull(writer);this.connections=Objects.requireNonNull(connections);
 }
 /** Null, with a warning, when the alert connection is absent or invalid: the alerts stay on the imaging lists and no event is claimed. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,ImagingHttpHandler.ScopedConnections connections,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  String effect=": critical imaging findings stay on the imaging and doctor lists, but no M37 message is sent.";
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX))){
    var relay=new ImagingAlertRelay(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),connections);
    return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),Set.of("imaging","imaging_critical"),null,relay,clock,null,()->{},Set.of(FINDING,ESCALATED));
   }
   warnings.add(PREFIX+"* is not configured"+effect);
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid"+effect);}
  return null;
 }

 /** The M37 message of one event. An unknown event fails, so it is never marked delivered. */
 static Map<String,Object> message(UUID event,String type,Map<String,Object> payload){
  String to,title;
  switch(type){
   case FINDING->{to=UUID.fromString(String.valueOf(payload.get("requestingClinicianId"))).toString();title="Critical imaging finding: please acknowledge / Résultat d’imagerie critique : accusez réception";}
   case ESCALATED->{
    Object role=payload.get("escalateToRoleCode");
    to=role instanceof String r&&!r.isBlank()?"role:"+r:UUID.fromString(String.valueOf(payload.get("recipientId"))).toString();
    title="Critical imaging finding not acknowledged in time / Résultat d’imagerie critique sans accusé de réception à temps";
   }
   default->throw new IllegalStateException("unmapped imaging event");
  }
  return Map.of("commandId",event.toString(),"recipientRef",to,"title",title,
   "body","Open the critical findings list in Imaging to read it and acknowledge it. / Ouvrez la liste des résultats critiques en imagerie pour le lire et accuser réception.","severity","CRITICAL","locale","en");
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
 @Override public void publish(Event e) throws Exception {
  var sender=new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of());
  try{
   var payload=ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8)));
   var message=message(e.eventId(),e.eventType(),payload);
   if(acknowledged(sender,e,payload))return;
   var reply=writer.post(sender,PATH,message);
   var answer=ContentJson.object(reply.body());
   // 409: M37 already holds the message of this command (it moved on, or a setting changed since). Only this event uses the command id.
   if(reply.status()==409&&answer.get("error") instanceof String held&&Set.of("idempotency_result_superseded","idempotency_collision").contains(held))return;
   if(reply.status()==201&&"M37".equals(answer.get("module"))&&"MESSAGE".equals(answer.get("recordType"))&&e.facilityId().toString().equals(answer.get("facility")))return;
   throw new IllegalStateException("M37 answer");
  }catch(RuntimeException|SQLException x){
   LOG.log(System.Logger.Level.ERROR,"M12 critical finding message not handed over (event "+e.eventId()+", attempt "+e.attempt()+"); it is tried again");
   throw new ClinicalOutboxDispatcher.Unavailable("IMAGING_ALERT_NOT_DELIVERED");
  }
 }
}
