package org.medicuria.operations;

import java.util.Set;
import org.springframework.jdbc.core.JdbcTemplate;
import org.medicuria.operations.domain.OperationWorkflow;

/**
 * Who may approve a change of the hospital configuration (M29), read from the hospital's own settings on every call.
 * approval_covers_impact: the person who puts a change in force confirms its impact as well (ships 1, one approval as drawn); 0 waits for impact
 * evidence issued by the records office. The database stamps the rule on the record and checks the same (V1420).
 * profile_second_person and profile_director_change belong to the hospital profile (V1421, FacilityProfileChanges).
 * Nobody approves what they prepared themselves: that is a fixed rule of the workflow, not a setting.
 */
final class M29Approvals {
 private M29Approvals(){}
 static final int DIRECTOR_PROPOSES=1,DIRECTOR_SAVES=2;
 private static final Set<String> STEPS=Set.of("PUBLISH","PUBLISH_SERVICE","ROLLBACK");

 /** True when the person taking this step confirms the impact in person. Any other step answers false. */
 static boolean impactConfirmedByTheActor(JdbcTemplate jdbc,OperationWorkflow.Item item,String action){
  return "M29".equals(item.module())&&STEPS.contains(action)&&approvalCoversImpact(jdbc,item.cell(),item.facility());
 }
 static boolean approvalCoversImpact(JdbcTemplate jdbc,java.util.UUID cell,java.util.UUID facility){return setting(jdbc,cell,facility,"approval_covers_impact",1)==1;}
 /** Every change of the hospital profile waits for another person. */
 static boolean profileNeedsSecondPerson(JdbcTemplate jdbc,OperationWorkflow.Actor a){return setting(jdbc,a.cell(),a.facility(),"profile_second_person",0)==1;}
 /** What an approver who does not administer the profile (the director) may do with it: 0 nothing, 1 propose, 2 save. */
 static long directorMayChangeProfile(JdbcTemplate jdbc,OperationWorkflow.Actor a){return setting(jdbc,a.cell(),a.facility(),"profile_director_change",DIRECTOR_PROPOSES);}

 /** The same reader the database checks use, so the service and the table never see two different answers. */
 private static long setting(JdbcTemplate jdbc,java.util.UUID cell,java.util.UUID facility,String key,long ships){
  Long value=jdbc.queryForObject("SELECT medicuria_operations.hospital_setting(?,?,'M29',?,?)",Long.class,cell,facility,key,ships);
  return value==null?ships:value;
 }
}
