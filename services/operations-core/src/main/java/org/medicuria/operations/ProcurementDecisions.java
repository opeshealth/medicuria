package org.medicuria.operations;

import java.util.*;
import org.medicuria.operations.api.SystemMessages;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.OperationWorkflow.Item;
import org.medicuria.operations.domain.WorkflowViolation;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;

/**
 * The approval or refusal of a purchase request (M21). The step itself is the ordinary transition; this adds what surrounds it, in the same
 * transaction: a deputy who may only give the second signature, and the message that tells the person who asked.
 */
@Service
public final class ProcurementDecisions {
 /** Signs a purchase only as the second of two people. m21:approve decides alone. */
 static final String SECOND_ONLY="m21:second_signature";
 private static final String APPROVE="m21:approve";
 private final OperationsStore store;private final JdbcTemplate jdbc;private final SystemMessages messages;
 public ProcurementDecisions(OperationsStore store,JdbcTemplate jdbc,SystemMessages messages){this.store=store;this.jdbc=jdbc;this.messages=messages;}

 static boolean decides(String module,String action){return "M21".equals(module)&&("APPROVE".equals(action)||"REJECT".equals(action));}

 /** APPROVE or REJECT, with an optional reason in the field decisionNote. A repeated command id gives the same answer and sends no second message. */
 public Item decide(Actor a,UUID id,OperationsApi.TransitionItem step){
  return store.scoped(a,()->{
   boolean repeated=Boolean.TRUE.equals(jdbc.queryForObject("SELECT EXISTS(SELECT 1 FROM medicuria_operations.command_idempotency WHERE cell_id=? AND facility_id=? AND actor_id=? AND command_id=?)",
    Boolean.class,a.cell(),a.facility(),a.actor(),step.commandId()));
   Item done=store.transition(withSecondSignature(a,id),"M21",id,step);
   if(!repeated&&"REQUISITION".equals(done.recordType()))
    DecisionNotices.tell(messages,a,"M21",step.commandId(),done.createdBy(),"APPROVED".equals(done.status()),text(done,"title"),text(done,"decisionNote"));
   return done;
  });
 }
 /**
  * A person with only the second signature decides as an approver for this one purchase, and only after somebody else signed it first. Without that
  * signature they would approve alone, which this right does not allow.
  */
 private Actor withSecondSignature(Actor a,UUID id){
  if(a.permissions().contains(APPROVE)||!a.permissions().contains(SECOND_ONLY))return a;
  Long signed=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.m21_requisition_signatures WHERE cell_id=? AND facility_id=? AND item_id=? AND signer<>?",
   Long.class,a.cell(),a.facility(),id,a.actor());
  if(signed==null||signed<1)throw new WorkflowViolation("second_signature_only");
  Set<String> rights=new HashSet<>(a.permissions());rights.add(APPROVE);
  return new Actor(a.actor(),a.cell(),a.facility(),rights);
 }
 private static String text(Item item,String field){return item.fields().get(field) instanceof String s?s:null;}
}
