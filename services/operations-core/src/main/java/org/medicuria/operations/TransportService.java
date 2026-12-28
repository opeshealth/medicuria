package org.medicuria.operations;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * M25 additions on top of the existing trip/vehicle state machine and reservations: driver dispatch response,
 * trip event log (pickup / position fixes from the driver app or a GPS integration), trip cost references and a
 * utilization report. Nothing here changes trip state, selects a destination, or decides clinical priority.
 */
@Service
public final class TransportService {
 private static final Duration SKEW=Duration.ofMinutes(5);
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final JsonMapper json;
 private final Clock clock;
 @org.springframework.beans.factory.annotation.Autowired
 public TransportService(OperationsStore store,JdbcTemplate jdbc,JsonMapper json){this(store,jdbc,json,Clock.systemUTC());}
 TransportService(OperationsStore store,JdbcTemplate jdbc,JsonMapper json,Clock clock){this.store=store;this.jdbc=jdbc;this.json=json;this.clock=clock;}

 private static String sha(String s){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable");}
 }
 private static void limit(int n,int max){if(n<1||n>max)throw new WorkflowViolation("invalid_limit");}
 private static String ref(String v){
  if(v==null||v.isBlank()||v.length()>160||!v.matches("[A-Za-z0-9][A-Za-z0-9 ._:/#-]*"))throw new WorkflowViolation("invalid_reference");
  return v;
 }
 private record Trip(UUID id,String status,long version,String driver,boolean active){}
 /** Loads a trip of this facility; it cannot change until the transaction ends. */
 private Trip trip(OperationWorkflow.Actor a,UUID id){return trip(a,id," FOR SHARE OF i");}
 /** The same trip for a page that only shows its log: not locked, so a dispatch never waits for a reader. */
 private Trip shownTrip(OperationWorkflow.Actor a,UUID id){return trip(a,id,"");}
 private Trip trip(OperationWorkflow.Actor a,UUID id,String lock){
  if(id==null)throw new WorkflowViolation("invalid_reference");
  List<Trip> t=jdbc.query("SELECT i.id,i.status,i.version,ta.driver_ref,coalesce(ta.active,false) AS active FROM medicuria_operations.items i "+
   "LEFT JOIN medicuria_operations.transport_assignments ta ON ta.cell_id=i.cell_id AND ta.facility_id=i.facility_id AND ta.item_id=i.id "+
   "WHERE i.cell_id=? AND i.facility_id=? AND i.id=? AND i.module_id='M25' AND i.record_type='TRIP'"+lock,
   (rs,n)->new Trip(rs.getObject("id",UUID.class),rs.getString("status"),rs.getLong("version"),rs.getString("driver_ref"),rs.getBoolean("active")),
   a.cell(),a.facility(),id);
  if(t.size()!=1)throw new WorkflowViolation("not_found");
  return t.getFirst();
 }
 private void audit(OperationWorkflow.Actor a,Trip t,String action,Map<String,Object> payload){
  UUID ev=UUID.randomUUID();String body=json.writeValueAsString(new TreeMap<>(payload));
  jdbc.update("INSERT INTO medicuria_operations.audit_events(event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,item_version,actor_id,command_id,field_digest) "+
   "VALUES(?,?,?,?,'M25',?,NULL,?,?,?,?,?)",ev,a.cell(),a.facility(),t.id(),action,t.status(),t.version(),a.actor(),UUID.randomUUID(),sha(body));
  jdbc.update("INSERT INTO medicuria_operations.outbox(event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload) VALUES(?,?,?,?,'M25',?,?,?::jsonb)",
   ev,a.cell(),a.facility(),t.id(),"M25_"+action,t.version(),body);
 }

 // ---------------------------------------------------------------- driver response to a dispatch
 /**
  * The assigned driver accepts or rejects a DISPATCHED trip. A rejection needs a reason and raises M25_DISPATCH_REJECTED so a
  * dispatcher (human) reassigns it; the trip state is not changed here and nothing is reassigned automatically.
  */
 public Map<String,Object> respondToDispatch(OperationWorkflow.Actor a,UUID tripId,boolean accept,String reason){
  a.require("m25:respond");
  if(!accept&&(reason==null||reason.strip().length()<5||reason.length()>200))throw new WorkflowViolation("reason_required");
  return store.scoped(a,()->{
   Trip t=trip(a,tripId);
   if(!a.actor().toString().equals(t.driver())||!t.active())throw new WorkflowViolation("not_assigned_driver");
   if(!"DISPATCHED".equals(t.status()))throw new WorkflowViolation("trip_not_dispatched");
   UUID id=UUID.randomUUID();
   try{jdbc.update("INSERT INTO medicuria_operations.transport_dispatch_responses(response_id,cell_id,facility_id,trip_ref,driver_id,decision,reason) VALUES(?,?,?,?,?,?,?)",
     id,a.cell(),a.facility(),tripId,a.actor(),accept?"ACCEPTED":"REJECTED",accept?null:reason.strip());}
   catch(DataIntegrityViolationException e){throw new WorkflowViolation("already_responded");}
   audit(a,t,accept?"DISPATCH_ACCEPTED":"DISPATCH_REJECTED",Map.of("responseId",id.toString(),"decision",accept?"ACCEPTED":"REJECTED"));
   return Map.of("responseId",id.toString(),"decision",accept?"ACCEPTED":"REJECTED");
  });
 }

 // ---------------------------------------------------------------- trip event log (driver app / GPS integration ingest)
 public record EventRequest(String type,String occurredAt,BigDecimal latitude,BigDecimal longitude,String source,String sourceEventId){}
 /** Appends an event for an ACTIVE, dispatched-or-later trip. Only the assigned driver or a dispatcher may record. Deduplicated by (source,eventId). */
 public Map<String,Object> recordEvent(OperationWorkflow.Actor a,UUID tripId,EventRequest r){
  a.require("m25:track");
  if(r==null||r.type()==null||!Set.of("PICKUP","DEPARTED","ARRIVED","POSITION").contains(r.type()))throw new WorkflowViolation("invalid_event");
  Instant at;try{at=Instant.parse(r.occurredAt());}catch(RuntimeException e){throw new WorkflowViolation("invalid_event");}
  if(at.isAfter(clock.instant().plus(SKEW)))throw new WorkflowViolation("event_in_future");
  if((r.latitude()==null)!=(r.longitude()==null))throw new WorkflowViolation("invalid_position");
  if(r.latitude()!=null&&(r.latitude().abs().compareTo(BigDecimal.valueOf(90))>0||r.longitude().abs().compareTo(BigDecimal.valueOf(180))>0||r.latitude().scale()>5||r.longitude().scale()>5))
   throw new WorkflowViolation("invalid_position");
  if("POSITION".equals(r.type())&&r.latitude()==null)throw new WorkflowViolation("invalid_position");
  if(r.source()==null||!r.source().matches("[a-z0-9_-]{1,40}")||r.sourceEventId()==null||r.sourceEventId().isBlank()||r.sourceEventId().length()>120)throw new WorkflowViolation("invalid_event");
  return store.scoped(a,()->{
   Trip t=trip(a,tripId);
   if(!t.active()||!Set.of("DISPATCHED","ARRIVED","HANDED_OVER","ESCALATED").contains(t.status()))throw new WorkflowViolation("trip_not_trackable");
   if(!a.actor().toString().equals(t.driver())&&!a.permissions().contains("m25:dispatch"))throw new WorkflowViolation("not_assigned_driver");
   Boolean before=jdbc.queryForObject("SELECT ?::timestamptz < assigned_at FROM medicuria_operations.transport_assignments WHERE cell_id=? AND facility_id=? AND item_id=?",
    Boolean.class,Timestamp.from(at),a.cell(),a.facility(),tripId);
   if(Boolean.TRUE.equals(before))throw new WorkflowViolation("event_before_assignment");
   UUID id=UUID.randomUUID();
   int inserted=jdbc.update("INSERT INTO medicuria_operations.transport_trip_events(event_id,cell_id,facility_id,trip_ref,event_type,occurred_at,latitude,longitude,source,source_event_id,recorded_by) VALUES(?,?,?,?,?,?,?,?,?,?,?) "+
    "ON CONFLICT(cell_id,facility_id,trip_ref,source,source_event_id) DO NOTHING",
    id,a.cell(),a.facility(),tripId,r.type(),Timestamp.from(at),r.latitude(),r.longitude(),r.source(),r.sourceEventId(),a.actor());
   if(inserted==0){ // a replay from the same source: return the original event, record nothing new
    List<UUID> prior=jdbc.queryForList("SELECT event_id FROM medicuria_operations.transport_trip_events WHERE cell_id=? AND facility_id=? AND trip_ref=? AND source=? AND source_event_id=?",
     UUID.class,a.cell(),a.facility(),tripId,r.source(),r.sourceEventId());
    if(prior.size()==1)return Map.of("eventId",prior.getFirst().toString(),"duplicate",true);
    throw new WorkflowViolation("invalid_event");
   }
   if(!"POSITION".equals(r.type()))audit(a,t,"TRIP_EVENT_"+r.type(),Map.of("eventId",id.toString(),"source",r.source()));
   return Map.of("eventId",id.toString(),"duplicate",false);
  });
 }
 /** The event log of a trip, oldest first. Needs m25:read. */
 public List<Map<String,Object>> events(OperationWorkflow.Actor a,UUID tripId,int limit){
  a.require("m25:read");limit(limit,500);
  return store.scoped(a,()->{
   shownTrip(a,tripId);
   return jdbc.queryForList("SELECT event_id,event_type,occurred_at,latitude,longitude,source,recorded_at FROM medicuria_operations.transport_trip_events "+
    "WHERE cell_id=? AND facility_id=? AND trip_ref=? ORDER BY occurred_at,event_id LIMIT ?",a.cell(),a.facility(),tripId,limit);
  });
 }

 // ---------------------------------------------------------------- trip exceptions (delay / vehicle issue / cancellation request / escalation)
 public record ExceptionRequest(String kind,Integer delayMinutes,String detail,String idempotencyKey){}
 private static String text(String v,int min,int max,String code){
  if(v==null)throw new WorkflowViolation(code);
  String s=v.strip();
  if(s.length()<min||s.length()>max||s.chars().anyMatch(c->c<32))throw new WorkflowViolation(code);
  return s;
 }
 /**
  * Records an operational exception against an active trip. The assigned driver or a dispatcher raises it; it is pinned to the trip version it was
  * raised against and never changes trip state by itself. Replays of the same idempotency key return the original exception.
  */
 public Map<String,Object> raiseException(OperationWorkflow.Actor a,UUID tripId,ExceptionRequest r){
  a.require("m25:track");
  if(r==null||r.kind()==null)throw new WorkflowViolation("invalid_exception");
  String detail=text(r.detail(),5,300,"invalid_detail");
  if(r.idempotencyKey()==null||!r.idempotencyKey().matches("[A-Za-z0-9._:-]{8,80}"))throw new WorkflowViolation("invalid_idempotency_key");
  if("DELAY".equals(r.kind())){if(r.delayMinutes()==null||r.delayMinutes()<1||r.delayMinutes()>1440)throw new WorkflowViolation("invalid_delay");}
  else if(r.delayMinutes()!=null)throw new WorkflowViolation("invalid_delay");
  return store.scoped(a,()->{
   Trip t=trip(a,tripId);
   if(!t.active()||!Set.of("ASSIGNED","DISPATCHED","ARRIVED","HANDED_OVER","ESCALATED").contains(t.status()))throw new WorkflowViolation("trip_not_trackable");
   if(!a.actor().toString().equals(t.driver())&&!a.permissions().contains("m25:dispatch"))throw new WorkflowViolation("not_assigned_driver");
   if("ESCALATION".equals(r.kind())&&!"ESCALATED".equals(t.status()))throw new WorkflowViolation("trip_not_escalated");
   if("CANCELLATION_REQUEST".equals(r.kind())&&!Set.of("DISPATCHED","ARRIVED","ESCALATED").contains(t.status()))throw new WorkflowViolation("trip_not_cancellable_by_exception");
   // A retry is not refused because the hospital has taken the kind off its list in the meantime.
   if(jdbc.queryForList("SELECT 1 FROM medicuria_operations.transport_exceptions WHERE cell_id=? AND facility_id=? AND trip_ref=? AND idempotency_key=?",a.cell(),a.facility(),tripId,r.idempotencyKey()).isEmpty())
    FacilitySettings.requireCode(jdbc,a.cell(),a.facility(),"M25","exception_kinds",r.kind(),"invalid_exception");
   UUID id=UUID.randomUUID();
   int n=jdbc.update("INSERT INTO medicuria_operations.transport_exceptions(exception_id,cell_id,facility_id,trip_ref,kind,delay_minutes,detail,idempotency_key,item_version,raised_by) VALUES(?,?,?,?,?,?,?,?,?,?) "+
    "ON CONFLICT(cell_id,facility_id,trip_ref,idempotency_key) DO NOTHING",id,a.cell(),a.facility(),tripId,r.kind(),r.delayMinutes(),detail,r.idempotencyKey(),t.version(),a.actor());
   if(n==0){
    List<Map<String,Object>> prior=jdbc.queryForList("SELECT exception_id,kind,detail,raised_by FROM medicuria_operations.transport_exceptions WHERE cell_id=? AND facility_id=? AND trip_ref=? AND idempotency_key=?",
     a.cell(),a.facility(),tripId,r.idempotencyKey());
    if(prior.size()==1&&r.kind().equals(prior.getFirst().get("kind"))&&detail.equals(prior.getFirst().get("detail"))&&a.actor().equals(prior.getFirst().get("raised_by")))
     return Map.of("exceptionId",prior.getFirst().get("exception_id").toString(),"duplicate",true);
    throw new WorkflowViolation("idempotency_key_reused");
   }
   audit(a,t,"EXCEPTION_RAISED",Map.of("exceptionId",id.toString(),"kind",r.kind()));
   return Map.of("exceptionId",id.toString(),"duplicate",false);
  });
 }
 /** Resolves or dismisses an exception once: another person than the one who raised it, unless the hospital lets one person do both. Resolving does not move the trip; the dispatcher then performs the guarded RESUME/CANCEL. */
 public Map<String,Object> resolveException(OperationWorkflow.Actor a,UUID exceptionId,String outcome,String note){
  a.require("m25:resolve");
  if(exceptionId==null)throw new WorkflowViolation("invalid_reference");
  if(!"RESOLVED".equals(outcome)&&!"DISMISSED".equals(outcome))throw new WorkflowViolation("invalid_outcome");
  String n=text(note,5,300,"invalid_note");
  return store.scoped(a,()->{
   List<Map<String,Object>> ex=jdbc.queryForList("SELECT trip_ref,raised_by,kind FROM medicuria_operations.transport_exceptions WHERE cell_id=? AND facility_id=? AND exception_id=?",a.cell(),a.facility(),exceptionId);
   if(ex.size()!=1)throw new WorkflowViolation("not_found");
   // The same settings as the drawn register: an escalation asks escalated_delay_second_person, every other kind (a delay nobody escalated too) register_single_person_allowed (V1701).
   boolean own=a.actor().equals(ex.getFirst().get("raised_by"));
   if(own&&!("ESCALATION".equals(ex.getFirst().get("kind"))
     ?FacilitySettings.number(jdbc,a.cell(),a.facility(),"M25","escalated_delay_second_person")!=1
     :FacilitySettings.number(jdbc,a.cell(),a.facility(),"M25","register_single_person_allowed")==1))throw new WorkflowViolation("maker_checker_denied");
   Trip t=trip(a,(UUID)ex.getFirst().get("trip_ref"));
   int ins=jdbc.update("INSERT INTO medicuria_operations.transport_exception_resolutions(exception_id,cell_id,facility_id,outcome,note,resolved_by) VALUES(?,?,?,?,?,?) ON CONFLICT(exception_id) DO NOTHING",
    exceptionId,a.cell(),a.facility(),outcome,n,a.actor());
   if(ins==0)throw new WorkflowViolation("already_resolved");
   audit(a,t,"EXCEPTION_"+outcome,Map.of("exceptionId",exceptionId.toString(),"outcome",outcome));
   if(own)audit(a,t,"EXCEPTION_WITHOUT_SECOND_PERSON",Map.of("exceptionId",exceptionId.toString(),"outcome",outcome));
   return Map.of("exceptionId",exceptionId.toString(),"outcome",outcome);
  });
 }
 /** Exceptions of the actor's facility, newest first. state: OPEN (unresolved), CLOSED (resolved or dismissed) or ALL. Optionally for one trip. */
 public List<Map<String,Object>> exceptions(OperationWorkflow.Actor a,UUID tripId,String state,int limit){
  a.require("m25:read");limit(limit,200);
  if(state==null||!Set.of("OPEN","CLOSED","ALL").contains(state))throw new WorkflowViolation("invalid_state");
  return store.scoped(a,()->{
   if(tripId!=null)shownTrip(a,tripId);
   return jdbc.queryForList("SELECT e.exception_id,e.trip_ref,e.kind,e.delay_minutes,e.detail,e.item_version,e.raised_by,e.raised_at,r.outcome,r.note AS resolution_note,r.resolved_by,r.resolved_at "+
    "FROM medicuria_operations.transport_exceptions e LEFT JOIN medicuria_operations.transport_exception_resolutions r ON r.exception_id=e.exception_id "+
    "WHERE e.cell_id=? AND e.facility_id=? AND (?::uuid IS NULL OR e.trip_ref=?::uuid) AND (?='ALL' OR (?='OPEN' AND r.exception_id IS NULL) OR (?='CLOSED' AND r.exception_id IS NOT NULL)) "+
    "ORDER BY e.raised_at DESC,e.exception_id LIMIT ?",a.cell(),a.facility(),tripId,tripId,state,state,state,limit);
  });
 }

 // ---------------------------------------------------------------- cost references (administrative only)
 public record CostRequest(Long amountMinor,String currency,String costCentreRef,String noteRef){}
 /** A trip started on the drawn Trips page has no trip item. Its cost and audit need one, so the trip's own id gets a register item, once. */
 private void drawnTrip(OperationWorkflow.Actor a,UUID tripId){
  if(tripId==null)throw new WorkflowViolation("invalid_reference");
  jdbc.update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "SELECT id,cell_id,facility_id,'M25','TRANSPORT_REGISTER','REGISTERED',1,?,?,'{\"title\":\"Drawn trip (cost subject)\"}'::jsonb "+
   "FROM medicuria_operations.transport_register_cases WHERE cell_id=? AND facility_id=? AND id=? AND screen='trips' ON CONFLICT DO NOTHING",a.actor(),a.actor(),a.cell(),a.facility(),tripId);
 }
 /** The trip a cost belongs to: a drawn trip, or a trip of the working screen. */
 private Trip costTrip(OperationWorkflow.Actor a,UUID tripId){
  var drawn=jdbc.queryForList("SELECT 1 FROM medicuria_operations.transport_register_cases WHERE cell_id=? AND facility_id=? AND id=? AND screen='trips'",a.cell(),a.facility(),tripId);
  return drawn.isEmpty()?trip(a,tripId):new Trip(tripId,"REGISTERED",1,null,false);
 }
 /** Records a cost of a trip as a reference. Needs m25:cost. Nothing is posted to finance here. */
 public Map<String,Object> addCost(OperationWorkflow.Actor a,UUID tripId,CostRequest r){
  a.require("m25:cost");
  if(r==null||r.amountMinor()==null||r.amountMinor()<0||r.amountMinor()>1_000_000_000_000L)throw new WorkflowViolation("invalid_amount");
  if(r.currency()==null||!r.currency().matches("[A-Z]{3}"))throw new WorkflowViolation("invalid_currency");
  String centre=ref(r.costCentreRef()),note=r.noteRef()==null?"-":ref(r.noteRef());
  return store.scoped(a,()->{
   drawnTrip(a,tripId);
   Trip t=costTrip(a,tripId);UUID id=UUID.randomUUID();
   try{jdbc.update("INSERT INTO medicuria_operations.transport_cost_references(cost_id,cell_id,facility_id,trip_ref,amount_minor,currency,cost_centre_ref,note_ref,recorded_by) VALUES(?,?,?,?,?,?,?,?,?)",
     id,a.cell(),a.facility(),tripId,r.amountMinor(),r.currency(),centre,note,a.actor());}
   catch(DataIntegrityViolationException e){throw new WorkflowViolation("cost_already_recorded");}
   audit(a,t,"TRIP_COST_REFERENCE_RECORDED",Map.of("costId",id.toString(),"amountMinor",r.amountMinor(),"currency",r.currency(),"posted",false));
   return Map.of("costId",id.toString(),"posted",false);
  });
 }

 // ---------------------------------------------------------------- utilization report
 /** Per-vehicle trip counts and active minutes for trips assigned inside [from,to). Open trips count to now. */
 public List<Map<String,Object>> utilization(OperationWorkflow.Actor a,Instant from,Instant to,int limit){
  a.require("m25:read");limit(limit,200);
  if(from==null||to==null||!to.isAfter(from)||Duration.between(from,to).toDays()>366)throw new WorkflowViolation("invalid_range");
  Timestamp f=Timestamp.from(from),t=Timestamp.from(to),now=Timestamp.from(clock.instant());
  return store.scoped(a,()->jdbc.queryForList("SELECT vehicle_ref,count(*) AS trips,"+
   "count(*) FILTER (WHERE state='COMPLETED') AS completed,count(*) FILTER (WHERE state='CANCELLED') AS cancelled,"+
   "count(*) FILTER (WHERE active) AS in_progress,"+
   "coalesce(round(sum(extract(epoch FROM coalesce(ended_at,?::timestamptz)-assigned_at))/60),0)::bigint AS active_minutes "+
   "FROM medicuria_operations.transport_assignments WHERE cell_id=? AND facility_id=? AND assigned_at>=? AND assigned_at<? "+
   "GROUP BY vehicle_ref ORDER BY vehicle_ref LIMIT ?",now,a.cell(),a.facility(),f,t,limit));
 }
}
