package org.synqoria.operations;

import static org.junit.jupiter.api.Assertions.*;

import java.sql.Connection;
import java.sql.DriverManager;
import java.sql.PreparedStatement;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.time.LocalDate;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.synqoria.operations.domain.OperationWorkflow;
import org.synqoria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * M21 governance: minimum-quotation policy as governed configuration, RFQ comparison, supplier contracts,
 * budget commitment and supplier performance reports, fail-closed e-invoice/ERP/credit-note seams.
 * Real PostgreSQL, restricted NOBYPASSRLS runtime role, synthetic fixtures only.
 */
final class ProcurementGovernancePgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 private final UUID officer=UUID.randomUUID(),approver=UUID.randomUUID(),admin=UUID.randomUUID(),clerk=UUID.randomUUID();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("SYNQORIA_OPS_PG_TEST")));}
 private final DataSource ds=new DriverManagerDataSource(System.getenv("SYNQORIA_OPS_TEST_JDBC_URL"),
  System.getenv("SYNQORIA_OPS_TEST_DB_USER"),System.getenv("SYNQORIA_OPS_TEST_DB_PASSWORD"));
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(
  System.getenv("SYNQORIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("SYNQORIA_OPS_TEST_ADMIN_USER"),
  System.getenv("SYNQORIA_OPS_TEST_ADMIN_PASSWORD")));}
 private OperationsStore store(){
  return new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),
   new DataSourceTransactionManager(ds),"synqoria_operations_runtime");
 }
 private OperationWorkflow.Actor actor(UUID id,UUID c,UUID f,String...perms){return new OperationWorkflow.Actor(id,c,f,Set.of(perms));}
 private OperationWorkflow.Actor officer(){return actor(officer,cell,facility,"m21:create","m21:submit","m21:order","m21:receive","m21:close","m21:read");}
 private OperationWorkflow.Actor approver(){return actor(approver,cell,facility,"m21:qualify","m21:approve","m21:match","m21:read");}
 private OperationWorkflow.Actor configurer(){return actor(admin,cell,facility,"m21:configure","m21:read");}
 private OperationWorkflow.Actor foreign(String...perms){return actor(officer,UUID.randomUUID(),UUID.randomUUID(),perms);}
 private static Map<String,Object> data(Object...kv){
  Map<String,Object> m=new LinkedHashMap<>();
  for(int i=0;i<kv.length;i+=2)m.put((String)kv[i],kv[i+1]);
  return m;
 }
 private OperationWorkflow.Item create(OperationsStore s,String type,OperationWorkflow.Actor a,Map<String,Object> f){
  return s.create(a,"M21",new OperationsApi.NewItem(type,f,UUID.randomUUID()));
 }
 private OperationWorkflow.Item next(OperationsStore s,OperationWorkflow.Item i,String action,OperationWorkflow.Actor a,Map<String,Object> f){
  return s.transition(a,"M21",i.id(),new OperationsApi.TransitionItem(action,i.version(),f,UUID.randomUUID()));
 }
 private void evidence(UUID item,String action,long version,String kind,String ref){
  admin().update("INSERT INTO synqoria_operations.external_evidence "+
   "(evidence_id,cell_id,facility_id,item_id,for_action,expected_version,evidence_kind,external_ref,issuer_ref,"+
   "approver_id,valid_from,valid_until,digest_sha256) VALUES(?,?,?,?,?,?,?,?,?,?,"+
   "clock_timestamp()-interval '1 minute',clock_timestamp()+interval '1 hour',repeat('c',64))",
   UUID.randomUUID(),cell,facility,item,action,version,kind,ref,"external-protocol-synthetic",approver);
 }
 private OperationWorkflow.Item supplier(OperationsStore s){
  String q="QUAL-"+UUID.randomUUID().toString().substring(0,8);
  var sup=create(s,"SUPPLIER",officer(),data("title","Synthetic supplier","registrationRef","RC-1","taxRef","NIU-1","qualificationRef",q));
  evidence(sup.id(),"QUALIFY",1,"supplier_qualified",q);
  return next(s,sup,"QUALIFY",approver(),Map.of());
 }
 private void budget(String centre,long limit){
  admin().update("INSERT INTO synqoria_operations.procurement_budgets (cell_id,facility_id,cost_centre,currency,limit_minor) VALUES(?,?,?,?,?)",
   cell,facility,centre,"XAF",limit);
 }
 /** Approved 1000 XAF requisition for the supplier (10 x 100). */
 private OperationWorkflow.Item approved(OperationsStore s,ProcurementService p,OperationWorkflow.Item sup,String centre){
  var r=create(s,"REQUISITION",officer(),data("title","Synthetic purchase","supplierRef",sup.id().toString(),
   "amountMinor",1000,"currency","XAF","costCentre",centre));
  p.recordLines(officer(),r.id(),new ProcurementService.LinesRequest(
   List.of(new ProcurementService.LineInput(1,"Item",10,100)),UUID.randomUUID()));
  r=next(s,r,"SUBMIT",officer(),Map.of());
  return next(s,r,"APPROVE",approver(),Map.of());
 }
 private static String ref(String p){return p+"-"+UUID.randomUUID().toString().substring(0,8);}
 private static void denied(String code,Runnable r){
  assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());
 }
 private Connection runtimeConn(UUID c,UUID f) throws SQLException{
  Connection k=DriverManager.getConnection(System.getenv("SYNQORIA_OPS_TEST_JDBC_URL"),
   System.getenv("SYNQORIA_OPS_TEST_DB_USER"),System.getenv("SYNQORIA_OPS_TEST_DB_PASSWORD"));
  if(c!=null)try(PreparedStatement p=k.prepareStatement("SELECT set_config('synqoria.cell',?,false),set_config('synqoria.facility',?,false)")){
   p.setString(1,c.toString());p.setString(2,f.toString());p.execute();}
  return k;
 }
 private long count(String table) {
  return admin().queryForObject("SELECT count(*) FROM synqoria_operations."+table+" WHERE cell_id=? AND facility_id=?",Long.class,cell,facility);
 }

 @Test void policyIsGovernedConfigurationEmptyMeansNotEnforcedAndIsVersionedAppendOnly() throws Exception{
  ready();var s=store();var g=new ProcurementGovernanceService(s,new JdbcTemplate(ds),new ProcurementService(s,new JdbcTemplate(ds)));
  var v0=g.policy(configurer());
  assertNull(v0.get("minQuotes"));assertEquals(Boolean.FALSE,v0.get("minQuotesEnforced"));
  assertTrue(((List<?>)v0.get("history")).isEmpty());
  denied("capability_denied",()->g.setPolicy(officer(),new ProcurementGovernanceService.PolicyRequest(2,"x",UUID.randomUUID())));
  denied("capability_denied",()->g.setPolicy(approver(),new ProcurementGovernanceService.PolicyRequest(2,"x",UUID.randomUUID())));
  denied("invalid_policy",()->g.setPolicy(configurer(),new ProcurementGovernanceService.PolicyRequest(0,"reason",UUID.randomUUID())));
  denied("invalid_policy",()->g.setPolicy(configurer(),new ProcurementGovernanceService.PolicyRequest(21,"reason",UUID.randomUUID())));
  denied("invalid_policy",()->g.setPolicy(configurer(),new ProcurementGovernanceService.PolicyRequest(2,"  ",UUID.randomUUID())));
  denied("invalid_policy",()->g.setPolicy(configurer(),null));
  var r1=new ProcurementGovernanceService.PolicyRequest(2,"Synthetic test policy",UUID.randomUUID());
  var v1=g.setPolicy(configurer(),r1);
  assertEquals(2,v1.get("minQuotes"));assertEquals(Boolean.TRUE,v1.get("minQuotesEnforced"));
  assertEquals(1,((List<?>)g.setPolicy(configurer(),r1).get("history")).size()); // replay is idempotent
  var v2=g.setPolicy(configurer(),new ProcurementGovernanceService.PolicyRequest(null,"Synthetic: clear policy",UUID.randomUUID()));
  assertNull(v2.get("minQuotes"));assertEquals(2,((List<?>)v2.get("history")).size());
  // tenant isolation: another cell/facility sees no policy
  assertNull(g.policy(foreign("m21:read")).get("minQuotes"));
  assertTrue(((List<?>)g.policy(foreign("m21:read")).get("history")).isEmpty());
  // direct SQL as the restricted runtime role: append-only and scope-bound
  assertEquals("42501",assertThrows(SQLException.class,()->{
   try(Connection k=runtimeConn(cell,facility);PreparedStatement p=k.prepareStatement("UPDATE synqoria_operations.procurement_policy SET min_quotes=1")){p.executeUpdate();}
  }).getSQLState());
  assertEquals("42501",assertThrows(SQLException.class,()->{
   try(Connection k=runtimeConn(cell,facility);PreparedStatement p=k.prepareStatement("DELETE FROM synqoria_operations.procurement_policy")){p.executeUpdate();}
  }).getSQLState());
  try(Connection k=runtimeConn(null,null);PreparedStatement p=k.prepareStatement("SELECT count(*) FROM synqoria_operations.procurement_policy");ResultSet rs=p.executeQuery()){
   rs.next();assertEquals(0L,rs.getLong(1)); // no scope set -> RLS hides every row
  }
  var forged=assertThrows(SQLException.class,()->{
   try(Connection k=runtimeConn(UUID.randomUUID(),UUID.randomUUID());PreparedStatement p=k.prepareStatement(
    "INSERT INTO synqoria_operations.procurement_policy(policy_id,cell_id,facility_id,version,min_quotes,reason,set_by) VALUES(?,?,?,99,1,'x',?)")){
    p.setObject(1,UUID.randomUUID());p.setObject(2,cell);p.setObject(3,facility);p.setObject(4,admin);p.executeUpdate();}
  });
  assertEquals("42501",forged.getSQLState()); // RLS WITH CHECK rejects writing into another scope
 }

 @Test void minimumQuotationPolicyIsEnforcedAtOrderOnlyWhenConfigured(){
  ready();var s=store();var jdbc=new JdbcTemplate(ds);var p=new ProcurementService(s,jdbc);
  var g=new ProcurementGovernanceService(s,jdbc,p);var x=new ProcurementExtService(s,jdbc,p);
  String centre="cc-"+UUID.randomUUID();budget(centre,10_000_000L);
  String valid=LocalDate.now().plusDays(30).toString();
  var sup=supplier(s);var other=supplier(s);var third=supplier(s);
  // not configured: ordering without any quotation still works (documented default)
  var free=approved(s,p,sup,centre);
  assertEquals("ORDERED",next(s,free,"ORDER",officer(),Map.of("purchaseRef",ref("PO"))).status());
  // configured: 2 comparable quotations needed
  g.setPolicy(configurer(),new ProcurementGovernanceService.PolicyRequest(2,"Synthetic policy for test",UUID.randomUUID()));
  var r=approved(s,p,sup,centre);
  denied("insufficient_quotations",()->next(s,r,"ORDER",officer(),Map.of("purchaseRef",ref("PO"))));
  x.recordQuotation(officer(),r.id(),new ProcurementExtService.QuotationRequest(sup.id(),ref("Q"),1000,"XAF",valid,UUID.randomUUID()));
  denied("insufficient_quotations",()->next(s,r,"ORDER",officer(),Map.of("purchaseRef",ref("PO")))); // 1 < 2
  // an expired quotation and a foreign-currency quotation do not count
  x.recordQuotation(officer(),r.id(),new ProcurementExtService.QuotationRequest(other.id(),ref("Q"),900,"XAF",LocalDate.now().minusDays(1).toString(),UUID.randomUUID()));
  x.recordQuotation(officer(),r.id(),new ProcurementExtService.QuotationRequest(third.id(),ref("Q"),5,"EUR",valid,UUID.randomUUID()));
  denied("insufficient_quotations",()->next(s,r,"ORDER",officer(),Map.of("purchaseRef",ref("PO"))));
  var cmp=g.compare(officer(),r.id());
  assertEquals(1L,((Number)cmp.get("comparableQuotationCount")).longValue());
  assertEquals(Boolean.FALSE,cmp.get("policySatisfied"));
  // a second comparable quotation from a fresh supplier satisfies the policy
  var fourth=supplier(s);
  x.recordQuotation(officer(),r.id(),new ProcurementExtService.QuotationRequest(fourth.id(),ref("Q"),950,"XAF",valid,UUID.randomUUID()));
  cmp=g.compare(officer(),r.id());
  assertEquals(2L,((Number)cmp.get("comparableQuotationCount")).longValue());
  assertEquals(Boolean.TRUE,cmp.get("policySatisfied"));
  assertEquals("APPROVER_DECISION_NOT_AUTOMATED",cmp.get("awardDecision"));
  assertEquals("ORDERED",next(s,r,"ORDER",officer(),Map.of("purchaseRef",ref("PO"))).status());
  // clearing the policy turns the rule off again (governed, versioned, reversible)
  g.setPolicy(configurer(),new ProcurementGovernanceService.PolicyRequest(null,"Synthetic: clear",UUID.randomUUID()));
  var again=approved(s,p,sup,centre);
  assertEquals("ORDERED",next(s,again,"ORDER",officer(),Map.of("purchaseRef",ref("PO"))).status());
 }

 @Test void quotationComparisonRanksOnlyComparableQuotesAndIsScoped(){
  ready();var s=store();var jdbc=new JdbcTemplate(ds);var p=new ProcurementService(s,jdbc);
  var g=new ProcurementGovernanceService(s,jdbc,p);var x=new ProcurementExtService(s,jdbc,p);
  String centre="cc-"+UUID.randomUUID();budget(centre,10_000_000L);
  String valid=LocalDate.now().plusDays(10).toString();
  var a=supplier(s);var b=supplier(s);var c=supplier(s);var d=supplier(s);
  var r=approved(s,p,a,centre);
  x.recordQuotation(officer(),r.id(),new ProcurementExtService.QuotationRequest(a.id(),ref("Q"),1000,"XAF",valid,UUID.randomUUID()));
  x.recordQuotation(officer(),r.id(),new ProcurementExtService.QuotationRequest(b.id(),ref("Q"),800,"XAF",valid,UUID.randomUUID()));
  x.recordQuotation(officer(),r.id(),new ProcurementExtService.QuotationRequest(c.id(),ref("Q"),800,"XAF",valid,UUID.randomUUID()));
  x.recordQuotation(officer(),r.id(),new ProcurementExtService.QuotationRequest(d.id(),ref("Q"),1,"XAF",LocalDate.now().minusDays(2).toString(),UUID.randomUUID()));
  var cmp=g.compare(officer(),r.id());
  var rows=(List<Map<String,Object>>)cmp.get("quotations");
  assertEquals(4,rows.size());
  Map<String,Long> rankBySupplier=new HashMap<>();
  for(var row:rows)rankBySupplier.put((String)row.get("supplierRef"),row.get("rank")==null?null:((Number)row.get("rank")).longValue());
  assertEquals(1L,rankBySupplier.get(b.id().toString()));
  assertEquals(1L,rankBySupplier.get(c.id().toString())); // tie keeps the same rank
  assertEquals(3L,rankBySupplier.get(a.id().toString()));
  assertNull(rankBySupplier.get(d.id().toString())); // expired: shown, not ranked
  assertEquals(Boolean.TRUE,rows.stream().filter(m->m.get("supplierRef").equals(a.id().toString())).findFirst().get().get("isRequisitionSupplier"));
  assertNull(cmp.get("policySatisfied")); // policy not configured in this facility -> no verdict
 }

 @Test void contractsAreAppendOnlyIdempotentSupplierBoundAndScoped(){
  ready();var s=store();var jdbc=new JdbcTemplate(ds);var p=new ProcurementService(s,jdbc);
  var g=new ProcurementGovernanceService(s,jdbc,p);
  var sup=supplier(s);String cref=ref("CTR");
  var req=new ProcurementGovernanceService.ContractRequest(cref,"XAF",5_000_000L,LocalDate.now().minusDays(5).toString(),
   LocalDate.now().plusDays(300).toString(),UUID.randomUUID());
  assertEquals(1,g.recordContract(approver(),sup.id(),req).size());
  assertEquals(1,g.recordContract(approver(),sup.id(),req).size()); // idempotent replay
  var row=g.listContracts(officer(),sup.id()).getFirst();
  assertEquals(Boolean.FALSE,row.get("expired"));
  denied("contract_conflict",()->g.recordContract(approver(),sup.id(),new ProcurementGovernanceService.ContractRequest(cref,"XAF",1L,req.validFrom(),req.validUntil(),UUID.randomUUID())));
  denied("capability_denied",()->g.recordContract(officer(),sup.id(),req));
  denied("invalid_contract",()->g.recordContract(approver(),sup.id(),new ProcurementGovernanceService.ContractRequest(ref("C"),"xaf",null,req.validFrom(),req.validUntil(),UUID.randomUUID())));
  denied("invalid_contract",()->g.recordContract(approver(),sup.id(),new ProcurementGovernanceService.ContractRequest(ref("C"),"XAF",-1L,req.validFrom(),req.validUntil(),UUID.randomUUID())));
  denied("invalid_contract",()->g.recordContract(approver(),sup.id(),new ProcurementGovernanceService.ContractRequest(ref("C"),"XAF",null,req.validUntil(),req.validFrom(),UUID.randomUUID())));
  denied("invalid_date",()->g.recordContract(approver(),sup.id(),new ProcurementGovernanceService.ContractRequest(ref("C"),"XAF",null,"never",req.validUntil(),UUID.randomUUID())));
  denied("invalid_reference",()->g.recordContract(approver(),sup.id(),new ProcurementGovernanceService.ContractRequest("bad ref!","XAF",null,req.validFrom(),req.validUntil(),UUID.randomUUID())));
  var requisition=approved(s,p,sup,"cc-"+UUID.randomUUID());
  denied("not_found",()->g.recordContract(approver(),requisition.id(),req)); // a requisition is not a supplier
  denied("not_found",()->g.listContracts(foreign("m21:read"),sup.id())); // cross-cell / cross-facility
  denied("not_found",()->g.recordContract(actor(approver,UUID.randomUUID(),UUID.randomUUID(),"m21:qualify"),sup.id(),
   new ProcurementGovernanceService.ContractRequest(ref("C"),"XAF",null,req.validFrom(),req.validUntil(),UUID.randomUUID())));
  var expired=new ProcurementGovernanceService.ContractRequest(ref("CTR"),"XAF",null,LocalDate.now().minusDays(100).toString(),LocalDate.now().minusDays(1).toString(),UUID.randomUUID());
  g.recordContract(approver(),sup.id(),expired);
  assertTrue(g.listContracts(officer(),sup.id()).stream().anyMatch(m->Boolean.TRUE.equals(m.get("expired"))));
  assertEquals("42501",assertThrows(SQLException.class,()->{
   try(Connection k=runtimeConn(cell,facility);PreparedStatement q=k.prepareStatement("DELETE FROM synqoria_operations.procurement_supplier_contracts")){q.executeUpdate();}
  }).getSQLState());
  assertEquals("42501",assertThrows(SQLException.class,()->{
   try(Connection k=runtimeConn(cell,facility);PreparedStatement q=k.prepareStatement("UPDATE synqoria_operations.procurement_supplier_contracts SET ceiling_minor=1")){q.executeUpdate();}
  }).getSQLState());
 }

 @Test void budgetCommitmentAndSupplierPerformanceReportsReconcileToAuthoritativeRows(){
  ready();var s=store();var jdbc=new JdbcTemplate(ds);var p=new ProcurementService(s,jdbc);
  var g=new ProcurementGovernanceService(s,jdbc,p);
  String centre="cc-"+UUID.randomUUID();budget(centre,5000);
  var sup=supplier(s);
  var r=approved(s,p,sup,centre);
  var ordered=next(s,r,"ORDER",officer(),Map.of("purchaseRef",ref("PO")));
  String grn=ref("GRN");
  p.recordReceipt(officer(),ordered.id(),new ProcurementService.ReceiptRequest(grn,
   List.of(new ProcurementService.ReceiptLineInput(1,10,8,"DAMAGED")),UUID.randomUUID()));
  evidence(ordered.id(),"RECEIVE",ordered.version(),"purchase_receipt",grn);
  var received=next(s,ordered,"RECEIVE",officer(),Map.of("receiptRef",grn));
  new ProcurementExtService(s,jdbc,p).recordReturn(officer(),received.id(),new ProcurementExtService.ReturnRequest(ref("RTV"),1,2,"DAMAGED",UUID.randomUUID()));
  var rep=g.budgetCommitments(officer());
  var budgets=(List<Map<String,Object>>)rep.get("budgets");
  var mine=budgets.stream().filter(m->centre.equals(m.get("cost_centre"))).findFirst().orElseThrow();
  assertEquals(1000L,((Number)mine.get("committed_minor")).longValue());
  assertEquals(4000L,((Number)mine.get("remaining_minor")).longValue());
  assertEquals(1L,((Number)mine.get("commitments")).longValue());
  assertEquals(Boolean.TRUE,mine.get("reconciled"));
  assertEquals("NOT_CONNECTED_FAIL_CLOSED",rep.get("externalFinance"));
  assertTrue(((List<Map<String,Object>>)rep.get("commitments")).stream().anyMatch(m->ordered.id().equals(m.get("item_id"))));
  var perf=(List<Map<String,Object>>)g.supplierPerformance(officer()).get("suppliers");
  var row=perf.stream().filter(m->sup.id().toString().equals(m.get("supplier_ref"))).findFirst().orElseThrow();
  assertEquals(1L,((Number)row.get("orders")).longValue());
  assertEquals(10L,((Number)row.get("quantity_received")).longValue());
  assertEquals(8L,((Number)row.get("quantity_accepted")).longValue());
  assertEquals(2L,((Number)row.get("quantity_returned")).longValue());
  assertEquals("0.8000",row.get("acceptedShare"));
  assertFalse(row.containsKey("score"));
  // other facility: empty reports, and unauthorised actor denied
  assertTrue(((List<?>)g.budgetCommitments(foreign("m21:read")).get("budgets")).isEmpty());
  assertTrue(((List<?>)g.budgetCommitments(foreign("m21:read")).get("commitments")).isEmpty());
  assertTrue(((List<?>)g.supplierPerformance(foreign("m21:read")).get("suppliers")).isEmpty());
  denied("capability_denied",()->g.budgetCommitments(actor(clerk,cell,facility,"m21:order")));
  denied("capability_denied",()->g.supplierPerformance(actor(clerk,cell,facility,"m21:order")));
  denied("capability_denied",()->g.compare(actor(clerk,cell,facility,"m21:order"),ordered.id()));
  // drift detection: a commitment total that disagrees with the budget is flagged, not hidden
  admin().update("ALTER TABLE synqoria_operations.procurement_budgets DISABLE TRIGGER m21_budget_monotonic");
  try{
   admin().update("UPDATE synqoria_operations.procurement_budgets SET committed_minor=committed_minor+1 WHERE cost_centre=? AND cell_id=?",centre,cell);
   var drift=((List<Map<String,Object>>)g.budgetCommitments(officer()).get("budgets")).stream().filter(m->centre.equals(m.get("cost_centre"))).findFirst().orElseThrow();
   assertEquals(Boolean.FALSE,drift.get("reconciled"));
  }finally{
   admin().update("UPDATE synqoria_operations.procurement_budgets SET committed_minor=committed_minor-1 WHERE cost_centre=? AND cell_id=?",centre,cell);
   admin().update("ALTER TABLE synqoria_operations.procurement_budgets ENABLE TRIGGER m21_budget_monotonic");
  }
 }

 @Test void externalSeamsAreFailClosedAndWriteNothing(){
  ready();var s=store();var jdbc=new JdbcTemplate(ds);var g=new ProcurementGovernanceService(s,jdbc,new ProcurementService(s,jdbc));
  var st=g.integrationStatus(officer());
  assertEquals(Set.of("E_INVOICE","ERP","CREDIT_NOTE"),st.keySet());
  assertTrue(st.values().stream().allMatch("NOT_CONNECTED_FAIL_CLOSED"::equals));
  long outboxBefore=count("outbox"),auditBefore=count("audit_events");
  for(String seam:List.of("E_INVOICE","ERP","CREDIT_NOTE"))
   denied("external_integration_not_connected",()->g.dispatch(officer(),seam));
  denied("not_found",()->g.dispatch(officer(),"SWIFT"));
  denied("capability_denied",()->g.dispatch(actor(clerk,cell,facility,"m21:read"),"ERP"));
  assertEquals(outboxBefore,count("outbox"));
  assertEquals(auditBefore,count("audit_events"));
  assertEquals(503,new OperationsErrors().denied(new WorkflowViolation("external_integration_not_connected")).getStatusCode().value());
 }

 @Test void concurrentPolicyWritersNeverProduceDuplicateOrSkippedVersions() throws Exception{
  ready();
  UUID c=UUID.randomUUID(),f=UUID.randomUUID();
  var s=store();var jdbc=new JdbcTemplate(ds);var g=new ProcurementGovernanceService(s,jdbc,new ProcurementService(s,jdbc));
  int n=8;
  var pool=Executors.newFixedThreadPool(n);
  var start=new CountDownLatch(1);
  List<Future<String>> out=new ArrayList<>();
  for(int i=0;i<n;i++){
   int v=i+1;
   out.add(pool.submit(()->{
    start.await();
    try{g.setPolicy(actor(UUID.randomUUID(),c,f,"m21:configure","m21:read"),
      new ProcurementGovernanceService.PolicyRequest(v,"Synthetic concurrent "+v,UUID.randomUUID()));return "ok";}
    catch(WorkflowViolation e){return e.getMessage();}
   }));
  }
  start.countDown();
  int ok=0;
  for(var fu:out){String r=fu.get(30,TimeUnit.SECONDS);if(r.equals("ok"))ok++;else assertEquals("concurrent_conflict",r);}
  pool.shutdown();
  assertTrue(ok>=1);
  var versions=admin().queryForList("SELECT version FROM synqoria_operations.procurement_policy WHERE cell_id=? AND facility_id=? ORDER BY version",Integer.class,c,f);
  assertEquals(ok,versions.size());
  for(int i=0;i<versions.size();i++)assertEquals(i+1,versions.get(i)); // contiguous, no duplicates
 }
}
