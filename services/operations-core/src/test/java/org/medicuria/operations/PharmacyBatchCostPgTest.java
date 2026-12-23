package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Pharmacy batch cost and margin (V730, M21 published read ProcurementBatchCosts, M19 PharmacyBatchCostService) against real PostgreSQL as the restricted runtime role.
 * A goods receipt line records the batch it delivered and snapshots its unit cost; the read joins the ACTIVE M19 tariff for margin.
 * Helpers copied from ProcurementPgTest. Synthetic fixtures only.
 */
final class PharmacyBatchCostPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 private final UUID officer=UUID.randomUUID(),approver=UUID.randomUUID(),clerk=UUID.randomUUID(),
  outsider=UUID.randomUUID();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private DataSource runtime(){return new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private final DataSource ds=runtime();
 private OperationsStore store(){
  return new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),
   new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
 }
 private ProcurementService procurement(OperationsStore s){return new ProcurementService(s,new JdbcTemplate(ds));}
 private OperationWorkflow.Actor actor(UUID id,String...perms){return new OperationWorkflow.Actor(id,cell,facility,Set.of(perms));}
 private OperationWorkflow.Actor officer(){return actor(officer,"m21:create","m21:submit","m21:order","m21:receive","m21:close","m21:read");}
 private OperationWorkflow.Actor approver(){return actor(approver,"m21:qualify","m21:approve","m21:match","m21:read");}
 private OperationWorkflow.Actor clerk(){return actor(clerk,"m21:order","m21:match","m21:read");}
 private static Map<String,Object> data(Object...kv){
  Map<String,Object> m=new LinkedHashMap<>();
  for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);
  return m;
 }
 private OperationWorkflow.Item create(OperationsStore s,String type,OperationWorkflow.Actor a,Map<String,Object> f){
  return s.create(a,"M21",new OperationsApi.NewItem(type,f,UUID.randomUUID()));
 }
 private OperationWorkflow.Item next(OperationsStore s,OperationWorkflow.Item i,String action,
                                     OperationWorkflow.Actor a,Map<String,Object> f){
  return s.transition(a,"M21",i.id(),new OperationsApi.TransitionItem(action,i.version(),f,UUID.randomUUID()));
 }
 private void evidence(UUID item,String action,long version,String kind,String ref){
  admin().update("INSERT INTO medicuria_operations.external_evidence "+
   "(evidence_id,cell_id,facility_id,item_id,for_action,expected_version,evidence_kind,external_ref,issuer_ref,"+
   "approver_id,valid_from,valid_until,digest_sha256) VALUES(?,?,?,?,?,?,?,?,?,?,"+
   "clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',repeat('c',64))",
   UUID.randomUUID(),cell,facility,item,action,version,kind,ref,"external-protocol-synthetic",approver);
 }
 private void budget(String centre,long limit){
  admin().update("INSERT INTO medicuria_operations.procurement_budgets (cell_id,facility_id,cost_centre,currency,limit_minor) "+
   "VALUES(?,?,?,?,?)",cell,facility,centre,"XAF",limit);
 }
 private OperationWorkflow.Item supplier(OperationsStore s){
  String q="QUAL-"+UUID.randomUUID().toString().substring(0,8);
  var sup=create(s,"SUPPLIER",officer(),data("title","Synthetic supplier","registrationRef","RC-1","taxRef","NIU-1","qualificationRef",q));
  evidence(sup.id(),"QUALIFY",1,"supplier_qualified",q);
  return next(s,sup,"QUALIFY",approver(),Map.of());
 }
 private OperationWorkflow.Item requisition(OperationsStore s,OperationWorkflow.Item supplier,String centre,long amount){
  return create(s,"REQUISITION",officer(),data("title","Synthetic non-clinical purchase","supplierRef",supplier.id().toString(),
   "amountMinor",amount,"currency","XAF","costCentre",centre));
 }
 private void lines(ProcurementService p,UUID id,int...qtyPrice){
  List<ProcurementService.LineInput> in=new ArrayList<>();
  for(int i=0;i<qtyPrice.length;i+=2)in.add(new ProcurementService.LineInput(i/2+1,"Item "+(i/2+1),qtyPrice[i],qtyPrice[i+1]));
  p.recordLines(officer(),id,new ProcurementService.LinesRequest(in,UUID.randomUUID()));
 }
 private static void denied(String code,Runnable r){
  var e=assertThrows(WorkflowViolation.class,r::run);
  assertEquals(code,e.getMessage());
 }
 private OperationWorkflow.Item orderedPo(OperationsStore s,ProcurementService p,String centre,long budget,int...qp){
  budget(centre,budget);
  var sup=supplier(s);
  long total=0;for(int i=0;i<qp.length;i+=2)total+=(long)qp[i]*qp[i+1];
  var r=requisition(s,sup,centre,total);
  lines(p,r.id(),qp);
  r=next(s,r,"SUBMIT",officer(),Map.of());
  r=next(s,r,"APPROVE",approver(),Map.of());
  return next(s,r,"ORDER",officer(),Map.of("purchaseRef","PO-"+UUID.randomUUID().toString().substring(0,8)));
 }

 private org.medicuria.operations.billing.PharmacyBatchCostService cost(OperationsStore s){
  return new org.medicuria.operations.billing.PharmacyBatchCostService(new org.medicuria.operations.billing.BillingCore(new JdbcTemplate(ds),JsonMapper.builder().build(),new DataSourceTransactionManager(ds),"medicuria_operations_runtime"));
 }
 private void tariff(String product,long priceMinor){
  UUID maker=UUID.randomUUID(),checker=UUID.randomUUID();JdbcTemplate a=admin();
  a.update("INSERT INTO medicuria_operations.m19_currencies(cell_id,facility_id,code,minor_digits,status,created_by,approved_by,approved_at) VALUES (?,?,'XAF',0,'ACTIVE',?,?,clock_timestamp()) ON CONFLICT DO NOTHING",cell,facility,maker,checker);
  a.update("INSERT INTO medicuria_operations.m19_ledger_accounts(cell_id,facility_id,code,name,account_type,normal_side,status,created_by,approved_by,approved_at) VALUES (?,?,'REV-PH','Pharmacy revenue','REVENUE','CREDIT','ACTIVE',?,?,clock_timestamp()) ON CONFLICT DO NOTHING",cell,facility,maker,checker);
  a.update("INSERT INTO medicuria_operations.m19_charge_codes(cell_id,facility_id,code,description,currency,revenue_account_code,status,created_by,approved_by,approved_at) VALUES (?,?,'PH-'||?,'Synthetic medicine','XAF','REV-PH','ACTIVE',?,?,clock_timestamp())",cell,facility,product,maker,checker);
  a.update("INSERT INTO medicuria_operations.m19_tariff_prices(cell_id,facility_id,price_id,charge_code,currency,unit_price_minor,effective_from,basis_ref,status,created_by,approved_by,approved_at) VALUES (?,?,?,'PH-'||?,'XAF',?,clock_timestamp()-interval '1 day','SYN-TARIFF','ACTIVE',?,?,clock_timestamp())",cell,facility,UUID.randomUUID(),product,priceMinor,maker,checker);
  a.update("INSERT INTO medicuria_operations.m19_service_tariffs(cell_id,facility_id,mapping_id,source_kind,source_code,charge_code,status,created_by,approved_by,approved_at) VALUES (?,?,?,'DISPENSE',?,'PH-'||?,'ACTIVE',?,?,clock_timestamp())",cell,facility,UUID.randomUUID(),product,product,maker,checker);
 }

 @Test void receiptRecordsTheBatchAndItsCostAndTheTariffGivesTheMargin(){
  ready();var s=store();var p=procurement(s);
  budget("cc-ph-"+cell.toString().substring(0,8),10_000_000);
  var sup=supplier(s);
  var r=requisition(s,sup,"cc-ph-"+cell.toString().substring(0,8),10*150);
  p.recordLines(officer(),r.id(),new ProcurementService.LinesRequest(List.of(new ProcurementService.LineInput(1,"Amoxicillin 500mg SYNAMX500",10,150)),UUID.randomUUID()));
  r=next(s,r,"SUBMIT",officer(),Map.of());r=next(s,r,"APPROVE",approver(),Map.of());
  var po=next(s,r,"ORDER",officer(),Map.of("purchaseRef","PO-"+UUID.randomUUID().toString().substring(0,8)));
  String lot="SYNLOT-"+UUID.randomUUID().toString().substring(0,6);
  p.recordReceipt(officer(),po.id(),new ProcurementService.ReceiptRequest("GRN-"+UUID.randomUUID().toString().substring(0,8),
   List.of(new ProcurementService.ReceiptLineInput(1,10,10,"GOOD",null,lot,null,null,null,null,null,null,null,null,null,null,null,null)),UUID.randomUUID()));
  assertEquals(150L,admin().queryForObject("SELECT unit_cost_minor FROM medicuria_operations.procurement_receipt_lines WHERE cell_id=? AND lot_code=?",Long.class,cell,lot),
   "the receipt line snapshots the unit cost of the batch it delivered");
  var reader=actor(UUID.randomUUID(),"m19:read");
  Map<String,Object> noTariff=cost(s).read(reader,lot.toLowerCase(),"SYNAMX500");
  assertEquals(true,noTariff.get("received"));assertEquals(10L,noTariff.get("quantityAccepted"));assertEquals(150L,noTariff.get("unitCostMinor"));assertNull(noTariff.get("marginMinor"));
  tariff("SYNAMX500",250);
  Map<String,Object> priced=cost(s).read(reader,lot,"SYNAMX500");
  assertEquals(250L,priced.get("tariffPriceMinor"));assertEquals(100L,priced.get("marginMinor"));
  assertEquals(0,new java.math.BigDecimal("40.0").compareTo((java.math.BigDecimal)priced.get("marginPercent")));
  assertEquals(false,cost(s).read(reader,"NO-SUCH-LOT",null).get("received"));
  denied("capability_denied",()->cost(s).read(actor(UUID.randomUUID(),"m25:read"),lot,null));
  var bad=assertThrows(RuntimeException.class,()->cost(s).read(reader,"bad;lot",null));
  assertEquals("invalid_batch",bad.getMessage());
  var otherFacility=new OperationWorkflow.Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of("m19:read"));
  assertEquals(false,cost(s).read(otherFacility,lot,"SYNAMX500").get("received"),"another facility never sees the cost");
 }
}
