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

/** V622 fleet, vehicle checks and trip cost decisions on real PostgreSQL, restricted runtime role, FORCE RLS. Synthetic data only. */
final class TransportFleetPgTest {
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),dispatcher=UUID.randomUUID(),crew=UUID.randomUUID(),director=UUID.randomUUID();
 void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 TransportFleetService svc(){
  DataSource ds=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
  return new TransportFleetService(new OperationsStore(new JdbcTemplate(ds),JsonMapper.builder().build(),new DataSourceTransactionManager(ds),"medicuria_operations_runtime"),new JdbcTemplate(ds));
 }
 OperationWorkflow.Actor as(UUID u,String...p){return new OperationWorkflow.Actor(u,cell,facility,Set.of(p));}
 String code(Runnable r){try{r.run();return "NO_ERROR";}catch(WorkflowViolation v){return v.getMessage();}}

 @Test void vehicleIsRegisteredOnceSentForServiceAndBackWithNotes(){
  ready();var s=svc();var d=as(dispatcher,"m25:dispatch","m25:read");
  UUID cmd=UUID.randomUUID();
  var v=s.addVehicle(d,new TransportFleetService.VehicleRequest(cmd,"lt 123 ab","Ambulance","2027-06-30","2027-01-15"));
  assertEquals("LT 123 AB",v.get("registration"));
  assertEquals(v.get("vehicleId"),s.addVehicle(d,new TransportFleetService.VehicleRequest(cmd,"LT 123 AB","AMBULANCE","2027-06-30","2027-01-15")).get("vehicleId"));
  assertEquals("vehicle_already_registered",code(()->s.addVehicle(d,new TransportFleetService.VehicleRequest(UUID.randomUUID(),"LT 123 AB","UTILITY","2027-06-30","2027-01-15"))));
  UUID id=UUID.fromString((String)v.get("vehicleId"));
  assertEquals("reason_required",code(()->s.vehicleStep(d,id,new TransportFleetService.Step(UUID.randomUUID(),1,"OUT",""))));
  assertEquals("OUT_OF_SERVICE",s.vehicleStep(d,id,new TransportFleetService.Step(UUID.randomUUID(),1,"OUT","Brake service")).get("status"));
  assertEquals("stale_version",code(()->s.vehicleStep(d,id,new TransportFleetService.Step(UUID.randomUUID(),1,"BACK","Serviced"))));
  assertEquals("IN_SERVICE",s.vehicleStep(d,id,new TransportFleetService.Step(UUID.randomUUID(),2,"BACK","Serviced")).get("status"));
  assertEquals("capability_denied",code(()->s.addVehicle(as(crew,"m25:read"),new TransportFleetService.VehicleRequest(UUID.randomUUID(),"X1","UTILITY","2027-06-30","2027-01-15"))));
  assertTrue(s.vehicles(new OperationWorkflow.Actor(dispatcher,cell,UUID.randomUUID(),Set.of("m25:read")),50).isEmpty());
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.transport_vehicles WHERE vehicle_id=?",id));
 }

 @Test void checkIsSignedOrFaultyAndFixedOnlyByDispatch(){
  ready();var s=svc();var d=as(dispatcher,"m25:dispatch","m25:read");var c=as(crew,"m25:respond","m25:read");
  UUID vid=UUID.fromString((String)s.addVehicle(d,new TransportFleetService.VehicleRequest(UUID.randomUUID(),"CE 7","UTILITY","2027-06-30","2027-01-15")).get("vehicleId"));
  var k1=s.recordCheck(c,new TransportFleetService.CheckRequest(UUID.randomUUID(),vid,"full","full",true,null));
  assertEquals("SIGNED",s.checkStep(c,UUID.fromString((String)k1.get("checkId")),new TransportFleetService.Step(UUID.randomUUID(),1,"SIGN",null)).get("status"));
  var k2=s.recordCheck(c,new TransportFleetService.CheckRequest(UUID.randomUUID(),vid,"LOW","LOW",false,"Oxygen low, kit missing splints"));
  UUID k2id=UUID.fromString((String)k2.get("checkId"));
  s.checkStep(c,k2id,new TransportFleetService.Step(UUID.randomUUID(),1,"FAULT","Oxygen low"));
  assertEquals("capability_denied",code(()->s.checkStep(c,k2id,new TransportFleetService.Step(UUID.randomUUID(),2,"FIXED","Refilled"))));
  assertEquals("FIXED",s.checkStep(d,k2id,new TransportFleetService.Step(UUID.randomUUID(),2,"FIXED","Refilled")).get("status"));
  assertEquals(2,s.checks(c,50).size());
 }

 @Test void tripCostIsDecidedOnceAndNeverByWhoRecordedIt(){
  ready();var s=svc();
  UUID trip=UUID.randomUUID(),cost=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M25','TRIP','REQUESTED',1,?,?,'{}'::jsonb)",
   trip,cell,facility,crew,crew);
  admin().update("INSERT INTO medicuria_operations.transport_cost_references(cost_id,cell_id,facility_id,trip_ref,amount_minor,currency,cost_centre_ref,note_ref,recorded_by) VALUES(?,?,?,?,15000,'XAF','FUEL','RCPT-1',?)",
   cost,cell,facility,trip,crew);
  assertEquals("PENDING",s.costs(as(director,"m25:read"),50).getFirst().get("decision"));
  assertEquals("decider_must_be_independent",code(()->s.decideCost(as(crew,"m25:cost"),cost,new TransportFleetService.CostDecision(UUID.randomUUID(),"APPROVED",null))));
  assertEquals("reason_required",code(()->s.decideCost(as(director,"m25:cost"),cost,new TransportFleetService.CostDecision(UUID.randomUUID(),"REFUSED",null))));
  UUID cmd=UUID.randomUUID();
  assertEquals("APPROVED",s.decideCost(as(director,"m25:cost"),cost,new TransportFleetService.CostDecision(cmd,"APPROVED",null)).get("decision"));
  assertEquals("APPROVED",s.decideCost(as(director,"m25:cost"),cost,new TransportFleetService.CostDecision(cmd,"APPROVED",null)).get("decision"),"retry returns the decision");
  assertEquals("cost_already_decided",code(()->s.decideCost(as(UUID.randomUUID(),"m25:cost"),cost,new TransportFleetService.CostDecision(UUID.randomUUID(),"REFUSED","Duplicate receipt"))));
  // The database refuses a self-decision even without the service, until the hospital lets one person do both.
  UUID cost2=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.transport_cost_references(cost_id,cell_id,facility_id,trip_ref,amount_minor,currency,cost_centre_ref,note_ref,recorded_by) VALUES(?,?,?,?,500,'XAF','TOLL','RCPT-2',?)",
   cost2,cell,facility,trip,crew);
  assertThrows(Exception.class,()->admin().update("INSERT INTO medicuria_operations.transport_cost_decisions(cost_id,cell_id,facility_id,decision,decided_by,command_id) VALUES(?,?,?,'APPROVED',?,?)",
   cost2,cell,facility,crew,UUID.randomUUID()));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M25','trip_cost_needs_second_person','0'::jsonb,?)",cell,facility,director);
  assertEquals("APPROVED",s.decideCost(as(crew,"m25:cost"),cost2,new TransportFleetService.CostDecision(UUID.randomUUID(),"APPROVED",null)).get("decision"));
  assertEquals(1,admin().queryForObject("SELECT count(*) FROM medicuria_operations.audit_events WHERE cell_id=? AND action='TRIP_COST_WITHOUT_SECOND_PERSON'",Integer.class,cell));
 }
}
