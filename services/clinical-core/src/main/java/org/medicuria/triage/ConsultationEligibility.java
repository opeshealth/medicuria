package org.medicuria.triage;

import org.medicuria.workflowrules.WorkflowRule;
import org.medicuria.workflowrules.WorkflowRules;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import java.util.function.Function;
import java.util.function.Supplier;
import org.medicuria.events.ClinicalOutboxDispatcher;
import org.medicuria.events.ClinicalOutboxRunner;
import org.medicuria.facility.BedOccupancyJdbc;
import org.medicuria.facility.ScopedDbTransaction;
import org.medicuria.safety.ContentJson;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * Decides when a patient assigned to a consultation point (triage destination, QR check-in or manual add) appears in that point's queue:
 * an emergency or the highest acuity appears at once and never waits for payment; everyone else appears once the triage assessment (with
 * its vital signs) is signed and
 * M19 and the facility payment policy clear the visit. A patient who is not yet eligible is held: a row by reference (V488) and a clinical outbox
 * event, written in one transaction. The outbox relay re-checks the request until it is queued, no longer wanted, or older than the hold period
 * (a hospital setting), after which it is closed with the reason. A patient has one open request at a time: a newer request closes the older ones
 * in the transaction that stores it, and a ticket closes the requests it fulfils or replaces in the transaction that places it, so an open request
 * is always the latest wish. Every closing writes an audit row. Queueing is idempotent: one live ticket per patient.
 *
 * Sign and send ({@link TriageAuthenticatedCommandGateway.SignDestination}): the request to send is written in the transaction that records the
 * signature, so a refused or repeated signature writes nothing and a recorded one cannot lose its request.
 */
public final class ConsultationEligibility implements ClinicalOutboxDispatcher.Sink,TriageAuthenticatedCommandGateway.SignDestination {
 public static final String AGGREGATE="consultation_intent",EVENT="consultation.eligibility.held";
 public static final String AWAITING_TRIAGE="AWAITING_TRIAGE",AWAITING_VITALS="AWAITING_VITALS",AWAITING_PAYMENT="AWAITING_PAYMENT";
 public static final String EMERGENCY_BYPASS="EMERGENCY_BYPASS";
 private static final Duration RECHECK=Duration.ofSeconds(5);
 private static final UUID SENDER=UUID.nameUUIDFromBytes("medicuria.system.m03-consultation-eligibility".getBytes(StandardCharsets.UTF_8));

 /** The patient's open triage case ids, newest first. */
 @FunctionalInterface public interface OpenCases { List<UUID> of(UUID tenant,UUID facility,UUID patient); }
 /** {@code waiting} is null when the patient may be queued now. */
 record Decision(String waiting,boolean emergency,String paymentState){}

 private final Function<TrustedAccessContext,ConsultationJdbc> stores;
 private final Function<TrustedAccessContext,BedOccupancyJdbc.Connections> connections;
 private final TriagePersistencePort cases;private final OpenCases openCases;private final TriagePaymentClearance payment;
 private final TriageAcuityPolicy.Source acuity;private final Clock clock;
 private final Duration holdPeriod;

 /** With the hold period of the setting's default ({@link #holdPeriod(String)}). */
 public ConsultationEligibility(Function<TrustedAccessContext,BedOccupancyJdbc.Connections> connections,TriagePersistencePort cases,OpenCases openCases,
   TriagePaymentClearance payment,TriageAcuityPolicy.Source acuity,Clock clock){
  this(connections,cases,openCases,payment,acuity,clock,holdPeriod(null));
 }
 /** {@code holdPeriod}: how long a held request is re-checked before it is closed as expired. A hospital setting, not a constant. */
 public ConsultationEligibility(Function<TrustedAccessContext,BedOccupancyJdbc.Connections> connections,TriagePersistencePort cases,OpenCases openCases,
   TriagePaymentClearance payment,TriageAcuityPolicy.Source acuity,Clock clock,Duration holdPeriod){
  this.connections=Objects.requireNonNull(connections);this.stores=a->new ConsultationJdbc(connections.apply(a));
  this.cases=Objects.requireNonNull(cases);this.openCases=Objects.requireNonNull(openCases);this.payment=Objects.requireNonNull(payment);
  this.acuity=Objects.requireNonNull(acuity);this.clock=Objects.requireNonNull(clock);
  if(holdPeriod==null||holdPeriod.compareTo(Duration.ofHours(1))<0||holdPeriod.compareTo(Duration.ofDays(30))>0)throw new IllegalArgumentException("consultation hold period");
  this.holdPeriod=holdPeriod;
 }

 /** The hospital's own hold period (setting m03.consultation.holdExpiryHours); the installation's value while none is set or it cannot be read. */
 private Duration period(TrustedAccessContext a){
  try{
   Object hours=read(a,ArrivalOption.HOLD_EXPIRY_HOURS::in);
   return hours instanceof Integer h?Duration.ofHours(h):holdPeriod;
  }catch(RuntimeException unreadable){return holdPeriod;}
 }
 /** The setting MEDICURIA_CONSULTATION_HOLD_EXPIRY_HOURS: how long a patient who is not yet eligible stays held for a consultation point. 1 to 720, default 24. */
 public static Duration holdPeriod(String hours){
  if(hours==null||hours.isBlank())return Duration.ofHours(24);
  if(!hours.strip().matches("[0-9]{1,3}")||Integer.parseInt(hours.strip())<1||Integer.parseInt(hours.strip())>720)throw new IllegalArgumentException("MEDICURIA_CONSULTATION_HOLD_EXPIRY_HOURS must be a whole number of hours from 1 to 720");
  return Duration.ofHours(Integer.parseInt(hours.strip()));
 }

 /** The store every caller that assigns a patient uses: its {@code admit} goes through this gate. */
 public ConsultationJdbc store(TrustedAccessContext actor){
  ConsultationJdbc db=stores.apply(actor);
  return db.gated((a,e,now)->admit(db,a,e));
 }

 /** The relay that re-checks held patients; without it they stay pending. */
 public ClinicalOutboxRunner runner(ClinicalOutboxDispatcher.Connections dispatcher){
  return new ClinicalOutboxRunner(new ClinicalOutboxDispatcher(dispatcher,10,RECHECK,Duration.ofMinutes(1)),Set.of(AGGREGATE),this,clock);
 }

 /**
  * The hospital's workflow rules (V504) that decide who reaches the doctor's queue: triage.triage_before_consultation,
  * triage.signed_assessment_before_consultation and triage.payment_before_consultation. Emergencies never wait, whatever they say.
  */
 record Rules(boolean triageRequired,boolean signedRequired,boolean paymentRequired){
  static final Rules ALL=new Rules(true,true,true);
 }
 static Decision decide(boolean declaredEmergency,TriageCase c,boolean highestAcuity,Supplier<TriagePaymentClearance.Answer> clearance){
  return decide(declaredEmergency,c,highestAcuity,clearance,Rules.ALL);
 }
 /**
  * The rule itself, without any I/O: may this patient join the queue now, or what are they waiting for?
  * An emergency never waits for triage or payment.
  */
 static Decision decide(boolean declaredEmergency,TriageCase c,boolean highestAcuity,Supplier<TriagePaymentClearance.Answer> clearance,Rules rules){
  if(declaredEmergency||highestAcuity||c!=null&&TriageQueueService.emergency(c))return new Decision(null,true,EMERGENCY_BYPASS);
  if(c==null){
   // Payment is cleared per visit, and a visit is opened at triage: without a case it can only be skipped, not checked.
   if(rules.triageRequired()||rules.paymentRequired())return new Decision(AWAITING_TRIAGE,false,null);
   return new Decision(null,false,TriageQueueService.PAYMENT_NOT_REQUIRED);
  }
  // Owner flow 2026-12-09: a routine patient reaches the doctor's queue once triage is complete, i.e. the nurse has signed the assessment
  // (signing needs recorded vital signs or a documented narrative). A first reading alone no longer lists a patient who is still being triaged.
  // Both are hospital settings (V504).
  if(rules.signedRequired()&&!c.assessedSigned())return new Decision(AWAITING_VITALS,false,null);
  if(!rules.paymentRequired())return new Decision(null,false,TriageQueueService.PAYMENT_NOT_REQUIRED);
  TriagePaymentClearance.Answer answer=clearance.get();
  if(answer==null||!answer.cleared())return new Decision(AWAITING_PAYMENT,false,answer==null?null:answer.state());
  return new Decision(null,false,answer.state());
 }

 private TriageCase load(TrustedAccessContext a,UUID patient,UUID caseId){
  UUID id=caseId!=null?caseId:openCases.of(a.tenantId(),a.facilityId(),patient).stream().findFirst().orElse(null);
  if(id==null)return null;
  var scope=new TriagePersistencePort.Scope(a.tenantId(),a.facilityId(),patient,id);
  return cases.transaction(tx->tx.loadShared(scope));
 }
 private boolean highest(TrustedAccessContext a,String priority){
  if(priority==null)return false;
  return acuity.active(a).flatMap(p->p.label(priority)).map(l->l.rank()==1).orElse(false);
 }
 /** Collects what the rule needs. The hospital's three settings are read each time, and billing is asked only when it matters. */
 private Decision evaluate(TrustedAccessContext a,ConsultationJdbc.NewEntry e,TriageCase c){
  String priority=e.priorityCode()!=null?e.priorityCode():c==null?null:c.clinicianPriority();
  // The emergency answer is reached without asking M19 or the acuity store.
  boolean declared=e.emergency()||c!=null&&TriageQueueService.emergency(c);
  if(declared)return decide(true,c,false,()->null);
  var r=rules;
  var in=new Rules(WorkflowRules.enforced(r,a,WorkflowRule.TRIAGE_TRIAGE_BEFORE_CONSULTATION),
   WorkflowRules.enforced(r,a,WorkflowRule.TRIAGE_SIGNED_ASSESSMENT_BEFORE_CONSULTATION),WorkflowRules.enforced(r,a,WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION));
  return decide(false,c,highest(a,priority),()->deferred(a,e.patient(),e.pointId())?DEFERRED:clearance(a,e.patient(),e.pointId(),c.id()),in);
 }
 /**
  * The M19 clearance for this visit. When the hospital charges the consultation fee at reception (M19 setting consultation_fee_charge_point =
  * RECEPTION, owned by operations), M19 keys the visit by the identified arrival's id; M03 cannot read that setting across the module boundary,
  * so it asks for the arrival first and falls back to the triage case (charge point TRIAGE) when M19 knows no such visit (UNAVAILABLE or NO_ACCOUNT).
  */
 private TriagePaymentClearance.Answer clearance(TrustedAccessContext a,UUID patient,UUID point,UUID caseId){
  UUID arrival=null;
  try{
   java.sql.Timestamp since=java.sql.Timestamp.from(clock.instant().minus(period(a)));
   arrival=read(a,c->SafetySql.one(c,"SELECT arrival_id FROM consultation_arrivals WHERE patient_id=? AND point_id=? AND state='REGISTERED' AND recorded_at>=? ORDER BY recorded_at DESC LIMIT 1",
    r->r.getObject(1,UUID.class),patient,point,since).orElse(null));
  }catch(RuntimeException unreadable){arrival=null;}
  if(arrival!=null){
   var byArrival=payment.current(a,patient,arrival);
   // NO_ACCOUNT by arrival id means M19 holds no reception-charged visit for it (charge point TRIAGE), so the triage case decides.
   // Treating it as final would hold every such patient at the cashier even after paying at triage.
   if(byArrival!=null&&!TriagePaymentClearance.Answer.UNAVAILABLE.state().equals(byArrival.state())&&!"NO_ACCOUNT".equals(byArrival.state()))return byArrival;
  }
  return payment.current(a,patient,caseId);
 }
 /** The payment answer for an emergency visit whose payment reception deferred (V1152): cleared for the queue, labelled so the cashier still collects. */
 static final TriagePaymentClearance.Answer DEFERRED=new TriagePaymentClearance.Answer("EMERGENCY_PAYMENT_DEFERRED",true,null);
 /**
  * True when the patient has a live arrival at this point, recent within the hold period, whose payment was deferred as an emergency. The deferral
  * is the stamp the database wrote at identification (setting reception.emergency_visit_bypasses_payment, default on), never this caller's
  * opinion. It replaces only the payment answer: triage and the signed assessment are still required above. Unreadable: not deferred.
  */
 private boolean deferred(TrustedAccessContext a,UUID patient,UUID point){
  try{
   java.sql.Timestamp since=java.sql.Timestamp.from(clock.instant().minus(period(a)));
   return read(a,c->SafetySql.one(c,"SELECT 1 FROM consultation_arrivals WHERE patient_id=? AND point_id=? AND payment_deferred AND state='REGISTERED' AND recorded_at>=? LIMIT 1",
    r->1,patient,point,since).isPresent());
  }catch(RuntimeException unreadable){return false;}
 }
 /**
  * The payment answer for the routine call at the triage desk. A visit whose payment reception deferred as an emergency is called without the
  * cashier, as the consultation queue already admits it; every other visit gets billing's own answer. Only the patient's latest live arrival
  * decides, so an earlier emergency never clears a later visit. Unreadable: billing decides.
  */
 public TriagePaymentClearance atTriage(){
  return (a,patient,caseId)->{
   boolean deferred;
   try{
    java.sql.Timestamp since=java.sql.Timestamp.from(clock.instant().minus(period(a)));
    deferred=read(a,c->SafetySql.one(c,"SELECT payment_deferred FROM consultation_arrivals WHERE patient_id=? AND state='REGISTERED' AND recorded_at>=? ORDER BY recorded_at DESC LIMIT 1",
     r->r.getBoolean(1),patient,since).orElse(false));
   }catch(RuntimeException unreadable){deferred=false;}
   if(deferred)return DEFERRED;
   var byCase=payment.current(a,patient,caseId);
   // The case carries no fee of its own: it was opened apart from the arrival that reception already charged (charge point RECEPTION). That fee decides.
   if(byCase==null||!NO_ACCOUNT.equals(byCase.state()))return byCase;
   UUID arrival;
   try{
    java.sql.Timestamp since=java.sql.Timestamp.from(clock.instant().minus(period(a)));
    arrival=read(a,c->SafetySql.one(c,"SELECT arrival_id FROM consultation_arrivals WHERE patient_id=? AND state='REGISTERED' AND arrival_id<>? AND recorded_at>=? ORDER BY recorded_at DESC LIMIT 1",
     r->r.getObject(1,UUID.class),patient,caseId,since).orElse(null));
   }catch(RuntimeException unreadable){return byCase;}
   var byArrival=arrival==null?null:payment.current(a,patient,arrival);
   return byArrival==null||NO_ACCOUNT.equals(byArrival.state())||TriagePaymentClearance.Answer.UNAVAILABLE.state().equals(byArrival.state())?byCase:byArrival;
  };
 }
 private static final String NO_ACCOUNT="NO_ACCOUNT";
 /**
  * The payment answer reception's list shows for an arrival. A hospital that does not ask for payment before the consultation sends nobody to the
  * cashier first: the fee is still charged, and billing is not asked here.
  */
 public TriagePaymentClearance atReception(){
  return (a,patient,arrival)->WorkflowRules.enforced(rules,a,WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION)?payment.current(a,patient,arrival)
   :new TriagePaymentClearance.Answer("NOT_REQUIRED",true,"rule-off:triage.payment_before_consultation");
 }
 /**
  * Whether the triage desk holds this patient for the cashier now: an open routine case not called yet, whose call would be refused because
  * billing does not clear it. The same case, rule and answer as the triage board and its call, so reception's list never says otherwise.
  * An emergency, a deferred payment, a patient already called and a hospital that does not ask for payment first are never held.
  */
 public boolean heldAtTriage(TrustedAccessContext a,UUID patient){
  var c=load(a,patient,null);
  if(c==null||!TriageFacilityQueueHttpHandler.needsClearance(c.stage(),TriageQueueService.emergency(c),c.metadata().get("firstLook")))return false;
  return WorkflowRules.enforced(rules,a,WorkflowRule.TRIAGE_PAYMENT_BEFORE_CONSULTATION)&&ConsultationArrivals.owedAtTriage(atTriage().current(a,patient,c.id()));
 }
 /** The hospital's workflow rules (V504). Without them the catalogue defaults apply; both composition roots wire the facility's own rules. */
 private volatile WorkflowRules.Reader rules=WorkflowRules.DEFAULTS;
 public ConsultationEligibility workflowRules(WorkflowRules.Reader reader){this.rules=Objects.requireNonNull(reader);return this;}
 private static ConsultationJdbc.NewEntry ready(ConsultationJdbc.NewEntry e,TriageCase c,Decision d){
  // The triage case's reason for the visit and sign time are copied onto the ticket here (V508); without a case the request's own stand.
  return new ConsultationJdbc.NewEntry(e.patient(),e.pointId(),e.source(),c==null?e.triageCaseId():c.id(),
   e.encounterId(),e.priorityCode()!=null||c==null?e.priorityCode():c.clinicianPriority(),
   d.emergency(),d.paymentState(),e.reasonForVisit(),e.triagedAt()).withTriage(c);
 }

 /** Queues now, or holds the request and answers with the waiting reason as the state and no entry id. */
 ConsultationJdbc.Enqueued admit(ConsultationJdbc db,TrustedAccessContext a,ConsultationJdbc.NewEntry e){
  if(e==null||e.patient()==null||e.pointId()==null||!ConsultationJdbc.SOURCES.contains(e.source()))throw new ConsultationJdbc.Refused("invalid_request");
  var point=db.point(e.pointId()).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
  if(!point.active())throw new ConsultationJdbc.Refused("point_inactive");
  // A patient who is with a doctor is not sent anywhere else, and is told so now rather than held (V500).
  // A consultation nobody finished within the hospital's limit no longer holds them (V1238): enqueue closes it when the new ticket is made.
  var live=db.liveFor(e.patient()).filter(t->!db.leftOpen(t,clock.instant()));
  if(live.isPresent()&&live.get().state().equals("IN_CONSULTATION")&&!live.get().pointId().equals(e.pointId()))throw new ConsultationJdbc.Refused("in_consultation");
  // The patient's own check-in (door scan, self check-in) does not undo where staff sent them: a ticket at another point stays, and so does a
  // request that staff hold for another point. The answer names the point the patient is expected at.
  if(e.source().equals("SCAN")){
   if(live.isPresent()&&!live.get().pointId().equals(e.pointId()))return new ConsultationJdbc.Enqueued(live.get().entryId(),false,live.get().state(),false,live.get().pointId());
   if(live.isEmpty())for(var held:openHolds(a,e.patient()))
    if(!held.point().equals(e.pointId())&&!held.source().equals("SCAN"))return new ConsultationJdbc.Enqueued(null,false,waitingNow(a,held,null),false,held.point());
  }
  TriageCase c=null;Decision d;
  try{c=load(a,e.patient(),e.triageCaseId());d=evaluate(a,e,c);}
  catch(RuntimeException unreadable){
   // A declared emergency is queued even when the case cannot be read; anything else waits for the relay.
   d=e.emergency()?new Decision(null,true,EMERGENCY_BYPASS):new Decision(AWAITING_TRIAGE,false,null);
  }
  // A patient goes to one place (V500). The ticket, or the held request, replaces what was held for the patient before, in its own transaction.
  if(d.waiting()==null)return db.enqueue(a,ready(e,c,d),clock.instant());
  hold(a,e,c==null?e.triageCaseId():c.id(),d.waiting());
  return new ConsultationJdbc.Enqueued(null,false,d.waiting(),false,e.pointId());
 }

 /**
  * Where the patient stands for a triage case: in a doctor's queue (with the live ticket's state), held with the reason, or sent nowhere.
  * {@code ticketState} is null unless the outcome is QUEUED.
  */
 public record Handoff(String outcome,UUID pointId,UUID entryId,String waitingReason,String ticketState){
  static final Handoff NONE=new Handoff("NONE",null,null,null,null);
 }

 /**
  * Sign and send, asked before the signature: the refusal for a destination that is unknown or closed, or null. It is handed back, not thrown,
  * so that the signing transaction decides in its own order (a case the caller cannot see is answered first, a repeat of a recorded signature
  * gets its first answer). A wrong destination must refuse the signature, not vanish later.
  */
 @Override public RuntimeException refusal(TrustedAccessContext a,UUID pointId){
  if(stores.apply(a).point(pointId).filter(ConsultationJdbc.Point::active).isEmpty())return new IllegalArgumentException("consultation point unknown or closed");
  return null;
 }
 /**
  * Sign and send, inside the transaction that records the signature (the transactional outbox): the nurse's choice of consultation point is
  * stored as a held request and its outbox event, replacing whatever was held for the patient before. Signature, request and event are
  * committed together or not at all, so a refused or repeated signature leaves nothing behind, and a recorded one cannot lose its request.
  * Nobody is queued here: after the commit the step that follows every signature ({@link #releaseAfterTriageSigned}) queues a patient who is
  * already eligible, and the relay does it if the service stops in between. Payment is not asked under the case lock; the stored reason is
  * payment because the assessment is signed by this very transaction.
  */
 @Override public void record(java.sql.Connection signature,TrustedAccessContext a,TriageCase signed,UUID pointId,Instant now) throws java.sql.SQLException {
  ScopedDbTransaction.bind(signature,a);
  ConsultationJdbc.lockPatient(signature,a,signed.patient());
  // Already with a doctor, or this triage case was already seen: there is nothing left to send, and what is held stays as it is.
  if(SafetySql.one(signature,"SELECT 1 FROM consultation_queue_entries WHERE patient_id=? AND (state='IN_CONSULTATION' AND started_at>=? OR state='COMPLETED' AND triage_case_id=?) LIMIT 1",r->1,signed.patient(),ConsultationJdbc.openSince(signature,now),signed.id()).isPresent())return;
  for(var held:open(signature,signed.patient()))
   ConsultationJdbc.closeHold(signature,a,held.holdId(),signed.patient(),"NOT_NEEDED",null,"hold.superseded","replaced by the destination given at signing",now);
  writeHold(signature,a,signed.patient(),pointId,"TRIAGE",signed.id(),null,AWAITING_PAYMENT,now);
 }
 /**
  * Where the patient stands for this triage case, as the nurse is told after signing and as her screen reads it again later. It reads only:
  * nothing is queued, released or written, so it can be asked any number of times. A live ticket, wherever it is, comes first; else a
  * consultation a doctor finished for this case; else the request held for this case (or for no case in particular) with the reason it is
  * waiting for now; else nothing. The routine payment rule and the
  * emergency bypass are those of {@link #decide}.
  */
 public Handoff handoff(TrustedAccessContext a,UUID patient,UUID caseId){
  var db=stores.apply(a);
  var live=db.liveFor(patient).filter(t->!db.leftOpen(t,clock.instant()));
  if(live.isPresent())return new Handoff("QUEUED",live.get().pointId(),live.get().entryId(),null,live.get().state());
  // A doctor has finished with this very case: said as such, so that nobody is told the patient was never sent or offered to send them again.
  var seen=caseId==null?Optional.<ConsultationJdbc.Entry>empty():stores.apply(a).consultedFor(patient,caseId);
  if(seen.isPresent())return new Handoff("CONSULTED",seen.get().pointId(),seen.get().entryId(),null,null);
  for(var held:openHolds(a,patient)){
   if(held.triageCaseId()!=null&&!held.triageCaseId().equals(caseId))continue;
   return new Handoff("HELD",held.point(),null,waitingNow(a,held,caseId),null);
  }
  return Handoff.NONE;
 }
 /** The reason a held request is waiting for at this moment; the reason stored with it when that cannot be worked out, or when only the next re-check is awaited. Reads only. */
 private String waitingNow(TrustedAccessContext a,Held held,UUID caseId){
  try{
   var e=new ConsultationJdbc.NewEntry(held.patient(),held.point(),held.source(),caseId!=null?caseId:held.triageCaseId(),held.encounterId(),null,false,null);
   Decision d=evaluate(a,e,load(a,e.patient(),e.triageCaseId()));
   if(d.waiting()!=null)return d.waiting();
  }catch(RuntimeException unreadable){/* the stored reason stands */}
  return held.waiting();
 }

 /**
  * Holds the request, in one transaction: the patient's requests for other points are closed (a patient goes to one place), a request for this
  * point is kept when it is the same one (same triage case, same reason) and replaced otherwise, so a request left by an earlier visit never
  * stands in for the new one and the stored reason is the one the caller is told. Every closing is audited.
  */
 private void hold(TrustedAccessContext a,ConsultationJdbc.NewEntry e,UUID caseId,String waiting){
  Instant now=clock.instant();
  try(var c=connections.apply(a).open()){
   try{
    ConsultationJdbc.lockPatient(c,a,e.patient());
    boolean kept=false;
    for(var held:open(c,e.patient())){
     if(!held.point().equals(e.pointId()))ConsultationJdbc.closeHold(c,a,held.holdId(),e.patient(),"NOT_NEEDED",null,"hold.superseded","replaced by a request for another consultation point",now);
     else if(Objects.equals(held.triageCaseId(),caseId)&&held.waiting().equals(waiting))kept=true;
     else ConsultationJdbc.closeHold(c,a,held.holdId(),e.patient(),"NOT_NEEDED",null,"hold.superseded",
       Objects.equals(held.triageCaseId(),caseId)?"replaced by the same request with its present reason":"replaced by a request for another triage case",now);
    }
    if(!kept)writeHold(c,a,e.patient(),e.pointId(),e.source(),caseId,e.encounterId(),waiting,now);
    c.commit();
   }catch(java.sql.SQLException|RuntimeException failure){c.rollback();throw failure;}
  }catch(java.sql.SQLException failure){throw new ConsultationJdbc.Refused(SafetySql.map(failure));}
 }
 /**
  * Writes one held request (V488) with the outbox event that survives a restart and an audit row, on the caller's transaction, which already
  * holds the patient's lock and has closed any request this one replaces. The event carries the hold's id; an event whose hold is closed is spent.
  */
 private static void writeHold(java.sql.Connection c,TrustedAccessContext a,UUID patient,UUID point,String source,UUID caseId,UUID encounter,String waiting,Instant now) throws java.sql.SQLException {
  var payload=new LinkedHashMap<String,Object>();
  payload.put("patientId",patient.toString());payload.put("pointId",point.toString());payload.put("source",source);
  if(caseId!=null)payload.put("triageCaseId",caseId.toString());
  if(encounter!=null)payload.put("encounterId",encounter.toString());
  UUID intent=UUID.randomUUID();
  SafetySql.exec(c,"INSERT INTO consultation_held_requests (tenant_id,facility_id,hold_id,patient_id,point_id,source,triage_case_id,encounter_id,waiting_reason,held_by,held_at) "
    +"VALUES (?,?,?,?,?,?,?::uuid,?::uuid,?,?,?)",
   a.tenantId(),a.facilityId(),intent,patient,point,source,caseId==null?null:caseId.toString(),encounter==null?null:encounter.toString(),waiting,a.actorId(),now);
  SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,1,?,1,?,?::jsonb)",
   a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,intent,EVENT,intent,ContentJson.canonical(payload));
  ConsultationJdbc.audit(c,a,intent,patient,"hold.recorded",waiting,now);
 }

 private static UUID id(Map<String,Object> p,String key){Object v=p.get(key);return v==null?null:UUID.fromString(String.valueOf(v));}

 /**
  * The outcome of one re-check of a held request: QUEUED (with the entry; the transaction that placed the ticket closed the request), WAITING
  * (with the reason), DROPPED (no longer wanted, with the reason to record when it is closed) or SPENT (it was closed meanwhile; nothing to do).
  */
 record Recheck(String outcome,UUID entryId,String waiting,String reason){
  static final Recheck SPENT=new Recheck("SPENT",null,null,null);
  static Recheck dropped(String reason){return new Recheck("DROPPED",null,null,reason);}
  boolean waits(){return "WAITING".equals(outcome);}
  boolean dropped(){return "DROPPED".equals(outcome);}
 }
 /**
  * Re-checks one held request as {@code a}: queues it when it is now eligible, says why when it is no longer wanted. {@code holdId} is the open
  * request it is done for; null for an outbox event from before requests were stored by reference (V488), which keeps the older rule that a
  * triage case already queued, or sent to another destination, is not queued from an old event.
  */
 Recheck recheck(TrustedAccessContext a,UUID holdId,ConsultationJdbc.NewEntry e){
  ConsultationJdbc db=stores.apply(a);
  var point=db.point(e.pointId()).orElse(null);
  if(point==null||!point.active())return Recheck.dropped("the consultation point is closed");
  TriageCase c=load(a,e.patient(),e.triageCaseId());
  // A request that names a triage case which does not exist can never clear.
  if(c==null&&e.triageCaseId()!=null)return Recheck.dropped("the triage case does not exist");
  if(c!=null){
   if(c.stage()==TriageCase.Stage.CLOSED)return Recheck.dropped("the triage case is closed");
   if(holdId==null){
    String destination=c.metadata().get("handoverDestination");
    if("TRIAGE".equals(e.source())&&destination!=null&&!destination.equals(point.code()))return Recheck.dropped("the destination changed");
    if(db.queuedForCase(e.patient(),c.id()))return Recheck.dropped("the triage case already has a ticket");
   }
  }
  Decision d=evaluate(a,e,c);
  if(d.waiting()!=null)return new Recheck("WAITING",null,d.waiting(),null);
  try{
   var placed=db.enqueue(a,ready(e,c,d),holdId,clock.instant());
   // A check-in request never moves a ticket: the patient stays where staff sent them, and the request is spent.
   if(!placed.pointId().equals(e.pointId()))return Recheck.dropped("the patient has a ticket at the point staff chose");
   return new Recheck("QUEUED",placed.entryId(),null,null);
  }catch(ConsultationJdbc.HoldSpent closedMeanwhile){return Recheck.SPENT;}
  catch(ConsultationJdbc.Refused r){
   // The patient is with a doctor, or this triage case was already seen: the held request is spent.
   if(r.code().equals("in_consultation"))return Recheck.dropped("the patient is with a doctor");
   if(r.code().equals("already_consulted"))return Recheck.dropped("the triage case was already seen by a doctor");
   throw r;
  }
 }

 /** Closes a held request that is no longer wanted, with the audit row that says why. A request that was closed already is left as it is. */
 private void drop(TrustedAccessContext a,UUID holdId,UUID patient,String action,String reason){
  Instant now=clock.instant();
  try(var c=connections.apply(a).open()){
   try{
    ConsultationJdbc.lockPatient(c,a,patient);
    ConsultationJdbc.closeHold(c,a,holdId,patient,"NOT_NEEDED",null,action,reason,now);
    c.commit();
   }catch(java.sql.SQLException|RuntimeException failure){c.rollback();throw failure;}
  }catch(java.sql.SQLException failure){throw new ConsultationJdbc.Refused(SafetySql.map(failure));}
 }

 /** A held request, by reference only, with the reason stored when it was held and the time it was held. */
 record Held(UUID holdId,UUID patient,UUID point,String source,UUID triageCaseId,UUID encounterId,String waiting,Instant heldAt,boolean open){}
 private static final String HELD="SELECT hold_id,patient_id,point_id,source,triage_case_id,encounter_id,waiting_reason,held_at,released_at IS NULL FROM consultation_held_requests ";
 private static Held held(java.sql.ResultSet r) throws java.sql.SQLException {
  return new Held(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),r.getObject(5,UUID.class),r.getObject(6,UUID.class),r.getString(7),
   r.getTimestamp(8).toInstant(),r.getBoolean(9));
 }
 /** The patient's open requests, oldest first, on the caller's transaction. */
 private static List<Held> open(java.sql.Connection c,UUID patient) throws java.sql.SQLException {
  return SafetySql.query(c,HELD+"WHERE patient_id=? AND released_at IS NULL ORDER BY held_at,hold_id LIMIT 20",ConsultationEligibility::held,patient);
 }
 private interface Read<T>{T from(java.sql.Connection c) throws java.sql.SQLException;}
 private <T> T read(TrustedAccessContext a,Read<T> work){
  try(var c=connections.apply(a).open()){
   try{T out=work.from(c);c.commit();return out;}
   catch(java.sql.SQLException|RuntimeException failure){c.rollback();throw failure;}
  }catch(java.sql.SQLException failure){throw new ConsultationJdbc.Refused(SafetySql.map(failure));}
 }
 List<Held> openHolds(TrustedAccessContext a,UUID patient){return read(a,c->open(c,patient));}
 /** The request an outbox event was written for, open or closed; empty for an event from before requests were stored by reference (V488). */
 private Optional<Held> heldFor(TrustedAccessContext a,UUID holdId){return read(a,c->SafetySql.one(c,HELD+"WHERE hold_id=?",ConsultationEligibility::held,holdId));}

 /**
  * Owner flow 2026-12-09, step 4: once the triage nurse signs the assessment, every point the patient was held for (the department chosen at
  * registration, a QR check-in, a triage destination) is re-checked at once, as the signing nurse, and the patient appears in that doctor's queue
  * with no manual step - subject to the same payment rule as before (an emergency never waits). Returns the number of queue entries made.
  * The outbox relay remains the safety net: anything not released here (payment not yet cleared, a failure) is still re-checked every few seconds.
  */
 public int releaseAfterTriageSigned(TrustedAccessContext a,TriageCase signed){
  // An escalated or emergency patient does not wait for the signature (decide()).
  if(a==null||signed==null||!signed.assessedSigned()&&!TriageQueueService.emergency(signed))return 0;
  int queued=0;
  for(var h:openHolds(a,signed.patient())){
   if(h.triageCaseId()!=null&&!h.triageCaseId().equals(signed.id()))continue;
   var e=new ConsultationJdbc.NewEntry(h.patient(),h.point(),h.source(),signed.id(),h.encounterId(),null,false,null);
   try{
    Recheck r=recheck(a,h.holdId(),e);
    if(r.dropped())drop(a,h.holdId(),h.patient(),"hold.dropped",r.reason());
    if("QUEUED".equals(r.outcome()))queued++;
   }catch(RuntimeException failure){System.err.println("consultation hold not released after triage sign: "+failure.getClass().getSimpleName());}
  }
  return queued;
 }

 /**
  * One re-check of a held patient. Returning marks the event done (queued, no longer wanted, or expired); Unavailable keeps it pending. A request
  * that has waited longer than the hold period is closed as expired instead of being re-checked for ever; staff send the patient again if needed.
  */
 @Override public void publish(ClinicalOutboxDispatcher.Event event) throws Exception {
  if(!AGGREGATE.equals(event.aggregateType())||!EVENT.equals(event.eventType()))throw new IllegalStateException("not a held consultation request");
  var a=new TrustedAccessContext(event.tenantId(),event.facilityId(),SENDER,Set.of(),Set.of());
  Recheck r;
  try{
   // The hold carries the event's aggregate id. Once it is closed the event is spent: re-queueing from it could move the patient back.
   var held=heldFor(a,event.aggregateId());
   if(held.isPresent()&&!held.get().open())return;
   var p=ContentJson.object(ContentJson.parse(event.payload().getBytes(StandardCharsets.UTF_8)));
   UUID patient=id(p,"patientId");
   if(held.isPresent()&&!clock.instant().isBefore(held.get().heldAt().plus(period(a)))){
    drop(a,event.aggregateId(),patient,"hold.expired","not eligible within the hold period");
    return;
   }
   r=recheck(a,held.isPresent()?event.aggregateId():null,
    new ConsultationJdbc.NewEntry(patient,id(p,"pointId"),String.valueOf(p.get("source")),id(p,"triageCaseId"),id(p,"encounterId"),null,false,null));
   if(r.dropped()&&held.isPresent())drop(a,event.aggregateId(),patient,"hold.dropped",r.reason());
  }catch(RuntimeException failure){
   throw new ClinicalOutboxDispatcher.Unavailable("CONSULTATION_RECHECK_FAILED",RECHECK);
  }
  if(r.waits())throw new ClinicalOutboxDispatcher.Unavailable(r.waiting(),RECHECK);
 }
}
