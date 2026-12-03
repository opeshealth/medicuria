package org.medicuria.operations;

import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M21 procurement evidence: requisition lines, goods receipts (GRN), supplier invoice, the
 * recorded three-way match summary, budget visibility and printable PO/GRN models.
 * Every call runs in OperationsStore.scoped (restricted non-owner role, FORCE RLS, cell/facility
 * derived only from the verified workforce grant). Rows are append-only. No external finance/ERP
 * system is contacted and no release approval of the printable templates is claimed.
 */
@Service
public final class ProcurementService {
 private static final Set<String> CONDITIONS=Set.of("GOOD","DAMAGED","SHORT","REJECTED");
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 public ProcurementService(OperationsStore store,JdbcTemplate jdbc){
  this.store=Objects.requireNonNull(store);this.jdbc=Objects.requireNonNull(jdbc);
 }
 public record LineInput(int lineNo,String description,long quantity,long unitPriceMinor){}
 public record LinesRequest(List<LineInput> lines,UUID commandId){}
 public record ReceiptLineInput(int lineNo,long quantityReceived,long quantityAccepted,String condition){}
 public record ReceiptRequest(String receiptRef,List<ReceiptLineInput> lines,UUID commandId){}
 public record InvoiceRequest(String invoiceRef,long amountMinor,String currency,UUID commandId){}

 static void code(String s){
  if(s==null||!s.matches("[A-Za-z0-9_.:/-]{1,160}"))throw new WorkflowViolation("invalid_reference");
 }
 static String sha(String text){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
    .digest(text.getBytes(StandardCharsets.UTF_8)));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable",e);}
 }
 record Req(String status,long version,UUID createdBy,String currency){}
 Req requisition(OperationWorkflow.Actor actor,UUID itemId){
  if(itemId==null)throw new WorkflowViolation("invalid_reference");
  var rows=jdbc.queryForList(
   "SELECT status,version,created_by,fields->>'currency' AS currency FROM medicuria_operations.items "+
   "WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M21' AND record_type='REQUISITION' FOR UPDATE",
   actor.cell(),actor.facility(),itemId);
  if(rows.size()!=1)throw new WorkflowViolation("not_found");
  var r=rows.getFirst();
  return new Req((String)r.get("status"),((Number)r.get("version")).longValue(),
   (UUID)r.get("created_by"),(String)r.get("currency"));
 }
 void audit(OperationWorkflow.Actor actor,UUID command,UUID itemId,Req req,String action,String digest){
  UUID event=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.audit_events "+
   "(event_id,cell_id,facility_id,item_id,module_id,action,from_status,to_status,item_version,"+
   "actor_id,command_id,field_digest) VALUES (?,?,?,?,'M21',?,?,?,?,?,?,?)",
   event,actor.cell(),actor.facility(),itemId,action,req.status(),req.status(),req.version(),
   actor.actor(),command==null?UUID.randomUUID():command,digest);
  jdbc.update("INSERT INTO medicuria_operations.outbox "+
   "(event_id,cell_id,facility_id,item_id,module_id,event_type,event_version,payload) "+
   "VALUES (?,?,?,?,'M21',?,?,?::jsonb)",event,actor.cell(),actor.facility(),itemId,action,
   req.version(),"{\"itemId\":\""+itemId+"\",\"module\":\"M21\",\"version\":"+req.version()+
   ",\"state\":\""+req.status()+"\"}");
 }

 /** Lines may be added only by the requester while the requisition is a DRAFT; recorded lines are immutable. */
 public List<LineInput> recordLines(OperationWorkflow.Actor actor,UUID itemId,LinesRequest request){
  actor.require("m21:create");
  if(request==null||request.lines()==null||request.lines().isEmpty()||request.lines().size()>200)
   throw new WorkflowViolation("invalid_lines");
  Set<Integer> seen=new HashSet<>();
  for(LineInput l:request.lines()){
   if(l==null||l.lineNo()<1||l.lineNo()>200||!seen.add(l.lineNo())||l.description()==null||
     l.description().isBlank()||l.description().length()>240||
     l.description().chars().anyMatch(c->c<32)||l.quantity()<1||l.quantity()>1_000_000||
     l.unitPriceMinor()<0||l.unitPriceMinor()>1_000_000_000_000L)
    throw new WorkflowViolation("invalid_lines");
  }
  return store.scoped(actor,()->{
   Req req=requisition(actor,itemId);
   if(!actor.actor().equals(req.createdBy()))throw new WorkflowViolation("requester_only");
   if(!"DRAFT".equals(req.status()))throw new WorkflowViolation("lines_frozen");
   for(LineInput l:request.lines()){
    var existing=jdbc.queryForList("SELECT description,quantity,unit_price_minor "+
     "FROM medicuria_operations.procurement_lines WHERE cell_id=? AND facility_id=? AND item_id=? AND line_no=?",
     actor.cell(),actor.facility(),itemId,l.lineNo());
    if(!existing.isEmpty()){
     var e=existing.getFirst();
     if(!l.description().equals(e.get("description"))||l.quantity()!=((Number)e.get("quantity")).longValue()||
       l.unitPriceMinor()!=((Number)e.get("unit_price_minor")).longValue())
      throw new WorkflowViolation("line_conflict");
     continue;
    }
    jdbc.update("INSERT INTO medicuria_operations.procurement_lines "+
     "(line_id,cell_id,facility_id,item_id,line_no,description,quantity,unit_price_minor,recorded_by) "+
     "VALUES (?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),actor.cell(),actor.facility(),itemId,l.lineNo(),
     l.description(),l.quantity(),l.unitPriceMinor(),actor.actor());
   }
   audit(actor,request.commandId(),itemId,req,"LINES_RECORDED",sha(request.lines().toString()));
   return lines(actor,itemId);
  });
 }
 private List<LineInput> lines(OperationWorkflow.Actor actor,UUID itemId){
  return jdbc.query("SELECT line_no,description,quantity,unit_price_minor FROM medicuria_operations.procurement_lines "+
   "WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY line_no",
   (rs,i)->new LineInput(rs.getInt("line_no"),rs.getString("description"),rs.getLong("quantity"),
    rs.getLong("unit_price_minor")),actor.cell(),actor.facility(),itemId);
 }

 /** Goods receipt note against an ORDERED purchase order: no over-receipt, immutable, replay-safe by receiptRef. */
 public Map<String,Object> recordReceipt(OperationWorkflow.Actor actor,UUID itemId,ReceiptRequest request){
  try{return recordReceiptOnce(actor,itemId,request);}
  catch(org.springframework.dao.DataIntegrityViolationException e){throw new WorkflowViolation("concurrent_conflict");}
 }
 private Map<String,Object> recordReceiptOnce(OperationWorkflow.Actor actor,UUID itemId,ReceiptRequest request){
  actor.require("m21:receive");
  if(request==null||request.lines()==null||request.lines().isEmpty()||request.lines().size()>200)
   throw new WorkflowViolation("invalid_receipt");
  code(request.receiptRef());
  Set<Integer> seen=new HashSet<>();
  StringBuilder canonical=new StringBuilder(itemId+"|"+request.receiptRef());
  for(ReceiptLineInput l:request.lines()){
   if(l==null||l.lineNo()<1||!seen.add(l.lineNo())||l.quantityReceived()<0||l.quantityReceived()>1_000_000||
     l.quantityAccepted()<0||l.quantityAccepted()>l.quantityReceived()||!CONDITIONS.contains(l.condition())||
     (l.quantityAccepted()<l.quantityReceived()&&"GOOD".equals(l.condition()))||
     (l.quantityAccepted()==l.quantityReceived()&&("DAMAGED".equals(l.condition())||"REJECTED".equals(l.condition()))))
    throw new WorkflowViolation("invalid_receipt");
  }
  request.lines().stream().sorted(Comparator.comparingInt(ReceiptLineInput::lineNo)).forEach(l->
   canonical.append('|').append(l.lineNo()).append(':').append(l.quantityReceived()).append(':')
    .append(l.quantityAccepted()).append(':').append(l.condition()));
  String digest=sha(canonical.toString());
  return store.scoped(actor,()->{
   Req req=requisition(actor,itemId);
   var prior=jdbc.queryForList("SELECT item_id,payload_digest FROM medicuria_operations.procurement_receipts "+
    "WHERE cell_id=? AND facility_id=? AND receipt_ref=?",actor.cell(),actor.facility(),request.receiptRef());
   if(!prior.isEmpty()){
    var p=prior.getFirst();
    if(!itemId.equals(p.get("item_id"))||!digest.equals(p.get("payload_digest")))
     throw new WorkflowViolation("receipt_ref_conflict");
    return summary(actor,itemId);
   }
   if(!"ORDERED".equals(req.status()))throw new WorkflowViolation("order_not_open_for_receipt");
   UUID receipt=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.procurement_receipts "+
    "(receipt_id,cell_id,facility_id,item_id,receipt_ref,payload_digest,received_by) VALUES (?,?,?,?,?,?,?)",
    receipt,actor.cell(),actor.facility(),itemId,request.receiptRef(),digest,actor.actor());
   for(ReceiptLineInput l:request.lines()){
    var ordered=jdbc.queryForList("SELECT quantity FROM medicuria_operations.procurement_lines "+
     "WHERE cell_id=? AND facility_id=? AND item_id=? AND line_no=?",actor.cell(),actor.facility(),itemId,l.lineNo());
    if(ordered.size()!=1)throw new WorkflowViolation("receipt_line_unknown");
    long orderedQty=((Number)ordered.getFirst().get("quantity")).longValue();
    Long already=jdbc.queryForObject("SELECT coalesce(sum(quantity_received),0) FROM medicuria_operations.procurement_receipt_lines "+
     "WHERE cell_id=? AND facility_id=? AND item_id=? AND line_no=?",Long.class,
     actor.cell(),actor.facility(),itemId,l.lineNo());
    if(already+l.quantityReceived()>orderedQty)throw new WorkflowViolation("over_receipt");
    jdbc.update("INSERT INTO medicuria_operations.procurement_receipt_lines "+
     "(receipt_id,cell_id,facility_id,item_id,line_no,quantity_received,quantity_accepted,condition_code) "+
     "VALUES (?,?,?,?,?,?,?,?)",receipt,actor.cell(),actor.facility(),itemId,l.lineNo(),
     l.quantityReceived(),l.quantityAccepted(),l.condition());
   }
   audit(actor,request.commandId(),itemId,req,"GOODS_RECEIPT_RECORDED",digest);
   return summary(actor,itemId);
  });
 }

 /** Supplier invoice entry (procurement officer); one invoice per order, invoice numbers unique per facility. */
 public Map<String,Object> recordInvoice(OperationWorkflow.Actor actor,UUID itemId,InvoiceRequest request){
  try{return recordInvoiceOnce(actor,itemId,request);}
  catch(org.springframework.dao.DataIntegrityViolationException e){throw new WorkflowViolation("concurrent_conflict");}
 }
 private Map<String,Object> recordInvoiceOnce(OperationWorkflow.Actor actor,UUID itemId,InvoiceRequest request){
  actor.require("m21:order");
  if(request==null||request.amountMinor()<0||request.currency()==null||!request.currency().matches("[A-Z]{3}"))
   throw new WorkflowViolation("invalid_invoice");
  code(request.invoiceRef());
  return store.scoped(actor,()->{
   Req req=requisition(actor,itemId);
   var prior=jdbc.queryForList("SELECT item_id,amount_minor,currency FROM medicuria_operations.procurement_invoices "+
    "WHERE cell_id=? AND facility_id=? AND (item_id=? OR invoice_ref=?)",
    actor.cell(),actor.facility(),itemId,request.invoiceRef());
   if(!prior.isEmpty()){
    var p=prior.getFirst();
    if(prior.size()==1&&itemId.equals(p.get("item_id"))&&request.amountMinor()==((Number)p.get("amount_minor")).longValue()&&
      request.currency().equals(((String)p.get("currency")).trim())&&
      jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_invoices WHERE cell_id=? AND "+
       "facility_id=? AND item_id=? AND invoice_ref=?",Long.class,actor.cell(),actor.facility(),itemId,
       request.invoiceRef())==1)
     return summary(actor,itemId);
    throw new WorkflowViolation("duplicate_invoice");
   }
   if(!"RECEIVED".equals(req.status()))throw new WorkflowViolation("goods_not_received");
   if(!request.currency().equals(req.currency()))throw new WorkflowViolation("three_way_mismatch");
   jdbc.update("INSERT INTO medicuria_operations.procurement_invoices "+
    "(invoice_id,cell_id,facility_id,item_id,invoice_ref,amount_minor,currency,recorded_by) VALUES (?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),actor.cell(),actor.facility(),itemId,request.invoiceRef(),request.amountMinor(),
    request.currency(),actor.actor());
   audit(actor,request.commandId(),itemId,req,"SUPPLIER_INVOICE_RECORDED",
    sha(itemId+"|"+request.invoiceRef()+"|"+request.amountMinor()+"|"+request.currency()));
   return summary(actor,itemId);
  });
 }

 /** Read model: lines, receipts, invoice, match preview/result and budget position. */
 public Map<String,Object> read(OperationWorkflow.Actor actor,UUID itemId){
  actor.require("m21:read");
  return store.scoped(actor,()->{requisition(actor,itemId);return summary(actor,itemId);});
 }
 private Map<String,Object> summary(OperationWorkflow.Actor actor,UUID itemId){
  Map<String,Object> out=new LinkedHashMap<>();
  var item=jdbc.queryForMap("SELECT status,version,fields->>'costCentre' AS cc,fields->>'currency' AS cur "+
   "FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=?",actor.cell(),actor.facility(),itemId);
  out.put("itemId",itemId.toString());out.put("status",item.get("status"));
  out.put("aggregateVersion",item.get("version"));
  var lines=lines(actor,itemId);
  out.put("lines",lines);
  BigDecimal ordered=BigDecimal.ZERO;
  for(var l:lines)ordered=ordered.add(BigDecimal.valueOf(l.quantity()).multiply(BigDecimal.valueOf(l.unitPriceMinor())));
  out.put("orderedMinor",ordered.toPlainString());
  out.put("receipts",jdbc.queryForList(
   "SELECT r.receipt_ref,r.received_at,l.line_no,l.quantity_received,l.quantity_accepted,l.condition_code "+
   "FROM medicuria_operations.procurement_receipts r JOIN medicuria_operations.procurement_receipt_lines l "+
   "ON l.receipt_id=r.receipt_id AND l.cell_id=r.cell_id AND l.facility_id=r.facility_id "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.item_id=? ORDER BY r.received_at,r.receipt_ref,l.line_no",
   actor.cell(),actor.facility(),itemId));
  BigDecimal accepted=jdbc.queryForObject("SELECT coalesce(sum(r.quantity_accepted::numeric*l.unit_price_minor),0) "+
   "FROM medicuria_operations.procurement_receipt_lines r JOIN medicuria_operations.procurement_lines l "+
   "ON l.cell_id=r.cell_id AND l.facility_id=r.facility_id AND l.item_id=r.item_id AND l.line_no=r.line_no "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.item_id=?",BigDecimal.class,actor.cell(),actor.facility(),itemId);
  out.put("acceptedMinor",accepted.toPlainString());
  var invoice=jdbc.queryForList("SELECT invoice_ref,amount_minor,currency,recorded_at FROM medicuria_operations.procurement_invoices "+
   "WHERE cell_id=? AND facility_id=? AND item_id=?",actor.cell(),actor.facility(),itemId);
  out.put("invoice",invoice.isEmpty()?null:invoice.getFirst());
  boolean agrees=!invoice.isEmpty()&&accepted.signum()>0&&accepted.compareTo(ordered)<=0&&
   accepted.compareTo(BigDecimal.valueOf(((Number)invoice.getFirst().get("amount_minor")).longValue()))==0;
  out.put("threeWayAgrees",agrees);
  var match=jdbc.queryForList("SELECT ordered_minor,accepted_minor,invoice_minor,currency,matched_at "+
   "FROM medicuria_operations.procurement_matches WHERE cell_id=? AND facility_id=? AND item_id=?",
   actor.cell(),actor.facility(),itemId);
  out.put("match",match.isEmpty()?null:match.getFirst());
  var budget=jdbc.queryForList("SELECT cost_centre,currency,limit_minor,committed_minor "+
   "FROM medicuria_operations.procurement_budgets WHERE cell_id=? AND facility_id=? AND cost_centre=? AND currency=?",
   actor.cell(),actor.facility(),item.get("cc"),item.get("cur"));
  out.put("budget",budget.isEmpty()?null:budget.getFirst());
  out.put("externalFinance","NOT_CONNECTED_FAIL_CLOSED");
  return out;
 }

 /**
  * Printable data model for the hospital document catalog templates P15 (purchase order) and
  * P16 (goods received note). contentStatus describes the content, which comes only from the recorded
  * order or receipt. templateStatus describes the catalog template, which is still the unapproved blank.
  * There is no approved template or issuing service, so the result is never valid as an original.
  */
 public Map<String,Object> document(OperationWorkflow.Actor actor,UUID itemId,String kind,String receiptRef){
  actor.require("m21:read");
  if(!Set.of("PO","GRN").contains(kind))throw new WorkflowViolation("unknown_document");
  if(kind.equals("GRN"))code(receiptRef);
  return store.scoped(actor,()->{
   requisition(actor,itemId);
   var order=jdbc.queryForList("SELECT supplier_ref,purchase_ref,amount_minor,currency,state,ordered_at "+
    "FROM medicuria_operations.procurement_orders WHERE cell_id=? AND facility_id=? AND item_id=?",
    actor.cell(),actor.facility(),itemId);
   if(order.isEmpty())throw new WorkflowViolation("purchase_order_not_issued");
   var o=order.getFirst();
   var base=jdbc.queryForMap("SELECT created_by,fields->>'costCentre' AS cc,fields->>'title' AS title,fields->>'urgencyCode' AS urgency,fields->>'departmentCode' AS department,fields->>'deliveryNeedCode' AS delivery,fields->>'paymentTermsCode' AS payment "+
    "FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=?",actor.cell(),actor.facility(),itemId);
   Map<String,Object> doc=new LinkedHashMap<>();
   doc.put("code",kind.equals("PO")?"P15":"P16");
   doc.put("titleEn",kind.equals("PO")?"Purchase order":"Goods receipt note");
   doc.put("titleFr",kind.equals("PO")?"Bon de commande":"Bon de réception des marchandises");
   doc.put("templateStatus","BLANK_SPECIMEN_UNAPPROVED");
   doc.put("contentStatus",kind.equals("PO")?"RECORDED_ORDER":"RECORDED_RECEIPT");
   doc.put("releaseStatus","NOT_APPROVED_FOR_RELEASE");
   doc.put("validAsOriginal",false);
   doc.put("itemId",itemId.toString());
   doc.put("purchaseRef",o.get("purchase_ref"));
   doc.put("supplierRef",o.get("supplier_ref"));
   doc.put("costCentre",base.get("cc"));
   doc.put("urgencyCode",base.get("urgency"));doc.put("departmentCode",base.get("department"));
   doc.put("deliveryNeedCode",base.get("delivery"));doc.put("paymentTermsCode",base.get("payment"));
   doc.put("currency",((String)o.get("currency")).trim());
   doc.put("requesterId",base.get("created_by").toString());
   var approvals=jdbc.queryForList("SELECT actor_id FROM medicuria_operations.audit_events WHERE cell_id=? AND "+
    "facility_id=? AND item_id=? AND action='APPROVE' ORDER BY occurred_at LIMIT 1",actor.cell(),actor.facility(),itemId);
   doc.put("approverId",approvals.isEmpty()?null:approvals.getFirst().get("actor_id").toString());
   if(kind.equals("PO")){
    doc.put("orderedAt",o.get("ordered_at").toString());
    doc.put("lines",lines(actor,itemId));
    doc.put("totalMinor",String.valueOf(((Number)o.get("amount_minor")).longValue()));
   }else{
    var rows=jdbc.queryForList("SELECT r.received_by,r.received_at,l.line_no,l.quantity_received,l.quantity_accepted,"+
     "l.condition_code FROM medicuria_operations.procurement_receipts r JOIN medicuria_operations.procurement_receipt_lines l "+
     "ON l.receipt_id=r.receipt_id AND l.cell_id=r.cell_id AND l.facility_id=r.facility_id "+
     "WHERE r.cell_id=? AND r.facility_id=? AND r.item_id=? AND r.receipt_ref=? ORDER BY l.line_no",
     actor.cell(),actor.facility(),itemId,receiptRef);
    if(rows.isEmpty())throw new WorkflowViolation("not_found");
    doc.put("receiptRef",receiptRef);
    doc.put("receivedBy",rows.getFirst().get("received_by").toString());
    doc.put("receivedAt",rows.getFirst().get("received_at").toString());
    List<Map<String,Object>> receiptLines=new ArrayList<>();
    for(var r:rows)receiptLines.add(Map.of("lineNo",r.get("line_no"),"quantityReceived",r.get("quantity_received"),
     "quantityAccepted",r.get("quantity_accepted"),"condition",r.get("condition_code")));
    doc.put("lines",receiptLines);
   }
   doc.put("contentDigest",sha(doc.toString()));
   return doc;
  });
 }
}
