package org.medicuria.nursing;

import java.time.Clock;
import java.util.*;
import org.medicuria.doseadministration.api.DoseReportReads;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Hands what a nurse reports to the doctor (V1165) from the clinical outbox to M37, over the same connection as the critical observation alerts
 * (MEDICURIA_M06_ALERTS_*, permission m37:create), so no new account is needed. It claims two event types only:
 *  - nursing_report.raised: one M37 staff message to {@code alert:doctor-on-duty}, which M37 resolves to the hospital's role
 *    (m37.doctorOnDutyRole), or to the prescriber when the hospital's setting says so;
 *  - M09's MedicationDoseNotAdministered: turned into such a report, whose own event then goes out in the next round.
 * The message carries a fixed bilingual title and sentence, never a name or a clinical word: the doctor's page reads the report itself, where
 * the permissions apply. The outbox event id is the M37 command id, so a retry after a lost answer finds the same message.
 * raisedBy names who called: M37 never gives them their own call, and tells them when nobody received or answered it.
 * Whatever goes wrong, the event is tried again and never dead-lettered; until its message is in somebody's inbox, the report says it was not delivered and the nurse is told to call.
 */
public final class NurseDoctorReportRelay implements ClinicalOutboxDispatcher.Sink {
 /** The existing alert connection to M37 (the one CriticalAlertRelay uses). */
 public static final String PREFIX="MEDICURIA_M06_ALERTS_";
 static final Set<String> PERMISSIONS=Set.of("m37:create");
 static final String PATH="/api/v1/operations/connectors/M37/compose";
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000010d0");
 private static final System.Logger LOG=System.getLogger(NurseDoctorReportRelay.class.getName());
 private final ServiceReader writer;private final NursingHttpHandler.ScopedConnections connections;private final NursingModuleGate gate;private final Clock clock;
 NurseDoctorReportRelay(ServiceReader writer,NursingHttpHandler.ScopedConnections connections,NursingModuleGate gate,Clock clock){
  this.writer=Objects.requireNonNull(writer);this.connections=Objects.requireNonNull(connections);this.gate=Objects.requireNonNull(gate);this.clock=Objects.requireNonNull(clock);
 }
 /** Null, with a warning, when the alert connection is absent or invalid: reports are kept and stay "not delivered", and no event is claimed. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,NursingHttpHandler.ScopedConnections connections,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  String effect=": what nurses report to the doctor is kept, but no M37 message is sent.";
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX))){
    var relay=new NurseDoctorReportRelay(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),connections,new NursingModuleGate(env::get),clock);
    return NursingTaskReminderRelay.runner(dispatcher,Set.of(NurseDoctorReportJdbc.AGGREGATE,DoseReportReads.AGGREGATE),Set.of(NurseDoctorReportJdbc.RAISED,DoseReportReads.NOT_GIVEN_EVENT),relay,clock);
   }
   warnings.add(PREFIX+"* is not configured"+effect);
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid"+effect);}
  return null;
 }

 /** Fixed words per kind: title (English / French) and severity. A kind without words fails, so it is never marked delivered. */
 static Map<String,Object> message(UUID event,NurseDoctorReportJdbc.Address to){
  boolean held="HELD".equals(to.outcome());
  String title=switch(to.kind()){
   case "DEATH"->"Death reported by a nurse: please confirm / Décès signalé par l’infirmière : à constater";
   case "SIDE_EFFECT"->"Side effect after a dose / Effet indésirable après une dose";
   case "DOSE_NOT_GIVEN"->held?"Dose held by the nurse / Dose suspendue par l’infirmière":"Dose not given / Dose non administrée";
   case "WARD_CONCERN"->"A nurse is worried about a patient / Une infirmière s’inquiète pour un patient";
   case "VITAL_SIGN"->"Vital signs outside the normal range / Constantes hors de la plage normale";
   case "CAESAREAN_CALLED"->"Emergency caesarean requested / Césarienne demandée";
   case "LABOUR_ALERT"->"Labour reading outside the limits / Mesure du travail hors limites";
   case "MOTHER_ALERT"->"Check the mother now / Voir la mère maintenant";
   case "ANTENATAL_ALERT"->"Pregnant woman: warning at the visit / Femme enceinte : alerte à la consultation";
   case "POSTNATAL_ALERT"->"After birth: check the mother now / Après l’accouchement : voir la mère maintenant";
   case "ORDER_NOT_DONE"->"Medicine order not carried out / Prescription de médicament non exécutée";
   default->throw new IllegalStateException("unmapped report kind");
  };
  String severity=switch(to.kind()){
   case "DEATH","CAESAREAN_CALLED","LABOUR_ALERT","MOTHER_ALERT","ANTENATAL_ALERT","POSTNATAL_ALERT","WARD_CONCERN","VITAL_SIGN"->"CRITICAL";
   case "DOSE_NOT_GIVEN"->held?"HIGH":"MEDIUM";
   case "ORDER_NOT_DONE"->"MEDIUM";
   default->"HIGH";
  };
  return Map.of("commandId",event.toString(),"recipientRef",to.recipient()==null?"alert:doctor-on-duty":to.recipient().toString(),"title",title,
   "body","Open this message to read the nurse’s report. / Ouvrez ce message pour lire le signalement de l’infirmière.","severity",severity,"locale","en","raisedBy",to.reportedBy().toString());
 }
 /** Handles one event. A dose event becomes a report; a report becomes one message at M37. Any failure leaves the event waiting for the next try. */
 @Override public void publish(Event e) throws Exception {
  var sender=new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of());
  String ref=gate.authorizationRef().orElse(null);
  if(ref==null)throw new ClinicalOutboxDispatcher.Unavailable("M10_NOT_AUTHORIZED");
  try{
   var reports=new NurseDoctorReportJdbc(connections.forActor(sender)::open,ref);
   if(DoseReportReads.NOT_GIVEN_EVENT.equals(e.eventType())){reports.fromDose(sender,e.eventId(),e.aggregateId(),clock.instant());return;}
   if(!NurseDoctorReportJdbc.RAISED.equals(e.eventType()))throw new IllegalStateException("unmapped report event");
   var to=reports.address(sender,e.aggregateId());
   if(to.delivered())return;
   var reply=writer.post(sender,PATH,message(e.eventId(),to));
   var answer=ContentJson.object(reply.body());UUID id;
   // 409: M37 already holds the message of this command (it moved on, or a setting changed since). Only this event uses the command id.
   if(reply.status()==409&&answer.get("error") instanceof String held&&Set.of("idempotency_result_superseded","idempotency_collision").contains(held))id=null;
   else if(reply.status()==201&&"M37".equals(answer.get("module"))&&"MESSAGE".equals(answer.get("recordType"))&&e.facilityId().toString().equals(answer.get("facility")))id=UUID.fromString((String)answer.get("id"));
   else throw new IllegalStateException("M37 answer");
   var there=M37Reach.of(writer,sender,e.eventId());
   if(!there.reached())throw new ClinicalOutboxDispatcher.Unavailable("REPORT_NOT_REACHED",M37Reach.askAgain(e.attempt()));
   reports.delivered(sender,e.aggregateId(),e.eventId(),id==null?there.message():id,clock.instant());
  }catch(RuntimeException x){
   LOG.log(System.Logger.Level.ERROR,"M10 report to the doctor not handed over (event "+e.eventId()+", attempt "+e.attempt()+"); it is tried again");
   throw new ClinicalOutboxDispatcher.Unavailable("REPORT_NOT_DELIVERED");
  }
 }
}
