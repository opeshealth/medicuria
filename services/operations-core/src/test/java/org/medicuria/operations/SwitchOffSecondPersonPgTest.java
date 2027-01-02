package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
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

/** V1666: a rule that asks for a second person is switched off by two people, in the service and in PostgreSQL. Synthetic data only. */
final class SwitchOffSecondPersonPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),otherFacility=UUID.randomUUID(),maker=UUID.randomUUID(),checker=UUID.randomUUID();
 private final JsonMapper json=JsonMapper.builder().build();
 private DataSource shared;
 private void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private JdbcTemplate root(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private DataSource ds(){if(shared==null)shared=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));return shared;}
 private FacilitySettings settings(){
  var store=new OperationsStore(new JdbcTemplate(ds()),json,new DataSourceTransactionManager(ds()),"medicuria_operations_runtime");
  return new FacilitySettings(store,new JdbcTemplate(ds()),json,15);
 }
 private OperationWorkflow.Actor who(UUID id,UUID f,String...p){return new OperationWorkflow.Actor(id,cell,f,Set.of(p));}
 private static String denied(Runnable r){try{r.run();return "NO_ERROR";}catch(WorkflowViolation v){return v.getMessage();}}
 @SuppressWarnings("unchecked") private static Map<String,Object> entry(Map<String,Object> view,String key){
  return ((List<Map<String,Object>>)view.get("settings")).stream().filter(x->key.equals(x.get("key"))).findFirst().orElseThrow();
 }
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> proposals(Map<String,Object> view){return (List<Map<String,Object>>)view.get("proposals");}

 private static final String STOCK="stock_exit_needs_second_person",FORMS="stock_forms_single_person_allowed",SWITCH="switch_off_needs_second_person";
 private static FacilitySettings.Change to(int value,long version){return new FacilitySettings.Change(value,version,"One storekeeper on duty",UUID.randomUUID());}
 private static FacilitySettings.ProposalDecision yes(){return new FacilitySettings.ProposalDecision(true,null,UUID.randomUUID());}
 private static UUID open(Map<String,Object> view,String key){return UUID.fromString(String.valueOf(((Map<?,?>)entry(view,key).get("proposal")).get("proposalId")));}
 private static int value(Map<String,Object> view,String key){return ((Number)entry(view,key).get("value")).intValue();}
 private OperationWorkflow.Actor administrator(){return who(maker,facility,"m22:configure","m29:settings_manage");}
 private OperationWorkflow.Actor director(){return who(checker,facility,"m22:configure","m29:settings_manage");}

 @Test void everySettingThatAsksForASecondPersonIsKnownByItsName(){
  // A setting of this kind whose name does not say so would be switched off by one person.
  for(var module:FacilitySettings.SPECS.entrySet())for(var s:module.getValue()){
   if(s.key().contains("second_person")||s.key().contains("person_allowed"))assertNotNull(FacilitySettings.safeValue(s.key()),module.getKey()+" "+s.key());
   if(FacilitySettings.safeValue(s.key())!=null){assertEquals(SettingSpec.Type.INTEGER,s.type(),s.key());assertEquals(0,s.min());assertEquals(1,s.max());}
  }
  assertEquals(1L,FacilitySettings.safeValue(SWITCH));assertEquals(0L,FacilitySettings.safeValue(FORMS));assertNull(FacilitySettings.safeValue("expiry_warning_days"));
 }
 @Test void switchingOffWaitsForAnotherPersonAndSwitchingOnDoesNot(){
  ready();var s=settings();
  var off=to(0,0);var v=s.change(administrator(),"M22",STOCK,off);
  assertEquals(1,value(v,STOCK),"still on");UUID id=open(v,STOCK);
  assertEquals(id,open(s.change(administrator(),"M22",STOCK,off),STOCK),"a repeated send is the same wish");
  assertEquals("second_person_required",denied(()->s.decide(administrator(),"M22",id,yes())));
  assertEquals("capability_denied",denied(()->s.decide(who(checker,facility,"m22:read"),"M22",id,yes())));
  assertEquals("not_found",denied(()->s.decide(who(checker,otherFacility,"m22:configure"),"M22",id,yes())));
  assertEquals(List.of(true),s.waiting(administrator(),List.of("M22")).stream().map(x->x.get("mine")).toList());
  assertEquals(List.of(false),s.waiting(director(),List.of("M22")).stream().map(x->x.get("mine")).toList());
  v=s.decide(director(),"M22",id,yes());
  assertEquals(0,value(v,STOCK));assertFalse(entry(v,STOCK).containsKey("proposal"),"switching it on again waits for nobody");
  assertTrue(s.waiting(director(),List.of("M22")).isEmpty());
  s.change(administrator(),"M22",STOCK,off); // the retry of a wish that was decided meanwhile
  assertEquals(1,value(s.change(administrator(),"M22",STOCK,to(1,1)),STOCK));
  assertTrue(entry(s.view(administrator(),"M22"),STOCK).containsKey("proposal"));
  // Where 0 asks for the second person, 1 is what waits. Any other setting is changed by one person.
  assertEquals(0,value(s.change(administrator(),"M22",FORMS,to(1,0)),FORMS));
  assertEquals(45,value(s.change(administrator(),"M22","expiry_warning_days",to(45,0)),"expiry_warning_days"));
 }
 @Test void theAddressOfTheStaffAppAndTheNamedRulesTakeTwoPeople(){
  ready();var s=settings();String app="staff_app_download",good="https://hospital.example.invalid/staff.apk";
  var v=s.change(administrator(),"M29",app,new FacilitySettings.Change(good,0L,"The app moved to our server",UUID.randomUUID()));
  assertNotEquals(good,entry(v,app).get("value"),"nothing changes yet");UUID id=open(v,app);
  assertEquals("second_person_required",denied(()->s.decide(administrator(),"M29",id,yes())));
  assertEquals(good,entry(s.decide(director(),"M29",id,yes()),app).get("value"));
  var buyer=who(maker,facility,"m21:configure");
  assertEquals(1,value(s.change(buyer,"M21","supplier_payment_separate_people",to(0,0)),"supplier_payment_separate_people"));
  assertEquals(1,value(s.change(administrator(),"M22","request_receipt_by_other_required",to(0,0)),"request_receipt_by_other_required"));
  assertEquals(0,value(s.change(administrator(),"M22","recall_close_releases_stock",to(1,0)),"recall_close_releases_stock"),"here on is the loose value");
  // PostgreSQL refuses each of them without the approval, also past the service.
  var tx=new org.springframework.transaction.support.TransactionTemplate(new DataSourceTransactionManager(ds()));
  for(String[] x:new String[][]{{"M29",app,"\"https://other.example.invalid/a.apk\""},{"M21","supplier_payment_separate_people","0"},{"M22","request_receipt_by_other_required","0"},{"M22","recall_close_releases_stock","1"},{"M14","cssd_failed_biological_test_stops_steriliser","0"},{"M27","police_clearance_before_release","0"},{"M14","theatre_exception_before_confirmation","1"}}){
   var e=assertThrows(org.springframework.dao.DataAccessException.class,()->tx.executeWithoutResult(t->{var q=new JdbcTemplate(ds());
    q.queryForList("SELECT set_config('medicuria.cell',?,true),set_config('medicuria.facility',?,true)",cell.toString(),facility.toString());
    if("theatre_exception_before_confirmation".equals(x[1]))q.update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,?,?,'0'::jsonb,?)",cell,facility,x[0],x[1],maker);
    q.update("INSERT INTO medicuria_operations.facility_settings AS f(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,?,?,?::jsonb,?) "+
     "ON CONFLICT(cell_id,facility_id,module_id,setting_key) DO UPDATE SET value=EXCLUDED.value,version=f.version+1,updated_by=EXCLUDED.updated_by",cell,facility,x[0],x[1],x[2],maker);}),x[1]);
   assertTrue(e.getMessage().contains("switch_off_needs_second_person"),x[1]+" "+e.getMessage());
  }
 }
 @Test void aRefusalLeavesTheRuleOn(){
  ready();var s=settings();UUID id=open(s.change(administrator(),"M22",STOCK,to(0,0)),STOCK);
  var v=s.decide(director(),"M22",id,new FacilitySettings.ProposalDecision(false,"Two people are on duty",UUID.randomUUID()));
  assertEquals(1,value(v,STOCK));assertNull(entry(v,STOCK).get("proposal"));
 }
 @Test void theHospitalMayLetOnePersonDoItButNotDecideThatAlone(){
  ready();var s=settings();
  UUID id=open(s.change(administrator(),"M29",SWITCH,to(0,0)),SWITCH);
  assertEquals("second_person_required",denied(()->s.decide(administrator(),"M29",id,yes())));
  s.decide(director(),"M29",id,yes());
  assertEquals(0,value(s.change(administrator(),"M22",STOCK,to(0,0)),STOCK));
 }
 @Test void aRuleAlreadyOffStaysOff(){
  ready();
  root().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22',?,'0'::jsonb,?)",cell,facility,STOCK,maker);
  assertEquals(0,value(settings().view(administrator(),"M22"),STOCK));
 }
 @Test void theDatabaseRefusesASwitchOffWithoutTheApproval(){
  ready();
  var store=new OperationsStore(new JdbcTemplate(ds()),json,new DataSourceTransactionManager(ds()),"medicuria_operations_runtime");var direct=new JdbcTemplate(ds());
  Runnable write=()->store.scoped(administrator(),()->direct.update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M22',?,'0'::jsonb,?)",cell,facility,STOCK,maker));
  var refused=assertThrows(Exception.class,write::run);
  assertTrue(String.valueOf(org.springframework.core.NestedExceptionUtils.getMostSpecificCause(refused).getMessage()).contains("switch_off_needs_second_person"),refused.toString());
  settings().change(administrator(),"M22",STOCK,to(0,0));
  assertThrows(Exception.class,write::run,"a wish is not an approval");
 }
}
