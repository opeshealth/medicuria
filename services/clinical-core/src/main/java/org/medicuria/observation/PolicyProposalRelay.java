package org.medicuria.observation;

import java.sql.Connection;
import java.sql.SQLException;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxDispatcher.Event;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.safety.*;
import org.medicuria.security.TrustedAccessContext;

/**
 * Tells the person who approves the hospital's limits that a proposal waits: a proposal has no effect until somebody decides it.
 * One internal M37 message for each proposal, to the role CRITICAL_LIMIT_REVIEWER; which jobs answer that role is the hospital's setting (medical
 * director by default). The words carry no measurement and no value: those are read, and decided, on the page itself. The outbox event id is the M37
 * command id, so a retry after a lost answer finds the same message.
 */
public final class PolicyProposalRelay implements ClinicalOutboxDispatcher.Sink {
 /** The existing alert connection to M37 (the one the imaging, triage and incident alerts use). */
 public static final String PREFIX="MEDICURIA_M06_ALERTS_";
 static final String AGGREGATE="observation_policy",EVENT="observation_policy.proposed",PATH="/api/v1/operations/connectors/M37/compose",PAGE="/workforce/observations/observation-verification";
 static final Set<String> PERMISSIONS=Set.of("m37:create");
 private static final UUID SENDER=UUID.fromString("00000000-0000-4000-8000-0000000006a3");
 private static final System.Logger LOG=System.getLogger(PolicyProposalRelay.class.getName());
 /** Whether the proposal still waits. Proposals decided before the message goes out need no message. */
 @FunctionalInterface interface Waiting { boolean waits(TrustedAccessContext actor,UUID policyId) throws SQLException; }
 @FunctionalInterface public interface ScopedConnections { Connection open(TrustedAccessContext actor) throws SQLException; }
 private final ServiceReader writer;private final Waiting waiting;
 PolicyProposalRelay(ServiceReader writer,Waiting waiting){this.writer=Objects.requireNonNull(writer);this.waiting=Objects.requireNonNull(waiting);}

 /** Null, with a warning, when the alert connection is absent or invalid: the events then stay pending and are sent once it is configured. */
 public static ClinicalOutboxRunner configured(Map<String,String> env,ClinicalOutboxDispatcher.Connections dispatcher,ScopedConnections connections,UUID cell,UUID tenant,Clock clock,List<String> warnings){
  String effect=": a proposed limit waits on the Alert rules page, but the person who decides it gets no message.";
  try{
   if(env.keySet().stream().anyMatch(k->k.startsWith(PREFIX)))
    return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,Duration.ofSeconds(5),Duration.ofMinutes(2)),Set.of(AGGREGATE),null,
     new PolicyProposalRelay(new ServiceReader.Https(env,PREFIX,PERMISSIONS,cell,tenant,clock),(a,id)->proposed(connections,a,id)),clock,null,()->{},Set.of(EVENT));
   warnings.add(PREFIX+"* is not configured"+effect);
  }catch(IllegalArgumentException e){warnings.add(PREFIX+"* is invalid"+effect);}
  return null;
 }
 private static boolean proposed(ScopedConnections connections,TrustedAccessContext a,UUID id) throws SQLException {
  try(Connection c=connections.open(a)){
   try{return SafetySql.one(c,"SELECT 1 FROM observation_policy_versions WHERE tenant_id=? AND facility_id=? AND policy_id=? AND status='PROPOSED'",r->1,a.tenantId(),a.facilityId(),id).isPresent();}
   finally{c.rollback();}
  }
 }
 static Map<String,Object> message(UUID event){
  return Map.of("commandId",event.toString(),"recipientRef","role:CRITICAL_LIMIT_REVIEWER","link",PAGE,
   "title","A proposed alert limit waits for your decision / Un seuil d’alerte proposé attend votre décision",
   "body","Open the page, then Alert rules, to read the proposal and approve or refuse it. / Ouvrez la page, puis Règles d’alerte, pour lire la proposition et l’approuver ou la refuser.","severity","MEDIUM","locale","en");
 }
 /** An unknown event fails, so it is never marked delivered. */
 @Override public void publish(Event e) throws Exception {
  if(!EVENT.equals(e.eventType()))throw new ClinicalOutboxDispatcher.Unavailable("POLICY_PROPOSAL_UNMAPPED_EVENT");
  var sender=new TrustedAccessContext(e.tenantId(),e.facilityId(),SENDER,Set.of(),Set.of());
  try{
   if(!waiting.waits(sender,e.aggregateId()))return;
   var reply=writer.post(sender,PATH,message(e.eventId()));
   var answer=ContentJson.object(reply.body());
   // 409: M37 already holds the message of this command. Only this event uses the command id.
   if(reply.status()==409&&answer.get("error") instanceof String held&&Set.of("idempotency_result_superseded","idempotency_collision").contains(held))return;
   if(reply.status()==201&&"M37".equals(answer.get("module"))&&"MESSAGE".equals(answer.get("recordType"))&&e.facilityId().toString().equals(answer.get("facility")))return;
   throw new IllegalStateException("M37 answer");
  }catch(RuntimeException|SQLException x){
   LOG.log(System.Logger.Level.ERROR,"Proposed limit not handed to M37 (event "+e.eventId()+", attempt "+e.attempt()+"); it is tried again");
   throw new ClinicalOutboxDispatcher.Unavailable("POLICY_PROPOSAL_NOT_DELIVERED");
  }
 }
}
