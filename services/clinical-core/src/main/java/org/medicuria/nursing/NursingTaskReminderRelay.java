package org.medicuria.nursing;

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
 * Hands {@code nursing_task.reminder_due} (V613, to the assignee) and {@code nursing_task.escalation_required} (to the people the event names, one
 * message each) from the clinical outbox to the M37 notifications inbox through M37's governed MESSAGE
 * workflow, the path the laboratory alerts use. The message carries a fixed title and the task reference only: no patient and no clinical content;
 * the reader opens the task, where the care scope applies. It claims only those event types, so the other task events stay with their own consumers.
 * The outbox event id (for an escalation: that id with the person) is the M37 command id, so a retry after a lost answer finds the same message. Without MEDICURIA_M10_REMINDERS_* the connection of
 * the clinical alerts (MEDICURIA_M06_ALERTS_*, the same right at M37) is used, so every installation that has alerts has reminders; without both the events
 * stay pending and nothing is claimed (a warning says so).
 * V1642: the same for {@code nursing_handover.late}: a handover given to a ward that nobody accepted in time, to the people the event names.
 */
public final class NursingTaskReminderRelay implements ClinicalOutboxDispatcher.Sink {
 public static final String PREFIX="MEDICURIA_M10_REMINDERS_",SHARED_PREFIX="MEDICURIA_M06_ALERTS_",TEMPLATE="M10_TASK_REMINDER",ESCALATED="nursing_task.escalation_required",ESCALATED_TEMPLATE="M10_TASK_NOT_DONE",LATE_TEMPLATE="M10_HANDOVER_NOT_ACCEPTED";
 static final Set<String> PERMISSIONS=Set.of("m37:create");
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000010a7");
 private static final System.Logger LOG=System.getLogger(NursingTaskReminderRelay.class.getName());
 private final ServiceReader writer;
 NursingTaskReminderRelay(ServiceReader writer){this.writer=Objects.requireNonNull(writer);}

 /** The runner of this relay, or null with a warning when no connection is configured or its settings are wrong. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  try{
   String prefix=env.keySet().stream().anyMatch(k->k.startsWith(PREFIX))?PREFIX:SHARED_PREFIX;
   if(env.keySet().stream().anyMatch(k->k.startsWith(prefix))){
    var relay=new NursingTaskReminderRelay(new ServiceReader.Https(env,prefix,PERMISSIONS,cell,tenant,clock));
    return runner(dispatcher,Set.of("nursing_task","nursing_handover"),Set.of(NursingTaskReminders.EVENT,ESCALATED,NursingHandoverJdbc.LATE),relay,clock);
   }
   warnings.add(PREFIX+"* is not configured: task reminders are recorded on the task but no M37 inbox message is sent.");
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid: task reminders are recorded on the task but no M37 inbox message is sent.");}
  return null;
 }

 /** The loop of an M10 relay: it claims only the named event types, so other events of the same records stay with their own consumers. */
 static ClinicalOutboxRunner runner(ClinicalOutboxDispatcher.Connections dispatcher,Set<String> aggregates,Set<String> events,ClinicalOutboxDispatcher.Sink sink,Clock clock){
  return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),aggregates,null,sink,clock,null,()->{},events);
 }

 /** The M37 requests for one event, one for each person. An unknown event type, or one that names nobody, fails, so it is never marked delivered. */
 static List<Map<String,Object>> requests(Event e){
  if(NursingHandoverJdbc.LATE.equals(e.eventType()))return lateHandover(e);
  boolean notDone=ESCALATED.equals(e.eventType());
  if(!notDone&&!NursingTaskReminders.EVENT.equals(e.eventType()))throw new IllegalStateException("unmapped task event");
  var p=ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8)));
  String task=UUID.fromString(String.valueOf(p.get("taskId"))).toString();
  if(!notDone)return List.of(message(e.eventId(),UUID.fromString(String.valueOf(p.get("recipientId"))),"Task due soon / Tâche bientôt due",TEMPLATE,"NORMAL",task));
  if(!(p.get("recipientIds") instanceof List<?> people)||people.isEmpty())throw new IllegalStateException("nobody to tell");
  List<Map<String,Object>> out=new ArrayList<>();
  for(Object one:people){
   UUID to=UUID.fromString(String.valueOf(one));
   out.add(message(UUID.nameUUIDFromBytes((e.eventId()+"|"+to).getBytes(StandardCharsets.UTF_8)),to,"Critical task not done / Tâche critique non faite",ESCALATED_TEMPLATE,"CRITICAL",task));
  }
  return out;
 }
 private static Map<String,Object> message(UUID command,UUID to,String title,String template,String severity,String task){
  return message(command,to,title,template,severity,"m10:task/",task);
 }
 private static Map<String,Object> message(UUID command,UUID to,String title,String template,String severity,String kind,String id){
  return Map.of("recordType","MESSAGE","commandId",command.toString(),
   "fields",Map.of("title",title,"recipientRef",to.toString(),"templateRef",template,"channel","internal","severity",severity,"escalationRef",kind+id));
 }
 /** One message for each person told that a handover given to a ward waits: the handover reference only, no patient. */
 private static List<Map<String,Object>> lateHandover(Event e){
  var p=ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8)));
  String handover=UUID.fromString(String.valueOf(p.get("handoverId"))).toString();
  if(!(p.get("recipientIds") instanceof List<?> people)||people.isEmpty())throw new IllegalStateException("nobody to tell");
  List<Map<String,Object>> out=new ArrayList<>();
  for(Object one:people){
   UUID to=UUID.fromString(String.valueOf(one));
   out.add(message(UUID.nameUUIDFromBytes((e.eventId()+"|"+to).getBytes(StandardCharsets.UTF_8)),to,"Handover not accepted / Transmission non accept\u00e9e",LATE_TEMPLATE,"NORMAL","m10:handover/",handover));
  }
  return out;
 }
 /** Sends the messages of one event to M37. An outage leaves the event waiting; the people already told get no second message on the next try. */
 @Override public void publish(Event e) throws Exception {
  for(var body:requests(e))send(e,body);
 }
 /** An answer that does not match what was sent is an error, tried again up to the attempt limit. */
 private void send(Event e,Map<String,Object> body)throws ClinicalOutboxDispatcher.Unavailable{
  ServiceReader.Reply reply;
  try{reply=writer.post(new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of()),"/api/v1/operations/M37/items",body);}
  catch(SafetyRefused r){throw new ClinicalOutboxDispatcher.Unavailable("M37_UNAVAILABLE");}
  var answer=ContentJson.object(reply.body());
  if(reply.status()==409&&"idempotency_result_superseded".equals(answer.get("error")))return;
  if(reply.status()!=201||!"M37".equals(answer.get("module"))||!"MESSAGE".equals(answer.get("recordType"))||!e.facilityId().toString().equals(answer.get("facility"))||!body.get("fields").equals(answer.get("fields"))){
   LOG.log(System.Logger.Level.ERROR,"M10 task message not taken by M37 (event "+e.eventId()+", attempt "+e.attempt()+"); dead-lettered after 10 attempts");
   throw new IllegalStateException("M37 refused the message");
  }
 }
}
