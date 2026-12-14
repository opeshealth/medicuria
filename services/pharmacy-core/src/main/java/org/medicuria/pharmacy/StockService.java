package org.medicuria.pharmacy;

import static org.medicuria.pharmacy.Db.S;
import static org.medicuria.pharmacy.Db.m;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.util.*;
import org.springframework.stereotype.Service;
import org.medicuria.pharmacy.Db.Reply;
import org.medicuria.pharmacy.Domain.*;

/** Medication batches and maker-checker stock movements (M13-S06, S07). Every quantity change is an immutable ledger entry. Separate from M22 by design. */
@Service
public class StockService {
 public record NewBatch(String productCode,String batchNo,String expiryDate,String unit){}
 public record Hold(String reason){}
 public record NewMovement(String movementType,UUID batchId,String locationCode,String quantity,String sourceRef,String reasonCode){}
 public record Decide(boolean approve,String note){}
 private static final Set<String> TYPES=Set.of("RECEIPT","RETURN","ADJUST_IN","ADJUST_OUT");
 private final Db db;
 public StockService(Db db){this.db=db;}

 public Reply createBatch(Actor a,UUID key,NewBatch b){
  a.require(Perm.STOCK_PROPOSE);
  String product=Domain.code(b.productCode(),"invalid_code");
  Domain.text(b.batchNo(),1,60,"invalid_text");Domain.text(b.unit(),1,20,"invalid_text");
  LocalDate expiry;
  try{expiry=LocalDate.parse(b.expiryDate());}catch(RuntimeException e){throw new Violation("invalid_text");}
  return db.command(a,key,"batch.create",b,()->{
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"batches(batch_id,cell_id,facility_id,product_code,batch_no,expiry_date,unit,created_by) VALUES (?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),product,b.batchNo(),expiry,b.unit(),a.id());
   db.audit(a,key,"BATCH",id,"CREATED",null,"ACTIVE",m("productCode",product));
   return new Reply(201,m("batchId",id,"status","ACTIVE"));
  });
 }

 /** Moves a batch out of use. One person may do this: it only ever removes stock from use. */
 public Reply quarantine(Actor a,UUID key,UUID batch,Hold b){
  a.require(Perm.STOCK_PROPOSE);Domain.text(b.reason(),3,200,"invalid_text");
  return db.command(a,key,"batch.quarantine",List.of(batch,b),()->{
   String from=status(batch);
   if(!"ACTIVE".equals(from))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"batches SET status='QUARANTINED',status_reason=?,quarantined_by=?,quarantine_released_by=NULL,row_version=row_version+1 WHERE batch_id=?",b.reason(),a.id(),batch);
   db.audit(a,key,"BATCH",batch,"QUARANTINED",from,"QUARANTINED",m());
   return new Reply(200,m("batchId",batch,"status","QUARANTINED"));
  });
 }

 /** Returns a batch to use: must be a different person from the one who quarantined it. */
 public Reply releaseQuarantine(Actor a,UUID key,UUID batch){
  a.require(Perm.STOCK_APPROVE);
  return db.command(a,key,"batch.release",batch,()->{
   Map<String,Object> row=db.one("SELECT status,quarantined_by FROM "+S+"batches WHERE batch_id=? FOR UPDATE",batch);
   if(!"QUARANTINED".equals(row.get("status")))throw new Violation("invalid_transition");
   if(a.id().equals(row.get("quarantinedBy")))throw new Violation("approver_must_be_independent");
   db.jdbc.update("UPDATE "+S+"batches SET status='ACTIVE',status_reason=NULL,quarantine_released_by=?,row_version=row_version+1 WHERE batch_id=?",a.id(),batch);
   db.audit(a,key,"BATCH",batch,"QUARANTINE_RELEASED","QUARANTINED","ACTIVE",m());
   return new Reply(200,m("batchId",batch,"status","ACTIVE"));
  });
 }

 public Reply recall(Actor a,UUID key,UUID batch,Hold b){
  a.require(Perm.STOCK_PROPOSE);Domain.text(b.reason(),3,200,"invalid_text");
  return db.command(a,key,"batch.recall",List.of(batch,b),()->{
   String from=status(batch);
   if("RECALLED".equals(from))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"batches SET status='RECALLED',status_reason=?,row_version=row_version+1 WHERE batch_id=?",b.reason(),batch);
   db.audit(a,key,"BATCH",batch,"RECALLED",from,"RECALLED",m());
   return new Reply(200,m("batchId",batch,"status","RECALLED"));
  });
 }
 private String status(UUID batch){return (String)db.one("SELECT status FROM "+S+"batches WHERE batch_id=? FOR UPDATE",batch).get("status");}

 public Reply proposeMovement(Actor a,UUID key,NewMovement b){
  a.require(Perm.STOCK_PROPOSE);
  if(b.movementType()==null||!TYPES.contains(b.movementType()))throw new Violation("invalid_code");
  if(b.batchId()==null)throw new Violation("malformed_request");
  BigDecimal q=Domain.qty(b.quantity());
  String location=Domain.code(b.locationCode(),"invalid_code");
  Domain.text(b.sourceRef(),1,120,"invalid_text");
  Domain.code(b.reasonCode(),"invalid_code");
  return db.command(a,key,"movement.propose",b,()->{
   Map<String,Object> cfg=db.activeConfig("MOVEMENT_REASONS",b.movementType(),"movement_reasons_not_configured");
   Object codes=db.map(cfg.get("body")).get("codes");
   if(!(codes instanceof List<?> l)||!l.contains(b.reasonCode()))throw new Violation("reason_not_configured");
   db.one("SELECT batch_id FROM "+S+"batches WHERE batch_id=?",b.batchId());
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"movement_requests(movement_id,cell_id,facility_id,movement_type,batch_id,location_code,quantity,source_ref,reason_code,reason_config_id,status,proposed_by) VALUES (?,?,?,?,?,?,?,?,?,?,'PROPOSED',?)",
    id,a.cell(),a.facility(),b.movementType(),b.batchId(),location,q,b.sourceRef(),b.reasonCode(),Db.uuid(cfg.get("configId")),a.id());
   db.audit(a,key,"MOVEMENT",id,"PROPOSED",null,"PROPOSED",m("type",b.movementType()));
   return new Reply(201,m("movementId",id,"status","PROPOSED"));
  });
 }

 public Reply decideMovement(Actor a,UUID key,UUID id,Decide b){
  a.require(Perm.STOCK_APPROVE);
  return db.command(a,key,"movement.decide",List.of(id,b),()->{
   Map<String,Object> mv=db.one("SELECT movement_type,batch_id,location_code,quantity,status,proposed_by FROM "+S+"movement_requests WHERE movement_id=? FOR UPDATE",id);
   if(a.id().equals(mv.get("proposedBy")))throw new Violation("approver_must_be_independent");
   if(!"PROPOSED".equals(mv.get("status")))throw new Violation("invalid_transition");
   String to=b.approve()?"APPROVED":"REJECTED";
   db.jdbc.update("UPDATE "+S+"movement_requests SET status=?,decided_by=?,decided_at=?,decision_note=?,row_version=row_version+1 WHERE movement_id=?",to,a.id(),db.ts(db.now()),b.note(),id);
   if(b.approve()){
    BigDecimal q=new BigDecimal(mv.get("quantity").toString());
    String type=(String)mv.get("movementType");
    UUID batch=Db.uuid(mv.get("batchId"));String loc=(String)mv.get("locationCode");
    if("ADJUST_OUT".equals(type)){
     var bal=db.rows("SELECT on_hand,reserved FROM "+S+"stock_balances WHERE batch_id=? AND location_code=? FOR UPDATE",batch,loc);
     if(bal.isEmpty()||new BigDecimal(bal.getFirst().get("onHand").toString()).subtract(new BigDecimal(bal.getFirst().get("reserved").toString())).compareTo(q)<0)throw new Violation("insufficient_unreserved_stock");
    }
    db.jdbc.update("INSERT INTO "+S+"stock_ledger(entry_id,cell_id,facility_id,batch_id,location_code,entry_type,on_hand_delta,reserved_delta,movement_id,actor_id) VALUES (?,?,?,?,?,?,?,0,?,?)",
     UUID.randomUUID(),a.cell(),a.facility(),batch,loc,type,"ADJUST_OUT".equals(type)?q.negate():q,id,a.id());
   }
   db.audit(a,key,"MOVEMENT",id,to,"PROPOSED",to,m());
   return new Reply(200,m("movementId",id,"status",to));
  });
 }

 public List<Map<String,Object>> stock(Actor a){
  a.require(Perm.READ);
  return db.scoped(a,()->db.rows("SELECT b.batch_id,b.product_code,b.batch_no,b.expiry_date,b.unit,b.status,s.location_code,s.on_hand,s.reserved,(s.on_hand-s.reserved) AS available "+
   "FROM "+S+"batches b LEFT JOIN "+S+"stock_balances s ON s.cell_id=b.cell_id AND s.facility_id=b.facility_id AND s.batch_id=b.batch_id ORDER BY b.expiry_date,b.batch_id LIMIT 500"));
 }
 public Map<String,Object> batch(Actor a,UUID id){
  a.require(Perm.READ);
  return db.scoped(a,()->{
   Map<String,Object> out=new LinkedHashMap<>(db.one("SELECT batch_id,product_code,batch_no,expiry_date,unit,status,status_reason,quarantined_by,quarantine_released_by,created_by,created_at FROM "+S+"batches WHERE batch_id=?",id));
   out.put("balances",db.rows("SELECT location_code,on_hand,reserved FROM "+S+"stock_balances WHERE batch_id=? ORDER BY location_code",id));
   out.put("ledger",db.rows("SELECT entry_id,location_code,entry_type,on_hand_delta,reserved_delta,movement_id,dispense_id,actor_id,created_at FROM "+S+"stock_ledger WHERE batch_id=? ORDER BY created_at DESC LIMIT 200",id));
   return out;
  });
 }
 /** Every dispense drawn from one batch, handed-over ones with who received it (batch trace and recall). */
 public List<Map<String,Object>> dispensesOfBatch(Actor a,UUID batch){
  a.require(Perm.READ);
  return db.scoped(a,()->db.rows("SELECT d.dispense_id,d.order_ref,d.patient_ref,d.product_code,d.quantity,d.unit,d.status,d.reserved_at,b.batch_no,h.recipient_ref,h.actor_id AS handed_over_by,h.witness_id,h.occurred_at AS handed_over_at FROM "+S+"dispenses d JOIN "+S+"batches b ON b.cell_id=d.cell_id AND b.facility_id=d.facility_id AND b.batch_id=d.batch_id LEFT JOIN "+S+"handovers h ON h.cell_id=d.cell_id AND h.facility_id=d.facility_id AND h.dispense_id=d.dispense_id WHERE d.batch_id=? ORDER BY d.reserved_at DESC LIMIT 200",batch));
 }
 public List<Map<String,Object>> movements(Actor a){
  a.require(Perm.READ);
  return db.scoped(a,()->db.rows("SELECT r.movement_id,r.movement_type,r.batch_id,b.batch_no,b.product_code,r.location_code,r.quantity,r.source_ref,r.reason_code,r.status,r.proposed_by,r.proposed_at,r.decided_by,r.decided_at FROM "+S+"movement_requests r JOIN "+S+"batches b ON b.cell_id=r.cell_id AND b.facility_id=r.facility_id AND b.batch_id=r.batch_id ORDER BY (r.status<>'PROPOSED'),r.proposed_at DESC LIMIT 200"));
 }
}
