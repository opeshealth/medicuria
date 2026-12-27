package org.medicuria.operations;

import static org.junit.jupiter.api.Assertions.*;
import java.nio.charset.StandardCharsets;
import java.time.*;
import java.util.*;
import java.util.concurrent.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;

/** Per-facility settings of M21, M22, M23, M25 and M27 on real PostgreSQL with the restricted runtime role. Synthetic data only. */
final class FacilitySettingsPgTest {
 private final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),admin=UUID.randomUUID();
 private final JsonMapper json=JsonMapper.builder().build();
 private DataSource shared;
 private void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private JdbcTemplate root(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private DataSource ds(){if(shared==null)shared=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));return shared;}
 private OperationsStore store(){return new OperationsStore(new JdbcTemplate(ds()),json,new DataSourceTransactionManager(ds()),"medicuria_operations_runtime");}
 private FacilitySettings settings(){return new FacilitySettings(store(),new JdbcTemplate(ds()),json,15);}
 private OperationWorkflow.Actor act(UUID f,String...p){return new OperationWorkflow.Actor(admin,cell,f,Set.of(p));}
 private OperationWorkflow.Actor configurer(String module){return act(facility,module+":read",module+":configure");}
 private static FacilitySettings.Change ch(Object value,long version){return new FacilitySettings.Change(value,version,"Hospital decision of the board",UUID.randomUUID());}
 private static Map<String,Object> code(String c){return Map.of("code",c,"en","English "+c,"fr","Français "+c);}
 private static String denied(Runnable r){try{r.run();return "NO_ERROR";}catch(WorkflowViolation v){return v.getMessage();}}
 @SuppressWarnings("unchecked") private static Map<String,Object> entry(Map<String,Object> view,String key){
  return ((List<Map<String,Object>>)view.get("settings")).stream().filter(x->key.equals(x.get("key"))).findFirst().orElseThrow();
 }
 @SuppressWarnings("unchecked") private static List<Object> codes(Map<String,Object> entry){
  return ((List<Map<String,Object>>)entry.get("value")).stream().map(x->x.get("code")).toList();
 }

 @Test void everySettingStartsAtTheValueThatWasFixedInCode(){
  ready();var s=settings();
  Map<String,Map<String,Object>> numbers=Map.of("M22",Map.of("expiry_warning_days",30),"M23",Map.of("planner_horizon_days",30,"planner_stale_minutes",120),
   "M25",Map.of("position_stale_minutes",15,"position_max_age_minutes",1440),"M27",Map.of("identity_max_age_seconds",15));
  numbers.forEach((m,want)->want.forEach((k,v)->{
   var e=entry(s.view(act(facility,m.toLowerCase()+":read"),m),k);
   assertEquals(((Number)v).longValue(),((Number)e.get("value")).longValue(),m+"/"+k);assertEquals(0L,e.get("version"));
  }));
  assertEquals(List.of("DAMAGED","WRONG_ITEM","EXCESS","QUALITY","OTHER"),codes(entry(s.view(act(facility,"m21:read"),"M21"),"return_reasons")));
  assertEquals(List.of("REGISTRATION","TAX","QUALIFICATION","INSURANCE","CONTACT","OTHER"),codes(entry(s.view(act(facility,"m21:read"),"M21"),"supplier_document_kinds")));
  assertEquals(List.of("DAMAGED","EXPIRED_WRITE_OFF","LOST","FOUND","DATA_CORRECTION","COUNT_VARIANCE"),codes(entry(s.view(act(facility,"m22:read"),"M22"),"adjustment_reasons")));
  assertEquals(List.of("DELAY","VEHICLE_ISSUE","CANCELLATION_REQUEST","ESCALATION","OTHER"),codes(entry(s.view(act(facility,"m25:read"),"M25"),"exception_kinds")));
 }
 @Test void aChangeNeedsThePermissionTheCurrentVersionAReasonAndASafeValue(){
  ready();var s=settings();var a=configurer("m22");
  assertEquals("capability_denied",denied(()->s.view(act(facility,"m21:read"),"M22")));
  for(String m:List.of("M14","M25","M27"))assertEquals(true,s.view(act(facility,m.toLowerCase()+":configure"),m).get("canEdit"),"whoever changes "+m+" reads it");
  assertEquals("capability_denied",denied(()->s.view(act(facility,"m25:configure"),"M27")),"the right of one module opens no other");
  assertEquals("capability_denied",denied(()->s.change(act(facility,"m22:read"),"M22","expiry_warning_days",ch(60,0))));
  assertEquals("not_found",denied(()->s.view(act(facility,"m24:read"),"M24")));
  assertEquals("not_found",denied(()->s.change(a,"M22","unknown_key",ch(60,0))));
  for(Object bad:Arrays.asList(-1,3651,"60",1.5,null,List.of()))assertEquals("invalid_setting_value",denied(()->s.change(a,"M22","expiry_warning_days",ch(bad,0))));
  assertEquals("invalid_setting_value",denied(()->s.change(a,"M22","expiry_warning_days",new FacilitySettings.Change(60,0L,"no",UUID.randomUUID()))));
  assertEquals("idempotency_key_required",denied(()->s.change(a,"M22","expiry_warning_days",new FacilitySettings.Change(60,0L,"A good reason",null))));
  assertEquals("invalid_setting_value",denied(()->s.change(a,"M22","adjustment_reasons",ch(List.of(code("LOST")),0))),"COUNT_VARIANCE carries a rule and stays");
  assertEquals("invalid_setting_value",denied(()->s.change(a,"M22","adjustment_reasons",ch(List.of(code("COUNT_VARIANCE"),code("COUNT_VARIANCE")),0))));
  assertEquals("invalid_setting_value",denied(()->s.change(a,"M22","adjustment_reasons",ch(List.of(code("COUNT_VARIANCE"),code("bad code")),0))));
  assertEquals("invalid_setting_value",denied(()->s.change(configurer("m27"),"M27","identity_max_age_seconds",ch(121,0))),"the security ceiling stays");
  assertEquals("invalid_setting_value",denied(()->s.change(configurer("m25"),"M25","position_max_age_minutes",ch(1441,0))));
  var first=ch(60,0);
  assertEquals(60L,((Number)entry(s.change(a,"M22","expiry_warning_days",first),"expiry_warning_days").get("value")).longValue());
  assertEquals(1L,entry(s.change(a,"M22","expiry_warning_days",first),"expiry_warning_days").get("version"),"a replay changes nothing");
  assertEquals("idempotency_collision",denied(()->s.change(a,"M22","expiry_warning_days",new FacilitySettings.Change(61,0L,first.reason(),first.commandId()))));
  assertEquals("stale_version",denied(()->s.change(a,"M22","expiry_warning_days",ch(90,0))));
  s.change(a,"M22","expiry_warning_days",ch(90,1));
  var h=root().queryForList("SELECT previous_value::text AS p,value::text AS v,reason,actor_id FROM medicuria_operations.facility_setting_history WHERE cell_id=? ORDER BY version",cell);
  assertEquals(2,h.size());assertNull(h.get(0).get("p"));assertEquals("60",h.get(1).get("p"));assertEquals("90",h.get(1).get("v"));assertEquals(admin,h.get(1).get("actor_id"));
  var other=act(UUID.randomUUID(),"m22:read");
  assertEquals(30L,((Number)entry(s.view(other,"M22"),"expiry_warning_days").get("value")).longValue(),"another hospital keeps its own value");
 }
 @Test void theDatabaseKeepsHistoryPermanentAndHospitalsApart(){
  ready();var s=settings();s.change(configurer("m22"),"M22","expiry_warning_days",ch(45,0));
  JdbcTemplate runtime=new JdbcTemplate(ds());
  assertEquals(0,runtime.queryForObject("SELECT count(*) FROM medicuria_operations.facility_settings",Integer.class),"no scope, no rows");
  assertEquals(0,runtime.queryForObject("SELECT count(*) FROM medicuria_operations.facility_setting_history",Integer.class));
  assertThrows(DataAccessException.class,()->runtime.update("DELETE FROM medicuria_operations.facility_settings"));
  assertThrows(DataAccessException.class,()->root().update("DELETE FROM medicuria_operations.facility_settings WHERE cell_id=?",cell));
  assertThrows(DataAccessException.class,()->root().update("UPDATE medicuria_operations.facility_settings SET value='1' WHERE cell_id=?",cell),"a version jump is needed");
  assertThrows(DataAccessException.class,()->root().update("UPDATE medicuria_operations.facility_setting_history SET reason='rewritten' WHERE cell_id=?",cell));
  assertThrows(DataAccessException.class,()->root().execute("TRUNCATE medicuria_operations.facility_setting_history"));
  for(String t:List.of("facility_settings","facility_setting_history"))
   assertEquals(Boolean.TRUE,root().queryForObject("SELECT relrowsecurity AND relforcerowsecurity FROM pg_class WHERE oid=('medicuria_operations.'||?)::regclass",Boolean.class,t));
 }
 @Test void twoAdministratorsCannotOverwriteEachOther()throws Exception{
  ready();var s=settings();
  try(var pool=Executors.newFixedThreadPool(2)){
   var results=pool.invokeAll(List.<Callable<String>>of(()->denied(()->s.change(configurer("m22"),"M22","expiry_warning_days",ch(40,0))),
    ()->denied(()->s.change(configurer("m22"),"M22","expiry_warning_days",ch(50,0)))));
   var got=new TreeSet<String>();for(var r:results)got.add(r.get());
   assertEquals(Set.of("NO_ERROR","stale_version"),got);
  }
 }
 @Test void aVehiclePositionOlderThanTheFacilityLimitIsRefusedAtOnce(){
  ready();var s=settings();
  var t=new TransportTrackingService(store(),new JdbcTemplate(ds()),json,Clock.systemUTC());
  UUID v=UUID.randomUUID();
  root().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M25','VEHICLE','VEHICLE_AVAILABLE',1,?,?,'{\"plate\":\"SET-1\"}'::jsonb)",v,cell,facility,admin,admin);
  Instant old=Instant.now().minus(Duration.ofHours(2));
  assertEquals(TransportTrackingService.PositionStatus.APPLIED,t.applyPosition(cell,facility,"gps1","k1",fix("a",v,old)));
  s.change(configurer("m25"),"M25","position_max_age_minutes",ch(60,0));
  assertEquals("callback_rejected",denied(()->t.applyPosition(cell,facility,"gps1","k1",fix("b",v,old))));
 }
 private static byte[] fix(String event,UUID v,Instant at){
  return ("{\"eventId\":\""+event+"\",\"vehicleRef\":\""+v+"\",\"latitude\":1,\"longitude\":1,\"accuracyM\":8,\"recordedAt\":\""+at+"\"}").getBytes(StandardCharsets.UTF_8);
 }
 @Test void aStockAdjustmentAcceptsOnlyAReasonOfTheFacilityList(){
  ready();var s=settings();var jdbc=new JdbcTemplate(ds());
  var stock=new StockControlService(store(),jdbc);
  UUID item=UUID.randomUUID();
  root().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M22','STOCK_ITEM','AVAILABLE',1,?,?,'{\"title\":\"synthetic\",\"sku\":\"SET\",\"unit\":\"box\",\"stockClass\":\"GENERAL_SUPPLIES\"}'::jsonb)",item,cell,facility,admin,admin);
  root().update("INSERT INTO medicuria_operations.stock_balances(cell_id,facility_id,item_id,lot_code,bin_code,on_hand,reserved,version) VALUES(?,?,?,'L1','B1',10,0,1)",cell,facility,item);
  var a=act(facility,"m22:count","m22:read");
  assertEquals("adjustment_reason_required",denied(()->stock.requestAdjustment(a,item,adj("THEFT_REPORTED"))));
  s.change(configurer("m22"),"M22","adjustment_reasons",ch(List.of(code("COUNT_VARIANCE"),code("THEFT_REPORTED")),0));
  assertEquals("NO_ERROR",denied(()->stock.requestAdjustment(a,item,adj("THEFT_REPORTED"))));
  assertEquals("adjustment_reason_required",denied(()->stock.requestAdjustment(a,item,adj("LOST"))),"a removed code is refused for new records");
 }
 private static StockControlService.AdjustmentRequest adj(String reason){
  return new StockControlService.AdjustmentRequest("L1","B1","DECREASE",1,reason,"synthetic audit finding",UUID.randomUUID());
 }
 @Test void aFacilityRequestAcceptsOnlyACategoryOfTheFacilityList(){
  ready();var s=settings();var st=store();var a=act(facility,"m23:create","m23:read");
  assertEquals("invalid_facility_category",denied(()->st.create(a,"M23",request("SOLAR_POWER"))));
  s.change(configurer("m23"),"M23","facility_categories",ch(List.of(code("SOLAR_POWER")),0));
  assertEquals("NO_ERROR",denied(()->st.create(a,"M23",request("SOLAR_POWER"))));
  assertEquals("invalid_facility_category",denied(()->st.create(a,"M23",request("PLUMBING"))));
 }
 private static OperationsApi.NewItem request(String category){
  return new OperationsApi.NewItem("FACILITY_REQUEST",Map.of("title","Synthetic request","requestCategory",category,"locationRef","ward-3"),UUID.randomUUID());
 }

 /** What the hospital switched off for the finance manager is said with the settings, so that no form opens for nothing. Other jobs are not affected. */
 @Test void theFinanceManagerIsToldWhatIsSwitchedOff(){
  ready();var s=settings();var manager=act(facility,"m19:read","m19:config",FacilitySettings.FINANCE_MANAGER);var officer=act(facility,"m19:read","m19:config");
  assertEquals(List.of(),s.view(manager,"M19").get("closedToYou"));assertEquals(true,s.view(manager,"M19").get("canEdit"));
  s.change(officer,"M19","finance_manager_may_create_bill",ch(0,0));s.change(officer,"M19","finance_manager_may_change_settings",ch(0,0));
  assertEquals(List.of("finance_manager_may_create_bill","finance_manager_may_change_settings"),s.view(manager,"M19").get("closedToYou"));
  assertEquals(false,s.view(manager,"M19").get("canEdit"));
  assertEquals(List.of(),s.view(officer,"M19").get("closedToYou"));assertEquals(true,s.view(officer,"M19").get("canEdit"));
 }
 /** Who takes the money does not change the rules it is taken by, until the hospital says otherwise. The billing officer works at the till too, and may. */
 @Test void aCashierChangesNoBillingSettingUntilTheHospitalAllowsIt(){
  ready();var s=settings();var cashier=act(facility,"m19:read","m19:config","m19:cashier");var officer=act(facility,"m19:read","m19:config","m19:cashier","m19:refund_approve");
  assertEquals(false,s.view(cashier,"M19").get("canEdit"));assertEquals(List.of("cashier_may_change_settings"),s.view(cashier,"M19").get("closedToYou"));
  assertEquals("cashier_settings_off",denied(()->s.change(cashier,"M19","shift_show_move_money",ch(1,0))));
  assertEquals("cashier_settings_off",denied(()->s.change(cashier,"M19","cashier_may_change_settings",ch(1,0))),"nor the rule about cashiers itself");
  assertEquals("cashier_settings_off",denied(()->s.decide(cashier,"M19",UUID.randomUUID(),new FacilitySettings.ProposalDecision(true,null,UUID.randomUUID()))));
  assertFalse(s.billingSettingsOpen(cashier),"no waiting billing change is offered to a cashier");assertTrue(s.billingSettingsOpen(officer));
  assertEquals(true,s.view(officer,"M19").get("canEdit"));s.change(officer,"M19","cashier_may_change_settings",ch(1,0));
  assertEquals(true,s.view(cashier,"M19").get("canEdit"));assertEquals(List.of(),s.view(cashier,"M19").get("closedToYou"));
  assertEquals("NO_ERROR",denied(()->s.change(cashier,"M19","shift_show_move_money",ch(1,0))));
 }
}
