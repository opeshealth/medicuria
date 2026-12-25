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
 * Hands the pharmacist's question on a prescription (event medication.question.asked), the news that a new allergy stopped a prescription (event
 * medication.order.allergy_stopped) and the news that the pharmacy did not take one (event medication.order.pharmacy_refused), to M37 as one message to the prescriber, over the connection of the
 * clinical alerts (MEDICURIA_M06_ALERTS_*, permission m37:create), so no new account is needed. The message carries a fixed bilingual title and sentence:
 * no patient, no medicine and not the question itself (only the news "not supplied" names the medicine, so the doctor knows which one); the doctor reads and answers it on the orders page, where the permissions apply. The outbox event id
 * is the M37 command id, so a retry after a lost answer finds the same message. While M37 is away the event stays pending and is tried again.
 */
public final class PharmacyQuestionRelay implements ClinicalOutboxDispatcher.Sink {
 public static final String PREFIX="MEDICURIA_M06_ALERTS_";
 static final String AGGREGATE="medication_question",ASKED="medication.question.asked",ALLERGY="medication.order.allergy_stopped",REFUSED="medication.order.pharmacy_refused",ORDER_PAGE="/workforce/prescriptions/orders/",PATH="/api/v1/operations/connectors/M37/compose",PAGE="/workforce/prescriptions/medication-worklist",REASSESS_PAGE="/workforce/prescriptions/medication-reassessment-queue";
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
  boolean allergy=ALLERGY.equals(e.eventType()),refused=REFUSED.equals(e.eventType());
  if(!allergy&&!refused&&!ASKED.equals(e.eventType()))throw new IllegalStateException("unmapped medication question event");
  var p=ContentJson.object(ContentJson.parse(e.payload().getBytes(StandardCharsets.UTF_8)));
  if(allergy)return Map.of("commandId",e.eventId().toString(),"recipientRef",UUID.fromString(String.valueOf(p.get("recipientId"))).toString(),
   "title","New allergy: your prescription waits for you / Nouvelle allergie : votre ordonnance vous attend",
   "body","The medicine is not given until you have checked it. Open the prescriptions to reassess. / Le médicament n’est pas donné tant que vous ne l’avez pas vérifié. Ouvrez les ordonnances à réévaluer.","severity","HIGH","locale","en","link",REASSESS_PAGE);
  // The message opens the prescription itself; the page checks whether the reader may see that patient.
  if(refused&&p.get("notSupplied")!=null)return Map.of("commandId",e.eventId().toString(),"recipientRef",UUID.fromString(String.valueOf(p.get("recipientId"))).toString(),
   "title","The pharmacy did not supply your prescription / La pharmacie n’a pas remis votre ordonnance",
   "body",notSupplied(String.valueOf(p.get("notSupplied")),String.valueOf(p.get("reason"))),"severity","HIGH","locale","en","link",ORDER_PAGE+UUID.fromString(String.valueOf(p.get("orderId"))));
  if(refused)return Map.of("commandId",e.eventId().toString(),"recipientRef",UUID.fromString(String.valueOf(p.get("recipientId"))).toString(),
   "title","The pharmacy did not take your prescription / La pharmacie n’a pas pris votre ordonnance",
   "body",refusal(String.valueOf(p.get("reason"))),"severity","HIGH","locale","en","link",ORDER_PAGE+UUID.fromString(String.valueOf(p.get("orderId"))));
  boolean urgent="true".equals(p.get("urgent"));
  return Map.of("commandId",e.eventId().toString(),"recipientRef",UUID.fromString(String.valueOf(p.get("recipientId"))).toString(),
   "title",urgent?"Urgent: question from the pharmacist on your prescription / Urgent : question du pharmacien sur votre ordonnance":"Question from the pharmacist on your prescription / Question du pharmacien sur votre ordonnance",
   "body","Open your orders to read it and answer. / Ouvrez vos prescriptions pour la lire et répondre.","severity",urgent?"HIGH":"MEDIUM","locale","en","link",PAGE);
 }
 /** Why the pharmacy did not take it, in plain words. A signed prescription is never changed (MedicationJdbc.revise), so the doctor is told to stop it and prescribe again. The same reasons are worded for the pharmacy and the administrator in apps/web/lib/service-links.mjs. */
 static String refusal(String reason){
  return switch(reason){
   case "QUANTITY_NOT_REPRESENTABLE","INVALID_QUANTITY"->"The quantity to give cannot be used. Stop this prescription, then prescribe the medicine again with another quantity. / La quantité à remettre n’est pas utilisable. Arrêtez cette ordonnance, puis prescrivez de nouveau le médicament avec une autre quantité.";
   case "NO_DISPENSE_QUANTITY"->"The quantity to give is missing. Stop this prescription, then prescribe the medicine again with the quantity. / La quantité à remettre manque. Arrêtez cette ordonnance, puis prescrivez de nouveau le médicament avec la quantité.";
   case "UNIT_SYSTEM_REQUIRED","UNIT_MISMATCH"->"The unit to give is missing or not known. Stop this prescription, then prescribe the medicine again and choose the unit. / L’unité à remettre manque ou n’est pas connue. Arrêtez cette ordonnance, puis prescrivez de nouveau le médicament en choisissant l’unité.";
   case "INVALID_CODE"->"The pharmacy does not know this medicine. Call the pharmacy, or stop this prescription and prescribe another medicine. / La pharmacie ne connaît pas ce médicament. Appelez la pharmacie, ou arrêtez cette ordonnance et prescrivez un autre médicament.";
   default->"The pharmacy could not read it, so the medicine is not prepared. Open the prescription and call the pharmacy. / La pharmacie n’a pas pu la lire : le médicament n’est pas préparé. Ouvrez l’ordonnance et appelez la pharmacie.";
  };
 }
 /**
  * Which medicine the patient did not get from the pharmacy, or not all of it, and why. The words of the reasons are those of apps/web/lib/pharmacy/not-supplied.ts;
  * a reason the hospital added itself is read on the prescription, never shown as a code.
  */
 static String notSupplied(String medicine,String reason){
  String[] why=switch(reason){
   case "BOUGHT_OUTSIDE"->new String[]{"Reason: bought outside.","Motif : acheté dehors."};
   case "NO_MONEY"->new String[]{"Reason: no money.","Motif : pas d’argent."};
   case "PATIENT_REFUSED"->new String[]{"Reason: the patient refused.","Motif : le patient a refusé."};
   case "OUT_OF_STOCK"->new String[]{"Reason: out of stock.","Motif : rupture de stock."};
   case "NOT_COLLECTED"->new String[]{"Reason: never collected.","Motif : jamais retiré."};
   default->new String[]{"Open the prescription to read the reason.","Ouvrez l’ordonnance pour lire le motif."};
  };
  return medicine+": not supplied, or not in full. "+why[0]+" / "+medicine+" : non remis, ou pas en totalité. "+why[1];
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
   LOG.log(System.Logger.Level.ERROR,"M08 message to the prescriber not taken by M37 (event "+e.eventId()+", attempt "+e.attempt()+"); dead-lettered after 10 attempts");
   throw new IllegalStateException("M37 refused the message");
  }
 }
}
