package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** M22 stores controls on real PostgreSQL 18.6 with the restricted NOBYPASSRLS runtime role. Synthetic fixtures only. */
final class StockControlPgTest {
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),maker=UUID.randomUUID(),checker=UUID.randomUUID(),counter=UUID.randomUUID();
 void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 DataSource runtimeDs(){return new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));}
 OperationsStore store(){
  DataSource ds=runtimeDs();
  return new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),new DataSourceTransactionManager(ds),
   "medicuria_operations_runtime");
 }
 /** Service JdbcTemplate and store MUST share one DataSource so the scoped transaction binds the same connection. */
 StockControlService svc(){
  DataSource ds=runtimeDs();
  return new StockControlService(new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),
   new DataSourceTransactionManager(ds),"medicuria_operations_runtime"),new JdbcTemplate(ds));
 }
 OperationsIntegrationService counts(){
  DataSource ds=runtimeDs();
  return new OperationsIntegrationService(new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),
   new DataSourceTransactionManager(ds),"medicuria_operations_runtime"),new JdbcTemplate(ds));
 }
 OperationWorkflow.Actor actor(UUID user,String...grants){return new OperationWorkflow.Actor(user,cell,facility,Set.of(grants));}
 UUID stock(String sku){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,?::jsonb)",id,cell,facility,maker,maker,
   "{\"title\":\"synthetic "+sku+"\",\"sku\":\""+sku+"\",\"unit\":\"box\",\"stockClass\":\"GENERAL_SUPPLIES\"}");
  return id;
 }
 void balance(UUID item,String lot,String bin,long onHand,long reserved){
  admin().update("INSERT INTO medicuria_operations.stock_balances (cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) "+
   "VALUES(?,?,?,?,?,?,?,1)",cell,facility,item,lot,bin,onHand,reserved);
 }
 long onHand(UUID item,String lot,String bin){
  return admin().queryForObject("SELECT on_hand FROM medicuria_operations.stock_balances WHERE item_id=? AND lot_code=? AND bin_code=?",
   Long.class,item,lot,bin);
 }
 StockControlService.AdjustmentRequest adj(String lot,String bin,String dir,long q,String reason){
  return new StockControlService.AdjustmentRequest(lot,bin,dir,q,reason,"synthetic breakage found at shelf audit",UUID.randomUUID());
 }

 @Test void expiredLotCannotBeReservedOrIssuedButLotMetadataIsSetOnce(){
  ready();var s=svc();UUID item=stock("BOX-EXP");balance(item,"L-OLD","B1",10,0);balance(item,"L-OK","B1",10,0);
  var w=actor(maker,"m22:receive","m22:reserve","m22:read");
  String past=LocalDate.now().minusDays(2).toString(),future=LocalDate.now().plusDays(400).toString();
  var lot=s.recordLot(w,item,new StockControlService.LotRequest("L-OLD",past,"SUP-1"));
  assertEquals(past,lot.get("expiryDate"));
  s.recordLot(w,item,new StockControlService.LotRequest("L-OLD",past,"SUP-1"));
  assertThrows(WorkflowViolation.class,()->s.recordLot(w,item,new StockControlService.LotRequest("L-OLD",future,"SUP-1")));
  assertThrows(WorkflowViolation.class,()->s.recordLot(w,item,new StockControlService.LotRequest("L-X","2030-13-40",null)));
  assertThrows(WorkflowViolation.class,()->s.recordLot(actor(maker,"m22:read"),item,new StockControlService.LotRequest("L-Y",future,null)));
  s.recordLot(w,item,new StockControlService.LotRequest("L-OK",future,null));
  var st=store();
  var ex=assertThrows(WorkflowViolation.class,()->st.moveStock(w,item,
   new OperationsStore.StockMovementRequest("RESERVE","L-OLD","B1",1,"REQ-1",1,UUID.randomUUID())));
  assertEquals("lot_expired",ex.getMessage());
  var ok=st.moveStock(w,item,new OperationsStore.StockMovementRequest("RESERVE","L-OK","B1",2,"REQ-2",1,UUID.randomUUID()));
  assertEquals(2,ok.reserved());
  var report=s.expiryReport(actor(maker,"m22:read"),30,50);
  assertTrue(report.stream().anyMatch(r->"L-OLD".equals(r.get("lot"))&&"EXPIRED".equals(r.get("status"))));
  assertTrue(report.stream().noneMatch(r->"L-OK".equals(r.get("lot"))));
  assertTrue(s.expiryReport(actor(maker,"m22:read"),500,50).stream().anyMatch(r->"L-OK".equals(r.get("lot"))&&"EXPIRING".equals(r.get("status"))));
 }

 @Test void reorderLevelsAreVersionedAndReportExcludesExpiredAndReservedStock(){
  ready();var s=svc();UUID item=stock("RO-1");balance(item,"R-A","B1",20,5);balance(item,"R-B","B2",30,0);
  var cfg=actor(maker,"m22:reorder","m22:receive","m22:read");
  s.recordLot(cfg,item,new StockControlService.LotRequest("R-B",LocalDate.now().minusDays(1).toString(),null));
  var lvl=s.setReorderLevel(cfg,item,new StockControlService.ReorderRequest(20,100L,500L,null));
  assertEquals(1L,((Number)lvl.get("version")).longValue());
  assertThrows(WorkflowViolation.class,()->s.setReorderLevel(cfg,item,new StockControlService.ReorderRequest(10,50,null,null)));
  assertEquals(2L,((Number)s.setReorderLevel(cfg,item,new StockControlService.ReorderRequest(10,50,null,1L)).get("version")).longValue());
  assertThrows(WorkflowViolation.class,()->s.setReorderLevel(cfg,item,new StockControlService.ReorderRequest(30,5,10L,2L)));
  s.setReorderLevel(cfg,item,new StockControlService.ReorderRequest(20,100,500L,2L));
  var row=s.reorderReport(cfg,100).stream().filter(r->item.toString().equals(r.get("itemId"))).findFirst().orElseThrow();
  assertEquals(15L,((Number)row.get("usableAvailable")).longValue());
  assertEquals(true,row.get("belowReorderPoint"));
  assertThrows(WorkflowViolation.class,()->s.setReorderLevel(actor(maker,"m22:read"),item,new StockControlService.ReorderRequest(1,1,null,null)));
  var other=new OperationWorkflow.Actor(maker,cell,UUID.randomUUID(),Set.of("m22:read"));
  assertTrue(s.reorderReport(other,100).stream().noneMatch(r->item.toString().equals(r.get("itemId"))));
 }

 @Test void adjustmentNeedsReasonAndIndependentApproverAndOnlyThenMovesStockThroughTheLedger(){
  ready();var s=svc();UUID item=stock("ADJ-1");balance(item,"A1","B1",10,4);
  var mk=actor(maker,"m22:count","m22:read");var ck=actor(checker,"m22:adjust","m22:read");
  assertThrows(WorkflowViolation.class,()->s.requestAdjustment(mk,item,adj("A1","B1","DECREASE",1,null)));
  assertThrows(WorkflowViolation.class,()->s.requestAdjustment(mk,item,adj("A1","B1","DECREASE",1,"BOGUS")));
  assertThrows(WorkflowViolation.class,()->s.requestAdjustment(mk,item,adj("A1","B1","DECREASE",1,"COUNT_VARIANCE")));
  assertThrows(WorkflowViolation.class,()->s.requestAdjustment(mk,item,new StockControlService.AdjustmentRequest("A1","B1","DECREASE",1,"DAMAGED","x",UUID.randomUUID())));
  assertThrows(WorkflowViolation.class,()->s.requestAdjustment(mk,item,adj("A1","B1","DECREASE",11,"DAMAGED")));
  assertThrows(WorkflowViolation.class,()->s.requestAdjustment(actor(maker,"m22:read"),item,adj("A1","B1","DECREASE",1,"DAMAGED")));
  var req=adj("A1","B1","DECREASE",3,"DAMAGED");
  var pending=s.requestAdjustment(mk,item,req);
  assertEquals("PENDING",pending.get("state"));
  assertEquals(pending.get("adjustmentId"),s.requestAdjustment(mk,item,req).get("adjustmentId"));
  assertThrows(WorkflowViolation.class,()->s.requestAdjustment(mk,item,new StockControlService.AdjustmentRequest("A1","B1","DECREASE",2,"DAMAGED","synthetic breakage found at shelf audit",req.commandId())));
  assertEquals(10,onHand(item,"A1","B1"));
  UUID id=UUID.fromString((String)pending.get("adjustmentId"));
  assertThrows(WorkflowViolation.class,()->s.decideAdjustment(mk,id,true));
  assertThrows(WorkflowViolation.class,()->s.decideAdjustment(actor(checker,"m22:read"),id,true));
  var done=s.decideAdjustment(ck,id,true);
  assertEquals("APPROVED",done.get("state"));assertEquals(checker.toString(),done.get("reviewedBy"));
  assertEquals(7,onHand(item,"A1","B1"));
  var led=admin().queryForMap("SELECT movement,direction,quantity,adjustment_id FROM medicuria_operations.stock_movements WHERE adjustment_id=?",id);
  assertEquals("ADJUST",led.get("movement"));assertEquals("DECREASE",led.get("direction"));
  assertThrows(WorkflowViolation.class,()->s.decideAdjustment(ck,id,true));
  assertEquals(1,s.adjustments(ck,"APPROVED",50).stream().filter(r->id.toString().equals(r.get("adjustmentId"))).count());
 }

 @Test void adjustmentIsDeniedWhenStockChangedOrReservationsWouldBeBreachedAndRejectLeavesStockAlone(){
  ready();var s=svc();UUID item=stock("ADJ-2");balance(item,"A2","B1",10,8);
  var mk=actor(maker,"m22:count");var ck=actor(checker,"m22:adjust");
  var breach=s.requestAdjustment(mk,item,adj("A2","B1","DECREASE",5,"LOST"));
  var ex=assertThrows(WorkflowViolation.class,()->s.decideAdjustment(ck,UUID.fromString((String)breach.get("adjustmentId")),true));
  assertEquals("adjustment_would_breach_reservations",ex.getMessage());
  var stale=s.requestAdjustment(mk,item,adj("A2","B1","INCREASE",1,"FOUND"));
  admin().update("UPDATE medicuria_operations.stock_balances SET version=version+1 WHERE item_id=?",item);
  ex=assertThrows(WorkflowViolation.class,()->s.decideAdjustment(ck,UUID.fromString((String)stale.get("adjustmentId")),true));
  assertEquals("stock_changed_since_adjustment_request",ex.getMessage());
  var rej=s.decideAdjustment(ck,UUID.fromString((String)breach.get("adjustmentId")),false);
  assertEquals("REJECTED",rej.get("state"));assertEquals(10,onHand(item,"A2","B1"));
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.stock_movements WHERE item_id=? AND movement='ADJUST'",Long.class,item));
 }

 @Test void reviewedCountBecomesExactlyOneAdjustmentAndCounterCannotApproveIt(){
  ready();var s=svc();var c=counts();UUID item=stock("CNT-1");balance(item,"C1","B1",40,0);
  var count=c.captureCount(actor(counter,"m22:count"),item,new OperationsIntegrationService.CountRequest("C1","B1",37,UUID.randomUUID()));
  var mk=actor(maker,"m22:count");var ck=actor(checker,"m22:adjust");
  var body=new StockControlService.CountAdjustmentRequest("COUNT_VARIANCE","cycle count short by three units",UUID.randomUUID());
  assertThrows(WorkflowViolation.class,()->s.requestAdjustmentFromCount(mk,count.countId(),body));
  c.reviewCount(ck,count.countId(),true);
  assertThrows(WorkflowViolation.class,()->s.requestAdjustmentFromCount(mk,count.countId(),
   new StockControlService.CountAdjustmentRequest(null,"cycle count short by three units",UUID.randomUUID())));
  var pending=s.requestAdjustmentFromCount(mk,count.countId(),body);
  assertEquals("DECREASE",pending.get("direction"));assertEquals(3L,((Number)pending.get("quantity")).longValue());
  assertEquals(pending.get("adjustmentId"),s.requestAdjustmentFromCount(mk,count.countId(),body).get("adjustmentId"));
  assertThrows(WorkflowViolation.class,()->s.requestAdjustmentFromCount(mk,count.countId(),
   new StockControlService.CountAdjustmentRequest("LOST","second attempt on same count",UUID.randomUUID())));
  UUID id=UUID.fromString((String)pending.get("adjustmentId"));
  assertThrows(WorkflowViolation.class,()->s.decideAdjustment(actor(counter,"m22:adjust"),id,true));
  assertEquals(40,onHand(item,"C1","B1"));
  s.decideAdjustment(actor(UUID.randomUUID(),"m22:adjust"),id,true);
  assertEquals(37,onHand(item,"C1","B1"));
 }

 @Test void adjustmentRowsAndLedgerAreImmutableToTheRuntimeRole(){
  ready();var s=svc();UUID item=stock("IMM-1");balance(item,"I1","B1",5,0);
  var p=s.requestAdjustment(actor(maker,"m22:count"),item,adj("I1","B1","INCREASE",1,"FOUND"));
  UUID id=UUID.fromString((String)p.get("adjustmentId"));
  s.decideAdjustment(actor(checker,"m22:adjust"),id,true);
  DataSource rds=runtimeDs();var rt=new JdbcTemplate(rds);
  var tx=new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(rds));
  assertThrows(RuntimeException.class,()->tx.executeWithoutResult(t->{
   rt.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,cell.toString());
   rt.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,facility.toString());
   rt.update("UPDATE medicuria_operations.stock_adjustments SET quantity=999 WHERE adjustment_id=?",id);}));
  assertThrows(RuntimeException.class,()->tx.executeWithoutResult(t->{
   rt.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,cell.toString());
   rt.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,facility.toString());
   rt.update("UPDATE medicuria_operations.stock_adjustments SET state='PENDING',reviewed_by=NULL,reviewed_at=NULL WHERE adjustment_id=?",id);}));
  assertThrows(RuntimeException.class,()->tx.executeWithoutResult(t->{
   rt.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,cell.toString());
   rt.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,facility.toString());
   rt.update("DELETE FROM medicuria_operations.stock_movements WHERE adjustment_id=?",id);}));
  assertThrows(RuntimeException.class,()->tx.executeWithoutResult(t->{
   rt.queryForObject("SELECT set_config('medicuria.cell',?,true)",String.class,cell.toString());
   rt.queryForObject("SELECT set_config('medicuria.facility',?,true)",String.class,facility.toString());
   rt.update("UPDATE medicuria_operations.stock_lots SET expiry_date=NULL");}));
  var otherFacility=new OperationWorkflow.Actor(checker,cell,UUID.randomUUID(),Set.of("m22:adjust","m22:read"));
  assertThrows(WorkflowViolation.class,()->s.decideAdjustment(otherFacility,id,true));
  assertTrue(s.adjustments(otherFacility,null,100).isEmpty());
 }

 @Test void transferMovesAvailableStockAtomicallyIsIdempotentAndScopeBound(){
  ready();var s=svc();UUID item=stock("TRF-1");balance(item,"T1","SRC",10,4);
  var w=actor(maker,"m22:transfer","m22:read");
  var req=new StockControlService.TransferRequest("T1","SRC","DST",5,"TRF-REF-1",UUID.randomUUID());
  var r=s.transfer(w,item,req);
  assertEquals(5,onHand(item,"T1","SRC"));assertEquals(5,onHand(item,"T1","DST"));
  assertEquals(2L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.stock_movements WHERE transfer_id=?::uuid",Long.class,r.get("transferId")));
  assertEquals(r.get("transferId"),s.transfer(w,item,req).get("transferId"));
  assertEquals(5,onHand(item,"T1","SRC"));
  assertThrows(WorkflowViolation.class,()->s.transfer(w,item,new StockControlService.TransferRequest("T1","SRC","DST",1,"TRF-REF-1",req.commandId())));
  var ex=assertThrows(WorkflowViolation.class,()->s.transfer(w,item,new StockControlService.TransferRequest("T1","SRC","DST",2,"TRF-REF-2",UUID.randomUUID())));
  assertEquals("insufficient_available_stock",ex.getMessage());
  assertThrows(WorkflowViolation.class,()->s.transfer(w,item,new StockControlService.TransferRequest("T1","SRC","SRC",1,"TRF-REF-3",UUID.randomUUID())));
  assertThrows(WorkflowViolation.class,()->s.transfer(actor(maker,"m22:read"),item,new StockControlService.TransferRequest("T1","DST","SRC",1,"TRF-REF-4",UUID.randomUUID())));
  var other=new OperationWorkflow.Actor(maker,cell,UUID.randomUUID(),Set.of("m22:transfer"));
  assertThrows(WorkflowViolation.class,()->s.transfer(other,item,new StockControlService.TransferRequest("T1","DST","SRC",1,"TRF-REF-5",UUID.randomUUID())));
  s.recordLot(actor(maker,"m22:receive"),item,new StockControlService.LotRequest("T1",LocalDate.now().minusDays(1).toString(),null));
  var expired=assertThrows(WorkflowViolation.class,()->s.transfer(w,item,new StockControlService.TransferRequest("T1","DST","SRC",1,"TRF-REF-6",UUID.randomUUID())));
  assertEquals("lot_expired",expired.getMessage());
 }

 @Test void concurrentTransfersCannotOverdrawTheSourceBin() throws Exception{
  ready();var s=svc();UUID item=stock("TRF-RACE");balance(item,"RC","SRC",6,0);
  var w=actor(maker,"m22:transfer");
  ExecutorService pool=Executors.newFixedThreadPool(4);
  List<Future<Boolean>> results=new ArrayList<>();
  for(int i=0;i<4;i++){
   var req=new StockControlService.TransferRequest("RC","SRC","DST",4,"RACE-"+i,UUID.randomUUID());
   results.add(pool.submit(()->{try{s.transfer(w,item,req);return true;}catch(WorkflowViolation e){return false;}}));
  }
  int ok=0;for(var f:results)if(f.get(30,TimeUnit.SECONDS))ok++;
  pool.shutdown();
  assertEquals(1,ok);assertEquals(2,onHand(item,"RC","SRC"));assertEquals(4,onHand(item,"RC","DST"));
 }

 @Test void issueNoteAndLotTraceAreBuiltFromTheLedgerAndScopeBound(){
  ready();var s=svc();var st=store();UUID item=stock("ISS-1");balance(item,"N1","B1",20,0);
  var w=actor(maker,"m22:reserve","m22:issue","m22:read","m22:receive","m22:transfer");
  s.recordLot(w,item,new StockControlService.LotRequest("N1",LocalDate.now().plusDays(90).toString(),"SUP-9"));
  st.moveStock(w,item,new OperationsStore.StockMovementRequest("RESERVE","N1","B1",6,"ISSUE-NOTE-7",1,UUID.randomUUID()));
  st.moveStock(w,item,new OperationsStore.StockMovementRequest("ISSUE","N1","B1",6,"ISSUE-NOTE-7",2,UUID.randomUUID()));
  s.transfer(w,item,new StockControlService.TransferRequest("N1","B1","B2",3,"MOVE-9",UUID.randomUUID()));
  var note=s.issueNote(w,"ISSUE-NOTE-7");
  assertEquals("STOCK_ISSUE_NOTE",note.get("documentType"));
  assertEquals(6L,((Number)note.get("totalQuantity")).longValue());
  @SuppressWarnings("unchecked") var lines=(List<Map<String,Object>>)note.get("lines");
  assertEquals(1,lines.size());assertEquals("ISS-1",lines.getFirst().get("sku"));
  assertNotNull(lines.getFirst().get("expiryDate"));assertNull(note.get("receivedBySignature"));
  assertThrows(WorkflowViolation.class,()->s.issueNote(w,"NO-SUCH-NOTE"));
  assertThrows(WorkflowViolation.class,()->s.issueNote(actor(maker,"m22:count"),"ISSUE-NOTE-7"));
  var other=new OperationWorkflow.Actor(maker,cell,UUID.randomUUID(),Set.of("m22:read"));
  assertThrows(WorkflowViolation.class,()->s.issueNote(other,"ISSUE-NOTE-7"));
  var trace=s.lotTrace(w,"N1",50);
  @SuppressWarnings("unchecked") var moves=(List<Map<String,Object>>)trace.get("movements");
  assertEquals(4,moves.size());
  assertTrue(moves.stream().anyMatch(m->"TRANSFER_OUT".equals(m.get("movement"))&&m.get("transferId")!=null));
  @SuppressWarnings("unchecked") var pos=(List<Map<String,Object>>)trace.get("positions");
  assertEquals(2,pos.size());
  assertTrue(((List<?>)s.lotTrace(other,"N1",50).get("movements")).isEmpty());
 }

 @Test void issueDestinationAndReturnConditionAreAppendOnlyScopeBoundAndFlagUnserviceableReturns(){
  ready();var s=svc();var st=store();UUID item=stock("CUS-1");balance(item,"C1","B1",20,0);
  var w=actor(maker,"m22:reserve","m22:issue","m22:return","m22:read");
  st.moveStock(w,item,new OperationsStore.StockMovementRequest("RESERVE","C1","B1",5,"ISSUE-CUS-1",1,UUID.randomUUID()));
  st.moveStock(w,item,new OperationsStore.StockMovementRequest("ISSUE","C1","B1",5,"ISSUE-CUS-1",2,UUID.randomUUID()));
  UUID issueMv=admin().queryForObject("SELECT movement_id FROM medicuria_operations.stock_movements WHERE item_id=? AND movement='ISSUE'",UUID.class,item);
  UUID cmd=UUID.randomUUID();
  var rec=s.recordCustody(w,issueMv,new StockControlService.CustodyRequest("WARD-3",null,"to ward store",cmd));
  assertEquals("ISSUE",rec.get("kind"));assertEquals("NONE",rec.get("disposition"));
  assertEquals(rec.get("custodyId"),s.recordCustody(w,issueMv,new StockControlService.CustodyRequest("WARD-3",null,"to ward store",cmd)).get("custodyId"));
  assertThrows(WorkflowViolation.class,()->s.recordCustody(w,issueMv,new StockControlService.CustodyRequest("WARD-4",null,null,cmd)));
  assertThrows(WorkflowViolation.class,()->s.recordCustody(w,issueMv,new StockControlService.CustodyRequest("WARD-4",null,null,UUID.randomUUID())));
  assertThrows(WorkflowViolation.class,()->s.recordCustody(w,issueMv,new StockControlService.CustodyRequest("WARD-4","DAMAGED",null,UUID.randomUUID())));
  assertThrows(WorkflowViolation.class,()->s.recordCustody(actor(maker,"m22:read"),issueMv,new StockControlService.CustodyRequest("W",null,null,UUID.randomUUID())));
  var other=new OperationWorkflow.Actor(maker,cell,UUID.randomUUID(),Set.of("m22:issue","m22:return","m22:read"));
  assertThrows(WorkflowViolation.class,()->s.recordCustody(other,issueMv,new StockControlService.CustodyRequest("W",null,null,UUID.randomUUID())));
  @SuppressWarnings("unchecked") var lines=(List<Map<String,Object>>)s.issueNote(w,"ISSUE-CUS-1").get("lines");
  assertEquals("WARD-3",lines.getFirst().get("destinationUnit"));
  // returns: ledger row inserted as the evidence-gated flow would (synthetic), then annotated with condition
  UUID retMv=UUID.randomUUID();
  admin().update("UPDATE medicuria_operations.stock_balances SET on_hand=on_hand+2,version=version+1 WHERE item_id=?",item);
  admin().update("INSERT INTO medicuria_operations.stock_movements (movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,quantity,actor_id,command_id,reference_code) "+
   "VALUES(?,?,?,?,'C1','B1','RETURN',2,?,?,'RET-CUS-1')",retMv,cell,facility,item,maker,UUID.randomUUID());
  assertThrows(WorkflowViolation.class,()->s.recordCustody(w,retMv,new StockControlService.CustodyRequest("WARD-3",null,null,UUID.randomUUID())));
  assertThrows(WorkflowViolation.class,()->s.recordCustody(w,retMv,new StockControlService.CustodyRequest("WARD-3","PRISTINE",null,UUID.randomUUID())));
  var ret=s.recordCustody(w,retMv,new StockControlService.CustodyRequest("WARD-3","DAMAGED","seal broken",UUID.randomUUID()));
  assertEquals("REVIEW_REQUIRED",ret.get("disposition"));
  assertEquals(1,s.returnsNeedingReview(w,50).size());
  assertEquals(0,s.returnsNeedingReview(new OperationWorkflow.Actor(maker,cell,UUID.randomUUID(),Set.of("m22:read")),50).size());
  assertThrows(Exception.class,()->new JdbcTemplate(runtimeDs()).update("UPDATE medicuria_operations.stock_custody_records SET unit_ref='X'"));
 }

 // ---- medication boundary guard (fail closed; no pharmacy classification is defined) ----
 static String code(Runnable r){try{r.run();return "NO_EXCEPTION";}catch(WorkflowViolation e){return e.getMessage();}}
 /** Simulates a row that pre-dates the guard (migration time rows are never re-validated). */
 UUID legacyItem(String fieldsJson){
  UUID id=UUID.randomUUID();var a=admin();
  a.execute("ALTER TABLE medicuria_operations.items DISABLE TRIGGER m22_guard_item");
  try{a.update("INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,?::jsonb)",id,cell,facility,maker,maker,fieldsJson);}
  finally{a.execute("ALTER TABLE medicuria_operations.items ENABLE TRIGGER m22_guard_item");}
  return id;
 }
 @Test void registrationRequiresClosedListClassAndRefusesMedicationWithStableCodes(){
  ready();var st=store();var creator=actor(maker,"m22:create","m22:read");
  java.util.function.Function<Map<String,Object>,String> reg=f->code(()->st.create(creator,"M22",
   new OperationsApi.NewItem("STOCK_ITEM",f,UUID.randomUUID())));
  assertEquals("m22_stock_class_required",reg.apply(Map.of("title","x","sku","G-1")));
  assertEquals("m22_medication_item_refused",reg.apply(Map.of("title","x","sku","G-2","stockClass","GENERAL_SUPPLIES","medication",true)));
  assertEquals("m22_medication_item_refused",reg.apply(Map.of("title","x","sku","G-3","stockClass","MEDICAL_GASES")));
  assertEquals("m22_medication_item_refused",reg.apply(Map.of("title","x","sku","G-4","stockClass","syringes")));
  assertEquals("m22_stock_class_not_allowed",reg.apply(Map.of("title","x","sku","G-5","stockClass","TOYS")));
  assertEquals("m22_stock_class_not_allowed",reg.apply(Map.of("title","x","sku","G-6","stockClass","general_supplies")));
  assertEquals("NO_EXCEPTION",reg.apply(Map.of("title","x","sku","G-7","stockClass","LINEN","medication",false)));
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE fields->>'sku' IN('G-1','G-2','G-3','G-4','G-5','G-6')",Long.class));
 }
 @Test void receiptReserveIssueAndTransferOfAFlaggedStoredItemAreRefusedAndNothingIsPosted(){
  ready();var st=store();var w=actor(maker,"m22:receive","m22:reserve","m22:issue","m22:read");
  UUID flagged=legacyItem("{\"title\":\"legacy\",\"sku\":\"LEG-MED\",\"medication\":true}");
  balance(flagged,"L1","B1",5,0);
  for(String mv:List.of("RECEIVE","RESERVE","ISSUE")){
   assertEquals("m22_medication_item_refused",code(()->st.moveStock(w,flagged,
    new OperationsStore.StockMovementRequest(mv,"L1","B1",1,"REF-"+mv,1,UUID.randomUUID()))),mv);
  }
  assertEquals("m22_medication_item_refused",code(()->svc().transfer(actor(maker,"m22:transfer","m22:read"),flagged,
   new StockControlService.TransferRequest("L1","B1","B2",1,"XFER-1",UUID.randomUUID()))));
  UUID classed=legacyItem("{\"title\":\"legacy2\",\"sku\":\"LEG-IV\",\"stockClass\":\"IV_FLUIDS\"}");
  balance(classed,"L1","B1",5,0);
  assertEquals("m22_medication_item_refused",code(()->st.moveStock(w,classed,
   new OperationsStore.StockMovementRequest("RECEIVE","L1","B1",1,"REF-IV",1,UUID.randomUUID()))));
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.stock_movements WHERE item_id IN(?,?)",Long.class,flagged,classed));
  assertEquals(5L,onHand(flagged,"L1","B1"));
 }
 @Test void preExistingClasslessItemDefaultsSafeAndStillMoves(){
  ready();var st=store();var w=actor(maker,"m22:reserve","m22:read");
  UUID legacy=legacyItem("{\"title\":\"legacy\",\"sku\":\"LEG-OK\",\"unit\":\"box\"}");
  balance(legacy,"L1","B1",5,0);
  var b=st.moveStock(w,legacy,new OperationsStore.StockMovementRequest("RESERVE","L1","B1",3,"RES-LEG",1,UUID.randomUUID()));
  assertEquals(3L,b.reserved());
 }
 @Test void databaseTriggersRefuseEvenWithoutTheServiceLayer(){
  ready();var a=admin();
  String ins="INSERT INTO medicuria_operations.items (id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,?::jsonb)";
  for(var c:Map.of("{\"title\":\"a\"}","m22_stock_class_required","{\"title\":\"a\",\"stockClass\":\"PHARMACY_STORE\"}","m22_medication_item_refused",
    "{\"title\":\"a\",\"stockClass\":\"TOYS\"}","m22_stock_class_not_allowed",
    "{\"title\":\"a\",\"stockClass\":\"LINEN\",\"medication\":\"true\"}","m22_medication_item_refused").entrySet()){
   var ex=assertThrows(org.springframework.dao.DataAccessException.class,()->a.update(ins,UUID.randomUUID(),cell,facility,maker,maker,c.getKey()));
   assertTrue(ex.getMessage().contains(c.getValue()),c.getValue()+" <- "+ex.getMessage());
  }
  UUID ok=stock("DB-OK");
  var upd=assertThrows(org.springframework.dao.DataAccessException.class,()->a.update(
   "UPDATE medicuria_operations.items SET fields=fields||'{\"medication\":true}'::jsonb WHERE id=?",ok));
  assertTrue(upd.getMessage().contains("m22_medication_item_refused"));
  // ledger trigger: a row for an item that became medication-flagged out of band cannot be journaled
  UUID dirty=legacyItem("{\"title\":\"d\",\"sku\":\"DIRTY\",\"medication\":true}");
  var mv=assertThrows(org.springframework.dao.DataAccessException.class,()->a.update(
   "INSERT INTO medicuria_operations.stock_movements(movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,quantity,actor_id,command_id,reference_code) VALUES(?,?,?,?,'L','B','RECEIVE',1,?,?,'R')",
   UUID.randomUUID(),cell,facility,dirty,maker,UUID.randomUUID()));
  assertTrue(mv.getMessage().contains("m22_medication_item_refused"));
 }

 @Test void classificationReviewListsLegacyAndNameFlaggedItemsReadOnlyWithoutDecidingAndIsScoped(){
  ready();var s=svc();
  UUID legacy=legacyItem("{\"title\":\"legacy pad\",\"sku\":\"CR-LEG\"}");
  UUID named=stock("CR-SYRINGE-BOX");
  UUID clean=stock("CR-CLEAN");
  var rows=s.classificationReview(actor(maker,"m22:read"),200);
  Map<String,Object> l=rows.stream().filter(r->legacy.toString().equals(r.get("itemId"))).findFirst().orElseThrow();
  assertEquals(List.of("LEGACY_UNCLASSIFIED"),l.get("reasons"));
  assertEquals("GENERAL_SUPPLIES",l.get("effectiveClass"));
  assertEquals("NONE_MADE_REVIEWER_REQUIRED",l.get("decision"));
  Map<String,Object> n=rows.stream().filter(r->named.toString().equals(r.get("itemId"))).findFirst().orElseThrow();
  assertEquals(List.of("NAME_MATCHES_MEDICATION_TOKEN"),n.get("reasons"));
  assertTrue(((List<?>)n.get("matchedTokens")).contains("SYRINGE"));
  assertTrue(rows.stream().noneMatch(r->clean.toString().equals(r.get("itemId"))));
  // no side effects: item rows and ledger untouched, nothing refused
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.stock_movements WHERE item_id IN(?,?)",Long.class,legacy,named));
  // wrong role and bad limit fail closed
  assertThrows(WorkflowViolation.class,()->s.classificationReview(actor(maker,"m22:receive"),10));
  assertThrows(WorkflowViolation.class,()->s.classificationReview(actor(maker,"m22:read"),0));
  // other facility sees nothing of this facility (RLS scope from the actor only)
  var other=new OperationWorkflow.Actor(maker,cell,UUID.randomUUID(),Set.of("m22:read"));
  assertTrue(s.classificationReview(other,200).isEmpty());
 }
}
