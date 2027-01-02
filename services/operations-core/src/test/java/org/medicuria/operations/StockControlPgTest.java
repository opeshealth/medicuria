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

 @Test void stockValueKpiIsOnHandTimesWeightedCostPerCategoryCountsUncostedAndNeedsRead(){
  ready();DataSource ds=runtimeDs();
  var o=new StockOfficeService(new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),
   new DataSourceTransactionManager(ds),"medicuria_operations_runtime"),new JdbcTemplate(ds));
  UUID costed=stock("VAL-1"),uncosted=stock("VAL-2"),empty=stock("VAL-3");
  balance(costed,"L1","B1",10,0);balance(costed,"L2","B2",5,0);balance(uncosted,"L1","B1",3,0);
  admin().update("INSERT INTO medicuria_operations.stock_item_costs(cell_id,facility_id,item_id,weighted_avg_minor,currency) VALUES(?,?,?,250,'XAF'),(?,?,?,999,'XAF')",
   cell,facility,costed,cell,facility,empty);
  var k=o.kpis(actor(maker,"m22:read"));
  assertEquals(3750L,k.get("stockValueMinor"));
  assertEquals("XAF",String.valueOf(k.get("stockValueCurrency")).trim());
  assertEquals(1L,k.get("stockValueUncostedItems"));
  @SuppressWarnings("unchecked") var cats=(java.util.List<java.util.Map<String,Object>>)k.get("stockValueByCategory");
  assertEquals(1,cats.size());assertEquals("GENERAL_SUPPLIES",cats.get(0).get("category"));
  assertEquals(3750L,((Number)cats.get(0).get("valueMinor")).longValue());
  // Another facility sees none of it (RLS + scope).
  var other=o.kpis(new OperationWorkflow.Actor(maker,cell,UUID.randomUUID(),Set.of("m22:read")));
  assertNull(other.get("stockValueMinor"));
  assertThrows(WorkflowViolation.class,()->o.kpis(actor(maker,"m22:receive")));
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

 /** The reason of a refusal used to be dropped: it is kept with the decision, shown in the list, and moves no stock. */
 @Test void aRefusedAdjustmentKeepsTheReasonAndMovesNoStock(){
  ready();var s=svc();UUID item=stock("ADJ-N");balance(item,"N1","B1",10,0);
  var ck=actor(checker,"m22:adjust","m22:read");
  UUID id=UUID.fromString((String)s.requestAdjustment(actor(maker,"m22:count","m22:read"),item,adj("N1","B1","DECREASE",3,"DAMAGED")).get("adjustmentId"));
  assertThrows(WorkflowViolation.class,()->s.decideAdjustment(ck,id,false,"x".repeat(501)));
  var refused=s.decideAdjustment(ck,id,false,"Count again\nwith the ward");
  assertEquals("REJECTED",refused.get("state"));assertEquals("Count again with the ward",refused.get("reviewNote"));
  assertEquals("Count again with the ward",s.adjustments(ck,"REJECTED",50).stream().filter(r->id.toString().equals(r.get("adjustmentId"))).findFirst().orElseThrow().get("reviewNote"));
  assertEquals(10L,admin().queryForObject("SELECT on_hand FROM medicuria_operations.stock_balances WHERE item_id=? AND lot_code='N1'",Long.class,item));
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

 /** Setting adjustment_needs_second_person = 0 (V1662): the same person may decide, and the audit says so. */
 @Test void onePersonMayDecideAnAdjustmentOnlyWhenTheHospitalAllowsIt(){
  ready();var s=svc();UUID item=stock("ADJ-ONE");balance(item,"O1","B1",10,0);var me=actor(maker,"m22:count","m22:adjust","m22:read");
  UUID id=UUID.fromString((String)s.requestAdjustment(me,item,adj("O1","B1","DECREASE",3,"DAMAGED")).get("adjustmentId"));
  assertEquals("maker_checker_denied",assertThrows(WorkflowViolation.class,()->s.decideAdjustment(me,id,true)).getMessage());
  // The database refuses it too while the setting is 1, whatever stamp the writer sends.
  assertThrows(RuntimeException.class,()->admin().update("UPDATE medicuria_operations.stock_adjustments SET state='APPROVED',reviewed_by=requested_by,reviewed_at=now(),single_person_allowed=true WHERE adjustment_id=?",id));
  // The choice of another facility changes nothing here.
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','adjustment_needs_second_person','0'::jsonb,?)",cell,UUID.randomUUID(),checker);
  assertEquals("maker_checker_denied",assertThrows(WorkflowViolation.class,()->s.decideAdjustment(me,id,true)).getMessage());
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','adjustment_needs_second_person','0'::jsonb,?)",cell,facility,checker);
  assertEquals("APPROVED",s.decideAdjustment(me,id,true).get("state"));assertEquals(7,onHand(item,"O1","B1"));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=? AND action='STOCK_ADJUSTMENT_DECIDED_WITHOUT_SECOND_PERSON' AND actor_id=?",Long.class,item,maker));
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE item_id=? AND event_type='STOCK_ADJUSTMENT_DECIDED_WITHOUT_SECOND_PERSON'",Long.class,item));
 }

 @Test void adjustmentIsDeniedWhenStockChangedOrReservationsWouldBeBreachedAndRejectLeavesStockAlone(){
  ready();var s=svc();UUID item=stock("ADJ-2");balance(item,"A2","B1",10,8);
  var mk=actor(maker,"m22:count");var ck=actor(checker,"m22:adjust");
  // What can never be approved is refused when it is asked for.
  assertEquals("adjustment_would_breach_reservations",assertThrows(WorkflowViolation.class,()->s.requestAdjustment(mk,item,adj("A2","B1","DECREASE",5,"LOST"))).getMessage());
  // Reserved after the request (same row version here): the decision checks it again.
  admin().update("UPDATE medicuria_operations.stock_balances SET reserved=5 WHERE item_id=?",item);
  var breach=s.requestAdjustment(mk,item,adj("A2","B1","DECREASE",5,"LOST"));
  admin().update("UPDATE medicuria_operations.stock_balances SET reserved=8 WHERE item_id=?",item);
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

 /** V1952: what arrives and what goes back are together exactly what was sent, and on its way the stock is in neither place. */
 @Test void aTransferOnItsWayArrivesShortOrComesBackAndNothingVanishes(){
  ready();var s=svc();UUID item=stock("TR-2");balance(item,"T1","SRC",10,0);
  var w=actor(maker,"m22:transfer","m22:read");
  UUID first=UUID.fromString((String)s.transfer(w,item,new StockControlService.TransferRequest("T1","SRC","DST",6,"TRF-WAY-1",UUID.randomUUID(),true)).get("transferId"));
  assertEquals(4L,onHand(item,"T1","SRC"));assertEquals(0L,onHand(item,"T1","DST"));
  assertEquals("transfer_more_than_sent",code(()->s.receiveTransfer(w,first,new StockControlService.ReceiveTransferRequest(UUID.randomUUID(),null,7L))));
  assertEquals("short_reason_required",code(()->s.receiveTransfer(w,first,new StockControlService.ReceiveTransferRequest(UUID.randomUUID(),null,4L))));
  var short4=new StockControlService.ReceiveTransferRequest(UUID.randomUUID(),"two stayed on the trolley",4L);
  assertEquals("RECEIVED",s.receiveTransfer(w,first,short4).get("state"));
  s.receiveTransfer(w,first,short4);
  assertEquals(6L,onHand(item,"T1","SRC"));assertEquals(4L,onHand(item,"T1","DST"));
  UUID second=UUID.fromString((String)s.transfer(w,item,new StockControlService.TransferRequest("T1","SRC","DST",5,"TRF-WAY-2",UUID.randomUUID(),true)).get("transferId"));
  assertEquals("short_reason_required",code(()->s.returnTransfer(w,second,new StockControlService.ReceiveTransferRequest(UUID.randomUUID(),null))));
  assertEquals("RETURNED",s.returnTransfer(w,second,new StockControlService.ReceiveTransferRequest(UUID.randomUUID(),"sent to the wrong room")).get("state"));
  assertEquals("transfer_already_received",code(()->s.receiveTransfer(w,second,new StockControlService.ReceiveTransferRequest(UUID.randomUUID(),null,5L))));
  assertEquals(6L,onHand(item,"T1","SRC"));assertEquals(4L,onHand(item,"T1","DST"));
  // The database refuses an end that does not add up, whoever writes it.
  UUID third=UUID.fromString((String)s.transfer(w,item,new StockControlService.TransferRequest("T1","SRC","DST",3,"TRF-WAY-3",UUID.randomUUID(),true)).get("transferId"));
  assertThrows(RuntimeException.class,()->admin().update("UPDATE medicuria_operations.stock_transfers SET state='RECEIVED',received_by=?,received_at=now(),received_quantity=1,receive_note='two are gone' WHERE transfer_id=?",maker,third));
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
  // returns: posted through the evidence-gated flow, then annotated with condition
  UUID retMv=returned(w,item,"C1","B1",2,"RET-CUS-1");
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
  // V1620: laboratory supplies have a class of their own.
  assertEquals(1,a.update(ins,UUID.randomUUID(),cell,facility,maker,maker,"{\"title\":\"tubes\",\"stockClass\":\"LABORATORY_SUPPLIES\"}"));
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

 // ---- returned goods quarantine (V144) ----
 /** Synthetic equivalent of the independently issued stock_return evidence that moveStock requires. */
 void returnProof(UUID item,String ref){
  Long version=admin().queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?",Long.class,item);
  admin().update("INSERT INTO medicuria_operations.external_evidence (evidence_id,cell_id,facility_id,item_id,for_action,expected_version,"+
   "evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) VALUES (?,?,?,?,'RETURN_STOCK',?,'stock_return',?,"+
   "'synthetic-issuer',?,clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',repeat('a',64))",
   UUID.randomUUID(),cell,facility,item,version,ref,checker);
 }
 long itemVersion(UUID item){return admin().queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?",Long.class,item);}
 UUID returned(OperationWorkflow.Actor w,UUID item,String lot,String bin,long q,String ref){
  returnProof(item,ref);
  store().moveStock(w,item,new OperationsStore.StockMovementRequest("RETURN",lot,bin,q,ref,itemVersion(item),UUID.randomUUID()));
  return admin().queryForObject("SELECT movement_id FROM medicuria_operations.stock_movements WHERE item_id=? AND movement='RETURN' AND reference_code=?",
   UUID.class,item,ref);
 }
 long departmentHolds(UUID item){return admin().queryForObject("SELECT quantity FROM medicuria_operations.department_stock_balances WHERE cell_id=? AND facility_id=? AND unit_code='NURSING_WARD' AND item_id=?",Long.class,cell,facility,item);}
 StockControlService.CustodyRequest ward(String condition){return new StockControlService.CustodyRequest("NURSING_WARD",condition,null,UUID.randomUUID());}
 /** Goods sent back are in one place: the book of the department tells the stores, and a return the stores receive leaves the book, each once. */
 @Test void goodsSentBackNeitherVanishNorCountTwice(){
  ready();DataSource ds=runtimeDs();var jdbc=new JdbcTemplate(ds);UUID item=stock("DEP-1"),other=stock("DEP-2");balance(item,"D1","B1",20,0);
  var st=new OperationsStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
  var s=new StockControlService(st,jdbc);var requests=new StockRequestService(st,jdbc);var book=new DepartmentStockService(st,jdbc,requests);
  requests.assignMember(actor(checker,"m22:configure"),"NURSING_WARD",new StockRequestService.MemberRequest(maker,"HEAD",UUID.randomUUID()));
  var w=actor(maker,"m22:request","m22:reserve","m22:issue","m22:return","m22:read");
  st.scoped(w,()->{DepartmentStockService.receivedItem(jdbc,w,"NURSING_WARD",other,"Synthetic item","box",10,"REQ-0001");return null;});
  st.moveStock(w,item,new OperationsStore.StockMovementRequest("RESERVE","D1","B1",10,"ISSUE-DEP-1",itemVersion(item),UUID.randomUUID()));
  st.moveStock(w,item,new OperationsStore.StockMovementRequest("ISSUE","D1","B1",10,"ISSUE-DEP-1",itemVersion(item),UUID.randomUUID()));
  s.recordCustody(w,admin().queryForObject("SELECT movement_id FROM medicuria_operations.stock_movements WHERE item_id=? AND movement='ISSUE'",UUID.class,item),ward(null));
  assertEquals(10L,departmentHolds(item),"a voucher without a request enters the book of the department");
  // The department writes it: the stores see one waiting return, with the batch and the bin of the issue.
  var back=new DepartmentStockService.NewMovement("ITEM:"+item,"RETURNED",4,"Not needed any more",UUID.randomUUID());
  assertEquals(true,book.record(w,"NURSING_WARD",back).get("storesTold"));
  assertEquals(true,book.record(w,"NURSING_WARD",back).get("storesTold"),"the same request answers the same");
  var waiting=s.returnsNeedingReview(w,50);assertEquals(1,waiting.size());
  assertEquals("D1",waiting.getFirst().get("lot"));assertEquals("B1",waiting.getFirst().get("bin"));assertEquals("NURSING_WARD",waiting.getFirst().get("unitRef"));
  assertEquals(4L,((Number)waiting.getFirst().get("quantity")).longValue());assertEquals(6L,departmentHolds(item));
  // The stores receive those goods: the book gave them up already.
  s.recordCustody(w,returned(w,item,"D1","B1",4,(String)waiting.getFirst().get("referenceCode")),ward("SERVICEABLE"));
  assertEquals(6L,departmentHolds(item));
  // A return written by the stores alone leaves the book, and never more than it holds.
  s.recordCustody(w,returned(w,item,"D1","B1",2,"RET-DEP-2"),ward("SERVICEABLE"));assertEquals(4L,departmentHolds(item));
  s.recordCustody(w,returned(w,item,"D1","B1",9,"RET-DEP-3"),ward("SERVICEABLE"));assertEquals(0L,departmentHolds(item));
  // No issue of this item is known: no batch is invented, and the answer says the stores were not told.
  assertEquals(false,book.record(w,"NURSING_WARD",new DepartmentStockService.NewMovement("ITEM:"+other,"RETURNED",1,"Not needed any more",UUID.randomUUID())).get("storesTold"));
 }
 @Test void aDamagedReturnIsNeverAvailableForIssueBeforeOrAfterInspection(){
  ready();var st=store();var s=svc();UUID item=stock("RQ-1");
  var w=actor(maker,"m22:reserve","m22:issue","m22:return","m22:read");
  UUID mv=returned(w,item,"Q1","B1",2,"RET-Q1");
  var b=st.balances(w,item).getFirst();
  assertEquals(2,b.onHand());assertEquals(0,b.available(),"uninspected return must not be available");
  assertEquals("insufficient_available_stock",code(()->st.moveStock(w,item,
   new OperationsStore.StockMovementRequest("RESERVE","Q1","B1",1,"REQ-Q1",itemVersion(item),UUID.randomUUID()))));
  assertEquals("REVIEW_REQUIRED",s.recordCustody(w,mv,new StockControlService.CustodyRequest("WARD-3","DAMAGED","crushed",UUID.randomUUID())).get("disposition"));
  assertEquals(0,st.balances(w,item).getFirst().available(),"damaged return must not be available");
  assertEquals("insufficient_available_stock",code(()->st.moveStock(w,item,
   new OperationsStore.StockMovementRequest("RESERVE","Q1","B1",2,"REQ-Q1",itemVersion(item),UUID.randomUUID()))));
  assertEquals("unreserved_issue_denied",code(()->st.moveStock(w,item,
   new OperationsStore.StockMovementRequest("ISSUE","Q1","B1",2,"REQ-Q1",itemVersion(item),UUID.randomUUID()))));
 }

 StockControlService.DispositionRequest decide(String outcome){
  return new StockControlService.DispositionRequest(outcome,"DISP-REF-1","synthetic decision after inspection",UUID.randomUUID());
 }
 void inspect(UUID inspector,UUID mv,String condition){
  svc().recordCustody(actor(inspector,"m22:return"),mv,new StockControlService.CustodyRequest("WARD-3",condition,null,UUID.randomUUID()));
 }
 Map<String,Object> bal(UUID item,String lot){
  return admin().queryForMap("SELECT on_hand,reserved,held FROM medicuria_operations.stock_balances WHERE item_id=? AND lot_code=? AND bin_code='B1'",item,lot);
 }
 long rows(String table,String where,Object...args){
  return admin().queryForObject("SELECT count(*) FROM medicuria_operations."+table+" WHERE "+where,Long.class,args);
 }
 @Test void anIndependentDisposalTakesOnlyTheHeldQuantityWithOneLedgerRowAndReplaysExactly(){
  ready();var s=svc();var st=store();UUID item=stock("RQ-2");balance(item,"D1","B1",5,0);
  var w=actor(maker,"m22:reserve","m22:issue","m22:return","m22:adjust","m22:read");var c=actor(checker,"m22:adjust","m22:read");
  UUID mv=returned(w,item,"D1","B1",2,"RET-D1");
  assertTrue(s.returnsNeedingReview(w,50).stream().anyMatch(r->mv.toString().equals(r.get("movementId"))&&r.get("conditionCode")==null
   &&((Number)r.get("heldQuantity")).longValue()==2));
  assertEquals("return_inspection_required",code(()->s.disposeReturn(c,mv,decide("DISPOSE"))));
  inspect(counter,mv,"DAMAGED");
  assertEquals("maker_checker_denied",code(()->s.disposeReturn(w,mv,decide("DISPOSE"))));
  assertEquals("maker_checker_denied",code(()->s.disposeReturn(actor(counter,"m22:adjust"),mv,decide("DISPOSE"))));
  assertEquals("unfit_return_restock_refused",code(()->s.disposeReturn(c,mv,decide("RESTOCK"))));
  assertNotEquals("NO_EXCEPTION",code(()->s.disposeReturn(actor(checker,"m22:return"),mv,decide("DISPOSE"))));
  assertEquals("not_found",code(()->s.disposeReturn(new OperationWorkflow.Actor(checker,cell,UUID.randomUUID(),Set.of("m22:adjust")),mv,decide("DISPOSE"))));
  assertEquals("invalid_return_disposition",code(()->s.disposeReturn(c,mv,decide("HIDE"))));
  // the five good units still move while the two damaged ones are held
  st.moveStock(w,item,new OperationsStore.StockMovementRequest("RESERVE","D1","B1",5,"ISS-D1",itemVersion(item),UUID.randomUUID()));
  st.moveStock(w,item,new OperationsStore.StockMovementRequest("ISSUE","D1","B1",5,"ISS-D1",itemVersion(item),UUID.randomUUID()));
  assertEquals(Map.of("on_hand",2L,"reserved",0L,"held",2L),bal(item,"D1"));
  var req=decide("DISPOSE");
  var done=s.disposeReturn(c,mv,req);
  assertEquals("RETURN_DISPOSED",done.get("disposition"));
  assertEquals(done,s.disposeReturn(c,mv,req));
  assertEquals("idempotency_collision",code(()->s.disposeReturn(c,mv,
   new StockControlService.DispositionRequest("RETURN_TO_SUPPLIER","DISP-REF-1","another decision",req.commandId()))));
  assertEquals("return_already_decided",code(()->s.disposeReturn(c,mv,decide("RETURN_TO_SUPPLIER"))));
  assertEquals(Map.of("on_hand",0L,"reserved",0L,"held",0L),bal(item,"D1"));
  assertEquals(1,rows("stock_movements","item_id=? AND movement='RETURN_DISPOSED' AND quantity=2 AND direction='DECREASE'",item));
  assertEquals(1,rows("audit_events","item_id=? AND action='STOCK_RETURN_DISPOSED' AND actor_id=?",item,checker));
  assertEquals(1,rows("outbox","item_id=? AND event_type='STOCK_RETURN_DISPOSED'",item));
  assertTrue(s.returnsNeedingReview(w,50).stream().noneMatch(r->mv.toString().equals(r.get("movementId"))));
 }
 @Test void onlyAFitReturnInAnUnexpiredLotIsRestockedAndThenBecomesIssuable(){
  ready();var s=svc();var st=store();UUID item=stock("RQ-3");
  var w=actor(maker,"m22:receive","m22:reserve","m22:return","m22:read");var c=actor(checker,"m22:adjust","m22:read");
  for(String bad:List.of("DAMAGED","EXPIRED","RECALLED","OPENED_OR_USED")){
   UUID mv=returned(w,item,"BAD","B1",1,"RET-"+bad);inspect(counter,mv,bad);
   assertEquals("unfit_return_restock_refused",code(()->s.disposeReturn(c,mv,decide("RESTOCK"))),bad);
  }
  assertEquals(Map.of("on_hand",4L,"reserved",0L,"held",4L),bal(item,"BAD"));
  UUID good=returned(w,item,"OK","B1",3,"RET-OK");inspect(counter,good,"SERVICEABLE");
  assertEquals(3L,bal(item,"OK").get("held"),"a recorded condition alone releases nothing");
  assertEquals("RETURN_RESTOCKED",s.disposeReturn(c,good,decide("RESTOCK")).get("disposition"));
  UUID reviewed=returned(w,item,"OK","B1",1,"RET-QR");inspect(counter,reviewed,"QUARANTINE_REVIEW");
  s.disposeReturn(c,reviewed,decide("RESTOCK"));
  assertEquals(Map.of("on_hand",4L,"reserved",0L,"held",0L),bal(item,"OK"));
  assertEquals(4,st.moveStock(w,item,new OperationsStore.StockMovementRequest("RESERVE","OK","B1",4,"REQ-OK",itemVersion(item),UUID.randomUUID())).reserved());
  UUID late=returned(w,item,"OLD","B1",1,"RET-OLD");inspect(counter,late,"SERVICEABLE");
  s.recordLot(w,item,new StockControlService.LotRequest("OLD",LocalDate.now().minusDays(2).toString(),null));
  assertEquals("lot_expired",code(()->s.disposeReturn(c,late,decide("RESTOCK"))));
  assertEquals("RETURN_TO_SUPPLIER",s.disposeReturn(c,late,decide("RETURN_TO_SUPPLIER")).get("disposition"));
  assertEquals(Map.of("on_hand",0L,"reserved",0L,"held",0L),bal(item,"OLD"));
 }
 @Test void transfersAdjustmentsAndReportsLeaveQuarantinedReturnsAlone(){
  ready();var s=svc();UUID item=stock("RQ-4");balance(item,"T1","B1",3,0);
  var w=actor(maker,"m22:return","m22:transfer","m22:count","m22:reorder","m22:read");
  returned(w,item,"T1","B1",2,"RET-T1");
  assertEquals("insufficient_available_stock",code(()->s.transfer(w,item,
   new StockControlService.TransferRequest("T1","B1","B2",4,"XF-T1",UUID.randomUUID()))));
  assertEquals("adjustment_would_breach_quarantine",code(()->s.requestAdjustment(w,item,adj("T1","B1","DECREASE",4,"LOST"))),"refused when asked for, not days later");
  s.setReorderLevel(w,item,new StockControlService.ReorderRequest(1,1,null,null));
  var row=s.reorderReport(w,100).stream().filter(r->item.toString().equals(r.get("itemId"))).findFirst().orElseThrow();
  assertEquals(3L,((Number)row.get("usableAvailable")).longValue());
  s.transfer(w,item,new StockControlService.TransferRequest("T1","B1","B2",3,"XF-T2",UUID.randomUUID()));
  assertEquals(Map.of("on_hand",2L,"reserved",0L,"held",2L),bal(item,"T1"));
 }
 @Test void theDatabaseRefusesToReleaseOrSkipQuarantineWithoutTheService(){
  ready();UUID item=stock("RQ-5");var w=actor(maker,"m22:return","m22:read");
  UUID mv=returned(w,item,"G1","B1",2,"RET-G1");inspect(counter,mv,"DAMAGED");
  DataSource ds=runtimeDs();var jt=new JdbcTemplate(ds);
  var st=new OperationsStore(jt,JsonMapper.builder().build(),new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
  java.util.function.BiConsumer<String,Runnable> refused=(why,op)->{
   var ex=assertThrows(Exception.class,()->st.scoped(actor(checker),()->{op.run();return 1;}),why);
   assertTrue(String.valueOf(ex.getMessage()).contains(why)||String.valueOf(ex.getCause()).contains(why),why+" <- "+ex);
  };
  refused.accept("stock_balances_unreserved_covers_held",()->jt.update("UPDATE medicuria_operations.stock_balances SET reserved=1 WHERE item_id=?",item));
  refused.accept("m22_held_quantity_mismatch",()->jt.update("UPDATE medicuria_operations.stock_balances SET held=0 WHERE item_id=?",item));
  String ins="INSERT INTO medicuria_operations.stock_movements (movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,quantity,actor_id,command_id,reference_code) "+
   "VALUES(?,?,?,?,'G1','B1',?,2,?,?,'RAW')";
  refused.accept("m22_return_must_be_quarantined",()->jt.update(ins,UUID.randomUUID(),cell,facility,item,"RETURN",checker,UUID.randomUUID()));
  String upd="UPDATE medicuria_operations.stock_return_holds SET state=?,disposition_movement_id=?,reference_code='RAW',narrative='raw sql bypass',"+
   "decided_by=?,command_id=?,request_hash=repeat('a',64),decided_at=clock_timestamp() WHERE movement_id=?";
  refused.accept("m22_unfit_return_restock_refused",()->{UUID d=UUID.randomUUID();
   jt.update(ins,d,cell,facility,item,"RETURN_RESTOCKED",checker,UUID.randomUUID());jt.update(upd,"RETURN_RESTOCKED",d,checker,UUID.randomUUID(),mv);});
  refused.accept("m22_return_maker_checker",()->{UUID d=UUID.randomUUID();
   jt.update(ins,d,cell,facility,item,"RETURN_DISPOSED",counter,UUID.randomUUID());jt.update(upd,"RETURN_DISPOSED",d,counter,UUID.randomUUID(),mv);});
  refused.accept("permission denied",()->jt.update("DELETE FROM medicuria_operations.stock_return_holds WHERE movement_id=?",mv));
  refused.accept("permission denied",()->jt.update("UPDATE medicuria_operations.stock_return_holds SET quantity=1 WHERE movement_id=?",mv));
  assertEquals(0,jt.queryForObject("SELECT count(*) FROM medicuria_operations.stock_return_holds",Long.class),"unscoped runtime session sees no hold");
  assertEquals(Map.of("on_hand",2L,"reserved",0L,"held",2L),bal(item,"G1"));
 }
 @Test void twoConcurrentDecisionsForOneReturnRecordExactlyOne()throws Exception{
  ready();UUID item=stock("RQ-6");UUID mv=returned(actor(maker,"m22:return"),item,"R1","B1",2,"RET-R1");inspect(counter,mv,"SERVICEABLE");
  var pool=Executors.newFixedThreadPool(4);var go=new CountDownLatch(1);var results=new ArrayList<Future<String>>();
  try{
   for(int i=0;i<4;i++){String outcome=i%2==0?"RESTOCK":"DISPOSE";var one=svc();
    results.add(pool.submit(()->{go.await();return code(()->one.disposeReturn(actor(checker,"m22:adjust"),mv,decide(outcome)));}));}
   go.countDown();
   var got=new ArrayList<String>();for(var f:results)got.add(f.get(60,TimeUnit.SECONDS));
   assertEquals(1,Collections.frequency(got,"NO_EXCEPTION"),got.toString());
   assertEquals(3,Collections.frequency(got,"return_already_decided"),got.toString());
  }finally{pool.shutdownNow();}
  assertEquals(1,rows("stock_movements","item_id=? AND movement IN('RETURN_RESTOCKED','RETURN_DISPOSED')",item));
  assertEquals(0L,bal(item,"R1").get("held"));
 }

 /** Setting M22 stock_check_needs_second_person (V1723): one person returns, inspects and decides only where the hospital chose so. */
 @Test void onePersonDecidesTheirOwnReturnOnlyByTheHospitalsChoice(){
  ready();var s=svc();UUID item=stock("RQ-ONE");balance(item,"O1","B1",5,0);
  var w=actor(maker,"m22:reserve","m22:issue","m22:return","m22:adjust","m22:read");
  UUID mv=returned(w,item,"O1","B1",2,"RET-O1");inspect(maker,mv,"SERVICEABLE");var req=decide("RESTOCK");
  assertEquals("maker_checker_denied",code(()->s.disposeReturn(w,mv,req)));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','stock_check_needs_second_person','0'::jsonb,?)",cell,facility,checker);
  s.disposeReturn(w,mv,req);
  assertEquals(Map.of("on_hand",7L,"reserved",0L,"held",0L),bal(item,"O1"));
  assertEquals(1L,rows("audit_events","cell_id=? AND action='STOCK_RETURN_DECIDED_WITHOUT_SECOND_PERSON' AND actor_id=?",cell,maker));
 }
 /**
  * Who may decide is the hospital's pick of jobs (M22 stock_decision_approvers), no longer the one right m22:adjust. Shipped: the head of
  * the stores and the finance manager. A job that is not picked is refused, a picked one decides, and nobody decides their own request.
  */
 @Test void aPickedJobDecidesAnAdjustmentOneNotPickedIsRefusedAndNobodyDecidesTheirOwn(){
  ready();var s=svc();UUID item=stock("PICK-1");balance(item,"P1","B1",10,0);
  var asker=actor(maker,"m22:count","m22:read");
  // The head of the stores holds no m22:adjust; the job is told by m22:approve with m22:receive.
  var head=actor(checker,"m22:read","m22:count","m22:approve","m22:receive");
  var finance=actor(UUID.randomUUID(),"m22:read","m22:adjust");
  var director=actor(counter,"m22:read","m22:disposal_approve");
  var keeper=actor(UUID.randomUUID(),"m22:read","m22:count","m22:receive");
  UUID first=UUID.fromString((String)s.requestAdjustment(asker,item,adj("P1","B1","DECREASE",1,"DAMAGED")).get("adjustmentId"));
  assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->s.decideAdjustment(keeper,first,true)).getMessage());
  assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->s.decideAdjustment(director,first,true)).getMessage());
  assertEquals(10L,onHand(item,"P1","B1"));
  s.decideAdjustment(head,first,true);
  assertEquals(9L,onHand(item,"P1","B1"));
  // Nobody decides their own request, picked or not.
  UUID own=UUID.fromString((String)s.requestAdjustment(head,item,adj("P1","B1","DECREASE",1,"DAMAGED")).get("adjustmentId"));
  assertEquals("maker_checker_denied",assertThrows(WorkflowViolation.class,()->s.decideAdjustment(head,own,true)).getMessage());
  s.decideAdjustment(finance,own,false);
  assertEquals(9L,onHand(item,"P1","B1"));
  // The hospital picks the director alone: the two others are refused from then on, the director decides.
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','stock_decision_approvers',?::jsonb,?)",
   cell,facility,"\"HOSPITAL_DIRECTOR\"",maker);
  UUID second=UUID.fromString((String)s.requestAdjustment(asker,item,adj("P1","B1","DECREASE",2,"DAMAGED")).get("adjustmentId"));
  assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->s.decideAdjustment(head,second,true)).getMessage());
  assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->s.decideAdjustment(finance,second,true)).getMessage());
  s.decideAdjustment(director,second,true);
  assertEquals(7L,onHand(item,"P1","B1"));
  // A pick the service cannot read (a job that does not exist) falls back to the shipped one; it never opens the step to everybody.
  admin().update("UPDATE medicuria_operations.facility_settings SET value=?::jsonb,version=version+1 WHERE cell_id=? AND facility_id=? AND setting_key='stock_decision_approvers'","\"EVERYBODY\"",cell,facility);
  UUID third=UUID.fromString((String)s.requestAdjustment(asker,item,adj("P1","B1","DECREASE",1,"DAMAGED")).get("adjustmentId"));
  assertEquals("capability_denied",assertThrows(WorkflowViolation.class,()->s.decideAdjustment(keeper,third,true)).getMessage());
  s.decideAdjustment(head,third,false);
 }
}
