package org.medicuria.operations;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.LocalDate;
import java.time.format.DateTimeParseException;
import java.util.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Service;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;

/**
 * M22 general-stores controls added on top of the existing stock ledger (non-medication stock only):
 * lot expiry metadata, reorder levels and reports, maker-checker signed adjustments with mandatory
 * reason codes (including count-variance adjustments), bin-to-bin transfers, issue notes and lot
 * traceability. Everything runs inside OperationsStore.scoped() (restricted runtime role, FORCE RLS
 * cell+facility scope derived from the verified actor). It never touches medication stock (M13).
 */
@Service
public final class StockControlService {
 private final OperationsStore store;
 private final JdbcTemplate jdbc;
 public StockControlService(OperationsStore store,JdbcTemplate jdbc){
  this.store=Objects.requireNonNull(store);this.jdbc=Objects.requireNonNull(jdbc);
 }

 // ---------------------------------------------------------------- helpers
 private static String code(String value){
  if(value==null||!value.matches("[A-Za-z0-9_.:/-]{1,160}"))throw new WorkflowViolation("invalid_reference");
  return value;
 }
 private static void bounded(int limit){if(limit<1||limit>200)throw new WorkflowViolation("invalid_limit");}
 private static String sha(String text){
  try{return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));}
  catch(NoSuchAlgorithmException e){throw new IllegalStateException("sha256_unavailable",e);}
 }
 private static long num(Object o){return ((Number)o).longValue();}
 /** A count freeze (V524) stops dispatch/receipt movements in the owned paths; stock taken during a
  *  count would make the counted figure move. Adjustments from a finished count are not frozen. */
 static void requireNotFrozen(JdbcTemplate jdbc,OperationWorkflow.Actor actor){
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_count_freezes"
   +" WHERE cell_id=? AND facility_id=? AND ended_at IS NULL",Long.class,actor.cell(),actor.facility());
  if(n!=null&&n>0)throw new WorkflowViolation("stock_count_frozen");
 }
 /** Whether a recall, quarantine or excursion of this batch is open. Such a batch is not handed out and stays held until that record is closed. */
 static boolean batchRecalled(JdbcTemplate jdbc,OperationWorkflow.Actor actor,String lot){
  Long n=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_recalls WHERE cell_id=? AND facility_id=? AND lot_code=? AND status='OPEN'",
   Long.class,actor.cell(),actor.facility(),lot);
  return n!=null&&n>0;
 }
 /**
  * Stock of a batch became usable (inspection passed, goods received, a pick undone, a correction). While a recall of the batch is open the
  * recall holds it at once: only closing the recall makes it usable. True when it was held. V1398 refuses the step in the database without this.
  */
 static boolean keepHeldByRecall(JdbcTemplate jdbc,OperationWorkflow.Actor actor,UUID item,String lot,String bin,long qty){
  var open=jdbc.queryForList("SELECT recall_id FROM medicuria_operations.stock_recalls WHERE cell_id=? AND facility_id=? AND lot_code=? AND status='OPEN'"
   +" ORDER BY created_at LIMIT 1 FOR UPDATE",UUID.class,actor.cell(),actor.facility(),lot);
  if(open.isEmpty())return false;
  if(jdbc.update("UPDATE medicuria_operations.stock_balances SET held=held+?,version=version+1 WHERE cell_id=? AND facility_id=? AND item_id=? AND lot_code=? AND bin_code=?",
    qty,actor.cell(),actor.facility(),item,lot,bin)!=1)throw new WorkflowViolation("stock_balance_not_found");
  jdbc.update("INSERT INTO medicuria_operations.stock_recall_holds AS h (recall_id,cell_id,facility_id,item_id,lot_code,bin_code,quantity)"
   +" VALUES (?,?,?,?,?,?,?) ON CONFLICT (recall_id,item_id,lot_code,bin_code) DO UPDATE SET quantity=h.quantity+EXCLUDED.quantity",
   open.getFirst(),actor.cell(),actor.facility(),item,lot,bin,qty);
  jdbc.update("UPDATE medicuria_operations.stock_recalls SET held_quantity=held_quantity+? WHERE recall_id=?",qty,open.getFirst());
  return true;
 }
 /** The M22 stock item must exist in the actor scope (RLS) and be a STOCK_ITEM. */
 private Map<String,Object> stockItem(UUID id){
  if(id==null)throw new WorkflowViolation("not_found");
  var rows=jdbc.queryForList("SELECT record_type,status,version,fields->>'medication' AS med,fields->>'stockClass' AS cls "+
   "FROM medicuria_operations.items "+
   "WHERE id=? AND module_id='M22' FOR SHARE",id);
  if(rows.size()!=1)throw new WorkflowViolation("not_found");
  if(!"STOCK_ITEM".equals(rows.getFirst().get("record_type")))throw new WorkflowViolation("record_type_denied");
  org.medicuria.operations.domain.StockClassGuard.checkStored((String)rows.getFirst().get("med"),(String)rows.getFirst().get("cls"));
  return rows.getFirst();
 }
 /** Audit row of one stores action on a stock item, in the caller's transaction; the id of the row. */
 private UUID auditRow(OperationWorkflow.Actor actor,UUID item,String action,UUID command,String digestSource){
  var it=jdbc.queryForMap("SELECT status,version FROM medicuria_operations.items WHERE id=?",item);
  UUID id=UUID.randomUUID();
  jdbc.update("INSERT INTO medicuria_operations.audit_events (event_id,cell_id,facility_id,item_id,module_id,"+
   "action,from_status,to_status,item_version,actor_id,command_id,field_digest) VALUES (?,?,?,?,'M22',?,?,?,?,?,?,?)",
   id,actor.cell(),actor.facility(),item,action,it.get("status"),it.get("status"),num(it.get("version")),
   actor.actor(),command,sha(digestSource));
  return id;
 }
 /** Audit row and outbox event of one stores action on a stock item, in the caller's transaction. */
 private void audit(OperationWorkflow.Actor actor,UUID item,String action,UUID command,String digestSource){
  UUID id=auditRow(actor,item,action,command,digestSource);
  jdbc.update("INSERT INTO medicuria_operations.outbox (event_id,cell_id,facility_id,item_id,module_id,event_type,"+
   "event_version,payload) VALUES (?,?,?,?,'M22',?,?,?::jsonb)",
   id,actor.cell(),actor.facility(),item,action,num(jdbc.queryForMap("SELECT version FROM medicuria_operations.items WHERE id=?",item).get("version")),
   "{\"itemId\":\""+item+"\",\"module\":\"M22\",\"action\":\""+action+"\"}");
 }
 private Map<String,Object> balanceRow(UUID item,String lot,String bin,boolean lock){
  var rows=jdbc.queryForList("SELECT on_hand,reserved,held,version FROM medicuria_operations.stock_balances "+
   "WHERE item_id=? AND lot_code=? AND bin_code=?"+(lock?" FOR UPDATE":""),item,lot,bin);
  if(rows.size()!=1)throw new WorkflowViolation("stock_balance_not_found");
  return rows.getFirst();
 }
 private void rejectExpired(UUID item,String lot){
  Long expired=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_lots "+
   "WHERE item_id=? AND lot_code=? AND expiry_date<medicuria_operations.hospital_today()",Long.class,item,lot);
  if(expired!=null&&expired>0)throw new WorkflowViolation("lot_expired");
 }

 // ---------------------------------------------------------------- lot metadata
 public record LotRequest(String lot,String expiryDate,String supplierRef){}
 /** Records set-once lot expiry/supplier metadata. Re-posting identical metadata is a no-op; changes are denied. */
 public Map<String,Object> recordLot(OperationWorkflow.Actor actor,UUID itemId,LotRequest req){
  actor.require("m22:receive");
  if(req==null)throw new WorkflowViolation("invalid_lot");
  String lot=code(req.lot());
  String supplier=req.supplierRef()==null?null:code(req.supplierRef());
  final LocalDate expiry;
  try{expiry=req.expiryDate()==null?null:LocalDate.parse(req.expiryDate());}
  catch(DateTimeParseException e){throw new WorkflowViolation("invalid_expiry_date");}
  if(expiry!=null&&(expiry.getYear()<2000||expiry.getYear()>2200))throw new WorkflowViolation("invalid_expiry_date");
  return store.scoped(actor,()->{
   stockItem(itemId);
   jdbc.update("INSERT INTO medicuria_operations.stock_lots (cell_id,facility_id,item_id,lot_code,expiry_date,supplier_ref,recorded_by) "+
    "VALUES (?,?,?,?,?,?,?) ON CONFLICT (cell_id,facility_id,item_id,lot_code) DO NOTHING",
    actor.cell(),actor.facility(),itemId,lot,expiry==null?null:java.sql.Date.valueOf(expiry),supplier,actor.actor());
   var row=jdbc.queryForMap("SELECT lot_code AS lot,expiry_date::text AS \"expiryDate\",supplier_ref AS \"supplierRef\","+
    "recorded_by::text AS \"recordedBy\" FROM medicuria_operations.stock_lots WHERE item_id=? AND lot_code=?",itemId,lot);
   if(!Objects.equals(row.get("expiryDate"),expiry==null?null:expiry.toString())||
      !Objects.equals(row.get("supplierRef"),supplier))throw new WorkflowViolation("lot_metadata_immutable");
   return row;
  });
 }

 // ---------------------------------------------------------------- reorder levels and reports
 public record ReorderRequest(long reorderPoint,long reorderQuantity,Long maxLevel,Long expectedVersion){}
 /**
  * Sets when an item is reordered and how much. Needs m22:reorder or m22:settings_manage. expectedVersion 0 creates the level; any other value must be the present
  * version.
  */
 public Map<String,Object> setReorderLevel(OperationWorkflow.Actor actor,UUID itemId,ReorderRequest req){
  actor.requireAny("m22:reorder","m22:settings_manage");
  if(req==null||req.reorderPoint()<0||req.reorderPoint()>1_000_000_000||req.reorderQuantity()<1||
     req.reorderQuantity()>1_000_000_000||(req.maxLevel()!=null&&(req.maxLevel()<req.reorderPoint()||req.maxLevel()>1_000_000_000)))
   throw new WorkflowViolation("invalid_reorder_level");
  return store.scoped(actor,()->{
   stockItem(itemId);
   var existing=jdbc.queryForList("SELECT version FROM medicuria_operations.stock_reorder_levels WHERE item_id=? FOR UPDATE",itemId);
   long expected=req.expectedVersion()==null?0:req.expectedVersion();
   if(existing.isEmpty()){
    if(expected!=0)throw new WorkflowViolation("stale_version");
    jdbc.update("INSERT INTO medicuria_operations.stock_reorder_levels (cell_id,facility_id,item_id,reorder_point,"+
     "reorder_quantity,max_level,updated_by) VALUES (?,?,?,?,?,?,?)",actor.cell(),actor.facility(),itemId,
     req.reorderPoint(),req.reorderQuantity(),req.maxLevel(),actor.actor());
   }else{
    if(num(existing.getFirst().get("version"))!=expected)throw new WorkflowViolation("stale_version");
    jdbc.update("UPDATE medicuria_operations.stock_reorder_levels SET reorder_point=?,reorder_quantity=?,max_level=?,"+
     "version=version+1,updated_by=?,updated_at=clock_timestamp() WHERE item_id=?",
     req.reorderPoint(),req.reorderQuantity(),req.maxLevel(),actor.actor(),itemId);
   }
   audit(actor,itemId,"STOCK_REORDER_LEVEL_SET",UUID.randomUUID(),"reorder|"+itemId+"|"+req);
   return jdbc.queryForMap("SELECT item_id::text AS \"itemId\",reorder_point AS \"reorderPoint\",reorder_quantity AS \"reorderQuantity\","+
    "max_level AS \"maxLevel\",version FROM medicuria_operations.stock_reorder_levels WHERE item_id=?",itemId);
  });
 }
 /** Usable stock excludes expired lots, reserved quantity and quarantined returns; items at or below the reorder point sort first. */
 public List<Map<String,Object>> reorderReport(OperationWorkflow.Actor actor,int limit) { return reorderReport(actor, ListPage.first(limit)); }
 /** Every item with a reorder level, the ones to reorder first. Needs m22:read, or m22:reorder to change the levels. Expired, reserved and held stock does not count as usable. */
 public List<Map<String,Object>> reorderReport(OperationWorkflow.Actor actor,ListPage page){
  actor.requireAny("m22:read","m22:reorder","m22:settings_manage");
  return store.scoped(actor,()->jdbc.queryForList(
   page.sql("sku,title","SELECT * FROM (SELECT i.id::text AS \"itemId\",i.fields->>'title' AS title,i.fields->>'sku' AS sku,COALESCE(NULLIF(i.fields->>'stockClass',''),'GENERAL_SUPPLIES') AS \"stockClass\","+
   "r.reorder_point AS \"reorderPoint\",r.reorder_quantity AS \"reorderQuantity\",r.max_level AS \"maxLevel\",r.version AS \"version\","+
   "COALESCE((SELECT sum(b.on_hand-b.reserved-b.held) FROM medicuria_operations.stock_balances b "+
   " LEFT JOIN medicuria_operations.stock_lots l ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id "+
   "  AND l.item_id=b.item_id AND l.lot_code=b.lot_code "+
   " WHERE b.cell_id=r.cell_id AND b.facility_id=r.facility_id AND b.item_id=r.item_id "+
   "  AND (l.expiry_date IS NULL OR l.expiry_date>=medicuria_operations.hospital_today())),0) AS \"usableAvailable\" "+
   "FROM medicuria_operations.stock_reorder_levels r JOIN medicuria_operations.items i "+
   " ON i.cell_id=r.cell_id AND i.facility_id=r.facility_id AND i.id=r.item_id "+
   "WHERE r.cell_id=? AND r.facility_id=?) q "+
   "ORDER BY (q.\"usableAvailable\"<=q.\"reorderPoint\") DESC,q.sku,q.\"itemId\""),page.args(actor.cell(),actor.facility())).stream().map(row->{
    Map<String,Object> m=new LinkedHashMap<>(row);
    m.put("belowReorderPoint",num(row.get("usableAvailable"))<=num(row.get("reorderPoint")));
    return m;}).toList());
 }
 /** Non-medication expiry handling: lots already expired (still holding stock) and lots expiring within N days. */
 public List<Map<String,Object>> expiryReport(OperationWorkflow.Actor actor,int withinDays,int limit) { return expiryReport(actor, withinDays, ListPage.first(limit)); }
 /** Batches in stock that are expired or expire within the given days, by the hospital's date. Needs m22:read. */
 public List<Map<String,Object>> expiryReport(OperationWorkflow.Actor actor,int withinDays,ListPage page){
  actor.require("m22:read");
  if(withinDays<0||withinDays>3650)throw new WorkflowViolation("invalid_range");
  return store.scoped(actor,()->jdbc.queryForList(
   page.sql("sku,title,lot,bin","SELECT b.item_id::text AS \"itemId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,COALESCE(NULLIF(i.fields->>'stockClass',''),'GENERAL_SUPPLIES') AS \"stockClass\",b.lot_code AS lot,"+
   "b.bin_code AS bin,b.on_hand AS \"onHand\",b.reserved,b.held,l.expiry_date::text AS \"expiryDate\","+
   "CASE WHEN l.expiry_date<medicuria_operations.hospital_today() THEN 'EXPIRED' ELSE 'EXPIRING' END AS status,"+
   "(l.expiry_date-medicuria_operations.hospital_today()) AS \"daysToExpiry\",l.use_first AS \"useFirst\",p.ven_class AS \"venClass\","+
   "COALESCE(l.unit_cost_minor::numeric,c.weighted_avg_minor) AS \"unitCostMinor\",c.currency AS \"costCurrency\" "+
   "FROM medicuria_operations.stock_balances b JOIN medicuria_operations.stock_lots l "+
   " ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id AND l.item_id=b.item_id AND l.lot_code=b.lot_code "+
   "JOIN medicuria_operations.items i ON i.cell_id=b.cell_id AND i.facility_id=b.facility_id AND i.id=b.item_id "+
   "LEFT JOIN medicuria_operations.stock_item_profiles p ON p.cell_id=b.cell_id AND p.facility_id=b.facility_id AND p.item_id=b.item_id "+
   "LEFT JOIN medicuria_operations.stock_item_costs c ON c.cell_id=b.cell_id AND c.facility_id=b.facility_id AND c.item_id=b.item_id "+
   "WHERE b.cell_id=? AND b.facility_id=? AND b.on_hand>0 AND l.expiry_date IS NOT NULL "+
   "AND l.expiry_date<=medicuria_operations.hospital_today()+?::int ORDER BY l.expiry_date,b.item_id,b.lot_code,b.bin_code"),page.args(actor.cell(),actor.facility(),withinDays)));
 }

 // ---------------------------------------------------------------- adjustments (maker-checker)
 public record AdjustmentRequest(String lot,String bin,String direction,long quantity,String reasonCode,
  String narrative,UUID commandId){}
 public record CountAdjustmentRequest(String reasonCode,String narrative,UUID commandId){}
 /** note: why the correction was approved or refused, in the words of the person who decided. Optional. */
 public record Decision(boolean accept,String note){}
 private static final String ADJ_COLS="adjustment_id::text AS \"adjustmentId\",item_id::text AS \"itemId\",lot_code AS lot,"+
  "bin_code AS bin,direction,quantity,reason_code AS \"reasonCode\",narrative,count_id::text AS \"countId\","+
  "stock_version AS \"stockVersion\",state,requested_by::text AS \"requestedBy\",reviewed_by::text AS \"reviewedBy\","+
  "requested_at::text AS \"requestedAt\",reviewed_at::text AS \"reviewedAt\",review_note AS \"reviewNote\"";
 private Map<String,Object> oneAdjustment(UUID id){
  return jdbc.queryForMap("SELECT "+ADJ_COLS+" FROM medicuria_operations.stock_adjustments WHERE adjustment_id=?",id);
 }
 private static String narrative(String n){
  if(n==null||n.strip().length()<5||n.length()>500)throw new WorkflowViolation("adjustment_narrative_required");
  return n.strip();
 }
 /** The adjustment this command already recorded, or null. The same command with other details is refused. */
 private Map<String,Object> replayOrNull(OperationWorkflow.Actor actor,UUID command,UUID item,String lot,String bin,
   String direction,long qty,String reason,UUID count){
  var prev=jdbc.queryForList("SELECT adjustment_id,item_id,lot_code,bin_code,direction,quantity,reason_code,count_id "+
   "FROM medicuria_operations.stock_adjustments WHERE requested_by=? AND command_id=?",actor.actor(),command);
  if(prev.isEmpty())return null;
  var p=prev.getFirst();
  if(!item.equals(p.get("item_id"))||!lot.equals(p.get("lot_code"))||!bin.equals(p.get("bin_code"))||
     !direction.equals(p.get("direction"))||num(p.get("quantity"))!=qty||!reason.equals(p.get("reason_code"))||
     !Objects.equals(count,p.get("count_id")))throw new WorkflowViolation("idempotency_collision");
  return oneAdjustment((UUID)p.get("adjustment_id"));
 }
 /** Maker step: files a signed adjustment request; stock is NOT changed until an independent approver accepts. */
 public Map<String,Object> requestAdjustment(OperationWorkflow.Actor actor,UUID itemId,AdjustmentRequest req){
  actor.require("m22:count");
  if(itemId==null||req==null||req.commandId()==null||req.quantity()<1||req.quantity()>1_000_000_000)
   throw new WorkflowViolation("invalid_stock_adjustment");
  String lot=code(req.lot()),bin=code(req.bin());
  if(!"INCREASE".equals(req.direction())&&!"DECREASE".equals(req.direction()))
   throw new WorkflowViolation("invalid_stock_adjustment");
  if(req.reasonCode()==null)throw new WorkflowViolation("adjustment_reason_required");
  if("COUNT_VARIANCE".equals(req.reasonCode()))throw new WorkflowViolation("count_variance_requires_reviewed_count");
  String narrative=narrative(req.narrative());
  return store.scoped(actor,()->{
   var item=stockItem(itemId);
   var prev=replayOrNull(actor,req.commandId(),itemId,lot,bin,req.direction(),req.quantity(),req.reasonCode(),null);
   if(prev!=null)return prev;
   FacilitySettings.requireCode(jdbc,actor.cell(),actor.facility(),"M22","adjustment_reasons",req.reasonCode(),"adjustment_reason_required");
   if(!"AVAILABLE".equals(item.get("status")))throw new WorkflowViolation("stock_not_released");
   var bal=balanceRow(itemId,lot,bin,true);
   if("DECREASE".equals(req.direction())&&num(bal.get("on_hand"))<req.quantity())
    throw new WorkflowViolation("adjustment_exceeds_on_hand");
   // The same limits as the decision: a decrease that could never be approved (a recalled or quarantined batch, reserved stock) is refused at once.
   if("DECREASE".equals(req.direction())){
    long left=num(bal.get("on_hand"))-req.quantity(),reserved=num(bal.get("reserved"));
    if(left<reserved)throw new WorkflowViolation("adjustment_would_breach_reservations");
    if(left-reserved<num(bal.get("held")))throw new WorkflowViolation("adjustment_would_breach_quarantine");
   }
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_adjustments (adjustment_id,cell_id,facility_id,item_id,lot_code,bin_code,"+
    "direction,quantity,reason_code,narrative,stock_version,requested_by,command_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,actor.cell(),actor.facility(),itemId,lot,bin,req.direction(),req.quantity(),req.reasonCode(),narrative,
    num(bal.get("version")),actor.actor(),req.commandId());
   audit(actor,itemId,"STOCK_ADJUSTMENT_REQUESTED",req.commandId(),"adj|"+id+"|"+req.direction()+"|"+req.quantity()+"|"+req.reasonCode());
   return oneAdjustment(id);
  });
 }
 /** Turns a REVIEWED count with non-zero variance into one pending adjustment (count review alone never moves stock). */
 public Map<String,Object> requestAdjustmentFromCount(OperationWorkflow.Actor actor,UUID countId,CountAdjustmentRequest req){
  actor.require("m22:count");
  if(countId==null||req==null||req.commandId()==null)throw new WorkflowViolation("invalid_stock_adjustment");
  if(req.reasonCode()==null)throw new WorkflowViolation("adjustment_reason_required");
  String narrative=narrative(req.narrative());
  return store.scoped(actor,()->{
   var counts=jdbc.queryForList("SELECT item_id,lot_code,bin_code,expected_on_hand,counted_on_hand,stock_version,state "+
    "FROM medicuria_operations.stock_counts WHERE count_id=? FOR UPDATE",countId);
   if(counts.size()!=1)throw new WorkflowViolation("not_found");
   var c=counts.getFirst();UUID itemId=(UUID)c.get("item_id");
   String lot=(String)c.get("lot_code"),bin=(String)c.get("bin_code");
   long variance=num(c.get("counted_on_hand"))-num(c.get("expected_on_hand"));
   String direction=variance>0?"INCREASE":"DECREASE";
   var prev=variance==0?null:replayOrNull(actor,req.commandId(),itemId,lot,bin,direction,Math.abs(variance),req.reasonCode(),countId);
   if(prev!=null)return prev;
   FacilitySettings.requireCode(jdbc,actor.cell(),actor.facility(),"M22","adjustment_reasons",req.reasonCode(),"adjustment_reason_required");
   if(!"REVIEWED".equals(c.get("state")))throw new WorkflowViolation("count_review_required");
   if(variance==0)throw new WorkflowViolation("no_variance_to_adjust");
   var bal=balanceRow(itemId,lot,bin,true);
   // Stock moved after the count, so the difference found is no longer true: the shelf must be counted again.
   if(num(bal.get("version"))!=num(c.get("stock_version")))throw new WorkflowViolation("stock_changed_since_count");
   if(jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.stock_adjustments WHERE count_id=?",Long.class,countId)>0)
    throw new WorkflowViolation("count_already_adjusted");
   UUID id=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_adjustments (adjustment_id,cell_id,facility_id,item_id,lot_code,bin_code,"+
    "direction,quantity,reason_code,narrative,count_id,stock_version,requested_by,command_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    id,actor.cell(),actor.facility(),itemId,lot,bin,direction,Math.abs(variance),req.reasonCode(),narrative,countId,
    num(bal.get("version")),actor.actor(),req.commandId());
   audit(actor,itemId,"STOCK_ADJUSTMENT_REQUESTED",req.commandId(),"adj|"+id+"|"+direction+"|"+Math.abs(variance)+"|count|"+countId);
   return oneAdjustment(id);
  });
 }
 /** The hospital's choice (adjustment_needs_second_person = 0): the person who asked or counted may also decide. PostgreSQL reads the same setting (V1662). */
 private boolean oneMayDecide(OperationWorkflow.Actor a){return FacilitySettings.number(jdbc,a.cell(),a.facility(),"M22","adjustment_needs_second_person")==0;}
 /** Checker step: independent approver (unless the hospital lets one person do both) applies (or rejects) the adjustment; applied atomically with a ledger row. */
 public Map<String,Object> decideAdjustment(OperationWorkflow.Actor actor,UUID adjustmentId,boolean accept){return decideAdjustment(actor,adjustmentId,accept,null);}
 /** The same step with the optional note of the person who decides; it is kept with the decision and shown on the adjustment. */
 public Map<String,Object> decideAdjustment(OperationWorkflow.Actor who,UUID adjustmentId,boolean accept,String note){
  // Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers), no longer the one right m22:adjust.
  var actor = StockApprovers.decider(store, jdbc, who, StockApprovers.DECISION);
  if(adjustmentId==null)throw new WorkflowViolation("invalid_stock_adjustment");
  String words=StockRequestService.note(note);
  return store.scoped(actor,()->{
   var rows=jdbc.queryForList("SELECT item_id,lot_code,bin_code,direction,quantity,stock_version,state,requested_by,count_id "+
    "FROM medicuria_operations.stock_adjustments WHERE adjustment_id=? FOR UPDATE",adjustmentId);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   var a=rows.getFirst();
   if(!"PENDING".equals(a.get("state")))throw new WorkflowViolation("adjustment_already_decided");
   boolean alone=actor.actor().equals(a.get("requested_by"));
   UUID itemId=(UUID)a.get("item_id");
   if(a.get("count_id")!=null){
    // The person who counted may not approve the correction of their own count either.
    UUID counter=jdbc.queryForObject("SELECT requested_by FROM medicuria_operations.stock_counts WHERE count_id=?",
     UUID.class,a.get("count_id"));
    alone|=actor.actor().equals(counter);
   }
   if(alone&&!oneMayDecide(actor))throw new WorkflowViolation("maker_checker_denied");
   if(accept){
    String lot=(String)a.get("lot_code"),bin=(String)a.get("bin_code");
    long qty=num(a.get("quantity"));boolean up="INCREASE".equals(a.get("direction"));
    var bal=balanceRow(itemId,lot,bin,true);
    // Stock moved after the request, so the quantity asked for may be wrong now: a new request is needed.
    if(num(bal.get("version"))!=num(a.get("stock_version")))throw new WorkflowViolation("stock_changed_since_adjustment_request");
    long on=num(bal.get("on_hand")),res=num(bal.get("reserved"));
    long next;
    try{next=up?Math.addExact(on,qty):Math.subtractExact(on,qty);}
    catch(ArithmeticException e){throw new WorkflowViolation("stock_arithmetic_overflow");}
    if(next<res)throw new WorkflowViolation("adjustment_would_breach_reservations");
    if(next-res<num(bal.get("held")))throw new WorkflowViolation("adjustment_would_breach_quarantine");
    if(jdbc.update("UPDATE medicuria_operations.stock_balances SET on_hand=?,version=version+1 "+
     "WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?",next,itemId,lot,bin,num(bal.get("version")))!=1)
     throw new WorkflowViolation("stale_stock_balance");
    if(up)keepHeldByRecall(jdbc,actor,itemId,lot,bin,qty);
    jdbc.update("INSERT INTO medicuria_operations.stock_movements (movement_id,cell_id,facility_id,item_id,lot_code,bin_code,"+
     "movement,quantity,actor_id,command_id,reference_code,adjustment_id,direction) VALUES (?,?,?,?,?,?,'ADJUST',?,?,?,?,?,?)",
     UUID.randomUUID(),actor.cell(),actor.facility(),itemId,lot,bin,qty,actor.actor(),adjustmentId,
     "ADJ-"+adjustmentId,adjustmentId,a.get("direction"));
   }
   if(jdbc.update("UPDATE medicuria_operations.stock_adjustments SET state=?,reviewed_by=?,review_note=?,reviewed_at=clock_timestamp() "+
     "WHERE adjustment_id=? AND state='PENDING'",accept?"APPROVED":"REJECTED",actor.actor(),words,adjustmentId)!=1)
    throw new WorkflowViolation("adjustment_already_decided");
   audit(actor,itemId,accept?"STOCK_ADJUSTMENT_APPROVED":"STOCK_ADJUSTMENT_REJECTED",adjustmentId,"adj-decision|"+adjustmentId+"|"+accept);
   // A second audit row says that one person asked (or counted) and decided. It is a fact for the audit only: no other service is told.
   if(alone)auditRow(actor,itemId,"STOCK_ADJUSTMENT_DECIDED_WITHOUT_SECOND_PERSON",adjustmentId,"adj-one-person|"+adjustmentId+"|"+accept);
   return oneAdjustment(adjustmentId);
  });
 }
 public List<Map<String,Object>> adjustments(OperationWorkflow.Actor actor,String state,int limit) { return adjustments(actor, state, ListPage.first(limit)); }
 /** Stock adjustments, newest first, optionally of one state. Needs m22:read. */
 public List<Map<String,Object>> adjustments(OperationWorkflow.Actor actor,String state,ListPage page){
  actor.require("m22:read");
  if(state!=null&&!Set.of("PENDING","APPROVED","REJECTED").contains(state))throw new WorkflowViolation("invalid_state");
  return store.scoped(actor,()->jdbc.queryForList(page.sql("lot,bin,reasonCode,narrative","SELECT "+ADJ_COLS+" FROM medicuria_operations.stock_adjustments "+
   "WHERE cell_id=? AND facility_id=? AND (?::text IS NULL OR state=?) ORDER BY requested_at DESC,adjustment_id"),page.args(actor.cell(),actor.facility(),state,state)));
 }

 // ---------------------------------------------------------------- transfer
 /** Counts still waiting for someone: not yet reviewed, or reviewed with a variance and no adjustment requested. */
 public List<Map<String,Object>> openCounts(OperationWorkflow.Actor actor,int limit){
  actor.require("m22:read");bounded(limit);
  return store.scoped(actor,()->jdbc.queryForList(
   "SELECT c.count_id::text AS \"countId\",c.item_id::text AS \"itemId\",i.fields->>'title' AS title,c.lot_code AS lot,"+
   "c.bin_code AS bin,c.expected_on_hand AS \"expectedOnHand\",c.counted_on_hand AS \"countedOnHand\","+
   "(c.counted_on_hand-c.expected_on_hand) AS variance,c.requested_by::text AS \"requestedBy\","+SecondPerson.own("c",SecondPerson.COUNT)+"c.state,c.requested_at::text AS \"requestedAt\" "+
   "FROM medicuria_operations.stock_counts c JOIN medicuria_operations.items i "+
   " ON i.cell_id=c.cell_id AND i.facility_id=c.facility_id AND i.id=c.item_id "+
   "WHERE c.cell_id=? AND c.facility_id=? AND (c.state='PENDING' OR (c.state='REVIEWED' "+
   " AND c.counted_on_hand<>c.expected_on_hand AND NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_adjustments a "+
   " WHERE a.count_id=c.count_id))) ORDER BY c.requested_at,c.count_id LIMIT ?",actor.cell(),actor.facility(),limit));
 }

 public record TransferRequest(String lot,String fromBin,String toBin,long quantity,String referenceCode,UUID commandId,Boolean twoStep){
  public TransferRequest(String lot,String fromBin,String toBin,long quantity,String referenceCode,UUID commandId){
   this(lot,fromBin,toBin,quantity,referenceCode,commandId,null);
  }
 }
 /** quantity: what arrived; null = all of it. Less than was sent needs a note, and the rest stands again in the place it left. */
 public record ReceiveTransferRequest(UUID commandId,String note,Long quantity){
  public ReceiveTransferRequest(UUID commandId,String note){this(commandId,note,null);}
 }
 /** Atomic bin-to-bin move of available stock of one lot: two ledger rows, both balances versioned, exactly-once per command.
  *  With twoStep, dispatch writes only the TRANSFER_OUT leg and the transfer stays IN_TRANSIT (stock is
  *  shown in transit, in neither bin) until receiveTransfer writes the TRANSFER_IN leg at the destination. */
 public Map<String,Object> transfer(OperationWorkflow.Actor actor,UUID itemId,TransferRequest req){
  actor.require("m22:transfer");
  if(itemId==null||req==null||req.commandId()==null||req.quantity()<1||req.quantity()>1_000_000)
   throw new WorkflowViolation("invalid_stock_transfer");
  String lot=code(req.lot()),from=code(req.fromBin()),to=code(req.toBin()),ref=code(req.referenceCode());
  if(from.equals(to))throw new WorkflowViolation("transfer_same_bin");
  boolean twoStep=Boolean.TRUE.equals(req.twoStep());
  String hash=sha("transfer|"+itemId+"|"+lot+"|"+from+"|"+to+"|"+req.quantity()+"|"+ref+"|"+twoStep);
  return store.scoped(actor,()->{
   requireNotFrozen(jdbc,actor);
   var item=stockItem(itemId);
   var prev=jdbc.queryForList("SELECT transfer_id,request_hash FROM medicuria_operations.stock_transfers "+
    "WHERE actor_id=? AND command_id=?",actor.actor(),req.commandId());
   if(!prev.isEmpty()){
    String stored=String.valueOf(prev.getFirst().get("request_hash")).strip();
    // Transfers stored without the two-step field carry this shorter digest; a retry of one of them must still be recognised.
    String legacyHash=sha("transfer|"+itemId+"|"+lot+"|"+from+"|"+to+"|"+req.quantity()+"|"+ref);
    if(!hash.equals(stored)&&!legacyHash.equals(stored))throw new WorkflowViolation("idempotency_collision");
    return transferView((UUID)prev.getFirst().get("transfer_id"));
   }
   if(!Set.of("AVAILABLE","RESERVED").contains(item.get("status")))throw new WorkflowViolation("stock_not_released");
   rejectExpired(itemId,lot);
   jdbc.update("INSERT INTO medicuria_operations.stock_balances (cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) "+
    "VALUES (?,?,?,?,?,0,0,1) ON CONFLICT (cell_id,facility_id,item_id,lot_code,bin_code) DO NOTHING",
    actor.cell(),actor.facility(),itemId,lot,to);
   // Deterministic lock order (bin name) so concurrent opposite transfers cannot deadlock.
   var locked=jdbc.queryForList("SELECT bin_code,on_hand,reserved,held,version FROM medicuria_operations.stock_balances "+
    "WHERE item_id=? AND lot_code=? AND bin_code IN (?,?) ORDER BY bin_code FOR UPDATE",itemId,lot,from,to);
   Map<String,Object> src=null,dst=null;
   for(var r:locked){if(from.equals(r.get("bin_code")))src=r;if(to.equals(r.get("bin_code")))dst=r;}
   if(src==null)throw new WorkflowViolation("stock_balance_not_found");
   if(dst==null)throw new WorkflowViolation("stock_balance_not_found");
   if(num(src.get("on_hand"))-num(src.get("reserved"))-num(src.get("held"))<req.quantity())throw new WorkflowViolation("insufficient_available_stock");
   UUID tid=UUID.randomUUID();
   if(twoStep)jdbc.update("INSERT INTO medicuria_operations.stock_transfers (transfer_id,cell_id,facility_id,item_id,lot_code,from_bin,to_bin,"
    +"quantity,reference_code,actor_id,command_id,request_hash,state,dispatched_by,dispatched_at) "
    +"VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,clock_timestamp())",
    tid,actor.cell(),actor.facility(),itemId,lot,from,to,req.quantity(),ref,actor.actor(),req.commandId(),hash,"IN_TRANSIT",actor.actor());
   else jdbc.update("INSERT INTO medicuria_operations.stock_transfers (transfer_id,cell_id,facility_id,item_id,lot_code,from_bin,to_bin,"
    +"quantity,reference_code,actor_id,command_id,request_hash,state,dispatched_by,dispatched_at,received_by,received_at) "
    +"VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,clock_timestamp(),?,clock_timestamp())",
    tid,actor.cell(),actor.facility(),itemId,lot,from,to,req.quantity(),ref,actor.actor(),req.commandId(),hash,"RECEIVED",actor.actor(),actor.actor());
   boolean fromOk=jdbc.update("UPDATE medicuria_operations.stock_balances SET on_hand=on_hand-?,version=version+1 "+
     "WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?",req.quantity(),itemId,lot,from,num(src.get("version")))==1;
   boolean toOk=twoStep||jdbc.update("UPDATE medicuria_operations.stock_balances SET on_hand=on_hand+?,version=version+1 "+
     "WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?",req.quantity(),itemId,lot,to,num(dst.get("version")))==1;
   if(!fromOk||!toOk)throw new WorkflowViolation("stale_stock_balance");
   if(!twoStep)keepHeldByRecall(jdbc,actor,itemId,lot,to,req.quantity());
   String leg="INSERT INTO medicuria_operations.stock_movements (movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,"
    +"quantity,actor_id,command_id,reference_code,transfer_id,direction) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)";
   jdbc.update(leg,UUID.randomUUID(),actor.cell(),actor.facility(),itemId,lot,from,"TRANSFER_OUT",req.quantity(),actor.actor(),
    UUID.nameUUIDFromBytes((req.commandId()+":OUT").getBytes(StandardCharsets.UTF_8)),ref,tid,"DECREASE");
   if(!twoStep)jdbc.update(leg,UUID.randomUUID(),actor.cell(),actor.facility(),itemId,lot,to,"TRANSFER_IN",req.quantity(),actor.actor(),
    UUID.nameUUIDFromBytes((req.commandId()+":IN").getBytes(StandardCharsets.UTF_8)),ref,tid,"INCREASE");
   audit(actor,itemId,twoStep?"STOCK_TRANSFER_DISPATCHED":"STOCK_TRANSFERRED",req.commandId(),"transfer|"+tid+"|"+hash);
   return transferView(tid);
  });
 }
 /** Second step of a two-step transfer: the receiving store accepts; stock lands in the destination bin. */
 public Map<String,Object> receiveTransfer(OperationWorkflow.Actor actor,UUID transferId,ReceiveTransferRequest req){
  if(req!=null&&req.quantity()!=null&&req.quantity()<1)throw new WorkflowViolation("invalid_stock_transfer");
  return endTransfer(actor,transferId,req,false);
 }
 /** Goods on their way go back whole to the place they left, with the reason. */
 public Map<String,Object> returnTransfer(OperationWorkflow.Actor actor,UUID transferId,ReceiveTransferRequest req){return endTransfer(actor,transferId,req,true);}
 /** Ends a transfer on its way: what arrived enters the place it was sent to, the rest the place it left (V1952: together exactly what was sent). */
 private Map<String,Object> endTransfer(OperationWorkflow.Actor actor,UUID transferId,ReceiveTransferRequest req,boolean sentBack){
  if(transferId==null||req==null||req.commandId()==null)throw new WorkflowViolation("invalid_stock_transfer");
  boolean ok=actor.permissions()!=null&&(actor.permissions().contains("m22:transfer")||actor.permissions().contains("m22:receive"));
  if(!ok)throw new WorkflowViolation("permission_denied");
  String note=req.note()==null||req.note().isBlank()?null:req.note().strip();
  if(note!=null&&note.length()>500)throw new WorkflowViolation("invalid_stock_transfer");
  return store.scoped(actor,()->{
   requireNotFrozen(jdbc,actor);
   var rows=jdbc.queryForList("SELECT item_id,lot_code,from_bin,to_bin,quantity,received_quantity,reference_code,state,received_by,command_id "
    +"FROM medicuria_operations.stock_transfers WHERE transfer_id=? FOR UPDATE",transferId);
   if(rows.size()!=1)throw new WorkflowViolation("not_found");
   var t=rows.getFirst();
   long sent=num(t.get("quantity")),qty=sentBack?0:req.quantity()==null?sent:req.quantity();
   if(!"IN_TRANSIT".equals(t.get("state"))){
    if(actor.actor().equals(t.get("received_by"))&&qty==(t.get("received_quantity")==null?sent:num(t.get("received_quantity"))))return transferView(transferId);
    throw new WorkflowViolation("transfer_already_received");
   }
   if(qty>sent)throw new WorkflowViolation("transfer_more_than_sent");
   if(qty<sent&&(note==null||note.length()<5))throw new WorkflowViolation("short_reason_required");
   UUID itemId=(UUID)t.get("item_id");String lot=(String)t.get("lot_code"),ref=(String)t.get("reference_code");
   if(qty>0)arrives(actor,transferId,itemId,lot,(String)t.get("to_bin"),qty,ref,req.commandId()+":IN");
   if(qty<sent)arrives(actor,transferId,itemId,lot,(String)t.get("from_bin"),sent-qty,ref,req.commandId()+":BACK");
   if(jdbc.update("UPDATE medicuria_operations.stock_transfers SET state=?,received_by=?,received_at=clock_timestamp(),received_quantity=?,receive_note=? "
    +"WHERE transfer_id=? AND state='IN_TRANSIT'",sentBack?"RETURNED":"RECEIVED",actor.actor(),qty,note,transferId)!=1)
    throw new WorkflowViolation("transfer_already_received");
   audit(actor,itemId,sentBack?"STOCK_TRANSFER_SENT_BACK":"STOCK_TRANSFER_RECEIVED",req.commandId(),"transfer-receive|"+transferId+"|"+qty+"/"+sent+(note==null?"":"|"+note));
   return transferView(transferId);
  });
 }
 /** One leg of a transfer that comes in at a place. */
 private void arrives(OperationWorkflow.Actor actor,UUID transferId,UUID itemId,String lot,String to,long qty,String ref,String command){
   jdbc.update("INSERT INTO medicuria_operations.stock_balances (cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) "
    +"VALUES (?,?,?,?,?,0,0,1) ON CONFLICT (cell_id,facility_id,item_id,lot_code,bin_code) DO NOTHING",
    actor.cell(),actor.facility(),itemId,lot,to);
   var dst=balanceRow(itemId,lot,to,true);
   if(jdbc.update("UPDATE medicuria_operations.stock_balances SET on_hand=on_hand+?,version=version+1 "
    +"WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?",qty,itemId,lot,to,num(dst.get("version")))!=1)
    throw new WorkflowViolation("stale_stock_balance");
   // The recall may have started while the goods were on their way.
   keepHeldByRecall(jdbc,actor,itemId,lot,to,qty);
   jdbc.update("INSERT INTO medicuria_operations.stock_movements (movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,"
    +"quantity,actor_id,command_id,reference_code,transfer_id,direction) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),actor.cell(),actor.facility(),itemId,lot,to,"TRANSFER_IN",qty,actor.actor(),
    UUID.nameUUIDFromBytes(command.getBytes(StandardCharsets.UTF_8)),ref,transferId,"INCREASE");
 }
 /** One transfer with the present balances of the bin it left and the bin it goes to. */
 private Map<String,Object> transferView(UUID id){
  var t=jdbc.queryForMap("SELECT transfer_id::text AS \"transferId\",item_id::text AS \"itemId\",lot_code AS lot,"
   +"from_bin AS \"fromBin\",to_bin AS \"toBin\",quantity,reference_code AS \"referenceCode\",transferred_at::text AS \"transferredAt\","
   +"state,dispatched_by::text AS \"dispatchedBy\",dispatched_at::text AS \"dispatchedAt\",received_by::text AS \"receivedBy\",received_at::text AS \"receivedAt\",received_quantity AS \"receivedQuantity\",receive_note AS \"receiveNote\" "
   +"FROM medicuria_operations.stock_transfers WHERE transfer_id=?",id);
  Map<String,Object> out=new LinkedHashMap<>(t);
  out.put("balances",jdbc.queryForList("SELECT bin_code AS bin,on_hand AS \"onHand\",reserved,held,on_hand-reserved-held AS available,version "+
   "FROM medicuria_operations.stock_balances WHERE item_id=? AND lot_code=? AND bin_code IN (?,?) ORDER BY bin_code",
   UUID.fromString((String)t.get("itemId")),t.get("lot"),t.get("fromBin"),t.get("toBin")));
  return out;
 }

 // ---------------------------------------------------------------- printable issue note and traceability
 /** Stock issue note data, rendered from the immutable ledger (ISSUE rows sharing one reference). Signature blocks stay blank. */
 public Map<String,Object> issueNote(OperationWorkflow.Actor actor,String referenceCode){
  actor.require("m22:read");
  String ref=code(referenceCode);
  return store.scoped(actor,()->{
   var lines=jdbc.queryForList(
    "SELECT m.movement_id::text AS \"movementId\",c.unit_ref AS \"destinationUnit\",m.item_id::text AS \"itemId\",i.fields->>'sku' AS sku,i.fields->>'title' AS title,i.fields->>'unit' AS unit,"+
    "m.lot_code AS lot,m.bin_code AS bin,m.quantity,l.expiry_date::text AS \"expiryDate\","+
    "m.actor_id::text AS \"issuedBy\",m.occurred_at::text AS \"issuedAt\" "+
    "FROM medicuria_operations.stock_movements m JOIN medicuria_operations.items i "+
    " ON i.cell_id=m.cell_id AND i.facility_id=m.facility_id AND i.id=m.item_id "+
    "LEFT JOIN medicuria_operations.stock_lots l ON l.cell_id=m.cell_id AND l.facility_id=m.facility_id "+
    " AND l.item_id=m.item_id AND l.lot_code=m.lot_code "+
    "LEFT JOIN medicuria_operations.stock_custody_records c ON c.movement_id=m.movement_id "+
    "WHERE m.cell_id=? AND m.facility_id=? AND m.movement='ISSUE' AND m.reference_code=? "+
    "ORDER BY m.occurred_at,m.movement_id LIMIT 200",actor.cell(),actor.facility(),ref);
   if(lines.isEmpty())throw new WorkflowViolation("not_found");
   long total=0;for(var l:lines)total+=num(l.get("quantity"));
   Map<String,Object> note=new LinkedHashMap<>();
   note.put("documentType","STOCK_ISSUE_NOTE");
   note.put("referenceCode",ref);
   note.put("facilityId",actor.facility().toString());
   note.put("lines",lines);
   note.put("totalQuantity",total);
   note.put("receivedBySignature",null);
   note.put("provenance","Generated from the append-only stock ledger; not valid until signed by the receiving unit.");
   return note;
  });
 }
 /** Batch/lot traceability: every ledger movement of a lot (all bins, all items) newest first, plus current positions. */
 public Map<String,Object> lotTrace(OperationWorkflow.Actor actor,String lotCode,int limit){
  actor.require("m22:read");bounded(limit);
  String lot=code(lotCode);
  return store.scoped(actor,()->{
   Map<String,Object> out=new LinkedHashMap<>();
   out.put("lot",lot);
   out.put("movements",jdbc.queryForList(
    "SELECT m.movement_id::text AS \"movementId\",m.item_id::text AS \"itemId\",i.fields->>'sku' AS sku,m.bin_code AS bin,"+
    "m.movement,m.quantity,m.direction,m.reference_code AS \"referenceCode\",m.actor_id::text AS actor,"+
    "m.occurred_at::text AS \"occurredAt\",m.transfer_id::text AS \"transferId\",m.adjustment_id::text AS \"adjustmentId\" "+
    "FROM medicuria_operations.stock_movements m JOIN medicuria_operations.items i "+
    " ON i.cell_id=m.cell_id AND i.facility_id=m.facility_id AND i.id=m.item_id "+
    "WHERE m.cell_id=? AND m.facility_id=? AND m.lot_code=? ORDER BY m.occurred_at DESC,m.movement_id LIMIT ?",
    actor.cell(),actor.facility(),lot,limit));
   out.put("positions",jdbc.queryForList(
    "SELECT b.item_id::text AS \"itemId\",b.bin_code AS bin,b.on_hand AS \"onHand\",b.reserved,b.held,l.expiry_date::text AS \"expiryDate\" "+
    "FROM medicuria_operations.stock_balances b LEFT JOIN medicuria_operations.stock_lots l "+
    " ON l.cell_id=b.cell_id AND l.facility_id=b.facility_id AND l.item_id=b.item_id AND l.lot_code=b.lot_code "+
    "WHERE b.cell_id=? AND b.facility_id=? AND b.lot_code=? ORDER BY b.item_id,b.bin_code LIMIT 200",
    actor.cell(),actor.facility(),lot));
   return out;
  });
 }

 // ---------------------------------------------------------------- custody: issue destination and return condition
 private static final Set<String> CONDITIONS=Set.of("SERVICEABLE","DAMAGED","EXPIRED","RECALLED","OPENED_OR_USED","QUARANTINE_REVIEW");
 public record CustodyRequest(String unitRef,String conditionCode,String note,UUID commandId,
  String costCentre,String coolBoxRef,Integer minutesOut){
  public CustodyRequest(String unitRef,String conditionCode,String note,UUID commandId){
   this(unitRef,conditionCode,note,commandId,null,null,null);
  }
 }
 /**
  * Annotates ONE existing ISSUE or RETURN ledger row with the receiving/returning unit and, for returns, the physical
  * condition. Never moves quantity. Every return is already quarantined and stays so until disposeReturn.
  */
 public Map<String,Object> recordCustody(OperationWorkflow.Actor actor,UUID movementId,CustodyRequest req){
  if(movementId==null||req==null||req.commandId()==null)throw new WorkflowViolation("invalid_stock_custody");
  String unit=code(req.unitRef());
  String note=req.note()==null||req.note().isBlank()?null:req.note().strip();
  if(note!=null&&note.length()>500)throw new WorkflowViolation("invalid_stock_custody");
  String costCentre=req.costCentre()==null||req.costCentre().isBlank()?null:code(req.costCentre());
  String coolBox=req.coolBoxRef()==null||req.coolBoxRef().isBlank()?null:code(req.coolBoxRef());
  Integer minutesOut=req.minutesOut();
  if(minutesOut!=null&&(minutesOut<0||minutesOut>100000))throw new WorkflowViolation("invalid_stock_custody");
  return store.scoped(actor,()->{
   var mv=jdbc.queryForList("SELECT movement,item_id,reference_code,quantity FROM medicuria_operations.stock_movements WHERE movement_id=?",movementId);
   if(mv.size()!=1)throw new WorkflowViolation("not_found");
   String kind=String.valueOf(mv.getFirst().get("movement"));
   if(!"ISSUE".equals(kind)&&!"RETURN".equals(kind))throw new WorkflowViolation("custody_movement_denied");
   actor.require("ISSUE".equals(kind)?"m22:issue":"m22:return");
   String cond=req.conditionCode();
   if("RETURN".equals(kind)){if(cond==null||!CONDITIONS.contains(cond))throw new WorkflowViolation("invalid_return_condition");}
   else if(cond!=null)throw new WorkflowViolation("invalid_return_condition");
   // Cost centre, cool box and time out belong to an issue voucher; a return cannot carry them.
   if("RETURN".equals(kind)&&(costCentre!=null||coolBox!=null||minutesOut!=null))
    throw new WorkflowViolation("invalid_stock_custody");
   String hash=sha("custody|"+movementId+"|"+unit+"|"+cond+"|"+note+"|"+costCentre+"|"+coolBox+"|"+minutesOut);
   var prev=jdbc.queryForList("SELECT movement_id,request_hash FROM medicuria_operations.stock_custody_records WHERE actor_id=? AND command_id=?",
    actor.actor(),req.commandId());
   if(!prev.isEmpty()){
    String stored=String.valueOf(prev.getFirst().get("request_hash")).strip();
    // Records stored without the voucher fields carry this shorter digest; a retry of one of them must still be recognised.
    String legacyHash=sha("custody|"+movementId+"|"+unit+"|"+cond+"|"+note);
    if(!hash.equals(stored)&&!legacyHash.equals(stored))throw new WorkflowViolation("idempotency_collision");
    return custodyView((UUID)prev.getFirst().get("movement_id"));
   }
   if(!jdbc.queryForList("SELECT 1 FROM medicuria_operations.stock_custody_records WHERE movement_id=?",movementId).isEmpty())
    throw new WorkflowViolation("custody_already_recorded");
   UUID item=(UUID)mv.getFirst().get("item_id");
   jdbc.update("INSERT INTO medicuria_operations.stock_custody_records (custody_id,cell_id,facility_id,movement_id,item_id,kind,"
    +"reference_code,unit_ref,condition_code,note,actor_id,command_id,request_hash,cost_centre,cool_box_ref,minutes_out) "
    +"VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
    UUID.randomUUID(),actor.cell(),actor.facility(),movementId,item,kind,mv.getFirst().get("reference_code"),unit,cond,note,
    actor.actor(),req.commandId(),hash,costCentre,coolBox,minutesOut);
   // What a voucher gave a department is in its book; what came back no longer is.
   if("ISSUE".equals(kind))DepartmentStockService.issuedItem(jdbc,actor,unit,item,((Number)mv.getFirst().get("quantity")).longValue(),String.valueOf(mv.getFirst().get("reference_code")));
   else DepartmentStockService.returnedItem(jdbc,actor,unit,item,((Number)mv.getFirst().get("quantity")).longValue(),String.valueOf(mv.getFirst().get("reference_code")));
   audit(actor,item,"STOCK_CUSTODY_RECORDED",req.commandId(),"custody|"+hash);
   return custodyView(movementId);
  });
 }
 /** The custody record of an issue or return. Returned goods that are not serviceable show REVIEW_REQUIRED until somebody decides. */
 private Map<String,Object> custodyView(UUID movementId){
  Map<String,Object> v=new LinkedHashMap<>(jdbc.queryForMap(
   "SELECT c.custody_id::text AS \"custodyId\",c.movement_id::text AS \"movementId\",c.kind,c.reference_code AS \"referenceCode\","+
   "c.unit_ref AS \"unitRef\",c.condition_code AS \"conditionCode\",c.note,c.cost_centre AS \"costCentre\",c.cool_box_ref AS \"coolBoxRef\",c.minutes_out AS \"minutesOut\",c.recorded_at::text AS \"recordedAt\","+
   "m.lot_code AS lot,m.bin_code AS bin,m.quantity,h.state AS disposition FROM medicuria_operations.stock_custody_records c "+
   "JOIN medicuria_operations.stock_movements m ON m.movement_id=c.movement_id "+
   "LEFT JOIN medicuria_operations.stock_return_holds h ON h.movement_id=c.movement_id WHERE c.movement_id=?",movementId));
  // No hold row: an issue, or a return recorded before V144 that was accepted or was no longer in unreserved stock.
  Object state=v.get("disposition");
  v.put("disposition","HELD".equals(state)||(state==null&&"RETURN".equals(v.get("kind"))&&!"SERVICEABLE".equals(v.get("conditionCode")))
   ?"REVIEW_REQUIRED":state==null?"NONE":state);
  return v;
 }
 /**
  * Returns waiting for a decision: everything in quarantine, inspected or not. A return recorded before V144 as unfit is
  * also listed when no hold could be placed (heldQuantity 0: already reserved, moved, issued or written off).
  * A department's return that the store has not received yet comes first, with waiting=true, its formId and no movementId. The storekeeper
  * receives it with the RETURN movement under the same referenceCode; from then on that movement is listed in its place.
  */
 public List<Map<String,Object>> returnsNeedingReview(OperationWorkflow.Actor actor,int limit){
  actor.require("m22:read");bounded(limit);
  return store.scoped(actor,()->jdbc.queryForList(
   "SELECT q.*,"+SecondPerson.own("w",SecondPerson.CHECK)+"(SELECT x.fields->>'title' FROM medicuria_operations.items x WHERE x.module_id='M22' AND x.id::text=q.\"itemId\") AS title FROM (SELECT NULL::text AS \"movementId\",f.fields->>'itemId' AS \"itemId\",'RET-'||f.form_id AS \"referenceCode\","+
   "f.fields->>'dept' AS \"unitRef\",NULL::text AS \"conditionCode\",f.subject_ref AS lot,f.fields->>'bin' AS bin,(f.fields->>'q')::bigint AS quantity,"+
   "0::bigint AS \"heldQuantity\",f.recorded_at::text AS \"recordedAt\",NULL::text AS \"returnedAt\",true AS waiting,f.form_id::text AS \"formId\","+
   "f.fields->>'why' AS reason,f.recorded_at AS at,0 AS part,f.form_id AS id "+
   "FROM medicuria_operations.stock_office_forms f WHERE f.cell_id=? AND f.facility_id=? AND f.form_kind='RETURN' "+
   // An older form names no item or department: it was only kept, and nobody waits for it.
   "AND f.fields->>'itemId' IS NOT NULL AND f.fields->>'dept' IS NOT NULL AND f.fields->>'q' ~ '^[1-9][0-9]{0,5}$' "+
   "AND NOT EXISTS(SELECT 1 FROM medicuria_operations.stock_movements r WHERE r.cell_id=f.cell_id AND r.facility_id=f.facility_id "+
   " AND r.movement='RETURN' AND r.reference_code='RET-'||f.form_id) UNION ALL "+
   "SELECT m.movement_id::text,m.item_id::text,m.reference_code,"+
   "c.unit_ref,c.condition_code,m.lot_code,m.bin_code,m.quantity,"+
   "COALESCE(h.quantity,0),c.recorded_at::text,m.occurred_at::text,false,NULL::text,NULL::text,m.occurred_at,"+
   "CASE WHEN h.movement_id IS NULL THEN 2 ELSE 1 END,m.movement_id "+
   "FROM medicuria_operations.stock_movements m "+
   "LEFT JOIN medicuria_operations.stock_return_holds h ON h.movement_id=m.movement_id "+
   "LEFT JOIN medicuria_operations.stock_custody_records c ON c.movement_id=m.movement_id "+
   "WHERE m.cell_id=? AND m.facility_id=? AND m.movement='RETURN' "+
   "AND (h.state='HELD' OR (h.movement_id IS NULL AND c.condition_code<>'SERVICEABLE'))) q "+
   "CROSS JOIN (SELECT ?::uuid AS cell_id,?::uuid AS facility_id) w ORDER BY part,at DESC,id LIMIT ?",actor.cell(),actor.facility(),actor.cell(),actor.facility(),actor.cell(),actor.facility(),limit).stream().map(row->{
    // The sorting columns are not part of the answer.
    Map<String,Object> v=new LinkedHashMap<>(row);v.keySet().removeAll(Set.of("part","at","id"));return v;}).toList());
 }

 // ---------------------------------------------------------------- disposition of quarantined returns
 private static final Map<String,String> OUTCOMES=Map.of("RESTOCK","RETURN_RESTOCKED","DISPOSE","RETURN_DISPOSED",
  "RETURN_TO_SUPPLIER","RETURN_TO_SUPPLIER");
 public record DispositionRequest(String outcome,String referenceCode,String narrative,UUID commandId){}
 /**
  * The only way out of quarantine (WHO TRS 1025 Annex 7, returned goods): after the condition is recorded, a person other
  * than the returner and the inspector (or one of them, stock_check_needs_second_person = 0) releases the whole hold to available stock, disposes of it or sends it back to the
  * supplier, with exactly one ledger row. Only a SERVICEABLE return, or one whose QUARANTINE_REVIEW this decision
  * concludes, can be restocked, and never into an expired lot.
  */
 public Map<String,Object> disposeReturn(OperationWorkflow.Actor who,UUID movementId,DispositionRequest req){
  // Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers), no longer the one right m22:adjust.
  var actor = StockApprovers.decider(store, jdbc, who, StockApprovers.DECISION);
  if(movementId==null||req==null||req.commandId()==null||req.outcome()==null||!OUTCOMES.containsKey(req.outcome()))
   throw new WorkflowViolation("invalid_return_disposition");
  String state=OUTCOMES.get(req.outcome()),ref=code(req.referenceCode()),why=narrative(req.narrative());
  boolean restock="RESTOCK".equals(req.outcome());
  String hash=sha("return-disposition|"+movementId+"|"+state+"|"+ref+"|"+why);
  return store.scoped(actor,()->{
   var found=jdbc.queryForList("SELECT item_id FROM medicuria_operations.stock_return_holds WHERE movement_id=?",movementId);
   if(found.size()!=1)throw new WorkflowViolation("not_found");
   UUID itemId=(UUID)found.getFirst().get("item_id");
   stockItem(itemId);
   var h=jdbc.queryForMap("SELECT h.lot_code,h.bin_code,h.quantity,h.state,m.actor_id AS returned_by,c.actor_id AS inspected_by,"+
    "c.condition_code FROM medicuria_operations.stock_return_holds h "+
    "JOIN medicuria_operations.stock_movements m ON m.movement_id=h.movement_id "+
    "LEFT JOIN medicuria_operations.stock_custody_records c ON c.movement_id=h.movement_id "+
    "WHERE h.movement_id=? FOR UPDATE OF h",movementId);
   var prev=jdbc.queryForList("SELECT request_hash FROM medicuria_operations.stock_return_holds WHERE decided_by=? AND command_id=?",
    actor.actor(),req.commandId());
   if(!prev.isEmpty()){
    if(!hash.equals(String.valueOf(prev.getFirst().get("request_hash")).strip()))throw new WorkflowViolation("idempotency_collision");
    return dispositionView(movementId);
   }
   if(!"HELD".equals(h.get("state")))throw new WorkflowViolation("return_already_decided");
   if(h.get("inspected_by")==null)throw new WorkflowViolation("return_inspection_required");
   boolean alone=actor.actor().equals(h.get("returned_by"))||actor.actor().equals(h.get("inspected_by"));
   if(alone&&!SecondPerson.oneMay(jdbc,actor,"M22",SecondPerson.CHECK))throw new WorkflowViolation("maker_checker_denied");
   String lot=(String)h.get("lot_code"),bin=(String)h.get("bin_code");long qty=num(h.get("quantity"));
   if(restock){
    if(!Set.of("SERVICEABLE","QUARANTINE_REVIEW").contains(String.valueOf(h.get("condition_code"))))
     throw new WorkflowViolation("unfit_return_restock_refused");
    rejectExpired(itemId,lot);
    // Cold-chain rule: a cold or freeze-sensitive item whose condition could not be confirmed
    // (QUARANTINE_REVIEW) may have been out of temperature control and is never restocked.
    if("QUARANTINE_REVIEW".equals(String.valueOf(h.get("condition_code")))){
     Long cold=jdbc.queryForObject("SELECT count(*) FROM medicuria_operations.items i "
      +"LEFT JOIN medicuria_operations.stock_item_profiles p ON p.cell_id=i.cell_id AND p.facility_id=i.facility_id AND p.item_id=i.id "
      +"WHERE i.id=? AND (i.fields->>'coldChain'='true' OR COALESCE(p.freeze_sensitive,false) "
      +"OR lower(COALESCE(p.storage_condition,'')) LIKE '%cold%')",Long.class,itemId);
     if(cold!=null&&cold>0)throw new WorkflowViolation("cold_return_restock_refused");
    }
   }
   var bal=balanceRow(itemId,lot,bin,true);
   if(jdbc.update("UPDATE medicuria_operations.stock_balances SET on_hand=on_hand-?,held=held-?,version=version+1 "+
     "WHERE item_id=? AND lot_code=? AND bin_code=? AND version=?",restock?0:qty,qty,itemId,lot,bin,num(bal.get("version")))!=1)
    throw new WorkflowViolation("stale_stock_balance");
   if(restock)keepHeldByRecall(jdbc,actor,itemId,lot,bin,qty);
   UUID mv=UUID.randomUUID();
   jdbc.update("INSERT INTO medicuria_operations.stock_movements (movement_id,cell_id,facility_id,item_id,lot_code,bin_code,"+
    "movement,quantity,actor_id,command_id,reference_code,direction) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)",
    mv,actor.cell(),actor.facility(),itemId,lot,bin,state,qty,actor.actor(),req.commandId(),ref,restock?null:"DECREASE");
   if(jdbc.update("UPDATE medicuria_operations.stock_return_holds SET state=?,disposition_movement_id=?,reference_code=?,narrative=?,"+
     "decided_by=?,command_id=?,request_hash=?,decided_at=clock_timestamp() WHERE movement_id=? AND state='HELD'",
     state,mv,ref,why,actor.actor(),req.commandId(),hash,movementId)!=1)throw new WorkflowViolation("return_already_decided");
   audit(actor,itemId,"STOCK_"+state,req.commandId(),"return-disposition|"+hash);
   if(alone)auditRow(actor,itemId,"STOCK_RETURN_DECIDED_WITHOUT_SECOND_PERSON",req.commandId(),"return-one-person|"+hash);
   return dispositionView(movementId);
  });
 }
 private Map<String,Object> dispositionView(UUID movementId){
  return jdbc.queryForMap("SELECT h.movement_id::text AS \"movementId\",h.item_id::text AS \"itemId\",h.lot_code AS lot,h.bin_code AS bin,"+
   "h.quantity,h.state AS disposition,h.disposition_movement_id::text AS \"dispositionMovementId\",h.reference_code AS \"referenceCode\","+
   "h.narrative,h.decided_by::text AS \"decidedBy\",h.decided_at::text AS \"decidedAt\",b.on_hand AS \"onHand\",b.reserved,b.held,"+
   "b.on_hand-b.reserved-b.held AS available FROM medicuria_operations.stock_return_holds h "+
   "JOIN medicuria_operations.stock_balances b ON b.cell_id=h.cell_id AND b.facility_id=h.facility_id AND b.item_id=h.item_id "+
   " AND b.lot_code=h.lot_code AND b.bin_code=h.bin_code WHERE h.movement_id=?",movementId);
 }

 // ---------------------------------------------------------------- classification review (read-only, decision-free)
 /**
  * Read-only queue for the open M13/M22 boundary decisions: M22 stock items that have NO declared class (legacy, treated
  * as the default) and items whose title/SKU contains a medication-like token although the declared class is allowed.
  * It changes nothing, refuses nothing and decides nothing; a human reviewer owns the classification.
  */
 public List<Map<String,Object>> classificationReview(OperationWorkflow.Actor actor,int limit){
  actor.require("m22:read");bounded(limit);
  return store.scoped(actor,()->{
   var rows=jdbc.queryForList(
    "SELECT id::text AS \"itemId\",fields->>'sku' AS sku,fields->>'title' AS title,fields->>'stockClass' AS \"declaredClass\","+
    "status FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND module_id='M22' AND record_type='STOCK_ITEM' "+
    "AND (fields->>'stockClass' IS NULL OR upper(coalesce(fields->>'title','')||' '||coalesce(fields->>'sku','')) ~ ?) "+
    "ORDER BY (fields->>'stockClass' IS NULL) DESC,fields->>'sku',id LIMIT ?",
    actor.cell(),actor.facility(),org.medicuria.operations.domain.StockClassGuard.advisoryRegex(),limit);
   List<Map<String,Object>> out=new ArrayList<>();
   for(var r:rows){
    Map<String,Object> m=new LinkedHashMap<>(r);
    List<String> reasons=new ArrayList<>();
    if(r.get("declaredClass")==null)reasons.add("LEGACY_UNCLASSIFIED");
    var hits=org.medicuria.operations.domain.StockClassGuard.advisoryTokens(r.get("title")+" "+r.get("sku"));
    if(!hits.isEmpty())reasons.add("NAME_MATCHES_MEDICATION_TOKEN");
    m.put("effectiveClass",r.get("declaredClass")==null?org.medicuria.operations.domain.StockClassGuard.DEFAULT_CLASS:r.get("declaredClass"));
    m.put("reasons",reasons);m.put("matchedTokens",hits);
    m.put("decision","NONE_MADE_REVIEWER_REQUIRED");
    out.add(m);
   }
   return out;
  });
 }
}
