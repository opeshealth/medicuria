package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/**
 * What the pharmacy sends back to, or claims from, a supplier, and what the supplier answered (hand-off 05-H10; drawn supplier record "Returns and claims").
 * A return stays the ADJUST_OUT movement approved by a second person; a claim is written by one person and approved by another. Once approved, both reach the
 * person in procurement who follows them up (pharmacy.supplier.follow_up): that person reads these two lists only, and writes the answer once. Nothing here
 * moves stock or money. Every change writes its audit row and outbox event in the same transaction and is idempotent on its Idempotency-Key.
 */
@Service
public class SupplierFollowUpService {
 public record NewClaim(String supplierRef,String whatIsWrong){}
 public record DecideClaim(boolean approve,String note){}
 public record Answer(String outcome,String creditNoteRef){}
 /** RECEIVED: a credit note came. REPLACED: new goods came. WAIVED: the hospital gave it up. */
 private static final Set<String> OUTCOMES=Set.of("RECEIVED","REPLACED","WAIVED");
 private final Db db;
 private final SecondPersonService people;
 public SupplierFollowUpService(Db db,SecondPersonService people){this.db=db;this.people=people;}

 /** Returns and claims, first the ones without an answer. The pharmacy also sees its own proposals; procurement sees approved ones only. */
 public Map<String,Object> list(Actor a){
  // A job picked as the second person of the supplier rule sees what waits for it, as the pharmacy does.
  boolean pharmacy=a.grants().contains(Perm.READ)||!a.grants().contains(Perm.SUPPLIER_FOLLOW_UP)&&!people.readsAll(a,SecondPersonService.SUPPLIER);
  String only=pharmacy?"":" AND x.status='APPROVED'";
  return db.scoped(a,()->m(
   "returns",db.rows("SELECT x.movement_id,x.batch_id,b.batch_no,b.product_code,x.quantity,b.unit,x.source_ref AS supplier_ref,e.details->>'reason' AS reason,x.status,x.proposed_by,x.proposed_at,x.decided_by,x.decided_at,c.outcome,c.credit_note_ref,c.recorded_by AS answered_by,c.recorded_at AS answered_at FROM "+S+"movement_requests x "+
    "JOIN "+S+"audit_events e ON e.cell_id=x.cell_id AND e.facility_id=x.facility_id AND e.aggregate_type='MOVEMENT' AND e.aggregate_id=x.movement_id AND e.action='PROPOSED' AND e.details->>'type'='RETURN_TO_SUPPLIER' "+
    "JOIN "+S+"batches b ON b.cell_id=x.cell_id AND b.facility_id=x.facility_id AND b.batch_id=x.batch_id "+
    "LEFT JOIN "+S+"supplier_credits c ON c.cell_id=x.cell_id AND c.facility_id=x.facility_id AND c.movement_id=x.movement_id "+
    "WHERE x.movement_type='ADJUST_OUT'"+only+" ORDER BY (c.credit_id IS NOT NULL),x.proposed_at DESC LIMIT 500"),
   "claims",db.rows("SELECT x.claim_id,x.batch_id,b.batch_no,b.product_code,x.supplier_ref,x.what_is_wrong,x.status,x.proposed_by,x.proposed_at,x.decided_by,x.decided_at,x.decision_note,c.outcome,c.credit_note_ref,c.recorded_by AS answered_by,c.recorded_at AS answered_at FROM "+S+"supplier_claims x "+
    "JOIN "+S+"batches b ON b.cell_id=x.cell_id AND b.facility_id=x.facility_id AND b.batch_id=x.batch_id "+
    "LEFT JOIN "+S+"supplier_credits c ON c.cell_id=x.cell_id AND c.facility_id=x.facility_id AND c.claim_id=x.claim_id "+
    "WHERE true"+only+" ORDER BY (c.credit_id IS NOT NULL),x.proposed_at DESC LIMIT 500")));
 }

 /** Drawn "Record a claim": the batch and what is wrong with it. A second person approves. */
 public Reply propose(Actor a,UUID key,UUID batch,NewClaim b){
  a.require(Perm.STOCK_PROPOSE);
  String supplier=Domain.text(b.supplierRef(),1,120,"invalid_text").strip(),wrong=Domain.text(b.whatIsWrong(),3,400,"invalid_text").strip();
  return db.command(a,key,"supplier_claim.propose",List.of(batch,b),()->{
   db.one("SELECT batch_id FROM "+S+"batches WHERE batch_id=?",batch);
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"supplier_claims(claim_id,cell_id,facility_id,batch_id,supplier_ref,what_is_wrong,status,proposed_by) VALUES (?,?,?,?,?,?,'PROPOSED',?)",
    id,a.cell(),a.facility(),batch,supplier,wrong,a.id());
   db.audit(a,key,"SUPPLIER_CLAIM",id,"PROPOSED",null,"PROPOSED",m("batchId",batch.toString(),"supplierRef",supplier));
   return new Reply(201,m("claimId",id,"status","PROPOSED"));
  });
 }

 /** Another person approves or refuses a claim to the supplier. A refusal needs a reason. */
 public Reply decide(Actor a,UUID key,UUID id,DecideClaim b){
  people.mayDecide(a,SecondPersonService.SUPPLIER,Perm.STOCK_APPROVE);
  String note=b.note()==null||b.note().isBlank()?null:Domain.text(b.note(),3,400,"invalid_text").strip();
  if(!b.approve()&&note==null)throw new Violation("reason_required");
  var ask=people.ask(a,SecondPersonService.SUPPLIER);
  return db.command(a,key,"supplier_claim.decide",List.of(id,b),()->{
   Map<String,Object> c=db.one("SELECT status,proposed_by FROM "+S+"supplier_claims WHERE claim_id=? FOR UPDATE",id);
   boolean both=people.check(a,ask,c.get("proposedBy"),"approver_must_be_independent",()->List.of());
   if(!"PROPOSED".equals(c.get("status")))throw new Violation("invalid_transition");
   String to=b.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE "+S+"supplier_claims SET status=?,decided_by=?,decided_at=?,decision_note=?,row_version=row_version+1 WHERE claim_id=?",to,a.id(),db.ts(db.now()),note,id);
   db.audit(a,key,"SUPPLIER_CLAIM",id,to,"PROPOSED",to,SecondPersonService.alone(both,m()));
   return new Reply(200,m("claimId",id,"status",to));
  });
 }

 /** The supplier's answer to one approved return or claim: written once, by the person who proposed it only where the hospital says one is enough (the database checks it too). */
 public Reply answer(Actor a,UUID key,boolean claim,UUID id,Answer b){
  a.require(Perm.SUPPLIER_FOLLOW_UP);
  if(b.outcome()==null||!OUTCOMES.contains(b.outcome()))throw new Violation("invalid_code");
  String ref=b.creditNoteRef()==null||b.creditNoteRef().isBlank()?null:Domain.text(b.creditNoteRef(),1,160,"invalid_text").strip();
  if(ref==null&&!"WAIVED".equals(b.outcome()))throw new Violation("reason_required");
  var ask=people.ask(a,SecondPersonService.SUPPLIER);
  return db.command(a,key,claim?"supplier_claim.answer":"supplier_return.answer",List.of(id,b),()->{
   // The source row is locked, so two people answering at once are ordered and the second is refused.
   Map<String,Object> src=claim?db.one("SELECT status,proposed_by FROM "+S+"supplier_claims WHERE claim_id=? FOR UPDATE",id)
    :db.one("SELECT x.status,x.proposed_by FROM "+S+"movement_requests x WHERE x.movement_id=? AND x.movement_type='ADJUST_OUT' AND EXISTS(SELECT 1 FROM "+S+"audit_events e WHERE e.cell_id=x.cell_id AND e.facility_id=x.facility_id "+
     "AND e.aggregate_type='MOVEMENT' AND e.aggregate_id=x.movement_id AND e.action='PROPOSED' AND e.details->>'type'='RETURN_TO_SUPPLIER') FOR UPDATE OF x",id);
   if(!"APPROVED".equals(src.get("status")))throw new Violation("invalid_transition");
   boolean both=people.checkRecorder(a,ask,src.get("proposedBy"),"approver_must_be_independent");
   if(!db.rows("SELECT 1 FROM "+S+"supplier_credits WHERE "+(claim?"claim_id":"movement_id")+"=?",id).isEmpty())throw new Violation("supplier_answer_already_recorded");
   UUID credit=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"supplier_credits(credit_id,cell_id,facility_id,"+(claim?"claim_id":"movement_id")+",outcome,credit_note_ref,recorded_by) VALUES (?,?,?,?,?,?,?)",
    credit,a.cell(),a.facility(),id,b.outcome(),ref,a.id());
   db.audit(a,key,claim?"SUPPLIER_CLAIM":"SUPPLIER_RETURN",id,"ANSWERED","APPROVED",b.outcome(),SecondPersonService.alone(both,m("creditId",credit.toString())));
   return new Reply(201,m("creditId",credit,claim?"claimId":"movementId",id,"outcome",b.outcome()));
  });
 }
}
