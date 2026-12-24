package org.medicuria.operations;

import java.time.Instant;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/**
 * M29 atomic supersession, concurrency, effective-dating reads and cross-facility isolation on a
 * real disposable PostgreSQL. Synthetic fixtures only; no hospital acceptance is implied.
 */
final class OperationsM29SupersessionPgTest {
 private static final UUID CELL=UUID.fromString("69000000-0000-4000-8000-0000000000a1");
 private static final UUID FAC=UUID.fromString("69100000-0000-4000-8000-0000000000a2");
 private static final UUID FAC2=UUID.fromString("69100000-0000-4000-8000-0000000000b2");
 private static final UUID A=UUID.fromString("69200000-0000-4000-8000-0000000000a3");
 private static final UUID B=UUID.fromString("69300000-0000-4000-8000-0000000000a4");
 private DataSource ds;
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private DataSource runtime(){
  if(ds==null)ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
   System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  return ds;
 }
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private OperationsStore store(){
  return new OperationsStore(new JdbcTemplate(runtime()),JsonMapper.builder().build(),
   new DataSourceTransactionManager(runtime()),"medicuria_operations_runtime");
 }
 private M29InForceService reads(OperationsStore s){return new M29InForceService(s,new JdbcTemplate(runtime()));}
 private OperationWorkflow.Actor actor(UUID facility,UUID id,String...p){return new OperationWorkflow.Actor(id,CELL,facility,Set.of(p));}
 private final OperationWorkflow.Actor maker=actor(FAC,A,"m29:create","m29:supersede","m29:read");
 private final OperationWorkflow.Actor reviewer=actor(FAC,B,"m29:review","m29:publish","m29:rollback","m29:read");
 private OperationWorkflow.Item create(OperationsStore s,OperationWorkflow.Actor who,String key,String ver,String eff){
  Map<String,Object> f=new LinkedHashMap<>(Map.of("title","Config "+key,"locationRef",key,"schemaVersion",ver,"changeImpact","Directory"));
  if(eff!=null)f.put("effectiveAt",eff);
  return s.create(who,"M29",new OperationsApi.NewItem("CONFIGURATION",f,UUID.randomUUID()));
 }
 private OperationWorkflow.Item next(OperationsStore s,OperationWorkflow.Item i,String action,OperationWorkflow.Actor who,Map<String,Object> f){
  return s.transition(who,"M29",i.id(),new OperationsApi.TransitionItem(action,i.version(),f,UUID.randomUUID()));
 }
 private void evidence(UUID facility,UUID item,String action,long version){
  admin().update("INSERT INTO medicuria_operations.external_evidence (evidence_id,cell_id,facility_id,item_id,for_action,"+
   "expected_version,evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,'impact_approved',?,'external-protocol-synthetic',?,clock_timestamp()-interval '1 minute',"+
   "clock_timestamp()+interval '1 hour',repeat('b',64))",UUID.randomUUID(),CELL,facility,item,action,version,"IMPACT-"+item,B);
 }
 private OperationWorkflow.Item reviewed(OperationsStore s,String key,String ver,String eff){
  var c=next(s,create(s,maker,key,ver,eff),"REVIEW",reviewer,Map.of());
  evidence(FAC,c.id(),"PUBLISH",c.version());
  return c;
 }
 private OperationWorkflow.Item publish(OperationsStore s,String key,String ver,String eff,UUID supersedes){
  var c=reviewed(s,key,ver,eff);
  return next(s,c,"PUBLISH",reviewer,supersedes==null?Map.of():Map.of("supersedesRef",supersedes.toString()));
 }
 private long current(String key){return admin().queryForObject(
  "SELECT count(*) FROM medicuria_operations.facility_publications WHERE cell_id=? AND config_key=? AND superseded_at IS NULL",Long.class,CELL,key);}
 private static String uniq(String p){return p+"-"+UUID.randomUUID().toString().substring(0,8);}

 @Test void publishAtomicallySupersedesPreviousWithAuditAndOutboxForBoth(){
  ready();var s=store();String key=uniq("ATOM");
  var v1=publish(s,key,"v1","2031-01-01T00:00:00Z",null);
  var v2=publish(s,key,"v2","2031-06-01T00:00:00Z",v1.id());
  assertEquals("PUBLISHED",v2.status());
  var old=admin().queryForMap("SELECT status,version FROM medicuria_operations.items WHERE id=?",v1.id());
  assertEquals("SUPERSEDED",old.get("status"));assertEquals(v1.version()+1,((Number)old.get("version")).longValue());
  assertEquals(1,current(key));
  var pubs=admin().queryForList("SELECT publication_id,item_id,superseded_at,superseded_by FROM medicuria_operations.facility_publications WHERE config_key=? ORDER BY published_at",key);
  assertEquals(2,pubs.size());
  assertEquals(pubs.get(1).get("publication_id"),pubs.get(0).get("superseded_by"));
  assertNull(pubs.get(1).get("superseded_at"));
  for(var e:Map.of(v1.id(),"SUPERSEDE",v2.id(),"PUBLISH").entrySet()){
   long audit=admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events a JOIN medicuria_operations.outbox o ON o.event_id=a.event_id "+
    "WHERE a.item_id=? AND a.action=?",Long.class,e.getKey(),e.getValue());
   assertEquals(1,audit,"audit+outbox for "+e.getKey());
  }
  var sup=admin().queryForMap("SELECT from_status,to_status,actor_id FROM medicuria_operations.audit_events WHERE item_id=? AND action='SUPERSEDE'",v1.id());
  assertEquals("PUBLISHED",sup.get("from_status"));assertEquals("SUPERSEDED",sup.get("to_status"));assertEquals(B,sup.get("actor_id"));
 }
 /** This hospital chose that the records office approves the impact; as installed the publisher confirms it (M29 approval_covers_impact). */
 private void recordsOfficeApprovesImpact(){admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M29','approval_covers_impact','0'::jsonb,?) ON CONFLICT DO NOTHING",CELL,FAC,B);}
 @Test void atomicPathKeepsMakerCheckerEvidenceAndRollsBackEverythingOnFailure(){
  ready();recordsOfficeApprovesImpact();var s=store();String key=uniq("GUARD");
  var v1=publish(s,key,"v1","2031-01-01T00:00:00Z",null);
  // maker cannot publish own draft
  var c=create(s,maker,key,"v2","2031-02-01T00:00:00Z");
  var rev=next(s,c,"REVIEW",reviewer,Map.of());
  evidence(FAC,rev.id(),"PUBLISH",rev.version());
  assertThrows(WorkflowViolation.class,()->next(s,rev,"PUBLISH",maker,Map.of("supersedesRef",v1.id().toString())));
  // no impact_approved evidence
  var noEv=next(s,create(s,maker,key,"v3","2031-03-01T00:00:00Z"),"REVIEW",reviewer,Map.of());
  var ex=assertThrows(WorkflowViolation.class,()->next(s,noEv,"PUBLISH",reviewer,Map.of("supersedesRef",v1.id().toString())));
  assertTrue(ex.getMessage().contains("trusted_evidence_required"));
  // missing / wrong supersedesRef
  var e1=assertThrows(WorkflowViolation.class,()->next(s,rev,"PUBLISH",reviewer,Map.of()));
  assertTrue(e1.getMessage().contains("configuration_key_currently_published"));
  var e2=assertThrows(WorkflowViolation.class,()->next(s,rev,"PUBLISH",reviewer,Map.of("supersedesRef",UUID.randomUUID().toString())));
  assertTrue(e2.getMessage().contains("configuration_key_holder_changed"));
  // failing effective-date check AFTER the supersession ran must roll the supersession back
  var early=reviewed(s,key,"v4","2030-01-01T00:00:00Z");
  var e3=assertThrows(WorkflowViolation.class,()->next(s,early,"PUBLISH",reviewer,Map.of("supersedesRef",v1.id().toString())));
  assertTrue(e3.getMessage().contains("effective_date_precedes_prior_publication"));
  assertEquals("PUBLISHED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,v1.id()));
  assertEquals(1,current(key));
  assertEquals(0,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=? AND action='SUPERSEDE'",Long.class,v1.id()));
 }
 @Test void twoSimultaneousPublishesOfOneKeyExactlyOneWins() throws Exception{
  ready();var s=store();String key=uniq("RACE");
  var v1=publish(s,key,"v1","2031-01-01T00:00:00Z",null);
  var b=reviewed(s,key,"v2","2031-02-01T00:00:00Z");
  var c=reviewed(s,key,"v3","2031-02-01T00:00:00Z");
  var pool=Executors.newFixedThreadPool(2);var gate=new CountDownLatch(1);
  List<Future<Object>> out=new ArrayList<>();
  for(var item:List.of(b,c))out.add(pool.submit(()->{
   var mine=store();gate.await();
   try{return next(mine,item,"PUBLISH",reviewer,Map.of("supersedesRef",v1.id().toString()));}
   catch(WorkflowViolation e){return e;}
  }));
  gate.countDown();
  int wins=0,losses=0;
  for(var f:out){Object r=f.get(30,TimeUnit.SECONDS);if(r instanceof OperationWorkflow.Item)wins++;else{losses++;
   assertTrue(((WorkflowViolation)r).getMessage().contains("configuration_key_holder_changed"),String.valueOf(r));}}
  pool.shutdown();
  assertEquals(1,wins);assertEquals(1,losses);
  assertEquals(1,current(key));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=? AND action='SUPERSEDE'",Long.class,v1.id()));
 }
 @Test void rollbackOfKeyHeldByAnotherItemIsRejectedAndChangesNothing(){
  ready();var s=store();String key=uniq("HELD");
  var v1=publish(s,key,"v1","2031-01-01T00:00:00Z",null);
  var v2=publish(s,key,"v2","2031-02-01T00:00:00Z",v1.id());
  var v1now=s.one(maker,"M29",v1.id());
  assertEquals("SUPERSEDED",v1now.status());
  evidence(FAC,v1now.id(),"ROLLBACK",v1now.version());
  var ex=assertThrows(WorkflowViolation.class,()->next(s,v1now,"ROLLBACK",reviewer,Map.of()));
  assertTrue(ex.getMessage().contains("configuration_key_currently_published"));
  assertEquals("SUPERSEDED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,v1.id()));
  assertEquals("PUBLISHED",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,v2.id()));
  assertEquals(1,current(key));
 }
 @Test void inForceAnswersAcrossSupersessionWithdrawalAndRollbackWithPagination(){
  ready();var s=store();var r=reads(s);String key=uniq("EFF");
  var v1=publish(s,key,"v1","2031-01-01T00:00:00Z",null);
  var v2=publish(s,key,"v2","2031-06-01T00:00:00Z",v1.id());
  assertEquals(0,r.inForce(maker,"2030-12-31T00:00:00Z",key,null,10).publications().size());
  assertEquals(v1.id(),r.inForce(maker,"2031-03-01T00:00:00Z",key,null,10).publications().getFirst().get("item_id"));
  assertEquals(v2.id(),r.inForce(maker,"2031-07-01T00:00:00Z",key,null,10).publications().getFirst().get("item_id"));
  // v2 withdrawn before it ever started, then v1 rolled back
  var v2cur=s.one(maker,"M29",v2.id());
  next(s,v2cur,"SUPERSEDE",maker,Map.of());
  var v1cur=s.one(maker,"M29",v1.id());
  evidence(FAC,v1cur.id(),"ROLLBACK",v1cur.version());
  next(s,v1cur,"ROLLBACK",reviewer,Map.of());
  var at=r.inForce(maker,"2031-07-01T00:00:00Z",key,null,10).publications();
  assertEquals(1,at.size());assertEquals(v1.id(),at.getFirst().get("item_id"));assertEquals("ROLLBACK",at.getFirst().get("publication_kind"));
  assertEquals(0,r.inForce(maker,"2020-01-01T00:00:00Z",key,null,10).publications().size());
  // pagination: three keys, page size 2, keyset on config_key
  String p=uniq("PG");
  publish(s,p+"-A","v1",null,null);publish(s,p+"-B","v1",null,null);publish(s,p+"-C","v1",null,null);
  var page1=r.inForce(maker,null,null,p+"-",2); // afterKey below the prefix start
  var all=new ArrayList<String>();
  String after=p;int pages=0;
  do{var pg=r.inForce(maker,Instant.now().plusSeconds(5).toString(),null,after,2);
   assertTrue(pg.publications().size()<=2);
   for(var row:pg.publications())if(((String)row.get("config_key")).startsWith(p))all.add((String)row.get("config_key"));
   after=pg.nextAfterKey();pages++;
  }while(after!=null&&pages<500&&all.size()<3);
  assertEquals(List.of(p+"-A",p+"-B",p+"-C"),all);
  assertNotNull(page1);
  assertThrows(WorkflowViolation.class,()->r.inForce(maker,null,null,null,0));
  assertThrows(WorkflowViolation.class,()->r.inForce(maker,null,null,null,101));
  assertThrows(WorkflowViolation.class,()->r.inForce(maker,"not-a-date",null,null,10));
  assertThrows(WorkflowViolation.class,()->r.inForce(actor(FAC,A,"m29:create"),null,null,null,10));
 }
 @Test void publicationsAreIsolatedBetweenFacilitiesAtTheDatabaseAndInTheReadApi(){
  ready();var s=store();var r=reads(s);String key=uniq("ISO");
  var otherMaker=actor(FAC2,A,"m29:create","m29:read");
  var otherReviewer=actor(FAC2,B,"m29:review","m29:publish","m29:read");
  var c=s.create(otherMaker,"M29",new OperationsApi.NewItem("CONFIGURATION",
   Map.of("title","x","locationRef",key,"schemaVersion","v1","changeImpact","i"),UUID.randomUUID()));
  c=next(s,c,"REVIEW",otherReviewer,Map.of());
  evidence(FAC2,c.id(),"PUBLISH",c.version());
  next(s,c,"PUBLISH",otherReviewer,Map.of());
  assertEquals(1,r.inForce(otherMaker,null,key,null,10).publications().size());
  assertEquals(0,r.inForce(maker,null,key,null,10).publications().size());
  assertThrows(WorkflowViolation.class,()->s.one(maker,"M29",UUID.fromString(admin().queryForObject(
   "SELECT item_id::text FROM medicuria_operations.facility_publications WHERE config_key=?",String.class,key))));
  var rt=new JdbcTemplate(runtime());
  var tx=new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(runtime()));
  tx.executeWithoutResult(st->{
   rt.queryForList("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)",CELL.toString(),FAC.toString());
   assertEquals(0,rt.queryForObject("SELECT count(*) FROM medicuria_operations.facility_publications WHERE config_key=?",Long.class,key));
   assertEquals(0,rt.update("UPDATE medicuria_operations.facility_publications SET superseded_at=now() WHERE config_key=?",key));
  });
  assertEquals(1,current(key));
 }
}
