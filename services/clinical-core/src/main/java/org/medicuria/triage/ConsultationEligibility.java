package org.medicuria.triage;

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
import org.medicuria.safety.ContentJson;
import org.medicuria.safety.SafetySql;
import org.medicuria.security.TrustedAccessContext;

/**
 * Decides when a patient assigned to a consultation point (triage destination, QR check-in or manual add) appears in that point's queue:
 * an emergency or the highest acuity appears at once and never waits for payment; everyone else appears once the triage assessment (with
 * its vital signs) is signed and
 * M19 and the facility payment policy clear the visit. A patient who is not yet eligible is held as a clinical outbox event holding references
 * only; the outbox relay re-checks it until it can be queued (never dead-lettered while waiting). Queueing is idempotent: one live entry per
 * patient and point, and a visit already queued at a point is not queued again by an old held event.
 */
public final class ConsultationEligibility implements ClinicalOutboxDispatcher.Sink {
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

 public ConsultationEligibility(Function<TrustedAccessContext,BedOccupancyJdbc.Connections> connections,TriagePersistencePort cases,OpenCases openCases,
   TriagePaymentClearance payment,TriageAcuityPolicy.Source acuity,Clock clock){
  this.connections=Objects.requireNonNull(connections);this.stores=a->new ConsultationJdbc(connections.apply(a));
  this.cases=Objects.requireNonNull(cases);this.openCases=Objects.requireNonNull(openCases);this.payment=Objects.requireNonNull(payment);
  this.acuity=Objects.requireNonNull(acuity);this.clock=Objects.requireNonNull(clock);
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

 static Decision decide(boolean declaredEmergency,TriageCase c,boolean highestAcuity,Supplier<TriagePaymentClearance.Answer> clearance){
  if(declaredEmergency||highestAcuity||c!=null&&TriageQueueService.emergency(c))return new Decision(null,true,EMERGENCY_BYPASS);
  if(c==null)return new Decision(AWAITING_TRIAGE,false,null);
  // Owner flow 2026-12-09: a routine patient reaches the doctor's queue once triage is complete, i.e. the nurse has signed the assessment
  // (signing needs recorded vital signs or a documented narrative). A first reading alone no longer lists a patient who is still being triaged.
  if(!c.assessedSigned())return new Decision(AWAITING_VITALS,false,null);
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
 private Decision evaluate(TrustedAccessContext a,ConsultationJdbc.NewEntry e,TriageCase c){
  String priority=e.priorityCode()!=null?e.priorityCode():c==null?null:c.clinicianPriority();
  // The emergency answer is reached without asking M19 or the acuity store.
  boolean declared=e.emergency()||c!=null&&TriageQueueService.emergency(c);
  return decide(declared,c,!declared&&highest(a,priority),()->payment.current(a,e.patient(),c.id()));
 }
 private static ConsultationJdbc.NewEntry ready(ConsultationJdbc.NewEntry e,TriageCase c,Decision d){
  return new ConsultationJdbc.NewEntry(e.patient(),e.pointId(),e.source(),c==null?e.triageCaseId():c.id(),
   e.encounterId(),e.priorityCode()!=null||c==null?e.priorityCode():c.clinicianPriority(),
   d.emergency(),d.paymentState());
 }

 /** Queues now, or holds the request and answers with the waiting reason as the state and no entry id. */
 ConsultationJdbc.Enqueued admit(ConsultationJdbc db,TrustedAccessContext a,ConsultationJdbc.NewEntry e){
  if(e==null||e.patient()==null||e.pointId()==null||!ConsultationJdbc.SOURCES.contains(e.source()))throw new ConsultationJdbc.Refused("invalid_request");
  var point=db.point(e.pointId()).orElseThrow(()->new ConsultationJdbc.Refused("not_found"));
  if(!point.active())throw new ConsultationJdbc.Refused("point_inactive");
  // A patient who is with a doctor is not sent anywhere else, and is told so now rather than held (V500).
  var live=db.liveFor(e.patient());
  if(live.isPresent()&&live.get().state().equals("IN_CONSULTATION")&&!live.get().pointId().equals(e.pointId()))throw new ConsultationJdbc.Refused("in_consultation");
  TriageCase c=null;Decision d;
  try{c=load(a,e.patient(),e.triageCaseId());d=evaluate(a,e,c);}
  catch(RuntimeException unreadable){
   // A declared emergency is queued even when the case cannot be read; anything else waits for the relay.
   d=e.emergency()?new Decision(null,true,EMERGENCY_BYPASS):new Decision(AWAITING_TRIAGE,false,null);
  }
  // A patient goes to one place (V500): a request for this point replaces any request still held for another.
  supersedeOtherHolds(a,e.patient(),e.pointId());
  if(d.waiting()==null)return db.enqueue(a,ready(e,c,d),clock.instant());
  hold(a,e,c==null?e.triageCaseId():c.id(),d.waiting());
  return new ConsultationJdbc.Enqueued(null,false,d.waiting());
 }

 /** Closes the patient's open holds at other points as no longer needed. Best effort: a hold left open is re-checked and then dropped, never queued twice. */
 private void supersedeOtherHolds(TrustedAccessContext a,UUID patient,UUID point){
  try(var c=connections.apply(a).open()){
   try{
    SafetySql.exec(c,"UPDATE consultation_held_requests SET released_by=?,released_at=?,release_outcome='NOT_NEEDED' WHERE patient_id=? AND point_id<>? AND released_at IS NULL",
     a.actorId(),clock.instant(),patient,point);
    c.commit();
   }catch(java.sql.SQLException|RuntimeException failure){c.rollback();throw failure;}
  }catch(java.sql.SQLException|RuntimeException failure){
   System.err.println("consultation holds at other points not closed: "+failure.getClass().getSimpleName());
  }
 }

 /** What became of the patient after triage was signed: in a doctor's queue, held with the reason, or sent nowhere. */
 public record Handoff(String outcome,UUID pointId,UUID entryId,String waitingReason){
  static final Handoff NONE=new Handoff("NONE",null,null,null);
 }
 /**
  * Sign and send, step one. Before the signature is recorded, the nurse's choice of consultation point is stored as a held request in the clinical
  * outbox (or the patient is queued at once when the emergency rule already allows it). If the service stops after the signature commits, the relay
  * still finds the request and queues the patient. Repeating it for the same patient and point changes nothing.
  */
 public void intend(TrustedAccessContext a,UUID patient,UUID caseId,UUID pointId){
  ConsultationJdbc db=stores.apply(a);
  // Checked here because a held request is stored without looking at the point: a wrong destination must refuse the signature, not vanish later.
  if(db.point(pointId).filter(ConsultationJdbc.Point::active).isEmpty())throw new IllegalArgumentException("consultation point unknown or closed");
  try{admit(db,a,new ConsultationJdbc.NewEntry(patient,pointId,"TRIAGE",caseId,null,null,false,null));}
  catch(ConsultationJdbc.Refused r){
   // Already with the doctor, or already seen for this visit: there is nothing left to send.
   if(!r.code().equals("in_consultation")&&!r.code().equals("already_consulted"))throw r;
  }
 }
 /**
  * Sign and send, step two, and the answer shown to the nurse. Reads where the patient is; releases a held request that has become eligible. Safe
  * to repeat, so a retried sign command reports the same outcome. The routine payment rule and the emergency bypass are those of {@link #decide}.
  */
 public Handoff handoffAfterSign(TrustedAccessContext a,UUID patient,UUID caseId){
  ConsultationJdbc db=stores.apply(a);
  for(int attempt=0;attempt<2;attempt++){
   var live=db.liveFor(patient);
   if(live.isPresent())return new Handoff("QUEUED",live.get().pointId(),live.get().entryId(),null);
   Handoff held=null;
   for(var h:openHolds(a,patient)){
    if(h.triageCaseId()!=null&&!h.triageCaseId().equals(caseId))continue;
    var r=recheck(a,new ConsultationJdbc.NewEntry(h.patient(),h.point(),h.source(),caseId,h.encounterId(),null,false,null));
    if(r.waits()){if(held==null)held=new Handoff("HELD",h.point(),null,r.waiting());continue;}
    releaseHold(a,h.holdId(),h.patient(),h.point(),r);
    if("QUEUED".equals(r.outcome()))return new Handoff("QUEUED",h.point(),r.entryId(),null);
   }
   if(held!=null||attempt==1)return held==null?Handoff.NONE:held;
  }
  return Handoff.NONE;
 }

 private void hold(TrustedAccessContext a,ConsultationJdbc.NewEntry e,UUID caseId,String waiting){
  var payload=new LinkedHashMap<String,Object>();
  payload.put("patientId",e.patient().toString());payload.put("pointId",e.pointId().toString());payload.put("source",e.source());
  if(caseId!=null)payload.put("triageCaseId",caseId.toString());
  if(e.encounterId()!=null)payload.put("encounterId",e.encounterId().toString());
  UUID intent=UUID.randomUUID();
  try(var c=connections.apply(a).open()){
   try{
    // V488: the hold, readable by reference, so signing triage releases it at once (releaseAfterTriageSigned). One open hold per patient and point.
    int held=SafetySql.exec(c,"INSERT INTO consultation_held_requests (tenant_id,facility_id,hold_id,patient_id,point_id,source,triage_case_id,encounter_id,waiting_reason,held_by,held_at) "
      +"VALUES (?,?,?,?,?,?,?::uuid,?::uuid,?,?,?) ON CONFLICT (tenant_id,facility_id,patient_id,point_id) WHERE released_at IS NULL DO NOTHING",
     a.tenantId(),a.facilityId(),intent,e.patient(),e.pointId(),e.source(),caseId==null?null:caseId.toString(),e.encounterId()==null?null:e.encounterId().toString(),
     waiting,a.actorId(),clock.instant());
    // The outbox event is what survives a restart. A repeat of a request that is already held has its event pending already, and a second one
    // with no hold of its own could send the patient back after a later move (V500).
    if(held==1)SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,1,?,1,?,?::jsonb)",
     a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,intent,EVENT,intent,ContentJson.canonical(payload));
    c.commit();
   }catch(java.sql.SQLException|RuntimeException failure){c.rollback();throw failure;}
  }catch(java.sql.SQLException failure){throw new ConsultationJdbc.Refused(SafetySql.map(failure));}
 }

 private static UUID id(Map<String,Object> p,String key){Object v=p.get(key);return v==null?null:UUID.fromString(String.valueOf(v));}

 /** The outcome of one re-check of a held request: QUEUED (with the entry), NOT_NEEDED (no longer wanted) or WAITING (with the reason). */
 record Recheck(String outcome,UUID entryId,String waiting){
  static final Recheck NOT_NEEDED=new Recheck("NOT_NEEDED",null,null);
  boolean waits(){return "WAITING".equals(outcome);}
 }
 /** Re-checks one held request as {@code a}: queues it when it is now eligible, drops it when it is no longer wanted. */
 Recheck recheck(TrustedAccessContext a,ConsultationJdbc.NewEntry e){
  ConsultationJdbc db=stores.apply(a);
  var point=db.point(e.pointId()).orElse(null);
  if(point==null||!point.active())return Recheck.NOT_NEEDED;
  TriageCase c=load(a,e.patient(),e.triageCaseId());
  if(c!=null){
   if(c.stage()==TriageCase.Stage.CLOSED)return Recheck.NOT_NEEDED;
   String destination=c.metadata().get("handoverDestination");
   if("TRIAGE".equals(e.source())&&destination!=null&&!destination.equals(point.code()))return Recheck.NOT_NEEDED;
   if(db.queuedForCase(e.patient(),c.id()))return Recheck.NOT_NEEDED;
  }
  Decision d=evaluate(a,e,c);
  if(d.waiting()!=null)return new Recheck("WAITING",null,d.waiting());
  try{return new Recheck("QUEUED",db.enqueue(a,ready(e,c,d),clock.instant()).entryId(),null);}
  catch(ConsultationJdbc.Refused r){
   // The patient is with a doctor, or this visit was already seen: the held request is spent.
   if(r.code().equals("in_consultation")||r.code().equals("already_consulted"))return Recheck.NOT_NEEDED;
   throw r;
  }
 }
 /** Whether a hold was already closed (queued, or replaced by a request for another point). An event with no hold row is still re-checked. */
 private boolean holdClosed(TrustedAccessContext a,UUID holdId){
  try(var c=connections.apply(a).open()){
   try{
    boolean closed=SafetySql.one(c,"SELECT 1 FROM consultation_held_requests WHERE hold_id=? AND released_at IS NOT NULL",r->1,holdId).isPresent();
    c.commit();
    return closed;
   }catch(java.sql.SQLException|RuntimeException failure){c.rollback();throw failure;}
  }catch(java.sql.SQLException failure){throw new ConsultationJdbc.Refused(SafetySql.map(failure));}
 }

 /** Records once that a hold ended. Best effort: the queue entry is the fact that matters, and an unrecorded release is re-checked harmlessly. */
 private void releaseHold(TrustedAccessContext a,UUID holdId,UUID patient,UUID point,Recheck r){
  try(var c=connections.apply(a).open()){
   try{
    String where=holdId!=null?"hold_id=?":"patient_id=? AND point_id=?";
    Object[] keys=holdId!=null?new Object[]{holdId}:new Object[]{patient,point};
    Object[] args=new Object[4+keys.length];
    args[0]=a.actorId();args[1]=clock.instant();args[2]=r.outcome();args[3]=r.entryId()==null?null:r.entryId().toString();
    System.arraycopy(keys,0,args,4,keys.length);
    SafetySql.exec(c,"UPDATE consultation_held_requests SET released_by=?,released_at=?,release_outcome=?,release_entry_id=?::uuid WHERE "+where+" AND released_at IS NULL",args);
    c.commit();
   }catch(java.sql.SQLException|RuntimeException failure){c.rollback();throw failure;}
  }catch(java.sql.SQLException|RuntimeException failure){
   System.err.println("consultation hold release not recorded: "+failure.getClass().getSimpleName());
  }
 }

 /** An open hold, by reference only. */
 record Held(UUID holdId,UUID patient,UUID point,String source,UUID triageCaseId,UUID encounterId){}
 List<Held> openHolds(TrustedAccessContext a,UUID patient){
  try(var c=connections.apply(a).open()){
   try{
    var rows=SafetySql.query(c,"SELECT hold_id,patient_id,point_id,source,triage_case_id,encounter_id FROM consultation_held_requests WHERE patient_id=? AND released_at IS NULL ORDER BY held_at,hold_id LIMIT 20",
     r->new Held(r.getObject(1,UUID.class),r.getObject(2,UUID.class),r.getObject(3,UUID.class),r.getString(4),r.getObject(5,UUID.class),r.getObject(6,UUID.class)),patient);
    c.commit();
    return rows;
   }catch(java.sql.SQLException|RuntimeException failure){c.rollback();throw failure;}
  }catch(java.sql.SQLException failure){throw new ConsultationJdbc.Refused(SafetySql.map(failure));}
 }

 /**
  * Owner flow 2026-12-09, step 4: once the triage nurse signs the assessment, every point the patient was held for (the department chosen at
  * registration, a QR check-in, a triage destination) is re-checked at once, as the signing nurse, and the patient appears in that doctor's queue
  * with no manual step - subject to the same payment rule as before (an emergency never waits). Returns the number of queue entries made.
  * The outbox relay remains the safety net: anything not released here (payment not yet cleared, a failure) is still re-checked every few seconds.
  */
 public int releaseAfterTriageSigned(TrustedAccessContext a,TriageCase signed){
  if(a==null||signed==null||!signed.assessedSigned())return 0;
  int queued=0;
  for(var h:openHolds(a,signed.patient())){
   if(h.triageCaseId()!=null&&!h.triageCaseId().equals(signed.id()))continue;
   var e=new ConsultationJdbc.NewEntry(h.patient(),h.point(),h.source(),signed.id(),h.encounterId(),null,false,null);
   Recheck r;
   try{r=recheck(a,e);}
   catch(RuntimeException failure){System.err.println("consultation hold not released after triage sign: "+failure.getClass().getSimpleName());continue;}
   if(r.waits())continue;
   releaseHold(a,h.holdId(),h.patient(),h.point(),r);
   if("QUEUED".equals(r.outcome()))queued++;
  }
  return queued;
 }

 /** One re-check of a held patient. Returning marks the event done (queued, or no longer wanted); Unavailable keeps it pending. */
 @Override public void publish(ClinicalOutboxDispatcher.Event event) throws Exception {
  if(!AGGREGATE.equals(event.aggregateType())||!EVENT.equals(event.eventType()))throw new IllegalStateException("not a held consultation request");
  var a=new TrustedAccessContext(event.tenantId(),event.facilityId(),SENDER,Set.of(),Set.of());
  Recheck r;ConsultationJdbc.NewEntry e;
  try{
   // The hold carries the event's aggregate id. Once it is closed the event is spent: re-queueing from it could move the patient back.
   if(holdClosed(a,event.aggregateId()))return;
   var p=ContentJson.object(ContentJson.parse(event.payload().getBytes(StandardCharsets.UTF_8)));
   e=new ConsultationJdbc.NewEntry(id(p,"patientId"),id(p,"pointId"),String.valueOf(p.get("source")),id(p,"triageCaseId"),id(p,"encounterId"),null,false,null);
   r=recheck(a,e);
  }catch(RuntimeException failure){
   throw new ClinicalOutboxDispatcher.Unavailable("CONSULTATION_RECHECK_FAILED",RECHECK);
  }
  if(r.waits())throw new ClinicalOutboxDispatcher.Unavailable(r.waiting(),RECHECK);
  releaseHold(a,null,e.patient(),e.pointId(),r);
 }
}
