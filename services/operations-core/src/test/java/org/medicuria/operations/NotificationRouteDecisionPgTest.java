package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.time.*;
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
 * Drawing 15 (V1066): refuse a proposed role route (second person only), stop an active one, and record a dead letter "told another way".
 * Real PostgreSQL 18.6, FORCE RLS, restricted runtime role. Synthetic identifiers only.
 */
final class NotificationRouteDecisionPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),maker=UUID.randomUUID(),checker=UUID.randomUUID(),lead=UUID.randomUUID(),ward=UUID.randomUUID();
 private final JsonMapper json=JsonMapper.builder().build();
 private static DataSource ds(String prefix){return new DriverManagerDataSource(System.getenv(prefix+"JDBC_URL"),System.getenv(prefix+(prefix.contains("ADMIN")?"USER":"DB_USER")),System.getenv(prefix+(prefix.contains("ADMIN")?"PASSWORD":"DB_PASSWORD")));}
 private JdbcTemplate admin(){return new JdbcTemplate(ds("MEDICURIA_OPS_TEST_ADMIN_"));}
 private NotificationDeliveryService service(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  DataSource runtime=ds("MEDICURIA_OPS_TEST_");var jdbc=new JdbcTemplate(runtime);
  var store=new OperationsStore(jdbc,json,new DataSourceTransactionManager(runtime),"medicuria_operations_runtime");
  var connector=new OperationsConnectorService(store,jdbc);
  OnDutyRoster roster=(c,f,resources,at)->Optional.of(Set.of());
  return new NotificationDeliveryService(store,jdbc,connector,new NotificationDispatcher.FailClosed(),NotificationRetryPolicy.standard(),
   new NotificationRateLimiter(store,jdbc,20),json,Clock.systemUTC(),100,100,100,RecipientDirectory.FAIL_CLOSED,roster);
 }
 private OperationWorkflow.Actor as(UUID who,String... p){return new OperationWorkflow.Actor(who,cell,facility,Set.of(p));}
 private static void refused(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}
 private List<String> events(){return admin().queryForList("SELECT event FROM medicuria_operations.notification_settings_audit WHERE cell_id=? AND facility_id=? ORDER BY occurred_at,audit_id",String.class,cell,facility);}

 @Test void aProposedRouteIsRefusedOnlyByASecondPersonAndAnActiveOneIsStopped(){
  var s=service();
  int v=s.proposeRoleRoute(as(maker,"m37:approve"),"WARD_TEAM",List.of(ward),"staff:"+lead,"Synthetic route");
  UUID cmd=UUID.randomUUID();
  refused("maker_checker_required",()->s.decideRoleRoute(as(maker,"m37:activate"),"WARD_TEAM",v,"REJECT","Wrong people listed",cmd));
  refused("reason_required",()->s.decideRoleRoute(as(checker,"m37:activate"),"WARD_TEAM",v,"REJECT","no",cmd));
  refused("capability_denied",()->s.decideRoleRoute(as(checker,"m37:approve"),"WARD_TEAM",v,"REJECT","Wrong people listed",cmd));
  s.decideRoleRoute(as(checker,"m37:activate"),"WARD_TEAM",v,"REJECT","Wrong people listed",cmd);
  s.decideRoleRoute(as(checker,"m37:activate"),"WARD_TEAM",v,"REJECT","Wrong people listed",cmd); // replay: no second decision
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_role_route_decisions WHERE cell_id=?",Integer.class,cell));
  assertEquals("REJECTED",s.listRoleRoutes(as(maker,"m37:deliver")).getFirst().status());
  refused("role_route_not_proposed",()->s.activateRoleRoute(as(checker,"m37:activate"),"WARD_TEAM",v));

  int v2=s.proposeRoleRoute(as(maker,"m37:approve"),"WARD_TEAM",List.of(ward),"staff:"+lead,"Synthetic route, corrected");
  s.activateRoleRoute(as(checker,"m37:activate"),"WARD_TEAM",v2);
  s.decideRoleRoute(as(maker,"m37:approve"),"WARD_TEAM",v2,"RETIRE","Ward closed for works",UUID.randomUUID());
  assertEquals("RETIRED",s.listRoleRoutes(as(maker,"m37:deliver")).getFirst().status());
  refused("role_route_not_active",()->s.decideRoleRoute(as(maker,"m37:approve"),"WARD_TEAM",v2,"RETIRE","Ward closed again",UUID.randomUUID()));
  assertEquals(List.of("M37_ROLE_ROUTE_PROPOSED","M37_ROLE_ROUTE_REJECTED","M37_ROLE_ROUTE_PROPOSED","M37_ROLE_ROUTE_ACTIVATED","M37_ROLE_ROUTE_RETIRED"),events());
  assertTrue(s.listRoleRoutes(new OperationWorkflow.Actor(maker,cell,UUID.randomUUID(),Set.of("m37:deliver"))).isEmpty(),"another facility");
  // The database refuses a self-refusal and edits of the decision record.
  int v3=s.proposeRoleRoute(as(maker,"m37:approve"),"WARD_TEAM",List.of(ward),"staff:"+lead,"Synthetic route, third");
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.notification_role_routes SET status='REJECTED',approved_by=?,approved_at=now() WHERE cell_id=? AND version=?",maker,cell,v3));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.notification_role_route_decisions SET reason='changed later' WHERE cell_id=?",cell));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.notification_role_routes SET status='ACTIVE' WHERE cell_id=? AND version=?",cell,v2));
 }

 /** V1674: the person who proposed the receivers approves them where the hospital chose it; the stamp and the audit say so. */
 @Test void onePersonDecidesOnReceiversWhereTheHospitalChoseIt(){
  var s=service();
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M29','message_routes_need_second_person','0'::jsonb,?)",cell,facility,checker);
  int v=s.proposeRoleRoute(as(maker,"m37:approve"),"WARD_TEAM",List.of(ward),"staff:"+lead,"Synthetic route");
  s.activateRoleRoute(as(maker,"m37:activate"),"WARD_TEAM",v);
  assertEquals("ACTIVE",s.listRoleRoutes(as(maker,"m37:deliver")).getFirst().status());
  assertEquals(true,admin().queryForObject("SELECT single_person_allowed FROM medicuria_operations.notification_role_routes WHERE cell_id=? AND version=?",Boolean.class,cell,v));
  assertEquals(List.of("M37_ROLE_ROUTE_PROPOSED","M37_ROLE_ROUTE_ACTIVATED","M37_DECIDED_WITHOUT_SECOND_PERSON"),events());
 }

 @Test void aDeadLetterIsRecordedAsToldAnotherWayOnceAndKeptAsEvidence(){
  var s=service();
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M37','MESSAGE','QUEUED',1,?,?,'{\"title\":\"Synthetic reminder\"}'::jsonb)",
   id,cell,facility,maker,maker);
  admin().update("INSERT INTO medicuria_operations.notification_jobs(cell_id,facility_id,item_id,recipient_ref,template_ref,channel) VALUES(?,?,?,?,'APPOINTMENT_REMINDER','internal')",cell,facility,id,"staff:"+lead);
  refused("not_dead_lettered",()->s.toldAnotherWay(as(maker,"m37:redrive"),id,"Phoned the patient",UUID.randomUUID()));
  admin().update("UPDATE medicuria_operations.notification_jobs SET state='DEAD_LETTERED',dead_lettered_at=now() WHERE item_id=?",id);
  refused("capability_denied",()->s.toldAnotherWay(as(maker,"m37:deliver"),id,"Phoned the patient",UUID.randomUUID()));
  refused("how_required",()->s.toldAnotherWay(as(maker,"m37:redrive"),id,"",UUID.randomUUID()));
  UUID cmd=UUID.randomUUID();
  s.toldAnotherWay(as(maker,"m37:redrive"),id,"Phoned the patient",cmd);
  s.toldAnotherWay(as(maker,"m37:redrive"),id,"Phoned the patient",cmd);
  s.toldAnotherWay(as(checker,"m37:redrive"),id,"Told in person",UUID.randomUUID());
  var list=s.toldAnotherWayList(as(maker,"m37:redrive"));
  assertEquals(1,list.size());assertEquals("Phoned the patient",list.getFirst().get("how"));
  assertEquals("DEAD_LETTERED",admin().queryForObject("SELECT state FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,id));
  assertEquals(List.of("M37_TOLD_ANOTHER_WAY"),events());
  assertTrue(s.toldAnotherWayList(new OperationWorkflow.Actor(maker,cell,UUID.randomUUID(),Set.of("m37:redrive"))).isEmpty(),"another facility");
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.notification_told_another_way WHERE cell_id=?",cell));
 }
}
