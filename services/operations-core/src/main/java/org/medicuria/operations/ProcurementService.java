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
 public record LineInput(int lineNo,String description,long quantity,long unitPriceMinor,
  String itemCode,UUID stockItemId,String unit){
  public LineInput(int lineNo,String description,long quantity,long unitPriceMinor){
   this(lineNo,description,quantity,unitPriceMinor,null,null,null);
  }
 }
 public record LinesRequest(List<LineInput> lines,UUID commandId){}
 public record ReceiptLineInput(int lineNo,long quantityReceived,long quantityAccepted,String condition,
  UUID stockItemId,String lot,String bin,String expiryDate,Boolean purchaseUnits,Boolean quarantine,
  Boolean packagingOk,Boolean labelOk,Boolean lotOk,Boolean expiryOk,Boolean temperatureOk,Boolean coaOk,
  String shortDatedReason,UUID shortDatedApprovedBy){
  public ReceiptLineInput(int lineNo,long quantityReceived,long quantityAccepted,String condition){
   this(lineNo,quantityReceived,quantityAccepted,condition,null,null,null,null,null,null,null,null,null,null,null,null,null,null);
  }
 }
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
 /** Loads and locks a requisition, so two people cannot change its receipts or invoice at the same time. */
 Req requisition(OperationWorkflow.Actor actor,UUID itemId){return requisition(actor,itemId," FOR UPDATE");}
 /** The same requisition for a page that only shows it: not locked, so readers and writers do not wait for each other. */
 Req shownRequisition(OperationWorkflow.Actor actor,UUID itemId){return requisition(actor,itemId,"");}
 private Req requisition(OperationWorkflow.Actor actor,UUID itemId,String lock){
  if(itemId==null)throw new WorkflowViolation("invalid_reference");
  var rows=jdbc.queryForList(
   "SELECT status,version,created_by,fields->>'currency' AS currency FROM medicuria_operations.items "+
   "WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M21' AND record_type='REQUISITION'"+lock,
   actor.cell(),actor.facility(),itemId);
  if(rows.size()!=1)throw new WorkflowViolation("not_found");
  var r=rows.getFirst();
  return new Req((String)r.get("status"),((Number)r.get("version")).longValue(),
   (UUID)r.get("created_by"),(String)r.get("currency"));
 }
 /** Audit row and outbox event for evidence added to a requisition; the requisition keeps its status and version. */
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
   boolean noText=l.description()==null||l.description().isBlank();
   // A line may name a catalogue item instead of free text (itemCode = SKU, or stockItemId);
   // the title and unit are then resolved from the M22 item inside the transaction.
   boolean catalogued=l.stockItemId()!=null||(l.itemCode()!=null&&!l.itemCode().isBlank());
   if(l==null||l.lineNo()<1||l.lineNo()>200||!seen.add(l.lineNo())||(noText&&!catalogued)||
     (l.description()!=null&&l.description().length()>240)||
     (l.description()!=null&&l.description().chars().anyMatch(c->c<32))||l.quantity()<1||l.quantity()>1_000_000||
     l.unitPriceMinor()<0||l.unitPriceMinor()>1_000_000_000_000L||
     (l.itemCode()!=null&&l.itemCode().length()>160)||(l.unit()!=null&&l.unit().length()>40))
    throw new WorkflowViolation("invalid_lines");
  }
  return store.scoped(actor,()->{
   Req req=requisition(actor,itemId);
   if(!actor.actor().equals(req.createdBy()))throw new WorkflowViolation("requester_only");
   if(!"DRAFT".equals(req.status()))throw new WorkflowViolation("lines_frozen");
   for(LineInput l:request.lines()){
    String description=l.description()==null?"":l.description().strip();
    String unit=l.unit()==null||l.unit().isBlank()?null:l.unit().strip();
    UUID stockItemId=l.stockItemId();
    if(stockItemId!=null||(l.itemCode()!=null&&!l.itemCode().isBlank())){
     var resolved=resolveStockItem(actor,l.itemCode(),stockItemId);
     stockItemId=resolved.id();
     if(description.isBlank())description=resolved.title();
     if(unit==null)unit=resolved.unit();
    }
    if(description.isBlank())throw new WorkflowViolation("invalid_lines");
    var existing=jdbc.queryForList("SELECT description,quantity,unit_price_minor,stock_item_id,unit "+
     "FROM medicuria_operations.procurement_lines WHERE cell_id=? AND facility_id=? AND item_id=? AND line_no=?",
     actor.cell(),actor.facility(),itemId,l.lineNo());
    if(!existing.isEmpty()){
     var e=existing.getFirst();
     if(!description.equals(e.get("description"))||l.quantity()!=((Number)e.get("quantity")).longValue()||
       l.unitPriceMinor()!=((Number)e.get("unit_price_minor")).longValue()||
       !Objects.equals(stockItemId,e.get("stock_item_id"))||!Objects.equals(unit,e.get("unit")))
      throw new WorkflowViolation("line_conflict");
     continue;
    }
    jdbc.update("INSERT INTO medicuria_operations.procurement_lines "+
     "(line_id,cell_id,facility_id,item_id,line_no,description,quantity,unit_price_minor,recorded_by,stock_item_id,unit) "+
     "VALUES (?,?,?,?,?,?,?,?,?,?,?)",UUID.randomUUID(),actor.cell(),actor.facility(),itemId,l.lineNo(),
     description,l.quantity(),l.unitPriceMinor(),actor.actor(),stockItemId,unit);
   }
   audit(actor,request.commandId(),itemId,req,"LINES_RECORDED",sha(request.lines().toString()));
   return lines(actor,itemId);
  });
 }
 private List<LineInput> lines(OperationWorkflow.Actor actor,UUID itemId){
  return jdbc.query("SELECT line_no,description,quantity,unit_price_minor,stock_item_id,unit FROM medicuria_operations.procurement_lines "+
   "WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY line_no",
   (rs,i)->new LineInput(rs.getInt("line_no"),rs.getString("description"),rs.getLong("quantity"),
    rs.getLong("unit_price_minor"),null,rs.getObject("stock_item_id",UUID.class),rs.getString("unit")),actor.cell(),actor.facility(),itemId);
 }
 private record ResolvedItem(UUID id,String title,String unit){}
 /** Catalogue resolution for a procurement line: by stock item id, or by SKU (item code) in the caller's M22 scope. */
 private ResolvedItem resolveStockItem(OperationWorkflow.Actor actor,String itemCode,UUID stockItemId){
  var rows=stockItemId!=null
   ? jdbc.queryForList("SELECT id,fields->>'title' AS title,fields->>'unit' AS unit,fields->>'medication' AS med "
    +"FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M22' AND record_type='STOCK_ITEM'",
    actor.cell(),actor.facility(),stockItemId)
   : jdbc.queryForList("SELECT id,fields->>'title' AS title,fields->>'unit' AS unit,fields->>'medication' AS med "
    +"FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND module_id='M22' AND record_type='STOCK_ITEM' "
    +"AND fields->>'sku'=?",actor.cell(),actor.facility(),itemCode==null?"":itemCode.strip());
  if(rows.size()!=1)throw new WorkflowViolation("stock_item_not_found");
  var r=rows.getFirst();
  if("true".equals(String.valueOf(r.get("med"))))throw new WorkflowViolation("m22_medication_item_refused");
  return new ResolvedItem((UUID)r.get("id"),String.valueOf(r.get("title")),r.get("unit")==null?null:String.valueOf(r.get("unit")));
 }

 /** Goods receipt note against an ORDERED purchase order: no over-receipt, immutable, replay-safe by receiptRef. */
 public Map<String,Object> recordReceipt(OperationWorkflow.Actor actor,UUID itemId,ReceiptRequest request){
  try{return recordReceiptOnce(actor,itemId,request);}
  catch(org.springframework.dao.DataIntegrityViolationException e){throw new WorkflowViolation(OperationsErrors.retiredOr(e,"concurrent_conflict"));}
 }
 /**
  * Records goods received against an order. Needs m21:receive. Refuses more than was ordered, a refused or cancelled order, expired goods, and
  * short-dated goods without a reason and another person's approval. When it creates stock, the receiver may be neither the requester nor the
  * person who ordered.
  */
 /** The refusal of one line of a delivery that holds several, with that line's number; a delivery of one line, and a line without a usable number, keep the plain refusal. */
 private static WorkflowViolation ofLine(WorkflowViolation e,ReceiptLineInput l,boolean several){
  // Who may receive is about the person, not about a line.
  return several&&e.line()==null&&l.lineNo()>=1&&!"receiver_is_orderer".equals(e.getMessage())?new WorkflowViolation(e.getMessage(),l.lineNo()):e;
 }
 private Map<String,Object> recordReceiptOnce(OperationWorkflow.Actor actor,UUID itemId,ReceiptRequest request){
  actor.require("m21:receive");
  if(request==null||request.lines()==null||request.lines().isEmpty()||request.lines().size()>200)
   throw new WorkflowViolation("invalid_receipt");
  code(request.receiptRef());
  Set<Integer> seen=new HashSet<>();
  StringBuilder canonical=new StringBuilder(itemId+"|"+request.receiptRef());
  StringBuilder legacy=new StringBuilder(itemId+"|"+request.receiptRef());
  // A delivery of several lines: a refusal about one line names it, so the person knows which row to correct.
  boolean several=request.lines().size()>1;
  for(ReceiptLineInput l:request.lines()){
   if(l==null)throw new WorkflowViolation("invalid_receipt");
   try{
   if(l.lineNo()<1||!seen.add(l.lineNo())||l.quantityReceived()<0||l.quantityReceived()>1_000_000||
     l.quantityAccepted()<0||l.quantityAccepted()>l.quantityReceived()||!CONDITIONS.contains(l.condition())||
     (l.quantityAccepted()<l.quantityReceived()&&"GOOD".equals(l.condition()))||
     (l.quantityAccepted()==l.quantityReceived()&&("DAMAGED".equals(l.condition())||"REJECTED".equals(l.condition()))))
    throw new WorkflowViolation("invalid_receipt");
   if(l.lot()!=null)code(l.lot());
   if(l.bin()!=null)code(l.bin());
   if(l.expiryDate()!=null){
    try{java.time.LocalDate.parse(l.expiryDate());}catch(RuntimeException e){throw new WorkflowViolation("invalid_receipt");}
   }
   if(l.shortDatedReason()!=null&&l.shortDatedReason().length()>500)throw new WorkflowViolation("invalid_receipt");
   }catch(WorkflowViolation e){throw ofLine(e,l,several);}
  }
  request.lines().stream().sorted(Comparator.comparingInt(ReceiptLineInput::lineNo)).forEach(l->{
   canonical.append('|').append(l.lineNo()).append(':').append(l.quantityReceived()).append(':')
    .append(l.quantityAccepted()).append(':').append(l.condition())
    .append(':').append(l.stockItemId()).append(':').append(l.lot()).append(':').append(l.bin())
    .append(':').append(l.expiryDate()).append(':').append(l.purchaseUnits()).append(':').append(l.quarantine())
    .append(':').append(l.packagingOk()).append(':').append(l.labelOk()).append(':').append(l.lotOk())
    .append(':').append(l.expiryOk()).append(':').append(l.temperatureOk()).append(':').append(l.coaOk())
    .append(':').append(l.shortDatedReason()).append(':').append(l.shortDatedApprovedBy());
   // Receipts stored before the stock fields existed carry this shorter digest; a retry of one of them must still be recognised.
   legacy.append('|').append(l.lineNo()).append(':').append(l.quantityReceived()).append(':')
    .append(l.quantityAccepted()).append(':').append(l.condition());
  });
  String digest=sha(canonical.toString());
  String legacyDigest=sha(legacy.toString());
  return store.scoped(actor,()->{
   Req req=requisition(actor,itemId);
   var prior=jdbc.queryForList("SELECT item_id,payload_digest FROM medicuria_operations.procurement_receipts "+
    "WHERE cell_id=? AND facility_id=? AND receipt_ref=?",actor.cell(),actor.facility(),request.receiptRef());
   if(!prior.isEmpty()){
    var p=prior.getFirst();
    if(!itemId.equals(p.get("item_id"))||(!digest.equals(p.get("payload_digest"))&&!legacyDigest.equals(p.get("payload_digest"))))
     throw new WorkflowViolation("receipt_ref_conflict");
    return summary(actor,itemId);
   }
   // Goods refused on a closed order may still be replaced (replacement_of_rejected_goods_allowed); each line is checked below.
   boolean closedOrder=!"ORDERED".equals(req.status());
   if(closedOrder&&!Set.of("RECEIVED","MATCHED","CLOSED").contains(req.status()))throw new WorkflowViolation("order_not_open_for_receipt");
   // 07-H10: an order the approver refused, or that was cancelled, can never be received into stock.
   // The decision is recorded as a procurement office form, so it is read here in the same scoped transaction.
   Long refused=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.procurement_office_forms WHERE cell_id=? "
    +"AND facility_id=? AND subject_id=? AND form_kind IN ('ORDER_REJECTION','ORDER_CANCEL')",Long.class,
    actor.cell(),actor.facility(),itemId);
   if(refused!=null&&refused>0)throw new WorkflowViolation("order_refused_or_cancelled");
   UUID receipt=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.procurement_receipts "+
    "(receipt_id,cell_id,facility_id,item_id,receipt_ref,payload_digest,received_by) VALUES (?,?,?,?,?,?,?)",
    receipt,actor.cell(),actor.facility(),itemId,request.receiptRef(),digest,actor.actor());
   var orderRow=jdbc.queryForList("SELECT supplier_ref,currency FROM medicuria_operations.procurement_orders "
    +"WHERE cell_id=? AND facility_id=? AND item_id=?",actor.cell(),actor.facility(),itemId);
   String supplierRef=orderRow.isEmpty()?null:String.valueOf(orderRow.getFirst().get("supplier_ref"));
   String orderCurrency=orderRow.isEmpty()?null:String.valueOf(orderRow.getFirst().get("currency")).trim();
   UUID ordererId=null;
   var orderAudit=jdbc.queryForList("SELECT actor_id FROM medicuria_operations.audit_events WHERE cell_id=? "
    +"AND facility_id=? AND item_id=? AND action='ORDER' ORDER BY occurred_at LIMIT 1",
    actor.cell(),actor.facility(),itemId);
   if(!orderAudit.isEmpty())ordererId=(UUID)orderAudit.getFirst().get("actor_id");
   boolean separationChecked=false,alone=false;
   for(ReceiptLineInput l:request.lines()){
    try{
    var ordered=jdbc.queryForList("SELECT quantity,unit_price_minor,stock_item_id,unit FROM medicuria_operations.procurement_lines "+
     "WHERE cell_id=? AND facility_id=? AND item_id=? AND line_no=?",actor.cell(),actor.facility(),itemId,l.lineNo());
    if(ordered.size()!=1)throw new WorkflowViolation("receipt_line_unknown");
    long linePrice=((Number)ordered.getFirst().get("unit_price_minor")).longValue();
    UUID lineStockItem=(UUID)ordered.getFirst().get("stock_item_id");
    // What may still arrive: the ordered quantity less what was accepted, or less what was delivered where refused goods are not replaced (V1953).
    Long open=jdbc.queryForObject("SELECT medicuria_operations.m21_line_to_receive(?,?,?,?)",Long.class,actor.cell(),actor.facility(),itemId,l.lineNo());
    if(open==null||l.quantityReceived()>open)throw new WorkflowViolation(closedOrder&&(open==null||open<=0)?"order_not_open_for_receipt":"over_receipt");
    UUID stockItemId=l.stockItemId()!=null?l.stockItemId():lineStockItem;
    boolean createsStock=l.quantityAccepted()>0&&stockItemId!=null;
    if(createsStock){
     if(l.lot()==null||l.bin()==null)throw new WorkflowViolation("invalid_receipt");
     if(!separationChecked){
      separationChecked=true;
      StockControlService.requireNotFrozen(jdbc,actor);
      // The hospital may let the person who asked or ordered also receive (receipt_needs_second_person = 0); PostgreSQL checks the same (V1727).
      alone=actor.actor().equals(req.createdBy())||actor.actor().equals(ordererId);
      if(alone&&!SecondPerson.oneMay(jdbc,actor,"M21",SecondPerson.RECEIPT))
       throw new WorkflowViolation("receiver_is_orderer");
     }
    }
    // New stock waits in quarantine only when the facility asks for it; the receiver may release a line, never add the rule.
    boolean quarantined=createsStock&&!Boolean.FALSE.equals(l.quarantine())
     &&FacilitySettings.number(jdbc,actor.cell(),actor.facility(),"M22","receipt_quarantine_on_receipt")!=0;
    java.time.LocalDate expiry=l.expiryDate()==null?null:java.time.LocalDate.parse(l.expiryDate());
    // Set only for stock that expires soon: the hospital's rule and the other person who accepted it (ShortDatedDelivery).
    String shortRule=null;UUID acceptedBy=l.shortDatedApprovedBy();
    if(createsStock&&expiry!=null){
     if(!expiry.isAfter(store.hospitalToday()))throw new WorkflowViolation("lot_expired");
     long warnDays=Math.max(FacilitySettings.number(jdbc,actor.cell(),actor.facility(),"M22","expiry_warning_days"),
      FacilitySettings.number(jdbc,actor.cell(),actor.facility(),"M22","receipt_min_shelf_life_days"));
     if(expiry.isBefore(store.hospitalToday().plusDays(warnDays))){
      shortRule=ShortDatedDelivery.rule(jdbc,actor.cell(),actor.facility());
      acceptedBy=ShortDatedDelivery.accept(shortRule,l.shortDatedReason(),actor.actor(),acceptedBy,
       ShortDatedDelivery.staff(jdbc,actor.cell(),actor.facility()));
      // Goods that wait for a confirmation are held, also where the hospital does not inspect deliveries.
      if(ShortDatedDelivery.CONFIRMS.equals(shortRule))quarantined=true;
     }
    }
    jdbc.update("INSERT INTO medicuria_operations.procurement_receipt_lines "
     +"(receipt_id,cell_id,facility_id,item_id,line_no,quantity_received,quantity_accepted,condition_code,"
     +"stock_item_id,lot_code,bin_code,expiry_date,check_packaging,check_label,check_lot,check_expiry,"
     +"check_temperature,check_coa,short_dated_reason,short_dated_approved_by,quarantined,short_dated_rule) "
     +"VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",receipt,actor.cell(),actor.facility(),itemId,l.lineNo(),
     l.quantityReceived(),l.quantityAccepted(),l.condition(),stockItemId,l.lot(),l.bin(),
     expiry==null?null:java.sql.Date.valueOf(expiry),l.packagingOk(),l.labelOk(),l.lotOk(),l.expiryOk(),
     l.temperatureOk(),l.coaOk(),
     l.shortDatedReason()==null||l.shortDatedReason().isBlank()?null:l.shortDatedReason().strip(),
     acceptedBy,quarantined,shortRule);
    if(shortRule!=null)audit(actor,request.commandId(),itemId,req,"SHORT_DATED_"+shortRule,
     sha(receipt+"|"+l.lineNo()+"|"+shortRule+"|"+acceptedBy+"|"+l.shortDatedReason().strip()));
    if(createsStock)createReceiptStock(actor,receipt,request,l,stockItemId,(String)ordered.getFirst().get("unit"),linePrice,supplierRef,orderCurrency,quarantined,expiry);
    }catch(WorkflowViolation e){throw ofLine(e,l,several);}
   }
   audit(actor,request.commandId(),itemId,req,"GOODS_RECEIPT_RECORDED",digest);
   if(alone)SecondPerson.audit(jdbc,actor,"M21",itemId,"GOODS_RECEIVED_WITHOUT_SECOND_PERSON",request.commandId(),"receipt|"+receipt);
   return summary(actor,itemId);
  });
 }

 /**
  * Creates the stock for one accepted GRN line in the same transaction: lot metadata (set-once),
  * balance and RECEIVE movement, weighted-average cost, and — unless the receiver recorded no
  * quarantine — an intake hold that keeps the quantity out of available stock until a second
  * person releases or rejects it (StockOfficeService intake decision). Pack conversion: when the
  * quantities were received in purchase units, the accepted quantity is multiplied by the item's
  * pack factor and the unit cost divided, so stock is always held in issue units.
  */
 private void createReceiptStock(OperationWorkflow.Actor actor,UUID receiptId,ReceiptRequest request,
   ReceiptLineInput l,UUID stockItemId,String lineUnit,long linePriceMinor,String supplierRef,String currency,boolean quarantined,
   java.time.LocalDate expiry){
  var itemRows=jdbc.queryForList("SELECT fields->>'medication' AS med FROM medicuria_operations.items "
   +"WHERE cell_id=? AND facility_id=? AND id=? AND module_id='M22' AND record_type='STOCK_ITEM'",
   actor.cell(),actor.facility(),stockItemId);
  if(itemRows.size()!=1)throw new WorkflowViolation("stock_item_not_found");
  if("true".equals(String.valueOf(itemRows.getFirst().get("med"))))throw new WorkflowViolation("m22_medication_item_refused");
  BigDecimal factor=BigDecimal.ONE;
  BigDecimal accepted=BigDecimal.valueOf(l.quantityAccepted());
  // Not said by the receiver (null): the unit of the order line says whether these are packs.
  boolean packs=l.purchaseUnits()!=null?l.purchaseUnits():lineUnit!=null&&!jdbc.queryForList("SELECT 1 FROM medicuria_operations.stock_item_profiles "
   +"WHERE cell_id=? AND facility_id=? AND item_id=? AND pack_factor IS NOT NULL AND purchase_unit=? AND purchase_unit IS DISTINCT FROM issue_unit",
   actor.cell(),actor.facility(),stockItemId,lineUnit).isEmpty();
  if(packs){
   var prof=jdbc.queryForList("SELECT pack_factor FROM medicuria_operations.stock_item_profiles "
    +"WHERE cell_id=? AND facility_id=? AND item_id=?",actor.cell(),actor.facility(),stockItemId);
   if(prof.isEmpty()||prof.getFirst().get("pack_factor")==null)throw new WorkflowViolation("pack_factor_missing");
   factor=new BigDecimal(String.valueOf(prof.getFirst().get("pack_factor")));
   accepted=accepted.multiply(factor);
   if(accepted.stripTrailingZeros().scale()>0)throw new WorkflowViolation("invalid_receipt");
  }
  long stockQty=accepted.longValueExact();
  BigDecimal unitCost=BigDecimal.valueOf(linePriceMinor).divide(factor,4,java.math.RoundingMode.HALF_UP);
  long unitCostMinor=unitCost.setScale(0,java.math.RoundingMode.HALF_UP).longValue();
  // The average cost counts accepted goods only: goods that wait for the inspection enter it at their release (StockOfficeService.decideIntake, V1954).
  if(quarantined)AverageCost.firstSeen(jdbc,actor.cell(),actor.facility(),stockItemId,unitCost,currency);
  else AverageCost.add(jdbc,actor.cell(),actor.facility(),stockItemId,stockQty,BigDecimal.valueOf(linePriceMinor).multiply(BigDecimal.valueOf(l.quantityAccepted())),currency);
  // Lot metadata is set once; a different expiry for the same lot is refused, never rewritten.
  jdbc.update("INSERT INTO medicuria_operations.stock_lots (cell_id,facility_id,item_id,lot_code,expiry_date,supplier_ref,"
   +"recorded_by,unit_cost_minor,currency) VALUES (?,?,?,?,?,?,?,?,?) ON CONFLICT (cell_id,facility_id,item_id,lot_code) DO NOTHING",
   actor.cell(),actor.facility(),stockItemId,l.lot(),expiry==null?null:java.sql.Date.valueOf(expiry),supplierRef,
   actor.actor(),unitCostMinor,currency);
  var lotRow=jdbc.queryForList("SELECT expiry_date::text AS exp FROM medicuria_operations.stock_lots "
   +"WHERE item_id=? AND lot_code=?",stockItemId,l.lot());
  String storedExpiry=lotRow.isEmpty()?null:lotRow.getFirst().get("exp")==null?null:String.valueOf(lotRow.getFirst().get("exp"));
  // Also when the batch is known without a date (loaded so, or an earlier delivery): keeping it undated would silence every expiry check.
  if(expiry!=null&&!expiry.toString().equals(storedExpiry))
   throw new WorkflowViolation("lot_metadata_immutable");
  jdbc.update("INSERT INTO medicuria_operations.stock_balances (cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) "
   +"VALUES (?,?,?,?,?,0,0,1) ON CONFLICT (cell_id,facility_id,item_id,lot_code,bin_code) DO NOTHING",
   actor.cell(),actor.facility(),stockItemId,l.lot(),l.bin());
  var bal=jdbc.queryForList("SELECT on_hand,held,version FROM medicuria_operations.stock_balances "
   +"WHERE item_id=? AND lot_code=? AND bin_code=? FOR UPDATE",stockItemId,l.lot(),l.bin());
  if(bal.size()!=1)throw new WorkflowViolation("stock_balance_not_found");
  long newOnHand=((Number)bal.getFirst().get("on_hand")).longValue()+stockQty;
  long newHeld=((Number)bal.getFirst().get("held")).longValue()+(quarantined?stockQty:0);
  if(jdbc.update("UPDATE medicuria_operations.stock_balances SET on_hand=?,held=?,version=version+1 "
   +"WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?",
   newOnHand,newHeld,stockItemId,l.lot(),l.bin(),((Number)bal.getFirst().get("version")).longValue())!=1)
   throw new WorkflowViolation("stale_stock_balance");
  // Without an inspection the goods would be usable at once; a recalled batch never is.
  if(!quarantined&&stockQty>0)StockControlService.keepHeldByRecall(jdbc,actor,stockItemId,l.lot(),l.bin(),stockQty);
  jdbc.update("INSERT INTO medicuria_operations.stock_movements (movement_id,cell_id,facility_id,item_id,lot_code,bin_code,"
   +"movement,quantity,actor_id,command_id,reference_code,direction,unit_cost_minor) VALUES (?,?,?,?,?,?,'RECEIVE',?,?,?,?,'INCREASE',?)",
   UUID.randomUUID(),actor.cell(),actor.facility(),stockItemId,l.lot(),l.bin(),stockQty,actor.actor(),
   request.commandId()==null?UUID.randomUUID()
    :UUID.nameUUIDFromBytes((request.commandId()+":GRN:"+l.lineNo()).getBytes(java.nio.charset.StandardCharsets.UTF_8)),
   request.receiptRef(),unitCostMinor);
  // One hold per receipt line (UNIQUE receipt_id,line_no in V524); a repeated receipt is answered before this point.
  if(quarantined)jdbc.update("INSERT INTO medicuria_operations.stock_intake_holds (hold_id,cell_id,facility_id,receipt_id,"
   +"line_no,stock_item_id,lot_code,bin_code,quantity,received_by,cost_counted) VALUES (?,?,?,?,?,?,?,?,?,?,false)",
   UUID.randomUUID(),actor.cell(),actor.facility(),receiptId,l.lineNo(),stockItemId,l.lot(),l.bin(),stockQty,
   actor.actor());
 }

 /** Supplier invoice entry (procurement officer); one invoice per order, invoice numbers unique per facility. */
 public Map<String,Object> recordInvoice(OperationWorkflow.Actor actor,UUID itemId,InvoiceRequest request){
  try{return recordInvoiceOnce(actor,itemId,request);}
  catch(org.springframework.dao.DataIntegrityViolationException e){throw new WorkflowViolation(OperationsErrors.retiredOr(e,"concurrent_conflict"));}
 }
 /**
  * Records the one supplier invoice of a requisition. Needs m21:order, after the goods are received and in the currency of the order. The same
  * invoice again returns the summary.
  */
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
  return store.scoped(actor,()->{shownRequisition(actor,itemId);return summary(actor,itemId);});
 }
 /**
  * Lines, receipts, invoice, match and budget of one requisition. Amounts are exact minor units, never rounded. "threeWayAgrees" is strict
  * equality; "withinTolerance" applies the hospital's percentage to the ordered amount.
  */
 private Map<String,Object> summary(OperationWorkflow.Actor actor,UUID itemId){
  Map<String,Object> out=new LinkedHashMap<>();
  var item=jdbc.queryForMap("SELECT status,version,fields->>'costCentre' AS cc,fields->>'currency' AS cur "+
   "FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=?",actor.cell(),actor.facility(),itemId);
  out.put("itemId",itemId.toString());out.put("status",item.get("status"));
  out.put("aggregateVersion",item.get("version"));
  var lines=lines(actor,itemId);
  out.put("lines",lines);
  // What may still arrive of each line, replacements of refused goods included: the receipt form asks for exactly this.
  out.put("toReceive",jdbc.queryForList("SELECT line_no AS \"lineNo\",medicuria_operations.m21_line_to_receive(cell_id,facility_id,item_id,line_no) AS quantity "
   +"FROM medicuria_operations.procurement_lines WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY line_no",actor.cell(),actor.facility(),itemId));
  BigDecimal ordered=BigDecimal.ZERO;
  for(var l:lines)ordered=ordered.add(BigDecimal.valueOf(l.quantity()).multiply(BigDecimal.valueOf(l.unitPriceMinor())));
  out.put("orderedMinor",ordered.toPlainString());
  out.put("receipts",jdbc.queryForList(
   "SELECT r.receipt_ref,r.received_at,l.line_no,l.quantity_received,l.quantity_accepted,l.condition_code,"
   +"l.stock_item_id::text AS stock_item_id,l.lot_code,l.bin_code,l.expiry_date::text AS expiry_date,"
   +"l.check_packaging,l.check_label,l.check_lot,l.check_expiry,l.check_temperature,l.check_coa,"
   +"l.short_dated_reason,l.short_dated_approved_by::text AS short_dated_approved_by,l.short_dated_rule,l.quarantined,"
   +"ih.hold_id::text AS intake_hold_id,ih.state AS intake_state "
   +"FROM medicuria_operations.procurement_receipts r JOIN medicuria_operations.procurement_receipt_lines l "
   +"ON l.receipt_id=r.receipt_id AND l.cell_id=r.cell_id AND l.facility_id=r.facility_id "
   +"LEFT JOIN medicuria_operations.stock_intake_holds ih ON ih.receipt_id=r.receipt_id AND ih.line_no=l.line_no "
   +"WHERE r.cell_id=? AND r.facility_id=? AND r.item_id=? ORDER BY r.received_at,r.receipt_ref,l.line_no",
   actor.cell(),actor.facility(),itemId));
  BigDecimal accepted=jdbc.queryForObject("SELECT coalesce(sum(medicuria_operations.m21_receipt_line_accepted(r.cell_id,r.facility_id,r.receipt_id,r.line_no,r.quantity_accepted)::numeric*l.unit_price_minor),0) "+
   "FROM medicuria_operations.procurement_receipt_lines r JOIN medicuria_operations.procurement_lines l "+
   "ON l.cell_id=r.cell_id AND l.facility_id=r.facility_id AND l.item_id=r.item_id AND l.line_no=r.line_no "+
   "WHERE r.cell_id=? AND r.facility_id=? AND r.item_id=?",BigDecimal.class,actor.cell(),actor.facility(),itemId);
  out.put("acceptedMinor",accepted.toPlainString());
  var invoice=jdbc.queryForList("SELECT invoice_ref,amount_minor,currency,recorded_at FROM medicuria_operations.procurement_invoices "+
   "WHERE cell_id=? AND facility_id=? AND item_id=?",actor.cell(),actor.facility(),itemId);
  out.put("invoice",invoice.isEmpty()?null:invoice.getFirst());
  long tolerance=FacilitySettings.number(jdbc,actor.cell(),actor.facility(),"M21","match_tolerance_percent");
  BigDecimal invoiced=invoice.isEmpty()?null:BigDecimal.valueOf(((Number)invoice.getFirst().get("amount_minor")).longValue());
  BigDecimal diff=invoiced==null?null:invoiced.subtract(accepted).abs();
  boolean withinTolerance=invoiced!=null&&accepted.signum()>0&&accepted.compareTo(ordered)<=0
   &&(ordered.signum()==0?diff.signum()==0:diff.multiply(BigDecimal.valueOf(100)).compareTo(ordered.multiply(BigDecimal.valueOf(tolerance)))<=0);
  boolean agrees=!invoice.isEmpty()&&accepted.signum()>0&&accepted.compareTo(ordered)<=0
   &&accepted.compareTo(invoiced)==0;
  out.put("threeWayAgrees",agrees);
  out.put("withinTolerance",withinTolerance);
  out.put("tolerancePercent",tolerance);
  out.put("differenceMinor",diff==null?null:diff.toPlainString());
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
  if(!Set.of("PO","GRN","REQUISITION","RFQ").contains(kind))throw new WorkflowViolation("unknown_document");
  if(kind.equals("GRN"))code(receiptRef);
  return store.scoped(actor,()->{
   requisition(actor,itemId);
   var order=jdbc.queryForList("SELECT supplier_ref,purchase_ref,amount_minor,currency,state,ordered_at "+
    "FROM medicuria_operations.procurement_orders WHERE cell_id=? AND facility_id=? AND item_id=?",
    actor.cell(),actor.facility(),itemId);
   boolean needsOrder=kind.equals("PO")||kind.equals("GRN");
   if(needsOrder&&order.isEmpty())throw new WorkflowViolation("purchase_order_not_issued");
   var o=order.isEmpty()?null:order.getFirst();
   var base=jdbc.queryForMap("SELECT created_by,fields->>'costCentre' AS cc,fields->>'title' AS title,fields->>'urgencyCode' AS urgency,fields->>'departmentCode' AS department,fields->>'deliveryNeedCode' AS delivery,fields->>'paymentTermsCode' AS payment "+
    "FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND id=?",actor.cell(),actor.facility(),itemId);
   Map<String,Object> doc=new LinkedHashMap<>();
   doc.put("code",switch(kind){case "PO"->"P15";case "GRN"->"P16";case "REQUISITION"->"P13";default->"P14";});
   doc.put("titleEn",switch(kind){case "PO"->"Purchase order";case "GRN"->"Goods receipt note";case "REQUISITION"->"Purchase requisition";default->"Request for quotation";});
   doc.put("titleFr",switch(kind){case "PO"->"Bon de commande";case "GRN"->"Bon de réception des marchandises";case "REQUISITION"->"Demande d'achat";default->"Demande de devis";});
   doc.put("templateStatus","BLANK_SPECIMEN_UNAPPROVED");
   doc.put("contentStatus",switch(kind){case "PO"->"RECORDED_ORDER";case "GRN"->"RECORDED_RECEIPT";default->"RECORDED_REQUISITION";});
   doc.put("releaseStatus","NOT_APPROVED_FOR_RELEASE");
   doc.put("validAsOriginal",false);
   doc.put("itemId",itemId.toString());
   doc.put("purchaseRef",o==null?null:o.get("purchase_ref"));
   doc.put("supplierRef",o==null?null:o.get("supplier_ref"));
   doc.put("costCentre",base.get("cc"));
   doc.put("urgencyCode",base.get("urgency"));doc.put("departmentCode",base.get("department"));
   doc.put("deliveryNeedCode",base.get("delivery"));doc.put("paymentTermsCode",base.get("payment"));
   doc.put("currency",o==null?null:((String)o.get("currency")).trim());
   doc.put("requesterId",base.get("created_by").toString());
   var orderAudit=jdbc.queryForList("SELECT actor_id FROM medicuria_operations.audit_events WHERE cell_id=? AND "
    +"facility_id=? AND item_id=? AND action='ORDER' ORDER BY occurred_at LIMIT 1",actor.cell(),actor.facility(),itemId);
   doc.put("orderedBy",orderAudit.isEmpty()?null:orderAudit.getFirst().get("actor_id").toString());
   var approvals=jdbc.queryForList("SELECT actor_id FROM medicuria_operations.audit_events WHERE cell_id=? AND "+
    "facility_id=? AND item_id=? AND action='APPROVE' ORDER BY occurred_at LIMIT 1",actor.cell(),actor.facility(),itemId);
   doc.put("approverId",approvals.isEmpty()?null:approvals.getFirst().get("actor_id").toString());
   if(kind.equals("REQUISITION")||kind.equals("RFQ")){
    doc.put("lines",lines(actor,itemId));
    doc.put("requisitionTitle",base.get("title"));
    if(kind.equals("RFQ"))doc.put("quotations",jdbc.queryForList(
     "SELECT supplier_ref::text AS \"supplierRef\",quote_ref AS \"quoteRef\",amount_minor AS \"amountMinor\",currency,"
     +"valid_until::text AS \"validUntil\" FROM medicuria_operations.procurement_quotations "
     +"WHERE cell_id=? AND facility_id=? AND item_id=? ORDER BY amount_minor,quote_id",
     actor.cell(),actor.facility(),itemId));
   }else if(kind.equals("PO")){
    doc.put("orderedAt",moment(o.get("ordered_at")));
    doc.put("lines",lines(actor,itemId));
    doc.put("totalMinor",String.valueOf(((Number)o.get("amount_minor")).longValue()));
   }else{
    var rows=jdbc.queryForList("SELECT r.received_by,r.received_at,l.line_no,l.quantity_received,l.quantity_accepted,"
     +"l.condition_code,l.stock_item_id::text AS stock_item_id,l.lot_code,l.bin_code,l.expiry_date::text AS expiry_date,"
     +"l.check_packaging,l.check_label,l.check_lot,l.check_expiry,l.check_temperature,l.check_coa,"
     +"l.short_dated_reason,l.quarantined,ih.state AS intake_state "
     +"FROM medicuria_operations.procurement_receipts r JOIN medicuria_operations.procurement_receipt_lines l "
     +"ON l.receipt_id=r.receipt_id AND l.cell_id=r.cell_id AND l.facility_id=r.facility_id "
     +"LEFT JOIN medicuria_operations.stock_intake_holds ih ON ih.receipt_id=r.receipt_id AND ih.line_no=l.line_no "
     +"WHERE r.cell_id=? AND r.facility_id=? AND r.item_id=? AND r.receipt_ref=? ORDER BY l.line_no",
     actor.cell(),actor.facility(),itemId,receiptRef);
    if(rows.isEmpty())throw new WorkflowViolation("not_found");
    doc.put("receiptRef",receiptRef);
    doc.put("receivedBy",rows.getFirst().get("received_by").toString());
    doc.put("receivedAt",moment(rows.getFirst().get("received_at")));
    List<Map<String,Object>> receiptLines=new ArrayList<>();
    for(var r:rows){
     Map<String,Object> line=new LinkedHashMap<>();
     line.put("lineNo",r.get("line_no"));line.put("quantityReceived",r.get("quantity_received"));
     line.put("quantityAccepted",r.get("quantity_accepted"));line.put("condition",r.get("condition_code"));
     line.put("stockItemId",r.get("stock_item_id"));line.put("lot",r.get("lot_code"));line.put("bin",r.get("bin_code"));
     line.put("expiryDate",r.get("expiry_date"));
     line.put("packagingOk",r.get("check_packaging"));line.put("labelOk",r.get("check_label"));
     line.put("lotOk",r.get("check_lot"));line.put("expiryOk",r.get("check_expiry"));
     line.put("temperatureOk",r.get("check_temperature"));line.put("coaOk",r.get("check_coa"));
     line.put("shortDatedReason",r.get("short_dated_reason"));line.put("quarantined",r.get("quarantined"));
     line.put("intakeState",r.get("intake_state"));
     receiptLines.add(line);
    }
    doc.put("lines",receiptLines);
   }
   doc.put("contentDigest",sha(doc.toString()));
   return doc;
  });
 }

 /** A moment with its zone (…Z), whatever the clock of the server: without one the reader takes it for another hour, and near midnight for another day. */
 private static String moment(Object at){return ((java.sql.Timestamp)at).toInstant().toString();}

 /** Supplier performance from recorded receipts only: completeness (accepted of received) and quality
  *  issues (damaged/rejected/short lines). On-time cannot be computed — orders record no due date —
  *  so it stays null with the reason named, never invented. */
 public List<Map<String,Object>> supplierPerformance(OperationWorkflow.Actor actor,int limit){
  actor.require("m21:read");
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  return store.scoped(actor,()->jdbc.queryForList(
   "SELECT o.supplier_ref AS \"supplierRef\",s.fields->>'title' AS \"supplierTitle\",count(DISTINCT o.item_id) AS orders,"
   +"min(o.currency) AS currency,"
   +"COALESCE((SELECT sum(rl.quantity_received) FROM medicuria_operations.procurement_receipt_lines rl "
   +" JOIN medicuria_operations.procurement_orders o2 ON o2.cell_id=rl.cell_id AND o2.facility_id=rl.facility_id AND o2.item_id=rl.item_id "
   +" WHERE rl.cell_id=o.cell_id AND rl.facility_id=o.facility_id AND o2.supplier_ref=o.supplier_ref),0) AS received,"
   +"COALESCE((SELECT sum(medicuria_operations.m21_receipt_line_accepted(rl.cell_id,rl.facility_id,rl.receipt_id,rl.line_no,rl.quantity_accepted)) FROM medicuria_operations.procurement_receipt_lines rl "
   +" JOIN medicuria_operations.procurement_orders o2 ON o2.cell_id=rl.cell_id AND o2.facility_id=rl.facility_id AND o2.item_id=rl.item_id "
   +" WHERE rl.cell_id=o.cell_id AND rl.facility_id=o.facility_id AND o2.supplier_ref=o.supplier_ref),0) AS accepted,"
   +"COALESCE((SELECT count(*) FROM medicuria_operations.procurement_receipt_lines rl "
   +" JOIN medicuria_operations.procurement_orders o2 ON o2.cell_id=rl.cell_id AND o2.facility_id=rl.facility_id AND o2.item_id=rl.item_id "
   +" WHERE rl.cell_id=o.cell_id AND rl.facility_id=o.facility_id AND o2.supplier_ref=o.supplier_ref "
   +" AND rl.condition_code IN('DAMAGED','REJECTED','SHORT')),0) AS \"qualityIssues\","
   +"COALESCE((SELECT count(*) FROM medicuria_operations.procurement_returns rt "
   +" JOIN medicuria_operations.procurement_orders o2 ON o2.cell_id=rt.cell_id AND o2.facility_id=rt.facility_id AND o2.item_id=rt.item_id "
   +" WHERE rt.cell_id=o.cell_id AND rt.facility_id=o.facility_id AND o2.supplier_ref=o.supplier_ref),0) AS returns,"
   +"NULL::numeric AS \"onTimePercent\",'NO_DUE_DATE_RECORDED' AS \"onTimeBasis\" "
   +"FROM medicuria_operations.procurement_orders o "
   +"LEFT JOIN medicuria_operations.items s ON s.cell_id=o.cell_id AND s.facility_id=o.facility_id "
   +" AND s.id::text=o.supplier_ref AND s.record_type='SUPPLIER' "
   +"WHERE o.cell_id=? AND o.facility_id=? GROUP BY o.supplier_ref,s.fields->>'title',o.cell_id,o.facility_id "
   +"ORDER BY orders DESC,o.supplier_ref LIMIT ?",actor.cell(),actor.facility(),limit));
 }

 /** Supplier returns with their credit-note expectation (V524 tracking columns). */
 public List<Map<String,Object>> supplierReturnsCredit(OperationWorkflow.Actor actor,int limit){
  actor.require("m21:read");
  if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");
  return store.scoped(actor,()->jdbc.queryForList(
   "SELECT r.return_id::text AS \"returnId\",r.return_ref AS \"returnRef\",r.item_id::text AS \"itemId\","
   +"o.purchase_ref AS \"purchaseRef\",o.supplier_ref AS \"supplierRef\",s.fields->>'title' AS \"supplierTitle\","
   +"r.line_no AS \"lineNo\",r.quantity,r.reason_code AS \"reasonCode\",r.returned_at::text AS \"returnedAt\","
   +"r.credit_note_ref AS \"creditNoteRef\",r.credit_state AS \"creditState\","
   +"r.credit_recorded_by::text AS \"creditRecordedBy\",r.credit_recorded_at::text AS \"creditRecordedAt\" "
   +"FROM medicuria_operations.procurement_returns r "
   +"LEFT JOIN medicuria_operations.procurement_orders o ON o.cell_id=r.cell_id AND o.facility_id=r.facility_id AND o.item_id=r.item_id "
   +"LEFT JOIN medicuria_operations.items s ON s.cell_id=r.cell_id AND s.facility_id=r.facility_id "
   +" AND s.id::text=o.supplier_ref AND s.record_type='SUPPLIER' "
   +"WHERE r.cell_id=? AND r.facility_id=? ORDER BY r.returned_at DESC,r.return_ref LIMIT ?",
   actor.cell(),actor.facility(),limit));
 }

 public record CreditNoteRequest(String creditNoteRef,String creditState,UUID commandId){}
 /** Records the credit note (or replacement/waiver) expected for a supplier return. Append-only tracking:
  *  the return itself never changes; finance stays unconnected, so this records the hospital's expectation. */
 public Map<String,Object> recordCreditNote(OperationWorkflow.Actor actor,UUID returnId,CreditNoteRequest request){
  actor.require("m21:match");
  if(returnId==null||request==null||request.commandId()==null||request.creditState()==null
   ||!Set.of("RECEIVED","REPLACED","WAIVED").contains(request.creditState()))
   throw new WorkflowViolation("invalid_credit_note");
  String ref=request.creditNoteRef()==null||request.creditNoteRef().isBlank()?null:request.creditNoteRef().strip();
  if(ref!=null&&(ref.length()>160||ref.chars().anyMatch(c->c<32)))throw new WorkflowViolation("invalid_credit_note");
  if(!"WAIVED".equals(request.creditState())&&ref==null)throw new WorkflowViolation("invalid_credit_note");
  return store.scoped(actor,()->{
   var rows=jdbc.queryForList("SELECT return_ref,item_id,credit_state,credit_note_ref FROM medicuria_operations.procurement_returns "
    +"WHERE return_id=? FOR UPDATE",returnId);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   var r=rows.getFirst();
   if(!"EXPECTED".equals(r.get("credit_state"))){
    if(request.creditState().equals(r.get("credit_state"))&&Objects.equals(ref,r.get("credit_note_ref")))
     return creditView(returnId);
    throw new WorkflowViolation("credit_already_recorded");
   }
   jdbc.update("UPDATE medicuria_operations.procurement_returns SET credit_note_ref=?,credit_state=?,"
    +"credit_recorded_by=?,credit_recorded_at=clock_timestamp() WHERE return_id=?",
    ref,request.creditState(),actor.actor(),returnId);
   Req req=requisition(actor,(UUID)r.get("item_id"));
   audit(actor,request.commandId(),(UUID)r.get("item_id"),req,"SUPPLIER_CREDIT_RECORDED",
    sha(returnId+"|"+request.creditState()+"|"+ref));
   return creditView(returnId);
  });
 }
 private Map<String,Object> creditView(UUID returnId){
  return jdbc.queryForMap("SELECT return_id::text AS \"returnId\",return_ref AS \"returnRef\",item_id::text AS \"itemId\","
   +"credit_note_ref AS \"creditNoteRef\",credit_state AS \"creditState\",returned_at::text AS \"returnedAt\" "
   +"FROM medicuria_operations.procurement_returns WHERE return_id=?",returnId);
 }
}
