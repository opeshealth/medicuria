package org.medicuria.operations;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M25 read models for the dispatch board: the active-trip list and a per-trip timeline built only from immutable audit rows, dispatch responses
 * and the proof status of the receiving-facility handover. Reads only; opaque proof references, costs and coordinates are never returned here.
 */
@org.springframework.stereotype.Service
public final class TransportBoardService {
 private final OperationsStore store;private final JdbcTemplate jdbc;
 private final GpsProviderAdapter gps=GpsProviderAdapter.unconfigured();
 public TransportBoardService(OperationsStore store,JdbcTemplate jdbc){this.store=store;this.jdbc=jdbc;}
 /** Whether a GPS provider is connected. */
 public String gpsProviderStatus(){return gps.status().name();}

 /** The trips under way, oldest assignment first, with the driver's answer. Needs m25:read. */
 public List<Map<String,Object>> activeTrips(OperationWorkflow.Actor a,int limit){
  a.require("m25:read");
  if(limit<1||limit>100)throw new WorkflowViolation("invalid_limit");
  return store.scoped(a,()->jdbc.queryForList(
   "SELECT i.id AS trip_id,i.status,i.version,i.fields->>'title' AS title,i.fields->>'requestPriority' AS priority,t.vehicle_ref,t.driver_ref,t.origin_ref,t.destination_ref,"+
   "(SELECT v.fields->>'plate' FROM medicuria_operations.items v WHERE v.cell_id=t.cell_id AND v.facility_id=t.facility_id AND v.id::text=t.vehicle_ref) AS plate,"+
   "t.transfer_kind,t.assigned_at,"+
   "(SELECT r.decision FROM medicuria_operations.transport_dispatch_responses r WHERE r.cell_id=t.cell_id AND r.facility_id=t.facility_id AND r.trip_ref=t.item_id AND r.driver_id::text=t.driver_ref) AS driver_response "+
   "FROM medicuria_operations.transport_assignments t JOIN medicuria_operations.items i ON i.cell_id=t.cell_id AND i.facility_id=t.facility_id AND i.id=t.item_id "+
   "WHERE t.cell_id=? AND t.facility_id=? AND t.active ORDER BY t.assigned_at,t.item_id LIMIT ?",a.cell(),a.facility(),limit));
 }

 /**
  * The trips under way that the pages Dispatch assignment and Trips and handover sent (drawn register, V920), for the same board. They stand apart from
  * activeTrips, because the steps of the working screen and the phone do not exist for them: they are finished on Trips and handover. Needs m25:read.
  */
 public List<Map<String,Object>> registerTrips(OperationWorkflow.Actor a,int limit){
  a.require("m25:read");
  if(limit<1||limit>100)throw new WorkflowViolation("invalid_limit");
  return store.scoped(a,()->jdbc.queryForList(
   "SELECT r.id AS trip_id,CASE r.status WHEN 'SENT' THEN 'DISPATCHED' ELSE 'ARRIVED' END AS status,r.version,upper(left(r.id::text,8)) AS title,"+
   "CASE WHEN q.fields->>'f6'='No' THEN 'ROUTINE' END AS priority,g.fields->>'f1' AS plate,g.fields->>'f2' AS crew,"+
   "coalesce(q.fields->>'f1',g.fields->>'f3') AS origin_ref,coalesce(q.fields->>'f2',g.fields->>'f4',r.fields->>'f4') AS destination_ref,r.created_at AS assigned_at,'REGISTER' AS source "+
   "FROM medicuria_operations.transport_register_cases r "+
   "LEFT JOIN medicuria_operations.transport_register_cases g ON g.cell_id=r.cell_id AND g.facility_id=r.facility_id AND g.id=r.source_case AND g.screen='assign' "+
   "LEFT JOIN medicuria_operations.transport_register_cases q ON q.cell_id=g.cell_id AND q.facility_id=g.facility_id AND q.id=g.source_case AND q.screen='trequest' "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.screen='trips' AND r.status IN('SENT','PROGRESS') ORDER BY r.created_at,r.id LIMIT ?",a.cell(),a.facility(),limit));
 }

 /** Chronological record for one trip: audited transitions, driver response (with reason), and the status of each handover proof. */
 public List<Map<String,Object>> timeline(OperationWorkflow.Actor a,UUID tripId,int limit){
  a.require("m25:read");
  if(tripId==null||limit<1||limit>500)throw new WorkflowViolation("invalid_limit");
  return store.scoped(a,()->{
   Long exists=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M25' AND record_type='TRIP'",
    Long.class,a.cell(),a.facility(),tripId);
   if(exists==null||exists!=1)throw new WorkflowViolation("not_found");
   return jdbc.queryForList(
    "SELECT * FROM ("+
    "SELECT 'AUDIT' AS source,action AS kind,to_status AS detail,actor_id,occurred_at AS at,item_version AS version FROM medicuria_operations.audit_events "+
    " WHERE cell_id=? AND facility_id=? AND item_id=? AND module_id='M25' AND action NOT IN('DISPATCH_ACCEPTED','DISPATCH_REJECTED','TRIP_COST_REFERENCE_RECORDED','EXCEPTION_RAISED','EXCEPTION_RESOLVED','EXCEPTION_DISMISSED') "+
    "UNION ALL SELECT 'DISPATCH_RESPONSE',decision,coalesce(reason,''),driver_id,responded_at,NULL FROM medicuria_operations.transport_dispatch_responses "+
    " WHERE cell_id=? AND facility_id=? AND trip_ref=? "+
    "UNION ALL SELECT 'TRANSFER_PROOF',proof_kind,CASE WHEN revoked_at IS NOT NULL THEN 'REVOKED' WHEN valid_until<=clock_timestamp() THEN 'EXPIRED' ELSE 'VALID' END,approver_id,created_at,expected_version "+
    " FROM medicuria_operations.transport_transfer_proofs WHERE cell_id=? AND facility_id=? AND trip_ref=? "+
    "UNION ALL SELECT 'EXCEPTION',kind,detail,raised_by,raised_at,item_version FROM medicuria_operations.transport_exceptions WHERE cell_id=? AND facility_id=? AND trip_ref=? "+
    "UNION ALL SELECT 'EXCEPTION_RESOLUTION',r.outcome,r.note,r.resolved_by,r.resolved_at,NULL FROM medicuria_operations.transport_exception_resolutions r "+
    " JOIN medicuria_operations.transport_exceptions e ON e.exception_id=r.exception_id WHERE e.cell_id=? AND e.facility_id=? AND e.trip_ref=? "+
    ") x ORDER BY at,source,kind LIMIT ?",
    a.cell(),a.facility(),tripId,a.cell(),a.facility(),tripId,a.cell(),a.facility(),tripId,a.cell(),a.facility(),tripId,a.cell(),a.facility(),tripId,limit);
  });
 }
}
