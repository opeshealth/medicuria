package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.time.Clock;
import java.time.Duration;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.springframework.jdbc.datasource.SingleConnectionDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/**
 * Declaring an emergency reaches the staff inside the hospital, and a casualty can still be identified after the stand-down. Real PostgreSQL through the
 * restricted runtime role; test values only. Runs when MEDICURIA_OPS_PG_TEST=1.
 */
final class EmergencyStatusNoticePgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),director=UUID.randomUUID(),nurse=UUID.randomUUID(),pharmacist=UUID.randomUUID();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private final JsonMapper json=JsonMapper.builder().build();
 private final DataSource ds=new DriverManagerDataSource(String.valueOf(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL")),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private final JdbcTemplate jdbc=new JdbcTemplate(ds);
 private final OperationsStore store=new OperationsStore(jdbc,json,new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
 private final NotificationDeliveryService m37=new NotificationDeliveryService(store,jdbc,new OperationsConnectorService(store,jdbc),new NotificationDispatcher(){
   public String provider(){return "none";}
   public DispatchResult dispatch(DispatchRequest r){throw new AssertionError("an internal message never leaves the hospital");}
  },new NotificationRetryPolicy(Duration.ofSeconds(30),Duration.ofMinutes(30),()->0.5),new NotificationRateLimiter(store,jdbc,20),json,Clock.systemUTC(),1000,1000,1000,(a,b,c)->{throw new AssertionError("no outside address is looked up");});
 private final EmergencyStatus status=new EmergencyStatus(store,jdbc,json,m37);
 private final CasualtyBoard board=new CasualtyBoard(store,jdbc,json);
 private OperationWorkflow.Actor boss(){return new OperationWorkflow.Actor(director,cell,fac,Set.of("m29:emergency_declare","m29:casualty_record"));}
 private JdbcTemplate admin(){
  var j=new JdbcTemplate(new SingleConnectionDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD"),true));
  j.queryForObject("SELECT set_config('medicuria.cell',?,false)||set_config('medicuria.facility',?,false)",String.class,cell.toString(),fac.toString());return j;
 }
 private void staff(UUID who,String job){
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,ARRAY['m37:inbox'],true,now()-interval '1 hour',now()+interval '1 day',now()+interval '1 day',?,'test')",cell,fac,who,UUID.randomUUID());
  admin().update("INSERT INTO medicuria_operations.staff_job_holders(cell_id,facility_id,actor_id,profile_code,source_ref,ends_at) VALUES(?,?,?,?,'job-assignment',now()+interval '1 day')",cell,fac,who,job);
 }
 private List<String> titles(UUID who){
  return admin().queryForList("SELECT i.fields->>'title' FROM medicuria_operations.items i JOIN medicuria_operations.notification_role_deliveries d ON d.item_id=i.id WHERE i.cell_id=? AND i.facility_id=? AND d.staff_ref=? ORDER BY i.created_at",
   String.class,cell,fac,who);
 }
 private String severity(String title){
  return admin().queryForObject("SELECT DISTINCT fields->>'severity' FROM medicuria_operations.items WHERE cell_id=? AND facility_id=? AND fields->>'title' LIKE ?",String.class,cell,fac,title);
 }
 private static EmergencyStatus.Change to(String level,long version,UUID command){
  boolean normal="NORMAL".equals(level);
  return new EmergencyStatus.Change(level,normal?null:"ROAD_TRAFFIC",normal?null:"Bus crash",normal?null:20,normal?null:"Main road",version,"Test of the alert",command);
 }

 @Test void theStaffAreToldOnceForEachChangeOfLevel(){
  ready();staff(director,"JOB_HOSPITAL_DIRECTOR");staff(nurse,"JOB_NURSE");staff(pharmacist,"JOB_PHARMACIST");
  UUID command=UUID.randomUUID();
  assertEquals(2,status.change(boss(),to("MASS_CASUALTY",0,command)).get("told"),"everybody but the person who declared");
  status.change(boss(),to("MASS_CASUALTY",0,command));
  assertEquals(List.of("Mass casualty declared / Afflux massif déclaré"),titles(nurse),"a retry tells nobody twice");
  assertEquals("CRITICAL",severity("Mass casualty%"));
  status.change(boss(),to("NORMAL",1,UUID.randomUUID()));
  assertEquals(2,titles(pharmacist).size());
  assertEquals("MEDIUM",severity("Emergency over%"),"only the mass casualty is critical");
 }
 private OperationWorkflow.Actor reader(UUID who){return new OperationWorkflow.Actor(who,cell,fac,Set.of("m37:inbox"));}
 /** The newest mass casualty message in this person's inbox. */
 private Map<String,Object> alarm(UUID who){
  return m37.inbox(reader(who),null,null,50).stream().filter(r->String.valueOf(r.get("title")).startsWith("Mass casualty")).findFirst().orElseThrow();
 }
 private void waits(UUID who,boolean yes,String why){
  var r=alarm(who);assertEquals(!yes,r.get("acknowledged"),why);assertEquals(yes,r.get("actionRequired"),why);
 }
 @Test void aMassCasualtyIsCalmForWhoAcknowledgedAndForEverybodyWhenItIsOver(){
  ready();staff(nurse,"JOB_NURSE");staff(pharmacist,"JOB_PHARMACIST");
  status.change(boss(),to("MASS_CASUALTY",0,UUID.randomUUID()));
  UUID first=(UUID)alarm(nurse).get("item_id");
  waits(nurse,true,"new");assertEquals(false,alarm(nurse).get("noteRequired"),"a note could not be kept for each reader");
  m37.markRead(reader(nurse),List.of(first));
  waits(nurse,true,"reading never quiets a critical message");
  m37.acknowledge(reader(nurse),first,"");m37.acknowledge(reader(nurse),first);
  waits(nurse,false,"acknowledged by the nurse");waits(pharmacist,true,"the pharmacist has not answered");
  assertEquals(nurse,alarm(nurse).get("acknowledged_by"));assertNotNull(alarm(nurse).get("acknowledged_at"));
  assertNull(alarm(pharmacist).get("acknowledged_by"));
  status.change(boss(),to("NORMAL",1,UUID.randomUUID()));
  waits(pharmacist,false,"the emergency is over");assertNull(alarm(pharmacist).get("acknowledged_by"),"nobody is said to have acknowledged");
  var steps=m37.history(reader(pharmacist),first);
  assertEquals(List.of(nurse.toString()),steps.stream().filter(h->"READ".equals(h.get("event"))).map(h->h.get("actor_ref")).toList());
  assertEquals(List.of(nurse.toString()),steps.stream().filter(h->"ACKNOWLEDGED".equals(h.get("event"))).map(h->h.get("actor_ref")).toList(),"once, also after a retry");
  status.change(boss(),to("MASS_CASUALTY",2,UUID.randomUUID()));
  assertNotEquals(first,alarm(nurse).get("item_id"));
  waits(nurse,true,"a second drill alerts again");waits(pharmacist,true,"a second drill alerts again");
 }
 @Test void theHospitalChoosesWhoIsTold(){
  ready();staff(nurse,"JOB_NURSE");staff(pharmacist,"JOB_PHARMACIST");
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M29','emergency_status_audience','\"ED\"'::jsonb,?)",cell,fac,director);
  assertEquals(1,status.change(boss(),to("ALERT",0,UUID.randomUUID())).get("told"));
  assertEquals(List.of(),titles(pharmacist));assertEquals(1,titles(nurse).size());
 }
 @Test void anAlertIsDeclaredEvenWhenNobodyCanBeTold(){
  ready();
  var m=status.change(boss(),to("ALERT",0,UUID.randomUUID()));
  assertEquals("ALERT",m.get("level"));assertEquals(0,m.get("told"));
 }
 @Test void aCasualtyIsIdentifiedAfterTheStandDown(){
  ready();
  status.change(boss(),to("MASS_CASUALTY",0,UUID.randomUUID()));
  var c=board.register(boss(),new CasualtyBoard.Register("IMMEDIATE",null,null,"Blue shirt",UUID.randomUUID()));
  UUID id=UUID.fromString((String)c.get("casualtyId"));
  status.change(boss(),to("NORMAL",1,UUID.randomUUID()));
  var list=board.list(boss(),1L);
  assertEquals(false,list.get("canRecord"));assertEquals(true,list.get("canIdentify"));
  UUID patient=UUID.randomUUID();
  assertEquals(patient.toString(),board.command(boss(),id,new CasualtyBoard.Command("IDENTIFY",1L,null,patient,null,null,null,UUID.randomUUID())).get("patientId"));
  assertEquals("incident_closed",assertThrows(WorkflowViolation.class,()->board.command(boss(),id,new CasualtyBoard.Command("TRIAGE",2L,"MINIMAL",null,null,null,null,UUID.randomUUID()))).getMessage());
 }
}
