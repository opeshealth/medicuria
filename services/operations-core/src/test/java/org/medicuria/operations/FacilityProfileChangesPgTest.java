package org.medicuria.operations;

import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.FacilityProfileChanges.Decision;
import org.medicuria.operations.FacilityProfileService.*;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** Hospital profile changes that wait for a second person (V1421), on real PostgreSQL through the restricted runtime role. Synthetic values only. */
final class FacilityProfileChangesPgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID();
 private final OperationWorkflow.Actor administrator=person("m29:read","m29:settings_manage"),director=person("m29:read","m29:publish"),reader=person("m29:read");
 private final List<String> told=new ArrayList<>();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private final DataSource ds=new DriverManagerDataSource(String.valueOf(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL")),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private final JdbcTemplate jdbc=new JdbcTemplate(ds);private final JsonMapper json=JsonMapper.builder().build();
 private final OperationsStore store=new OperationsStore(jdbc,json,new DataSourceTransactionManager(ds),"medicuria_operations_runtime");
 private final FacilityProfileService profile=new FacilityProfileService(store,jdbc);
 private final FacilityProfileChanges changes=new FacilityProfileChanges(store,jdbc,profile,json,(a,m,c,t,b)->told.add("management"),
  (a,m,c,to,t,b,l)->{told.add(to.toString());return c;});
 private OperationWorkflow.Actor person(String...p){return new OperationWorkflow.Actor(UUID.randomUUID(),cell,fac,Set.of(p));}
 private static Values named(String name){return new Values(name,"XAF","fr","DD/MM/YYYY","24H","Synthetic Road 1",null,null,null,null,null,null,null);}
 private static ChangeRequest ask(long version,String name){return new ChangeRequest(version,UUID.randomUUID(),"synthetic reason",named(name));}
 private static Decision say(String decision,String note){return new Decision(decision,note,UUID.randomUUID());}
 private static void denied(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private void set(String key,int value){
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M29',?,?::jsonb,?)",cell,fac,key,String.valueOf(value),administrator.actor());
 }

 @Test void asInstalledTheAdministratorSavesAtOnceAndTheDirectorProposes(){
  ready();
  assertEquals(1,profile.change(administrator,ask(0,"Synthetic A")).version());
  denied("permission_denied",()->profile.change(director,ask(1,"Synthetic B")));
  var mine=changes.changes(director);
  assertFalse(mine.canSave());assertTrue(mine.canPropose());assertTrue(mine.canDecide());assertNull(mine.waiting());
  var request=ask(1,"Synthetic B");
  var waiting=changes.propose(director,request).waiting();
  assertEquals(waiting.proposalId(),changes.propose(director,request).waiting().proposalId(),"a retry proposes once");
  assertEquals(List.of("management"),told);
  assertEquals("Synthetic A",profile.current(reader).values().hospitalName(),"nothing changes while it waits");
  assertEquals(new FacilityProfileChanges.FieldChange("hospitalName","Synthetic A","Synthetic B"),waiting.changes().getFirst());
  assertTrue(waiting.mine());assertFalse(waiting.mayDecide());
  denied("change_waiting_confirmation",()->changes.propose(administrator,ask(1,"Synthetic C")));
  denied("maker_checker_denied",()->changes.decide(director,waiting.proposalId(),say("APPROVE",null)));
  denied("capability_denied",()->changes.decide(reader,waiting.proposalId(),say("APPROVE",null)));
  denied("permission_denied",()->changes.decide(administrator,waiting.proposalId(),say("WITHDRAW",null)));
  var yes=say("APPROVE",null);
  var after=changes.decide(administrator,waiting.proposalId(),yes);
  assertEquals(after,changes.decide(administrator,waiting.proposalId(),yes),"a retry approves once");
  assertNull(after.waiting());assertEquals("APPROVED",after.decided().getFirst().state());assertEquals(2L,after.decided().getFirst().appliedVersion());
  assertEquals("Synthetic B",profile.current(reader).values().hospitalName());
  assertEquals(director.actor().toString(),profile.current(reader).changedBy(),"the version belongs to the person who asked for it");
  assertEquals(List.of("management",director.actor().toString()),told);
  assertEquals(List.of("FACILITY_PROFILE_CHANGED","FACILITY_PROFILE_CHANGE_APPROVED","FACILITY_PROFILE_CHANGE_PROPOSED"),
   admin().queryForList("SELECT event FROM medicuria_operations.facility_profile_audit WHERE facility_id=? AND actor_id IN(?,?) AND (proposal_id IS NOT NULL OR version=2) ORDER BY event COLLATE \"C\"",
    String.class,fac,director.actor(),administrator.actor()));
 }
 @Test void aRefusalSaysWhyAndAnAuthorTakesTheirChangeBack(){
  ready();profile.change(administrator,ask(0,"Synthetic A"));
  UUID first=changes.propose(director,ask(1,"Synthetic B")).waiting().proposalId();
  denied("reason_required",()->changes.decide(administrator,first,say("REFUSE"," ")));
  var refused=changes.decide(administrator,first,say("REFUSE","The seal is missing"));
  assertEquals("The seal is missing",refused.decided().getFirst().note());
  denied("decision_already_made",()->changes.decide(administrator,first,say("APPROVE",null)));
  UUID second=changes.propose(director,ask(1,"Synthetic C")).waiting().proposalId();
  assertEquals("WITHDRAWN",changes.decide(director,second,say("WITHDRAW",null)).decided().getFirst().state());
  assertEquals(1,profile.current(reader).version());
 }
 @Test void aChangeMadeOnAnOlderProfileCannotBeApproved(){
  ready();profile.change(administrator,ask(0,"Synthetic A"));
  UUID waits=changes.propose(director,ask(1,"Synthetic B")).waiting().proposalId();
  profile.change(administrator,ask(1,"Synthetic C"));
  assertTrue(changes.changes(administrator).waiting().outdated());
  denied("stale_version",()->changes.decide(administrator,waits,say("APPROVE",null)));
  assertNull(changes.decide(administrator,waits,say("REFUSE","Changed meanwhile")).waiting());
 }
 @Test void withTheSecondPersonNobodySavesAloneNotEvenInTheDatabase(){
  ready();profile.change(administrator,ask(0,"Synthetic A"));set("profile_second_person",1);
  assertFalse(changes.changes(administrator).canSave());
  denied("second_person_required",()->profile.change(administrator,ask(1,"Synthetic B")));
  UUID waits=changes.propose(administrator,ask(1,"Synthetic B")).waiting().proposalId();
  String copy="INSERT INTO medicuria_operations.facility_profile_versions(cell_id,facility_id,version,hospital_name,default_currency,default_language,date_format,time_format,change_reason,command_id,request_digest,changed_by,changed_fields,second_person_required) "+
   "SELECT cell_id,facility_id,2,'Synthetic X',default_currency,default_language,date_format,time_format,change_reason,gen_random_uuid(),request_digest,changed_by,changed_fields,false FROM medicuria_operations.facility_profile_versions WHERE facility_id=?";
  assertTrue(String.valueOf(assertThrows(DataAccessException.class,()->admin().update(copy,fac)).getMessage()).contains("facility_profile_second_person_missing"));
  assertThrows(DataAccessException.class,()->admin().update("UPDATE medicuria_operations.facility_profile_proposals SET state='APPROVED',decided_by=proposed_by,decided_at=now(),decision_command=gen_random_uuid() WHERE proposal_id=?",waits));
  changes.decide(director,waits,say("APPROVE",null));
  assertEquals("Synthetic B",profile.current(reader).values().hospitalName());
  assertEquals(Boolean.TRUE,admin().queryForObject("SELECT second_person_required FROM medicuria_operations.facility_profile_versions WHERE facility_id=? AND version=2",Boolean.class,fac));
 }
 @Test void theHospitalChoosesWhatTheDirectorMayDo(){
  ready();profile.change(administrator,ask(0,"Synthetic A"));set("profile_director_change",0);
  denied("permission_denied",()->changes.propose(director,ask(1,"Synthetic B")));
  admin().update("UPDATE medicuria_operations.facility_settings SET value='2'::jsonb,version=version+1 WHERE facility_id=? AND setting_key='profile_director_change'",fac);
  assertTrue(changes.changes(director).canSave());
  assertEquals("Synthetic B",profile.change(director,ask(1,"Synthetic B")).values().hospitalName());
  denied("capability_denied",()->profile.change(reader,ask(2,"Synthetic C")));
 }
}
