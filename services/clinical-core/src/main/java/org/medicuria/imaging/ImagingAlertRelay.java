package org.medicuria.imaging;

import java.nio.charset.StandardCharsets;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.facility.api.VisitDoctorReads;
import org.medicuria.facility.api.WardTeamReads;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Tells people about a critical imaging finding (08-H8): the clinical outbox events that report submission and escalation already write become M37
 * staff messages, over the same connection as the critical observation alerts (MEDICURIA_M06_ALERTS_*, permission m37:create), so no new account is
 * needed. It claims these event types only:
 *  - imaging.critical_finding: to the doctor who ordered the examination and, for a patient in a bed, to the responsible doctor;
 *  - imaging.report_returned, when the report sent back had told a critical finding: to the same two doctors, so nobody acts on it as if it still stood;
 *  - imaging.critical_finding_escalated: to the hospital's escalation role (imaging settings), or to the doctors on duty when none is set;
 *  - imaging.report_verified and imaging.report_amended: to the doctor who ordered the examination and, for a patient in a
 *    bed, to the responsible doctor and the nurses on duty. A report older than a day is not announced;
 *  - imaging.order_returned, and a safety review that declined the examination: to the doctor who asked, because the examination now waits for them,
 *    and to the doctor who answers for the patient now, who may be another person after a handover;
 *  - imaging.images_unreported: to the doctor who asked and the doctor who answers for the patient now, when a scan stands without a report for longer
 *    than the hospital's setting; nothing when a report was sent meanwhile;
 *  - imaging.price_change_requested: to finance (role IMAGING_PRICE_REVIEWER, the finance manager as installed; the hospital chooses the jobs on the page Who answers urgent alerts).
 *    A request older than a day when it is first read is not announced;
 *  - imaging.machine_fault: to the maintenance role, when a repair is asked for or a machine is taken out of service: its code and state, no note.
 * The message is a fixed bilingual sentence, never a name, an examination or a finding: the alert itself is read on the imaging screen, where the
 * permissions apply. A finding acknowledged meanwhile sends nothing. The outbox event id is the M37 command id, so a retry after a lost answer finds
 * the same message. A failed hand-over is tried again; the local alert (V509) stays open whatever happens here.
 */
public final class ImagingAlertRelay implements ClinicalOutboxDispatcher.Sink {
 /** The existing alert connection to M37 (the one CriticalAlertRelay uses). */
 public static final String PREFIX="MEDICURIA_M06_ALERTS_";
 static final String FINDING="imaging.critical_finding",ESCALATED="imaging.critical_finding_escalated",VERIFIED="imaging.report_verified",AMENDED="imaging.report_amended",
  RETURNED="imaging.order_returned",REVIEWED="imaging.screening_reviewed",ARRIVAL_REVIEWED="imaging.arrival_screening_reviewed",PRICE="imaging.price_change_requested",UNREPORTED="imaging.images_unreported",MACHINE_FAULT="imaging.machine_fault",WITHDRAWN="imaging.report_returned";
 /** A corrected report, when the patient was given the earlier one (V1692). */
 private static final String HOLDS_OLDER="The patient holds the earlier report. Open your results inbox to read the corrected one and tell the patient. / Le patient détient l’ancien compte rendu. Ouvrez vos résultats pour lire la version corrigée et prévenez le patient.";
 private static final Set<String> REPORTS=Set.of(VERIFIED,AMENDED),SENT_BACK=Set.of(RETURNED,REVIEWED,ARRIVAL_REVIEWED);
 /** Older news is not announced: it is still on the doctor's lists. */
 private static final String FRESH="now()-interval '1 day'";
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
    return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),Set.of("imaging","imaging_critical"),null,relay,clock,null,()->{},Set.of(FINDING,ESCALATED,VERIFIED,AMENDED,RETURNED,REVIEWED,ARRIVAL_REVIEWED,PRICE,UNREPORTED,MACHINE_FAULT,WITHDRAWN));
   }
   warnings.add(PREFIX+"* is not configured"+effect);
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid"+effect);}
  return null;
 }

 /** The doctor's results inbox opens on the request named here; a nurse reads the report in the imaging requests. */
 static final String DOCTOR_PAGE="/workforce/laboratory/critical-result-acknowledgement?result=",NURSE_PAGE="/workforce/radiology/imaging-requests",
  /** Where the doctor who asked answers a returned request and sends it again. */ANSWER_PAGE="/workforce/radiology/request-queue";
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
    return Map.of("commandId",event.toString(),"recipientRef",to,"title",title,"body",Boolean.TRUE.equals(payload.get("patientHoldsOlderReport"))?HOLDS_OLDER:"Open your results inbox to read it. / Ouvrez vos résultats pour le lire.","severity",AMENDED.equals(type)?"HIGH":"MEDIUM","locale","en",
     "link",DOCTOR_PAGE+UUID.fromString(String.valueOf(payload.get("requestId"))));
   }
   case RETURNED,REVIEWED,ARRIVAL_REVIEWED->{
    to=UUID.fromString(String.valueOf(payload.get("requestingClinicianId"))).toString();
    boolean returned=RETURNED.equals(type);
    return Map.of("commandId",event.toString(),"recipientRef",to,"title",returned?"Imaging request sent back to you / Demande d’imagerie renvoyée vers vous":"Imaging examination refused at the safety check / Examen d’imagerie refusé au contrôle de sécurité",
     "body",returned?"Imaging has a question. Open the request, answer and send it again. / L’imagerie a une question. Ouvrez la demande, répondez et renvoyez-la."
      :"The examination will not be done as asked. Open the request to read why. / L’examen ne sera pas fait tel que demandé. Ouvrez la demande pour lire la raison.","severity","HIGH","locale","en","link",returned?ANSWER_PAGE:NURSE_PAGE);
   }
   case WITHDRAWN->{return Map.of("commandId",event.toString(),"recipientRef",UUID.fromString(String.valueOf(payload.get("requestingClinicianId"))).toString(),
    "title","The critical imaging finding was sent back for correction / Le résultat d’imagerie critique a été renvoyé pour correction","body","Wait for the new report. / Attendez le nouveau compte rendu.",
    "severity","HIGH","locale","en","link",DOCTOR_PAGE+UUID.fromString(String.valueOf(payload.get("requestId"))));}
   case UNREPORTED->{return Map.of("commandId",event.toString(),"recipientRef",UUID.fromString(String.valueOf(payload.get("requestingClinicianId"))).toString(),
    "title","Images ready, not reported / Images prêtes, sans compte rendu","body","The scan was done and nobody has written its report yet. Open the request to see the images. / L’examen est fait et personne n’a encore rédigé son compte rendu. Ouvrez la demande pour voir les images.",
    "severity","MEDIUM","locale","en","link",NURSE_PAGE);}
   // Finance has the price list, imaging does not change a price: the message carries what was asked. No patient belongs to it.
   case PRICE->{return Map.of("commandId",event.toString(),"recipientRef","role:IMAGING_PRICE_REVIEWER","title","Imaging asks for a price change / L’imagerie demande un changement de prix",
    "body","Code: "+payload.get("chargeCode")+". Price asked, in the smallest unit of the currency / Prix demandé, dans la plus petite unité de la monnaie : "+payload.get("proposedMinor")+". Reason / Motif : "+oneLine(payload.get("reason")),
    "severity","MEDIUM","locale","en");}
   // Maintenance hears which machine; no patient belongs to it. A machine out of use is the urgent case. The same role hears of laboratory analysers.
   case MACHINE_FAULT->{
    boolean stopped="OUT_OF_SERVICE".equals(payload.get("stateCode"));String code=oneLine(Objects.requireNonNull(payload.get("machineCode")));
    return Map.of("commandId",event.toString(),"recipientRef","role:MAINTENANCE_TEAM",
     "title",stopped?"Imaging machine out of service / Appareil d’imagerie hors service : "+code:"Imaging machine fault / Panne d’un appareil d’imagerie : "+code,
     "body","Imaging asks for a repair of this machine. / L’imagerie demande la réparation de cet appareil.","severity",stopped?"HIGH":"MEDIUM","locale","en");
   }
   default->throw new IllegalStateException("unmapped imaging event");
  }
  return Map.of("commandId",event.toString(),"recipientRef",to,"title",title,
   "body","Open the critical findings list in Imaging to read it and acknowledge it. / Ouvrez la liste des résultats critiques en imagerie pour le lire et accuser réception.","severity","CRITICAL","locale","en");
 }
 /** M37 refuses a tab or another control character, so typed text is told on one line; the request keeps it as it was written. */
 private static String oneLine(Object text){return String.valueOf(text).replaceAll("\\p{Cntrl}+"," ").strip();}
 /** The same message for the people who look after a patient in a bed: the responsible doctor and the nurses on duty for it. One command id per person, so a retry repeats nothing. */
 static Map<String,Object> wardMessage(Map<String,Object> message,UUID event,UUID staff,boolean nurse){
  var out=new HashMap<>(message);
  out.put("commandId",UUID.nameUUIDFromBytes((event+"|"+staff).getBytes(StandardCharsets.UTF_8)).toString());out.put("recipientRef",staff.toString());
  if(nurse){out.put("link",NURSE_PAGE);out.put("body","Open the imaging requests to read it. / Ouvrez les demandes d’imagerie pour le lire.");}
  return out;
 }
 /** The visit the examination was asked for; its responsible doctor may have changed since. */
 private static UUID visit(Connection c,Map<String,Object> p) throws SQLException {
  try(var s=c.prepareStatement("SELECT encounter_id FROM imaging_requests WHERE request_id=?")){
   s.setQueryTimeout(5);s.setObject(1,UUID.fromString(String.valueOf(p.get("requestId"))));
   try(var r=s.executeQuery()){return r.next()?r.getObject(1,UUID.class):null;}
  }
 }
 private List<WardTeamReads.Member> ward(TrustedAccessContext a,Map<String,Object> p) throws SQLException {
  try(Connection c=connections.forActor(a).open()){
   try{return VisitDoctorReads.withWard(c,a.tenantId(),a.facilityId(),UUID.fromString(String.valueOf(p.get("patientId"))),visit(c,p),clock.instant());}
   finally{c.rollback();}
  }
 }
 /** Nothing to announce: the report was read already, or it was verified more than a day ago (it is still in the results inbox). */
 private boolean settled(TrustedAccessContext a,Map<String,Object> p) throws SQLException {
  try(Connection c=connections.forActor(a).open()){
   try(var s=c.prepareStatement("SELECT v.verified_at<"+FRESH+" OR EXISTS (SELECT 1 FROM imaging_events e WHERE e.request_id=v.request_id AND e.event_type='REPORT_ACKNOWLEDGED' AND e.detail->>'versionId'=v.version_id::text) FROM imaging_report_versions v WHERE v.version_id=?")){
    s.setQueryTimeout(5);s.setObject(1,UUID.fromString(String.valueOf(p.get("reportVersionId"))));
    try(var r=s.executeQuery()){return r.next()&&r.getBoolean(1);}
   }finally{c.rollback();}
  }
 }
 /** A price request made more than a day ago, before this connection first ran. Asked on the first try only: one that waited because the messages did not answer is still told. */
 private boolean oldPriceRequest(TrustedAccessContext a,Map<String,Object> p) throws SQLException {
  try(Connection c=connections.forActor(a).open()){
   try(var s=c.prepareStatement("SELECT requested_at<"+FRESH+" FROM imaging_price_requests WHERE price_request_id=?")){
    s.setQueryTimeout(5);s.setObject(1,UUID.fromString(String.valueOf(p.get("priceRequestId"))));
    try(var r=s.executeQuery()){return r.next()&&r.getBoolean(1);}
   }finally{c.rollback();}
  }
 }
 /** Only a refusal is told: a review that lets the examination go ahead asks nothing of the doctor. */
 static boolean refusal(String type,Map<String,Object> payload){return RETURNED.equals(type)||"DECLINED".equals(payload.get("decision"));}
 /** Who asked, and for whom. */
 private record Asked(UUID doctor,UUID patient){}
 /** The doctor who asked, while the request still waits for them; null when it was answered or cancelled, or the step is more than a day old (it is on their returned work). */
 private Asked waitingFor(TrustedAccessContext a,String type,Map<String,Object> p) throws SQLException {
  try(Connection c=connections.forActor(a).open()){
   try(var s=c.prepareStatement("SELECT requester_id,patient_id FROM imaging_requests WHERE request_id=? AND cancelled_at IS NULL AND updated_at>"+FRESH+(RETURNED.equals(type)?" AND vetting_state='RETURNED'":""))){
    s.setQueryTimeout(5);s.setObject(1,UUID.fromString(String.valueOf(p.get("requestId"))));
    try(var r=s.executeQuery()){return r.next()?new Asked(r.getObject(1,UUID.class),r.getObject(2,UUID.class)):null;}
   }finally{c.rollback();}
  }
 }
 /** The scan still has no report: only then is there something to tell. */
 private boolean stillUnreported(TrustedAccessContext a,Map<String,Object> p) throws SQLException {
  try(Connection c=connections.forActor(a).open()){
   try(var s=c.prepareStatement("SELECT 1 FROM imaging_requests WHERE request_id=? AND cancelled_at IS NULL AND lifecycle_state='ACQUIRED'")){
    s.setQueryTimeout(5);s.setObject(1,UUID.fromString(String.valueOf(p.get("requestId"))));
    try(var r=s.executeQuery()){return r.next();}
   }finally{c.rollback();}
  }
 }
 /** A later report is verified already: there is no new report to wait for. */
 private boolean replaced(TrustedAccessContext a,Map<String,Object> p) throws SQLException {
  try(Connection c=connections.forActor(a).open()){
   try(var s=c.prepareStatement("SELECT 1 FROM imaging_report_versions v JOIN imaging_report_versions n ON n.tenant_id=v.tenant_id AND n.facility_id=v.facility_id AND n.request_id=v.request_id AND n.version_no>v.version_no AND n.status='VERIFIED' WHERE v.version_id=? LIMIT 1")){
    s.setQueryTimeout(5);s.setObject(1,UUID.fromString(String.valueOf(p.get("reportVersionId"))));
    try(var r=s.executeQuery()){return r.next();}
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
   if(PRICE.equals(e.eventType())){if(e.attempt()==1&&oldPriceRequest(sender,payload))return;hand(e,sender,message(e.eventId(),e.eventType(),payload));return;}
   if(MACHINE_FAULT.equals(e.eventType())){hand(e,sender,message(e.eventId(),e.eventType(),payload));return;}
   boolean sentBack=SENT_BACK.contains(e.eventType());
   if(sentBack){
    Asked asked=refusal(e.eventType(),payload)?waitingFor(sender,e.eventType(),payload):null;
    if(asked==null)return;
    payload=new HashMap<>(payload);payload.put("requestingClinicianId",asked.doctor().toString());payload.put("patientId",asked.patient().toString());
   }
   boolean unreported=UNREPORTED.equals(e.eventType());
   if(unreported&&!stillUnreported(sender,payload))return;
   // Also told when the finding was acknowledged: that doctor may have acted on it. Events from before this field tell nobody.
   boolean withdrawn=WITHDRAWN.equals(e.eventType());
   if(withdrawn&&(!Boolean.TRUE.equals(payload.get("criticalFinding"))||replaced(sender,payload)))return;
   var message=message(e.eventId(),e.eventType(),payload);
   // A request sent back has no alert to acknowledge: waitingFor already said that it still waits.
   if(!sentBack&&!unreported&&!withdrawn&&(REPORTS.contains(e.eventType())?settled(sender,payload):acknowledged(sender,e,payload)))return;
   // The doctor who asked first: a problem with a ward message must not hold theirs back.
   hand(e,sender,message);
   // After a handover the doctor who asked may be off duty: a critical finding or a request sent back also goes to the doctor who answers for the visit now.
   // The nurses hear of the report only.
   boolean doctorsOnly=FINDING.equals(e.eventType())||sentBack||unreported||withdrawn;
   if(doctorsOnly||REPORTS.contains(e.eventType()))for(var member:ward(sender,payload))
    if(!(doctorsOnly&&member.nurse())&&!member.staff().toString().equals(message.get("recipientRef")))hand(e,sender,wardMessage(message,e.eventId(),member.staff(),member.nurse()));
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
