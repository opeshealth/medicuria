package org.medicuria.operations;

import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M25 receiving-facility handover guard. A PATIENT trip (the default; NON_PATIENT must be declared at ASSIGN and is then immutable) cannot be
 * HANDED_OVER, while the hospital asks for this check, without two current, unrevoked, independently issued external proofs bound to this trip, this exact aggregate version and the
 * references supplied on the trip: the patient's transfer consent and the receiving facility's acceptance. The service never issues or infers
 * either proof, and never stores patient identifiers or consent content. The check is the facility setting transport_handover_check (default off);
 * it is stamped on the trip at handover and repeated by the database (V1329).
 */
final class TransportHandoverGuard {
 private TransportHandoverGuard(){}
 static final String CONSENT="PATIENT_TRANSFER_CONSENT",ACCEPTANCE="RECEIVING_FACILITY_ACCEPTANCE";
 private static String ref(OperationWorkflow.Item item,String field,String code){
  Object v=item.fields().get(field);
  if(!(v instanceof String s)||s.isBlank()||s.length()>160)throw new WorkflowViolation(code);
  return s;
 }
 /** Anything other than an explicit NON_PATIENT declaration is treated as a patient transfer (fail closed). */
 static String transferKind(String declared){return "NON_PATIENT".equals(declared)?"NON_PATIENT":"PATIENT";}
 static final String SETTING="transport_handover_check";
 static void require(JdbcTemplate jdbc,OperationWorkflow.Item before,OperationWorkflow.Item after){
  // Stamped with the state change of the handover (OperationsDomainEffects.transport); the database reads the same setting.
  if(!required(jdbc,after))return;
  String kind=jdbc.queryForObject("SELECT transfer_kind FROM medicuria_operations.transport_assignments WHERE cell_id=? AND facility_id=? AND item_id=? AND active",
   String.class,after.cell(),after.facility(),after.id());
  if("NON_PATIENT".equals(kind))return;
  require(jdbc,before,after,CONSENT,ref(after,"consentRef","patient_transfer_consent_required"),"patient_transfer_consent_required");
  require(jdbc,before,after,ACCEPTANCE,ref(after,"receivingFacilityRef","receiving_facility_acceptance_required"),"receiving_facility_acceptance_required");
 }
 private static void require(JdbcTemplate jdbc,OperationWorkflow.Item before,OperationWorkflow.Item after,String proofKind,String reference,String code){
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.transport_transfer_proofs WHERE cell_id=? AND facility_id=? AND trip_ref=? "+
   "AND proof_kind=? AND expected_version=? AND external_ref=? AND revoked_at IS NULL AND approver_id<>? AND approver_id<>? "+
   "AND valid_from<=clock_timestamp() AND valid_until>clock_timestamp()",
   Long.class,after.cell(),after.facility(),after.id(),proofKind,before.version(),reference,before.createdBy(),after.lastActor());
  if(n==null||n<1)throw new WorkflowViolation(code);
 }
 /** Whether this hospital asks for the check now. */
 static boolean required(JdbcTemplate jdbc,OperationWorkflow.Item item){return FacilitySettings.number(jdbc,item.cell(),item.facility(),"M25",SETTING)==1;}
}
