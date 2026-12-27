package org.medicuria.operations;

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

/** The usual templates of a new hospital, two presses, on real PostgreSQL through the restricted runtime role. Synthetic fixtures only. */
final class M31UsualTemplatesPgTest {
 private static final UUID CELL=UUID.fromString("6c000000-0000-4000-8000-0000000000a1");
 private static final UUID A=UUID.fromString("6c200000-0000-4000-8000-0000000000a3");
 private static final UUID B=UUID.fromString("6c300000-0000-4000-8000-0000000000a4");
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
  return new OperationsStore(new JdbcTemplate(runtime()),JsonMapper.builder().build(),new DataSourceTransactionManager(runtime()),"medicuria_operations_runtime");
 }
 private UsualTemplates usual(){return new UsualTemplates(store(),new JdbcTemplate(runtime()));}
 private OperationWorkflow.Actor actor(UUID facility,UUID id,String...p){return new OperationWorkflow.Actor(id,CELL,facility,Set.of(p));}
 private OperationWorkflow.Actor maker(){return actor(fac,A,"m31:create","m31:read");}
 private OperationWorkflow.Actor checker(){return actor(fac,B,"m31:approve","m31:publish","m31:read");}
 @SuppressWarnings("unchecked") private static List<Object> states(Map<String,Object> v){return ((List<Map<String,Object>>)v.get("templates")).stream().map(x->x.get("state")).distinct().toList();}
 private long items(){return admin().queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE facility_id=? AND module_id='M31'",Long.class,fac);}

 @Test void twoPressesPutEveryTemplateInUseAndARepeatChangesNothing(){
  ready();var u=usual();UUID first=UUID.randomUUID(),second=UUID.randomUUID();
  assertEquals(List.of("MISSING"),states(u.list(maker())));
  assertEquals(List.of(),u.pendingFor(checker()));
  assertEquals(List.of("WAITING"),states(u.prepare(maker(),first)));
  long made=items();assertEquals(u.shipped().size()+1,made);
  u.prepare(maker(),first);u.prepare(maker(),UUID.randomUUID());assertEquals(made,items());
  assertEquals(1,u.pendingFor(checker()).size());assertEquals(List.of(),u.pendingFor(maker()));
  assertEquals(List.of("PUBLISHED"),states(u.publish(checker(),second)));
  assertEquals(List.of("PUBLISHED"),states(u.publish(checker(),second)));
  assertEquals(List.of(),u.pendingFor(checker()));
  // Without a code in force no document can be signed: the set brings it.
  assertEquals(240,admin().queryForObject("SELECT retention_period_months FROM medicuria_operations.document_retention_catalogue WHERE facility_id=? AND status='ACTIVE'",Integer.class,fac));
 }
 @Test void nobodyApprovesTheirOwnAndRightsAndFacilitiesHold(){
  ready();var u=usual();var both=actor(fac,A,"m31:create","m31:read","m31:approve","m31:publish");
  u.prepare(both,UUID.randomUUID());
  assertEquals("maker_checker_denied",assertThrows(WorkflowViolation.class,()->u.publish(both,UUID.randomUUID())).getMessage());
  assertThrows(WorkflowViolation.class,()->u.publish(maker(),UUID.randomUUID()));
  assertThrows(WorkflowViolation.class,()->u.prepare(checker(),UUID.randomUUID()));
  assertEquals(List.of("MISSING"),states(u.list(actor(fac2,B,"m31:read"))));
 }
 private void set(String key,int value){
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M31',?,?::jsonb,?) "+
   "ON CONFLICT(cell_id,facility_id,module_id,setting_key) DO UPDATE SET value=EXCLUDED.value,version=facility_settings.version+1",CELL,fac,key,String.valueOf(value),UUID.randomUUID());
 }
 /** V1671: one person prepares and approves where the hospital chose it, each list by its own setting; the database keeps who was allowed. */
 @Test void onePersonMayDoBothWhereTheHospitalChoseIt(){
  ready();var u=usual();var both=actor(fac,A,"m31:create","m31:read","m31:approve","m31:publish");
  u.prepare(both,UUID.randomUUID());assertEquals(false,u.list(both).get("onePerson"));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin().update("UPDATE medicuria_operations.items SET status='APPROVED',version=version+1,last_actor=created_by,"+
   "single_person_allowed=true WHERE facility_id=? AND record_type='TEMPLATE'",fac),"the database refuses it too, whatever stamp is sent");
  set("template_needs_second_person",0);
  var first=u.publish(both,UUID.randomUUID());
  assertEquals(List.of("PUBLISHED"),states(first));assertEquals("WAITING",((Map<?,?>)first.get("keep")).get("state"),"the keeping period has its own setting");
  set("retention_needs_second_person",0);
  assertEquals(true,u.list(both).get("onePerson"));assertEquals("PUBLISHED",((Map<?,?>)u.publish(both,UUID.randomUUID()).get("keep")).get("state"));
  assertEquals(items(),admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE facility_id=? AND action LIKE '%_DECIDED_WITHOUT_SECOND_PERSON'",Long.class,fac),"the audit says it for each one");
  assertEquals(0L,admin().queryForObject("SELECT count(*) FROM medicuria_operations.items WHERE facility_id=? AND module_id='M31' AND NOT single_person_allowed",Long.class,fac));
  assertEquals(true,admin().queryForObject("SELECT single_person_allowed FROM medicuria_operations.document_retention_catalogue WHERE facility_id=?",Boolean.class,fac));
 }
 @Test void aTemplateChangedAfterwardsIsLeftForItsOwnPage(){
  ready();var u=usual();u.prepare(maker(),UUID.randomUUID());
  var row=admin().queryForMap("SELECT id,version FROM medicuria_operations.items WHERE facility_id=? AND fields->>'templateRef'='usual:fitness'",fac);
  var other=new LinkedHashMap<>(u.shipped().getFirst().definition());other.put("schemaVersion","1.1");
  store().saveTemplateDefinition(maker(),(UUID)row.get("id"),((Number)row.get("version")).longValue(),UUID.randomUUID(),other);
  u.publish(checker(),UUID.randomUUID());
  assertEquals("DRAFT",admin().queryForObject("SELECT status FROM medicuria_operations.items WHERE id=?",String.class,row.get("id")));
 }
}
