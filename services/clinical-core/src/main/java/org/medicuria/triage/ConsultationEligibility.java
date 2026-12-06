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
 * an emergency or the highest acuity appears at once and never waits for payment; everyone else appears once vital signs are recorded and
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
  if(c.observations().isEmpty()&&!c.assessedSigned())return new Decision(AWAITING_VITALS,false,null);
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
  TriageCase c=null;Decision d;
  try{c=load(a,e.patient(),e.triageCaseId());d=evaluate(a,e,c);}
  catch(RuntimeException unreadable){
   // A declared emergency is queued even when the case cannot be read; anything else waits for the relay.
   d=e.emergency()?new Decision(null,true,EMERGENCY_BYPASS):new Decision(AWAITING_TRIAGE,false,null);
  }
  if(d.waiting()==null)return db.enqueue(a,ready(e,c,d),clock.instant());
  hold(a,e,c==null?e.triageCaseId():c.id());
  return new ConsultationJdbc.Enqueued(null,false,d.waiting());
 }

 private void hold(TrustedAccessContext a,ConsultationJdbc.NewEntry e,UUID caseId){
  var payload=new LinkedHashMap<String,Object>();
  payload.put("patientId",e.patient().toString());payload.put("pointId",e.pointId().toString());payload.put("source",e.source());
  if(caseId!=null)payload.put("triageCaseId",caseId.toString());
  if(e.encounterId()!=null)payload.put("encounterId",e.encounterId().toString());
  UUID intent=UUID.randomUUID();
  try(var c=connections.apply(a).open()){
   try{
    SafetySql.exec(c,"INSERT INTO clinical_outbox (tenant_id,facility_id,event_id,aggregate_type,aggregate_id,aggregate_revision,event_type,schema_version,correlation_id,payload) VALUES (?,?,?,?,?,1,?,1,?,?::jsonb)",
     a.tenantId(),a.facilityId(),UUID.randomUUID(),AGGREGATE,intent,EVENT,intent,ContentJson.canonical(payload));
    c.commit();
   }catch(java.sql.SQLException|RuntimeException failure){c.rollback();throw failure;}
  }catch(java.sql.SQLException failure){throw new ConsultationJdbc.Refused(SafetySql.map(failure));}
 }

 private static UUID id(Map<String,Object> p,String key){Object v=p.get(key);return v==null?null:UUID.fromString(String.valueOf(v));}

 /** One re-check of a held patient. Returning marks the event done (queued, or no longer wanted); Unavailable keeps it pending. */
 @Override public void publish(ClinicalOutboxDispatcher.Event event) throws Exception {
  if(!AGGREGATE.equals(event.aggregateType())||!EVENT.equals(event.eventType()))throw new IllegalStateException("not a held consultation request");
  var a=new TrustedAccessContext(event.tenantId(),event.facilityId(),SENDER,Set.of(),Set.of());
  Decision d;
  try{
   var p=ContentJson.object(ContentJson.parse(event.payload().getBytes(StandardCharsets.UTF_8)));
   var e=new ConsultationJdbc.NewEntry(id(p,"patientId"),id(p,"pointId"),String.valueOf(p.get("source")),id(p,"triageCaseId"),id(p,"encounterId"),null,false,null);
   ConsultationJdbc db=stores.apply(a);
   var point=db.point(e.pointId()).orElse(null);
   if(point==null||!point.active())return;
   TriageCase c=load(a,e.patient(),e.triageCaseId());
   if(c!=null){
    if(c.stage()==TriageCase.Stage.CLOSED)return;
    String destination=c.metadata().get("handoverDestination");
    if("TRIAGE".equals(e.source())&&destination!=null&&!destination.equals(point.code()))return;
    if(db.queuedForCase(e.patient(),e.pointId(),c.id()))return;
   }
   d=evaluate(a,e,c);
   if(d.waiting()==null){db.enqueue(a,ready(e,c,d),clock.instant());return;}
  }catch(RuntimeException failure){
   throw new ClinicalOutboxDispatcher.Unavailable("CONSULTATION_RECHECK_FAILED",RECHECK);
  }
  throw new ClinicalOutboxDispatcher.Unavailable(d.waiting(),RECHECK);
 }
}
