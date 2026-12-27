package org.medicuria.laboratory;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Relays released and amended reports, critical alerts and the laboratory's notices (lab_notice: order returned, sample rejected, outside result
 * attached, analyser fault) from the clinical outbox to M37's governed MESSAGE workflow, the path M06 and M14 use. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * A message carries a fixed title and record identifiers only: no patient, test, value or interpretation (an analyser fault also names the machine's own code). The reader opens the record in M11, where the care scope applies.
 * The doctor who asked hears that the results are there when the whole order is validated, and before that for each finished sample of an order that still
 * waits for another one (lab.notice.results_ready). The release of the same results is
 * then no second message; a release without that notice (validated before this rule) still is one. Messages about results open the exact order.
 * An unacknowledged critical alert is retried until M37 takes it; LabAlertBacklog handles what was waiting before the relay first started.
 * The outbox event id is the M37 command id, so a retry after a lost answer finds the same message. An M37 outage keeps the event pending for as long as it lasts.
 */
public final class LabNotificationRelay implements ClinicalOutboxDispatcher.Sink {
 public static final String PREFIX="MEDICURIA_M11_ALERTS_";
 static final Set<String> PERMISSIONS=Set.of("m37:create"),AGGREGATES=Set.of("lab_report","lab_critical","lab_notice");
 /** Who hears of an analyser fault. The people behind the role, and who is asked when nobody is on duty, are the hospital's M37 role route. */
 static final String MAINTENANCE_ROLE="role:MAINTENANCE_TEAM";
 /** The first set-up named the ordering doctor as the escalation role: the person who has already not answered. Such a timer goes to the hospital's
  * urgent-alert jobs instead (setting m37.urgentAlertJobs, by default the director and the administrator); any other role the laboratory chose is kept. */
 static final String ORDERING_DOCTOR="ORDERING_CLINICIAN",URGENT_ALERT_JOBS="HOSPITAL_MANAGEMENT";
 static String escalationRole(String chosen){return ORDERING_DOCTOR.equals(chosen)?URGENT_ALERT_JOBS:chosen;}
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000011a2");
 private static final System.Logger LOG=System.getLogger(LabNotificationRelay.class.getName());
 private static final Set<String> CRITICAL=Set.of("lab.critical.created","lab.critical.escalated",LabFollowers.CRITICAL);
 private final ServiceReader writer;private final LabAlertBacklog backlog;
 LabNotificationRelay(ServiceReader writer,LabAlertBacklog backlog){this.writer=Objects.requireNonNull(writer);this.backlog=Objects.requireNonNull(backlog);}

 /** Null, with a warning, when the settings are absent or invalid: the events then stay pending and nothing is claimed. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))return runner(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),dispatcher,clock);
   warnings.add(PREFIX+"* is not configured: laboratory report and critical alert events stay pending and no M37 message is sent.");
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid: laboratory report and critical alert events stay pending and no M37 message is sent.");}
  return null;
 }
 static ClinicalOutboxRunner runner(ServiceReader writer,ClinicalOutboxDispatcher.Connections dispatcher,Clock clock){
  var backlog=new LabAlertBacklog(dispatcher);
  return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),AGGREGATES,"orderId",new LabNotificationRelay(writer,backlog),clock,"lab_critical",backlog::reconcile);
 }

 /** Empty for an event that addresses nobody. An unknown event type fails, so it is never marked delivered. */
 static Optional<Map<String,Object>> request(Event e){
  var p=ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8)));
  String order="m11:order/"+p.get("orderId");
  return switch(e.eventType()){
   case "lab.report.released",LabReadyNotices.READY,LabReadyNotices.WARD->results(e,p,READY_TITLE,"MEDIUM");
   case "lab.report.amended",LabReadyNotices.WARD_CORRECTED->results(e,p,"Laboratory report corrected / Compte rendu de laboratoire corrigé","HIGH");
   // "validated" is absent on alerts written before V1246: those were raised by the validation.
   case "lab.critical.created"->message(e,"false".equals(p.get("validated"))?"Critical laboratory result, not yet validated":"Critical laboratory result awaiting acknowledgement",id(p,"recipientId"),"M11_CRITICAL_RESULT","CRITICAL","m11:critical/"+id(p,"notificationId"));
   // The same alert for the responsible doctor and the nurses of the ward; a nurse opens the page a nurse may read.
   case LabFollowers.CRITICAL->results(e,p,"false".equals(p.get("validated"))?"Critical laboratory result, not yet validated / Résultat critique du laboratoire, pas encore validé":"Critical laboratory result / Résultat critique du laboratoire","CRITICAL");
   // The escalation names a role, not a person. M37 staff see it on the delivery queue; every holder of lab:critical_ack already sees the escalated alert on M11-S08.
   case "lab.critical.escalated"->LabCriticalService.ON_DUTY.equals(p.get("escalateToRoleCode"))?onDuty(e):message(e,"Critical laboratory result escalated","role:"+escalationRole(String.valueOf(Objects.requireNonNull(p.get("escalateToRoleCode")))),"M11_CRITICAL_ESCALATED","CRITICAL","m11:critical/"+id(p,"notificationId"));
   // Hand-offs back to the ordering doctor. The words, reasons and results are read on the order itself, where the care scope applies.
   case "lab.notice.order_returned"->message(e,"Laboratory request returned to you",id(p,"recipientId"),"M11_ORDER_RETURNED","HIGH",order+"/returned");
   case "lab.notice.specimen_rejected"->"true".equals(p.get("nurse"))?drawAgain(e,p):message(e,"Laboratory sample rejected, a new sample is needed",id(p,"recipientId"),"M11_SPECIMEN_REJECTED","NORMAL",order+"/specimen/"+id(p,"specimenId"));
   case "lab.notice.result_withdrawn"->results(e,p,"A laboratory result was withdrawn or corrected: read the order again / Un résultat de laboratoire a été retiré ou corrigé : relisez la demande","HIGH");
   // A result like any other: the message opens the order in the results inbox, where the outside answer can be read.
   case "lab.notice.outside_result"->results(e,p,"Result of an outside laboratory ready / Résultat d’un laboratoire extérieur prêt","MEDIUM");
   case "lab.notice.sample_closed"->results(e,p,"A laboratory sample will not come: its tests are closed / Un échantillon ne viendra pas : ses analyses sont closes","HIGH");
   // The machine's code tells maintenance which analyser; no patient or order is involved. A machine out of use is the urgent case.
   case "lab.notice.analyser_fault"->{
    boolean stopped="false".equals(p.get("usable"));
    yield message(e,(stopped?"Laboratory analyser out of service: ":"Laboratory analyser fault: ")+Objects.requireNonNull(p.get("analyzerCode")),MAINTENANCE_ROLE,"M11_ANALYSER_FAULT",stopped?"HIGH":"NORMAL","m11:analyzer/"+id(p,"analyzerId")+"/event/"+id(p,"eventId"));
   }
   case "lab.critical.attempted","lab.critical.acknowledged"->Optional.empty();
   default->throw new IllegalStateException("unmapped laboratory event");
  };
 }
 /** The doctors on duty are a role that M37 resolves from its own setting (m37.doctorOnDutyRole), through the same address the triage and imaging alerts use. */
 static final String COMPOSE_PATH="/api/v1/operations/connectors/M37/compose";
 private static Optional<Map<String,Object>> onDuty(Event e){
  return Optional.of(Map.of("commandId",e.eventId().toString(),"recipientRef","alert:doctor-on-duty",
   "title","Critical laboratory result not acknowledged in time / Résultat critique du laboratoire sans accusé de réception à temps",
   "body","Open the critical results list to read it and acknowledge it. / Ouvrez la liste des résultats critiques pour le lire et accuser réception.","severity","CRITICAL","locale","en"));
 }
 static final String SAMPLES_PAGE="/workforce/laboratory/specimen-collection";
 static final String READY_TITLE="Laboratory results ready / Résultats de laboratoire prêts",DOCTOR_PAGE="/workforce/laboratory/critical-result-acknowledgement?result=",NURSE_PAGE="/workforce/laboratory/results?order=";
 /** A message about the results of one order: M37 always has its text, and the link opens that order (the results inbox for a doctor, the laboratory results for a nurse). */
 private static Optional<Map<String,Object>> results(Event e,Map<String,Object> p,String title,String severity){
  return Optional.of(Map.of("commandId",e.eventId().toString(),"recipientRef",id(p,"recipientId"),"title",title,"body","Open it to read the results. / Ouvrez-le pour lire les résultats.",
   "severity",severity,"locale","en","link",("true".equals(p.get("nurse"))?NURSE_PAGE:DOCTOR_PAGE)+id(p,"orderId")));
 }
 /** To the nurse at the bed: what to do, why, and the page of the samples to take. */
 private static Optional<Map<String,Object>> drawAgain(Event e,Map<String,Object> p){
  // M37 refuses a tab or another control character, so the reason is told on one line; the record keeps it as it was written.
  String why=String.valueOf(p.get("reason")).replaceAll("\\p{Cntrl}+"," ").strip();
  return Optional.of(Map.of("commandId",e.eventId().toString(),"recipientRef",id(p,"recipientId"),"title","Take a new sample: the last one was rejected / Refaire le prélèvement : échantillon rejeté",
   "body","Reason: "+why+". / Motif : "+why+".","severity","HIGH","locale","en","link",SAMPLES_PAGE));
 }
 private static String id(Map<String,Object> p,String key){return UUID.fromString(String.valueOf(p.get(key))).toString();}
 private static Optional<Map<String,Object>> message(Event e,String title,String recipient,String template,String severity,String reference){
  return Optional.of(Map.of("recordType","MESSAGE","commandId",e.eventId().toString(),
   "fields",Map.of("title",title,"recipientRef",recipient,"templateRef",template,"channel","internal","severity",severity,"escalationRef",reference)));
 }

 /**
  * Hands one message to notifications (M37). A critical result that nobody has acknowledged is tried without end; any other refused message is given up
  * after its attempts.
  */
 @Override public void publish(Event e) throws Exception {
  try{send(e);}
  catch(Exception x){
   // A refusal is no reason to give up on a critical result that nobody has acknowledged.
   if(!(x instanceof ClinicalOutboxDispatcher.Unavailable)&&CRITICAL.contains(e.eventType())&&!backlog.acknowledged(e)){
    LOG.log(System.Logger.Level.ERROR,"M37 refuses an unacknowledged critical laboratory alert (event "+e.eventId()+", attempt "+e.attempt()+"); it is retried until M37 takes it or the result is acknowledged");
    throw new ClinicalOutboxDispatcher.Unavailable("M37_REFUSED");
   }
   LOG.log(System.Logger.Level.ERROR,"M11 notification not handed to M37 (event "+e.eventId()+", "+e.eventType()+", attempt "+e.attempt()+"): "+(x instanceof ClinicalOutboxDispatcher.Unavailable?"M37 unavailable, it is retried":"refused, it is dead-lettered after 10 attempts"));
   throw x;
  }
 }
 private void send(Event e) throws Exception {
  var body=request(e);
  if(body.isEmpty())return;
  // Somebody acknowledged it meanwhile: the others need not be woken.
  if(LabFollowers.CRITICAL.equals(e.eventType())&&backlog.acknowledged(e))return;
  if("lab.report.released".equals(e.eventType())){
   var p=ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8)));
   // The report of an unfinished order names the sample the doctor was told of; any other was told for the order.
   if(backlog.toldReady(e,UUID.fromString(id(p,p.get("toldSampleId")==null?"orderId":"toldSampleId"))))return;
  }
  boolean composed=!body.get().containsKey("fields");
  ServiceReader.Reply reply;
  try{reply=writer.post(new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of()),composed?COMPOSE_PATH:"/api/v1/operations/M37/items",body.get());}
  catch(SafetyRefused r){throw new ClinicalOutboxDispatcher.Unavailable("M37_UNAVAILABLE");}
  var answer=ContentJson.object(reply.body());
  // M37 answers this only for the same command whose message has since moved on.
  if(reply.status()==409&&"idempotency_result_superseded".equals(answer.get("error")))return;
  if(reply.status()!=201||!"M37".equals(answer.get("module"))||!"MESSAGE".equals(answer.get("recordType"))||!e.facilityId().toString().equals(answer.get("facility"))||(!composed&&!body.get().get("fields").equals(answer.get("fields"))))
   throw new IllegalStateException("M37 refused the message");
 }
}
