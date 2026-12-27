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

/** V656: M15 donor limits change only with a second person, on real PostgreSQL with the restricted runtime role. Synthetic data only. */
final class M15SettingsTwoPersonPgTest {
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

 @Test void aDonorLimitChangesOnlyWhenAnotherAdministratorApproves(){
  ready();var s=settings();
  var m=who(maker,facility,"m15:read","m15:configure");var c=who(checker,facility,"m15:read","m15:configure");
  assertEquals("capability_denied",denied(()->s.change(who(maker,facility,"m15:read"),"M15","donor_min_age_years",new FacilitySettings.Change(17,0L,"National service rule",UUID.randomUUID()))));
  var change=new FacilitySettings.Change(17,0L,"National service rule changed",UUID.randomUUID());
  var v=s.change(m,"M15","donor_min_age_years",change);
  assertEquals(18,((Number)entry(v,"donor_min_age_years").get("value")).intValue(),"not applied before the second person");
  s.change(m,"M15","donor_min_age_years",change); // lost reply: same proposal, no duplicate
  assertEquals(1L,root().queryForObject("SELECT count(*) FROM medicuria_operations.facility_setting_proposals WHERE cell_id=? AND facility_id=?",Long.class,cell,facility));
  assertEquals("setting_proposal_open",denied(()->s.change(m,"M15","donor_min_age_years",new FacilitySettings.Change(16,0L,"Another proposal",UUID.randomUUID()))));
  UUID id=UUID.fromString(String.valueOf(proposals(v).getFirst().get("proposalId")));
  assertEquals("second_person_required",denied(()->s.decide(m,"M15",id,new FacilitySettings.ProposalDecision(true,null,UUID.randomUUID()))));
  assertEquals("not_found",denied(()->s.decide(who(checker,otherFacility,"m15:read","m15:configure"),"M15",id,new FacilitySettings.ProposalDecision(true,null,UUID.randomUUID()))));
  var decision=new FacilitySettings.ProposalDecision(true,null,UUID.randomUUID());
  v=s.decide(c,"M15",id,decision);
  assertEquals(17,((Number)entry(v,"donor_min_age_years").get("value")).intValue());
  s.decide(c,"M15",id,decision); // retry: same answer, one history row
  assertEquals(1L,root().queryForObject("SELECT count(*) FROM medicuria_operations.facility_setting_history WHERE cell_id=? AND facility_id=? AND module_id='M15'",Long.class,cell,facility));
  assertEquals("setting_already_decided",denied(()->s.decide(c,"M15",id,new FacilitySettings.ProposalDecision(false,"Changed my mind",UUID.randomUUID()))));
  // reload from the database
  assertEquals(17,((Number)entry(settings().view(c,"M15"),"donor_min_age_years").get("value")).intValue());
  // the database refuses a self-decision and a change to a decided proposal
  assertThrows(Exception.class,()->root().update("UPDATE medicuria_operations.facility_setting_proposals SET status='REJECTED' WHERE proposal_id=?",id));
 }

 /** A check that protects money is switched off by two people, with a reason (V1740). */
 @Test void aMoneyCheckIsSwitchedOffByTwoPeople(){
  ready();var s=settings();var m=who(maker,facility,"m19:read","m19:config");var c=who(checker,facility,"m19:read","m19:config");String key="refund_needs_second_person";
  assertEquals("invalid_setting_value",denied(()->s.change(m,"M19",key,new FacilitySettings.Change(0,0L,"",UUID.randomUUID()))));
  var v=s.change(m,"M19",key,new FacilitySettings.Change(0,0L,"One cashier at night",UUID.randomUUID()));
  assertEquals(1,((Number)entry(v,key).get("value")).intValue(),"two people until another person approves");
  UUID id=UUID.fromString(String.valueOf(proposals(v).getFirst().get("proposalId")));
  assertEquals("second_person_required",denied(()->s.decide(m,"M19",id,new FacilitySettings.ProposalDecision(true,null,UUID.randomUUID()))));
  assertEquals(0,((Number)entry(s.decide(c,"M19",id,new FacilitySettings.ProposalDecision(true,null,UUID.randomUUID())),key).get("value")).intValue());
 }

 @Test void aRejectionNeedsANoteAndLeavesTheValue(){
  ready();var s=settings();
  var m=who(maker,facility,"m15:read","m15:configure");var c=who(checker,facility,"m15:read","m15:configure");
  var v=s.change(m,"M15","donor_max_age_years",new FacilitySettings.Change(70,0L,"Older donors accepted",UUID.randomUUID()));
  UUID id=UUID.fromString(String.valueOf(proposals(v).getFirst().get("proposalId")));
  assertEquals("invalid_setting_value",denied(()->s.decide(c,"M15",id,new FacilitySettings.ProposalDecision(false,"",UUID.randomUUID()))));
  v=s.decide(c,"M15",id,new FacilitySettings.ProposalDecision(false,"Not national policy",UUID.randomUUID()));
  assertEquals(65,((Number)entry(v,"donor_max_age_years").get("value")).intValue());
 }
}
