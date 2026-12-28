package org.medicuria.operations;

import java.time.LocalDate;
import java.util.*;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M21 extension evidence: supplier quotations, conflict-of-interest declarations, returns to
 * supplier, supplier qualification documents and read-only procurement reports. Append-only,
 * scoped by OperationsStore.scoped (restricted role, FORCE RLS). No external system is contacted.
 */
@Service
public final class ProcurementExtService {
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 private final ProcurementService base;
 public ProcurementExtService(OperationsStore store,JdbcTemplate jdbc,ProcurementService base){
  this.store=Objects.requireNonNull(store);this.jdbc=Objects.requireNonNull(jdbc);this.base=Objects.requireNonNull(base);
 }
 public record QuotationRequest(UUID supplierRef,String quoteRef,long amountMinor,String currency,String validUntil,UUID commandId){}
 public record ConflictRequest(boolean conflict,String note,UUID commandId){}
 public record ReturnRequest(String returnRef,int lineNo,long quantity,String reason,UUID commandId){}
 public record SupplierDocRequest(String kind,String docRef,String validUntil,UUID commandId){}

 private static LocalDate date(String s){
  try{return LocalDate.parse(s);}catch(RuntimeException e){throw new WorkflowViolation("invalid_date");}
 }
 private ProcurementService.Req req(OperationWorkflow.Actor a,UUID id){return base.requisition(a,id);}

 /** Records a supplier's quotation for a requisition. Two people saving at the same time get a clean refusal, not a database error. */
 public List<Map<String,Object>> recordQuotation(OperationWorkflow.Actor actor,UUID itemId,QuotationRequest r){
  try{return quotation(actor,itemId,r);}
  catch(DataIntegrityViolationException e){throw new WorkflowViolation(OperationsErrors.retiredOr(e,"concurrent_conflict"));}
 }
 /** Needs m21:create. Accepted until the order is placed; one quotation per supplier and requisition. The same quotation again returns the list. */
 private List<Map<String,Object>> quotation(OperationWorkflow.Actor actor,UUID itemId,QuotationRequest r){
  actor.require("m21:create");
  if(r==null||r.supplierRef()==null||r.amountMinor()<0||r.amountMinor()>1_000_000_000_000L||r.currency()==null||
    !r.currency().matches("[A-Z]{3}"))throw new WorkflowViolation("invalid_quotation");
  ProcurementService.code(r.quoteRef());
  LocalDate until=date(r.validUntil());
  return store.scoped(actor,()->{
   ProcurementService.Req q=req(actor,itemId);
   if(!Set.of("DRAFT","SUBMITTED","APPROVED").contains(q.status()))throw new WorkflowViolation("quotations_closed");
   Long sup=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? "+
    "AND id=? AND module_id='M21' AND record_type='SUPPLIER'",Long.class,actor.cell(),actor.facility(),r.supplierRef());
   if(sup==null||sup!=1)throw new WorkflowViolation("supplier_not_found");
   var prior=jdbc.queryForList("SELECT item_id,supplier_ref,quote_ref,amount_minor,currency,valid_until FROM "+
    "medicuria_operations.procurement_quotations WHERE cell_id=? AND facility_id=? AND (quote_ref=? OR (item_id=? AND supplier_ref=?))",
    actor.cell(),actor.facility(),r.quoteRef(),itemId,r.supplierRef());
   if(!prior.isEmpty()){
    var p=prior.getFirst();
    if(prior.size()==1&&itemId.equals(p.get("item_id"))&&r.supplierRef().equals(p.get("supplier_ref"))&&
      r.quoteRef().equals(p.get("quote_ref"))&&r.amountMinor()==((Number)p.get("amount_minor")).longValue()&&
      r.currency().equals(((String)p.get("currency")).trim())&&until.toString().equals(p.get("valid_until").toString()))
     return quotations(actor,itemId);
    throw new WorkflowViolation("quotation_conflict");
   }
   jdbc.update("INSERT INTO medicuria_operations.procurement_quotations (quote_id,cell_id,facility_id,item_id,"+
    "supplier_ref,quote_ref,amount_minor,currency,valid_until,recorded_by) VALUES (?,?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),actor.cell(),actor.facility(),itemId,r.supplierRef(),r.quoteRef(),r.amountMinor(),
    r.currency(),java.sql.Date.valueOf(until),actor.actor());
   base.audit(actor,r.commandId(),itemId,q,"QUOTATION_RECORDED",ProcurementService.sha(itemId+"|"+r.supplierRef()+"|"+
    r.quoteRef()+"|"+r.amountMinor()+"|"+r.currency()+"|"+until));
   return quotations(actor,itemId);
  });
 }
 private List<Map<String,Object>> quotations(OperationWorkflow.Actor a,UUID itemId){
  return jdbc.queryForList("SELECT supplier_ref,quote_ref,amount_minor,currency,valid_until,"+
   "(valid_until<medicuria_operations.hospital_today()) AS expired FROM medicuria_operations.procurement_quotations "+
   "WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY amount_minor,quote_ref",a.cell(),a.facility(),itemId);
 }
 /** The quotations of a requisition. Needs m21:read. */
 public List<Map<String,Object>> listQuotations(OperationWorkflow.Actor actor,UUID itemId){
  actor.require("m21:read");
  return store.scoped(actor,()->{base.shownRequisition(actor,itemId);return quotations(actor,itemId);});
 }

 /** Records whether an approver has a conflict of interest on a requisition. */
 public List<Map<String,Object>> declareConflict(OperationWorkflow.Actor actor,UUID itemId,ConflictRequest r){
  try{return conflict(actor,itemId,r);}
  catch(DataIntegrityViolationException e){throw new WorkflowViolation(OperationsErrors.retiredOr(e,"concurrent_conflict"));}
 }
 /** Needs m21:approve, while the requisition waits for approval. One answer per person, never changed; a declared conflict needs a note. */
 private List<Map<String,Object>> conflict(OperationWorkflow.Actor actor,UUID itemId,ConflictRequest r){
  actor.require("m21:approve");
  String note=r==null||r.note()==null?"":r.note().trim();
  if(r==null||note.length()>500||note.chars().anyMatch(c->c<32)||(r.conflict()&&note.isEmpty()))
   throw new WorkflowViolation("invalid_declaration");
  return store.scoped(actor,()->{
   ProcurementService.Req q=req(actor,itemId);
   if(!"SUBMITTED".equals(q.status()))throw new WorkflowViolation("declaration_closed");
   var prior=jdbc.queryForList("SELECT conflict,note FROM medicuria_operations.procurement_conflict_declarations "+
    "WHERE cell_id=? AND facility_id=? AND item_id=? AND declarant=?",actor.cell(),actor.facility(),itemId,actor.actor());
   if(!prior.isEmpty()){
    var p=prior.getFirst();
    if(((Boolean)p.get("conflict"))==r.conflict()&&note.equals(p.get("note")))return declarations(actor,itemId);
    throw new WorkflowViolation("declaration_conflict");
   }
   jdbc.update("INSERT INTO medicuria_operations.procurement_conflict_declarations "+
    "(declaration_id,cell_id,facility_id,item_id,declarant,conflict,note) VALUES (?,?,?,?,?,?,?)",
    UUID.randomUUID(),actor.cell(),actor.facility(),itemId,actor.actor(),r.conflict(),note);
   base.audit(actor,r.commandId(),itemId,q,"CONFLICT_DECLARED",ProcurementService.sha(itemId+"|"+actor.actor()+"|"+r.conflict()));
   return declarations(actor,itemId);
  });
 }
 private List<Map<String,Object>> declarations(OperationWorkflow.Actor a,UUID itemId){
  return jdbc.queryForList("SELECT declarant,conflict,note,declared_at FROM medicuria_operations.procurement_conflict_declarations "+
   "WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY declared_at",a.cell(),a.facility(),itemId);
 }
 /** The conflict declarations of a requisition. Needs m21:read. */
 public List<Map<String,Object>> listDeclarations(OperationWorkflow.Actor actor,UUID itemId){
  actor.require("m21:read");
  return store.scoped(actor,()->{base.shownRequisition(actor,itemId);return declarations(actor,itemId);});
 }

 /** Records goods sent back to the supplier. */
 public Map<String,Object> recordReturn(OperationWorkflow.Actor actor,UUID itemId,ReturnRequest r){
  try{return ret(actor,itemId,r);}
  catch(DataIntegrityViolationException e){throw new WorkflowViolation(OperationsErrors.retiredOr(e,"concurrent_conflict"));}
 }
 /**
  * Needs m21:receive. Never more than was accepted on that line, counting earlier returns. This is the buying record only: it does not move
  * stock.
  */
 private Map<String,Object> ret(OperationWorkflow.Actor actor,UUID itemId,ReturnRequest r){
  actor.require("m21:receive");
  if(r==null||r.lineNo()<1||r.quantity()<1||r.quantity()>1_000_000||r.reason()==null)
   throw new WorkflowViolation("invalid_return");
  ProcurementService.code(r.returnRef());
  String digest=ProcurementService.sha(itemId+"|"+r.returnRef()+"|"+r.lineNo()+"|"+r.quantity()+"|"+r.reason());
  return store.scoped(actor,()->{
   ProcurementService.Req q=req(actor,itemId);
   var prior=jdbc.queryForList("SELECT item_id,payload_digest FROM medicuria_operations.procurement_returns "+
    "WHERE cell_id=? AND facility_id=? AND return_ref=?",actor.cell(),actor.facility(),r.returnRef());
   if(!prior.isEmpty()){
    if(itemId.equals(prior.getFirst().get("item_id"))&&digest.equals(prior.getFirst().get("payload_digest")))
     return returns(actor,itemId);
    throw new WorkflowViolation("return_ref_conflict");
   }
   FacilitySettings.requireCode(jdbc,actor.cell(),actor.facility(),"M21","return_reasons",r.reason(),"invalid_return");
   if(!Set.of("RECEIVED","MATCHED","CLOSED").contains(q.status()))throw new WorkflowViolation("nothing_received");
   Long accepted=jdbc.queryForObject("SELECT coalesce(sum(quantity_accepted),0) FROM medicuria_operations.procurement_receipt_lines "+
    "WHERE cell_id=? AND facility_id=? AND item_id=? AND line_no=?",Long.class,actor.cell(),actor.facility(),itemId,r.lineNo());
   Long returned=jdbc.queryForObject("SELECT coalesce(sum(quantity),0) FROM medicuria_operations.procurement_returns "+
    "WHERE cell_id=? AND facility_id=? AND item_id=? AND line_no=?",Long.class,actor.cell(),actor.facility(),itemId,r.lineNo());
   if(accepted==null||accepted<1)throw new WorkflowViolation("return_line_unknown");
   if(returned+r.quantity()>accepted)throw new WorkflowViolation("over_return");
   jdbc.update("INSERT INTO medicuria_operations.procurement_returns (return_id,cell_id,facility_id,item_id,return_ref,"+
    "payload_digest,line_no,quantity,reason_code,returned_by) VALUES (?,?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),actor.cell(),actor.facility(),itemId,r.returnRef(),digest,r.lineNo(),r.quantity(),r.reason(),actor.actor());
   base.audit(actor,r.commandId(),itemId,q,"RETURN_TO_SUPPLIER_RECORDED",digest);
   return returns(actor,itemId);
  });
 }
 private Map<String,Object> returns(OperationWorkflow.Actor a,UUID itemId){
  Map<String,Object> out=new LinkedHashMap<>();
  out.put("itemId",itemId.toString());
  out.put("returns",jdbc.queryForList("SELECT return_ref,line_no,quantity,reason_code,returned_at FROM "+
   "medicuria_operations.procurement_returns WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY returned_at,return_ref",
   a.cell(),a.facility(),itemId));
  out.put("creditNote","NOT_CONNECTED_FAIL_CLOSED");
  return out;
 }
 /** The returns of a requisition. Needs m21:read. */
 public Map<String,Object> listReturns(OperationWorkflow.Actor actor,UUID itemId){
  actor.require("m21:read");
  return store.scoped(actor,()->{base.shownRequisition(actor,itemId);return returns(actor,itemId);});
 }

 private void requireSupplier(OperationWorkflow.Actor a,UUID id){
  Long n=id==null?0L:jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? "+
   "AND id=? AND module_id='M21' AND record_type='SUPPLIER'",Long.class,a.cell(),a.facility(),id);
  if(n==null||n!=1)throw new WorkflowViolation("not_found");
 }
 /** Records a supplier's document (licence, tax certificate and the like) with its end date. */
 public List<Map<String,Object>> recordSupplierDocument(OperationWorkflow.Actor actor,UUID supplierId,SupplierDocRequest r){
  try{return supplierDoc(actor,supplierId,r);}
  catch(DataIntegrityViolationException e){throw new WorkflowViolation(OperationsErrors.retiredOr(e,"concurrent_conflict"));}
 }
 /** Needs m21:qualify. The kinds are a facility setting; the same reference with other details is refused. */
 private List<Map<String,Object>> supplierDoc(OperationWorkflow.Actor actor,UUID supplierId,SupplierDocRequest r){
  actor.require("m21:qualify");
  if(r==null||r.kind()==null)throw new WorkflowViolation("invalid_document");
  ProcurementService.code(r.docRef());
  LocalDate until=date(r.validUntil());
  return store.scoped(actor,()->{
   requireSupplier(actor,supplierId);
   var prior=jdbc.queryForList("SELECT doc_kind,valid_until FROM medicuria_operations.procurement_supplier_documents "+
    "WHERE cell_id=? AND facility_id=? AND supplier_id=? AND doc_ref=?",actor.cell(),actor.facility(),supplierId,r.docRef());
   if(!prior.isEmpty()){
    if(r.kind().equals(prior.getFirst().get("doc_kind"))&&until.toString().equals(prior.getFirst().get("valid_until").toString()))
     return supplierDocs(actor,supplierId);
    throw new WorkflowViolation("document_conflict");
   }
   FacilitySettings.requireCode(jdbc,actor.cell(),actor.facility(),"M21","supplier_document_kinds",r.kind(),"invalid_document");
   jdbc.update("INSERT INTO medicuria_operations.procurement_supplier_documents (doc_id,cell_id,facility_id,supplier_id,"+
    "doc_kind,doc_ref,valid_until,recorded_by) VALUES (?,?,?,?,?,?,?,?)",UUID.randomUUID(),actor.cell(),actor.facility(),
    supplierId,r.kind(),r.docRef(),java.sql.Date.valueOf(until),actor.actor());
   var s=jdbc.queryForMap("SELECT status,version FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=?",
    actor.cell(),actor.facility(),supplierId);
   jdbc.update("INSERT INTO medicuria_operations.audit_events (event_id,cell_id,facility_id,item_id,module_id,action,from_status,"+
    "to_status,item_version,actor_id,command_id,field_digest) VALUES (?,?,?,?,'M21','SUPPLIER_DOCUMENT_RECORDED',?,?,?,?,?,?)",
    UUID.randomUUID(),actor.cell(),actor.facility(),supplierId,s.get("status"),s.get("status"),s.get("version"),actor.actor(),
    r.commandId()==null?UUID.randomUUID():r.commandId(),ProcurementService.sha(supplierId+"|"+r.kind()+"|"+r.docRef()+"|"+until));
   return supplierDocs(actor,supplierId);
  });
 }
 private List<Map<String,Object>> supplierDocs(OperationWorkflow.Actor a,UUID supplierId){
  return jdbc.queryForList("SELECT doc_kind,doc_ref,valid_until,(valid_until<medicuria_operations.hospital_today()) AS expired FROM "+
   "medicuria_operations.procurement_supplier_documents WHERE cell_id=? AND facility_id=? AND supplier_id=? ORDER BY doc_kind,doc_ref",
   a.cell(),a.facility(),supplierId);
 }
 /** The documents of a supplier. Needs m21:read. */
 public List<Map<String,Object>> listSupplierDocuments(OperationWorkflow.Actor actor,UUID supplierId){
  actor.require("m21:read");
  return store.scoped(actor,()->{requireSupplier(actor,supplierId);return supplierDocs(actor,supplierId);});
 }

 /** Read-only aggregates over authoritative rows; no external finance system. */
 public Map<String,Object> report(OperationWorkflow.Actor actor){
  actor.require("m21:read");
  return store.scoped(actor,()->{
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("ordersByState",jdbc.queryForList("SELECT state,currency,count(*) AS orders,sum(amount_minor) AS total_minor "+
    "FROM medicuria_operations.procurement_orders WHERE cell_id=? AND facility_id=? GROUP BY state,currency ORDER BY state,currency",
    actor.cell(),actor.facility()));
   out.put("spendBySupplier",jdbc.queryForList("SELECT supplier_ref,currency,count(*) AS orders,sum(amount_minor) AS total_minor "+
    "FROM medicuria_operations.procurement_orders WHERE cell_id=? AND facility_id=? GROUP BY supplier_ref,currency "+
    "ORDER BY total_minor DESC,supplier_ref LIMIT 200",actor.cell(),actor.facility()));
   out.put("budgets",jdbc.queryForList("SELECT cost_centre,currency,limit_minor,committed_minor,(limit_minor-committed_minor) AS remaining_minor "+
    "FROM medicuria_operations.procurement_budgets WHERE cell_id=? AND facility_id=? ORDER BY cost_centre,currency LIMIT 500",
    actor.cell(),actor.facility()));
   out.put("returnsTotal",jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_returns WHERE cell_id=? AND facility_id=?",
    Long.class,actor.cell(),actor.facility()));
   out.put("supplierDocumentsExpired",jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_supplier_documents "+
    "WHERE cell_id=? AND facility_id=? AND valid_until<medicuria_operations.hospital_today()",Long.class,actor.cell(),actor.facility()));
   out.put("externalFinance","NOT_CONNECTED_FAIL_CLOSED");
   return out;
  });
 }
}
