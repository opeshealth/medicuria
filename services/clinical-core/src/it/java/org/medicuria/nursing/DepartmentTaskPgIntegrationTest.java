package org.medicuria.nursing;

import java.util.*;
import org.junit.jupiter.api.Test;
import org.medicuria.security.TrustedAccessContext;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.nursing.NursingFixture.refused;

/** V1209/R1209 on a REAL PostgreSQL 18.6 as the restricted runtime role, synthetic data only: tasks of a hospital department. Nobody here holds a permission. */
final class DepartmentTaskPgIntegrationTest {
 private static NursingFixture fixture()throws java.sql.SQLException{org.junit.jupiter.api.Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_CC_PG_TEST")));return new NursingFixture();}
 /** Stand-in for the HR answer: who is what in which department, or no answer at all. */
 private static final class Hr implements DepartmentLeads {
  final Map<UUID,Person> accounts=new HashMap<>(),staff=new HashMap<>();boolean down=false;
  UUID put(TrustedAccessContext a,UUID department,String role){UUID id=UUID.randomUUID();var p=new Person(a.actorId(),List.of(new Post(department,role)));accounts.put(a.actorId(),p);staff.put(id,p);return id;}
  private Person get(Map<UUID,Person> from,UUID id){if(down)throw new NursingDb.Refused("department_leads_unavailable");return from.getOrDefault(id,new Person(null,List.of()));}
  @Override public Person byAccount(TrustedAccessContext caller,UUID account){return get(accounts,account);}
  @Override public Person byStaff(TrustedAccessContext caller,UUID id){return get(staff,id);}
 }
 private static DepartmentTaskJdbc service(NursingFixture f,Hr hr,TrustedAccessContext a){return new DepartmentTaskJdbc(f.scoped(a)::open,hr,f.tasks(a),NursingFixture.AUTH);}
 private static DepartmentTaskJdbc.Create task(NursingFixture f,long dueIn,UUID staff,String every,Integer times){return new DepartmentTaskJdbc.Create("Synthetic count of the store","synthetic instructions","URGENT",f.now.plusSeconds(dueIn),staff,every,times);}
 @SuppressWarnings("unchecked") private static List<Map<String,Object>> rows(Map<String,Object> page){return (List<Map<String,Object>>)page.get("tasks");}

 @Test void headAndAssistantDirectTheirOwnDepartmentAndTheMemberDoesTheWork()throws Exception{
  var f=fixture();var hr=new Hr();UUID stores=UUID.randomUUID(),kitchen=UUID.randomUUID();
  var head=f.who(Set.of());var assistant=f.who(Set.of());var member=f.who(Set.of());var other=f.who(Set.of());var cook=f.who(Set.of());
  hr.put(head,stores,"HEAD");hr.put(assistant,stores,"ASSISTANT");UUID m=hr.put(member,stores,"MEMBER"),o=hr.put(other,stores,"MEMBER"),k=hr.put(cook,kitchen,"HEAD");
  UUID cmd=UUID.randomUUID();var in=task(f,-60,m,null,null);
  var r=service(f,hr,head).create(head,cmd,stores,in,f.now);
  assertEquals("ASSIGNED",r.status());assertEquals(2L,r.version());
  assertTrue(service(f,hr,head).create(head,cmd,stores,in,f.now).replayed(),"a retry adds nothing");
  refused("command_id_reused",()->service(f,hr,head).create(head,cmd,stores,task(f,5,m,null,null),f.now));
  // the assistant sees it, late, with the HR id of the holder; the member sees their own; nobody else sees anything
  var seen=service(f,hr,assistant).ofDepartment(assistant,stores,"open",null,50);
  assertEquals(1,rows(seen).size());assertEquals(true,rows(seen).getFirst().get("overdue"));assertEquals(m.toString(),rows(seen).getFirst().get("assignedStaffId"));
  assertEquals(1L,((Map<?,?>)seen.get("counts")).get("overdue"));
  assertEquals(1,rows(service(f,hr,member).mine(member,"open",null,50)).size());
  assertTrue(rows(service(f,hr,other).mine(other,"open",null,50)).isEmpty());
  // a member, or the head of another department, directs nothing here; an outsider or somebody without an account cannot be chosen
  refused("not_department_lead",()->service(f,hr,member).create(member,UUID.randomUUID(),stores,in,f.now));
  refused("not_department_lead",()->service(f,hr,cook).ofDepartment(cook,stores,"open",null,50));
  refused("not_department_lead",()->service(f,hr,cook).assign(cook,UUID.randomUUID(),r.taskId(),k,2,f.now));
  refused("not_department_lead",()->service(f,hr,cook).cancel(cook,UUID.randomUUID(),r.taskId(),2,"DUPLICATE_TASK",f.now));
  refused("assignee_not_in_department",()->service(f,hr,head).assign(head,UUID.randomUUID(),r.taskId(),k,2,f.now));
  refused("assignee_without_account",()->service(f,hr,head).assign(head,UUID.randomUUID(),r.taskId(),UUID.randomUUID(),2,f.now));
  // start, then given to somebody else (starts again), then done
  refused("not_assignee",()->service(f,hr,other).start(other,UUID.randomUUID(),r.taskId(),2,f.now));
  assertEquals(3L,service(f,hr,member).start(member,UUID.randomUUID(),r.taskId(),2,f.now).version());
  UUID again=UUID.randomUUID();
  assertEquals(4L,service(f,hr,assistant).assign(assistant,again,r.taskId(),o,3,f.now).version());
  assertTrue(service(f,hr,assistant).assign(assistant,again,r.taskId(),o,3,f.now).replayed());
  assertNull(rows(service(f,hr,other).mine(other,"open",null,50)).getFirst().get("startedAt"));
  refused("not_assignee",()->service(f,hr,member).complete(member,UUID.randomUUID(),r.taskId(),4,null,f.now));
  refused("version_conflict",()->service(f,hr,other).complete(other,UUID.randomUUID(),r.taskId(),3,null,f.now));
  assertEquals("PERFORMED",service(f,hr,other).complete(other,UUID.randomUUID(),r.taskId(),4,"synthetic note",f.now).status());
  assertEquals("synthetic note",rows(service(f,hr,head).ofDepartment(head,stores,"finished",null,50)).getFirst().get("doneNote"));
  assertEquals(f.count("SELECT count(*) FROM clinical_outbox WHERE aggregate_id=?",r.taskId()),f.count("SELECT count(*) FROM nursing_audit_chain WHERE aggregate_id=?",r.taskId()));
  assertEquals(1L,f.count("SELECT count(*) FROM nursing_task_events WHERE task_id=? AND event_type='REASSIGNED'",r.taskId()));
 }

 /** Staff file, 22 December 2026: counts of one person's tasks, for its own right only. */
 @Test void taskTotalsCountOnePersonAndNeedTheirOwnRight()throws Exception{
  var f=fixture();var hr=new Hr();UUID d=UUID.randomUUID();var head=f.who(Set.of());hr.put(head,d,"HEAD");
  var member=f.who(Set.of());UUID m=hr.put(member,d,"MEMBER");var other=f.who(Set.of());UUID o=hr.put(other,d,"MEMBER");
  var done=service(f,hr,head).create(head,UUID.randomUUID(),d,task(f,600,m,null,null),f.now);
  service(f,hr,head).create(head,UUID.randomUUID(),d,task(f,-60,m,null,null),f.now);
  service(f,hr,head).create(head,UUID.randomUUID(),d,task(f,600,o,null,null),f.now);
  service(f,hr,member).complete(member,UUID.randomUUID(),done.taskId(),2,null,f.now);
  var director=f.who(Set.of(StaffTaskTotalsJdbc.READ));var from=f.now.minusSeconds(3600);var to=f.now.plusSeconds(3600);
  var totals=new StaffTaskTotalsJdbc(f.scoped(director)::open).of(director,m,null,from,to,f.now);
  assertEquals(2L,totals.get("assigned"));assertEquals(1L,totals.get("done"));assertEquals(1L,totals.get("openNow"));assertEquals(1L,totals.get("lateNow"));assertEquals(0L,totals.get("notDone"));
  assertEquals(totals,new StaffTaskTotalsJdbc(f.scoped(director)::open).of(director,m,member.actorId(),from,to,f.now),"a task is counted once");
  refused("permission_denied",()->new StaffTaskTotalsJdbc(f.scoped(head)::open).of(head,m,null,from,to,f.now));
  refused("invalid_period",()->new StaffTaskTotalsJdbc(f.scoped(director)::open).of(director,m,null,to,from,f.now));
  var elsewhere=f.who(f.tenant,f.fac2,Set.of(StaffTaskTotalsJdbc.READ));
  assertEquals(0L,new StaffTaskTotalsJdbc(f.scoped(elsewhere)::open).of(elsewhere,m,null,from,to,f.now).get("assigned"));
 }

 @Test void withoutAnAnswerFromHrNothingIsDirectedButTheHolderStillWorks()throws Exception{
  var f=fixture();var hr=new Hr();UUID d=UUID.randomUUID();var head=f.who(Set.of());UUID h=hr.put(head,d,"HEAD");
  var r=service(f,hr,head).create(head,UUID.randomUUID(),d,task(f,600,h,null,null),f.now);
  hr.down=true;
  refused("department_leads_unavailable",()->service(f,hr,head).create(head,UUID.randomUUID(),d,task(f,600,null,null,null),f.now));
  refused("department_leads_unavailable",()->service(f,hr,head).assign(head,UUID.randomUUID(),r.taskId(),h,2,f.now));
  refused("department_leads_unavailable",()->service(f,hr,head).cancel(head,UUID.randomUUID(),r.taskId(),2,"DUPLICATE_TASK",f.now));
  refused("department_leads_unavailable",()->service(f,hr,head).ofDepartment(head,d,"open",null,50));
  assertEquals("PERFORMED",service(f,hr,head).complete(head,UUID.randomUUID(),r.taskId(),2,null,f.now).status());
 }

 @Test void aRepeatingTaskComesBackUntilItIsStopped()throws Exception{
  var f=fixture();var hr=new Hr();UUID d=UUID.randomUUID();var head=f.who(Set.of());var member=f.who(Set.of());hr.put(head,d,"HEAD");UUID m=hr.put(member,d,"MEMBER");
  var r=service(f,hr,head).create(head,UUID.randomUUID(),d,task(f,600,m,"DAILY",5),f.now);
  service(f,hr,member).complete(member,UUID.randomUUID(),r.taskId(),2,null,f.now);
  var next=rows(service(f,hr,member).mine(member,"open",null,50)).getFirst();
  assertEquals(2,next.get("repeatIndex"));assertEquals(m.toString(),next.get("assignedStaffId"));assertEquals(d.toString(),next.get("departmentId"));
  UUID second=UUID.fromString((String)next.get("taskId"));
  refused("not_department_lead",()->service(f,hr,member).stopRepeating(member,UUID.randomUUID(),second,2,f.now));
  assertEquals(3L,service(f,hr,head).stopRepeating(head,UUID.randomUUID(),second,2,f.now).version());
  service(f,hr,member).complete(member,UUID.randomUUID(),second,3,null,f.now);
  assertTrue(rows(service(f,hr,member).mine(member,"open",null,50)).isEmpty());
 }

 @Test void nursingRightsReachNoDepartmentTaskAndTheReverse()throws Exception{
  var f=fixture();var hr=new Hr();UUID d=UUID.randomUUID();var head=f.who(Set.of());hr.put(head,d,"HEAD");
  var nurse=f.who(NursingFixture.ALL);var strong=f.who(Set.of("bed:read","nursing_task:read","nursing_task:create","nursing_task:assign","nursing_task:ward_assign","nursing_task:perform","nursing_task:cancel"));
  f.shifts.put(nurse.actorId());f.shifts.put(strong.actorId());
  var r=service(f,hr,head).create(head,UUID.randomUUID(),d,task(f,600,null,null,null),f.now);
  refused("not_found",()->f.tasks(strong).get(strong,r.taskId()));
  refused("not_found",()->f.tasks(strong).assign(strong,UUID.randomUUID(),r.taskId(),nurse.actorId(),1,f.now));
  refused("not_found",()->f.tasks(strong).cancel(strong,UUID.randomUUID(),r.taskId(),1,"DUPLICATE_TASK",f.now));
  assertTrue(rows(f.tasks(strong).worklist(strong,"open",null,null,null,null,100)).stream().noneMatch(x->r.taskId().toString().equals(x.get("taskId"))));
  // a patient's task is out of reach of a head
  var st=f.admitted();f.activate("DEPT-X",0,false,false,null);
  var care=f.tasks(strong).create(strong,UUID.randomUUID(),new NursingTaskJdbc.Create(st.encounter(),st.patient(),null,f.cat("DEPT-X"),"synthetic care","ROUTINE",f.now.plusSeconds(600)),f.now);
  refused("not_found",()->service(f,hr,head).cancel(head,UUID.randomUUID(),care.taskId(),1,"DUPLICATE_TASK",f.now));
  // the database keeps the rules by itself: no patient, no change of department, the shift of a patient's task as the hospital chose
  for(String sql:List.of("UPDATE nursing_tasks SET department_id=gen_random_uuid(),version=version+1 WHERE task_id=?","UPDATE nursing_tasks SET is_critical=true,escalate_after_seconds=1,version=version+1 WHERE task_id=?"))
   assertEquals("23514",assertThrows(java.sql.SQLException.class,()->f.execAdmin(sql,r.taskId())).getSQLState());
  // Whether a patient's task needs a published shift is the hospital's choice (V1455): refused by the database while the hospital asks for one, accepted otherwise.
  String assign="UPDATE nursing_tasks SET status='ASSIGNED',assigned_to=gen_random_uuid(),assigned_by=gen_random_uuid(),assigned_at=now(),version=version+1 WHERE task_id=?";
  f.taskWithoutShift(false);
  assertEquals("23514",assertThrows(java.sql.SQLException.class,()->f.execAdmin(assign,care.taskId())).getSQLState());
  f.taskWithoutShift(true);
  f.execAdmin(assign,care.taskId());
 }
}
