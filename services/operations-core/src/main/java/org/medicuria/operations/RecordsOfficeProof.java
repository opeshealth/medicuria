package org.medicuria.operations;

import java.util.Map;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Who confirms the papers behind a delivery (M21) and a repair (M23). As installed it is the person who holds the right to the step: the step still
 * needs its reference, its permission, its second person where the workflow asks for one, and its own checks (goods receipt recorded, three-way
 * match, independent verifier, calibration in date). A hospital with a records office switches the setting on; the step then waits for evidence
 * that office issued. The database stamps the rule in force on the record and checks the same (V1399).
 * Putting new equipment into service has its own setting (V1640): as installed the technician's own recorded inspection is enough, because a hospital
 * without a records office could otherwise use no new equipment. Calibration certificates and supplier qualification are not listed: they always
 * need issued evidence.
 */
final class RecordsOfficeProof {
 private RecordsOfficeProof(){}
 private static final Map<String,String> SETTING=Map.of("M21","delivery_proof_by_records_office","M23","repair_proof_by_records_office");
 private static final String COMMISSIONING="commissioning_proof_by_records_office";
 private static final java.util.Set<String> STEPS=java.util.Set.of("M21|REQUISITION|RECEIVE","M21|REQUISITION|MATCH",
  "M23|WORK_ORDER|COMPLETE_WORK","M23|WORK_ORDER|VERIFY_WORK","M23|ASSET|RETURN_TO_SERVICE","M23|ASSET|COMMISSION");
 /** True when the person doing this step confirms its papers in person. Any step that is not listed answers false. */
 static boolean confirmedByTheActor(JdbcTemplate jdbc,OperationWorkflow.Item item,String action){
  return STEPS.contains(item.module()+"|"+item.recordType()+"|"+action)
   &&FacilitySettings.number(jdbc,item.cell(),item.facility(),item.module(),"COMMISSION".equals(action)?COMMISSIONING:SETTING.get(item.module()))!=1;
 }
 /** Whether this hospital's records office confirms the papers of the module's steps now. */
 static boolean asked(JdbcTemplate jdbc,java.util.UUID cell,java.util.UUID facility,String module){
  return FacilitySettings.number(jdbc,cell,facility,module,SETTING.get(module))==1;
 }
}
