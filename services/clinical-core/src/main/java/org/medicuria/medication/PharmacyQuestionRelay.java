package org.medicuria.medication;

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
 * Hands the pharmacist's question on a prescription (event medication.question.asked) to M37 as one message to the prescriber, over the connection of the
 * clinical alerts (MEDICURIA_M06_ALERTS_*, permission m37:create), so no new account is needed. The message carries a fixed bilingual title and sentence:
 * no patient, no medicine and not the question itself; the doctor reads and answers it on the orders page, where the permissions apply. The outbox event id
 * is the M37 command id, so a retry after a lost answer finds the same message. While M37 is away the event stays pending and is tried again.
 */
public final class PharmacyQuestionRelay implements ClinicalOutboxDispatcher.Sink {
 public static final String PREFIX="MEDICURIA_M06_ALERTS_";
 static final String AGGREGATE="medication_question",ASKED="medication.question.asked",PATH="/api/v1/operations/connectors/M37/compose",PAGE="/workforce/prescriptions/medication-worklist";
 static final Set<String> PERMISSIONS=Set.of("m37:create");
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000008a1");
 private static final System.Logger LOG=System.getLogger(PharmacyQuestionRelay.class.getName());
 private final ServiceReader writer;
 PharmacyQuestionRelay(ServiceReader writer){this.writer=Objects.requireNonNull(writer);}

 /** Null, with a warning, when the alert connection is absent or invalid: the questions then stay on the doctor's page and no event is claimed. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  String effect=": a pharmacist's question stays on the doctor's orders page, but no M37 message is sent.";
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))
    return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),Set.of(AGGREGATE),
     new PharmacyQuestionRelay(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock)),clock);
   warnings.add(PREFIX+"* is not configured"+effect);
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid"+effect);}
  return null;
 }

 /** The M37 request for one event. An unknown event type fails, so it is never marked delivered. */
 static Map<String,Object> request(Event e){
  if(!ASKED.equals(e.eventType()))throw new IllegalStateException("unmapped medication question event");
  var p=ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8)));
  boolean urgent="true".equals(p.get("urgent"));
  return Map.of("commandId",e.eventId().toString(),"recipientRef",UUID.fromString(String.valueOf(p.get("recipientId"))).toString(),
   "title",urgent?"Urgent: question from the pharmacist on your prescription / Urgent : question du pharmacien sur votre ordonnance":"Question from the pharmacist on your prescription / Question du pharmacien sur votre ordonnance",
   "body","Open your orders to read it and answer. / Ouvrez vos prescriptions pour la lire et répondre.","severity",urgent?"HIGH":"MEDIUM","locale","en","link",PAGE);
 }
 /** Sends one question to M37. An outage leaves the event waiting; an answer that does not match what was sent is an error, tried again up to the attempt limit. */
 @Override public void publish(Event e) throws Exception {
  var body=request(e);
  ServiceReader.Reply reply;
  try{reply=writer.post(new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of()),PATH,body);}
  catch(SafetyRefused r){throw new ClinicalOutboxDispatcher.Unavailable("M37_UNAVAILABLE");}
  var answer=ContentJson.object(reply.body());
  // M37 answers this only for the same command whose message has since moved on.
  if(reply.status()==409&&"idempotency_result_superseded".equals(answer.get("error")))return;
  if(reply.status()!=201||!"M37".equals(answer.get("module"))||!"MESSAGE".equals(answer.get("recordType"))||!e.facilityId().toString().equals(answer.get("facility"))){
   LOG.log(System.Logger.Level.ERROR,"M08 pharmacist question not taken by M37 (event "+e.eventId()+", attempt "+e.attempt()+"); dead-lettered after 10 attempts");
   throw new IllegalStateException("M37 refused the message");
  }
 }
}
