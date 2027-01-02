package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.Connection;
import java.sql.DriverManager;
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
 * M21 procurement against real PostgreSQL 18.6 as the restricted NOBYPASSRLS runtime role:
 * lines, budget commitment, goods receipt, invoice, exact three-way match, segregation,
 * append-only evidence, tenant isolation and printable data models. Synthetic fixtures only.
 */
final class ProcurementPgTest {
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

 @Test void linesRequireRequesterDraftAndMustReconcileToAmountAtSubmit(){
  ready();var s=store();var p=procurement(s);
  var sup=supplier(s);
  var r=requisition(s,sup,"cc-"+UUID.randomUUID(),1000);
  denied("order_lines_required",()->next(s,r,"SUBMIT",officer(),Map.of()));
  // someone else (even with the same permissions) cannot edit another requester's lines
  var other=actor(clerk,"m21:create","m21:read");
  denied("requester_only",()->p.recordLines(other,r.id(),new ProcurementService.LinesRequest(
   List.of(new ProcurementService.LineInput(1,"x",1,1000)),UUID.randomUUID())));
  denied("invalid_lines",()->p.recordLines(officer(),r.id(),new ProcurementService.LinesRequest(
   List.of(new ProcurementService.LineInput(1,"x",0,1000)),UUID.randomUUID())));
  lines(p,r.id(),2,300);
  lines(p,r.id(),2,300); // identical replay is idempotent
  assertEquals(1,p.read(officer(),r.id()).get("lines") instanceof List<?> l?l.size():-1);
  denied("line_conflict",()->p.recordLines(officer(),r.id(),new ProcurementService.LinesRequest(
   List.of(new ProcurementService.LineInput(1,"Item 1",3,300)),UUID.randomUUID())));
  denied("requisition_total_mismatch",()->next(s,r,"SUBMIT",officer(),Map.of()));
  p.recordLines(officer(),r.id(),new ProcurementService.LinesRequest(
   List.of(new ProcurementService.LineInput(2,"Item 2",1,400)),UUID.randomUUID()));
  var submitted=next(s,r,"SUBMIT",officer(),Map.of());
  assertEquals("SUBMITTED",submitted.status());
  denied("lines_frozen",()->p.recordLines(officer(),r.id(),new ProcurementService.LinesRequest(
   List.of(new ProcurementService.LineInput(3,"late",1,1)),UUID.randomUUID())));
  // requester cannot approve own purchase
  denied("maker_checker_denied",()->next(s,submitted,"APPROVE",actor(officer,"m21:approve"),Map.of()));
 }

 /** As installed, a department without a budget can order: nothing is committed anywhere, and a budget made later is respected. */
 @Test void anOrderWithoutABudgetGoesOutUntilTheHospitalAsksForBudgets(){
  ready();var s=store();var p=procurement(s);
  String centre="cc-"+UUID.randomUUID();var sup=supplier(s);
  var r=requisition(s,sup,centre,600);lines(p,r.id(),3,200);
  r=next(s,r,"SUBMIT",officer(),Map.of());r=next(s,r,"APPROVE",approver(),Map.of());
  assertEquals("ORDERED",next(s,r,"ORDER",officer(),Map.of("purchaseRef","PO-"+UUID.randomUUID().toString().substring(0,8))).status());
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.procurement_budget_commitments WHERE item_id=?",Long.class,r.id()));
 }

 @Test void budgetIsCommittedAtomicallyFailsClosedWhenMissingOrExceededAndRuntimeCannotReleaseIt(){
  ready();var s=store();var p=procurement(s);
  String centre="cc-"+UUID.randomUUID();
  var sup=supplier(s);
  var r=requisition(s,sup,centre,600);
  lines(p,r.id(),3,200);
  r=next(s,r,"SUBMIT",officer(),Map.of());
  var approved=next(s,r,"APPROVE",approver(),Map.of());
  var noBudget=approved;
  // This hospital keeps budgets (off as installed).
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M21','order_needs_budget','1'::jsonb,?)",cell,facility,officer().actor());
  denied("budget_not_provisioned",()->next(s,noBudget,"ORDER",officer(),Map.of("purchaseRef","PO-"+UUID.randomUUID().toString().substring(0,8))));
  budget(centre,1000);
  var ordered=next(s,approved,"ORDER",officer(),Map.of("purchaseRef","PO-"+UUID.randomUUID().toString().substring(0,8)));
  assertEquals("ORDERED",ordered.status());
  assertEquals(600L,admin().queryForObject("SELECT committed_minor FROM medicuria_operations.procurement_budgets WHERE cell_id=? AND cost_centre=?",Long.class,cell,centre));
  // a second requisition of 500 exceeds the remaining 400; nothing is committed and the order is not created
  var r2=requisition(s,sup,centre,500);
  lines(p,r2.id(),5,100);
  r2=next(s,r2,"SUBMIT",officer(),Map.of());
  var ap2=next(s,r2,"APPROVE",approver(),Map.of());
  denied("budget_exceeded",()->next(s,ap2,"ORDER",officer(),Map.of("purchaseRef","PO-"+UUID.randomUUID().toString().substring(0,8))));
  assertEquals(600L,admin().queryForObject("SELECT committed_minor FROM medicuria_operations.procurement_budgets WHERE cell_id=? AND cost_centre=?",Long.class,cell,centre));
  assertEquals("APPROVED",s.one(officer(),"M21",ap2.id()).status());
  // restricted runtime role: cannot provision budgets, change limits or release committed amounts
  try(Connection c=DriverManager.getConnection(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
      System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"))){
   c.setAutoCommit(false);
   try(var st=c.createStatement()){
    st.execute("SELECT set_config('medicuria.cell','"+cell+"',true)");
    st.execute("SELECT set_config('medicuria.facility','"+facility+"',true)");
    // V521 (stock office) lets the runtime open a new budget line through ProcurementOfficeService; it still cannot
    // raise an existing limit or release committed amounts (checked below).
    st.execute("SELECT 1");
   }
   c.rollback();
   try(var st=c.createStatement()){
    st.execute("SELECT set_config('medicuria.cell','"+cell+"',true)");
    st.execute("SELECT set_config('medicuria.facility','"+facility+"',true)");
    assertThrows(java.sql.SQLException.class,()->st.execute("UPDATE medicuria_operations.procurement_budgets SET limit_minor=limit_minor+1000000"));
   }
   c.rollback();
   try(var st=c.createStatement()){
    st.execute("SELECT set_config('medicuria.cell','"+cell+"',true)");
    st.execute("SELECT set_config('medicuria.facility','"+facility+"',true)");
    assertThrows(java.sql.SQLException.class,()->st.execute("UPDATE medicuria_operations.procurement_budgets SET committed_minor=0"));
   }
   c.rollback();
  }catch(java.sql.SQLException e){fail(e);}
 }

 @Test void whoeverReceivesConfirmsTheDeliveryUnlessTheRecordsOfficeDoes(){
  ready();var s=store();var p=procurement(s);
  var po=orderedPo(s,p,"cc-"+UUID.randomUUID(),10_000_000,10,1000);
  String grn="GRN-P-"+po.id().toString().substring(0,6);
  denied("goods_receipt_not_recorded",()->next(s,po,"RECEIVE",officer(),Map.of("receiptRef",grn)));
  p.recordReceipt(officer(),po.id(),new ProcurementService.ReceiptRequest(grn,List.of(new ProcurementService.ReceiptLineInput(1,10,10,"GOOD")),UUID.randomUUID()));
  var received=next(s,po,"RECEIVE",officer(),Map.of("receiptRef",grn));
  assertEquals("RECEIVED",received.status());
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M21','delivery_proof_by_records_office','1'::jsonb,?)",cell,facility,approver);
  String inv="INV-P-"+po.id().toString().substring(0,6);
  p.recordInvoice(clerk(),received.id(),new ProcurementService.InvoiceRequest(inv,10000,"XAF",UUID.randomUUID()));
  denied("trusted_evidence_required",()->next(s,received,"MATCH",approver(),Map.of("invoiceRef",inv)));
  evidence(received.id(),"MATCH",received.version(),"invoice_matched",inv);
  assertEquals("MATCHED",next(s,received,"MATCH",approver(),Map.of("invoiceRef",inv)).status());
 }

 @Test void goodsReceiptBlocksOverReceiptIsIdempotentAndGatesReceive(){
  ready();var s=store();var p=procurement(s);
  var po=orderedPo(s,p,"cc-"+UUID.randomUUID(),10_000_000,10,1000);
  var order=po;
  evidence(order.id(),"RECEIVE",4,"purchase_receipt","GRN-NOTRECORDED");
  denied("goods_receipt_not_recorded",()->next(s,order,"RECEIVE",officer(),Map.of("receiptRef","GRN-NOTRECORDED")));
  denied("over_receipt",()->p.recordReceipt(officer(),order.id(),new ProcurementService.ReceiptRequest("GRN-OVER-"+order.id().toString().substring(0,6),
   List.of(new ProcurementService.ReceiptLineInput(1,11,11,"GOOD")),UUID.randomUUID())));
  denied("receipt_line_unknown",()->p.recordReceipt(officer(),order.id(),new ProcurementService.ReceiptRequest("GRN-UNK-"+order.id().toString().substring(0,6),
   List.of(new ProcurementService.ReceiptLineInput(9,1,1,"GOOD")),UUID.randomUUID())));
  denied("invalid_receipt",()->p.recordReceipt(officer(),order.id(),new ProcurementService.ReceiptRequest("GRN-BAD",
   List.of(new ProcurementService.ReceiptLineInput(1,5,5,"DAMAGED")),UUID.randomUUID())));
  String ref="GRN-A-"+order.id().toString().substring(0,6);
  var req=new ProcurementService.ReceiptRequest(ref,List.of(new ProcurementService.ReceiptLineInput(1,6,4,"DAMAGED")),UUID.randomUUID());
  var first=p.recordReceipt(officer(),order.id(),req);
  assertEquals("4000",first.get("acceptedMinor"));
  assertEquals(first.get("acceptedMinor"),p.recordReceipt(officer(),order.id(),req).get("acceptedMinor"));
  assertEquals(1L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.procurement_receipts WHERE item_id=?",Long.class,order.id()));
  denied("receipt_ref_conflict",()->p.recordReceipt(officer(),order.id(),new ProcurementService.ReceiptRequest(ref,
   List.of(new ProcurementService.ReceiptLineInput(1,6,6,"GOOD")),UUID.randomUUID())));
  // 10 ordered, 4 accepted: the 2 refused pieces may be replaced (V1953), so 6 may still arrive and a 7th is more than was ordered
  denied("over_receipt",()->p.recordReceipt(officer(),order.id(),new ProcurementService.ReceiptRequest(ref+"-2",
   List.of(new ProcurementService.ReceiptLineInput(1,7,7,"GOOD")),UUID.randomUUID())));
  // another facility sees nothing (RLS) and cannot record
  var foreign=new OperationWorkflow.Actor(officer,cell,UUID.randomUUID(),Set.of("m21:receive","m21:read"));
  denied("not_found",()->p.read(foreign,order.id()));
  denied("not_found",()->p.recordReceipt(foreign,order.id(),req));
  denied("capability_denied",()->p.recordReceipt(actor(clerk,"m21:read"),order.id(),req));
  // receive transition now allowed with the recorded GRN
  evidence(order.id(),"RECEIVE",4,"purchase_receipt",ref);
  var received=next(s,order,"RECEIVE",officer(),Map.of("receiptRef",ref));
  assertEquals("RECEIVED",received.status());
  // The 2 refused pieces may come again after the closing, and only they (setting replacement_of_rejected_goods_allowed, 1 as shipped).
  denied("over_receipt",()->p.recordReceipt(officer(),order.id(),new ProcurementService.ReceiptRequest(ref+"-3",
   List.of(new ProcurementService.ReceiptLineInput(1,3,3,"GOOD")),UUID.randomUUID())));
  setting("replacement_of_rejected_goods_allowed",0);
  denied("order_not_open_for_receipt",()->p.recordReceipt(officer(),order.id(),new ProcurementService.ReceiptRequest(ref+"-3",
   List.of(new ProcurementService.ReceiptLineInput(1,1,1,"GOOD")),UUID.randomUUID())));
  setting("replacement_of_rejected_goods_allowed",1);
  p.recordReceipt(officer(),order.id(),new ProcurementService.ReceiptRequest(ref+"-3",List.of(new ProcurementService.ReceiptLineInput(1,1,1,"GOOD")),UUID.randomUUID()));
  // A replacement that is refused in its turn may be replaced; each refused piece is replaced once.
  p.recordReceipt(officer(),order.id(),new ProcurementService.ReceiptRequest(ref+"-4",List.of(new ProcurementService.ReceiptLineInput(1,1,0,"REJECTED")),UUID.randomUUID()));
  p.recordReceipt(officer(),order.id(),new ProcurementService.ReceiptRequest(ref+"-5",List.of(new ProcurementService.ReceiptLineInput(1,1,1,"GOOD")),UUID.randomUUID()));
  denied("order_not_open_for_receipt",()->p.recordReceipt(officer(),order.id(),new ProcurementService.ReceiptRequest(ref+"-6",
   List.of(new ProcurementService.ReceiptLineInput(1,1,1,"GOOD")),UUID.randomUUID())));
  // The database says the same to whoever writes straight to the table.
  UUID direct=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.procurement_receipts(receipt_id,cell_id,facility_id,item_id,receipt_ref,payload_digest,received_by) VALUES(?,?,?,?,?,repeat('a',64),?)",
   direct,cell,facility,order.id(),ref+"-7",officer);
  assertThrows(RuntimeException.class,()->admin().update("INSERT INTO medicuria_operations.procurement_receipt_lines(receipt_id,cell_id,facility_id,item_id,line_no,quantity_received,quantity_accepted,condition_code) "+
   "VALUES(?,?,?,?,1,1,1,'GOOD')",direct,cell,facility,order.id()));
 }
 private void setting(String key,int value){
  if(admin().update("UPDATE medicuria_operations.facility_settings SET value=to_jsonb(?::int),version=version+1 WHERE cell_id=? AND facility_id=? AND module_id='M21' AND setting_key=?",value,cell,facility,key)==0)admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M21',?,to_jsonb(?::int),?)",cell,facility,key,value,approver);
 }

 /** The receiver does not say in which unit he counted: a line ordered in boxes is counted in boxes and becomes pieces, a line in pieces stays pieces. */
 @Test void aLineOrderedInPacksIsReceivedInIssueUnitsWhenTheReceiverDoesNotSay(){
  ready();var s=store();var p=procurement(s);UUID item=UUID.randomUUID();String centre="cc-"+UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,'{\"title\":\"synthetic gauze\",\"sku\":\"PACK-1\",\"unit\":\"piece\",\"stockClass\":\"GENERAL_SUPPLIES\"}'::jsonb)",item,cell,facility,clerk,clerk);
  admin().update("INSERT INTO medicuria_operations.stock_item_profiles(cell_id,facility_id,item_id,purchase_unit,issue_unit,pack_factor,updated_by) VALUES(?,?,?,'box','piece',100,?)",cell,facility,item,clerk);
  budget(centre,1_000_000);
  var r=requisition(s,supplier(s),centre,10_050);
  p.recordLines(officer(),r.id(),new ProcurementService.LinesRequest(List.of(new ProcurementService.LineInput(1,null,2,5000,null,item,"box"),
   new ProcurementService.LineInput(2,null,1,50,null,item,null)),UUID.randomUUID()));
  r=next(s,r,"SUBMIT",officer(),Map.of());r=next(s,r,"APPROVE",approver(),Map.of());
  var po=next(s,r,"ORDER",officer(),Map.of("purchaseRef","PO-"+UUID.randomUUID().toString().substring(0,8)));
  p.recordReceipt(actor(outsider,"m21:receive","m21:read"),po.id(),new ProcurementService.ReceiptRequest("GRN-"+po.id().toString().substring(0,8),List.of(
   new ProcurementService.ReceiptLineInput(1,2,2,"GOOD",null,"PK1","B1",null,null,null,null,null,null,null,null,null,null,null),
   new ProcurementService.ReceiptLineInput(2,1,1,"GOOD",null,"PK2","B1",null,null,null,null,null,null,null,null,null,null,null)),UUID.randomUUID()));
  String onHand="SELECT on_hand FROM medicuria_operations.stock_balances WHERE item_id=? AND lot_code=?";
  assertEquals(200L,admin().queryForObject(onHand,Long.class,item,"PK1"));assertEquals(1L,admin().queryForObject(onHand,Long.class,item,"PK2"));
 }

 /** As installed, delivered goods wait for the inspection of a second person. A release puts them into use, a refusal takes them out again. */
 @Test void deliveredGoodsWaitForInspectionAndASecondPersonReleasesOrRefusesThem(){
  ready();var s=store();var p=procurement(s);var office=new StockOfficeService(s,new JdbcTemplate(ds));
  UUID item=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,'{\"title\":\"synthetic gauze\",\"sku\":\"HOLD-1\",\"stockClass\":\"GENERAL_SUPPLIES\"}'::jsonb)",item,cell,facility,clerk,clerk);
  var po=orderedPo(s,p,"cc-"+UUID.randomUUID(),10_000_000,10,1000);
  var keeper=actor(outsider,"m21:receive","m21:read","m22:read","m22:adjust");var inspector=actor(approver,"m22:read","m22:adjust");
  String balance="SELECT on_hand||'/'||held FROM medicuria_operations.stock_balances WHERE item_id=? AND lot_code=?";
  for(String lot:List.of("HL1","HL2")){
   boolean release=lot.equals("HL1");
   var receipt=new ProcurementService.ReceiptRequest("GRN-"+lot+"-"+po.id().toString().substring(0,6),
    List.of(new ProcurementService.ReceiptLineInput(1,5,5,"GOOD",item,lot,"B1",null,null,null,true,true,true,true,null,null,null,null)),UUID.randomUUID());
   p.recordReceipt(keeper,po.id(),receipt);
   p.recordReceipt(keeper,po.id(),receipt); // the first answer was lost: nothing is received twice
   assertEquals("5/5",admin().queryForObject(balance,String.class,item,lot),"on hand, none of it usable yet");
   UUID hold=admin().queryForObject("SELECT hold_id FROM medicuria_operations.stock_intake_holds WHERE stock_item_id=? AND lot_code=?",UUID.class,item,lot);
   var decision=new StockOfficeService.IntakeDecisionRequest("checked",UUID.randomUUID());
   denied("maker_checker_denied",()->office.decideIntake(keeper,hold,release,decision));
   assertEquals(release?"RELEASED":"REJECTED",office.decideIntake(inspector,hold,release,decision).get("state"));
   assertEquals(release?"RELEASED":"REJECTED",office.decideIntake(inspector,hold,release,decision).get("state"),"a retry gives the same answer");
   assertEquals(release?"5/0":"0/0",admin().queryForObject(balance,String.class,item,lot));
  }
 }

 /** The three choices of the setting short_dated_acceptance (V1460): named, confirmed in the own account, or the receiver alone. Expired goods never. */
 @Test void theHospitalDecidesWhoAcceptsGoodsThatExpireSoon(){
  ready();var s=store();var p=procurement(s);var office=new StockOfficeService(s,new JdbcTemplate(ds));
  UUID item=UUID.randomUUID(),nurse=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,'{\"title\":\"synthetic gauze\",\"sku\":\"SHORT-1\",\"stockClass\":\"GENERAL_SUPPLIES\"}'::jsonb)",item,cell,facility,clerk,clerk);
  for(var g:Map.of(approver,"m22:adjust",clerk,"m22:receive",nurse,"m22:request").entrySet())
   admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
    "VALUES(?,?,?,1,ARRAY[?],true,now()-interval '1 day',now()+interval '1 day',now()+interval '1 day',?,'synthetic')",cell,facility,g.getKey(),g.getValue(),UUID.randomUUID());
  var po=orderedPo(s,p,"cc-"+UUID.randomUUID(),10_000_000,10,1000);
  var keeper=actor(outsider,"m21:receive","m21:read","m22:read","m22:adjust");
  String today=admin().queryForObject("SELECT current_date::text",String.class),soon=java.time.LocalDate.parse(today).plusDays(10).toString();
  denied("lot_expired",()->shortDated(p,keeper,po.id(),item,"SD0",java.time.LocalDate.parse(today).minusDays(2).toString(),approver));
  // Default: another person is named, who is staff with the right.
  denied("short_dated_receipt_refused",()->shortDated(p,keeper,po.id(),item,"SD1",soon,null));
  denied("short_dated_receipt_refused",()->shortDated(p,keeper,po.id(),item,"SD1",soon,outsider));
  denied("short_dated_person_not_allowed",()->shortDated(p,keeper,po.id(),item,"SD1",soon,nurse));
  shortDated(p,keeper,po.id(),item,"SD1",soon,clerk);
  assertEquals("OTHER_PERSON_NAMED/"+clerk,stamp(item,"SD1"));
  // Confirmed: held until the named person, and only they, release it.
  shortDatedRule("OTHER_PERSON_CONFIRMS");
  denied("short_dated_person_not_allowed",()->shortDated(p,keeper,po.id(),item,"SD2",soon,clerk));
  shortDated(p,keeper,po.id(),item,"SD2",soon,approver);
  assertEquals("OTHER_PERSON_CONFIRMS/"+approver,stamp(item,"SD2"));
  UUID hold=admin().queryForObject("SELECT hold_id FROM medicuria_operations.stock_intake_holds WHERE stock_item_id=? AND lot_code='SD2'",UUID.class,item);
  denied("short_dated_confirmation_needed",()->office.decideIntake(actor(clerk,"m22:read","m22:adjust"),hold,true,new StockOfficeService.IntakeDecisionRequest(null,UUID.randomUUID())));
  var past=assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("UPDATE medicuria_operations.stock_intake_holds SET state='RELEASED',released_by=?,released_at=now(),release_command_id=? WHERE hold_id=?",clerk,UUID.randomUUID(),hold));
  assertTrue(String.valueOf(past.getMessage()).contains("short_dated_confirmation_needed"),"the database refuses it too");
  assertEquals("RELEASED",office.decideIntake(actor(approver,"m22:read","m22:adjust"),hold,true,new StockOfficeService.IntakeDecisionRequest(null,UUID.randomUUID())).get("state"));
  // Alone: the reason is enough, and nobody else is recorded.
  shortDatedRule("RECEIVER_ALONE");
  shortDated(p,keeper,po.id(),item,"SD3",soon,null);
  assertEquals("RECEIVER_ALONE/-",stamp(item,"SD3"));
  // A batch known without an expiry date does not swallow the date of a delivery: it is refused, never kept undated.
  admin().update("INSERT INTO medicuria_operations.stock_lots(cell_id,facility_id,item_id,lot_code,recorded_by) VALUES(?,?,?,'ND1',?)",cell,facility,item,clerk);
  denied("lot_metadata_immutable",()->shortDated(p,keeper,po.id(),item,"ND1",soon,null));
  assertEquals(3L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND item_id=? AND action LIKE 'SHORT_DATED_%'",Long.class,cell,po.id()));
 }
 private void shortDated(ProcurementService p,OperationWorkflow.Actor who,UUID order,UUID item,String lot,String expiry,UUID person){
  p.recordReceipt(who,order,new ProcurementService.ReceiptRequest("GRN-"+lot+"-"+order.toString().substring(0,6),
   List.of(new ProcurementService.ReceiptLineInput(1,2,2,"GOOD",item,lot,"B1",expiry,null,false,true,true,true,true,null,null,"needed today",person)),UUID.randomUUID()));
 }
 private void shortDatedRule(String rule){
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','short_dated_acceptance',to_jsonb(?::text),?) "+
   "ON CONFLICT(cell_id,facility_id,module_id,setting_key) DO UPDATE SET value=EXCLUDED.value,version=facility_settings.version+1",cell,facility,rule,approver);
 }
 private String stamp(UUID item,String lot){
  return admin().queryForObject("SELECT short_dated_rule||'/'||coalesce(short_dated_approved_by::text,'-') FROM medicuria_operations.procurement_receipt_lines WHERE stock_item_id=? AND lot_code=?",String.class,item,lot);
 }

 /** The inspection passes while the batch is recalled: the goods stay held, now by the recall, until the recall is closed. The database refuses anything else. */
 @Test void aPassedInspectionDoesNotFreeARecalledBatch(){
  ready();var s=store();var p=procurement(s);var office=new StockOfficeService(s,new JdbcTemplate(ds));
  UUID item=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,'{\"title\":\"synthetic gauze\",\"sku\":\"HOLD-2\",\"stockClass\":\"GENERAL_SUPPLIES\"}'::jsonb)",item,cell,facility,clerk,clerk);
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22','recall_close_releases_stock','1'::jsonb,?)",cell,facility,approver);
  var po=orderedPo(s,p,"cc-"+UUID.randomUUID(),10_000_000,10,1000);
  var keeper=actor(outsider,"m21:receive","m21:read","m22:read","m22:adjust");var inspector=actor(approver,"m22:read","m22:adjust");
  p.recordReceipt(keeper,po.id(),new ProcurementService.ReceiptRequest("GRN-R-"+po.id().toString().substring(0,6),
   List.of(new ProcurementService.ReceiptLineInput(1,5,5,"GOOD",item,"RCL1","B1",null,null,null,true,true,true,true,null,null,null,null)),UUID.randomUUID()));
  UUID recall=UUID.fromString((String)office.startRecall(keeper,new StockOfficeService.RecallRequest("RCL1","maker's notice",UUID.randomUUID())).get("recallId"));
  UUID hold=admin().queryForObject("SELECT hold_id FROM medicuria_operations.stock_intake_holds WHERE stock_item_id=?",UUID.class,item);
  var decision=new StockOfficeService.IntakeDecisionRequest("inspected, good",UUID.randomUUID());
  var decided=office.decideIntake(inspector,hold,true,decision);
  assertEquals("RELEASED",decided.get("state"));assertEquals("RECALL",decided.get("openRecallKind"));assertEquals("maker's notice",decided.get("openRecallReason"));
  office.decideIntake(inspector,hold,true,decision); // the first answer was lost: held once, not twice
  String balance="SELECT on_hand||'/'||held FROM medicuria_operations.stock_balances WHERE item_id=?";
  assertEquals("5/5",admin().queryForObject(balance,String.class,item));
  assertEquals(5L,admin().queryForObject("SELECT quantity FROM medicuria_operations.stock_recall_holds WHERE recall_id=?",Long.class,recall));
  // More of the batch written straight into usable stock, and an issue of it, are refused by the database itself.
  var more=assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("UPDATE medicuria_operations.stock_balances SET on_hand=on_hand+1 WHERE item_id=?",item));
  assertTrue(String.valueOf(more.getMessage()).contains("m22_recalled_batch_held"));
  var issue=assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("INSERT INTO medicuria_operations.stock_movements(movement_id,cell_id,facility_id,item_id,lot_code,bin_code,movement,quantity,actor_id,command_id,reference_code) "+
   "VALUES(?,?,?,?,'RCL1','B1','ISSUE',1,?,?,'ISS-1')",UUID.randomUUID(),cell,facility,item,clerk,UUID.randomUUID()));
  assertTrue(String.valueOf(issue.getMessage()).contains("m22_recalled_batch_held"));
  assertEquals("CLOSED",office.closeRecall(inspector,recall,UUID.randomUUID()).get("status"));
  assertEquals("5/0",admin().queryForObject(balance,String.class,item),"usable only now");
 }

 @Test void threeWayMatchIsExactSegregatedAndRecordedThenExportCarriesMatchedAmount(){
  ready();var s=store();var p=procurement(s);
  var po=orderedPo(s,p,"cc-"+UUID.randomUUID(),10_000_000,10,1000);
  String grn="GRN-B-"+po.id().toString().substring(0,6);
  denied("goods_not_received",()->p.recordInvoice(clerk(),po.id(),new ProcurementService.InvoiceRequest("INV-EARLY",10000,"XAF",UUID.randomUUID())));
  p.recordReceipt(officer(),po.id(),new ProcurementService.ReceiptRequest(grn,
   List.of(new ProcurementService.ReceiptLineInput(1,10,8,"DAMAGED")),UUID.randomUUID()));
  evidence(po.id(),"RECEIVE",4,"purchase_receipt",grn);
  var received=next(s,po,"RECEIVE",officer(),Map.of("receiptRef",grn));
  String inv="INV-B-"+po.id().toString().substring(0,6);
  denied("three_way_mismatch",()->p.recordInvoice(clerk(),received.id(),new ProcurementService.InvoiceRequest(inv,10000,"USD",UUID.randomUUID())));
  var view=p.recordInvoice(clerk(),received.id(),new ProcurementService.InvoiceRequest(inv,10000,"XAF",UUID.randomUUID()));
  assertEquals(false,view.get("threeWayAgrees")); // invoice bills the full order but only 8 units were accepted
  assertEquals("8000",view.get("acceptedMinor"));
  p.recordInvoice(clerk(),received.id(),new ProcurementService.InvoiceRequest(inv,10000,"XAF",UUID.randomUUID())); // replay
  denied("duplicate_invoice",()->p.recordInvoice(clerk(),received.id(),new ProcurementService.InvoiceRequest(inv,8000,"XAF",UUID.randomUUID())));
  evidence(received.id(),"MATCH",5,"invoice_matched",inv);
  denied("three_way_mismatch",()->next(s,received,"MATCH",approver(),Map.of("invoiceRef",inv)));
  assertEquals("RECEIVED",s.one(officer(),"M21",received.id()).status());
  // a corrected supplier invoice is a different order record in this model: use a fresh PO for the exact case
  var po2=orderedPo(s,p,"cc-"+UUID.randomUUID(),10_000_000,10,1000);
  String grn2="GRN-C-"+po2.id().toString().substring(0,6),inv2="INV-C-"+po2.id().toString().substring(0,6);
  p.recordReceipt(officer(),po2.id(),new ProcurementService.ReceiptRequest(grn2,
   List.of(new ProcurementService.ReceiptLineInput(1,10,8,"DAMAGED")),UUID.randomUUID()));
  evidence(po2.id(),"RECEIVE",4,"purchase_receipt",grn2);
  var rec2=next(s,po2,"RECEIVE",officer(),Map.of("receiptRef",grn2));
  var exact=p.recordInvoice(clerk(),rec2.id(),new ProcurementService.InvoiceRequest(inv2,8000,"XAF",UUID.randomUUID()));
  assertEquals(true,exact.get("threeWayAgrees"));
  evidence(rec2.id(),"MATCH",5,"invoice_matched",inv2);
  // (V1794: the clerk may when supplier_invoice_needs_second_person is 0, see SupplierPaymentsDocumentsPgTest)
  // invoice clerk may not also be the matcher; the receiving officer may not match either; wrong invoice ref denied
  denied("match_segregation_denied",()->next(s,rec2,"MATCH",clerk(),Map.of("invoiceRef",inv2)));
  denied("maker_checker_denied",()->next(s,rec2,"MATCH",actor(officer,"m21:match"),Map.of("invoiceRef",inv2)));
  evidence(rec2.id(),"MATCH",5,"invoice_matched","INV-OTHER");
  denied("invoice_reference_mismatch",()->next(s,rec2,"MATCH",approver(),Map.of("invoiceRef","INV-OTHER")));
  var matched=next(s,rec2,"MATCH",approver(),Map.of("invoiceRef",inv2));
  assertEquals("MATCHED",matched.status());
  var row=admin().queryForMap("SELECT ordered_minor,accepted_minor,invoice_minor FROM medicuria_operations.procurement_matches WHERE item_id=?",matched.id());
  assertEquals(10000L,((Number)row.get("ordered_minor")).longValue());
  assertEquals(8000L,((Number)row.get("accepted_minor")).longValue());
  assertEquals(8000L,((Number)row.get("invoice_minor")).longValue());
  // export queue carries the matched amount, never the ordered amount
  var connector=new OperationsConnectorService(s,new JdbcTemplate(ds));
  var export=connector.enqueueProcurement(actor(officer,"m21:close"),matched.id());
  assertEquals(8000L,export.amountMinor());assertEquals("PENDING",export.state());
  denied("invoice_not_matched",()->connector.enqueueProcurement(actor(officer,"m21:close"),received.id()));
  assertEquals("CLOSED",next(s,matched,"CLOSE",officer(),Map.of()).status());
 }

 @Test void evidenceRowsAreAppendOnlyForTheRuntimeRole(){
  ready();var s=store();var p=procurement(s);
  var po=orderedPo(s,p,"cc-"+UUID.randomUUID(),10_000_000,1,500);
  p.recordReceipt(officer(),po.id(),new ProcurementService.ReceiptRequest("GRN-D-"+po.id().toString().substring(0,6),
   List.of(new ProcurementService.ReceiptLineInput(1,1,1,"GOOD")),UUID.randomUUID()));
  try(Connection c=DriverManager.getConnection(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
      System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"))){
   for(String sql:List.of("UPDATE medicuria_operations.procurement_receipts SET received_by=gen_random_uuid()",
     "DELETE FROM medicuria_operations.procurement_receipts",
     "UPDATE medicuria_operations.procurement_receipt_lines SET quantity_accepted=0",
     "DELETE FROM medicuria_operations.procurement_lines",
     "UPDATE medicuria_operations.procurement_lines SET unit_price_minor=1",
     "DELETE FROM medicuria_operations.procurement_matches",
     "UPDATE medicuria_operations.procurement_invoices SET amount_minor=1",
     "DELETE FROM medicuria_operations.procurement_budget_commitments")){
    c.setAutoCommit(false);
    try(var st=c.createStatement()){
     st.execute("SELECT set_config('medicuria.cell','"+cell+"',true)");
     st.execute("SELECT set_config('medicuria.facility','"+facility+"',true)");
     assertThrows(java.sql.SQLException.class,()->st.execute(sql),sql);
    }
    c.rollback();
   }
  }catch(java.sql.SQLException e){fail(e);}
  // lines are also frozen at the database level once the PO exists
  assertThrows(Exception.class,()->admin().update("INSERT INTO medicuria_operations.procurement_lines "+
   "(line_id,cell_id,facility_id,item_id,line_no,description,quantity,unit_price_minor,recorded_by) VALUES(?,?,?,?,?,?,?,?,?)",
   UUID.randomUUID(),cell,facility,po.id(),50,"late",1,1,officer));
 }

 /** The template is the unapproved blank; the content is the recorded order or receipt. Neither may pass as an original. */
 private static void recordedButNotAnOriginal(Map<String,Object> doc,String content){
  assertEquals("BLANK_SPECIMEN_UNAPPROVED",doc.get("templateStatus"));
  assertEquals(content,doc.get("contentStatus"));
  assertEquals("NOT_APPROVED_FOR_RELEASE",doc.get("releaseStatus"));
  assertEquals(false,doc.get("validAsOriginal"));
 }

 /** Instant.parse refuses a time without a zone; a wrong zone would be an hour or more away. */
 private static void assertMomentIsNow(Object at){
  assertTrue(java.time.Duration.between(java.time.Instant.parse(String.valueOf(at)),java.time.Instant.now()).abs().toMinutes()<10,()->"not now: "+at);
 }

 @Test void printablePurchaseOrderAndGrnAreBoundToAuthoritativeRowsAndMarkedUnapproved(){
  ready();var s=store();var p=procurement(s);
  var sup=supplier(s);String centre="cc-"+UUID.randomUUID();budget(centre,1_000_000);
  var r=requisition(s,sup,centre,1500);
  lines(p,r.id(),3,500);
  final UUID draftId=r.id();
  denied("purchase_order_not_issued",()->p.document(officer(),draftId,"PO",null));
  r=next(s,r,"SUBMIT",officer(),Map.of());
  r=next(s,r,"APPROVE",approver(),Map.of());
  var po=next(s,r,"ORDER",officer(),Map.of("purchaseRef","PO-PRINT-"+r.id().toString().substring(0,6)));
  var doc=p.document(officer(),po.id(),"PO",null);
  assertEquals("P15",doc.get("code"));
  recordedButNotAnOriginal(doc,"RECORDED_ORDER");
  assertEquals("1500",doc.get("totalMinor"));
  assertMomentIsNow(doc.get("orderedAt"));
  assertEquals(approver.toString(),doc.get("approverId"));
  assertEquals(doc.get("contentDigest"),p.document(officer(),po.id(),"PO",null).get("contentDigest"));
  denied("not_found",()->p.document(officer(),po.id(),"GRN","GRN-NONE"));
  String grn="GRN-PRINT-"+po.id().toString().substring(0,6);
  p.recordReceipt(officer(),po.id(),new ProcurementService.ReceiptRequest(grn,
   List.of(new ProcurementService.ReceiptLineInput(1,3,3,"GOOD")),UUID.randomUUID()));
  var g=p.document(officer(),po.id(),"GRN",grn);
  assertEquals("P16",g.get("code"));assertEquals(grn,g.get("receiptRef"));
  assertMomentIsNow(g.get("receivedAt"));
  recordedButNotAnOriginal(g,"RECORDED_RECEIPT");
  denied("unknown_document",()->p.document(officer(),po.id(),"INVOICE",null));
  var foreign=new OperationWorkflow.Actor(officer,cell,UUID.randomUUID(),Set.of("m21:read"));
  denied("not_found",()->p.document(foreign,po.id(),"PO",null));
  denied("capability_denied",()->p.document(actor(outsider,"m22:read"),po.id(),"PO",null));
 }

 /** What one person did alone: one audit line each. */
 private long alone(UUID item,String action){
  return admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND item_id=? AND action=? AND actor_id=?",Long.class,cell,item,action+"_WITHOUT_SECOND_PERSON",officer);
 }
 private void onePerson(String module,String key){
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,?,?,'0'::jsonb,?)",cell,facility,module,key,clerk);
 }
 /** Settings M21 receipt_needs_second_person (V1727) and M22 stock_check_needs_second_person (V1723). */
 @Test void whoOrderedReceivesAndChecksTheGoodsOnlyByTheHospitalsChoice(){
  ready();var s=store();var p=procurement(s);var office=new StockOfficeService(s,new JdbcTemplate(ds));
  UUID item=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,'{\"title\":\"synthetic gauze\",\"sku\":\"ONE-1\",\"stockClass\":\"GENERAL_SUPPLIES\"}'::jsonb)",item,cell,facility,clerk,clerk);
  var po=orderedPo(s,p,"cc-"+UUID.randomUUID(),10_000_000,10,1000);
  var me=actor(officer,"m21:receive","m21:read","m22:read","m22:adjust");
  var receipt=new ProcurementService.ReceiptRequest("GRN-ONE-"+po.id().toString().substring(0,6),
   List.of(new ProcurementService.ReceiptLineInput(1,5,5,"GOOD",item,"ONE1","B1",null,null,null,true,true,true,true,null,null,null,null)),UUID.randomUUID());
  denied("receiver_is_orderer",()->p.recordReceipt(me,po.id(),receipt));
  onePerson("M21","receipt_needs_second_person");
  p.recordReceipt(me,po.id(),receipt);
  p.recordReceipt(me,po.id(),receipt); // the first answer was lost: nothing is received twice
  assertEquals(1L,alone(po.id(),"GOODS_RECEIVED"));
  UUID hold=admin().queryForObject("SELECT hold_id FROM medicuria_operations.stock_intake_holds WHERE stock_item_id=?",UUID.class,item);
  var decision=new StockOfficeService.IntakeDecisionRequest("checked",UUID.randomUUID());
  denied("maker_checker_denied",()->office.decideIntake(me,hold,true,decision));
  onePerson("M22","stock_check_needs_second_person");
  assertEquals("RELEASED",office.decideIntake(me,hold,true,decision).get("state"));
  assertEquals("5/0",admin().queryForObject("SELECT on_hand||'/'||held FROM medicuria_operations.stock_balances WHERE item_id=?",String.class,item));
  assertEquals(1L,alone(item,"INTAKE_DECIDED"));
 }

 private ProcurementService.ReceiptRequest stock(String ref,UUID item,String lot,int quantity){
  return new ProcurementService.ReceiptRequest(ref,List.of(new ProcurementService.ReceiptLineInput(1,quantity,quantity,"GOOD",item,lot,"B1",null,null,null,true,true,true,true,null,null,null,null)),UUID.randomUUID());
 }
 private UUID held(UUID item){return admin().queryForObject("SELECT hold_id FROM medicuria_operations.stock_intake_holds WHERE stock_item_id=? AND state='HELD'",UUID.class,item);}
 private String cost(UUID item){return admin().queryForObject("SELECT round(weighted_avg_minor)::text FROM medicuria_operations.stock_item_costs WHERE item_id=?",String.class,item);}
 /** V1953 and V1954: goods refused at the inspection come again on the same order, are paid once, and never enter the average cost. */
 @Test void refusedGoodsComeAgainOnTheSameOrderArePaidOnceAndNeverMoveTheAverageCost(){
  ready();var s=store();var p=procurement(s);var office=new StockOfficeService(s,new JdbcTemplate(ds));var payments=new ProcurementOfficeService(s,new JdbcTemplate(ds));
  UUID item=UUID.randomUUID();String tag=item.toString().substring(0,6);
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,'{\"title\":\"synthetic gauze\",\"sku\":\"RPL-1\",\"stockClass\":\"GENERAL_SUPPLIES\"}'::jsonb)",item,cell,facility,clerk,clerk);
  var keeper=actor(UUID.randomUUID(),"m21:receive","m21:read");var inspector=actor(UUID.randomUUID(),"m22:read","m22:adjust");
  var po=orderedPo(s,p,"cc-"+UUID.randomUUID(),10_000_000,10,1000);
  String grn="GRN-RPL-"+tag,inv="INV-RPL-"+tag;
  p.recordReceipt(keeper,po.id(),stock(grn,item,"R1",10));
  evidence(po.id(),"RECEIVE",po.version(),"purchase_receipt",grn);
  var received=next(s,po,"RECEIVE",officer(),Map.of("receiptRef",grn));
  p.recordInvoice(clerk(),received.id(),new ProcurementService.InvoiceRequest(inv,10000,"XAF",UUID.randomUUID()));
  evidence(received.id(),"MATCH",received.version(),"invoice_matched",inv);
  assertEquals("MATCHED",next(s,received,"MATCH",approver(),Map.of("invoiceRef",inv)).status());
  // The inspection refuses everything after the match: nothing of it is paid, and the ten come again.
  office.decideIntake(inspector,held(item),false,new StockOfficeService.IntakeDecisionRequest("wet boxes",UUID.randomUUID()));
  denied("supplier_payment_goods_refused",()->payments.recordSupplierPayment(approver(),pay(inv,"PAY-A-"+tag,10000)));
  denied("over_receipt",()->p.recordReceipt(keeper,po.id(),stock(grn+"-2",item,"R2",11)));
  p.recordReceipt(keeper,po.id(),stock(grn+"-2",item,"R2",10));
  office.decideIntake(inspector,held(item),true,new StockOfficeService.IntakeDecisionRequest("checked",UUID.randomUUID()));
  denied("order_not_open_for_receipt",()->p.recordReceipt(keeper,po.id(),stock(grn+"-3",item,"R3",1)));
  // One order, one invoice, one payment of its amount.
  payments.recordSupplierPayment(approver(),pay(inv,"PAY-B-"+tag,10000));
  denied("supplier_payment_exceeds_balance",()->payments.recordSupplierPayment(approver(),pay(inv,"PAY-C-"+tag,1)));
  assertThrows(WorkflowViolation.class,()->p.recordInvoice(clerk(),received.id(),new ProcurementService.InvoiceRequest(inv+"-2",10000,"XAF",UUID.randomUUID())));
  assertEquals("1000",cost(item));
  // A dearer delivery: waiting it does not move the average, refused neither; released it does.
  var dear=orderedPo(s,p,"cc-"+UUID.randomUUID(),10_000_000,10,2000);
  p.recordReceipt(keeper,dear.id(),stock(grn+"-D1",item,"D1",10));
  assertEquals("1000",cost(item));
  office.decideIntake(inspector,held(item),false,new StockOfficeService.IntakeDecisionRequest("wrong size",UUID.randomUUID()));
  assertEquals("1000",cost(item));
  p.recordReceipt(keeper,dear.id(),stock(grn+"-D2",item,"D2",10));
  office.decideIntake(inspector,held(item),true,new StockOfficeService.IntakeDecisionRequest("checked",UUID.randomUUID()));
  assertEquals("1500",cost(item));
 }
 /** An invoice for goods that were refused does not match before their replacement is accepted. */
 @Test void theInvoiceMatchesTheGoodsKeptNotTheGoodsDelivered(){
  ready();var s=store();var p=procurement(s);var order=orderedPo(s,p,"cc-"+UUID.randomUUID(),10_000_000,10,1000);
  String grn="GRN-NET-"+order.id().toString().substring(0,6),inv="INV-NET-"+order.id().toString().substring(0,6);
  p.recordReceipt(officer(),order.id(),new ProcurementService.ReceiptRequest(grn,List.of(new ProcurementService.ReceiptLineInput(1,10,7,"DAMAGED")),UUID.randomUUID()));
  evidence(order.id(),"RECEIVE",order.version(),"purchase_receipt",grn);
  var received=next(s,order,"RECEIVE",officer(),Map.of("receiptRef",grn));
  p.recordInvoice(clerk(),received.id(),new ProcurementService.InvoiceRequest(inv,10000,"XAF",UUID.randomUUID()));
  evidence(received.id(),"MATCH",received.version(),"invoice_matched",inv);
  denied("three_way_mismatch",()->next(s,received,"MATCH",approver(),Map.of("invoiceRef",inv)));
  p.recordReceipt(officer(),order.id(),new ProcurementService.ReceiptRequest(grn+"-2",List.of(new ProcurementService.ReceiptLineInput(1,3,3,"GOOD")),UUID.randomUUID()));
  assertEquals("MATCHED",next(s,received,"MATCH",approver(),Map.of("invoiceRef",inv)).status());
 }
 private static ProcurementOfficeService.SupplierPaymentRequest pay(String invoice,String ref,long amount){
  return new ProcurementOfficeService.SupplierPaymentRequest(invoice,ref,amount,"BANK_TRANSFER",java.time.LocalDate.now(java.time.ZoneOffset.UTC).minusDays(1).toString(),null,null,UUID.randomUUID());
 }

 /** Setting M21 requisition_approval_needs_second_person (V1730). */
 @Test void whoAskedForAPurchaseApprovesItOnlyByTheHospitalsChoice(){
  ready();var s=store();var p=procurement(s);var sup=supplier(s);var me=actor(officer,"m21:approve","m21:read");
  var asked=requisition(s,sup,"cc-"+UUID.randomUUID(),600);lines(p,asked.id(),3,200);
  var r=next(s,asked,"SUBMIT",officer(),Map.of());
  denied("maker_checker_denied",()->next(s,r,"APPROVE",me,Map.of()));
  onePerson("M21","requisition_approval_needs_second_person");
  assertEquals("APPROVED",next(s,r,"APPROVE",me,Map.of()).status());
  assertEquals(1L,alone(r.id(),"PURCHASE_REQUEST_DECIDED"));
  assertEquals(true,admin().queryForObject("SELECT approval_single_person_allowed FROM medicuria_operations.items WHERE id=?",Boolean.class,r.id()));
  // The choice is for purchase requests: approving the own supplier keeps its own setting.
  var own=create(s,"SUPPLIER",officer(),data("title","Synthetic own supplier","registrationRef","RC-2","taxRef","NIU-2","qualificationRef","QUAL-OWN"));
  denied("maker_checker_denied",()->next(s,own,"QUALIFY",actor(officer,"m21:qualify"),Map.of()));
 }
 /** A delivery of several lines is saved whole or not at all, and the refusal of one line names it; a delivery of one line keeps the plain refusal. */
 @Test void aReceiptOfSeveralLinesIsSavedTogetherAndARefusedLineIsNamed(){
  ready();var s=store();var p=procurement(s);
  var po=orderedPo(s,p,"cc-"+UUID.randomUUID(),10_000_000,10,1000,4,500);
  String grn="GRN-TWO-"+po.id().toString().substring(0,6);
  var over=assertThrows(WorkflowViolation.class,()->p.recordReceipt(officer(),po.id(),new ProcurementService.ReceiptRequest(grn,
   List.of(new ProcurementService.ReceiptLineInput(1,10,10,"GOOD"),new ProcurementService.ReceiptLineInput(2,5,5,"GOOD")),UUID.randomUUID())));
  assertEquals("over_receipt",over.getMessage());assertEquals(2,over.line().intValue());
  var bad=assertThrows(WorkflowViolation.class,()->p.recordReceipt(officer(),po.id(),new ProcurementService.ReceiptRequest(grn,
   List.of(new ProcurementService.ReceiptLineInput(1,10,11,"GOOD"),new ProcurementService.ReceiptLineInput(2,4,4,"GOOD")),UUID.randomUUID())));
  assertEquals("invalid_receipt",bad.getMessage());assertEquals(1,bad.line().intValue());
  // Nothing of the refused deliveries was kept: the same two lines, right this time, are received in full under the same number.
  p.recordReceipt(officer(),po.id(),new ProcurementService.ReceiptRequest(grn,
   List.of(new ProcurementService.ReceiptLineInput(1,10,10,"GOOD"),new ProcurementService.ReceiptLineInput(2,4,4,"GOOD")),UUID.randomUUID()));
  var again=assertThrows(WorkflowViolation.class,()->p.recordReceipt(officer(),po.id(),new ProcurementService.ReceiptRequest(grn+"-B",
   List.of(new ProcurementService.ReceiptLineInput(1,1,1,"GOOD"),new ProcurementService.ReceiptLineInput(2,1,1,"GOOD")),UUID.randomUUID())));
  assertEquals("over_receipt",again.getMessage());assertEquals(1,again.line().intValue());
  var one=assertThrows(WorkflowViolation.class,()->p.recordReceipt(officer(),po.id(),new ProcurementService.ReceiptRequest(grn+"-C",
   List.of(new ProcurementService.ReceiptLineInput(2,1,1,"GOOD")),UUID.randomUUID())));
  assertEquals("over_receipt",one.getMessage());assertNull(one.line());
 }
}
