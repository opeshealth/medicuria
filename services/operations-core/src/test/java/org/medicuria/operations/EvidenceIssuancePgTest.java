package org.medicuria.operations;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** Governed evidence issuance on real PostgreSQL with restricted runtime and issuer logins. Synthetic data only. */
final class EvidenceIssuancePgTest {
 private static final UUID CELL=UUID.fromString("7a000000-0000-4000-8000-0000000000a1");
 private static final UUID FAC=UUID.fromString("7b000000-0000-4000-8000-0000000000a2");
 private static final UUID FAC2=UUID.fromString("7b000000-0000-4000-8000-0000000000b2");
 private static final UUID MAKER=UUID.fromString("7c000000-0000-4000-8000-0000000000a3");
 private static final UUID REQUESTER=UUID.fromString("7d000000-0000-4000-8000-0000000000a4");
 private static final UUID ISSUER=UUID.fromString("7e000000-0000-4000-8000-0000000000a5");
 private static final String DIGEST="c".repeat(64);
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private DataSource ds(String prefix){return new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_"+prefix+"JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_"+(prefix.isEmpty()?"DB_":prefix)+"USER"),System.getenv("MEDICURIA_OPS_TEST_"+(prefix.isEmpty()?"DB_":prefix)+"PASSWORD"));}
 private JdbcTemplate admin(){return new JdbcTemplate(ds("ADMIN_"));}
 private JdbcTemplate runtimeJdbc(){return new JdbcTemplate(ds(""));}
 private JdbcTemplate issuerJdbc(){return new JdbcTemplate(ds("ISSUER_"));}
 private OperationsStore store(){var r=ds("");return new OperationsStore(new JdbcTemplate(r),JsonMapper.builder().build(),
  new DataSourceTransactionManager(r),"medicuria_operations_runtime");}
 private EvidenceIssuanceService service(){return new EvidenceIssuanceService(new EvidenceIssuerGateway(ds("ISSUER_")),JsonMapper.builder().build());}
 private static OperationWorkflow.Actor actor(UUID id,UUID fac,String...p){return new OperationWorkflow.Actor(id,CELL,fac,Set.of(p));}
 private final OperationWorkflow.Actor maker=actor(MAKER,FAC,"m29:create","m29:read","m31:create","m22:create","m23:create","m29:evidence_request","m29:evidence_issue");
 private final OperationWorkflow.Actor requester=actor(REQUESTER,FAC,"m29:review","m29:publish","m29:evidence_request","m31:evidence_request","m22:evidence_request","m23:evidence_request","m31:sign","m22:release","m23:commission");
 private final OperationWorkflow.Actor issuer=actor(ISSUER,FAC,"m29:evidence_issue","m31:evidence_issue","m22:evidence_issue","m23:evidence_issue","m29:review","m29:publish");

 private static void denied(String expected,org.junit.jupiter.api.function.Executable call){
  assertEquals(expected,assertThrows(WorkflowViolation.class,call).getMessage());
 }
 private EvidenceIssuanceService.EvidenceRequest req(String action,long version,String kind,String ref){
  return new EvidenceIssuanceService.EvidenceRequest(action,version,kind,ref,"synthetic-issuer",DIGEST,
   Instant.now().minusSeconds(60).toString(),Instant.now().plusSeconds(3600).toString(),UUID.randomUUID());
 }
 private static EvidenceIssuanceService.EvidenceDecision issue(){return new EvidenceIssuanceService.EvidenceDecision("ISSUE",null,UUID.randomUUID());}
 private OperationWorkflow.Item reviewedConfig(OperationsStore s){
  var c=s.create(maker,"M29",new OperationsApi.NewItem("CONFIGURATION",Map.of("title","Issuance","locationRef","ISS-"+UUID.randomUUID(),
   "schemaVersion","v1","changeImpact","Directory"),UUID.randomUUID()));
  return s.transition(requester,"M29",c.id(),new OperationsApi.TransitionItem("REVIEW",1,Map.of(),UUID.randomUUID()));
 }
 private UUID id(Map<String,Object> row){return (UUID)row.get("request_id");}
 private long audits(UUID item,String action){return admin().queryForObject(
  "SELECT count(*) FROM medicuria_operations.audit_events a JOIN medicuria_operations.outbox o ON o.event_id=a.event_id WHERE a.item_id=? AND a.action=?",Long.class,item,action);}

 /** This hospital chose that the records office approves the impact; as installed the publisher confirms it (M29 approval_covers_impact). */
 private void recordsOfficeApprovesImpact(){admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M29','approval_covers_impact','0'::jsonb,?) ON CONFLICT DO NOTHING",CELL,FAC,ISSUER);}
 @Test void m29PublishCompletesThroughRequestAndIndependentIssueWithAuditAndReplay(){
  ready();recordsOfficeApprovesImpact();var s=store();var e=service();var c=reviewedConfig(s);
  denied("trusted_evidence_required",()->s.transition(issuer,"M29",c.id(),new OperationsApi.TransitionItem("PUBLISH",c.version(),Map.of(),UUID.randomUUID())));
  var r=req("PUBLISH",c.version(),"impact_approved","IMPACT-"+c.id());
  var pending=e.request(requester,"M29",c.id(),r);
  assertEquals("PENDING",pending.get("state"));
  assertEquals(id(pending),id(e.request(requester,"M29",c.id(),r)),"same command replays");
  assertEquals(1,audits(c.id(),"EVIDENCE_REQUESTED"));
  var d=issue();
  var issued=e.decide(issuer,"M29",c.id(),id(pending),d);
  assertEquals("ISSUED",issued.get("state"));assertNotNull(issued.get("evidence_id"));
  assertEquals("ISSUED",e.decide(issuer,"M29",c.id(),id(pending),d).get("state"),"same decision replays");
  assertEquals(1,audits(c.id(),"EVIDENCE_ISSUED"));
  assertEquals(ISSUER,admin().queryForObject("SELECT approver_id FROM medicuria_operations.external_evidence WHERE item_id=?",UUID.class,c.id()));
  var published=s.transition(issuer,"M29",c.id(),new OperationsApi.TransitionItem("PUBLISH",c.version(),Map.of(),UUID.randomUUID()));
  assertEquals("PUBLISHED",published.status());
  denied("evidence_request_already_decided",()->e.decide(issuer,"M29",c.id(),id(pending),issue()));
 }
 @Test void m31SignAndM22AndM23EvidenceStepsAreIssuable(){
  ready();var s=store();var e=service();
  var doc=s.create(maker,"M31",new OperationsApi.NewItem("DOCUMENT",Map.of("title","Doc"),UUID.randomUUID()));
  var signing=e.request(requester,"M31",doc.id(),req("SIGN",doc.version(),"verified_signature","SIG-1"));
  assertEquals("ISSUED",e.decide(issuer,"M31",doc.id(),id(signing),issue()).get("state"));
  var stock=s.create(maker,"M22",new OperationsApi.NewItem("STOCK_ITEM",Map.of("title","Bin","sku","S-1","lot","L1","bin","B1","unit","piece",
   "quantity",1,"receiptRef","GRN-1","stockClass","GENERAL_SUPPLIES"),UUID.randomUUID()));
  var qc=e.request(requester,"M22",stock.id(),req("RELEASE",stock.version(),"stock_qc","QC-1"));
  e.decide(issuer,"M22",stock.id(),id(qc),issue());
  var receipt=e.request(requester,"M22",stock.id(),req("RECEIVE_STOCK",stock.version(),"stock_receipt","GRN-1"));
  assertEquals("ISSUED",e.decide(issuer,"M22",stock.id(),id(receipt),issue()).get("state"));
  var released=s.transition(requester,"M22",stock.id(),new OperationsApi.TransitionItem("RELEASE",stock.version(),Map.of(),UUID.randomUUID()));
  assertEquals("AVAILABLE",released.status());
  var asset=s.create(maker,"M23",new OperationsApi.NewItem("ASSET",Map.of("title","Pump","serial","SER-001","locationRef","W1","inspectionRef","INSP-1"),UUID.randomUUID()));
  var insp=e.request(requester,"M23",asset.id(),req("COMMISSION",asset.version(),"biomed_inspection","INSP-1"));
  e.decide(issuer,"M23",asset.id(),id(insp),issue());
  assertEquals("COMMISSIONED",s.transition(requester,"M23",asset.id(),new OperationsApi.TransitionItem("COMMISSION",asset.version(),Map.of(),UUID.randomUUID())).status());
  var cal=e.request(requester,"M23",asset.id(),req("RECORD_CALIBRATION",asset.version()+1,"calibration_safe","CAL-1"));
  assertEquals("ISSUED",e.decide(issuer,"M23",asset.id(),id(cal),issue()).get("state"));
 }
 @Test void wrongRoleAndSelfIssueAreRefused(){
  ready();var s=store();var e=service();var c=reviewedConfig(s);
  var req=req("PUBLISH",c.version(),"impact_approved","IMPACT-SELF-"+c.id());
  denied("capability_denied",()->e.request(actor(REQUESTER,FAC,"m29:review"),"M29",c.id(),req));
  denied("evidence_self_issue_denied",()->e.request(maker,"M29",c.id(),req));
  var pending=e.request(requester,"M29",c.id(),req);
  denied("capability_denied",()->e.decide(requester,"M29",c.id(),id(pending),issue()));
  var both=actor(REQUESTER,FAC,"m29:evidence_issue");
  denied("maker_checker_denied",()->e.decide(both,"M29",c.id(),id(pending),issue()));
  denied("evidence_self_issue_denied",()->e.decide(maker,"M29",c.id(),id(pending),issue()));
  assertEquals("PENDING",admin().queryForObject("SELECT state FROM medicuria_operations.evidence_issuance_requests WHERE request_id=?",String.class,id(pending)));
  assertEquals(0,admin().queryForObject("SELECT count(*) FROM medicuria_operations.external_evidence WHERE item_id=?",Long.class,c.id()));
 }
 @Test void evidenceMustFitTheWorkflowAndTheCurrentVersion(){
  ready();var s=store();var e=service();var c=reviewedConfig(s);
  denied("evidence_not_applicable",()->e.request(requester,"M29",c.id(),req("PUBLISH",c.version(),"verified_signature","X-1")));
  denied("evidence_not_applicable",()->e.request(requester,"M29",c.id(),req("ROLLBACK",c.version(),"impact_approved","X-2")));
  denied("stale_version",()->e.request(requester,"M29",c.id(),req("PUBLISH",c.version()+1,"impact_approved","X-3")));
  denied("invalid_evidence_request",()->e.request(requester,"M29",c.id(),new EvidenceIssuanceService.EvidenceRequest("PUBLISH",c.version(),
   "impact_approved","X-4","iss","not-hex",Instant.now().toString(),Instant.now().plusSeconds(60).toString(),UUID.randomUUID())));
  denied("invalid_evidence_request",()->e.request(requester,"M29",c.id(),new EvidenceIssuanceService.EvidenceRequest("PUBLISH",c.version(),
   "impact_approved","X-5","iss",DIGEST,Instant.now().plusSeconds(60).toString(),Instant.now().toString(),UUID.randomUUID())));
  var pending=e.request(requester,"M29",c.id(),req("PUBLISH",c.version(),"impact_approved","X-6"));
  admin().update("UPDATE medicuria_operations.items SET version=version+1 WHERE id=?",c.id());
  denied("evidence_item_version_changed",()->e.decide(issuer,"M29",c.id(),id(pending),issue()));
  denied("evidence_reject_reason_required",()->e.decide(issuer,"M29",c.id(),id(pending),new EvidenceIssuanceService.EvidenceDecision("REJECT"," ",UUID.randomUUID())));
  assertEquals("REJECTED",e.decide(issuer,"M29",c.id(),id(pending),new EvidenceIssuanceService.EvidenceDecision("REJECT","Superseded draft",UUID.randomUUID())).get("state"));
  assertEquals(1,audits(c.id(),"EVIDENCE_REJECTED"));
 }
 @Test void crossFacilityIsConcealed(){
  ready();var s=store();var e=service();var c=reviewedConfig(s);
  var other=actor(REQUESTER,FAC2,"m29:evidence_request","m29:evidence_issue");
  denied("not_found",()->e.request(other,"M29",c.id(),req("PUBLISH",c.version(),"impact_approved","CF-1")));
  var pending=e.request(requester,"M29",c.id(),req("PUBLISH",c.version(),"impact_approved","CF-2"));
  var otherIssuer=actor(ISSUER,FAC2,"m29:evidence_issue");
  denied("not_found",()->e.decide(otherIssuer,"M29",c.id(),id(pending),issue()));
 }
 @Test void runtimeRoleCannotWriteEvidenceOrReadRequests(){
  ready();var s=store();var e=service();var c=reviewedConfig(s);var r=runtimeJdbc();
  e.request(requester,"M29",c.id(),req("PUBLISH",c.version(),"impact_approved","RT-1"));
  assertThrows(DataAccessException.class,()->r.update("INSERT INTO medicuria_operations.external_evidence(evidence_id,cell_id,facility_id,item_id,for_action,"+
   "expected_version,evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) VALUES(?,?,?,?,'PUBLISH',?,'impact_approved','F','F',?,now(),now()+interval '1 day',repeat('a',64))",
   UUID.randomUUID(),CELL,FAC,c.id(),c.version(),ISSUER));
  assertThrows(DataAccessException.class,()->r.queryForObject("SELECT count(*) FROM medicuria_operations.evidence_issuance_requests",Long.class));
 }
 @Test void issuerLoginCannotBypassTheRequestLedgerOrEditDecidedRows(){
  ready();var s=store();var e=service();var c=reviewedConfig(s);var i=issuerJdbc();
  var pending=e.request(requester,"M29",c.id(),req("PUBLISH",c.version(),"impact_approved","BY-1"));
  var tx=new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(i.getDataSource()));
  String insert="INSERT INTO medicuria_operations.external_evidence(evidence_id,cell_id,facility_id,item_id,for_action,expected_version,evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) "+
   "SELECT ?,cell_id,facility_id,item_id,for_action,expected_version,evidence_kind,external_ref,issuer_ref,?,valid_from,valid_until,digest_sha256 FROM medicuria_operations.evidence_issuance_requests WHERE request_id=?";
  var noLedger=assertThrows(DataAccessException.class,()->tx.executeWithoutResult(t->{scope(i);
   i.update("INSERT INTO medicuria_operations.external_evidence(evidence_id,cell_id,facility_id,item_id,for_action,expected_version,evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) "+
    "VALUES(?,?,?,?,'PUBLISH',?,'impact_approved','NOREQ','forged',?,now(),now()+interval '1 day',repeat('a',64))",UUID.randomUUID(),CELL,FAC,c.id(),c.version(),ISSUER);}));
  assertTrue(String.valueOf(noLedger.getMessage()).contains("evidence_requires_independent_request"));
  var self=assertThrows(DataAccessException.class,()->tx.executeWithoutResult(t->{scope(i);i.update(insert,UUID.randomUUID(),REQUESTER,id(pending));}));
  assertTrue(String.valueOf(self.getMessage()).contains("evidence_requires_independent_request"));
  var creator=assertThrows(DataAccessException.class,()->tx.executeWithoutResult(t->{scope(i);i.update(insert,UUID.randomUUID(),MAKER,id(pending));}));
  assertTrue(String.valueOf(creator.getMessage()).contains("evidence_requires_independent_request"));
  e.decide(issuer,"M29",c.id(),id(pending),issue());
  var edit=assertThrows(DataAccessException.class,()->tx.executeWithoutResult(t->{scope(i);
   i.update("UPDATE medicuria_operations.evidence_issuance_requests SET decision_reason='changed' WHERE request_id=?",id(pending));}));
  assertTrue(String.valueOf(edit.getMessage()).contains("evidence_request_immutable"));
  assertThrows(DataAccessException.class,()->tx.executeWithoutResult(t->{scope(i);
   i.update("DELETE FROM medicuria_operations.evidence_issuance_requests WHERE request_id=?",id(pending));}));
  assertThrows(DataAccessException.class,()->tx.executeWithoutResult(t->{scope(i);
   i.update("UPDATE medicuria_operations.items SET version=version WHERE id=?",c.id());}));
 }
 private void scope(JdbcTemplate i){
  i.queryForList("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)",CELL.toString(),FAC.toString());
 }
 @Test void concurrentDecisionsIssueExactlyOnce() throws Exception{
  ready();var s=store();var e=service();var c=reviewedConfig(s);
  var pending=e.request(requester,"M29",c.id(),req("PUBLISH",c.version(),"impact_approved","RACE-1"));
  var pool=Executors.newFixedThreadPool(2);var gate=new CountDownLatch(1);
  var out=new ArrayList<Future<Object>>();
  for(int n=0;n<2;n++)out.add(pool.submit(()->{gate.await();
   try{return service().decide(issuer,"M29",c.id(),id(pending),issue());}catch(WorkflowViolation x){return x;}}));
  gate.countDown();
  int wins=0,losses=0;
  for(var f:out){var r=f.get(30,TimeUnit.SECONDS);if(r instanceof WorkflowViolation v){assertEquals("evidence_request_already_decided",v.getMessage());losses++;}else wins++;}
  pool.shutdown();assertEquals(1,wins);assertEquals(1,losses);
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.external_evidence WHERE item_id=?",Long.class,c.id()));
 }
 @Test void unconfiguredIssuerFailsClosed(){
  var unconfigured=new EvidenceIssuanceService(new EvidenceIssuerGateway(null),JsonMapper.builder().build());
  denied("evidence_issuer_not_configured",()->unconfigured.request(requester,"M29",UUID.randomUUID(),req("PUBLISH",1,"impact_approved","U-1")));

 }
}
