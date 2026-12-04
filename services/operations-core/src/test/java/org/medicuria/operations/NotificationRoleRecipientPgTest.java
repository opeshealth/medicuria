package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.time.*;
import java.util.*;
import java.util.concurrent.atomic.AtomicReference;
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
 * M37 role recipients (role:KEY) on real PostgreSQL 18.6, FORCE RLS and the restricted runtime role. The roster is an in-memory TEST DOUBLE of
 * the OnDutyRoster port (the M02 roster read model); it is not evidence of a live M02 or M24 service. Synthetic identifiers only.
 */
final class NotificationRoleRecipientPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),maker=UUID.randomUUID(),checker=UUID.randomUUID();
 private final UUID nurse=UUID.randomUUID(),doctor=UUID.randomUUID(),unrostered=UUID.randomUUID(),lead=UUID.randomUUID();
 private final UUID ward=UUID.randomUUID(),seniors=UUID.randomUUID();
 private final JsonMapper json=JsonMapper.builder().build();
 /** resource -> people on shift now; null value = the roster cannot be read. */
 private final AtomicReference<Map<UUID,Set<UUID>>> shifts=new AtomicReference<>(Map.of());
 private static DataSource ds(String prefix){return new DriverManagerDataSource(System.getenv(prefix+"JDBC_URL"),System.getenv(prefix+(prefix.contains("ADMIN")?"USER":"DB_USER")),System.getenv(prefix+(prefix.contains("ADMIN")?"PASSWORD":"DB_PASSWORD")));}
 private JdbcTemplate admin(){return new JdbcTemplate(ds("MEDICURIA_OPS_TEST_ADMIN_"));}
 private OperationsConnectorService connector;
 private OperationsStore store;
 private NotificationDeliveryService service(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  DataSource runtime=ds("MEDICURIA_OPS_TEST_");var jdbc=new JdbcTemplate(runtime);
  store=new OperationsStore(jdbc,json,new DataSourceTransactionManager(runtime),"medicuria_operations_runtime");
  connector=new OperationsConnectorService(store,jdbc);
  OnDutyRoster roster=(c,f,resources,at)->{
   assertEquals(cell,c);assertEquals(facility,f);
   Set<UUID> out=new HashSet<>();
   for(UUID r:resources){var m=shifts.get();if(m==null)return Optional.empty();out.addAll(m.getOrDefault(r,Set.of()));}
   return Optional.of(out);
  };
  for(UUID p:List.of(nurse,doctor,lead))grant(p);
  return new NotificationDeliveryService(store,jdbc,connector,new NotificationDispatcher.FailClosed(),NotificationRetryPolicy.standard(),
   new NotificationRateLimiter(store,jdbc,20),json,Clock.systemUTC(),100,100,100,RecipientDirectory.FAIL_CLOSED,roster);
 }
 private void grant(UUID who){
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,ARRAY['m37:inbox'],true,now()-interval '1 hour',now()+interval '8 hours',now()+interval '12 hours',?,'SYNTHETIC-M37-ROLE')",cell,facility,who,UUID.randomUUID());
 }
 private OperationWorkflow.Actor as(UUID who,String... p){return new OperationWorkflow.Actor(who,cell,facility,Set.of(p));}
 private OperationWorkflow.Actor worker(){return as(maker,"m37:deliver","m37:approve");}
 private UUID message(String recipient){
  UUID id=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M37','MESSAGE','QUEUED',1,?,?,"+
   "'{\"title\":\"Critical observation awaiting acknowledgement\",\"severity\":\"CRITICAL\"}'::jsonb)",id,cell,facility,maker,maker);
  admin().update("INSERT INTO medicuria_operations.notification_jobs(cell_id,facility_id,item_id,recipient_ref,template_ref,channel) VALUES(?,?,?,?,'M06_CRITICAL_OBSERVATION','internal')",
   cell,facility,id,recipient);
  return id;
 }
 private void template(NotificationDeliveryService s){
  // The synthetic stack's text (deploy/synthetic/init/seed.sh), so the seed is proven to pass M37's template rules in both languages.
  for(var t:Map.of("en","Critical observation alert {{reference}} awaits acknowledgement. Open the M06 alert worklist.",
    "fr","Alerte d observation critique {{reference}} en attente d accuse de reception. Ouvrez la liste des alertes M06.").entrySet()){
   int v=s.registerTemplate(as(maker,"m37:approve"),"M06_CRITICAL_OBSERVATION",t.getKey(),t.getValue());
   s.activateTemplate(as(checker,"m37:activate"),"M06_CRITICAL_OBSERVATION",t.getKey(),v);
  }
 }
 private void route(NotificationDeliveryService s,String role,List<UUID> resources,String escalation){
  int v=s.proposeRoleRoute(as(maker,"m37:approve"),role,resources,escalation,"Synthetic on-duty route");
  s.activateRoleRoute(as(checker,"m37:activate"),role,v);
 }
 private String state(UUID id){return admin().queryForObject("SELECT state FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,id);}
 private List<String> actions(UUID id){return admin().queryForList("SELECT action FROM medicuria_operations.audit_events WHERE item_id=? ORDER BY occurred_at,event_id",String.class,id);}
 private List<UUID> recipients(UUID id){return admin().queryForList("SELECT staff_ref FROM medicuria_operations.notification_role_deliveries WHERE item_id=? ORDER BY staff_ref",UUID.class,id);}
 private void due(UUID id){admin().update("UPDATE medicuria_operations.notification_jobs SET next_attempt_at=now()-interval '1 second' WHERE item_id=?",id);}
 private static List<Object> ids(List<Map<String,Object>> rows){return rows.stream().map(r->r.get("item_id")).toList();}
 private static void refused(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}

 @Test void routesNeedTwoPeopleAndAreAuditedAndScoped(){
  var s=service();
  refused("capability_denied",()->s.proposeRoleRoute(as(maker,"m37:deliver"),"M06_ON_DUTY_TEAM",List.of(ward),"staff:"+lead,"Synthetic route"));
  refused("invalid_role_route",()->s.proposeRoleRoute(as(maker,"m37:approve"),"M06_ON_DUTY_TEAM",List.of(ward),"role:M06_ON_DUTY_TEAM","Synthetic route"));
  refused("invalid_role_route",()->s.proposeRoleRoute(as(maker,"m37:approve"),"m06",List.of(ward),"staff:"+lead,"Synthetic route"));
  refused("invalid_role_route",()->s.proposeRoleRoute(as(maker,"m37:approve"),"M06_ON_DUTY_TEAM",List.of(),"staff:"+lead,"Synthetic route"));
  refused("invalid_role_route",()->s.proposeRoleRoute(as(maker,"m37:approve"),"M06_ON_DUTY_TEAM",List.of(ward),"email:x@y","Synthetic route"));
  int v=s.proposeRoleRoute(as(maker,"m37:approve"),"M06_ON_DUTY_TEAM",List.of(ward),"staff:"+lead,"Synthetic route");
  refused("maker_checker_required",()->s.activateRoleRoute(as(maker,"m37:activate"),"M06_ON_DUTY_TEAM",v));
  refused("capability_denied",()->s.activateRoleRoute(as(checker,"m37:approve"),"M06_ON_DUTY_TEAM",v));
  assertEquals("PROPOSED",s.listRoleRoutes(worker()).getFirst().status());
  s.activateRoleRoute(as(checker,"m37:activate"),"M06_ON_DUTY_TEAM",v);
  refused("role_route_not_proposed",()->s.activateRoleRoute(as(lead,"m37:activate"),"M06_ON_DUTY_TEAM",v));
  int v2=s.proposeRoleRoute(as(maker,"m37:approve"),"M06_ON_DUTY_TEAM",List.of(ward,seniors),"role:SENIOR_TEAM","Synthetic route, second version");
  s.activateRoleRoute(as(checker,"m37:activate"),"M06_ON_DUTY_TEAM",v2);
  var routes=s.listRoleRoutes(worker());
  assertEquals(List.of("ACTIVE","SUPERSEDED"),routes.stream().map(NotificationDeliveryService.RoleRoute::status).toList());
  assertEquals(checker,routes.getFirst().approvedBy());assertEquals(List.of(ward,seniors),routes.getFirst().resourceIds());
  assertEquals(List.of("M37_ROLE_ROUTE_PROPOSED","M37_ROLE_ROUTE_ACTIVATED","M37_ROLE_ROUTE_PROPOSED","M37_ROLE_ROUTE_SUPERSEDED","M37_ROLE_ROUTE_ACTIVATED"),
   admin().queryForList("SELECT event FROM medicuria_operations.notification_settings_audit WHERE cell_id=? AND facility_id=? ORDER BY occurred_at,audit_id",String.class,cell,facility));
  assertEquals(List.of(maker,checker,maker,checker,checker),
   admin().queryForList("SELECT actor_id FROM medicuria_operations.notification_settings_audit WHERE cell_id=? AND facility_id=? ORDER BY occurred_at,audit_id",UUID.class,cell,facility));
  assertTrue(s.listRoleRoutes(new OperationWorkflow.Actor(maker,cell,UUID.randomUUID(),Set.of("m37:deliver"))).isEmpty(),"another facility");
  // The database itself refuses a self-approved route and an edited one.
  assertThrows(Exception.class,()->admin().update("INSERT INTO medicuria_operations.notification_role_routes(cell_id,facility_id,role_key,version,resource_ids,escalation_ref,reason,status,proposed_by,approved_by,approved_at) "+
   "VALUES(?,?,'SELF_TEAM',1,ARRAY[?]::uuid[],?,'Synthetic self approval','ACTIVE',?,?,now())",cell,facility,ward,"staff:"+lead,maker,maker));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.notification_role_routes SET escalation_ref=? WHERE cell_id=? AND facility_id=? AND version=?","staff:"+maker,cell,facility,v2));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.notification_role_routes WHERE cell_id=? AND facility_id=?",cell,facility));
 }

 @Test void roleMessageReachesEveryRosteredPersonOnDutyOnly(){
  var s=service();template(s);route(s,"M06_ON_DUTY_TEAM",List.of(ward),"staff:"+lead);
  shifts.set(Map.of(ward,Set.of(nurse,doctor,unrostered)));
  UUID id=message("role:M06_ON_DUTY_TEAM");
  var r=s.dispatchBatch(worker(),10);
  assertEquals(1,r.sent());assertEquals("DELIVERED",state(id));
  assertEquals(new TreeSet<>(List.of(nurse,doctor)),new TreeSet<>(recipients(id)),"a person on shift without a workforce grant here is not a recipient");
  assertEquals(List.of("M37_DELIVERED_ROLE"),actions(id));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE item_id=?",Integer.class,id));
  String payload=admin().queryForObject("SELECT string_agg(payload::text,' ') FROM medicuria_operations.outbox WHERE item_id=?",String.class,id);
  assertFalse(payload.contains(nurse.toString())||payload.contains(doctor.toString()),"no person in the outbox");
  assertEquals(List.of(id),ids(s.inbox(as(nurse,"m37:inbox"),null,null,50)));
  assertTrue(s.inbox(as(lead,"m37:inbox"),null,null,50).isEmpty());
  refused("not_found",()->s.acknowledge(as(lead,"m37:inbox"),id));
  s.acknowledge(as(doctor,"m37:inbox"),id);
  assertEquals("ACKNOWLEDGED",state(id));
  assertEquals(doctor,admin().queryForObject("SELECT acknowledged_by FROM medicuria_operations.notification_jobs WHERE item_id=?",UUID.class,id));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.notification_role_deliveries WHERE item_id=?",id));
 }

 @Test void nobodyOnDutyGoesToTheEscalationTargetAndIsRecorded(){
  var s=service();template(s);route(s,"M06_ON_DUTY_TEAM",List.of(ward),"staff:"+lead);
  shifts.set(Map.of(ward,Set.of(unrostered)));
  UUID id=message("role:M06_ON_DUTY_TEAM");
  s.dispatchBatch(worker(),10);
  assertEquals("DELIVERED",state(id));assertEquals(List.of(lead),recipients(id));
  assertEquals(List.of("M37_ROLE_ESCALATION","M37_DELIVERED_ESCALATION"),actions(id));
  assertEquals(2,admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE item_id=?",Integer.class,id));
  var hold=admin().queryForMap("SELECT reason,outcome,escalation_ref,route_version FROM medicuria_operations.notification_role_holds WHERE item_id=?",id);
  assertEquals("nobody_on_duty",hold.get("reason"));assertEquals("ESCALATED",hold.get("outcome"));assertEquals("staff:"+lead,hold.get("escalation_ref"));
  assertEquals("ESCALATION",admin().queryForObject("SELECT via FROM medicuria_operations.notification_role_deliveries WHERE item_id=?",String.class,id));
 }

 @Test void nobodyReachableHoldsTheMessageNeverDropsItAndDeliversLater(){
  var s=service();template(s);
  route(s,"SENIOR_TEAM",List.of(seniors),"staff:"+unrostered);
  route(s,"M06_ON_DUTY_TEAM",List.of(ward),"role:SENIOR_TEAM");
  shifts.set(Map.of());
  UUID id=message("role:M06_ON_DUTY_TEAM");
  var r=s.dispatchBatch(worker(),10);
  assertEquals(0,r.sent());assertEquals(1,r.deferred());
  assertEquals("QUEUED",state(id));
  assertEquals(List.of("M37_ROLE_ESCALATION","M37_ROLE_HELD"),actions(id));
  assertEquals(2,admin().queryForObject("SELECT count(*) FROM medicuria_operations.outbox WHERE item_id=?",Integer.class,id));
  assertEquals("HELD",admin().queryForObject("SELECT outcome FROM medicuria_operations.notification_role_holds WHERE item_id=?",String.class,id));
  assertEquals("nobody_on_duty",admin().queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,id));
  assertEquals(0,admin().queryForObject("SELECT delivery_attempts FROM medicuria_operations.notification_jobs WHERE item_id=?",Integer.class,id));
  // Accountable staff see the held message; a person without m37:acknowledge does not.
  assertEquals(List.of(id),ids(s.inbox(as(checker,"m37:acknowledge"),null,null,50)));
  assertTrue(s.inbox(as(nurse,"m37:inbox"),null,null,50).isEmpty());
  // Not tried again before the wait; a repeated hold for the same reason adds no new escalation.
  assertEquals(0,s.dispatchBatch(worker(),10).leased());
  due(id);s.dispatchBatch(worker(),10);
  assertEquals(2,actions(id).size());assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_role_holds WHERE item_id=?",Integer.class,id));
  // The roster stops answering: a new reason is recorded.
  shifts.set(null);due(id);s.dispatchBatch(worker(),10);
  assertEquals("roster_unavailable",admin().queryForObject("SELECT last_error_code FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,id));
  // Someone comes on duty: the held message is delivered.
  shifts.set(Map.of(ward,Set.of(nurse)));due(id);s.dispatchBatch(worker(),10);
  assertEquals("DELIVERED",state(id));assertEquals(List.of(nurse),recipients(id));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_attempts WHERE item_id=? AND outcome='ACCEPTED'",Integer.class,id));
  assertEquals(3,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_attempts WHERE item_id=? AND outcome='CONFIG'",Integer.class,id));
 }

 @Test void theM06CriticalAlertToTheOnDutyTeamIsCreatedAndDeliveredThroughTheRole() throws Exception{
  var s=service();template(s);route(s,"M06_ON_DUTY_TEAM",List.of(ward),"staff:"+lead);
  shifts.set(Map.of(ward,Set.of(nurse)));
  // The shared contract file, addressed as CriticalAlertRelay addresses it when the encounter names no clinician and for every escalation.
  Map<?,?> request=json.readValue(java.nio.file.Files.readString(java.nio.file.Path.of("../../contracts/m06-critical-alert-m37.json")),Map.class);
  Map<String,Object> fields=new HashMap<>();((Map<?,?>)request.get("fields")).forEach((k,v)->fields.put((String)k,v));
  fields.put("recipientRef","role:M06_ON_DUTY_TEAM");
  UUID relay=UUID.randomUUID();
  var item=store.create(as(relay,"m37:create"),"M37",new OperationsApi.NewItem("MESSAGE",fields,UUID.randomUUID()));
  assertEquals("role:M06_ON_DUTY_TEAM",admin().queryForObject("SELECT recipient_ref FROM medicuria_operations.notification_jobs WHERE item_id=?",String.class,item.id()));
  s.dispatchBatch(worker(),10);
  assertEquals("DELIVERED",state(item.id()));assertEquals(List.of(nurse),recipients(item.id()));
  var row=s.inbox(as(nurse,"m37:inbox"),null,null,50).getFirst();
  assertEquals("CRITICAL",row.get("severity"));assertTrue(((String)row.get("reference")).startsWith("m06:"));
  s.acknowledge(as(nurse,"m37:inbox"),item.id());assertEquals("ACKNOWLEDGED",state(item.id()));
 }

 @Test void aRoleWithoutAnActiveRouteIsHeldAsNotAddressable(){
  var s=service();template(s);
  s.proposeRoleRoute(as(maker,"m37:approve"),"M06_ON_DUTY_TEAM",List.of(ward),"staff:"+lead,"Proposed, never activated");
  shifts.set(Map.of(ward,Set.of(nurse)));
  UUID id=message("role:M06_ON_DUTY_TEAM");
  s.dispatchBatch(worker(),10);
  assertEquals("QUEUED",state(id));
  var hold=admin().queryForMap("SELECT reason,outcome,escalation_ref FROM medicuria_operations.notification_role_holds WHERE item_id=?",id);
  assertEquals("role_not_addressable",hold.get("reason"));assertEquals("HELD",hold.get("outcome"));assertNull(hold.get("escalation_ref"));
  assertTrue(recipients(id).isEmpty());
  // A malformed role reference is still refused and dead-lettered, as before.
  UUID bad=message("role:lowercase");
  due(id);s.dispatchBatch(worker(),10);
  assertEquals("DEAD_LETTERED",state(bad));
 }
}
