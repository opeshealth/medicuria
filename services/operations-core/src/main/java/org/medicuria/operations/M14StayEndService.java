package org.medicuria.operations;

import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * A patient whose stay ends (discharge or death) with an operation still booked. Whoever ends the stay sees the booking and can ask theatre to take it off
 * the list. Theatre cancels it, not this class: only a holder of m14:cancel may, through {@link M14Service#cancel}. Contract medicuria-m14-ward-links-v1.json.
 */
@Service
public final class M14StayEndService {
 private static final List<String> NOT_STARTED=List.of("PROPOSED","BOOKED","PRE_OP_VERIFIED");
 private final OperationsStore store;private final JdbcTemplate jdbc;private final M14Service theatre;
 public M14StayEndService(OperationsStore store,JdbcTemplate jdbc,M14Service theatre){this.store=store;this.jdbc=jdbc;this.theatre=theatre;}

 /** The operations of one patient that have not started. mayCancel: this person may take them off the list without asking. */
 public Map<String,Object> stillBooked(Actor a,String patientRef){
  a.require("m14:read");
  String patient=M14PeriopService.text(patientRef,"invalid_patient_ref",1,160);
  return store.scoped(a,()->{
   var found=jdbc.query("SELECT c.case_id,c.state,c.version,c.procedure_code,g.label_en,g.label_fr,c.scheduled_start FROM medicuria_operations.m14_cases c "+
    "LEFT JOIN medicuria_operations.m14_config_entries g ON g.cell_id=c.cell_id AND g.facility_id=c.facility_id AND g.kind='PROCEDURE' AND g.code=c.procedure_code "+
    "WHERE c.cell_id=? AND c.facility_id=? AND c.patient_ref=? AND c.state IN ('PROPOSED','BOOKED','PRE_OP_VERIFIED') ORDER BY c.scheduled_start NULLS LAST,c.case_id LIMIT 101",(r,n)->{
     Map<String,Object> m=new LinkedHashMap<>();
     m.put("caseId",r.getString(1));m.put("state",r.getString(2));m.put("version",r.getLong(3));m.put("procedureCode",r.getString(4));m.put("procedureEn",r.getString(5));m.put("procedureFr",r.getString(6));
     m.put("scheduledStart",r.getTimestamp(7)==null?null:r.getTimestamp(7).toInstant().toString());
     return m;
    },a.cell(),a.facility(),patient);
   return Map.of("items",found.size()>100?found.subList(0,100):found,"truncated",found.size()>100,"mayCancel",a.permissions().contains("m14:cancel"));
  });
 }
 /** Tells the surgeon, the team and everybody on shift who may cancel. The case itself does not change. */
 public Map<String,Object> stayEnded(Actor a,UUID caseId,Map<String,Object> b){
  a.require("m14:read");
  var req=Map.<String,Object>of("case",caseId.toString());
  return theatre.cmd(a,b.get("commandId"),"STAY_ENDED",req,()->{
   var c=theatre.lockCase(a,caseId,true);
   if(!NOT_STARTED.contains(c.get("state")))throw new WorkflowViolation("invalid_case_state");
   theatre.audit(a,b.get("commandId"),caseId,null,"STAY_ENDED_CANCEL_ASKED",(String)c.get("state"),(String)c.get("state"),((Number)c.get("version")).longValue(),req);
   theatre.tell(a,theatre.caseTeamAnd(a,caseId,"m14:cancel"),"Stay ended: cancel this operation / Séjour terminé : annuler cette opération",
    "The patient's stay has ended and the operation is still booked. Open the case and cancel it."+M14Service.inRoom(c)+" / Le séjour du patient est terminé et l’opération est encore programmée. Ouvrez le dossier et annulez-la."+M14Service.inRoom(c));
   return Map.of("caseId",caseId.toString(),"asked",true);
  });
 }
}
