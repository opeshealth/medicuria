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
 /** Why the batch may be used again. Optional in the contract so an older caller still works; the drawn screen requires it. */
 public record ReleaseQuarantine(String reason){}
 /**
  * The last five are for a RETURN only. dispenseId: it starts from what was given; otherwise patientRef and returnCondition say whose it is and its state.
  * Without an outcome the hospital's default applies, and quarantine for one that is damaged or not known. refundAsked: billing takes it off the bill.
  */
 public record NewMovement(String movementType,UUID batchId,String locationCode,String quantity,String sourceRef,String reasonCode,UUID dispenseId,String returnOutcome,String returnCondition,UUID patientRef,Boolean refundAsked){
  public NewMovement(String movementType,UUID batchId,String locationCode,String quantity,String sourceRef,String reasonCode,UUID dispenseId,String returnOutcome){this(movementType,batchId,locationCode,quantity,sourceRef,reasonCode,dispenseId,returnOutcome,null,null,null);}
  public NewMovement(String movementType,UUID batchId,String locationCode,String quantity,String sourceRef,String reasonCode){this(movementType,batchId,locationCode,quantity,sourceRef,reasonCode,null,null);}
 }
 /**
  * The decision of a stock movement. witnessId and witnessProof: who stands beside the destruction of a controlled medicine, and the sign-in service's proof that
  * they typed their own staff ID and PIN for this movement ({@link WitnessPin}).
  */
 public record DecideMovement(boolean approve,String note,UUID witnessId,String witnessProof){
  /** What a repeated request is compared with: a new PIN gives another proof of the same decision. */
  DecideMovement request(){return new DecideMovement(approve,note,witnessId,null);}
 }
 public record Decide(boolean approve,String note){}
 public record UseFirst(boolean useFirst,String reason){}
 public record SupplierReturn(String quantity,String locationCode,String supplierRef,String reasonCode,String reason){}
 public record NewTransfer(UUID batchId,String sourceLocationCode,String destinationLocationCode,String quantity,String reason){}
 private static final Set<String> TYPES=Set.of("RECEIPT","RETURN","ADJUST_IN","ADJUST_OUT");
 /** Settings of kind DISPENSING. QUARANTINE_PLACES: the only places an expired, recalled or quarantined batch may be moved to. RETURN_DEFAULT: what happens to a returned medicine when nobody chooses. */
 public static final String QUARANTINE_PLACES="QUARANTINE_PLACES",RETURN_DEFAULT="RETURN_DEFAULT";
 static final Set<String> RETURN_OUTCOMES=Set.of("BACK_TO_STOCK","DESTROY");
 /** A returned medicine that may be put back only when closed and well kept; every other one waits in the quarantine place, or is destroyed. */
 static final String QUARANTINE="QUARANTINE",SEALED_GOOD="SEALED_GOOD";
 static final Set<String> RETURN_CONDITIONS=Set.of(SEALED_GOOD,"DAMAGED","UNKNOWN");
 private List<String> quarantinePlaces(){return settingCodes(QUARANTINE_PLACES,List.of("QUARANTINE"));}
 /** The hospital's list for one setting, or the shipped one while it has none. */
 private List<String> settingCodes(String key,List<String> otherwise){
  var found=db.rows("SELECT body FROM "+S+"governed_config_versions WHERE kind=? AND config_key=? AND status='ACTIVE'",DispenseService.DISPENSING_KIND,key);
  return found.size()==1&&db.map(found.getFirst().get("body")).get("codes") instanceof List<?> l&&!l.isEmpty()?l.stream().map(String::valueOf).toList():otherwise;
 }
 /** A batch that may not be given may not travel to a ward or a cupboard either: only to a quarantine place. The row is locked, so a recall and a transfer are ordered. */
 private void movable(UUID batch,String destination){
  Map<String,Object> b=db.one("SELECT status,expiry_date>? AS in_date FROM "+S+"batches WHERE batch_id=? FOR SHARE",db.today(),batch);
  if("ACTIVE".equals(b.get("status"))&&Boolean.TRUE.equals(b.get("inDate")))return;
  if(quarantinePlaces().contains(destination))return;
  throw new Violation("RECALLED".equals(b.get("status"))?"batch_recalled":"ACTIVE".equals(b.get("status"))?"batch_expired":"batch_quarantined");
 }
 private final Db db;private final MedicineList medicines;private final SecondPersonService people;private final WitnessPin witnesses;
 public StockService(Db db,org.springframework.beans.factory.ObjectProvider<MedicineList> medicines,org.springframework.beans.factory.ObjectProvider<WitnessPin> witnesses,SecondPersonService people){
  this.people=people;this.db=db;this.medicines=medicines.getIfAvailable(()->MedicineList.NONE);this.witnesses=witnesses.getIfAvailable(()->WitnessPin.NONE);
 }

 /**
  * Registers a batch under the medicines-list entry in force, the code prescriptions carry. A product code is turned into that entry here; one that names
  * two medicines is refused, so the person chooses the medicine. The same lot already saved under another code of this medicine is refused as a duplicate.
  */
 public Reply createBatch(Actor a,UUID key,NewBatch b){
  a.require(Perm.STOCK_PROPOSE);
  String given=Domain.code(b.productCode(),"invalid_code");
  Domain.text(b.batchNo(),1,60,"invalid_text");Domain.text(b.unit(),1,20,"invalid_text");
  LocalDate expiry;
  try{expiry=LocalDate.parse(b.expiryDate());}catch(RuntimeException e){throw new Violation("invalid_text");}
  // Read before the transaction opens: no database lock waits for another service.
  List<MedicineCodes.Entry> list=medicines.entries(a);
  return db.command(a,key,"batch.create",b,()->{
   String product=MedicineCodes.toSave(list,given);
   List<String> codes=MedicineCodes.match(list,product).codes();
   List<Object> args=new ArrayList<>(codes);args.add(b.batchNo());
   if(!db.rows("SELECT 1 FROM "+S+"batches WHERE product_code IN ("+String.join(",",Collections.nCopies(codes.size(),"?"))+") AND batch_no=? LIMIT 1",args.toArray()).isEmpty())throw new Violation("duplicate_record");
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"batches(batch_id,cell_id,facility_id,product_code,batch_no,expiry_date,unit,created_by) VALUES (?,?,?,?,?,?,?,?)",id,a.cell(),a.facility(),product,b.batchNo(),expiry,b.unit(),a.id());
   db.audit(a,key,"BATCH",id,"CREATED",null,"ACTIVE",product.equals(given)?m("productCode",product):m("productCode",product,"givenCode",given));
   return new Reply(201,m("batchId",id,"status","ACTIVE"));
  });
 }

 /** Moves a batch out of use. One person may do this: it only ever removes stock from use. */
 public Reply quarantine(Actor a,UUID key,UUID batch,Hold b){
  a.require(Perm.STOCK_PROPOSE);Domain.text(b.reason(),3,200,"invalid_text");
  return db.command(a,key,"batch.quarantine",List.of(batch,b),()->{
   String from=status(batch);
   if(!"ACTIVE".equals(from))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"batches SET status='QUARANTINED',status_reason=?,quarantined_by=?,quarantine_released_by=NULL,quarantine_release_reason=NULL,row_version=row_version+1 WHERE batch_id=?",b.reason(),a.id(),batch);
   db.audit(a,key,"BATCH",batch,"QUARANTINED",from,"QUARANTINED",m());
   return new Reply(200,m("batchId",batch,"status","QUARANTINED"));
  });
 }

 /** Returns a batch to use: a different person from the one who quarantined it, unless the hospital says one is enough. The reason is kept on the batch and in the audit record. */
 public Reply releaseQuarantine(Actor a,UUID key,UUID batch){return releaseQuarantine(a,key,batch,null);}
 /** Puts a batch back into use. Never a recalled batch; by the person who quarantined it only where the hospital says one person is enough. */
 public Reply releaseQuarantine(Actor a,UUID key,UUID batch,ReleaseQuarantine b){
  people.mayDecide(a,SecondPersonService.STOCK,Perm.STOCK_APPROVE);
  String reason=b==null||b.reason()==null||b.reason().isBlank()?null:Domain.text(b.reason(),3,200,"invalid_text").strip();
  var ask=people.ask(a,SecondPersonService.STOCK);
  return db.command(a,key,"batch.release",reason==null?batch:List.of(batch,reason),()->{
   Map<String,Object> row=db.one("SELECT status,quarantined_by FROM "+S+"batches WHERE batch_id=? FOR UPDATE",batch);
   // Recalled while it was in quarantine: it never goes back to use, and the person is told so (the database refuses it too, V011).
   if("RECALLED".equals(row.get("status")))throw new Violation("batch_recalled");
   if(!"QUARANTINED".equals(row.get("status")))throw new Violation("invalid_transition");
   boolean both=people.check(a,ask,row.get("quarantinedBy"),"approver_must_be_independent",()->List.of(batch));
   db.jdbc.update("UPDATE "+S+"batches SET status='ACTIVE',status_reason=NULL,quarantine_released_by=?,quarantine_release_reason=?,row_version=row_version+1 WHERE batch_id=?",a.id(),reason,batch);
   db.audit(a,key,"BATCH",batch,"QUARANTINE_RELEASED","QUARANTINED","ACTIVE",SecondPersonService.alone(both,reason==null?m():m("reason",reason)));
   return new Reply(200,m("batchId",batch,"status","ACTIVE"));
  });
 }

 /** Recalls a batch at once, by one person: it can no longer be given. A recall is final. */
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

 /**
  * Asks for a stock receipt, correction or return. The stock does not change before another person approves. A return in doubt cannot go back on the
  * shelf.
  */
 public Reply proposeMovement(Actor a,UUID key,NewMovement b){
  a.require(Perm.STOCK_PROPOSE);
  if(b.movementType()==null||!TYPES.contains(b.movementType()))throw new Violation("invalid_code");
  if(b.batchId()==null)throw new Violation("malformed_request");
  BigDecimal q=Domain.qty(b.quantity());
  String location=Domain.code(b.locationCode(),"invalid_code");
  Domain.text(b.sourceRef(),1,120,"invalid_text");
  Domain.code(b.reasonCode(),"invalid_code");
  boolean other=!"RETURN".equals(b.movementType()),refund=Boolean.TRUE.equals(b.refundAsked());
  if(other&&(b.dispenseId()!=null||b.returnOutcome()!=null||b.returnCondition()!=null||b.patientRef()!=null||refund))throw new Violation("malformed_request");
  if(b.returnOutcome()!=null&&!QUARANTINE.equals(b.returnOutcome())&&!RETURN_OUTCOMES.contains(b.returnOutcome()))throw new Violation("invalid_code");
  if(b.returnCondition()!=null&&!RETURN_CONDITIONS.contains(b.returnCondition()))throw new Violation("invalid_code");
  // Without a supply nothing says whose medicine it is or how it was kept: both are asked. Money is only given back on a supply that was billed.
  if(!other&&b.dispenseId()==null&&(b.patientRef()==null||b.returnCondition()==null||refund))throw new Violation("return_details_required");
  boolean doubtful=b.returnCondition()!=null&&!SEALED_GOOD.equals(b.returnCondition());
  if(doubtful&&"BACK_TO_STOCK".equals(b.returnOutcome()))throw new Violation("return_not_for_stock");
  return db.command(a,key,"movement.propose",b,()->{
   Map<String,Object> cfg=db.activeConfig("MOVEMENT_REASONS",b.movementType(),"movement_reasons_not_configured");
   Object codes=db.map(cfg.get("body")).get("codes");
   if(!(codes instanceof List<?> l)||!l.contains(b.reasonCode()))throw new Violation("reason_not_configured");
   db.one("SELECT batch_id FROM "+S+"batches WHERE batch_id=?",b.batchId());
   String outcome=b.returnOutcome();
   if(b.dispenseId()!=null){
    Map<String,Object> d=db.one("SELECT status,batch_id,quantity FROM "+S+"dispenses WHERE dispense_id=? FOR UPDATE",b.dispenseId());
    if(!Set.of("HANDED_OVER","RECONCILED").contains((String)d.get("status")))throw new Violation("not_handed_over");
    if(!b.batchId().equals(Db.uuid(d.get("batchId"))))throw new Violation("return_batch_mismatch");
    BigDecimal back=db.jdbc.queryForObject("SELECT coalesce(sum(quantity),0) FROM "+S+"movement_requests WHERE dispense_id=? AND status<>'REJECTED'",BigDecimal.class,b.dispenseId());
    if(back.add(q).compareTo(new BigDecimal(d.get("quantity").toString()))>0)throw new Violation("return_more_than_given",List.of(new BigDecimal(d.get("quantity").toString()).subtract(back).toPlainString()));
   }
   if(outcome==null&&!other)outcome=doubtful?QUARANTINE:settingCodes(RETURN_DEFAULT,List.of("DESTROY")).getFirst();
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"movement_requests(movement_id,cell_id,facility_id,movement_type,batch_id,location_code,quantity,source_ref,reason_code,reason_config_id,status,proposed_by,dispense_id,return_outcome,return_condition,return_patient_ref,refund_asked) VALUES (?,?,?,?,?,?,?,?,?,?,'PROPOSED',?,?,?,?,?,?)",
    id,a.cell(),a.facility(),b.movementType(),b.batchId(),location,q,b.sourceRef(),b.reasonCode(),Db.uuid(cfg.get("configId")),a.id(),b.dispenseId(),outcome,b.returnCondition(),b.patientRef(),refund);
   db.audit(a,key,"MOVEMENT",id,"PROPOSED",null,"PROPOSED",outcome==null?m("type",b.movementType()):m("type",b.movementType(),"returnOutcome",outcome,"returnCondition",String.valueOf(b.returnCondition()),"refundAsked",refund));
   return new Reply(201,outcome==null?m("movementId",id,"status","PROPOSED"):m("movementId",id,"status","PROPOSED","returnOutcome",outcome));
  });
 }

 /** Whether approving this movement destroys the medicine: a return that is not put back, or a removal for damage, expiry or a reason not known to be harmless (V1589). */
 private boolean destroys(UUID movement){
  return !db.rows("SELECT 1 FROM "+S+"movement_requests r WHERE r.movement_id=? AND "+DESTROYS,movement).isEmpty();
 }
 private static final String DESTROYS=S+"movement_destroys(r.cell_id,r.facility_id,r.movement_id,r.movement_type,r.return_outcome,r.reason_code)";
 /**
  * The witness of a destruction; null without one. A controlled medicine is never destroyed without (owner's safety rules: not a setting), and the witness is
  * neither the person who wrote the removal nor the one who approves it. Answers the hash of their proof. The database asks for the same (V1589).
  */
 private String witnessed(Actor a,UUID movement,Object writer,boolean needed,DecideMovement b){
  if(b.witnessId()==null){if(needed)throw new Violation("witness_required");return null;}
  if(a.id().equals(b.witnessId())||b.witnessId().equals(Db.uuid(writer)))throw new Violation("witness_must_be_independent");
  if(b.witnessProof()==null)throw new Violation("witness_not_confirmed");
  return witnesses.verify(b.witnessProof(),b.witnessId(),WitnessPin.destructionHash(movement,a.id()),db.now());
 }
 /** Another person approves or refuses (or the same one, where the hospital says one is enough); approval changes the stock and writes the ledger. A correction never takes stock that is reserved. */
 public Reply decideMovement(Actor a,UUID key,UUID id,Decide b){return decideMovement(a,key,id,new DecideMovement(b.approve(),b.note(),null,null));}
 /** The same with the witness of a destruction. */
 public Reply decideMovement(Actor a,UUID key,UUID id,DecideMovement b){
  people.mayDecide(a,SecondPersonService.STOCK,Perm.STOCK_APPROVE);
  var ask=people.ask(a,SecondPersonService.STOCK);
  boolean gone=b.approve()&&db.scoped(a,()->destroys(id));
  var list=!gone?null:ask.list()!=null?ask.list():people.medicinesList(a);
  return db.command(a,key,"movement.decide",List.of(id,b.request()),()->{
   Map<String,Object> mv=db.one("SELECT movement_type,batch_id,location_code,quantity,status,proposed_by,return_outcome FROM "+S+"movement_requests WHERE movement_id=? FOR UPDATE",id);
   boolean both=people.check(a,ask,mv.get("proposedBy"),"approver_must_be_independent",()->List.of(Db.uuid(mv.get("batchId"))));
   if(!"PROPOSED".equals(mv.get("status")))throw new Violation("invalid_transition");
   String to=b.approve()?"APPROVED":"REJECTED";
   Boolean controlled=gone?people.everControlled(a,list,Db.uuid(mv.get("batchId"))):null;
   String proof=b.approve()?witnessed(a,id,mv.get("proposedBy"),Boolean.TRUE.equals(controlled),b):null;
   var now=db.ts(db.now());
   db.jdbc.update("UPDATE "+S+"movement_requests SET status=?,decided_by=?,decided_at=?,decision_note=?,controlled_medicine=?,witness_id=?,witness_proof_hash=?,witnessed_at=?,row_version=row_version+1 WHERE movement_id=?",
    to,a.id(),now,b.note(),controlled,proof==null?null:b.witnessId(),proof,proof==null?null:now,id);
   // A returned medicine that is to be destroyed is written down and approved, but never becomes stock again.
   if(b.approve()&&!"DESTROY".equals(mv.get("returnOutcome"))){
    BigDecimal q=new BigDecimal(mv.get("quantity").toString());
    String type=(String)mv.get("movementType");
    UUID batch=Db.uuid(mv.get("batchId"));
    // A return in doubt is kept apart: it enters the quarantine place, never the shelf it came from.
    String loc=QUARANTINE.equals(mv.get("returnOutcome"))?quarantinePlaces().getFirst():(String)mv.get("locationCode");
    if("ADJUST_OUT".equals(type)){
     var bal=db.rows("SELECT on_hand,reserved FROM "+S+"stock_balances WHERE batch_id=? AND location_code=? FOR UPDATE",batch,loc);
     if(bal.isEmpty()||new BigDecimal(bal.getFirst().get("onHand").toString()).subtract(new BigDecimal(bal.getFirst().get("reserved").toString())).compareTo(q)<0)throw new Violation("insufficient_unreserved_stock");
    }
    db.jdbc.update("INSERT INTO "+S+"stock_ledger(entry_id,cell_id,facility_id,batch_id,location_code,entry_type,on_hand_delta,reserved_delta,movement_id,actor_id) VALUES (?,?,?,?,?,?,?,0,?,?)",
     UUID.randomUUID(),a.cell(),a.facility(),batch,loc,type,"ADJUST_OUT".equals(type)?q.negate():q,id,a.id());
   }
   db.audit(a,key,"MOVEMENT",id,to,"PROPOSED",to,SecondPersonService.alone(both,proof==null?m():m("witnessId",b.witnessId().toString(),"witnessConfirmedBy","PIN")));
   return new Reply(200,m("movementId",id,"status",to));
  });
 }

 /** FEFO priority mark (drawn: "Move to use first"): the batch is reserved before other batches when it is marked. Reason required to mark; marking an inactive batch is refused. */
 public Reply setUseFirst(Actor a,UUID key,UUID batch,UseFirst b){
  a.require(Perm.STOCK_PROPOSE);
  String reason=b.useFirst()?Domain.text(b.reason(),3,200,"invalid_text"):(b.reason()==null||b.reason().isBlank()?null:Domain.text(b.reason(),3,200,"invalid_text"));
  return db.command(a,key,"batch.use_first",List.of(batch,b),()->{
   Map<String,Object> row=db.one("SELECT status FROM "+S+"batches WHERE batch_id=? FOR UPDATE",batch);
   if(!"ACTIVE".equals(row.get("status")))throw new Violation("invalid_transition");
   db.jdbc.update("UPDATE "+S+"batches SET use_first=?,use_first_reason=?,use_first_by=?,use_first_at=?,row_version=row_version+1 WHERE batch_id=?",
    b.useFirst(),b.useFirst()?reason:null,b.useFirst()?a.id():null,b.useFirst()?db.ts(db.now()):null,batch);
   db.audit(a,key,"BATCH",batch,b.useFirst()?"USE_FIRST_SET":"USE_FIRST_REMOVED","ACTIVE","ACTIVE",m("useFirst",b.useFirst()));
   return new Reply(200,m("batchId",batch,"useFirst",b.useFirst()));
  });
 }

 /** Return to supplier, as drawn: proposed like any stock movement (ADJUST_OUT with the hospital's reason codes); a different person decides and only then does stock fall. */
 public Reply returnToSupplier(Actor a,UUID key,UUID batch,SupplierReturn b){
  a.require(Perm.STOCK_PROPOSE);
  BigDecimal q=Domain.qty(b.quantity());
  String location=Domain.code(b.locationCode(),"invalid_code");
  Domain.text(b.supplierRef(),1,120,"invalid_text");Domain.code(b.reasonCode(),"invalid_code");Domain.text(b.reason(),3,400,"invalid_text");
  return db.command(a,key,"batch.return_supplier",List.of(batch,b),()->{
   Map<String,Object> cfg=db.activeConfig("MOVEMENT_REASONS","ADJUST_OUT","movement_reasons_not_configured");
   Object codes=db.map(cfg.get("body")).get("codes");
   if(!(codes instanceof List<?> l)||!l.contains(b.reasonCode()))throw new Violation("reason_not_configured");
   db.one("SELECT batch_id FROM "+S+"batches WHERE batch_id=?",batch);
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"movement_requests(movement_id,cell_id,facility_id,movement_type,batch_id,location_code,quantity,source_ref,reason_code,reason_config_id,status,proposed_by) VALUES (?,?,?,?,?,?,?,?,?,?,'PROPOSED',?)",
    id,a.cell(),a.facility(),"ADJUST_OUT",batch,location,q,b.supplierRef().strip(),b.reasonCode(),Db.uuid(cfg.get("configId")),a.id());
   db.audit(a,key,"MOVEMENT",id,"PROPOSED",null,"PROPOSED",m("type","RETURN_TO_SUPPLIER","supplierRef",b.supplierRef().strip(),"reason",b.reason().strip()));
   return new Reply(201,m("movementId",id,"batchId",batch,"status","PROPOSED","quantity",q.toPlainString()));
  });
 }

 /** Move between stores: the pharmacy's own locations (the location codes balances already carry), maker-checker like movements. Approval writes TRANSFER_OUT/TRANSFER_IN ledger entries; the batch total does not change. */
 public Reply proposeTransfer(Actor a,UUID key,NewTransfer b){
  a.require(Perm.STOCK_PROPOSE);
  if(b.batchId()==null)throw new Violation("malformed_request");
  String source=Domain.code(b.sourceLocationCode(),"invalid_code"),dest=Domain.code(b.destinationLocationCode(),"invalid_code");
  if(source.equals(dest))throw new Violation("transfer_same_location");
  BigDecimal q=Domain.qty(b.quantity());Domain.text(b.reason(),3,400,"invalid_text");
  return db.command(a,key,"transfer.propose",b,()->{
   movable(b.batchId(),dest);
   UUID id=UUID.randomUUID();
   db.jdbc.update("INSERT INTO "+S+"stock_transfers(transfer_id,cell_id,facility_id,batch_id,source_location_code,destination_location_code,quantity,reason,status,proposed_by) VALUES (?,?,?,?,?,?,?,?,'PROPOSED',?)",
    id,a.cell(),a.facility(),b.batchId(),source,dest,q,b.reason().strip(),a.id());
   db.audit(a,key,"TRANSFER",id,"PROPOSED",null,"PROPOSED",m("from",source,"to",dest));
   return new Reply(201,m("transferId",id,"status","PROPOSED"));
  });
 }
 /** Another person approves or refuses a move between two places. The batch and the free stock are checked again at this moment. */
 public Reply decideTransfer(Actor a,UUID key,UUID id,Decide b){
  people.mayDecide(a,SecondPersonService.STOCK,Perm.STOCK_APPROVE);
  if(b.note()!=null&&b.note().length()>400)throw new Violation("invalid_text");
  var ask=people.ask(a,SecondPersonService.STOCK);
  return db.command(a,key,"transfer.decide",List.of(id,b),()->{
   Map<String,Object> t=db.one("SELECT batch_id,source_location_code,destination_location_code,quantity,status,proposed_by FROM "+S+"stock_transfers WHERE transfer_id=? FOR UPDATE",id);
   boolean both=people.check(a,ask,t.get("proposedBy"),"approver_must_be_independent",()->List.of(Db.uuid(t.get("batchId"))));
   if(!"PROPOSED".equals(t.get("status")))throw new Violation("invalid_transition");
   String to=b.approve()?"APPROVED":"REJECTED";
   BigDecimal q=new BigDecimal(t.get("quantity").toString());
   UUID batch=Db.uuid(t.get("batchId"));String source=(String)t.get("sourceLocationCode"),dest=(String)t.get("destinationLocationCode");
   if(b.approve()){
    movable(batch,dest); // it may have expired or been recalled since it was asked for
    var bal=db.rows("SELECT on_hand,reserved FROM "+S+"stock_balances WHERE batch_id=? AND location_code=? FOR UPDATE",batch,source);
    if(bal.isEmpty()||new BigDecimal(bal.getFirst().get("onHand").toString()).subtract(new BigDecimal(bal.getFirst().get("reserved").toString())).compareTo(q)<0)throw new Violation("insufficient_unreserved_stock");
   }
   db.jdbc.update("UPDATE "+S+"stock_transfers SET status=?,decided_by=?,decided_at=?,decision_note=?,row_version=row_version+1 WHERE transfer_id=?",to,a.id(),db.ts(db.now()),b.note(),id);
   if(b.approve()){
    db.jdbc.update("INSERT INTO "+S+"stock_ledger(entry_id,cell_id,facility_id,batch_id,location_code,entry_type,on_hand_delta,reserved_delta,transfer_id,actor_id) VALUES (?,?,?,?,?, 'TRANSFER_OUT',?,0,?,?)",
     UUID.randomUUID(),a.cell(),a.facility(),batch,source,q.negate(),id,a.id());
    db.jdbc.update("INSERT INTO "+S+"stock_ledger(entry_id,cell_id,facility_id,batch_id,location_code,entry_type,on_hand_delta,reserved_delta,transfer_id,actor_id) VALUES (?,?,?,?,?, 'TRANSFER_IN',?,0,?,?)",
     UUID.randomUUID(),a.cell(),a.facility(),batch,dest,q,id,a.id());
   }
   db.audit(a,key,"TRANSFER",id,to,"PROPOSED",to,SecondPersonService.alone(both,m()));
   return new Reply(200,m("transferId",id,"status",to));
  });
 }
 /** Every transfer waiting for a second person, then the 200 latest decided ones. A person who reads by a picked job sees the waiting ones only. */
 public List<Map<String,Object>> transfers(Actor a){
  boolean all=people.readsAll(a,SecondPersonService.STOCK,Perm.READ);
  return db.scoped(a,()->db.rows("SELECT t.transfer_id,t.batch_id,b.batch_no,b.product_code,t.source_location_code,t.destination_location_code,t.quantity,t.reason,t.status,t.proposed_by,t.proposed_at,t.decided_by,t.decided_at,t.decision_note FROM "+S+"stock_transfers t JOIN "+S+"batches b ON b.cell_id=t.cell_id AND b.facility_id=t.facility_id AND b.batch_id=t.batch_id WHERE t.status='PROPOSED' OR ? AND t.transfer_id IN (SELECT x.transfer_id FROM "+S+"stock_transfers x WHERE x.status<>'PROPOSED' ORDER BY x.proposed_at DESC LIMIT 200) ORDER BY (t.status<>'PROPOSED'),t.proposed_at DESC",all));
 }

 /**
  * Every batch with its balances. productCode is the code the batch was saved with and never changes. medicineCodes: every code certain to name the same medicine,
  * so a screen finds the batch for a prescription. medicineCandidates: when the saved code names more than one medicine, the entries that share it.
  */
 public List<Map<String,Object>> stock(Actor a){
  a.require(Perm.READ);
  List<MedicineCodes.Entry> list=medicines.entries(a);
  List<Map<String,Object>> rows=balances(a,list);
  Map<String,MedicineCodes.Match> known=new HashMap<>();
  for(Map<String,Object> r:rows){
   String code=(String)r.get("productCode");
   MedicineCodes.Match match=known.computeIfAbsent(code,c->MedicineCodes.match(list,c));
   r.put("medicineCodes",match.codes());
   // A batch saved with the entry id is certain even when its product code is shared.
   r.put("medicineCandidates",MedicineCodes.isEntryId(code)?List.of():match.rivals());
  }
  return rows;
 }
 private List<Map<String,Object>> balances(Actor a,List<MedicineCodes.Entry> list){
  return db.scoped(a,()->{
   List<Map<String,Object>> rows=db.whole("SELECT b.batch_id,b.product_code,b.batch_no,b.expiry_date,b.unit,b.status,b.use_first,b.use_first_reason,b.use_first_by,b.use_first_at,s.location_code,s.on_hand,s.reserved,(s.on_hand-s.reserved) AS available "+
    "FROM "+S+"batches b LEFT JOIN "+S+"stock_balances s ON s.cell_id=b.cell_id AND s.facility_id=b.facility_id AND s.batch_id=b.batch_id ORDER BY b.expiry_date,b.batch_id");
   Map<String,Map<String,Object>> references=MedicineReferenceService.inForceByCode(db,list);
   for(Map<String,Object> r:rows){
    Map<String,Object> reference=references.get((String)r.get("productCode"));
    r.put("reorderLevel",reference==null?null:reference.get("reorderLevel"));
   }
   return rows;
  });
 }
 /**
  * The pharmacy's own low stock (drawn "Low stock"): medicines whose usable stock is at or below the reorder level of the approved hospital reference.
  * Usable: an active batch that is not expired, without what is reserved. Different units are never added together: one line for each unit.
  * A medicine with a level and no batch at all is listed with 0. A medicine without an approved level is not judged.
  */
 public List<Map<String,Object>> lowStock(Actor a){
  a.require(Perm.READ);
  List<MedicineCodes.Entry> list=medicines.entries(a); // read with no transaction open
  return db.scoped(a,()->{
   Map<String,Map<String,Object>> references=MedicineReferenceService.inForceByCode(db,list);
   // What can be used, by the reference it belongs to and by unit.
   Map<String,Map<String,BigDecimal>> usable=new HashMap<>();
   for(Map<String,Object> u:db.whole("SELECT b.product_code,b.unit,coalesce(sum(CASE WHEN b.status='ACTIVE' AND b.expiry_date>? THEN s.on_hand-s.reserved ELSE 0 END),0) AS available FROM "+S+"batches b "+
     "LEFT JOIN "+S+"stock_balances s ON s.cell_id=b.cell_id AND s.facility_id=b.facility_id AND s.batch_id=b.batch_id GROUP BY b.product_code,b.unit",db.today())){
    Map<String,Object> reference=references.get((String)u.get("productCode"));
    if(reference!=null)usable.computeIfAbsent((String)reference.get("productCode"),k->new TreeMap<>()).merge((String)u.get("unit"),new BigDecimal(u.get("available").toString()),BigDecimal::add);
   }
   record Low(BigDecimal left,Map<String,Object> row){}
   List<Low> low=new ArrayList<>();
   Set<String> judged=new HashSet<>();
   for(Map<String,Object> r:references.values()){
    String code=(String)r.get("productCode");
    if(r.get("reorderLevel")==null||!judged.add(code))continue;
    BigDecimal level=new BigDecimal(r.get("reorderLevel").toString());
    Map<String,BigDecimal> units=new HashMap<>(usable.getOrDefault(code,Map.of()));
    if(units.isEmpty())units.put(null,BigDecimal.ZERO);
    units.forEach((unit,left)->{if(left.compareTo(level)<=0){
     Map<String,Object> row=new LinkedHashMap<>();
     row.put("productCode",code);row.put("medicineClass",r.get("medicineClass"));row.put("unit",unit);row.put("available",left.toPlainString());row.put("reorderLevel",r.get("reorderLevel"));
     low.add(new Low(left,row));}});
   }
   low.sort(Comparator.comparing(Low::left).thenComparing(x->(String)x.row().get("productCode")).thenComparing(x->String.valueOf(x.row().get("unit"))));
   return low.stream().map(Low::row).toList();
  });
 }
 /** One batch with its balances per location and its last 200 ledger entries. */
 public Map<String,Object> batch(Actor a,UUID id){
  a.require(Perm.READ);
  return db.scoped(a,()->{
   Map<String,Object> out=new LinkedHashMap<>(db.one("SELECT batch_id,product_code,batch_no,expiry_date,unit,status,status_reason,quarantined_by,quarantine_released_by,quarantine_release_reason,use_first,use_first_reason,use_first_by,use_first_at,created_by,created_at FROM "+S+"batches WHERE batch_id=?",id));
   out.put("balances",db.rows("SELECT location_code,on_hand,reserved FROM "+S+"stock_balances WHERE batch_id=? ORDER BY location_code",id));
   out.put("ledger",db.rows("SELECT entry_id,location_code,entry_type,on_hand_delta,reserved_delta,movement_id,dispense_id,actor_id,created_at FROM "+S+"stock_ledger WHERE batch_id=? ORDER BY created_at DESC LIMIT 200",id));
   return out;
  });
 }
 /** Every dispense drawn from one batch, handed-over ones with who received it (batch trace and recall), every dose taken from it on a ward, and every sale without a prescription (no patient; the customer's name and phone when they were given). The whole list or a refusal, never a cut one: a patient left out would not be warned. */
 public List<Map<String,Object>> dispensesOfBatch(Actor a,UUID batch){
  a.require(Perm.READ);
  return db.scoped(a,()->{
   List<Map<String,Object>> out=new ArrayList<>(supplies(batch));
   out.addAll(db.whole("SELECT NULL::uuid AS dispense_id,w.order_ref,w.patient_ref,b.product_code,w.quantity,w.unit,'WARD_USE' AS status,w.taken_at AS reserved_at,b.batch_no,NULL::varchar AS recipient_ref,w.taken_by AS handed_over_by,NULL::uuid AS witness_id,w.taken_at AS handed_over_at,w.location_code FROM "+S+"ward_stock_uses w JOIN "+S+"batches b ON b.cell_id=w.cell_id AND b.facility_id=w.facility_id AND b.batch_id=w.batch_id WHERE w.batch_id=? ORDER BY w.taken_at DESC",batch));
   out.addAll(db.whole("SELECT NULL::uuid AS dispense_id,NULL::uuid AS order_ref,NULL::uuid AS patient_ref,b.product_code,-l.on_hand_delta AS quantity,b.unit,'COUNTER_SALE' AS status,s.created_at AS reserved_at,b.batch_no,NULL::varchar AS recipient_ref,s.customer_name AS recipient_name,s.customer_phone AS recipient_phone,s.handed_over_by,NULL::uuid AS witness_id,s.handed_over_at,l.location_code,s.sale_id FROM "+S+"stock_ledger l JOIN "+S+"batches b ON b.cell_id=l.cell_id AND b.facility_id=l.facility_id AND b.batch_id=l.batch_id JOIN "+S+"counter_sales s ON s.cell_id=l.cell_id AND s.facility_id=l.facility_id AND s.sale_id=l.counter_sale_id WHERE l.batch_id=? AND l.entry_type='COUNTER_SALE' ORDER BY s.handed_over_at DESC",batch));
   // What a department received of this batch and still holds or used: its head warns the ward (no patient is known here).
   out.addAll(db.whole("SELECT NULL::uuid AS dispense_id,NULL::uuid AS order_ref,NULL::uuid AS patient_ref,b.product_code,-l.on_hand_delta AS quantity,b.unit,l.entry_type AS status,y.occurred_at AS reserved_at,b.batch_no,y.unit_code AS recipient_ref,l.actor_id AS handed_over_by,NULL::uuid AS witness_id,l.created_at AS handed_over_at,l.location_code FROM "+S+"stock_ledger l JOIN "+S+"batches b ON b.cell_id=l.cell_id AND b.facility_id=l.facility_id AND b.batch_id=l.batch_id JOIN "+S+"department_supplies y ON y.cell_id=l.cell_id AND y.facility_id=l.facility_id AND y.supply_id=l.department_supply_id WHERE l.batch_id=? AND l.entry_type='DEPT_SUPPLY' ORDER BY l.created_at DESC",batch));
   return out;
  });
 }
 private List<Map<String,Object>> supplies(UUID batch){
  return db.whole("SELECT d.dispense_id,d.order_ref,d.patient_ref,d.product_code,d.quantity,d.unit,d.status,d.reserved_at,b.batch_no,d.given_in_error_at,h.recipient_ref,h.recipient_name,h.recipient_phone,h.actor_id AS handed_over_by,h.witness_id,h.occurred_at AS handed_over_at FROM "+S+"dispenses d JOIN "+S+"batches b ON b.cell_id=d.cell_id AND b.facility_id=d.facility_id AND b.batch_id=d.batch_id LEFT JOIN "+S+"handovers h ON h.cell_id=d.cell_id AND h.facility_id=d.facility_id AND h.dispense_id=d.dispense_id WHERE d.batch_id=? ORDER BY d.reserved_at DESC",batch);
 }
 /** Medicines sent back to a supplier (drawn supplier profile, "Returns and claims"). A return is stored as an ADJUST_OUT movement; the audit row
  *  written with the proposal is what marks it as a return and keeps the reason, so the list is read from both. Read only. */
 public List<Map<String,Object>> supplierReturns(Actor a){
  a.require(Perm.READ);
  return db.scoped(a,()->db.rows("SELECT r.movement_id,r.batch_id,b.batch_no,b.product_code,r.location_code,r.quantity,b.unit,r.source_ref AS supplier_ref,r.reason_code,e.details->>'reason' AS reason,r.status,r.proposed_by,r.proposed_at,r.decided_by,r.decided_at FROM "+S+"movement_requests r "+
   "JOIN "+S+"audit_events e ON e.cell_id=r.cell_id AND e.facility_id=r.facility_id AND e.aggregate_type='MOVEMENT' AND e.aggregate_id=r.movement_id AND e.action='PROPOSED' AND e.details->>'type'='RETURN_TO_SUPPLIER' "+
   "JOIN "+S+"batches b ON b.cell_id=r.cell_id AND b.facility_id=r.facility_id AND b.batch_id=r.batch_id ORDER BY (r.status<>'PROPOSED'),r.proposed_at DESC LIMIT 200"));
 }
 /** Every movement waiting for a second person (an opening stock has one for each medicine, about 850), then the 200 latest decided ones. By a picked job: the waiting ones only, without the patient. */
 public List<Map<String,Object>> movements(Actor a){
  boolean all=people.readsAll(a,SecondPersonService.STOCK,Perm.READ);
  // witnessNeeded: the approval of this waiting movement must name a witness. The medicines list is read only where something waits to be destroyed.
  Set<UUID> waiting=new HashSet<>(db.scoped(a,()->db.rows("SELECT r.movement_id FROM "+S+"movement_requests r WHERE r.status='PROPOSED' AND "+DESTROYS).stream().map(r->Db.uuid(r.get("movementId"))).toList()));
  var list=waiting.isEmpty()?null:people.medicinesList(a);
  return db.scoped(a,()->{Map<UUID,Boolean> controlled=new HashMap<>();var rows=db.rows("SELECT r.movement_id,r.movement_type,r.batch_id,b.batch_no,b.product_code,r.location_code,r.quantity,r.source_ref,r.reason_code,r.dispense_id,r.return_outcome,r.return_condition,r.return_patient_ref,r.refund_asked,r.status,r.proposed_by,r.proposed_at,r.decided_by,r.decided_at,r.witness_id,r.witnessed_at,b.expiry_date,b.unit FROM "+S+"movement_requests r JOIN "+S+"batches b ON b.cell_id=r.cell_id AND b.facility_id=r.facility_id AND b.batch_id=r.batch_id WHERE r.status='PROPOSED' OR ? AND r.movement_id IN (SELECT x.movement_id FROM "+S+"movement_requests x WHERE x.status<>'PROPOSED' ORDER BY x.proposed_at DESC LIMIT 200) ORDER BY (r.status<>'PROPOSED'),r.proposed_at DESC",all);
   rows.forEach(r->r.put("witnessNeeded",waiting.contains(Db.uuid(r.get("movementId")))&&controlled.computeIfAbsent(Db.uuid(r.get("batchId")),x->people.everControlled(a,list,x))));
   if(!all)rows.forEach(r->r.put("returnPatientRef",null));
   return rows;});
 }
}
