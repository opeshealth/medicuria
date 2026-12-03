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

 /** Latest fix per vehicle for the dispatch board, with an explicit freshness flag (STALE after staleMinutes). Never claims a position it does not have. */
 public List<Map<String,Object>> latestPositions(OperationWorkflow.Actor a,int staleMinutes,int limit){
  a.require("m25:read");
  if(limit<1||limit>100||staleMinutes<1||staleMinutes>1440)throw new WorkflowViolation("invalid_limit");
  Instant staleBefore=clock.instant().minus(Duration.ofMinutes(staleMinutes));
  return store.scoped(a,()->jdbc.queryForList(
   "SELECT v.id AS vehicle_id,v.fields->>'plate' AS plate,v.status AS vehicle_status,p.latitude,p.longitude,p.accuracy_m,p.speed_kmh,p.heading_deg,p.recorded_at,"+
   "CASE WHEN p.position_id IS NULL THEN 'NO_FIX' WHEN p.recorded_at<? THEN 'STALE' ELSE 'CURRENT' END AS freshness,"+
   "EXISTS(SELECT 1 FROM medicuria_operations.transport_assignments t WHERE t.cell_id=v.cell_id AND t.facility_id=v.facility_id AND t.vehicle_ref=v.id::text AND t.active) AS on_trip "+
   "FROM medicuria_operations.items v LEFT JOIN LATERAL (SELECT * FROM medicuria_operations.vehicle_positions x WHERE x.cell_id=v.cell_id AND x.facility_id=v.facility_id AND x.vehicle_ref=v.id "+
   "ORDER BY x.recorded_at DESC,x.position_id LIMIT 1) p ON true "+
   "WHERE v.cell_id=? AND v.facility_id=? AND v.module_id='M25' AND v.record_type='VEHICLE' ORDER BY v.id LIMIT ?",
   java.sql.Timestamp.from(staleBefore),a.cell(),a.facility(),limit));
 }
}
