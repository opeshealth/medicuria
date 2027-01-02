package org.medicuria.observation;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import java.util.function.Function;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Relays critical observation alerts from the clinical outbox to M37's governed MESSAGE workflow, after the measurement and its alert have committed.
 * The message names identifiers only: no value, code or patient name. The outbox event id is the M37 command id, so a retry after a lost answer finds the same message.
 * The on-duty role, the M37 template, the reminder interval and the longest retry interval are facility settings (FacilitySafetySettings), read for each event.
 * Whatever M37 answers, an undelivered alert is retried and never dead-lettered. Until its message is in somebody's inbox the local alert reads "nobody alerted".
 */
public final class CriticalAlertRelay implements ClinicalOutboxDispatcher.Sink {
 public static final String PREFIX="MEDICURIA_M06_ALERTS_";
 static final Set<String> PERMISSIONS=Set.of("m37:create");
 /** A change of the reminder setting takes effect within this time. */
 private static final Duration REMINDER_CHECK=Duration.ofSeconds(60);
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000006a2");
 private static final System.Logger LOG=System.getLogger(CriticalAlertRelay.class.getName());
 private final ServiceReader writer;private final Function<TrustedAccessContext,ObservationAlertJdbc> alerts;private final Clock clock;
 CriticalAlertRelay(ServiceReader writer,Function<TrustedAccessContext,ObservationAlertJdbc> alerts,Clock clock){
  this.writer=Objects.requireNonNull(writer);this.alerts=Objects.requireNonNull(alerts);this.clock=Objects.requireNonNull(clock);
 }
 /** Null, with a warning, when the settings are absent or invalid: alerts are still recorded and stay on the local worklist as "nobody alerted". */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,Function<TrustedAccessContext,ObservationAlertJdbc> alerts,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  String effect=": a critical observation is recorded and listed on the local alert worklist, but no M37 message is sent.";
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))return runner(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),dispatcher,alerts,clock);
   warnings.add(PREFIX+"* is not configured"+effect);
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid"+effect);}
  return null;
 }
 static ClinicalOutboxRunner runner(ServiceReader writer,ClinicalOutboxDispatcher.Connections dispatcher,Function<TrustedAccessContext,ObservationAlertJdbc> alerts,Clock clock){
  return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),Set.of(ObservationAlertJdbc.AGGREGATE,ObservationAlertJdbc.REMINDER),"alertId",new CriticalAlertRelay(writer,alerts,clock),clock);
 }

 private static Map<String,Object> payload(Event e){return ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8)));}
 /** Empty for an event that addresses nobody. */
 static Optional<Map<String,Object>> request(Event e,FacilitySafetySettings.Values settings){
  var p=payload(e);String onDuty="role:"+settings.onDutyRole();
  String recipient=switch(e.eventType()){
   case "observation.alert.raised"->p.get("recipientId")==null?onDuty:UUID.fromString((String)p.get("recipientId")).toString();
   case "observation.alert.escalated"->onDuty;
   case "observation.alert.acknowledged","observation.alert.action_recorded"->null;
   default->throw new IllegalStateException("unmapped observation alert event");
  };
  if(recipient==null)return Optional.empty();
  return Optional.of(Map.of("recordType","MESSAGE","commandId",e.eventId().toString(),
   "fields",Map.of("title","Critical observation awaiting acknowledgement","recipientRef",recipient,"templateRef",settings.alertTemplate(),"channel","internal","severity","CRITICAL",
    "escalationRef","m06:"+p.get("patientId")+"/"+p.get("encounterId")+"/"+p.get("observationId"))));
 }
 /**
  * Hands over one alert, or checks whether an open one needs its next reminder.
  * The wait between tries doubles up to the hospital's longest interval. The event is never given up.
  */
 @Override public void publish(Event e) throws Exception {
  var sender=new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of());
  if(ObservationAlertJdbc.REMINDER.equals(e.aggregateType())){
   boolean resolved;
   try{resolved=alerts.apply(sender).remind(sender,e.aggregateId(),clock.instant());}catch(RuntimeException x){throw new ClinicalOutboxDispatcher.Unavailable("REMINDER_FAILED",REMINDER_CHECK);}
   if(!resolved)throw new ClinicalOutboxDispatcher.Unavailable("ALERT_UNRESOLVED",REMINDER_CHECK);
   return;
  }
  FacilitySafetySettings.Values settings=null;
  try{
   settings=alerts.apply(sender).settings(sender);
   var body=request(e,settings);
   if(body.isEmpty())return;
   var reply=writer.post(sender,"/api/v1/operations/M37/items",body.get());
   var answer=ContentJson.object(reply.body());String reference;
   // M37 holds the message of this command already: it has since moved on, or it was sent before a setting changed. Only this event uses the command id.
   if(reply.status()==409&&answer.get("error") instanceof String held&&Set.of("idempotency_result_superseded","idempotency_collision").contains(held))reference="m37:command:"+e.eventId();
   else if(reply.status()!=201||!"M37".equals(answer.get("module"))||!"MESSAGE".equals(answer.get("recordType"))||!e.facilityId().toString().equals(answer.get("facility"))||!body.get().get("fields").equals(answer.get("fields")))
    throw new IllegalStateException("M37 answer");
   else reference="m37:"+UUID.fromString((String)answer.get("id"));
   if(!M37Reach.of(writer,sender,e.eventId()).reached()){
    // A later escalation, or a resolved alert, must not wait behind this message.
    if(!alerts.apply(sender).waitsFor(sender,e.aggregateId(),e.eventId()))return;
    throw new ClinicalOutboxDispatcher.Unavailable("M37_NOT_REACHED",M37Reach.askAgain(e.attempt()));
   }
   alerts.apply(sender).accepted(sender,e.aggregateId(),e.eventId(),reference,clock.instant());
  }catch(RuntimeException x){
   LOG.log(System.Logger.Level.ERROR,"M06 critical alert not handed to M37 (event "+e.eventId()+", attempt "+e.attempt()+"); it is retried and stays open on the local worklist");
   long cap=settings==null?120:settings.retryMaxSeconds();
   throw new ClinicalOutboxDispatcher.Unavailable("M37_UNAVAILABLE",Duration.ofSeconds(Math.min(cap,5L<<Math.min(10,Math.max(0,e.attempt()-1)))));
  }
 }
}
