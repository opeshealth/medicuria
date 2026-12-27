package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.*;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * Two signatures above the hospital limit (M21 setting two_signatures_above_minor, V1020). A SUBMITTED requisition above the limit is
 * first signed by one person with m21:approve who is not the requester and has declared no conflict; a different person then approves it
 * (the hospital may let one person do both: requisition_approval_needs_second_person and two_signatures_need_second_person, V1730 and V1731)
 * through the normal APPROVE transition (ProcurementGuards.requireTwoSignatures stamps the limit and the database checks it again).
 * The first signature writes its audit row and outbox event in the same transaction; a repeated command id replays.
 */
@Service
public final class ProcurementTwoSignatures {
 private static final String KEY="two_signatures_above_minor";
 private final OperationsStore store;private final JdbcTemplate jdbc;
 public ProcurementTwoSignatures(OperationsStore store,JdbcTemplate jdbc){this.store=store;this.jdbc=jdbc;}

 /** The limit in force for the viewer's facility. For gov:read, m21:read or m21:approve. */
 public Map<String,Object> policy(Actor a){
  // Whoever may change the limit in the control panel reads it too.
  if(!a.permissions().contains("gov:read")&&!a.permissions().contains("m21:approve")&&!FacilitySettings.mayEdit(a.permissions(),"M21"))a.require("m21:read");
  return store.scoped(a,()->{
   Map<String,Object> m=new LinkedHashMap<>();
   m.put("twoSignaturesAboveMinor",FacilitySettings.number(jdbc,a.cell(),a.facility(),"M21",KEY));
   m.put("selfApprovalAllowed",SecondPerson.oneMay(jdbc,a,"M21",SecondPerson.APPROVAL));
   m.put("onePersonSignsTwice",SecondPerson.oneMay(jdbc,a,"M21",SecondPerson.SIGNATURES));
   return m;
  });
 }

 /**
  * Records the first of two signatures on a submitted requisition above the hospital limit. Needs m21:approve. Refuses the requester (unless the hospital allows it), a person
  * with a declared conflict, and an amount that needs one signature only.
  */
 public Map<String,Object> firstSignature(Actor a,UUID itemId,Map<String,Object> body){
  a.require("m21:approve");
  UUID cmd=DirectorGovernance.uuid(body==null?null:body.get("commandId"),"idempotency_key_required");
  if(itemId==null)throw new WorkflowViolation("invalid_reference");
  return store.scoped(a,()->{
   var done=jdbc.queryForList("SELECT item_id,signer,amount_minor,threshold_minor FROM medicuria_operations.m21_requisition_signatures WHERE cell_id=? AND facility_id=? AND command_id=?",
    a.cell(),a.facility(),cmd);
   if(!done.isEmpty()){
    var d=done.getFirst();
    if(!itemId.equals(d.get("item_id"))||!a.actor().equals(d.get("signer")))throw new WorkflowViolation("idempotency_collision");
    return result(itemId,a.actor(),((Number)d.get("amount_minor")).longValue(),((Number)d.get("threshold_minor")).longValue(),true);
   }
   var rows=jdbc.queryForList("SELECT status,version,created_by,fields->>'amountMinor' AS amount FROM medicuria_operations.items "+
    "WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M21' AND record_type='REQUISITION' FOR UPDATE",a.cell(),a.facility(),itemId);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   var r=rows.getFirst();
   if(!"SUBMITTED".equals(r.get("status")))throw new WorkflowViolation("invalid_state");
   boolean own=a.actor().equals(r.get("created_by"));
   if(own&&!SecondPerson.oneMay(jdbc,a,"M21",SecondPerson.APPROVAL))throw new WorkflowViolation("self_approval_denied");
   Long conflicts=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_conflict_declarations WHERE cell_id=? AND facility_id=? AND item_id=? AND declarant=? AND conflict",
    Long.class,a.cell(),a.facility(),itemId,a.actor());
   if(conflicts==null||conflicts>0)throw new WorkflowViolation("conflict_of_interest_declared");
   long amount;
   try{amount=Long.parseLong(String.valueOf(r.get("amount")));}catch(NumberFormatException e){throw new WorkflowViolation("invalid_amount");}
   long limit=FacilitySettings.number(jdbc,a.cell(),a.facility(),"M21",KEY);
   if(limit==0||amount<=limit)throw new WorkflowViolation("second_signature_not_needed");
   Long already=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m21_requisition_signatures WHERE cell_id=? AND facility_id=? AND item_id=?",
    Long.class,a.cell(),a.facility(),itemId);
   if(already!=null&&already>0)throw new WorkflowViolation("already_signed");
   jdbc.update("INSERT INTO medicuria_operations.m21_requisition_signatures(cell_id,facility_id,item_id,signer,amount_minor,threshold_minor,command_id) VALUES(?,?,?,?,?,?,?)",
    a.cell(),a.facility(),itemId,a.actor(),amount,limit,cmd);
   long version=((Number)r.get("version")).longValue();
   UUID event=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.audit_events(event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,item_version,actor_id,command_id,field_digest) "+
    "VALUES(?,?,?,?,'M21','FIRST_SIGNATURE','SUBMITTED','SUBMITTED',?,?,?,?)",event,a.cell(),a.facility(),itemId,version,a.actor(),cmd,sha(itemId+"|"+amount+"|"+limit));
   jdbc.update("INSERT INTO medicuria_operations.outbox(event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload) VALUES(?,?,?,?,'M21',?,?,?::jsonb)",
    event,a.cell(),a.facility(),itemId,"FIRST_SIGNATURE",version,"{\"itemId\":\""+itemId+"\",\"module\":\"M21\",\"version\":"+version+",\"state\":\"SUBMITTED\",\"firstSignature\":true}");
   if(own)SecondPerson.audit(jdbc,a,"M21",itemId,"PURCHASE_REQUEST_SIGNED_WITHOUT_SECOND_PERSON",cmd,itemId+"|"+amount);
   return result(itemId,a.actor(),amount,limit,false);
  });
 }

 private static Map<String,Object> result(UUID item,UUID signer,long amount,long limit,boolean replayed){
  Map<String,Object> m=new LinkedHashMap<>();
  m.put("itemId",item.toString());m.put("firstSigner",signer.toString());m.put("amountMinor",amount);m.put("twoSignaturesAboveMinor",limit);
  m.put("state","AWAITING_SECOND_SIGNATURE");if(replayed)m.put("replayed",true);
  return m;
 }
 private static String sha(String s){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(s.getBytes(StandardCharsets.UTF_8)));}
  catch(Exception e){throw new IllegalStateException(e);}
 }
}
