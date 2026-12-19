package org.medicuria.operations;

import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.*;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** V610 complaints, follow-up actions and budgets on real PostgreSQL through the restricted runtime role. Synthetic values only. */
final class DirectorGovernancePgTest {
 private final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),director=UUID.randomUUID(),manager=UUID.randomUUID();
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private final DataSource ds=new DriverManagerDataSource(String.valueOf(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL")),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private DirectorGovernance service(){var j=new JdbcTemplate(ds);var m=JsonMapper.builder().build();
  return new DirectorGovernance(new OperationsStore(j,m,new DataSourceTransactionManager(ds),"medicuria_operations_runtime"),j,m);}
 private OperationWorkflow.Actor as(UUID who,UUID facility,String...p){return new OperationWorkflow.Actor(who,cell,facility,Set.of(p));}
 private OperationWorkflow.Actor dir(){return as(director,fac,"gov:read","gov:complaints_manage","gov:actions_manage","gov:budget_manage");}
 private static void denied(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}
 private static Map<String,Object> m(Object...kv){Map<String,Object> x=new HashMap<>();for(int i=0;i<kv.length;i+=2)x.put((String)kv[i],kv[i+1]);return x;}
 private Long admin(String sql,Object...a){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD"))).queryForObject(sql,Long.class,a);}

 @Test void complaintRunsRegisterAssignAnswerCloseWithAuditAndReplay(){
  ready();var s=service();UUID cmd=UUID.randomUUID();
  var c=s.registerComplaint(dir(),m("commandId",cmd,"source","PATIENT","subject","Synthetic wait","detail","Synthetic detail"));
  assertEquals(c.get("id"),s.registerComplaint(dir(),m("commandId",cmd,"source","PATIENT","subject","Synthetic wait","detail","Synthetic detail")).get("id"),"a retry makes no duplicate");
  UUID id=UUID.fromString((String)c.get("id"));
  denied("complaint_not_answered",()->s.complaintStep(dir(),id,"close",m("commandId",UUID.randomUUID(),"expectedVersion",1)));
  s.complaintStep(dir(),id,"assign",m("commandId",UUID.randomUUID(),"expectedVersion",1,"assignedTo",manager.toString()));
  denied("stale_version",()->s.complaintStep(dir(),id,"answer",m("commandId",UUID.randomUUID(),"expectedVersion",1,"response","Synthetic answer")));
  s.complaintStep(dir(),id,"answer",m("commandId",UUID.randomUUID(),"expectedVersion",2,"response","Synthetic answer"));
  var closed=s.complaintStep(dir(),id,"close",m("commandId",UUID.randomUUID(),"expectedVersion",3));
  assertEquals("CLOSED",closed.get("state"));
  assertEquals(1,((List<?>)s.complaints(dir(),"CLOSED",10).get("items")).size());
  assertEquals(4L,admin("SELECT count(*) FROM medicuria_operations.gov_audit_events WHERE facility_id=? AND subject=?",fac,"complaint:"+id));
  assertEquals(4L,admin("SELECT count(*) FROM medicuria_operations.gov_outbox WHERE facility_id=?",fac));
 }
 @Test void wrongPermissionAndOtherFacilityAreRefused(){
  ready();var s=service();
  denied("capability_denied",()->s.registerComplaint(as(manager,fac,"gov:read"),m("commandId",UUID.randomUUID(),"source","STAFF","subject","Synthetic","detail","Synthetic")));
  denied("capability_denied",()->s.complaints(as(manager,fac),null,10));
  s.registerComplaint(dir(),m("commandId",UUID.randomUUID(),"source","STAFF","subject","Synthetic","detail","Synthetic"));
  assertTrue(((List<?>)s.complaints(as(director,UUID.randomUUID(),"gov:read"),null,10).get("items")).isEmpty(),"another hospital sees nothing");
  assertEquals(0L,new JdbcTemplate(ds).queryForObject("SELECT count(*) FROM medicuria_operations.gov_complaints",Long.class),"no scope, no rows");
 }
 @Test void actionIsMarkedDoneByItsOwnerOnlyOnce(){
  ready();var s=service();
  var a=s.giveAction(dir(),m("commandId",UUID.randomUUID(),"title","Synthetic follow-up","ownerId",manager.toString(),"dueOn","2026-12-31"));
  UUID id=UUID.fromString((String)a.get("id"));
  denied("capability_denied",()->s.markDone(as(UUID.randomUUID(),fac,"gov:read"),id,m("commandId",UUID.randomUUID(),"expectedVersion",1)));
  assertEquals("DONE",s.markDone(as(manager,fac),id,m("commandId",UUID.randomUUID(),"expectedVersion",1,"note","done")).get("state"));
  denied("invalid_state",()->s.markDone(dir(),id,m("commandId",UUID.randomUUID(),"expectedVersion",2)));
 }
 @Test void budgetIsVersionedPerDepartmentAndPeriod(){
  ready();var s=service();UUID dept=UUID.randomUUID();
  var b=s.setBudget(dir(),m("commandId",UUID.randomUUID(),"departmentId",dept.toString(),"periodFrom","2027-01-01","periodTo","2027-12-31","amountMinor",1000000,"currency","XAF"));
  assertEquals(1L,((Number)b.get("version")).longValue());
  denied("stale_version",()->s.setBudget(dir(),m("commandId",UUID.randomUUID(),"departmentId",dept.toString(),"periodFrom","2027-01-01","periodTo","2027-12-31","amountMinor",5,"currency","XAF")));
  var b2=s.setBudget(dir(),m("commandId",UUID.randomUUID(),"departmentId",dept.toString(),"periodFrom","2027-01-01","periodTo","2027-12-31","amountMinor",2000000,"currency","XAF","expectedVersion",1));
  assertEquals(2L,((Number)b2.get("version")).longValue());
  denied("invalid_period",()->s.setBudget(dir(),m("commandId",UUID.randomUUID(),"departmentId",dept.toString(),"periodFrom","2027-01-01","periodTo","2026-01-01","amountMinor",1,"currency","XAF")));
  assertEquals(1,((List<?>)s.budgets(dir(),null,null).get("items")).size());
 }
}
