package org.medicuria.triage;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Tells a called patient "queue number N, please go to door X" through M37's governed MESSAGE workflow (SMS or push), the path the laboratory
 * alerts use. Fail closed at every step: without MEDICURIA_M03_QUEUE_CALLS_* the events stay pending and nothing is claimed; without
 * MEDICURIA_M03_QUEUE_CALL_CHANNELS no channel is chosen and nothing is sent; M37 itself refuses without the hospital's channel setting, the
 * patient's consent, a reachable M01 contact and an approved template (M03_QUEUE_CALLED).
 * A call is only useful while the patient is waiting: an event older than the minutes a call is shown (the hospital's setting, written on
 * the event when the patient was called) is marked done without a message.
 * The message carries the number and the door only: no name, no clinical content. The recipient is the M37 patient reference of the patient id.
 * The command id is derived from the event id and the channel, so a retry after a lost answer finds the same message.
 */
public final class QueueCallRelay implements ClinicalOutboxDispatcher.Sink {
 public static final String PREFIX="MEDICURIA_M03_QUEUE_CALLS_",CHANNELS="MEDICURIA_M03_QUEUE_CALL_CHANNELS",TEMPLATE="M03_QUEUE_CALLED";
 static final Set<String> PERMISSIONS=Set.of("m37:create"),ALLOWED=Set.of("sms","push");
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000003c1");
 private static final System.Logger LOG=System.getLogger(QueueCallRelay.class.getName());
 private final ServiceReader writer;private final List<String> channels;private final Clock clock;
 QueueCallRelay(ServiceReader writer,List<String> channels,Clock clock){
  this.writer=Objects.requireNonNull(writer);this.channels=List.copyOf(channels);this.clock=Objects.requireNonNull(clock);
  if(this.channels.isEmpty()||!ALLOWED.containsAll(this.channels))throw new IllegalArgumentException("channels");
 }

 /** "sms", "push" or "sms,push". Anything else, or nothing, chooses no channel. */
 static List<String> channels(String raw){
  if(raw==null||raw.isBlank())return List.of();
  var out=new ArrayList<String>();
  for(String part:raw.split(",")){
   String c=part.strip().toLowerCase(Locale.ROOT);
   if(!ALLOWED.contains(c))throw new IllegalArgumentException("channel");
   if(!out.contains(c))out.add(c);
  }
  return out;
 }
 /** Null, with a warning, when the settings are absent or invalid: the events then stay pending and no patient message is sent. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  try{
   if(env.keySet().stream().noneMatch(k->k.startsWith(PREFIX))){
    warnings.add(PREFIX+"* is not configured: patients are told of a call on the waiting-room display and in the portal only; no SMS or push message is sent.");
    return null;
   }
   var chosen=channels(env.get(CHANNELS));
   if(chosen.isEmpty()){warnings.add(CHANNELS+" is not set: no SMS or push message is sent for queue calls.");return null;}
   var relay=new QueueCallRelay(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),chosen,clock);
   return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,5,Duration.ofSeconds(5),Duration.ofMinutes(1)),Set.of(QueueCalls.AGGREGATE),relay,clock);
  }catch(IllegalArgumentException e){
   warnings.add(PREFIX+"* or "+CHANNELS+" is invalid: no SMS or push message is sent for queue calls.");
   return null;
  }
 }

 /** The patient-facing text in both languages: a number and a door, nothing else. */
 static String text(Integer number,String door){
  String en=(number==null?"":"Queue number "+number+", ")+(door==null?"please come forward.":"please go to door "+door+".");
  String fr=(number==null?"":"Numéro "+number+", ")+(door==null?"veuillez vous présenter.":"veuillez vous rendre à la porte "+door+".");
  return en.substring(0,1).toUpperCase(Locale.ROOT)+en.substring(1)+" / "+fr.substring(0,1).toUpperCase(Locale.ROOT)+fr.substring(1);
 }
 /** Empty for an event that should send nothing (a stale call). An unknown event type fails, so it is never marked delivered. */
 List<Map<String,Object>> requests(Event e){
  if(!QueueCalls.EVENT.equals(e.eventType()))throw new IllegalStateException("unmapped queue call event");
  var p=ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8)));
  Instant at=Instant.parse(String.valueOf(p.get("calledAt")));
  // An event written before the setting existed carries no minutes: the install default holds.
  Duration shown=p.get("shownMinutes") instanceof Number m?Duration.ofMinutes(m.longValue()):QueueCalls.SHOWN;
  if(at.plus(shown).isBefore(clock.instant()))return List.of();
  UUID patient=UUID.fromString(String.valueOf(p.get("patientId"))),call=UUID.fromString(String.valueOf(p.get("callId")));
  Integer number=p.get("queueNumber") instanceof Number n?n.intValue():null;
  String door=p.get("door") instanceof String d?d:null;
  var out=new ArrayList<Map<String,Object>>();
  for(String channel:channels){
   out.add(Map.of("recordType","MESSAGE","commandId",UUID.nameUUIDFromBytes((e.eventId()+"|"+channel).getBytes(StandardCharsets.UTF_8)).toString(),
    "fields",Map.of("title","Queue call","recipientRef","patient:"+patient,"templateRef",TEMPLATE,"channel",channel,"severity","NORMAL",
     "description",text(number,door),"escalationRef","m03:call/"+call)));
  }
  return out;
 }

 /** Sends the call on each configured channel. No answer keeps the event waiting; a message M37 already has counts as sent. */
 @Override public void publish(Event e) throws Exception {
  for(var body:requests(e)){
   ServiceReader.Reply reply;
   try{reply=writer.post(new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of()),"/api/v1/operations/M37/items",body);}
   catch(SafetyRefused r){throw new ClinicalOutboxDispatcher.Unavailable("M37_UNAVAILABLE");}
   var answer=ContentJson.object(reply.body());
   if(reply.status()==409&&"idempotency_result_superseded".equals(answer.get("error")))continue;
   if(reply.status()!=201||!"M37".equals(answer.get("module"))||!"MESSAGE".equals(answer.get("recordType"))||!e.facilityId().toString().equals(answer.get("facility"))){
    LOG.log(System.Logger.Level.ERROR,"queue call message refused by M37 (event "+e.eventId()+", attempt "+e.attempt()+")");
    throw new IllegalStateException("M37 refused the message");
   }
  }
 }
}
