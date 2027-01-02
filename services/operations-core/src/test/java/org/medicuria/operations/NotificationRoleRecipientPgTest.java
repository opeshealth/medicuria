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
 /** The people on the rota HR published, one hour before and after now; null = the rota is not connected. */
 private final AtomicReference<Set<UUID>> rota=new AtomicReference<>();
 private static DataSource ds(String prefix){return new DriverManagerDataSource(System.getenv(prefix+"JDBC_URL"),System.getenv(prefix+(prefix.contains("ADMIN")?"USER":"DB_USER")),System.getenv(prefix+(prefix.contains("ADMIN")?"PASSWORD":"DB_PASSWORD")));}
 private JdbcTemplate admin(){return new JdbcTemplate(ds("MEDICURIA_OPS_TEST_ADMIN_"));}
 private OperationsConnectorService connector;
 private OperationsStore store;
 private NotificationDeliveryService service(){
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));
  DataSource runtime=ds("MEDICURIA_OPS_TEST_");var jdbc=new JdbcTemplate(runtime);
  store=new OperationsStore(jdbc,json,new DataSourceTransactionManager(runtime),"medicuria_operations_runtime");
  connector=new OperationsConnectorService(store,jdbc);
  OnDutyRoster roster=new OnDutyRoster(){
   @Override public Optional<Set<UUID>> onDuty(UUID c,UUID f,List<UUID> resources,java.time.Instant at){
    assertEquals(cell,c);assertEquals(facility,f);
    Set<UUID> out=new HashSet<>();
    for(UUID r:resources){var m=shifts.get();if(m==null)return Optional.empty();out.addAll(m.getOrDefault(r,Set.of()));}
    return Optional.of(out);
   }
   @Override public Optional<Set<UUID>> rostered(UUID c,UUID f,List<UUID> resources,java.time.Instant from,java.time.Instant to){return onDuty(c,f,resources,from);}
   @Override public Optional<ShiftAuthorityFeed> published(UUID f,java.time.Instant now){
    if(rota.get()==null)return Optional.empty();
    String rows=rota.get().stream().map(p->"{\"actor_id\":\""+p+"\",\"shift_id\":\""+UUID.randomUUID()+"\",\"starts_at\":\""+now.minusSeconds(3600)+"\",\"ends_at\":\""+now.plusSeconds(3600)+"\"}").collect(java.util.stream.Collectors.joining(","));
    return Optional.of(ShiftAuthorityFeed.parse(json,"{\"source\":\"M24_PUBLISHED_ROSTER\",\"carriesPermissions\":false,\"generatedAt\":\""+now+"\",\"shifts\":["+rows+"]}",now,java.time.Duration.ofMinutes(5)));
   }
  };
  // The maker holds a grant, so its messages are a person's: only the tests that name a service sender see the copy to management.
  for(UUID p:List.of(nurse,doctor,lead,maker))grant(p);
  return new NotificationDeliveryService(store,jdbc,connector,new NotificationDispatcher.FailClosed(),NotificationRetryPolicy.standard(),
   new NotificationRateLimiter(store,jdbc,20),json,Clock.systemUTC(),100,100,100,RecipientDirectory.FAIL_CLOSED,roster);
 }
 private void grant(UUID who){grant(who,"m37:inbox");}
 private void grant(UUID who,String permissions){
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,string_to_array(?,','),true,now()-interval '1 hour',now()+interval '8 hours',now()+interval '12 hours',?,'SYNTHETIC-M37-ROLE')",cell,facility,who,permissions,UUID.randomUUID());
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

 // ---- V1323: hospital management receives every urgent alert (owner decision, 22 December 2026)
 private final UUID director=UUID.randomUUID(),administrator=UUID.randomUUID(),service=UUID.randomUUID();
 private void holds(UUID who,String job,String until){
  admin().update("INSERT INTO medicuria_operations.staff_job_holders(cell_id,facility_id,actor_id,profile_code,source_ref,ends_at) VALUES(?,?,?,?,'job-assignment',now()+?::interval)",cell,facility,who,job,until);
 }
 /** An alert as a relay sends it: the sender is a service principal, not a person. */
 private UUID alert(String recipient){
  UUID id=message(recipient);admin().update("UPDATE medicuria_operations.items SET created_by=? WHERE id=?",service,id);return id;
 }
 private List<UUID> copies(){return admin().queryForList("SELECT item_id FROM medicuria_operations.notification_jobs WHERE cell_id=? AND facility_id=? AND recipient_ref='role:HOSPITAL_MANAGEMENT' ORDER BY created_at",UUID.class,cell,facility);}

 // ---- V1333: a role without a route is answered by its jobs and HR's published rota
 @Test void anAlertReachesTheDoctorsOnThePublishedRotaAndEverybodyWhenItNamesNobody(){
  var s=service();template(s);grant(director);holds(doctor,"JOB_DOCTOR","30 days");holds(lead,"JOB_SPECIALIST_DOCTOR","30 days");holds(nurse,"JOB_NURSE","30 days");
  rota.set(Set.of(doctor,nurse));
  UUID onRota=message("role:DOCTOR");s.dispatchBatch(worker(),10);
  assertEquals("DELIVERED",state(onRota));assertEquals(List.of(doctor),recipients(onRota));
  rota.set(Set.of());
  UUID nobody=message("role:DOCTOR");s.dispatchBatch(worker(),10);
  assertEquals("DELIVERED",state(nobody));assertEquals(new TreeSet<>(List.of(doctor,lead)),new TreeSet<>(recipients(nobody)));
  assertEquals("nobody_on_duty",admin().queryForObject("SELECT reason FROM medicuria_operations.notification_role_holds WHERE item_id=?",String.class,nobody));
  rota.set(null);
  UUID unread=message("role:DOCTOR");s.dispatchBatch(worker(),10);
  assertEquals(2,recipients(unread).size(),"an unreadable rota never keeps an alert back");
 }
 @Test void anUnansweredCriticalAlertAlsoReachesTheSecondJobs(){
  var s=service();template(s);grant(director);holds(director,"JOB_MEDICAL_DIRECTOR","30 days");
  UUID id=message(nurse.toString());s.dispatchBatch(worker(),10);
  admin().update("UPDATE medicuria_operations.notification_jobs SET ack_deadline_at=now()-interval '1 minute' WHERE item_id=?",id);
  s.escalateOverdue(as(maker,"m37:escalate"),10);
  assertEquals("ESCALATED",state(id));assertEquals(List.of(director),recipients(id));
  s.acknowledge(as(director,"m37:inbox"),id);assertEquals("ACKNOWLEDGED",state(id));
 }
// ---- a person's call for help reaches somebody else, and the caller hears when it does not (found 23 December 2026)
 private UUID call(NotificationDeliveryService s,UUID caller){
  return s.compose(as(service,"m37:create"),UUID.randomUUID(),"role:DOCTOR","Report about a patient","Open it.","HIGH","en",null,caller).id();
 }
 private List<String> told(UUID who){return admin().queryForList("SELECT i.fields->>'title' FROM medicuria_operations.items i JOIN medicuria_operations.notification_jobs n ON n.item_id=i.id "+
  "WHERE i.cell_id=? AND i.facility_id=? AND n.recipient_ref=? ORDER BY i.created_at",String.class,cell,facility,"staff:"+who);}
 @Test void aCallNeverGoesBackToTheDoctorWhoMadeIt(){
  var s=service();holds(doctor,"JOB_DOCTOR","30 days");holds(lead,"JOB_DOCTOR","30 days");rota.set(Set.of(doctor));
  UUID id=call(s,doctor);s.dispatchBatch(worker(),10);
  assertEquals("DELIVERED",state(id));assertEquals(List.of(lead),recipients(id),"only the caller is on duty: a colleague of the same job is called");
  assertEquals(List.of(),told(doctor));
 }
 @Test void aCallWithoutAnotherDoctorGoesToTheSecondCallAndTheCallerIsToldOnce(){
  var s=service();grant(director);holds(doctor,"JOB_DOCTOR","30 days");holds(director,"JOB_MEDICAL_DIRECTOR","30 days");rota.set(Set.of(doctor));
  UUID id=call(s,doctor);s.dispatchBatch(worker(),10);s.dispatchBatch(worker(),10);
  assertEquals("DELIVERED",state(id));assertEquals(List.of(director),recipients(id));
  assertEquals(1,told(doctor).size());assertTrue(told(doctor).getFirst().contains("No doctor on duty received your call"));
 }
 @Test void aCallThatReachesNobodyIsHeldAndTheCallerIsToldOnce(){
  var s=service();holds(doctor,"JOB_DOCTOR","30 days");
  UUID id=call(s,doctor);s.dispatchBatch(worker(),10);due(id);s.dispatchBatch(worker(),10);
  assertEquals("QUEUED",state(id));assertEquals(1,told(doctor).size());assertTrue(told(doctor).getFirst().contains("reached nobody"));
  /* service() has granted the right already; now the job too */ holds(lead,"JOB_DOCTOR","30 days");due(id);s.dispatchBatch(worker(),10);
  assertEquals("DELIVERED",state(id));assertEquals(List.of(lead),recipients(id));
 }
 @Test void aCallNobodyAnswersIsPassedOnAndTheCallerHearsIt(){
  var s=service();grant(director);holds(lead,"JOB_DOCTOR","30 days");holds(director,"JOB_MEDICAL_DIRECTOR","30 days");rota.set(Set.of(lead));
  UUID id=call(s,nurse);s.dispatchBatch(worker(),10);assertEquals(List.of(lead),recipients(id));
  admin().update("UPDATE medicuria_operations.notification_jobs SET ack_deadline_at=now()-interval '1 minute' WHERE item_id=?",id);
  s.escalateOverdue(as(maker,"m37:escalate"),10);
  assertEquals("ESCALATED",state(id));assertEquals(new TreeSet<>(List.of(lead,director)),new TreeSet<>(recipients(id)));
  assertEquals(1,told(nurse).size());assertTrue(told(nurse).getFirst().contains("Nobody has answered your call"));
 }
 @Test void aPersonCannotNameAColleagueAsTheCaller(){
  var s=service();
  refused("invalid_reference",()->s.compose(as(nurse,"m37:create","m37:inbox"),UUID.randomUUID(),"role:DOCTOR","T","B","HIGH","en",null,doctor));
 }
 // ---- a route is checked against the staff of today (found on live, 23 December 2026)
 private final UUID ghost=UUID.randomUUID(),accountant=UUID.randomUUID(),answerable=UUID.randomUUID();
 /** The case of the live hospital: the only person of the active route, also the one asked instead, has an account and a grant but no job here. */
 private void ghostRoute(NotificationDeliveryService s,String escalation){
  template(s);grant(ghost);route(s,"M06_ON_DUTY_TEAM",List.of(ward),escalation);shifts.set(Map.of(ward,Set.of(ghost)));
 }
 private Boolean namesNobody(NotificationDeliveryService s){
  return s.listRoleRoutes(worker()).stream().filter(r->"ACTIVE".equals(r.status())&&"M06_ON_DUTY_TEAM".equals(r.roleKey())).findFirst().orElseThrow().namesNobody();
 }
 @Test void aRouteWhoseOnlyMemberDoesNotWorkHereGivesTheAlertToTheDoctorsAndNurses(){
  var s=service();ghostRoute(s,"staff:"+ghost);grant(accountant);
  holds(doctor,"JOB_DOCTOR","30 days");holds(nurse,"JOB_NURSE","30 days");holds(accountant,"JOB_ACCOUNTANT","30 days");
  UUID all=alert("role:M06_ON_DUTY_TEAM");s.dispatchBatch(worker(),10);
  assertEquals("DELIVERED",state(all));assertEquals(new TreeSet<>(List.of(doctor,nurse)),new TreeSet<>(recipients(all)),"no rota: everybody of these jobs");
  rota.set(Set.of(nurse));
  UUID onDuty=alert("role:M06_ON_DUTY_TEAM");s.dispatchBatch(worker(),10);
  assertEquals(List.of(nurse),recipients(onDuty),"those on the published rota");
  assertEquals(Boolean.TRUE,namesNobody(s));
  assertEquals("ACTIVE",s.listRoleRoutes(worker()).getFirst().status(),"the route itself is not changed");
  // One member who works here is enough: the stranger is left out and the list is right again.
  holds(lead,"JOB_NURSE","30 days");rota.set(null);shifts.set(Map.of(ward,Set.of(ghost,lead)));
  UUID mixed=alert("role:M06_ON_DUTY_TEAM");s.dispatchBatch(worker(),10);
  assertEquals(List.of(lead),recipients(mixed));assertEquals(Boolean.FALSE,namesNobody(s));
 }
 @Test void aPersonAskedInsteadWhoLeftIsPassedOver(){
  var s=service();ghostRoute(s,"staff:"+ghost);holds(doctor,"JOB_DOCTOR","30 days");holds(ghost,"JOB_NURSE","-1 day");
  shifts.set(Map.of());
  UUID id=alert("role:M06_ON_DUTY_TEAM");s.dispatchBatch(worker(),10);
  assertEquals("DELIVERED",state(id));assertEquals(List.of(doctor),recipients(id));assertEquals(Boolean.TRUE,namesNobody(s));
 }
 @Test void whileItIsNotKnownWhoWorksHereTheRouteAndTheAccountablePeopleAreTold(){
  var s=service();ghostRoute(s,"staff:"+ghost);grant(answerable,"m37:inbox,m37:acknowledge");
  UUID id=alert("role:M06_ON_DUTY_TEAM");s.dispatchBatch(worker(),10);
  assertEquals("DELIVERED",state(id));assertEquals(new TreeSet<>(List.of(ghost,answerable)),new TreeSet<>(recipients(id)));
  assertNull(namesNobody(s),"not known is not the same as nobody");
 }
 @Test void anAlertNobodyAnswersReachesManagementWhenNobodyHoldsTheSecondJobs(){
  var s=service();ghostRoute(s,"staff:"+ghost);grant(director);holds(nurse,"JOB_NURSE","30 days");holds(director,"JOB_HOSPITAL_DIRECTOR","30 days");
  UUID id=message("role:M06_ON_DUTY_TEAM");s.dispatchBatch(worker(),10);assertEquals(List.of(nurse),recipients(id));
  admin().update("UPDATE medicuria_operations.notification_jobs SET ack_deadline_at=now()-interval '1 minute' WHERE item_id=?",id);
  s.escalateOverdue(as(maker,"m37:escalate"),10);
  assertEquals("ESCALATED",state(id));assertEquals(new TreeSet<>(List.of(nurse,director)),new TreeSet<>(recipients(id)));
 }
 @Test void managementHearsOnceADayOfATimeWithoutAnybodyOnDuty(){
  var s=service();var sweep=as(service,"m37:escalate");holds(doctor,"JOB_DOCTOR","30 days");
  assertFalse(s.warnDutyGaps(sweep),"silent while the rota is not connected");
  rota.set(Set.of(doctor));
  assertTrue(s.warnDutyGaps(sweep));assertFalse(s.warnDutyGaps(sweep));assertEquals(1,copies().size());
 }
 @Test void theJobsOfAnAlertRoleAreAnAuditedSetting(){
  var s=service();
  refused("capability_denied",()->s.putAlertCover(as(maker,"m37:deliver"),Map.of("DOCTOR",List.of("JOB_SURGEON")),List.of("JOB_DOCTOR"),0));
  refused("invalid_settings",()->s.putAlertCover(worker(),Map.of("DOCTOR",List.of()),List.of("JOB_DOCTOR"),0));
  assertEquals(1,s.putAlertCover(worker(),Map.of("DOCTOR",List.of("JOB_SURGEON")),List.of("JOB_MEDICAL_DIRECTOR"),0));
  var c=s.getAlertCover(worker());
  assertEquals(List.of("JOB_SURGEON"),c.roles().getFirst().jobs());assertEquals(List.of("JOB_MEDICAL_DIRECTOR"),c.escalationJobs());
  assertEquals(List.of("JOB_FINANCE_MANAGER"),c.otherRoles().stream().filter(r->r.role().equals("IMAGING_PRICE_REVIEWER")).findFirst().orElseThrow().jobs(),"finance hears of a price imaging asks for");
  refused("stale_revision",()->s.putAlertCover(worker(),Map.of(),List.of("JOB_DOCTOR"),0));
 }

 @Test void directorAndAdministratorReceiveACopyWithoutAShiftAndCannotCloseTheDoctorsAlert(){
  var s=service();template(s);grant(director);grant(administrator);
  holds(director,"JOB_HOSPITAL_DIRECTOR","30 days");holds(administrator,"JOB_IT_ADMINISTRATOR","30 days");
  shifts.set(null); // the roster does not answer: management is never read from it
  UUID id=alert(doctor.toString());
  s.dispatchBatch(worker(),10);s.dispatchBatch(worker(),10);
  assertEquals("DELIVERED",state(id));assertEquals(1,copies().size());UUID copy=copies().getFirst();
  assertEquals("DELIVERED",state(copy));assertEquals(new TreeSet<>(List.of(director,administrator)),new TreeSet<>(recipients(copy)));
  var row=s.inbox(as(director,"m37:inbox"),null,null,50).getFirst();
  assertEquals(copy,row.get("item_id"));assertEquals("CRITICAL",row.get("severity"));assertNull(row.get("reference"),"no patient, encounter or observation");
  refused("not_found",()->s.acknowledge(as(director,"m37:inbox"),id));
  s.acknowledge(as(director,"m37:inbox"),copy);
  assertEquals("ACKNOWLEDGED",state(copy));assertEquals("DELIVERED",state(id),"the doctor's own alert stays open");
 }

 @Test void aHeldAlertStaysWithTheCareTeamAndManagementIsToldOnce(){
  var s=service();template(s);grant(director);holds(director,"JOB_HOSPITAL_DIRECTOR","30 days");
  route(s,"M06_ON_DUTY_TEAM",List.of(ward),"staff:"+unrostered);shifts.set(Map.of());
  UUID id=alert("role:M06_ON_DUTY_TEAM");
  s.dispatchBatch(worker(),10);due(id);s.dispatchBatch(worker(),10);
  assertEquals("QUEUED",state(id));assertEquals(1,copies().size());assertEquals(List.of(director),recipients(copies().getFirst()));
  shifts.set(Map.of(ward,Set.of(nurse)));due(id);s.dispatchBatch(worker(),10);
  assertEquals(List.of(nurse),recipients(id));assertEquals(1,copies().size());
 }

 @Test void withoutAHolderTheCopyWaitsForOneAndAnEndedJobReceivesNothing(){
  var s=service();template(s);grant(director);grant(administrator);holds(administrator,"JOB_IT_ADMINISTRATOR","-1 day");
  alert(doctor.toString());s.dispatchBatch(worker(),10);s.dispatchBatch(worker(),10);
  UUID copy=copies().getFirst();assertEquals("QUEUED",state(copy));
  assertEquals(List.of(copy),ids(s.inbox(as(checker,"m37:acknowledge"),null,null,50)));
  assertEquals(List.of(0,0),s.getUrgentAlertReceivers(worker()).holders().stream().map(NotificationDeliveryService.JobHolders::count).toList());
  holds(director,"JOB_HOSPITAL_DIRECTOR","30 days");due(copy);s.dispatchBatch(worker(),10);
  assertEquals(List.of(director),recipients(copy));
 }

 @Test void aRefusedAlertStillReachesManagementAndAPersonsMessageIsNotCopied(){
  var s=service();grant(director);holds(director,"JOB_HOSPITAL_DIRECTOR","30 days");
  UUID id=alert("nobody-known"); // an address no inbox belongs to: M37 refuses the alert itself
  s.dispatchBatch(worker(),10);s.dispatchBatch(worker(),10);
  assertEquals("DEAD_LETTERED",state(id));assertEquals(List.of(director),recipients(copies().getFirst()));
  message(doctor.toString());s.dispatchBatch(worker(),10);
  assertEquals(1,copies().size(),"a message a person wrote is not copied");
 }

 @Test void anAlertWithoutATemplateIsDeliveredAndItsSenderLearnsWhenItArrived(){
  var s=service();route(s,"M06_ON_DUTY_TEAM",List.of(ward),"staff:"+unrostered);shifts.set(Map.of());
  var relay=new OperationWorkflow.Actor(service,cell,facility,Set.of("m37:create"));UUID command=UUID.randomUUID();
  UUID id=s.compose(relay,command,"role:M06_ON_DUTY_TEAM","Synthetic","Synthetic","CRITICAL","en").id();
  admin().update("UPDATE medicuria_operations.notification_jobs SET template_ref='NO_SUCH_TEMPLATE' WHERE item_id=?",id);
  s.dispatchBatch(worker(),10);
  assertEquals(false,s.reached(relay,command).get("reached"),"taken by M37, in nobody's inbox");
  shifts.set(Map.of(ward,Set.of(nurse)));due(id);s.dispatchBatch(worker(),10);
  assertEquals("DELIVERED",state(id));assertEquals(List.of(nurse),recipients(id));
  assertEquals(true,s.reached(relay,command).get("reached"));assertEquals(id,s.reached(relay,command).get("itemId"));
  refused("not_found",()->s.reached(as(maker,"m37:create"),command));
  refused("capability_denied",()->s.reached(as(maker,"m37:inbox"),command));
 }

 @Test void remindersOfOneObservationStandOnceInTheInboxAndReachManagementOnce(){
  var s=service();template(s);grant(director);holds(director,"JOB_HOSPITAL_DIRECTOR","30 days");
  UUID first=alert(doctor.toString()),second=alert(doctor.toString()),other=alert(doctor.toString());
  for(UUID id:List.of(first,second))admin().update("UPDATE medicuria_operations.items SET fields=jsonb_set(fields,'{escalationRef}','\"m06:same/event/observation\"') WHERE id=?",id);
  admin().update("UPDATE medicuria_operations.items SET fields=jsonb_set(fields,'{escalationRef}','\"m06:another/event/observation\"') WHERE id=?",other);
  admin().update("UPDATE medicuria_operations.notification_jobs SET created_at=created_at-interval '1 minute' WHERE item_id=?",first);
  s.dispatchBatch(worker(),10);s.dispatchBatch(worker(),10);
  var all=ids(s.inbox(as(doctor,"m37:inbox"),null,null,50));
  assertEquals(2,all.size());assertTrue(all.containsAll(List.of(second,other)),"the newest message of each event");
  assertEquals(2,s.inbox(as(doctor,"m37:inbox"),null,null,2).size(),"a page is filled up");
  // Page by page, an older reminder never comes back on a later page (found by the review).
  List<UUID> paged=new ArrayList<>();String at=null;UUID last=null;
  for(var page=s.inbox(as(doctor,"m37:inbox"),null,null,1);!page.isEmpty();page=s.inbox(as(doctor,"m37:inbox"),at,last,1)){
   var row=page.getFirst();last=(UUID)row.get("item_id");paged.add(last);
   at=((java.sql.Timestamp)row.get("created_at")).toInstant().truncatedTo(java.time.temporal.ChronoUnit.MILLIS).toString();
   assertTrue(paged.size()<5);
  }
  assertEquals(2,paged.size());assertFalse(paged.contains(first));
  assertEquals(1,s.inbox(as(doctor,"m37:inbox"),null,null,1,first).size(),"its own address still opens it");
  assertEquals(2,copies().size(),"one copy for each event");
 }

 @Test void theReceivingJobsAreAnAuditedSettingAndTheBuiltInRoleHasNoRoute(){
  var s=service();
  assertEquals(List.of("JOB_HOSPITAL_DIRECTOR","JOB_IT_ADMINISTRATOR"),s.getUrgentAlertReceivers(worker()).jobs());
  refused("capability_denied",()->s.putUrgentAlertReceivers(as(maker,"m37:deliver"),List.of("JOB_HOSPITAL_DIRECTOR"),0));
  refused("invalid_settings",()->s.putUrgentAlertReceivers(worker(),List.of(),0));
  refused("invalid_settings",()->s.putUrgentAlertReceivers(worker(),List.of("a,b"),0));
  assertEquals(1,s.putUrgentAlertReceivers(worker(),List.of("JOB_HOSPITAL_DIRECTOR"),0));
  refused("stale_revision",()->s.putUrgentAlertReceivers(worker(),List.of("JOB_IT_ADMINISTRATOR"),0));
  assertEquals(List.of("JOB_HOSPITAL_DIRECTOR"),s.getUrgentAlertReceivers(worker()).jobs());
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.notification_settings_audit WHERE cell_id=? AND facility_id=? AND event='M37_SETTINGS_CHANGED' AND actor_id=?",Integer.class,cell,facility,maker));
  refused("invalid_role_route",()->s.proposeRoleRoute(as(maker,"m37:approve"),"HOSPITAL_MANAGEMENT",List.of(ward),"staff:"+lead,"Synthetic route"));
 }
}
