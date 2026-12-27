package org.medicuria.operations;

import java.util.UUID;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M23 safety guards called from the existing work-order / asset transitions (inside the scoped, RLS-verified transaction).
 * They only ADD refusals; they never grant anything the state machine did not already allow.
 */
final class MaintenanceGuards {
 private MaintenanceGuards(){}
 /** M23: a repair is verified by another person than the one who did, finished or opened it (V1704). */
 static final String REPAIR_PEOPLE="repair_check_needs_second_person";

 /** A technician must be a person with a CURRENT, active, shift-bounded workforce grant that includes m23:maintenance (fail closed). */
 static UUID requireLiveTechnician(JdbcTemplate jdbc,OperationWorkflow.Item workOrder,String technicianRef){
  final UUID technician;
  try{technician=UUID.fromString(technicianRef);}
  catch(IllegalArgumentException | NullPointerException e){throw new WorkflowViolation("technician_must_be_workforce_member");}
  Long live=jdbc.queryForObject(
   "SELECT count(*) FROM medicuria_operations.workforce_grants WHERE cell_id=? AND facility_id=? AND actor_id=? "+
   "AND active AND 'm23:maintenance'=ANY(permissions) AND shift_from<=clock_timestamp() "+
   "AND shift_until>clock_timestamp() AND valid_until>clock_timestamp()",
   Long.class,workOrder.cell(),workOrder.facility(),technician);
  if(live==null||live!=1)throw new WorkflowViolation("technician_not_on_verified_shift");
  return technician;
 }

 /** Repair work may only continue while its asset is still offline (MAINTENANCE). */
 static void requireAssetOffline(JdbcTemplate jdbc,OperationWorkflow.Item workOrder){
  Object ref=workOrder.fields().get("assetRef");
  UUID asset;
  try{asset=UUID.fromString(String.valueOf(ref));}
  catch(IllegalArgumentException e){throw new WorkflowViolation("invalid_resource_reference");}
  Long offline=jdbc.queryForObject(
   "SELECT count(*) FROM medicuria_operations.items WHERE id=? AND cell_id=? AND facility_id=? AND module_id='M23' "+
   "AND record_type='ASSET' AND status='MAINTENANCE'",Long.class,asset,workOrder.cell(),workOrder.facility());
  if(offline==null||offline!=1)throw new WorkflowViolation("asset_not_offline_for_work");
 }

 /**
  * Independent inspection: the person verifying the work is never the assigned technician, and never the person who recorded
  * the work complete (audit R-W8-04), unless the hospital lets one person do both (repair_check_needs_second_person). The completer comes from this work order's audit trail; fail closed if it is absent.
  */
 static void requireIndependentVerifier(JdbcTemplate jdbc,OperationWorkflow.Item verified){
  String technician=jdbc.queryForObject(
   "SELECT technician_ref FROM medicuria_operations.maintenance_orders WHERE cell_id=? AND facility_id=? AND item_id=?",
   String.class,verified.cell(),verified.facility(),verified.id());
  java.util.List<UUID> completers=jdbc.queryForList(
   "SELECT actor_id FROM medicuria_operations.audit_events WHERE cell_id=? AND facility_id=? AND item_id=? "+
   "AND action='COMPLETE_WORK' AND item_version<? ORDER BY item_version DESC LIMIT 1",
   UUID.class,verified.cell(),verified.facility(),verified.id(),verified.version());
  UUID completer=completers.isEmpty()?null:completers.get(0);
  if(FacilitySettings.number(jdbc,verified.cell(),verified.facility(),"M23",REPAIR_PEOPLE)!=0){requireIndependentVerifier(verified.lastActor(),technician,completer);return;}
  // The hospital lets one person do both: the work must still have a technician and be recorded as finished, and the audit says that nobody else looked.
  if(technician==null)throw new WorkflowViolation("verifier_must_be_independent_of_technician");
  if(completer==null)throw new WorkflowViolation("work_completion_not_recorded");
  UUID verifier=verified.lastActor();
  if(verifier.toString().equalsIgnoreCase(technician)||verifier.equals(completer)||verifier.equals(verified.createdBy()))
   SecondPerson.audit(jdbc,new OperationWorkflow.Actor(verifier,verified.cell(),verified.facility(),java.util.Set.of()),"M23",verified.id(),
    "REPAIR_VERIFIED_WITHOUT_SECOND_PERSON",null,verified.id()+"|"+verified.version());
 }
 /** Database-free rule behind {@link #requireIndependentVerifier(JdbcTemplate,OperationWorkflow.Item)}. */
 static void requireIndependentVerifier(UUID verifier,String technician,UUID completer){
  if(technician==null||technician.equalsIgnoreCase(verifier.toString()))
   throw new WorkflowViolation("verifier_must_be_independent_of_technician");
  if(completer==null)throw new WorkflowViolation("work_completion_not_recorded");
  if(completer.equals(verifier))throw new WorkflowViolation("verifier_must_be_independent_of_completer");
 }

 /**
  * Fail closed: if the asset's live approved plan requires calibration, the asset cannot return to service unless a calibration
  * record (bound to independent evidence) is currently valid. Assets with no calibration-bearing plan are unaffected.
  */
 static void requireCalibrationCurrent(JdbcTemplate jdbc,OperationWorkflow.Item asset){
  Long required=jdbc.queryForObject(
   "SELECT count(*) FROM medicuria_operations.pm_plans p JOIN medicuria_operations.pm_plan_versions v "+
   "ON v.plan_id=p.plan_id AND v.decision='APPROVED' WHERE p.cell_id=? AND p.facility_id=? AND p.asset_ref=? "+
   "AND p.retired_at IS NULL AND v.service_type<>'PREVENTIVE'",Long.class,asset.cell(),asset.facility(),asset.id());
  if(required==null||required==0)return;
  Long current=jdbc.queryForObject(
   "SELECT count(*) FROM medicuria_operations.pm_calibrations WHERE cell_id=? AND facility_id=? AND asset_ref=? "+
   "AND next_due_at>clock_timestamp()",Long.class,asset.cell(),asset.facility(),asset.id());
  if(current==null||current<1)throw new WorkflowViolation("calibration_expired_or_missing");
 }

 /** A recall or out-of-service hold that has not been released by a second person blocks any move toward ACTIVE (fail closed). */
 static void requireNoActiveHold(JdbcTemplate jdbc,OperationWorkflow.Item asset){
  Long holds=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.pm_safety_holds WHERE cell_id=? AND facility_id=? AND asset_ref=? AND released_at IS NULL",
   Long.class,asset.cell(),asset.facility(),asset.id());
  if(holds==null||holds>0)throw new WorkflowViolation("asset_under_safety_hold");
 }
}
