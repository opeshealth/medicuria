package org.medicuria.operations;

import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** M29 hierarchy and impact read models on real PostgreSQL through the restricted runtime role. Synthetic fixtures only. */
final class M29HierarchyImpactPgTest {
 private static final UUID CELL=UUID.fromString("6b000000-0000-4000-8000-0000000000a1");
 private static final UUID A=UUID.fromString("6b200000-0000-4000-8000-0000000000a3");
 private static final UUID B=UUID.fromString("6b300000-0000-4000-8000-0000000000a4");
 private final UUID fac=UUID.randomUUID(),fac2=UUID.randomUUID();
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
 private M29HierarchyService service(OperationsStore s){return new M29HierarchyService(s,new JdbcTemplate(runtime()));}
 private OperationWorkflow.Actor actor(UUID facility,UUID id,String...p){return new OperationWorkflow.Actor(id,CELL,facility,Set.of(p));}
 private OperationWorkflow.Actor maker(){return actor(fac,A,"m29:create","m29:read","m29:supersede");}
 private OperationWorkflow.Actor reviewer(){return actor(fac,B,"m29:review","m29:publish","m29:read");}
 private static String uniq(String p){return p+"-"+UUID.randomUUID().toString().substring(0,8);}
 private OperationWorkflow.Item config(OperationsStore s,OperationWorkflow.Actor who,String key,String parent,String ver){
  Map<String,Object> f=new LinkedHashMap<>(Map.of("title","Node "+key,"locationRef",key,"schemaVersion",ver,"changeImpact","Directory"));
  if(parent!=null)f.put("parentRef",parent);
  return s.create(who,"M29",new OperationsApi.NewItem("CONFIGURATION",f,UUID.randomUUID()));
 }
 private OperationWorkflow.Item move(OperationsStore s,OperationWorkflow.Item i,String action,OperationWorkflow.Actor who,Map<String,Object> f){
  return s.transition(who,"M29",i.id(),new OperationsApi.TransitionItem(action,i.version(),f,UUID.randomUUID()));
 }
 private void evidence(UUID item,String action,long version){
  admin().update("INSERT INTO medicuria_operations.external_evidence (evidence_id,cell_id,facility_id,item_id,for_action,"+
   "expected_version,evidence_kind,external_ref,issuer_ref,approver_id,valid_from,valid_until,digest_sha256) "+
   "VALUES(?,?,?,?,?,?,'impact_approved',?,'external-protocol-synthetic',?,clock_timestamp()-interval '1 minute',"+
   "clock_timestamp()+interval '1 hour',repeat('b',64))",UUID.randomUUID(),CELL,fac,item,action,version,"IMPACT-"+item,B);
 }
 private OperationWorkflow.Item published(OperationsStore s,String key,String ver){
  var r=move(s,config(s,maker(),key,null,ver),"REVIEW",reviewer(),Map.of());
  evidence(r.id(),"PUBLISH",r.version());
  return move(s,r,"PUBLISH",reviewer(),Map.of());
 }

 @Test void hierarchyLinksParentsAndFlagsMissingAndCycles(){
  ready();var s=store();String root=uniq("ROOT"),child=uniq("CHILD"),leaf=uniq("LEAF"),orphan=uniq("ORPHAN"),c1=uniq("C1"),c2=uniq("C2");
  config(s,maker(),root,null,"v1");config(s,maker(),child,root,"v1");config(s,maker(),leaf,child,"v1");
  config(s,maker(),orphan,"NO-SUCH-NODE","v1");config(s,maker(),c1,c2,"v1");config(s,maker(),c2,c1,"v1");
  var h=service(s).hierarchy(maker());
  Map<String,M29HierarchyService.Node> byKey=new HashMap<>();
  h.nodes().forEach(n->byKey.put(n.key(),n));
  assertTrue(h.roots().contains(root));assertFalse(h.roots().contains(child));
  assertEquals(List.of(child),byKey.get(root).children());
  assertEquals(root,byKey.get(child).parentKey());
  assertTrue(byKey.get(orphan).parentMissing());assertTrue(h.roots().contains(orphan));
  assertTrue(byKey.get(c1).inCycle());assertTrue(byKey.get(c2).inCycle());
  assertTrue(h.roots().containsAll(List.of(c1,c2)));
  assertFalse(h.truncated());
 }
 @Test void hierarchyIsFacilityScopedAndRequiresRead(){
  ready();var s=store();String mine=uniq("MINE"),other=uniq("OTHER");
  config(s,maker(),mine,null,"v1");
  config(s,actor(fac2,A,"m29:create"),other,null,"v1");
  var keys=service(s).hierarchy(maker()).nodes().stream().map(M29HierarchyService.Node::key).toList();
  assertTrue(keys.contains(mine));assertFalse(keys.contains(other));
  assertThrows(RuntimeException.class,()->service(s).hierarchy(actor(fac,A,"m21:read")));
 }
 @Test void impactReportsDiffDependentsDescendantsAndApproval(){
  ready();var s=store();String key=uniq("WARD"),child=uniq("BAY"),grand=uniq("BED");
  var v1=published(s,key,"v1");
  config(s,maker(),child,key,"v1");config(s,maker(),grand,child,"v1");
  s.create(maker(),"M29",new OperationsApi.NewItem("SERVICE",Map.of("title","Svc","serviceCode",uniq("SVC"),"departmentRef",key,"changeImpact","x"),UUID.randomUUID()));
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) "+
   "VALUES(?,?,?,'M23','ASSET','REGISTERED',1,?,?,?::jsonb)",UUID.randomUUID(),CELL,fac,A,A,"{\"title\":\"Asset\",\"locationRef\":\""+key+"\"}");
  var v2=move(s,config(s,maker(),key,null,"v2"),"REVIEW",reviewer(),Map.of());
  var before=service(s).impact(reviewer(),v2.id());
  assertEquals(key,before.key());
  assertEquals(v1.id(),before.inForce().itemId());
  assertTrue(before.changes().stream().anyMatch(c->c.field().equals("schemaVersion")&&c.inForce().equals("v1")&&c.proposed().equals("v2")));
  assertTrue(before.dependents().stream().anyMatch(d->d.module().equals("M29")&&d.relation().equals("parent")&&d.count()==1));
  assertTrue(before.dependents().stream().anyMatch(d->d.module().equals("M29")&&d.relation().equals("department")&&d.recordType().equals("SERVICE")));
  assertTrue(before.dependents().stream().anyMatch(d->d.module().equals("M23")&&d.recordType().equals("ASSET")&&d.count()==1));
  assertEquals(new TreeSet<>(List.of(child,grand)),new TreeSet<>(before.descendantKeys()));
  assertEquals("PUBLISH",before.approval().action());assertFalse(before.approval().present());
  assertTrue(before.publishBlockers().contains("impact_approval_missing"));
  evidence(v2.id(),"PUBLISH",v2.version());
  var after=service(s).impact(reviewer(),v2.id());
  assertTrue(after.approval().present());assertTrue(after.publishBlockers().isEmpty());
  move(s,v2,"PUBLISH",reviewer(),Map.of("supersedesRef",v1.id().toString()));
  var old=service(s).impact(reviewer(),v1.id());
  assertEquals("SUPERSEDED",old.status());assertTrue(old.rollbackAvailable());
  assertEquals(2,old.history().size());
 }
 @Test void impactIncludesEveryDescendantBeyondTheBrowsePageInTheCurrentFacility(){
  ready();var s=store();
  var root=move(s,config(s,maker(),"ROOT",null,"v1"),"REVIEW",reviewer(),Map.of());
  var branch=config(s,maker(),"BRANCH",root.id().toString(),"v1");
  // An older version's UUID remains a valid parent reference. Publication outranks a newer draft.
  var reviewed=move(s,branch,"REVIEW",reviewer(),Map.of());
  evidence(reviewed.id(),"PUBLISH",reviewed.version());
  move(s,reviewed,"PUBLISH",reviewer(),Map.of());
  var branchDraft=config(s,maker(),"BRANCH","ELSEWHERE","v2");
  var otherFacility=actor(fac2,A,"m29:create");
  config(s,otherFacility,"FOREIGN-FACILITY","ROOT","v1");
  var otherCell=new OperationWorkflow.Actor(A,UUID.randomUUID(),fac,Set.of("m29:create"));
  config(s,otherCell,"FOREIGN-CELL","ROOT","v1");
  int leaves=520;
  admin().update("""
   INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields)
   SELECT gen_random_uuid(),?,?,'M29','CONFIGURATION','DRAFT',1,?,?,
    jsonb_build_object('title','Leaf ' || n,'locationRef','LEAF-' || n,'parentRef',CAST(? AS text))
   FROM generate_series(1,?) n
   """,CELL,fac,A,A,branchDraft.id().toString(),leaves);
  assertTrue(service(s).hierarchy(maker()).truncated());
  var before=service(s).impact(reviewer(),root.id());
  var expected=new TreeSet<String>();expected.add("BRANCH");
  for(int i=1;i<=leaves;i++)expected.add("LEAF-"+i);
  assertEquals(List.copyOf(expected),before.descendantKeys());
  assertTrue(before.publishBlockers().contains("impact_approval_missing"));
  evidence(root.id(),"PUBLISH",root.version());
  assertEquals("PUBLISHED",move(s,root,"PUBLISH",reviewer(),Map.of()).status());
  assertEquals(before.descendantKeys(),service(s).impact(reviewer(),root.id()).descendantKeys());
 }

 @Test void impactExcludesCyclePeersButKeepsTheirSeparateChildBranches(){
  ready();var s=store();
  var a=config(s,maker(),"CYCLE-A","CYCLE-B","v1");
  var b=config(s,maker(),"CYCLE-B","CYCLE-A","v1");
  config(s,maker(),"A-LEAF","CYCLE-A","v1");
  config(s,maker(),"B-LEAF","CYCLE-B","v1");
  var loop=config(s,maker(),"SELF","SELF","v1");
  config(s,maker(),"SELF-LEAF","SELF","v1");
  assertEquals(List.of("A-LEAF"),service(s).impact(maker(),a.id()).descendantKeys());
  assertEquals(List.of("B-LEAF"),service(s).impact(maker(),b.id()).descendantKeys());
  assertEquals(List.of("SELF-LEAF"),service(s).impact(maker(),loop.id()).descendantKeys());
 }

 @Test void impactDeniesOtherFacilityAndMissingPermission(){
  ready();var s=store();var item=config(s,maker(),uniq("SCOPED"),null,"v1");
  var denied=assertThrows(WorkflowViolation.class,()->service(s).impact(actor(fac2,B,"m29:read"),item.id()));
  assertEquals("not_found",denied.getMessage());
  assertThrows(RuntimeException.class,()->service(s).impact(actor(fac,B,"m21:read"),item.id()));
 }
 @Test void impactIsReadOnly(){
  ready();var s=store();var item=config(s,maker(),uniq("READ"),null,"v1");
  long before=admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=?",Long.class,item.id());
  service(s).impact(maker(),item.id());service(s).hierarchy(maker());
  assertEquals(before,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE item_id=?",Long.class,item.id()));
  assertEquals(1L,admin().queryForObject("SELECT version FROM medicuria_operations.items WHERE id=?",Long.class,item.id()));
 }
}
