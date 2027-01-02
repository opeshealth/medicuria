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
 private OperationWorkflow.Actor dir(){return as(director,fac,"gov:director","gov:read","gov:complaints_manage","gov:actions_manage","gov:budget_manage");}
 private static void denied(String code,Runnable r){assertEquals(code,assertThrows(WorkflowViolation.class,r::run).getMessage());}
 private static Map<String,Object> m(Object...kv){Map<String,Object> x=new HashMap<>();for(int i=0;i<kv.length;i+=2)x.put((String)kv[i],kv[i+1]);return x;}
 /** A day counted from today: an action or a delegation for days already over is refused. */
 private static String inDays(int n){return java.time.LocalDate.now(java.time.ZoneId.of("Africa/Douala")).plusDays(n).toString();}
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
  // The desk registers with its own right and still reads none.
  assertNotNull(s.registerComplaint(as(manager,fac,"gov:complaints_register"),m("commandId",UUID.randomUUID(),"source","FAMILY","subject","Synthetic desk","detail","Synthetic")).get("id"));
  denied("capability_denied",()->s.complaints(as(manager,fac,"gov:complaints_register"),null,10));
  denied("capability_denied",()->s.complaints(as(manager,fac),null,10));
  s.registerComplaint(dir(),m("commandId",UUID.randomUUID(),"source","STAFF","subject","Synthetic","detail","Synthetic"));
  assertTrue(((List<?>)s.complaints(as(director,UUID.randomUUID(),"gov:read"),null,10).get("items")).isEmpty(),"another hospital sees nothing");
  assertEquals(0L,new JdbcTemplate(ds).queryForObject("SELECT count(*) FROM medicuria_operations.gov_complaints",Long.class),"no scope, no rows");
 }
 @Test void actionIsMarkedDoneByItsOwnerOnlyOnce(){
  ready();var s=service();
  var a=s.giveAction(dir(),m("commandId",UUID.randomUUID(),"title","Synthetic follow-up","ownerId",manager.toString(),"dueOn",inDays(7)));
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

 @Test void announcementNeedsAnAudienceFromTheSettingAndReplays(){
  ready();var s=service();UUID cmd=UUID.randomUUID();
  denied("invalid_audience",()->s.announce(dir(),m("commandId",UUID.randomUUID(),"title","Synthetic notice","body","Synthetic body","audience","NOBODY")));
  var a=s.announce(dir(),m("commandId",cmd,"title","Synthetic notice","body","Synthetic body","audience","ALL_STAFF"));
  assertEquals(a.get("id"),s.announce(dir(),m("commandId",cmd,"title","Synthetic notice","body","Synthetic body","audience","ALL_STAFF")).get("id"),"a retry makes no duplicate");
  denied("capability_denied",()->s.announce(as(manager,fac,"gov:read"),m("commandId",UUID.randomUUID(),"title","Synthetic","body","Synthetic","audience","ALL_STAFF")));
  assertEquals(1,((List<?>)s.announcements(dir(),10).get("items")).size());
  assertTrue(((List<?>)s.announcements(as(director,UUID.randomUUID(),"gov:read"),10).get("items")).isEmpty(),"another hospital sees nothing");
 }
 @Test void nobodyNamesThemselvesActingDirector(){
  ready();var s=service();
  // who stands in for the director holds the right for actions, and names nobody
  denied("capability_denied",()->s.delegate(as(director,fac,"gov:read","gov:actions_manage"),m("commandId",UUID.randomUUID(),"delegateId",manager.toString(),"startsOn",inDays(8),"endsOn",inDays(17))));
  denied("self_delegation_refused",()->s.delegate(dir(),m("commandId",UUID.randomUUID(),"delegateId",director.toString(),"startsOn",inDays(8),"endsOn",inDays(17))));
  var d=s.delegate(dir(),m("commandId",UUID.randomUUID(),"delegateId",manager.toString(),"startsOn",inDays(8),"endsOn",inDays(17)));
  UUID id=UUID.fromString((String)d.get("id"));
  assertEquals("ENDED",s.endDelegation(dir(),id,m("commandId",UUID.randomUUID(),"expectedVersion",1)).get("state"));
  denied("stale_version",()->s.endDelegation(dir(),id,m("commandId",UUID.randomUUID(),"expectedVersion",2)));
 }
 @Test void accountIsAddedToNeverEditedAndACorrectionReplacesItsEntryOnce(){
  ready();var s=service();
  var e=s.recordEntry(dir(),m("commandId",UUID.randomUUID(),"kind","ADVANCE","amountMinor",150000,"currency","XAF","entryOn","2026-12-01","note","Synthetic advance"));
  assertEquals("CONFIRMED",e.get("state"),"second person off by default");
  denied("invalid_amount",()->s.recordEntry(dir(),m("commandId",UUID.randomUUID(),"kind","ADVANCE","amountMinor",-5,"currency","XAF","entryOn","2026-12-01","note","Synthetic")));
  s.recordEntry(dir(),m("commandId",UUID.randomUUID(),"kind","ADVANCE","correctsEntryId",e.get("id"),"amountMinor",100000,"currency","XAF","entryOn","2026-12-01","note","Synthetic correction"));
  denied("already_corrected",()->s.recordEntry(dir(),m("commandId",UUID.randomUUID(),"kind","ADVANCE","correctsEntryId",e.get("id"),"amountMinor",90000,"currency","XAF","entryOn","2026-12-01","note","Synthetic again")));
  denied("self_approval_refused",()->s.confirmEntry(dir(),UUID.fromString((String)e.get("id")),m("commandId",UUID.randomUUID())));
  denied("invalid_state",()->s.confirmEntry(as(manager,fac,"gov:budget_manage"),UUID.fromString((String)e.get("id")),m("commandId",UUID.randomUUID())));
  assertEquals(2,((List<?>)s.accountEntries(dir(),10).get("items")).size());
  assertThrows(RuntimeException.class,()->new JdbcTemplate(ds).update("UPDATE medicuria_operations.gov_account_entries SET amount_minor=1"),"entries are never edited");
 }

 /** ACC-01: the deputy answers what waits for a second person, and sees nothing else of the account. */
 @Test void theDeputyConfirmsAWaitingEntryAndSeesOnlyThose(){
  ready();var s=service();var deputy=as(manager,fac,"gov:read","gov:account_confirm");
  s.recordEntry(dir(),m("commandId",UUID.randomUUID(),"kind","ADVANCE","amountMinor",9000,"currency","XAF","entryOn","2026-12-01","note","Synthetic settled entry"));
  admin("WITH x AS (INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19','director_account_second_person','1'::jsonb,?) RETURNING 1) SELECT count(*) FROM x",cell,fac,director);
  UUID id=UUID.fromString((String)s.recordEntry(dir(),m("commandId",UUID.randomUUID(),"kind","ADVANCE","amountMinor",150000,"currency","XAF","entryOn","2026-12-01","note","Synthetic waiting entry")).get("id"));
  assertEquals(1,((List<?>)s.accountEntries(deputy,10).get("items")).size());assertEquals(1L,s.accountEntries(deputy,10).get("total"));
  denied("capability_denied",()->s.recordEntry(deputy,m("commandId",UUID.randomUUID(),"kind","ADVANCE","amountMinor",1,"currency","XAF","entryOn","2026-12-01","note","Synthetic")));
  denied("capability_denied",()->s.accountStatement(deputy,java.time.LocalDate.of(2026,12,1),java.time.LocalDate.of(2026,12,31)));
  denied("capability_denied",()->s.confirmEntry(as(manager,fac,"gov:read","gov:account_read"),id,m("commandId",UUID.randomUUID())));
  denied("self_approval_refused",()->s.confirmEntry(as(director,fac,"gov:account_confirm"),id,m("commandId",UUID.randomUUID())));
  assertEquals("CONFIRMED",s.confirmEntry(deputy,id,m("commandId",UUID.randomUUID())).get("state"));
  assertEquals(0,((List<?>)s.accountEntries(deputy,10).get("items")).size());
  denied("not_found",()->s.accountEntry(deputy,id));
 }

 /** DIR-E-28: a wrong entry that waits is refused by another person, once, with a reason; it can no longer be confirmed. */
 @Test void aWaitingEntryCanBeRefusedByAnotherPersonAndCorrectedAgain(){
  ready();var s=service();
  admin("WITH x AS (INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M19','director_account_second_person','1'::jsonb,?) RETURNING 1) SELECT count(*) FROM x",cell,fac,director);
  var body=m("commandId",UUID.randomUUID(),"kind","ADVANCE","amountMinor",150000,"currency","XAF","entryOn","2026-12-01","note","Synthetic wrong entry");
  UUID id=UUID.fromString((String)s.recordEntry(dir(),body).get("id"));
  denied("self_approval_refused",()->s.refuseEntry(dir(),id,m("commandId",UUID.randomUUID(),"reason","Wrong amount")));
  denied("capability_denied",()->s.refuseEntry(as(manager,fac,"gov:read"),id,m("commandId",UUID.randomUUID(),"reason","Wrong amount")));
  denied("invalid_reason",()->s.refuseEntry(as(manager,fac,"gov:budget_manage"),id,m("commandId",UUID.randomUUID())));
  denied("not_found",()->s.refuseEntry(as(manager,UUID.randomUUID(),"gov:budget_manage"),id,m("commandId",UUID.randomUUID(),"reason","Wrong amount")));
  var refuse=m("commandId",UUID.randomUUID(),"reason","Wrong amount");
  assertEquals("REFUSED",s.refuseEntry(as(manager,fac,"gov:budget_manage"),id,refuse).get("state"));
  assertEquals(true,s.refuseEntry(as(manager,fac,"gov:budget_manage"),id,refuse).get("replayed"),"a retry refuses once");
  denied("invalid_state",()->s.confirmEntry(as(manager,fac,"gov:budget_manage"),id,m("commandId",UUID.randomUUID())));
  UUID wrong=UUID.fromString((String)s.recordEntry(dir(),m("commandId",UUID.randomUUID(),"kind","ADVANCE","correctsEntryId",id.toString(),"amountMinor",1,"currency","XAF","entryOn","2026-12-01","note","Synthetic wrong correction")).get("id"));
  s.refuseEntry(as(manager,fac,"gov:budget_manage"),wrong,m("commandId",UUID.randomUUID(),"reason","Wrong again"));
  assertEquals("WAITING",s.recordEntry(dir(),m("commandId",UUID.randomUUID(),"kind","ADVANCE","correctsEntryId",id.toString(),"amountMinor",100000,"currency","XAF","entryOn","2026-12-01","note","Synthetic correction")).get("state"),"a refused correction replaced nothing");
  denied("already_corrected",()->s.recordEntry(dir(),m("commandId",UUID.randomUUID(),"kind","ADVANCE","correctsEntryId",id.toString(),"amountMinor",2,"currency","XAF","entryOn","2026-12-01","note","Synthetic third")));
  assertThrows(RuntimeException.class,()->new JdbcTemplate(ds).update("DELETE FROM medicuria_operations.gov_account_refusals"),"refusals are never removed");
 }

 @Test void aReportLeavesOnlyAfterAnotherPersonApprovesIt(){
  ready();var s=service();
  var r=s.recordReport(dir(),m("commandId",UUID.randomUUID(),"title","Synthetic monthly report","destination","District","periodFrom","2026-11-01","periodTo","2026-11-30"));
  UUID id=UUID.fromString((String)r.get("id"));
  denied("self_approval_refused",()->s.reportStep(dir(),id,"approve",m("commandId",UUID.randomUUID(),"expectedVersion",1)));
  denied("report_not_approved",()->s.reportStep(dir(),id,"sent",m("commandId",UUID.randomUUID(),"expectedVersion",1)));
  assertEquals("APPROVED",s.reportStep(as(manager,fac,"gov:actions_manage"),id,"approve",m("commandId",UUID.randomUUID(),"expectedVersion",1)).get("state"));
  assertEquals("SENT",s.reportStep(dir(),id,"sent",m("commandId",UUID.randomUUID(),"expectedVersion",2)).get("state"));
 }

 @Test void askForMoreIsAnActionGivenToTheRequesterAndLinkedToTheItem(){
  ready();var s=service();UUID item=UUID.randomUUID();
  denied("self_request_refused",()->s.requestInfo(dir(),m("commandId",UUID.randomUUID(),"requesterId",director.toString(),"subjectRef","M21:REQUISITION:"+item,"question","Synthetic question")));
  denied("invalid_subject",()->s.requestInfo(dir(),m("commandId",UUID.randomUUID(),"requesterId",manager.toString(),"subjectRef","bad","question","Synthetic question")));
  UUID cmd=UUID.randomUUID();
  var a=s.requestInfo(dir(),m("commandId",cmd,"requesterId",manager.toString(),"subjectRef","M21:REQUISITION:"+item,"question","Synthetic question"));
  assertEquals(a.get("id"),s.requestInfo(dir(),m("commandId",cmd,"requesterId",manager.toString(),"subjectRef","M21:REQUISITION:"+item,"question","Synthetic question")).get("id"),"a retry makes no duplicate");
  assertEquals(1,((List<?>)s.actionsFor(dir(),"M21:REQUISITION:"+item).get("items")).size());
 }
}
