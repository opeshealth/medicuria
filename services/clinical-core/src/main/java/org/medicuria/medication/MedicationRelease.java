package org.medicuria.medication;

import java.math.BigDecimal;
import java.sql.*;
import java.time.Instant;
import java.util.*;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.api.PatientBedReads;
import org.medicuria.medication.MedicationModel.Quantity;
import org.medicuria.medication.MedicationPorts.RulePackage;
import org.medicuria.medication.api.AcceptedUnknownInputs;
import org.medicuria.registration.api.DeathMarks;
import org.medicuria.safety.*;
import org.medicuria.safety.PatientSafetyState.Snapshot;
import org.medicuria.security.TrustedAccessContext;

/**
 * The one-use release ticket (architecture 22.2). Contract: docs/architecture/contracts/M08_RELEASE_TICKET_CONTRACT_2026-11-09.md. [GATED BUILD - DO NOT ENABLE until Issue #71 sign-off]
 * M08 owns eligibility and the decision; M13 owns stock and handover. No external call runs in these transactions. Consume is the serialization point: its decision commits even when it is a denial.
 * The decision table's primary key makes "one use" true in the database. Hazards: H02, H03. Test: R02.
 */
public final class MedicationRelease extends MedicationSupport {
 private final MedicationPorts.PatientStatePort states;
 public MedicationRelease(BedOccupancyJdbc.Connections connections,ModuleGate gate){this(connections,gate,MedicationPorts.NO_PATIENT_STATE);}
 public MedicationRelease(BedOccupancyJdbc.Connections connections,ModuleGate gate,MedicationPorts.PatientStatePort states){super(connections,gate);this.states=Objects.requireNonNull(states);}

 private record Ticket(UUID ticketId,UUID dispenseId,UUID orderId,int orderVersion,UUID patientId,long safetyRevision,int ruleVersion,String ruleHash,String digest,Quantity quantity,Instant issuedAt,Instant expiresAt){}
 private static final String TICKET="SELECT ticket_id,dispense_id,order_id,order_version,patient_id,safety_revision,rule_package_version,rule_package_hash,reservation_digest,quantity_value,quantity_unit_system,quantity_unit_code,issued_at,expires_at FROM medication_release_tickets WHERE tenant_id=? AND ";
 private static Ticket ticket(ResultSet r) throws SQLException {
  return new Ticket(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getInt(4),r.getObject(5,UUID.class),r.getLong(6),r.getInt(7),r.getString(8),r.getString(9),new Quantity(r.getBigDecimal(10),r.getString(11),r.getString(12)),r.getTimestamp(13).toInstant(),r.getTimestamp(14).toInstant());
 }
 private static Map<String,Object> ticketJson(Ticket t){
  return map("ticketId",t.ticketId().toString(),"dispenseId",t.dispenseId().toString(),"orderId",t.orderId().toString(),"orderVersion",(long)t.orderVersion(),"patientId",t.patientId().toString(),"safetyRevision",t.safetyRevision(),
   "rulePackageVersion",(long)t.ruleVersion(),"rulePackageHash",t.ruleHash(),"reservationDigest",t.digest(),"quantity",t.quantity().json(),"issuedAt",t.issuedAt().toString(),"expiresAt",t.expiresAt().toString(),"status","ISSUED");
 }
 private static void digest(String d){if(d==null||!MedicationModel.DIGEST.matcher(d).matches())throw new SafetyRefused("invalid_request");}
 private Ticket find(TrustedAccessContext a,UUID ticket){
  return tx(c->SafetySql.one(c,TICKET+"ticket_id=?",MedicationRelease::ticket,a.tenantId(),ticket).orElseThrow(()->new SafetyRefused("not_found")));
 }
 @SuppressWarnings("unchecked")
 private static Snapshot snapshot(Connection c,TrustedAccessContext a,UUID patient,RulePackage rules,Instant now){
  return PatientSafetyState.lockAndRead(c,a,patient,(List<String>)rules.payload().get("requiredInputIds"),now);
 }

 /**
  * The pharmacist asked the prescriber a question (M13 keeps the question): one notice for the prescriber leaves through the outbox. The command id is the
  * question's own id, so sending it again never makes a second notice. Urgent when the prescription is.
  */
 public Map<String,Object> questionAsked(TrustedAccessContext a,UUID question,UUID order){
  String auth=gate.authorizationRef();Objects.requireNonNull(question);need(a,"medication:release:request");
  UUID patient=patientOf(a,order);
  String hash=MedicationModel.fingerprint(order,question);
  return guarded(a,patient,"medication.question.asked",question,auth,"medication:release:request",c->{
   PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,question,"medication.question.asked",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!h.patientId().equals(patient))throw new SafetyRefused("not_found");
   boolean urgent=SafetySql.one(c,"SELECT priority<>'routine' FROM medication_order_versions WHERE tenant_id=? AND order_id=? AND version=?",r->r.getBoolean(1),a.tenantId(),order,h.version()).orElse(false);
   event(c,a,PharmacyQuestionRelay.AGGREGATE,question,1,PharmacyQuestionRelay.ASKED,question,map("questionId",question.toString(),"orderId",order.toString(),"recipientId",h.prescriberId().toString(),"urgent",String.valueOf(urgent)));
   return finish(c,a,question,"medication.question.asked",hash,auth,patient,map("questionId",question.toString(),"orderId",order.toString()));
  });
 }

 /** The right of the pharmacy's order relay to say that the pharmacy refused a prescription. It reads nothing; no person holds it. */
 public static final String REFUSAL_FEED="pharmacy.refusal.feed";
 /**
  * The pharmacy did not take a version of a prescription: its prescriber gets one message with the reason and a link to that prescription. The command
  * id stands for that one refusal, so sending it again never makes a second message. When the doctor has written a newer version since, nobody is told:
  * the pharmacy judges that one by itself. The caller is a service and has no patient list, so the patient scope of a person does not apply here.
  */
 public Map<String,Object> pharmacyRefused(TrustedAccessContext a,UUID command,UUID order,int version,String reason){return pharmacyNotice(a,command,order,version,reason,false);}
 /** The pharmacist recorded "Not supplied": the prescriber gets one message with the medicine and the reason, under the same rules. A hospital may add its own reasons. */
 public Map<String,Object> notSupplied(TrustedAccessContext a,UUID command,UUID order,int version,String reason){return pharmacyNotice(a,command,order,version,reason,true);}
 private Map<String,Object> pharmacyNotice(TrustedAccessContext a,UUID command,UUID order,int version,String reason,boolean notSupplied){
  String op="medication.order.pharmacy_refused",auth=gate.authorizationRef();Objects.requireNonNull(command);
  try{
   need(a,REFUSAL_FEED);
   if(version<1||!reason.matches(notSupplied?"[A-Z0-9_.-]{1,40}":"[A-Z][A-Z0-9_]{1,63}"))throw new SafetyRefused("invalid_request");
   String hash=notSupplied?MedicationModel.fingerprint(order,version,reason,"NOT_SUPPLIED"):MedicationModel.fingerprint(order,version,reason);
   return tx(c->{
    var prior=replay(c,a,command,op,hash);if(prior.isPresent())return prior.get();
    OrderHead h=SafetySql.one(c,HEAD,MedicationSupport::head,a.tenantId(),order).orElseThrow(()->new SafetyRefused("not_found"));
    if(version>h.version())throw new SafetyRefused("not_found");
    boolean told=version==h.version();
    if(told){
     Map<String,Object> news=map("orderId",order.toString(),"recipientId",h.prescriberId().toString(),"reason",reason);
     if(notSupplied)news.put("notSupplied",SafetySql.one(c,"SELECT medication_display FROM medication_order_versions WHERE tenant_id=? AND order_id=? AND version=?",r->r.getString(1),a.tenantId(),order,version).orElseThrow(()->new SafetyRefused("not_found")));
     event(c,a,PharmacyQuestionRelay.AGGREGATE,command,1,PharmacyQuestionRelay.REFUSED,command,news);
    }
    return finish(c,a,command,op,hash,auth,h.patientId(),map("orderId",order.toString(),"orderVersion",version,"told",told));
   });
  }catch(SafetyRefused r){SafetyAudit.recordRefusal(connections,a,null,MedicationModel.MODULE,op,command,auth,r.code());throw r;}
 }

 /** 22.2 step 3. */
 public Map<String,Object> issue(TrustedAccessContext a,UUID command,UUID order,UUID dispense,int orderVersion,UUID patient,String reservationDigest,Quantity proposed,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:release:request");
  digest(reservationDigest);
  if(dispense==null||patient==null||proposed==null)throw new SafetyRefused("invalid_request");
  String hash=MedicationModel.fingerprint(order,dispense,orderVersion,patient,reservationDigest,proposed);
  return guarded(a,patient,"medication.release.issue",command,auth,"medication:release:request",c->{
   PatientSafetyState.lock(c,a,patient);
   var prior=replay(c,a,command,"medication.release.issue",hash);if(prior.isPresent())return prior.get();
   OrderHead h=lockOrder(c,a,order);
   if(!h.patientId().equals(patient))throw new SafetyRefused("not_found");
   if(DeathMarks.deceased(c,a.tenantId(),patient))throw new SafetyRefused(DeathMarks.REFUSAL);   // nothing is released for a patient who died
   if(!"AUTHORIZED".equals(h.status()))throw new SafetyRefused("order_not_active");
   if(h.version()!=orderVersion)throw new SafetyRefused("order_version_changed");
   RulePackage rules=MedicationConfig.activeRules(c,a.tenantId()).orElseThrow(()->new SafetyRefused("rule_package_unconfigured"));
   long ttl=MedicationConfig.ticketTtlSeconds(c,a.tenantId()).orElseThrow(()->new SafetyRefused("release_policy_unconfigured"));
   Snapshot s=snapshot(c,a,patient,rules,now);
   if(!s.complete()&&!AcceptedUnknownInputs.covers(c,a.tenantId(),order,s.missingInputIds(),s.staleInputIds()))throw new SafetyRefused("safety_inputs_incomplete");
   if(PatientSafetyState.orderReviewRequired(h.assessedPost(),s.safetyRevision()))throw new SafetyRefused("order_review_required");
   if(SafetySql.one(c,"SELECT 1 FROM medication_release_tickets WHERE tenant_id=? AND facility_id=? AND dispense_id=?",r->1,a.tenantId(),a.facilityId(),dispense).isPresent())throw new SafetyRefused("dispense_already_ticketed");
   var limit=SafetySql.one(c,"SELECT dispense_quantity_value,dispense_unit_system,dispense_unit_code FROM medication_order_versions WHERE tenant_id=? AND order_id=? AND version=?",r->{BigDecimal v=r.getBigDecimal(1);return v==null?null:new Quantity(v,r.getString(2),r.getString(3));},a.tenantId(),order,h.version()).orElse(null);
   if(limit==null)throw new SafetyRefused("invalid_quantity");
   if(!limit.sameUnit(proposed))throw new SafetyRefused("unit_mismatch");
   // Partial dispensing (22.2): consumed tickets and live undecided ones count; expired or denied ones released their share. So did a stopped release that the
   // pharmacy settled as "not handed over", and a medicine handed to the wrong person (V1248): otherwise the medicine could never be released again.
   BigDecimal used=SafetySql.one(c,"SELECT COALESCE(sum(k.quantity_value),0) FROM medication_release_tickets k LEFT JOIN medication_release_decisions d ON d.tenant_id=k.tenant_id AND d.ticket_id=k.ticket_id WHERE k.tenant_id=? AND k.order_id=? AND ((d.decision='AUTHORIZED_FOR_HANDOVER' AND NOT EXISTS(SELECT 1 FROM medication_release_stops x WHERE x.tenant_id=k.tenant_id AND x.ticket_id=k.ticket_id AND (x.resolution='GIVEN_IN_ERROR' OR x.resolution='HANDOVER_DID_NOT_OCCUR' AND NOT EXISTS(SELECT 1 FROM medication_release_handovers y WHERE y.tenant_id=k.tenant_id AND y.ticket_id=k.ticket_id)))) OR (d.decision IS NULL AND k.expires_at>?))",r->r.getBigDecimal(1),a.tenantId(),order,now).orElse(BigDecimal.ZERO);
   if(used.add(proposed.value()).compareTo(limit.value())>0)throw new SafetyRefused("release_quantity_exceeded");
   // Pharmacy verification of drug-drug interactions on this exact order version (MedicationInteractions): "not configured" must have been acknowledged, a finding reviewed.
   MedicationInteractions.requireReviewed(c,a,patient,order,h.version());
   UUID id=UUID.randomUUID();Instant expires=now.plusSeconds(ttl);
   SafetySql.exec(c,"INSERT INTO medication_release_tickets (tenant_id,facility_id,ticket_id,dispense_id,order_id,order_version,patient_id,safety_revision,rule_package_version,rule_package_hash,reservation_digest,quantity_value,quantity_unit_system,quantity_unit_code,issued_by,issued_at,expires_at,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),id,dispense,order,h.version(),patient,s.safetyRevision(),rules.version(),rules.hash(),reservationDigest,proposed.value(),proposed.unitSystem(),proposed.unitCode(),a.actorId(),now,expires,auth);
   Ticket t=new Ticket(id,dispense,order,h.version(),patient,s.safetyRevision(),rules.version(),rules.hash(),reservationDigest,proposed,now,expires);
   event(c,a,"medication_release",id,1,"medication.release.ticket_issued",command,map("ticketId",id.toString(),"dispenseId",dispense.toString(),"orderId",order.toString(),"orderVersion",(long)h.version(),"patientId",patient.toString(),"safetyRevision",s.safetyRevision(),"expiresAt",expires.toString()));
   return finish(c,a,command,"medication.release.issue",hash,auth,patient,ticketJson(t));
  });
 }

 /**
  * True when this very order was assessed again, and cleared, at the patient's present safety revision, and the pharmacist's interaction review still covers every
  * finding there is now (a medicine added since the ticket may interact with this one, and the re-check of the rules does not look at that).
  */
 private static boolean clearedSince(Connection c,TrustedAccessContext a,Ticket t,OrderHead h,long revision) throws SQLException {
  if(PatientSafetyState.orderReviewRequired(h.assessedPost(),revision))return false;
  return interactionsReviewed(c,a,t.patientId(),t.orderId(),h.version());
 }
 private static boolean interactionsReviewed(Connection c,TrustedAccessContext a,UUID patient,UUID order,int version) throws SQLException {
  try{MedicationInteractions.requireReviewed(c,a,patient,order,version);return true;}catch(SafetyRefused notReviewed){return false;}
 }
 /**
  * The order was checked again and passed, in this transaction: the stops that only came from changed safety data end, and the pharmacy is told (V1516). Not the
  * stop of a doctor, not after a hand-over, not one that people settled, and not while the pharmacist still has a new interaction to review.
  */
 static void liftStops(Connection c,TrustedAccessContext a,OrderHead h,UUID patient,UUID order,UUID command,Instant now) throws SQLException {
  if(!"AUTHORIZED".equals(h.status())||DeathMarks.deceased(c,a.tenantId(),patient)||!interactionsReviewed(c,a,patient,order,h.version()))return;
  record Lifted(UUID ticket,UUID dispense,int count){}
  var stops=SafetySql.query(c,"SELECT s.ticket_id,k.dispense_id,s.lift_count FROM medication_release_stops s JOIN medication_release_tickets k ON k.tenant_id=s.tenant_id AND k.ticket_id=s.ticket_id "
    +"WHERE s.tenant_id=? AND s.facility_id=? AND s.order_id=? AND k.order_version=? AND s.reason_code='SAFETY_REVISION_ADVANCED' AND s.resolution IS NULL AND s.lifted_at IS NULL "
    +"AND NOT EXISTS(SELECT 1 FROM medication_release_handovers h WHERE h.tenant_id=s.tenant_id AND h.ticket_id=s.ticket_id)",
   r->new Lifted(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getInt(3)),a.tenantId(),a.facilityId(),order,h.version());
  for(Lifted s:stops){
   SafetySql.exec(c,"UPDATE medication_release_stops SET lifted_at=? WHERE tenant_id=? AND ticket_id=?",now,a.tenantId(),s.ticket());
   // The type is the one the pharmacy already reads; "lifted" and the number of the stop it ends tell the two apart.
   event(c,a,"medication_release",s.ticket(),4+2*s.count(),"medication.release.stop_requested",command,map("ticketId",s.ticket().toString(),"dispenseId",s.dispense().toString(),"orderId",order.toString(),"reasonCode","SAFETY_RECHECK_PASSED","lifted",true,"stopNumber",(long)s.count()+1));
  }
 }

 /**
  * 22.2 step 4, the serialization point. A denial is a durable decision, so it commits.
  * When the safety data moved on after the ticket, the ticket still counts if the order was cleared at the present revision (clearedSince). The decision then keeps
  * the ticket's revision, which the pharmacy compares, and cleared_revision says at which one it was cleared; the database checks both (V1230).
  */
 public Map<String,Object> consume(TrustedAccessContext a,UUID command,UUID ticketId,UUID dispense,int orderVersion,String reservationDigest,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:release:consume");
  digest(reservationDigest);
  String hash=MedicationModel.fingerprint(ticketId,dispense,orderVersion,reservationDigest);
  Ticket t=find(a,ticketId);
  return guarded(a,t.patientId(),"medication.release.consume",command,auth,"medication:release:consume",c->{
   PatientSafetyState.lock(c,a,t.patientId());
   var prior=replay(c,a,command,"medication.release.consume",hash);if(prior.isPresent())return prior.get();
   if(!t.dispenseId().equals(dispense)||t.orderVersion()!=orderVersion||!t.digest().equals(reservationDigest))throw new SafetyRefused("ticket_binding_mismatch");
   if(SafetySql.one(c,"SELECT 1 FROM medication_release_decisions WHERE tenant_id=? AND ticket_id=?",r->1,a.tenantId(),ticketId).isPresent())throw new SafetyRefused("ticket_already_decided");
   OrderHead h=lockOrder(c,a,t.orderId());
   var rules=MedicationConfig.activeRules(c,a.tenantId());
   String denial=null;long revision=t.safetyRevision();Long cleared=null;
   if(DeathMarks.deceased(c,a.tenantId(),t.patientId()))denial=DeathMarks.REFUSAL;
   else if(!now.isBefore(t.expiresAt()))denial="ticket_expired";
   else if(!Set.of("AUTHORIZED").contains(h.status()))denial="order_not_active";
   else if(h.version()!=t.orderVersion())denial="order_version_changed";
   else if(rules.isEmpty()||rules.get().version()!=t.ruleVersion()||!rules.get().hash().equals(t.ruleHash()))denial="rule_package_changed";
   else{
    Snapshot s=snapshot(c,a,t.patientId(),rules.get(),now);
    revision=s.safetyRevision();
    if(revision!=t.safetyRevision()){
     if(clearedSince(c,a,t,h,revision))cleared=revision;else denial="safety_revision_changed";
    }
    if(denial==null&&!s.complete()&&!AcceptedUnknownInputs.covers(c,a.tenantId(),t.orderId(),s.missingInputIds(),s.staleInputIds()))denial="safety_inputs_incomplete";
    if(cleared!=null){if(denial==null)revision=t.safetyRevision();else cleared=null;}
   }
   String decision=denial==null?"AUTHORIZED_FOR_HANDOVER":"DENIED";UUID decisionId=UUID.randomUUID();
   SafetySql.exec(c,"INSERT INTO medication_release_decisions (tenant_id,facility_id,ticket_id,decision_id,decision,denial_code,safety_revision,cleared_revision,decided_by,decided_at,command_id,authorization_ref) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",a.tenantId(),a.facilityId(),ticketId,decisionId,decision,denial,revision,cleared,a.actorId(),now,command,auth);
   event(c,a,"medication_release",ticketId,2,"medication.release.decision_recorded",command,map("ticketId",ticketId.toString(),"dispenseId",dispense.toString(),"orderId",t.orderId().toString(),"decision",decision,"denialCode",denial,"safetyRevision",revision));
   return finish(c,a,command,"medication.release.consume",hash,auth,t.patientId(),map("decisionId",decisionId.toString(),"ticketId",ticketId.toString(),"dispenseId",dispense.toString(),"decision",decision,"denialCode",denial,"safetyRevision",revision,"decidedAt",now.toString()));
  });
 }

 /** The medicine the pharmacy gave instead of the prescribed one, with the dose of that medicine. Sent only when they differ (V1515). */
 public record ProductGiven(String medicationDisplay,BigDecimal doseValue,String doseUnitCode){
  public ProductGiven{
   if(medicationDisplay==null||medicationDisplay.isBlank()||medicationDisplay.length()>300||doseValue==null||doseValue.signum()<=0||doseValue.scale()>6||doseValue.precision()-doseValue.scale()>12
    ||doseUnitCode==null||doseUnitCode.isBlank()||doseUnitCode.length()>40)throw new SafetyRefused("invalid_request");
  }
 }
 /** 22.2 step 6. */
 public Map<String,Object> confirmHandover(TrustedAccessContext a,UUID command,UUID ticketId,UUID dispense,UUID handedOverBy,Instant occurredAt,Quantity quantity,Instant now){
  return confirmHandover(a,command,ticketId,dispense,handedOverBy,occurredAt,quantity,null,now);
 }
 public Map<String,Object> confirmHandover(TrustedAccessContext a,UUID command,UUID ticketId,UUID dispense,UUID handedOverBy,Instant occurredAt,Quantity quantity,ProductGiven given,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:release:confirm");
  if(handedOverBy==null||occurredAt==null||quantity==null)throw new SafetyRefused("invalid_request");
  // Without another medicine the fingerprint is the one of before, so a retry across an update still finds its first answer.
  String hash=given==null?MedicationModel.fingerprint(ticketId,dispense,handedOverBy,occurredAt,quantity)
   :MedicationModel.fingerprint(ticketId,dispense,handedOverBy,occurredAt,quantity,given.medicationDisplay(),given.doseValue().stripTrailingZeros().toPlainString(),given.doseUnitCode());
  Ticket t=find(a,ticketId);
  return guarded(a,t.patientId(),"medication.release.handover",command,auth,"medication:release:confirm",c->{
   PatientSafetyState.lock(c,a,t.patientId());
   var prior=replay(c,a,command,"medication.release.handover",hash);if(prior.isPresent())return prior.get();
   if(!t.dispenseId().equals(dispense))throw new SafetyRefused("ticket_binding_mismatch");
   if(SafetySql.one(c,"SELECT 1 FROM medication_release_decisions WHERE tenant_id=? AND ticket_id=? AND decision='AUTHORIZED_FOR_HANDOVER'",r->1,a.tenantId(),ticketId).isEmpty())throw new SafetyRefused("no_authorized_decision");
   if(!t.quantity().sameUnit(quantity))throw new SafetyRefused("unit_mismatch");
   if(quantity.value().compareTo(t.quantity().value())>0)throw new SafetyRefused("quantity_exceeds_ticket");
   if(SafetySql.one(c,"SELECT 1 FROM medication_release_handovers WHERE tenant_id=? AND ticket_id=?",r->1,a.tenantId(),ticketId).isPresent())throw new SafetyRefused("conflict");
   boolean stopped=SafetySql.one(c,"SELECT 1 FROM medication_release_stops WHERE tenant_id=? AND ticket_id=?",r->1,a.tenantId(),ticketId).isPresent();
   SafetySql.exec(c,"INSERT INTO medication_release_handovers (tenant_id,facility_id,ticket_id,handed_over_by,occurred_at,quantity_value,quantity_unit_system,quantity_unit_code,recorded_by,recorded_at,command_id,authorization_ref,given_display,given_dose_value,given_dose_unit_code) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),ticketId,handedOverBy,occurredAt,quantity.value(),quantity.unitSystem(),quantity.unitCode(),a.actorId(),now,command,auth,
    given==null?null:given.medicationDisplay().strip(),given==null?null:given.doseValue(),given==null?null:given.doseUnitCode());
   event(c,a,"medication_release",ticketId,stopped?4:3,"medication.release.handover_confirmed",command,map("ticketId",ticketId.toString(),"dispenseId",dispense.toString(),"orderId",t.orderId().toString()));
   return finish(c,a,command,"medication.release.handover",hash,auth,t.patientId(),map("ticketId",ticketId.toString(),"dispenseId",dispense.toString(),"status","HANDOVER_CONFIRMED"));
  });
 }

 /**
  * Closes the handover-may-have-occurred state. The pharmacy also says it without a stop: a released medicine that was never collected
  * (HANDOVER_DID_NOT_OCCUR) and one that reached the wrong person (GIVEN_IN_ERROR). Then the settled row is written here, and the quantity is free again.
  */
 public Map<String,Object> resolveStop(TrustedAccessContext a,UUID command,UUID ticketId,UUID dispense,String outcome,UUID resolvedBy,Instant now){
  String auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:release:confirm");
  if(outcome==null||!MedicationModel.STOP_OUTCOMES.contains(outcome)||resolvedBy==null)throw new SafetyRefused("invalid_request");
  String hash=MedicationModel.fingerprint(ticketId,dispense,outcome,resolvedBy);
  Ticket t=find(a,ticketId);
  return guarded(a,t.patientId(),"medication.release.stop_resolution",command,auth,"medication:release:confirm",c->{
   PatientSafetyState.lock(c,a,t.patientId());
   var prior=replay(c,a,command,"medication.release.stop_resolution",hash);if(prior.isPresent())return prior.get();
   if(!t.dispenseId().equals(dispense))throw new SafetyRefused("ticket_binding_mismatch");
   boolean authorized=SafetySql.one(c,"SELECT 1 FROM medication_release_decisions WHERE tenant_id=? AND ticket_id=? AND decision='AUTHORIZED_FOR_HANDOVER'",r->1,a.tenantId(),ticketId).isPresent();
   boolean handed=SafetySql.one(c,"SELECT 1 FROM medication_release_handovers WHERE tenant_id=? AND ticket_id=?",r->1,a.tenantId(),ticketId).isPresent();
   boolean wrongPerson="GIVEN_IN_ERROR".equals(outcome);
   if(wrongPerson&&!handed)throw new SafetyRefused("no_open_stop");
   if(SafetySql.exec(c,"UPDATE medication_release_stops SET resolution=?,resolved_by=?,resolved_at=?,resolution_command_id=? WHERE tenant_id=? AND ticket_id=? AND resolution IS NULL",outcome,resolvedBy,now,command,a.tenantId(),ticketId)!=1){
    boolean settled=SafetySql.one(c,"SELECT 1 FROM medication_release_stops WHERE tenant_id=? AND ticket_id=?",r->1,a.tenantId(),ticketId).isPresent();
    if(settled||!authorized||!(wrongPerson||"HANDOVER_DID_NOT_OCCUR".equals(outcome)&&!handed))throw new SafetyRefused("no_open_stop");
    SafetySql.exec(c,"INSERT INTO medication_release_stops (tenant_id,facility_id,ticket_id,order_id,reason_code,requested_by,requested_at,resolution,resolved_by,resolved_at,resolution_command_id) VALUES (?,?,?,?,?,?,?,?,?,?,?)",
     a.tenantId(),a.facilityId(),ticketId,t.orderId(),wrongPerson?"GIVEN_IN_ERROR":"NOT_HANDED_OVER",resolvedBy,now,outcome,resolvedBy,now,command);
   }
   return finish(c,a,command,"medication.release.stop_resolution",hash,auth,t.patientId(),map("ticketId",ticketId.toString(),"dispenseId",dispense.toString(),"resolution",outcome));
  });
 }

 /**
  * Contract 4.6. The pharmacy put the reserved stock back before the release was decided: the ticket is decided DENIED, so its quantity no longer counts
  * against the order. A ticket already denied answers with the decision that stands. It never authorises, and an authorised ticket is refused here:
  * whether that medicine left the pharmacy is said by {@link #resolveStop}.
  */
 public Map<String,Object> releaseReservation(TrustedAccessContext a,UUID command,UUID ticketId,UUID dispense,Instant now){
  String op="medication.release.reservation_release",auth=gate.authorizationRef();Objects.requireNonNull(command);need(a,"medication:release:request");
  String hash=MedicationModel.fingerprint(ticketId,dispense);
  Ticket t=find(a,ticketId);
  return guarded(a,t.patientId(),op,command,auth,"medication:release:request",c->{
   PatientSafetyState.lock(c,a,t.patientId());   // the same first lock as consume: only one of the two decides
   var prior=replay(c,a,command,op,hash);if(prior.isPresent())return prior.get();
   if(!t.dispenseId().equals(dispense))throw new SafetyRefused("ticket_binding_mismatch");
   Map<String,Object> stands=SafetySql.one(c,"SELECT decision_id,decision,denial_code,safety_revision,decided_at FROM medication_release_decisions WHERE tenant_id=? AND ticket_id=?",
    r->decisionJson(r.getObject(1,UUID.class),t,r.getString(2),r.getString(3),r.getLong(4),r.getTimestamp(5).toInstant()),a.tenantId(),ticketId).orElse(null);
   if(stands!=null){
    if(!"DENIED".equals(stands.get("decision")))throw new SafetyRefused("ticket_already_decided");
    return finish(c,a,command,op,hash,auth,t.patientId(),stands);
   }
   UUID decisionId=UUID.randomUUID();String denial="reservation_released";
   SafetySql.exec(c,"INSERT INTO medication_release_decisions (tenant_id,facility_id,ticket_id,decision_id,decision,denial_code,safety_revision,decided_by,decided_at,command_id,authorization_ref) VALUES (?,?,?,?,'DENIED',?,?,?,?,?,?)",
    a.tenantId(),a.facilityId(),ticketId,decisionId,denial,t.safetyRevision(),a.actorId(),now,command,auth);
   event(c,a,"medication_release",ticketId,2,"medication.release.decision_recorded",command,map("ticketId",ticketId.toString(),"dispenseId",dispense.toString(),"orderId",t.orderId().toString(),"decision","DENIED","denialCode",denial,"safetyRevision",t.safetyRevision()));
   return finish(c,a,command,op,hash,auth,t.patientId(),decisionJson(decisionId,t,"DENIED",denial,t.safetyRevision(),now));
  });
 }
 /** One decision as the contract writes it (4.2). */
 private static Map<String,Object> decisionJson(UUID decisionId,Ticket t,String decision,String denial,long revision,Instant decidedAt){
  return map("decisionId",decisionId.toString(),"ticketId",t.ticketId().toString(),"dispenseId",t.dispenseId().toString(),"decision",decision,"denialCode",denial,"safetyRevision",revision,"decidedAt",decidedAt.toString());
 }

 /** The prescription as the pharmacy sees it (dose, route, frequency, duration, indication, weight, and the patient's age, sex and pregnancy as recorded). Read-only; medication:release:read. */
 public Map<String,Object> prescription(TrustedAccessContext a,UUID order){
  gate.authorizationRef();need(a,"medication:release:read");
  return tx(c->{
   var p=org.medicuria.medication.api.PharmacyPrescriptionReads.forOrder(c,a.tenantId(),a.facilityId(),order)
    .filter(x->MedicationModel.inScope(a,x.patientId())).orElseThrow(()->new SafetyRefused("not_found"));
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("orderId",p.orderId().toString());out.put("status",p.status());out.put("prescriberId",p.prescriberId().toString());
   out.put("prescribedAt",p.prescribedAt());out.put("authorizedAt",p.authorizedAt());out.put("medication",p.medication());out.put("highAlert",p.highAlert());
   out.put("dose",p.dose());out.put("route",p.route());out.put("frequency",p.frequency());out.put("asNeeded",p.asNeeded());out.put("duration",p.duration());
   out.put("quantityOrdered",p.quantityOrdered());out.put("indication",p.indication());out.put("weight",p.weight());
   out.put("patientState",states.of(c,a,p.patientId(),Instant.now()).json());
   // Admitted now, or an emergency (V1249): the pharmacy asks this when billing does not know it.
   out.put("paysLater",org.medicuria.workflowrules.ServicePayment.paysLater(c,a,p.patientId(),Instant.parse(p.prescribedAt())));
   // Who will probably receive the medicine: the ward of an admitted patient, or the outpatient; not certain is said as such.
   PatientWhereabouts.of(PatientBedReads.current(c,a.tenantId(),a.facilityId(),List.of(p.patientId())).get(p.patientId()),
    org.medicuria.workflowrules.ServicePayment.paysLater(c,a,p.patientId())).into(out);
   return out;
  });
 }

 /** 22.2 step 5: what M13 asks after a lost response. Read-only. */
 public Map<String,Object> byDispense(TrustedAccessContext a,UUID dispense){
  gate.authorizationRef();need(a,"medication:release:read");
  return tx(c->{
   Ticket t=SafetySql.one(c,TICKET+"facility_id=? AND dispense_id=?",MedicationRelease::ticket,a.tenantId(),a.facilityId(),dispense).filter(x->MedicationModel.inScope(a,x.patientId())).orElseThrow(()->new SafetyRefused("not_found"));
   Map<String,Object> out=new LinkedHashMap<>();out.put("ticket",ticketJson(t));
   out.put("decision",SafetySql.one(c,"SELECT decision_id,decision,denial_code,safety_revision,decided_at FROM medication_release_decisions WHERE tenant_id=? AND ticket_id=?",r->map("decisionId",r.getObject(1,UUID.class).toString(),"ticketId",t.ticketId().toString(),"dispenseId",t.dispenseId().toString(),"decision",r.getString(2),"denialCode",r.getString(3),"safetyRevision",r.getLong(4),"decidedAt",r.getTimestamp(5).toInstant().toString()),a.tenantId(),t.ticketId()).orElse(null));
   out.put("handover",SafetySql.one(c,"SELECT handed_over_by,occurred_at FROM medication_release_handovers WHERE tenant_id=? AND ticket_id=?",r->map("handedOverBy",r.getObject(1,UUID.class).toString(),"occurredAt",r.getTimestamp(2).toInstant().toString()),a.tenantId(),t.ticketId()).orElse(null));
   // A stop lifted by the new check (V1516) stops nothing any more.
   out.put("stop",SafetySql.one(c,"SELECT reason_code,requested_at,resolution FROM medication_release_stops WHERE tenant_id=? AND ticket_id=? AND (lifted_at IS NULL OR resolution IS NOT NULL)",r->map("reasonCode",r.getString(1),"requestedAt",r.getTimestamp(2).toInstant().toString(),"resolution",r.getString(3)),a.tenantId(),t.ticketId()).orElse(null));
   out.put("patientDeceased",DeathMarks.deceased(c,a.tenantId(),t.patientId()));   // the pharmacy asks again right before it hands over
   return out;
  });
 }
}
