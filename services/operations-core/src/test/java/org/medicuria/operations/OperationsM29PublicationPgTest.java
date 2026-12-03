package org.medicuria.operations;

import java.time.Instant;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Real disposable PostgreSQL 18.6 cross-domain lifecycle and safety integration.
 * No fabricated hospital credential, clinical record, actual third-party delivery
 * or production acceptance is implied by these synthetic test fixtures.
 */
final class OperationsM29PublicationPgTest {
 private static final UUID CELL=UUID.fromString("69000000-0000-4000-8000-000000000001");
 private static final UUID FAC=UUID.fromString("69100000-0000-4000-8000-000000000002");
 private static final UUID A=UUID.fromString("69200000-0000-4000-8000-000000000003");
 private static final UUID B=UUID.fromString("69300000-0000-4000-8000-000000000004");
 private static final UUID DRIVER=UUID.fromString("65000000-0000-4000-8000-000000000005");
 private DataSource runtime(){return new DriverManagerDataSource(
  System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),
  System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private OperationsStore store(){
  DataSource ds=runtime();
  return new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),
   new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
 }
 private OperationWorkflow.Actor actor(UUID id,String...permissions){
  return new OperationWorkflow.Actor(id,CELL,FAC,Set.of(permissions));
 }
 private static Map<String,Object> data(Object...values){
  if(values.length%2!=0)throw new IllegalArgumentException("pairs_required");
  Map<String,Object> out=new LinkedHashMap<>();
  for(int i=0;i<values.length;i+=2)out.put((String)values[i],values[i+1]);
  return out;
 }
 private OperationWorkflow.Item create(OperationsStore s,String m,String recordType,
                                      OperationWorkflow.Actor actor,Map<String,Object>fields){
  return s.create(actor,m,new OperationsApi.NewItem(recordType,fields,UUID.randomUUID()));
 }
 private OperationWorkflow.Item next(OperationsStore s,String m,OperationWorkflow.Item item,
                      String action,OperationWorkflow.Actor actor,Map<String,Object>fields){
  return s.transition(actor,m,item.id(),
   new OperationsApi.TransitionItem(action,item.version(),fields,UUID.randomUUID()));
 }
 private void evidence(UUID item,String action,long version,String kind,String reference){
  admin().update("INSERT INTO medicuria_operations.external_evidence " +
   "(evidence_id,cell_id,facility_id,item_id,for_action,expected_version,evidence_kind," +
   "external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) " +
   "VALUES(?,?,?,?,?,?,?,?,?,?,clock_timestamp()-interval '1 minute'," +
   "clock_timestamp()+interval '1 hour',repeat('b',64))",
   UUID.randomUUID(),CELL,FAC,item,action,version,kind,reference,"external-protocol-synthetic",B);
 }
 private long count(String table,UUID item){
  // Table is a fixed test-only literal selected by test source.
  return admin().queryForObject("SELECT count(*) FROM medicuria_operations."+table+" WHERE item_id=?",
   Long.class,item);
 }
 private static void ready(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
 }
 private OperationWorkflow.Item publish(OperationsStore s,String key,String effective,
   OperationWorkflow.Actor maker,OperationWorkflow.Actor reviewer){
  Map<String,Object> f=data("title","Config "+key,"locationRef",key,"schemaVersion","v1",
   "changeImpact","Directory and referrals");
  if(effective!=null)f.put("effectiveAt",effective);
  var c=create(s,"M29","CONFIGURATION",maker,f);
  c=next(s,"M29",c,"REVIEW",reviewer,Map.of());
  evidence(c.id(),"PUBLISH",2,"impact_approved","IMPACT-"+key);
  return next(s,"M29",c,"PUBLISH",reviewer,Map.of());
 }
 @Test void m29PublicationRecordsEffectiveDateImpactAndIsImmutableAtTheDatabase(){
  ready();var s=store();var maker=actor(A,"m29:create","m29:supersede","m29:read");
  var reviewer=actor(B,"m29:review","m29:publish","m29:rollback");
  var c=publish(s,"LOC-IMM-1","2031-01-01T00:00:00Z",maker,reviewer);
  var row=admin().queryForMap("SELECT effective_at,change_impact,publication_kind FROM "+
   "medicuria_operations.facility_publications WHERE item_id=?",c.id());
  assertEquals(Instant.parse("2031-01-01T00:00:00Z"),((java.sql.Timestamp)row.get("effective_at")).toInstant());
  assertEquals("Directory and referrals",row.get("change_impact"));
  assertEquals("PUBLISH",row.get("publication_kind"));
  DataSource rds=runtime();
  var rt=new JdbcTemplate(rds);
  var tx=new org.springframework.transaction.support.TransactionTemplate(
   new DataSourceTransactionManager(rds));
  for(String sql:new String[]{"UPDATE medicuria_operations.facility_publications SET content_digest=repeat('c',64)",
    "UPDATE medicuria_operations.facility_publications SET effective_at=now()",
    "DELETE FROM medicuria_operations.facility_publications"}){
   assertThrows(RuntimeException.class,()->tx.executeWithoutResult(st->{
    rt.queryForList("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)",
     CELL.toString(),FAC.toString());
    rt.update(sql+" WHERE item_id='"+c.id()+"'");}),sql);
  }
  assertEquals(0,admin().queryForObject("SELECT count(*) FROM medicuria_operations.facility_publications "+
   "WHERE item_id=? AND content_digest=repeat('c',64)",Long.class,c.id()));
 }
 @Test void renumberedMigrationIsANoOpOnDatabasesThatAlreadyAppliedItAndRefusesPartialSchema() throws Exception{
  ready();var s=store();var published=publish(s,"RENUM-"+UUID.randomUUID(),null,
   actor(A,"m29:create"),actor(B,"m29:review","m29:publish"));
  var sql=java.nio.file.Files.readString(java.nio.file.Path.of("db/migration/V031__m29_publication_effective_dating_immutability.sql"));
  String select="SELECT effective_at,published_at FROM medicuria_operations.facility_publications WHERE item_id=?";
  var before=admin().queryForMap(select,published.id());
  admin().execute(sql);
  assertEquals(before,admin().queryForMap(select,published.id()));
  // Dropping one artifact makes the schema partial: the migration must refuse, not repair silently.
  admin().execute("BEGIN;DROP TRIGGER facility_publication_immutable ON medicuria_operations.facility_publications;COMMIT;");
  try{
   var failure=assertThrows(Exception.class,()->admin().execute(sql));
   assertTrue(String.valueOf(failure.getMessage()).contains("partial M29"),String.valueOf(failure.getMessage()));
  }finally{
   admin().execute("CREATE TRIGGER facility_publication_immutable BEFORE UPDATE OR DELETE ON medicuria_operations.facility_publications "+
    "FOR EACH ROW EXECUTE FUNCTION medicuria_operations.facility_publication_immutable()");
  }
 }
 @Test void m29RejectsMissingImpactBadEffectiveDateAndKeyCollision(){
  ready();var s=store();var maker=actor(A,"m29:create","m29:supersede");
  var reviewer=actor(B,"m29:review","m29:publish","m29:rollback");
  var noImpact=create(s,"M29","CONFIGURATION",maker,data("title","x","locationRef","LOC-BAD-1","schemaVersion","v1"));
  assertThrows(WorkflowViolation.class,()->next(s,"M29",noImpact,"REVIEW",reviewer,Map.of()));
  var bad=create(s,"M29","CONFIGURATION",maker,data("title","x","locationRef","LOC-BAD-2","schemaVersion","v1",
   "changeImpact","i","effectiveAt","not-a-date"));
  var bd=next(s,"M29",bad,"REVIEW",reviewer,Map.of());
  evidence(bd.id(),"PUBLISH",2,"impact_approved","IMPACT-BAD-2");
  assertThrows(WorkflowViolation.class,()->next(s,"M29",bd,"PUBLISH",reviewer,Map.of()));
  var first=publish(s,"LOC-COL-1","2031-03-01T00:00:00Z",maker,reviewer);
  var second=create(s,"M29","CONFIGURATION",maker,data("title","y","locationRef","LOC-COL-1","schemaVersion","v2",
   "changeImpact","i","effectiveAt","2031-04-01T00:00:00Z"));
  var sec=next(s,"M29",second,"REVIEW",reviewer,Map.of());
  evidence(sec.id(),"PUBLISH",2,"impact_approved","IMPACT-COL-2");
  var ex=assertThrows(WorkflowViolation.class,()->next(s,"M29",sec,"PUBLISH",reviewer,Map.of()));
  assertTrue(ex.getMessage().contains("configuration_key_currently_published"));
  next(s,"M29",first,"SUPERSEDE",maker,Map.of());
  var published=next(s,"M29",sec,"PUBLISH",reviewer,Map.of());
  assertEquals("PUBLISHED",published.status());
  var early=create(s,"M29","CONFIGURATION",maker,data("title","z","locationRef","LOC-COL-1","schemaVersion","v3",
   "changeImpact","i","effectiveAt","2030-01-01T00:00:00Z"));
  var er=next(s,"M29",early,"REVIEW",reviewer,Map.of());
  evidence(er.id(),"PUBLISH",2,"impact_approved","IMPACT-COL-3");
  next(s,"M29",published,"SUPERSEDE",maker,Map.of());
  var ex2=assertThrows(WorkflowViolation.class,()->next(s,"M29",er,"PUBLISH",reviewer,Map.of()));
  assertTrue(ex2.getMessage().contains("effective_date_precedes_prior_publication"));
 }
 @Test void m29RollbackRepublishesSupersededVersionWithLineageAndRespectsKeyHolder(){
  ready();var s=store();var maker=actor(A,"m29:create","m29:supersede");
  var reviewer=actor(B,"m29:review","m29:publish","m29:rollback");
  var v1=publish(s,"LOC-RB-1","2031-05-01T00:00:00Z",maker,reviewer);
  v1=next(s,"M29",v1,"SUPERSEDE",maker,Map.of());
  var v2=publish(s,"LOC-RB-1","2031-06-01T00:00:00Z",maker,reviewer);
  var held=v1;
  evidence(held.id(),"ROLLBACK",held.version(),"impact_approved","IMPACT-RB-HELD");
  var ex=assertThrows(WorkflowViolation.class,()->next(s,"M29",held,"ROLLBACK",reviewer,Map.of()));
  assertTrue(ex.getMessage().contains("configuration_key_currently_published"));
  assertThrows(WorkflowViolation.class,()->next(s,"M29",held,"ROLLBACK",maker,Map.of()));
  next(s,"M29",v2,"SUPERSEDE",maker,Map.of());
  v1=next(s,"M29",held,"ROLLBACK",reviewer,Map.of());
  assertEquals("PUBLISHED",v1.status());
  var rows=admin().queryForList("SELECT publication_id,publication_kind,rollback_of,superseded_at FROM "+
   "medicuria_operations.facility_publications WHERE item_id=? ORDER BY item_version",v1.id());
  assertEquals(2,rows.size());
  assertEquals("ROLLBACK",rows.get(1).get("publication_kind"));
  assertEquals(rows.get(0).get("publication_id"),rows.get(1).get("rollback_of"));
  assertNull(rows.get(1).get("superseded_at"));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.facility_publications "+
   "WHERE config_key='LOC-RB-1' AND superseded_at IS NULL",Long.class));
 }
}
