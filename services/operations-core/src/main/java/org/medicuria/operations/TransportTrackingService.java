package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * M25 vehicle position telemetry. A position fix is accepted only from an HMAC-authenticated provider callback (verified by the caller over the raw
 * body for exactly this cell/facility), only for a vehicle that exists in that facility, only when its timestamp is plausible, and only once per
 * (provider, eventId): replays are idempotent, a different body under the same event id is a conflict. Fixes are append-only evidence for the dispatch
 * board; they never move a trip or vehicle between states, and an old fix is shown as STALE, never as current.
 */
public final class TransportTrackingService {
 public enum PositionStatus{APPLIED,DUPLICATE}
 private static final Duration SKEW=Duration.ofMinutes(2);
 private final OperationsStore store;private final JdbcTemplate jdbc;private final JsonMapper json;private final Clock clock;
 public TransportTrackingService(OperationsStore store,JdbcTemplate jdbc,JsonMapper json,Clock clock){
  this.store=store;this.jdbc=jdbc;this.json=json;this.clock=clock;
 }
 private static String str(Object o,int max){
  if(!(o instanceof String s)||s.isBlank()||s.length()>max)throw new WorkflowViolation("callback_rejected");return s;
 }
 private static java.math.BigDecimal decimal(Object o,double min,double max){
  if(!(o instanceof Number n))throw new WorkflowViolation("callback_rejected");
  double d=n.doubleValue();if(!Double.isFinite(d)||d<min||d>max)throw new WorkflowViolation("callback_rejected");
  return new java.math.BigDecimal(Double.toString(d)).setScale(5,java.math.RoundingMode.HALF_UP);
 }
 private static Integer optInt(Object o,int min,int max){
  if(o==null)return null;
  if(!(o instanceof Number n)||n.doubleValue()!=Math.rint(n.doubleValue())||n.intValue()<min||n.intValue()>max)throw new WorkflowViolation("callback_rejected");
  return n.intValue();
 }
 static String sha(String s){
  try{return HexFormat.of().formatHex(java.security.MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}
  catch(java.security.NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable");}
 }

 /** Caller has ALREADY verified the HMAC (ProviderSignature) over rawBody for exactly this cell/facility. */
 public PositionStatus applyPosition(UUID cell,UUID facility,String provider,String keyId,byte[] rawBody){
  Map<String,Object> m;
  try{@SuppressWarnings("unchecked") Map<String,Object> t=json.readValue(rawBody,Map.class);m=t;}
  catch(RuntimeException e){throw new WorkflowViolation("callback_rejected");}
  String eventId=str(m.get("eventId"),120);
  UUID vehicle;
  try{vehicle=UUID.fromString(str(m.get("vehicleRef"),40));}catch(IllegalArgumentException e){throw new WorkflowViolation("callback_rejected");}
  Instant at;
  try{at=Instant.parse(str(m.get("recordedAt"),40));}catch(RuntimeException e){throw new WorkflowViolation("callback_rejected");}
  Instant now=clock.instant();
  if(at.isAfter(now.plus(SKEW)))throw new WorkflowViolation("callback_rejected");
  var lat=decimal(m.get("latitude"),-90,90);var lon=decimal(m.get("longitude"),-180,180);
  Integer accuracy=optInt(m.get("accuracyM"),0,10000);if(accuracy==null)throw new WorkflowViolation("callback_rejected");
  Integer speed=optInt(m.get("speedKmh"),0,300),heading=optInt(m.get("headingDeg"),0,359);
  String digest=sha(new String(rawBody,StandardCharsets.UTF_8));
  UUID systemId=UUID.nameUUIDFromBytes(("provider:"+provider).getBytes(StandardCharsets.UTF_8));
  OperationWorkflow.Actor a=new OperationWorkflow.Actor(systemId,cell,facility,Set.of("m25:telemetry"));
  return store.scoped(a,()->{
   var prior=jdbc.queryForList("SELECT body_digest FROM medicuria_operations.vehicle_positions WHERE cell_id=? AND facility_id=? AND provider=? AND provider_event_id=?",cell,facility,provider,eventId);
   if(!prior.isEmpty()){
    if(!digest.equals(prior.getFirst().get("body_digest")))throw new WorkflowViolation("position_conflict");
    return PositionStatus.DUPLICATE;
   }
   if(at.isBefore(now.minus(Duration.ofMinutes(FacilitySettings.number(jdbc,cell,facility,"M25","position_max_age_minutes")))))throw new WorkflowViolation("callback_rejected");
   var vehicles=jdbc.queryForList("SELECT 1 FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M25' AND record_type='VEHICLE'",cell,facility,vehicle);
   if(vehicles.size()!=1)throw new WorkflowViolation("callback_rejected"); // unknown vehicle or another facility's
   int inserted=jdbc.update("INSERT INTO medicuria_operations.vehicle_positions(position_id,cell_id,facility_id,vehicle_ref,provider,provider_event_id,body_digest,key_id,latitude,longitude,accuracy_m,speed_kmh,heading_deg,recorded_at) "+
    "VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(cell_id,facility_id,provider,provider_event_id) DO NOTHING",UUID.randomUUID(),cell,facility,vehicle,provider,eventId,digest,keyId==null?"unknown":keyId,lat,lon,accuracy,speed,heading,java.sql.Timestamp.from(at));
   if(inserted==1)return PositionStatus.APPLIED;
   // a concurrent delivery of the same event won the race: it is a replay only if the body is identical
   var winner=jdbc.queryForList("SELECT body_digest FROM medicuria_operations.vehicle_positions WHERE cell_id=? AND facility_id=? AND provider=? AND provider_event_id=?",cell,facility,provider,eventId);
   if(winner.isEmpty()||!digest.equals(winner.getFirst().get("body_digest")))throw new WorkflowViolation("position_conflict");
   return PositionStatus.DUPLICATE;
  });
 }

 /** Drawn trips (V920) of the vehicle v, found through the assignment they were dispatched from. */
 private static final String DRAWN_TRIP="SELECT 1 FROM medicuria_operations.transport_register_cases tr JOIN medicuria_operations.transport_register_cases ta "+
  "ON ta.cell_id=tr.cell_id AND ta.facility_id=tr.facility_id AND ta.id=tr.source_case WHERE tr.cell_id=v.cell_id AND tr.facility_id=v.facility_id AND tr.screen='trips' "+
  "AND "+TransportRegisterService.plate("ta.fields->>'f1'")+"="+TransportRegisterService.plate("v.fields->>'plate'");
 /** Latest fix per vehicle for the dispatch board, with an explicit freshness flag (STALE after staleMinutes). Never claims a position it does not have. */
 public List<Map<String,Object>> latestPositions(OperationWorkflow.Actor a,int staleMinutes,int limit){
  a.require("m25:read");
  if(limit<1||limit>100||staleMinutes<1||staleMinutes>1440)throw new WorkflowViolation("invalid_limit");
  Instant staleBefore=clock.instant().minus(Duration.ofMinutes(staleMinutes));
  return store.scoped(a,()->jdbc.queryForList(
   // The fleet register and the vehicle checks decide whether the vehicle may be used: same registration, same facility.
   "SELECT v.id AS vehicle_id,v.fields->>'plate' AS plate,CASE WHEN fl.status='OUT_OF_SERVICE' OR fl.fault_check_id IS NOT NULL THEN 'OUT_OF_SERVICE' ELSE v.status END AS vehicle_status,"+
   "fl.status AS fleet_status,fl.fault_check_id,fl.fault_check_version,p.latitude,p.longitude,p.accuracy_m,p.speed_kmh,p.heading_deg,p.recorded_at,"+
   "CASE WHEN p.position_id IS NULL THEN 'NO_FIX' WHEN p.recorded_at<? THEN 'STALE' ELSE 'CURRENT' END AS freshness,"+
   "EXISTS(SELECT 1 FROM medicuria_operations.transport_assignments t WHERE t.cell_id=v.cell_id AND t.facility_id=v.facility_id AND t.vehicle_ref=v.id::text AND t.active) "+
   // ... or a drawn trip under way whose assignment names this plate (V1298)
   " OR EXISTS("+DRAWN_TRIP+" AND tr.status IN('SENT','PROGRESS')) AS on_trip,"+
   // V921: the latest manual availability, shown only until the vehicle's next trip event (an assignment or an audited trip step) clears it.
   "(SELECT o.availability FROM medicuria_operations.transport_vehicle_availability_events o WHERE o.cell_id=v.cell_id AND o.facility_id=v.facility_id AND o.vehicle_ref=v.id "+
   " AND NOT EXISTS(SELECT 1 FROM medicuria_operations.transport_assignments t WHERE t.cell_id=v.cell_id AND t.facility_id=v.facility_id AND t.vehicle_ref=v.id::text AND t.assigned_at>o.recorded_at) "+
   " AND NOT EXISTS(SELECT 1 FROM medicuria_operations.audit_events e JOIN medicuria_operations.transport_assignments t ON t.cell_id=e.cell_id AND t.facility_id=e.facility_id AND t.item_id=e.item_id "+
   "  WHERE t.cell_id=v.cell_id AND t.facility_id=v.facility_id AND t.vehicle_ref=v.id::text AND e.occurred_at>o.recorded_at) "+
   " AND NOT EXISTS("+DRAWN_TRIP+" AND tr.updated_at>o.recorded_at) "+
   " ORDER BY o.recorded_at DESC LIMIT 1) AS manual_availability,"+
   // Crew from the latest drawn Dispatch assignment (V920) that names this vehicle's plate.
   "(SELECT c.fields->>'f2' FROM medicuria_operations.transport_register_cases c WHERE c.cell_id=v.cell_id AND c.facility_id=v.facility_id AND c.screen='assign' "+
   " AND upper(btrim(c.fields->>'f1'))=upper(btrim(v.fields->>'plate')) ORDER BY c.created_at DESC LIMIT 1) AS crew "+
   // Every vehicle of the hospital: those of the tracking list, and those added on the Fleet page that the tracking list does not hold (same plate).
   "FROM (SELECT i.id,i.cell_id,i.facility_id,i.status,i.fields FROM medicuria_operations.items i WHERE i.cell_id=? AND i.facility_id=? AND i.module_id='M25' AND i.record_type='VEHICLE' "+
   "UNION ALL SELECT n.vehicle_id,n.cell_id,n.facility_id,n.status,jsonb_build_object('plate',n.registration) FROM medicuria_operations.transport_vehicles n WHERE n.cell_id=? AND n.facility_id=? "+
   " AND NOT EXISTS(SELECT 1 FROM medicuria_operations.items i WHERE i.cell_id=n.cell_id AND i.facility_id=n.facility_id AND i.module_id='M25' AND i.record_type='VEHICLE' "+
   "  AND "+TransportRegisterService.plate("i.fields->>'plate'")+"="+TransportRegisterService.plate("n.registration")+")) v LEFT JOIN LATERAL (SELECT * FROM medicuria_operations.vehicle_positions x WHERE x.cell_id=v.cell_id AND x.facility_id=v.facility_id AND x.vehicle_ref=v.id "+
   "ORDER BY x.recorded_at DESC,x.position_id LIMIT 1) p ON true "+
   "LEFT JOIN LATERAL (SELECT f.status,k.check_id::text AS fault_check_id,k.version AS fault_check_version FROM medicuria_operations.transport_vehicles f "+
   " LEFT JOIN LATERAL (SELECT q.check_id,q.version FROM medicuria_operations.transport_vehicle_checks q WHERE q.cell_id=f.cell_id AND q.facility_id=f.facility_id "+
   "  AND q.vehicle_id=f.vehicle_id AND q.status='FAULT' ORDER BY q.created_at LIMIT 1) k ON true "+
   " WHERE f.cell_id=v.cell_id AND f.facility_id=v.facility_id AND "+TransportRegisterService.plate("f.registration")+"="+TransportRegisterService.plate("v.fields->>'plate'")+" LIMIT 1) fl ON true "+
   "ORDER BY v.id LIMIT ?",
   java.sql.Timestamp.from(staleBefore),a.cell(),a.facility(),a.cell(),a.facility(),limit));
 }
 public record AvailabilityRequest(UUID commandId,String availability,String reason){}
 /** V921 "Mark busy" / "Back and free": a manual availability, with its reason when given (the drawn step has no reason field), m25:dispatch, audited with an outbox row; a retry with the same commandId replays. */
 public Map<String,Object> setAvailability(OperationWorkflow.Actor a,UUID vehicleId,AvailabilityRequest r){
  a.require("m25:dispatch");
  if(r==null||r.commandId()==null||vehicleId==null)throw new WorkflowViolation("idempotency_key_required");
  String av=r.availability()==null?"":r.availability().strip().toUpperCase(java.util.Locale.ROOT);
  if(!av.equals("BUSY")&&!av.equals("FREE"))throw new WorkflowViolation("invalid_action");
  String reason=r.reason()==null||r.reason().isBlank()?null:r.reason().strip();
  if(reason!=null&&(reason.length()<3||reason.length()>500)||reason!=null&&reason.chars().anyMatch(c->c<32&&c!='\n'))throw new WorkflowViolation("reason_required");
  return store.scoped(a,()->{
   var prior=jdbc.queryForList("SELECT event_id::text AS \"eventId\",availability,reason,recorded_at::text AS \"recordedAt\" FROM medicuria_operations.transport_vehicle_availability_events "+
    "WHERE cell_id=? AND facility_id=? AND recorded_by=? AND command_id=?",a.cell(),a.facility(),a.actor(),r.commandId());
   if(!prior.isEmpty())return prior.getFirst();
   var veh=jdbc.queryForList("SELECT version FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M25' AND record_type='VEHICLE'",a.cell(),a.facility(),vehicleId);
   UUID subject=vehicleId;
   if(veh.isEmpty()){
    // A vehicle of the Fleet page is no item of its own: its audit rows point at the transport registers' record, and the digest names the vehicle.
    if(jdbc.queryForList("SELECT 1 FROM medicuria_operations.transport_vehicles WHERE cell_id=? AND facility_id=? AND vehicle_id=?",a.cell(),a.facility(),vehicleId).isEmpty())throw new WorkflowViolation("not_found");
    subject=TransportFleetService.auditSubject(jdbc,a);
    veh=jdbc.queryForList("SELECT version FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=?",a.cell(),a.facility(),subject);
   }
   UUID id=UUID.randomUUID();long ver=((Number)veh.getFirst().get("version")).longValue();
   jdbc.update("INSERT INTO medicuria_operations.transport_vehicle_availability_events(event_id,cell_id,facility_id,vehicle_ref,availability,reason,recorded_by,command_id) VALUES(?,?,?,?,?,?,?,?)",
    id,a.cell(),a.facility(),vehicleId,av,reason,a.actor(),r.commandId());
   String sha=StockOfficeService.sha("availability|"+vehicleId+"|"+av+"|"+id);UUID ev=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.audit_events(event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,item_version,actor_id,command_id,field_digest)"
    +" VALUES(?,?,?,?,'M25',?,NULL,?,?,?,?,?)",ev,a.cell(),a.facility(),subject,"VEHICLE_MANUAL_"+av,av,ver,a.actor(),r.commandId(),sha);
   jdbc.update("INSERT INTO medicuria_operations.outbox(event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload) VALUES(?,?,?,?,'M25',?,?,?::jsonb)",
    ev,a.cell(),a.facility(),subject,"M25_VEHICLE_MANUAL_"+av,ver,"{\"digest\":\""+sha+"\"}");
   return jdbc.queryForMap("SELECT event_id::text AS \"eventId\",availability,reason,recorded_at::text AS \"recordedAt\" FROM medicuria_operations.transport_vehicle_availability_events WHERE event_id=?",id);
  });
 }
}
