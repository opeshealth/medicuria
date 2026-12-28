package org.medicuria.hr;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.hr.LeavingService.Decide;
import org.medicuria.hr.LeavingService.Group;
import org.medicuria.hr.LeavingService.OpenWork;
import org.medicuria.hr.LeavingService.Order;
import org.medicuria.hr.LeavingService.Start;
import org.medicuria.hr.LeavingService.Step;
import org.medicuria.hr.LeavingService.Why;
import org.medicuria.hr.StaffService.*;
import org.medicuria.hr.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * People who leave (V1539) on real PostgreSQL: disposable database, restricted runtime role, forced row security. The sign-in service is a
 * stand-in that answers, refuses or is away. Opt-in: MEDICURIA_HR_PG_TEST=1. Every person here is a SYNTHETIC fixture.
 */
class LeavingPgIntegrationTest {
 static final String RUNTIME="medicuria_hr_runtime",RUNTIME_PASSWORD="m24-ci-only";
 JdbcTemplate admin;Db db;StaffService staff;LeavingService leaving;LeavingWorker worker;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 Actor officer,manager,manager2;UUID dept,pos;
 final List<Order> sent=new ArrayList<>();
 /** What the stand-in does with an order; null means it does not answer. */
 java.util.function.Function<Order,String> signIn=o->switch(o.action()){case "SUSPEND"->"SUSPENDED";case "CLOSE"->"CLOSED";default->"REOPEN_PROPOSED";};
 final LocalDate today=LocalDate.now(ZoneOffset.UTC);

 @BeforeEach void setUp()throws Exception{
  assumeTrue("1".equals(System.getenv("MEDICURIA_HR_PG_TEST")),"set MEDICURIA_HR_PG_TEST=1 with disposable PostgreSQL");
  String url=System.getenv("MEDICURIA_HR_TEST_JDBC_URL"),adminUrl=System.getenv().getOrDefault("MEDICURIA_HR_TEST_ADMIN_JDBC_URL",url);
  DriverManagerDataSource ads=new DriverManagerDataSource(adminUrl,System.getenv("MEDICURIA_HR_TEST_ADMIN_USER"),System.getenv("MEDICURIA_HR_TEST_ADMIN_PASSWORD"));admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_hr_runtime') THEN CREATE ROLE medicuria_hr_runtime LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+RUNTIME_PASSWORD+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_hr CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(x->x.toString().endsWith(".sql")).sorted(Comparator.comparingLong((Path q)->Long.parseLong(q.getFileName().toString().replaceAll("^V([0-9]+)__.*$","$1")))).toList())s.execute(Files.readString(f));
  }
  DriverManagerDataSource rds=new DriverManagerDataSource(url,RUNTIME,RUNTIME_PASSWORD);
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),Clock.systemUTC(),RUNTIME,"UTC");
  staff=new StaffService(db);leaving=new LeavingService(db,staff);
  worker=new LeavingWorker(leaving,new AccessOrders(db,staff),o->{sent.add(o);String x=signIn.apply(o);if(x==null)throw new java.net.ConnectException();return x;},60000);
  officer=a(Perm.STAFF_MANAGE,Perm.STAFF_READ);manager=a(Perm.STAFF_APPROVE,Perm.STAFF_READ);manager2=a(Perm.STAFF_APPROVE,Perm.STAFF_READ);
  dept=id(staff.createDepartment(officer,k(),new DeptRequest("WARD1","Ward 1")).body());
  pos=id(staff.createPosition(officer,k(),new PositionRequest("NURSE","Nurse",dept)).body());
 }
 Actor a(String...p){return new Actor(UUID.randomUUID(),cell,facility,Set.of(p));}
 static UUID k(){return UUID.randomUUID();}
 static UUID id(Object body){return (UUID)((Map<?,?>)body).get("id");}
 @SuppressWarnings("unchecked") static Map<String,Object> map(Object o){return (Map<String,Object>)o;}
 static void refused(String code,org.junit.jupiter.api.function.Executable e){assertEquals(code,assertThrows(Violation.class,e).code());}
 /** An active person with a sign-in, hired long enough ago. */
 int made;
 UUID person(UUID userRef,String classification){
  UUID s=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_hr.staff(id,cell_id,facility_id,user_ref,staff_number,given_name,family_name,status,classification,department_id,position_id,hire_date,last_effective_date,version,created_by,staff_id) VALUES (?,?,?,?,?,'Synthetic','Person','ACTIVE',?,?,?,?,?,1,?,?)",
   s,cell,facility,userRef,"T-"+s.toString().substring(0,8).toUpperCase(),classification,dept,pos,java.sql.Date.valueOf("2020-01-01"),java.sql.Date.valueOf("2020-01-01"),officer.id(),"STF-90000"+(++made)+"-0");
  return s;
 }
 UUID started(UUID person,LocalDate last,boolean urgent){return id(leaving.start(officer,k(),person,new Start("RESIGNATION","Synthetic resignation",last,urgent)).body());}
 Map<String,Object> access(UUID c){return map(leaving.get(officer,c).get("access"));}
 String status(UUID person){return admin.queryForObject("SELECT status FROM medicuria_hr.staff WHERE id=?",String.class,person);}
 /** Moves the ends of a planned case into the past, as the days going by would. */
 void lastDayIsOver(UUID c){
  admin.execute("ALTER TABLE medicuria_hr.leaving_access_orders DISABLE TRIGGER USER");admin.execute("ALTER TABLE medicuria_hr.staff_changes DISABLE TRIGGER USER");admin.execute("ALTER TABLE medicuria_hr.leaving_cases DISABLE TRIGGER USER");
  admin.update("UPDATE medicuria_hr.leaving_access_orders SET due_at=now()-interval '1 minute',next_attempt_at=now()-interval '1 minute' WHERE case_id=? AND state='WAITING'",c);
  admin.update("UPDATE medicuria_hr.staff_changes SET effective_date=current_date-1 WHERE id=?",c);
  admin.update("UPDATE medicuria_hr.leaving_cases SET last_day=current_date-1,employment_ends_at=now()-interval '1 minute',access_ends_at=least(access_ends_at,now()-interval '1 minute') WHERE id=?",c);
  admin.execute("ALTER TABLE medicuria_hr.leaving_access_orders ENABLE TRIGGER USER");admin.execute("ALTER TABLE medicuria_hr.staff_changes ENABLE TRIGGER USER");admin.execute("ALTER TABLE medicuria_hr.leaving_cases ENABLE TRIGGER USER");
 }
 void tryAgainNow(){admin.update("UPDATE medicuria_hr.leaving_access_orders SET next_attempt_at=now()-interval '1 second' WHERE state='WAITING' AND due_at<=now()");}

 @Test void theAccessClosesAfterTheLastDayEvenWithEveryStepOpenAndOnlyTheSignInServiceSaysSo(){
  UUID p=person(UUID.randomUUID(),"STANDARD"),c=started(p,today.plusDays(5),false);
  refused("approver_must_be_independent",()->leaving.decide(new Actor(officer.id(),cell,facility,Set.of(Perm.STAFF_APPROVE,Perm.STAFF_READ)),k(),c,new Decide(true,null)));
  leaving.decide(manager,k(),c,new Decide(true,null));
  assertEquals("CLOSES_LATER",access(c).get("state"));
  worker.runOnce();
  assertEquals("ACTIVE",status(p));assertTrue(sent.isEmpty(),"nothing is sent before the last day is over");
  lastDayIsOver(c);
  signIn=o->null;
  worker.runOnce();
  assertEquals("TERMINATED",status(p));
  assertEquals("NOT_CLOSED_YET",access(c).get("state"));assertEquals("sign_in_unreachable",access(c).get("lastError"));
  worker.runOnce();assertEquals(1,sent.size(),"the next try waits its time");
  tryAgainNow();signIn=o->"SUSPENDED";worker.runOnce();
  assertEquals("sign_in_answer_unknown",access(c).get("lastError"),"suspended is not the answer to a closure");
  tryAgainNow();signIn=o->"CLOSED";worker.runOnce();
  assertEquals("CLOSED",access(c).get("state"));
  assertEquals(1,sent.stream().map(Order::id).distinct().count(),"every try carries the same order id");
  tryAgainNow();worker.runOnce();assertEquals(3,sent.size(),"an answered order is never sent again");
 }
 @Test void anUrgentRemovalWaitsForNobody(){
  UUID p=person(UUID.randomUUID(),"CONFIDENTIAL"),c=started(p,today.plusDays(30),true);
  worker.runOnce();
  assertEquals(List.of("SUSPEND"),sent.stream().map(Order::action).toList());assertEquals("SUSPENDED",access(c).get("state"));
  leaving.decide(manager,k(),c,new Decide(true,null));worker.runOnce();
  assertEquals("CLOSED",access(c).get("state"));assertEquals("ACTIVE",status(p),"the employment still ends on its day");
  UUID p2=person(UUID.randomUUID(),"STANDARD"),c2=started(p2,today.plusDays(30),false);
  leaving.decide(manager,k(),c2,new Decide(true,null));sent.clear();
  leaving.urgent(officer,k(),c2,new Why("Synthetic urgent reason"));worker.runOnce();
  assertEquals(List.of("CLOSE"),sent.stream().map(Order::action).toList());assertEquals("CLOSED",access(c2).get("state"));
 }
 @Test void nobodyActsOnTheirOwnLeavingInTheServiceOrTheDatabase(){
  UUID me=UUID.randomUUID();Actor self=new Actor(me,cell,facility,Set.of(Perm.STAFF_MANAGE,Perm.STAFF_APPROVE,Perm.STAFF_READ));UUID p=person(me,"STANDARD");
  refused("decider_is_subject",()->leaving.start(self,k(),p,new Start("RESIGNATION","Synthetic own request",today.plusDays(3),false)));
  assertThrows(DataAccessException.class,()->staff.requestChange(self,k(),p,new ChangeRequest(1,"TERMINATE",today.plusDays(3),"Synthetic own request",null,null)));
  UUID c=started(p,today.plusDays(3),false);
  for(org.junit.jupiter.api.function.Executable e:List.<org.junit.jupiter.api.function.Executable>of(()->leaving.decide(self,k(),c,new Decide(true,null)),()->leaving.step(self,k(),c,"TASKS",new Step("DONE",null)),
    ()->leaving.urgent(self,k(),c,new Why("Synthetic own reason"))))refused("decider_is_subject",e);
  assertThrows(DataAccessException.class,()->db.scoped(self,()->db.jdbc.update("INSERT INTO medicuria_hr.leaving_steps(id,cell_id,facility_id,case_id,step,state,confirmed_by) VALUES (?,?,?,?,'TASKS','DONE',?)",k(),cell,facility,c,me)));
 }
 @Test void theCaseIsCompleteOnlyWithTheRequiredStepsAndTheConfirmedClosure(){
  UUID p=person(UUID.randomUUID(),"STANDARD"),c=started(p,today.plusDays(1),false);leaving.decide(manager,k(),c,new Decide(true,null));
  refused("leaving_employment_not_ended",()->leaving.complete(officer,k(),c));
  lastDayIsOver(c);signIn=o->null;worker.runOnce();
  refused("leaving_steps_open",()->leaving.complete(officer,k(),c));
  refused("reason_required",()->leaving.step(officer,k(),c,"CLINICAL_WORK",new Step("DONE",null)));
  UUID cmd=k();
  for(int i=0;i<2;i++)leaving.step(officer,cmd,c,"TASKS",new Step("DONE",null));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.leaving_steps",Long.class),"a repeated confirmation is one confirmation");
  for(String s:LeavingSettings.STEPS)leaving.step(officer,k(),c,s,new Step("DONE","Handed to a synthetic colleague"));
  refused("leaving_access_not_closed",()->leaving.complete(officer,k(),c));
  assertThrows(DataAccessException.class,()->db.scoped(officer,()->db.jdbc.update("UPDATE medicuria_hr.leaving_cases SET status='COMPLETED',required_steps='TASKS',completed_by=?,completed_at=now(),version=version+1 WHERE id=?",officer.id(),c)));
  tryAgainNow();signIn=o->"NO_SIGN_IN";worker.runOnce();
  assertEquals("COMPLETED",map(leaving.complete(officer,k(),c).body()).get("status"));
  refused("invalid_transition",()->leaving.step(officer,k(),c,"TASKS",new Step("DONE",null)));
 }
 /** A case that only waits for "Complete": approved, last day over, every step confirmed, sign-in closed. */
 UUID readyToComplete(UUID p){
  UUID c=started(p,today.plusDays(1),false);leaving.decide(manager,k(),c,new Decide(true,null));
  lastDayIsOver(c);signIn=o->"CLOSED";worker.runOnce();
  for(String s:LeavingSettings.STEPS)leaving.step(officer,k(),c,s,new Step("DONE","Handed to a synthetic colleague"));
  return c;
 }
 static OpenWork work(int notes,UUID successor){return new OpenWork(List.of(new Group("NOTES_TO_SIGN",notes),new Group("NURSING_TASKS",4)),successor,null);}
 @Test void openWorkWarnsByDefaultAndTheRecordOfTheClosingKeepsTheList(){
  UUID p=person(UUID.randomUUID(),"STANDARD"),c=readyToComplete(p);
  assertEquals(Boolean.TRUE,map(leaving.get(officer,c).get("clinicalWork")).get("remains"),"nothing recorded is unknown, never none");
  refused("invalid_field",()->leaving.recordOpenWork(officer,k(),c,new OpenWork(List.of(new Group("SOMETHING_ELSE",1)),null,null)));
  refused("invalid_field",()->leaving.recordOpenWork(officer,k(),c,work(2,p)));
  refused("permission_denied",()->leaving.recordOpenWork(a(Perm.STAFF_READ),k(),c,work(2,null)));
  UUID cmd=k();for(int i=0;i<2;i++)leaving.recordOpenWork(officer,cmd,c,work(2,null));
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.leaving_open_work",Long.class),"a repeated request records one list");
  assertEquals(2,admin.queryForObject("SELECT blocking FROM medicuria_hr.leaving_open_work",Integer.class),"tasks do not count as blocking; the service decides which groups do");
  assertEquals("COMPLETED",map(leaving.complete(officer,k(),c).body()).get("status"));
  assertEquals("WARN",admin.queryForObject("SELECT open_work_rule FROM medicuria_hr.leaving_cases WHERE id=?",String.class,c));
  String details=admin.queryForObject("SELECT details::text FROM medicuria_hr.audit_events WHERE aggregate_id=? AND action='COMPLETE'",String.class,c);
  assertTrue(details.contains("NOTES_TO_SIGN")&&details.replace(" ","").contains("\"openWorkRemains\":true"),details);
  assertThrows(DataAccessException.class,()->db.scoped(officer,()->db.jdbc.update("UPDATE medicuria_hr.leaving_open_work SET blocking=0")));
 }
 @Test void whereTheHospitalChoseItOpenWorkStopsTheClosingUntilASuccessorIsNamed(){
  admin.update("INSERT INTO medicuria_hr.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES (?,?,'leaving_open_work_rule','\"BLOCK\"',?)",cell,facility,k());
  UUID p=person(UUID.randomUUID(),"STANDARD"),successor=person(UUID.randomUUID(),"STANDARD"),c=readyToComplete(p);
  assertEquals(List.of("NOT_READ"),assertThrows(Violation.class,()->leaving.complete(officer,k(),c)).details());
  leaving.recordOpenWork(officer,k(),c,work(2,null));
  assertEquals(List.of("NOTES_TO_SIGN"),assertThrows(Violation.class,()->leaving.complete(officer,k(),c)).details());
  // The database says the same to a caller that goes round the service.
  assertThrows(DataAccessException.class,()->db.scoped(officer,()->db.jdbc.update("UPDATE medicuria_hr.leaving_cases SET status='COMPLETED',required_steps=?,completed_by=?,completed_at=now(),version=version+1 WHERE id=?",String.join(",",LeavingSettings.STEPS),officer.id(),c)));
  leaving.recordOpenWork(officer,k(),c,work(2,successor));
  Map<String,Object> done=map(leaving.complete(officer,k(),c).body());
  assertEquals("COMPLETED",done.get("status"));assertEquals("BLOCK",map(done.get("clinicalWork")).get("rule"));
  refused("invalid_transition",()->leaving.recordOpenWork(officer,k(),c,work(0,null)));
 }
 @Test void aListWithNoBlockingWorkLetsABlockingHospitalClose(){
  admin.update("INSERT INTO medicuria_hr.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES (?,?,'leaving_open_work_rule','\"BLOCK\"',?)",cell,facility,k());
  UUID p=person(UUID.randomUUID(),"STANDARD"),c=readyToComplete(p);
  leaving.recordOpenWork(officer,k(),c,work(0,null));
  assertEquals("COMPLETED",map(leaving.complete(officer,k(),c).body()).get("status"));
 }
 @Test void aRequestFromTheExistingFormHasACaseAndItsAccessClosesToo(){
  UUID p=person(null,"STANDARD");
  UUID c=id(staff.requestChange(officer,k(),p,new ChangeRequest(1,"TERMINATE",today,"Synthetic end",null,null)).body());
  staff.decideChange(manager,k(),c,new Decision(1,true,null));
  assertEquals("APPROVED",leaving.get(officer,c).get("status"));
  worker.runOnce();
  assertEquals("CLOSES_LATER",access(c).get("state"));
  lastDayIsOver(c);worker.runOnce();
  assertEquals("CLOSED",access(c).get("state"));
  assertNull(sent.getFirst().userRef());assertNotNull(sent.getFirst().staffId(),"the staff ID finds the sign-in of a file that was never linked");
 }
 @Test void futureShiftsBecomeVacantAndTheStepWaitsForThem(){
  UUID p=person(UUID.randomUUID(),"STANDARD"),c=started(p,today.plusDays(1),false);leaving.decide(manager,k(),c,new Decide(true,null));
  UUID r=k(),t=k();
  admin.update("INSERT INTO medicuria_hr.shift_templates(id,cell_id,facility_id,code,start_time,duration_minutes) VALUES (?,?,?,'DAY','07:00',480)",t,cell,facility);
  admin.update("INSERT INTO medicuria_hr.rosters(id,cell_id,facility_id,department_id,period_start,period_end,revision,status,created_by,reviewed_by,reviewed_at,version) VALUES (?,?,?,?,?,?,1,'PUBLISHED',?,?,now(),1)",
   r,cell,facility,dept,java.sql.Date.valueOf(today),java.sql.Date.valueOf(today.plusDays(6)),officer.id(),manager.id());
  for(int d:new int[]{1,3})admin.update("INSERT INTO medicuria_hr.roster_shifts(id,cell_id,facility_id,roster_id,template_id,staff_id,starts_at,ends_at) VALUES (?,?,?,?,?,?,?::date+time '07:00' AT TIME ZONE 'UTC',?::date+time '15:00' AT TIME ZONE 'UTC')",
   k(),cell,facility,r,t,p,java.sql.Date.valueOf(today.plusDays(d)),java.sql.Date.valueOf(today.plusDays(d)));
  assertEquals(1,((List<?>)leaving.get(officer,c).get("shiftsAfter")).size(),"the shift of the last day stays the person's own");
  refused("leaving_shifts_remain",()->leaving.step(officer,k(),c,"ROSTER",new Step("DONE",null)));
  leaving.vacateShifts(officer,k(),c);
  assertEquals(1L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.roster_shifts WHERE staff_id IS NULL",Long.class));
  leaving.step(officer,k(),c,"ROSTER",new Step("DONE",null));
 }
 @Test void comingBackKeepsTheRecordAndAsksForAccessAgain(){
  UUID p=person(UUID.randomUUID(),"STANDARD"),c=started(p,today.plusDays(1),false);leaving.decide(manager,k(),c,new Decide(true,null));
  lastDayIsOver(c);worker.runOnce();
  refused("invalid_transition",()->leaving.askAccessAgain(officer,k(),c));
  String staffId=admin.queryForObject("SELECT staff_id FROM medicuria_hr.staff WHERE id=?",String.class,p);
  long v=admin.queryForObject("SELECT version FROM medicuria_hr.staff WHERE id=?",Long.class,p);
  UUID back=id(staff.requestChange(officer,k(),p,new ChangeRequest(v,"REHIRE",today,"Synthetic return",null,null)).body());
  staff.decideChange(manager,k(),back,new Decision(1,true,null));
  leaving.askAccessAgain(officer,k(),c);worker.runOnce();
  assertEquals("ASKED_AGAIN",access(c).get("state"));
  assertEquals(staffId,admin.queryForObject("SELECT staff_id FROM medicuria_hr.staff WHERE id=?",String.class,p));
 }
 @Test void applyingTheDueChangesDoesNotEndTheLastWorkingDayInTheMorning(){
  UUID p=person(UUID.randomUUID(),"STANDARD"),c=started(p,today,false);leaving.decide(manager,k(),c,new Decide(true,null));
  staff.applyDue(manager,k());assertEquals("ACTIVE",status(p));
  lastDayIsOver(c);staff.applyDue(manager,k());assertEquals("TERMINATED",status(p));
 }
 @Test void aRefusedOrCancelledLeavingClosesNothing(){
  UUID p=person(UUID.randomUUID(),"STANDARD"),c=started(p,today.plusDays(9),false);
  refused("reason_required",()->leaving.decide(manager,k(),c,new Decide(false,null)));
  leaving.decide(manager,k(),c,new Decide(false,"Synthetic refusal"));assertEquals("REFUSED",leaving.get(officer,c).get("status"));
  UUID c2=started(p,today.plusDays(9),false);leaving.decide(manager,k(),c2,new Decide(true,null));leaving.cancel(manager2,k(),c2,new Why("Synthetic change of mind"));
  worker.runOnce();assertTrue(sent.isEmpty());assertEquals("ACTIVE",status(p));
  assertEquals(0L,((Number)leaving.list(officer,"OPEN",0,50).get("total")).longValue());assertEquals(2L,((Number)leaving.list(officer,"FINISHED",0,50).get("total")).longValue());
  assertThrows(DataAccessException.class,()->db.scoped(manager,()->db.jdbc.update("DELETE FROM medicuria_hr.leaving_cases")));
 }
 @Test void oneApproverIsEnoughOnlyWhereTheHospitalChoseItAndAnotherHospitalSeesNothing(){
  admin.update("INSERT INTO medicuria_hr.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES (?,?,'leaving_second_person_required','0',?)",cell,facility,k());
  // V1566: without a linked account on both files nobody can tell whose leaving it is, so it waits for a second person
  UUID p=person(UUID.randomUUID(),"STANDARD"),waits=started(p,today.plusDays(2),false);
  assertEquals("REQUESTED",leaving.get(officer,waits).get("status"));
  leaving.decide(manager,k(),waits,new Decide(false,"Synthetic refusal"));
  UUID mine=person(officer.id(),"STANDARD"),bare=person(null,"STANDARD");
  assertEquals("REQUESTED",leaving.get(officer,started(bare,today.plusDays(2),false)).get("status"));
  UUID c=started(p,today.plusDays(2),false);
  assertEquals("APPROVED",leaving.get(officer,c).get("status"));
  refused("decider_is_subject",()->leaving.start(officer,k(),mine,new Start("OTHER","Synthetic reason",today,false)));
  Actor other=new Actor(k(),cell,k(),Set.of(Perm.STAFF_READ,Perm.STAFF_MANAGE,Perm.STAFF_APPROVE));
  refused("not_found",()->leaving.get(other,c));refused("not_found",()->leaving.urgent(other,k(),c,new Why("Synthetic reason")));
  refused("permission_denied",()->leaving.start(a(Perm.STAFF_READ),k(),p,new Start("OTHER","Synthetic reason",today,false)));
 }
 /**
  * Owner, 28 December 2026: the director and the administrator can offboard a member of staff, and what the person wrote stays the hospital's.
  * The director holds only m24:staff_approve: records the leaving, never approves the own record, never the own leaving. Nothing is deleted:
  * the staff file stays as TERMINATED, the name still resolves, and the directory marks the person as left so that no list offers them for new work.
  */
 @Test void theDirectorStartsALeavingAndThePersonWhoLeftKeepsTheirNameButIsNotOfferedForNewWork(){
  UUID ref=UUID.randomUUID(),p=person(ref,"STANDARD");
  Actor director=manager;
  UUID c=id(leaving.start(director,k(),p,new Start("DISMISSAL","Synthetic dismissal",today.plusDays(1),false)).body());
  assertEquals("REQUESTED",leaving.get(director,c).get("status"));
  refused("approver_must_be_independent",()->leaving.decide(director,k(),c,new Decide(true,null)));
  refused("decider_is_subject",()->leaving.start(director,k(),person(director.id(),"STANDARD"),new Start("OTHER","Synthetic reason",today.plusDays(1),false)));
  leaving.decide(manager2,k(),c,new Decide(true,null));
  lastDayIsOver(c);worker.runOnce();
  assertEquals("TERMINATED",status(p));assertEquals("CLOSED",access(c).get("state"));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_hr.staff WHERE id=? AND user_ref=?",Integer.class,p,ref),"the staff file and its account reference stay");
  ProfileService profile=new ProfileService(db);Actor reader=a(Perm.STAFF_READ);
  assertTrue(((List<?>)profile.names(reader).get("items")).stream().anyMatch(x->ref.equals(map(x).get("userRef"))&&"Synthetic Person".equals(map(x).get("displayName"))),"the name of somebody who left still resolves");
  Map<String,Object> entry=((List<?>)profile.directory(reader).get("items")).stream().map(LeavingPgIntegrationTest::map).filter(x->p.equals(x.get("id"))).findFirst().orElseThrow();
  assertEquals(true,entry.get("left"),"somebody who left is marked, so pickers leave them out");
 }
 /** V1551: a suspension reaches the sign-in, waits while the service is away, and its end asks the access back. */
 @Test void aSuspensionReachesTheSignInAndItsEndAsksForAccessAgain(){
  UUID ref=UUID.randomUUID(),p=person(ref,"STANDARD");
  changed(p,"SUSPEND",today);assertEquals("SUSPENDED",status(p));
  var back=signIn;signIn=o->null;worker.runOnce();
  assertEquals("sign_in_unreachable",admin.queryForObject("SELECT last_error FROM medicuria_hr.staff_access_orders",String.class));
  signIn=back;admin.update("UPDATE medicuria_hr.staff_access_orders SET next_attempt_at=now()-interval '1 second'");sent.clear();
  worker.runOnce();worker.runOnce();
  assertEquals(List.of("SUSPEND"),sent.stream().map(Order::action).toList(),"answered once, sent no more");
  assertEquals(ref,sent.getFirst().userRef());assertEquals(manager.id(),sent.getFirst().authorisedBy());
  changed(p,"REINSTATE",today);worker.runOnce();
  assertEquals(List.of("SUSPEND","REOPEN"),sent.stream().map(Order::action).toList());
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='STAFFACCESS' AND action='ACCESS_CONFIRMED'",Long.class));
 }
 @Test void aSuspensionLiftedBeforeItWasSentIsWithdrawnAndAskedNothing(){
  UUID p=person(UUID.randomUUID(),"STANDARD");changed(p,"SUSPEND",today);changed(p,"REINSTATE",today);worker.runOnce();
  assertTrue(sent.isEmpty());
 }
 @Test void aChangeApprovedForLaterIsAppliedOnItsDayWithoutAButton(){
  UUID p=person(UUID.randomUUID(),"STANDARD"),c=changed(p,"SUSPEND",today.plusDays(3));
  worker.runOnce();assertEquals("ACTIVE",status(p));
  admin.execute("ALTER TABLE medicuria_hr.staff_changes DISABLE TRIGGER USER");admin.update("UPDATE medicuria_hr.staff_changes SET effective_date=? WHERE id=?",java.sql.Date.valueOf(today),c);admin.execute("ALTER TABLE medicuria_hr.staff_changes ENABLE TRIGGER USER");
  worker.runOnce();assertEquals("SUSPENDED",status(p));
  worker.runOnce();assertEquals(List.of("SUSPEND"),sent.stream().map(Order::action).toList());
 }
 /** Asked by HR and approved by the manager. */
 UUID changed(UUID p,String kind,LocalDate day){
  long v=admin.queryForObject("SELECT version FROM medicuria_hr.staff WHERE id=?",Long.class,p);
  UUID c=id(staff.requestChange(officer,k(),p,new ChangeRequest(v,kind,day,"Synthetic reason",null,null)).body());
  staff.decideChange(manager,k(),c,new Decision(1,true,null));return c;
 }
}
