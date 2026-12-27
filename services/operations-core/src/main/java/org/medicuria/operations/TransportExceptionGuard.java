package org.medicuria.operations;

import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M25 guard for leaving an exceptional state. RESUME (ESCALATED back to DISPATCHED) needs an ESCALATION exception, and CANCEL of a trip that
 * is already DISPATCHED / ARRIVED / ESCALATED needs a CANCELLATION_REQUEST exception, each raised against THIS trip at THIS exact aggregate
 * version, resolved (outcome RESOLVED) by an actor other than the one performing the transition, unless the hospital let one person do it when it was
 * resolved (single_person_allowed on the resolution, V1701). Cancelling before dispatch is unchanged.
 */
final class TransportExceptionGuard {
 private TransportExceptionGuard(){}
 /** Refuses RESUME, and CANCEL after dispatch, without a resolved exception for this version of the trip; by another person, unless the resolution says one may. */
 static void require(JdbcTemplate jdbc,OperationWorkflow.Item before,OperationWorkflow.Item after,String action){
  String kind,code;
  if("RESUME".equals(action)){kind="ESCALATION";code="escalation_resolution_required";}
  else if("CANCEL".equals(action)&&java.util.Set.of("DISPATCHED","ARRIVED","ESCALATED").contains(before.status())){kind="CANCELLATION_REQUEST";code="cancellation_approval_required";}
  else return;
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.transport_exceptions e JOIN medicuria_operations.transport_exception_resolutions r ON r.exception_id=e.exception_id "+
   "WHERE e.cell_id=? AND e.facility_id=? AND e.trip_ref=? AND e.kind=? AND e.item_version=? AND r.outcome='RESOLVED' AND (r.resolved_by<>? OR r.single_person_allowed)",
   Long.class,after.cell(),after.facility(),after.id(),kind,before.version(),after.lastActor());
  if(n==null||n<1)throw new WorkflowViolation(code);
 }
}
