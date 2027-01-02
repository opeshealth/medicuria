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
import org.medicuria.hr.Db.Reply;
import org.medicuria.hr.ProfileService.CredentialRequest;
import org.medicuria.hr.ProfileService.ProfileRequest;
import org.medicuria.hr.StaffRemovalService.RemovalDecision;
import org.medicuria.hr.StaffRemovalService.RemovalRequest;
import org.medicuria.hr.StaffService.*;
import org.medicuria.hr.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Editing the details of a staff file and removing a staff record made by mistake (V1570, owner 28 December 2026) on real PostgreSQL:
 * disposable database, restricted runtime role, forced row security. The sign-in service is a stand-in that says "never used", "used" or
 * nothing. Opt-in: MEDICURIA_HR_PG_TEST=1. Every person here is a SYNTHETIC fixture.
 */
class StaffRemovalPgIntegrationTest {
 static final String RUNTIME="medicuria_hr_runtime",RUNTIME_PASSWORD="m24-ci-only";
 JdbcTemplate admin;Db db;StaffService staff;ProfileService profile;StaffRemovalService removal;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 Actor officer,manager,director,reader;UUID dept,pos;
 /** What the sign-in stand-in answers: TRUE used, FALSE never used, null no answer. */
 Boolean used=Boolean.FALSE;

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
  staff=new StaffService(db);profile=new ProfileService(db);
  removal=new StaffRemovalService(db,(c,staffId,ref)->{if(used==null)throw new java.net.ConnectException();return used;});
  officer=a(Perm.STAFF_MANAGE,Perm.STAFF_READ);manager=a(Perm.STAFF_APPROVE,Perm.STAFF_READ);director=a(Perm.STAFF_APPROVE,Perm.STAFF_READ);reader=a(Perm.STAFF_READ);
  dept=id(staff.createDepartment(officer,k(),new DeptRequest("WARD1","Ward 1")).body());
  pos=id(staff.createPosition(officer,k(),new PositionRequest("NURSE","Nurse",dept)).body());
 }
 Actor a(String...p){return new Actor(UUID.randomUUID(),cell,facility,Set.of(p));}
 static UUID k(){return UUID.randomUUID();}
 static UUID id(Object body){return (UUID)((Map<?,?>)body).get("id");}
 @SuppressWarnings("unchecked") static Map<String,Object> map(Object o){return (Map<String,Object>)o;}
 static void refused(String code,org.junit.jupiter.api.function.Executable e){assertEquals(code,assertThrows(Violation.class,e).code());}
 int made;
 /** A record made a moment ago and never used: no change, no shift, no pay. */
 UUID mistake(UUID userRef){
  UUID s=UUID.randomUUID();
  admin.update("INSERT INTO medicuria_hr.staff(id,cell_id,facility_id,user_ref,staff_number,given_name,family_name,status,classification,department_id,position_id,hire_date,last_effective_date,version,created_by,staff_id) VALUES (?,?,?,?,?,'Synthetic','Mistake','ONBOARDING','STANDARD',?,?,?,?,1,?,?)",
   s,cell,facility,userRef,"T-"+s.toString().substring(0,8).toUpperCase(),dept,pos,java.sql.Date.valueOf("2026-12-01"),java.sql.Date.valueOf("2026-12-01"),officer.id(),"STF-90000"+(++made)+"-0");
  return s;
 }
 long version(UUID s){return admin.queryForObject("SELECT version FROM medicuria_hr.staff WHERE id=?",Long.class,s);}
 String status(UUID s){return admin.queryForObject("SELECT status FROM medicuria_hr.staff WHERE id=?",String.class,s);}
 RemovalRequest why(UUID s){return new RemovalRequest(version(s),"Synthetic duplicate of another record");}
 boolean listed(Actor who,UUID s){return staff.list(who,null,null,null,0,100).toString().contains(s.toString());}
 void secondPerson(){admin.update("INSERT INTO medicuria_hr.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES (?,?,'staff_removal_second_person_required','1',?)",cell,facility,k());}

 // ---- edit ----

 @Test void identityIsEditedByEachKeeperWithItsVersionAndHistory(){
  UUID s=mistake(null);
  for(Actor who:List.of(officer,manager,director)){
   long v=version(s);
   Reply r=staff.editDetails(who,k(),s,new DetailsRequest(v,null,"Renamed"+v,"FEMALE",LocalDate.of(1990,5,4),"Cameroonian","112233445","SINGLE","NATIONAL_ID_CARD"));
   assertEquals(v+1,((Number)map(r.body()).get("version")).longValue());
  }
  assertEquals(3,admin.queryForObject("SELECT count(*) FROM medicuria_hr.staff_detail_edits WHERE staff_id=?",Integer.class,s));
  assertEquals(3,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='STAFF' AND aggregate_id=? AND action='EDIT_DETAILS'",Integer.class,s));
  refused("permission_denied",()->staff.editDetails(reader,k(),s,new DetailsRequest(version(s),"No","Right",null,null,null,null,null,null)));
 }
 @Test void aStaleVersionIsRefusedOnEveryEditPath(){
  UUID s=mistake(null);long v=version(s);
  staff.editDetails(officer,k(),s,new DetailsRequest(v,"First",null,null,null,null,null,null,null));
  refused("stale_version",()->staff.editDetails(manager,k(),s,new DetailsRequest(v,"Second",null,null,null,null,null,null,null)));
  refused("stale_version",()->staff.setHireDate(manager,k(),s,new HireDateRequest(v,LocalDate.of(2026,11,1),true)));
  profile.saveStaffProfile(officer,k(),s,contact(0,"+237600000001"));
  refused("stale_version",()->profile.saveStaffProfile(director,k(),s,contact(0,"+237600000002")));
 }
 static ProfileRequest contact(long v,String phone){return new ProfileRequest(v,null,phone,null,"s.mistake@synthetic.test",null,"Street 1","Douala",null,"CM","Kin","Sibling","+237600000009",List.of("French"),List.of());}
 @Test void contactHireDateAndLicenceAreEditedByTheDirectorToo(){
  UUID s=mistake(null);
  assertEquals(200,profile.saveStaffProfile(director,k(),s,contact(0,"+237600000001")).status());
  assertEquals(200,staff.setHireDate(director,k(),s,new HireDateRequest(version(s),LocalDate.of(2026,11,1),true)).status());
  profile.addStaffCredential(director,k(),s,new CredentialRequest("LICENCE","Synthetic nursing licence","L-1","Synthetic council",null,LocalDate.of(2028,1,1),null));
  assertEquals("PENDING",admin.queryForObject("SELECT status FROM medicuria_hr.staff_credentials WHERE staff_id=?",String.class,s));
  refused("permission_denied",()->profile.addStaffCredential(reader,k(),s,new CredentialRequest("LICENCE","X","L-2","Y",null,null,null)));
 }
 @Test void nobodyEditsTheirOwnFileByTheOfficeRoute(){
  UUID s=mistake(officer.id());
  refused("editor_must_be_independent",()->staff.editDetails(officer,k(),s,new DetailsRequest(version(s),"Self",null,null,null,null,null,null,null)));
  refused("editor_must_be_independent",()->profile.addStaffCredential(officer,k(),s,new CredentialRequest("LICENCE","Self","L-3","Y",null,null,null)));
 }

 // ---- delete ----

 @Test void aRecordWithoutRecordedWorkIsRemovedAndKept(){
  UUID s=mistake(UUID.randomUUID());
  assertEquals(true,removal.preview(manager,s).get("removable"));
  Reply r=removal.remove(manager,k(),s,why(s));
  assertEquals(200,r.status());assertEquals("REMOVED",map(r.body()).get("status"));
  assertEquals("REMOVED",status(s),"the row stays");
  assertEquals(manager.id(),admin.queryForObject("SELECT removed_by FROM medicuria_hr.staff WHERE id=?",UUID.class,s));
  assertEquals("Synthetic duplicate of another record",admin.queryForObject("SELECT removal_reason FROM medicuria_hr.staff WHERE id=?",String.class,s));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='STAFF' AND aggregate_id=? AND action='REMOVE'",Integer.class,s));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_hr.staff_access_orders WHERE staff_id=? AND action='CLOSE'",Integer.class,s),"the never-used sign-in is closed by an order");
 }
 @Test void aRemovedRecordLeavesTheRegisterTheDirectoryAndThePickers(){
  UUID s=mistake(null),other=mistake(null);
  assertTrue(listed(officer,s));
  removal.remove(officer,k(),s,why(s));
  assertFalse(listed(officer,s));assertTrue(listed(officer,other));
  assertFalse(profile.directory(reader).toString().contains(s.toString()));
  refused("not_found",()->staff.get(officer,s));
  refused("not_found",()->removal.remove(officer,k(),s,new RemovalRequest(2,"Synthetic second try")));
  // its staff number is not given again
  String number=admin.queryForObject("SELECT staff_number FROM medicuria_hr.staff WHERE id=?",String.class,s);
  assertThrows(Exception.class,()->staff.onboard(officer,k(),new OnboardRequest(number,"Synthetic","Again",dept,pos,LocalDate.of(2026,12,1),"STANDARD",null)));
 }
 @Test void recordedWorkRefusesWithItsGroups(){
  UUID s=mistake(null);
  admin.update("UPDATE medicuria_hr.staff SET status='ACTIVE' WHERE id=?",s);
  staff.requestChange(officer,k(),s,new ChangeRequest(version(s),"SUSPEND",LocalDate.now(ZoneOffset.UTC).plusDays(3),"Synthetic allegation",null,null));
  Violation v=assertThrows(Violation.class,()->removal.remove(manager,k(),s,why(s)));
  assertEquals("staff_has_recorded_work",v.code());assertTrue(v.details().contains("OPEN_REQUEST"),v.details().toString());
  assertEquals(false,removal.preview(manager,s).get("removable"));
  assertEquals("ACTIVE",status(s));
 }
 @Test void aStaffIdThatSignedInOrASilentSignInServiceRefuses(){
  UUID s=mistake(UUID.randomUUID());
  used=Boolean.TRUE;
  assertTrue(assertThrows(Violation.class,()->removal.remove(officer,k(),s,why(s))).details().contains("SIGN_IN"));
  used=null;
  assertTrue(assertThrows(Violation.class,()->removal.remove(officer,k(),s,why(s))).details().contains("SIGN_IN_UNKNOWN"));
  assertEquals("ONBOARDING",status(s));
 }
 @Test void theOwnRecordAStaleVersionAShortReasonAndAWrongRightAreRefused(){
  UUID own=mistake(manager.id()),s=mistake(null);
  refused("decider_is_subject",()->removal.remove(manager,k(),own,why(own)));
  refused("stale_version",()->removal.remove(manager,k(),s,new RemovalRequest(version(s)+5,"Synthetic duplicate")));
  refused("invalid_field",()->removal.remove(manager,k(),s,new RemovalRequest(version(s),"dup")));
  refused("permission_denied",()->removal.remove(reader,k(),s,why(s)));
  refused("permission_denied",()->removal.preview(reader,s));
 }
 @Test void theSameRequestSentTwiceRemovesOnce(){
  UUID s=mistake(null),key=k();RemovalRequest r=why(s);
  removal.remove(officer,key,s,r);
  assertEquals(200,removal.remove(officer,key,s,r).status());
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='STAFF' AND aggregate_id=? AND action='REMOVE'",Integer.class,s));
 }
 @Test void whereTheHospitalAsksForTwoPeopleOneProposesAndAnotherApproves(){
  secondPerson();
  UUID s=mistake(null);
  Reply p=removal.remove(officer,k(),s,why(s));
  assertEquals(202,p.status());assertEquals("ONBOARDING",status(s));
  UUID request=(UUID)map(p.body()).get("requestId");
  refused("duplicate_record",()->removal.remove(manager,k(),s,why(s)));
  refused("permission_denied",()->removal.decide(officer,k(),request,new RemovalDecision(1,true,null)));   // prepares files, is no picked leader (V1571)
  assertEquals("REMOVED",map(removal.decide(director,k(),request,new RemovalDecision(1,true,null)).body()).get("status"));
  assertEquals("REMOVED",status(s));
 }
 @Test void aRefusedProposalKeepsTheRecord(){
  secondPerson();
  UUID s=mistake(null);
  UUID request=(UUID)map(removal.remove(officer,k(),s,why(s)).body()).get("requestId");
  refused("invalid_field",()->removal.decide(manager,k(),request,new RemovalDecision(1,false,null)));
  assertEquals("REFUSED",map(removal.decide(manager,k(),request,new RemovalDecision(1,false,"Synthetic: not a duplicate")).body()).get("status"));
  assertEquals("ONBOARDING",status(s));assertTrue(listed(officer,s));
 }

 // ---- the hospital picks who approves, and who stands in for the director (V1571) ----

 void approvers(String jobs){
  admin.update("INSERT INTO medicuria_hr.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES (?,?,'staff_change_approvers',?::jsonb,?) "+
   "ON CONFLICT(cell_id,facility_id,setting_key) DO UPDATE SET value=EXCLUDED.value,version=medicuria_hr.facility_settings.version+1",cell,facility,"\""+jobs+"\"",k());
 }
 UUID proposed(Actor by,UUID s){return (UUID)map(removal.remove(by,k(),s,why(s)).body()).get("requestId");}
 String decidedAs(UUID request){return admin.queryForObject("SELECT decided_as FROM medicuria_hr.staff_removal_requests WHERE id=?",String.class,request);}
 static final String DECIDE="UPDATE medicuria_hr.staff_removal_requests SET status='REFUSED',decided_by=?,decided_at=clock_timestamp(),decision_note='Synthetic direct write',version=version+1 WHERE id=?";

 @Test void onlyThePickedLeadersApproveAndTheDatabaseSaysForWhichJob(){
  secondPerson();
  Actor administrator=a(Perm.SETTINGS_MANAGE,Perm.STAFF_MANAGE,Perm.STAFF_READ),medical=a(Perm.EXPOSURE_TREAT),boss=a(Perm.STAFF_APPROVE,Perm.DEPARTMENT_HEAD_MANAGE,Perm.STAFF_READ);
  UUID first=proposed(officer,mistake(null)),second=proposed(officer,mistake(null)),third=proposed(officer,mistake(null));
  refused("permission_denied",()->removal.decide(administrator,k(),first,new RemovalDecision(1,true,null)));
  removal.decide(boss,k(),first,new RemovalDecision(1,true,null));assertEquals("DIRECTOR",decidedAs(first));
  approvers("ADMINISTRATOR,MEDICAL_DIRECTOR");   // what waits already follows the new choice
  refused("permission_denied",()->removal.decide(boss,k(),second,new RemovalDecision(1,true,null)));
  refused("permission_denied",()->removal.decide(manager,k(),second,new RemovalDecision(1,true,null)));
  assertThrows(DataAccessException.class,()->asRuntime(manager,DECIDE,manager.id(),second),"the database reads the same setting");
  removal.decide(administrator,k(),second,new RemovalDecision(1,true,null));assertEquals("ADMINISTRATOR",decidedAs(second));
  removal.decide(medical,k(),third,new RemovalDecision(1,false,"Synthetic: not a duplicate"));assertEquals("MEDICAL_DIRECTOR",decidedAs(third));
 }
 @Test void aPickedLeaderStillNeverApprovesTheirOwnProposal(){
  secondPerson();approvers("ADMINISTRATOR");
  Actor administrator=a(Perm.SETTINGS_MANAGE,Perm.STAFF_MANAGE,Perm.STAFF_READ);
  UUID request=proposed(administrator,mistake(null));
  refused("approver_must_be_independent",()->removal.decide(administrator,k(),request,new RemovalDecision(1,true,null)));
  assertThrows(DataAccessException.class,()->asRuntime(administrator,DECIDE,administrator.id(),request));
 }
 @Test void aNewStaffRecordIsApprovedByThePickedLeadersOnly(){
  UUID s=mistake(null);approvers("MEDICAL_DIRECTOR");
  UUID change=id(staff.requestChange(officer,k(),s,new ChangeRequest(version(s),"ACTIVATE",LocalDate.now(ZoneOffset.UTC).plusDays(3),"Synthetic start of work",null,null)).body());
  refused("permission_denied",()->staff.decideChange(manager,k(),change,new Decision(1,true,null)));
  staff.decideChange(a(Perm.EXPOSURE_TREAT),k(),change,new Decision(1,true,null));
  assertEquals("MEDICAL_DIRECTOR",admin.queryForObject("SELECT decided_as FROM medicuria_hr.staff_changes WHERE id=?",String.class,change));
 }
 @Test void nobodyPicksThemselvesWhoDoesNotApproveNow(){
  FacilitySettings settings=new FacilitySettings(db);
  Actor administrator=a(Perm.SETTINGS_MANAGE,Perm.RULES_MANAGE,Perm.ROSTER_READ);
  refused("own_access_forbidden",()->settings.change(administrator,k(),"staff_change_approvers",new FacilitySettings.Change("DIRECTOR,ADMINISTRATOR",0L,"Synthetic own gain")));
  assertThrows(DataAccessException.class,()->asRuntime(administrator,"INSERT INTO medicuria_hr.facility_settings(cell_id,facility_id,setting_key,value,updated_by) VALUES (?,?,'staff_change_approvers','\"ADMINISTRATOR\"',?)",cell,facility,administrator.id()));
  assertEquals(200,settings.change(administrator,k(),"staff_change_approvers",new FacilitySettings.Change("DIRECTOR",0L,"Synthetic: the director alone")).status());
 }
 @Test void theListHoldsWhatWaitsForThoseWhoMayDecide(){
  secondPerson();
  // The manager's own record first: once the manager has proposed something, that record has recorded work and cannot be proposed.
  UUID own=proposed(officer,mistake(manager.id())),mine=proposed(manager,mistake(null)),other=proposed(officer,mistake(null));
  Map<String,Object> page=removal.proposals(manager,"PROPOSED",0,50);
  assertEquals(3L,((Number)page.get("total")).longValue());
  Map<Object,Object> can=new HashMap<>();
  for(Object x:(List<?>)page.get("items"))can.put(map(x).get("id"),map(x).get("canDecide"));
  assertEquals(Map.of(mine,false,other,true,own,false),can);
  assertEquals(1,((List<?>)removal.proposals(manager,null,1,2).get("items")).size());
  refused("permission_denied",()->removal.proposals(officer,"PROPOSED",0,50));
  refused("invalid_field",()->removal.proposals(manager,"REMOVED",0,50));
 }
 UUID colleague(UUID userRef){UUID s=mistake(userRef);admin.update("UPDATE medicuria_hr.staff SET status='ACTIVE' WHERE id=?",s);return s;}
 /** A record as the service of V1571 wrote it, for the days from..to counted from today. */
 UUID earlier(Actor boss,UUID file,UUID person,int from,int to,String decisions){
  UUID id=UUID.randomUUID();
  asRuntime(boss,"INSERT INTO medicuria_hr.director_stand_ins(id,cell_id,facility_id,staff_id,user_ref,starts_on,ends_on,begins_at,ends_at,decisions,reason,named_by) "+
   "VALUES (?,?,?,?,?,CURRENT_DATE+?,CURRENT_DATE+?,(CURRENT_DATE+?)::timestamp AT TIME ZONE 'UTC',(CURRENT_DATE+?+1)::timestamp AT TIME ZONE 'UTC',?::text[],'Synthetic absence',?)",
   id,cell,facility,file,person,from,to,from,to,decisions,boss.id());
  return id;
 }
 @Test void whoeverTheSignInMarksAsStandInDecidesForTheDirector(){
  secondPerson();
  UUID person=UUID.randomUUID();
  Actor plain=new Actor(person,cell,facility,Set.of(Perm.ROSTER_READ)),leave=new Actor(person,cell,facility,Set.of(Perm.ROSTER_READ,Perm.STAND_IN_LEAVE)),
   named=new Actor(person,cell,facility,Set.of(Perm.ROSTER_READ,Perm.STAND_IN_STAFF_CHANGES));
  UUID first=proposed(officer,mistake(null)),second=proposed(officer,mistake(null)),own=proposed(officer,mistake(person));
  refused("permission_denied",()->removal.decide(leave,k(),first,new RemovalDecision(1,true,null)));
  removal.decide(named,k(),first,new RemovalDecision(1,true,null));assertEquals("STAND_IN",decidedAs(first));
  refused("decider_is_subject",()->removal.decide(named,k(),own,new RemovalDecision(1,true,null)));
  refused("permission_denied",()->removal.decide(plain,k(),second,new RemovalDecision(1,true,null)));
  assertThrows(DataAccessException.class,()->asRuntime(plain,DECIDE,person,second),"the database asks for the mark too");
  // the hospital took the director out of the list: then nobody decides for the director either
  approvers("HR");
  refused("permission_denied",()->removal.decide(named,k(),second,new RemovalDecision(1,true,null)));
  assertEquals(Set.of(),named.leaderJobs(),"standing in is no leader job: it names nobody and opens no setting");
 }
 @Test void anEarlierRecordKeepsWorkingInItsPeriodAndCanBeEnded(){
  secondPerson();
  StandInService standIns=new StandInService(db);
  Actor boss=a(Perm.STAFF_APPROVE,Perm.DEPARTMENT_HEAD_MANAGE,Perm.STAFF_READ),nurse=a(Perm.ROSTER_READ);
  UUID file=colleague(nurse.id());
  UUID first=proposed(officer,mistake(null)),second=proposed(officer,mistake(null)),own=proposed(officer,mistake(nurse.id()));
  earlier(boss,file,nurse.id(),0,2,"{LEAVE}");earlier(boss,file,nurse.id(),5,6,"{STAFF_CHANGES}");
  refused("permission_denied",()->removal.decide(nurse,k(),first,new RemovalDecision(1,true,null)));
  UUID both=earlier(boss,file,nurse.id(),0,2,"{STAFF_CHANGES}");
  removal.decide(nurse,k(),first,new RemovalDecision(1,true,null));assertEquals("STAND_IN",decidedAs(first));
  refused("decider_is_subject",()->removal.decide(nurse,k(),own,new RemovalDecision(1,true,null)));
  refused("permission_denied",()->standIns.end(manager,k(),both,new StandInService.StandInEnd(1)));
  standIns.end(boss,k(),both,new StandInService.StandInEnd(1));
  refused("permission_denied",()->removal.decide(nurse,k(),second,new RemovalDecision(1,true,null)));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_hr.audit_events WHERE aggregate_type='STANDIN' AND action='END' AND aggregate_id=?",Integer.class,both));
 }
 @Test void theDatabaseKeepsAStandInRowAndRefusesOnesOwn(){
  Actor boss=a(Perm.STAFF_APPROVE,Perm.DEPARTMENT_HEAD_MANAGE,Perm.STAFF_READ);
  UUID person=UUID.randomUUID(),self=colleague(boss.id()),file=colleague(person);
  UUID row=earlier(boss,file,person,0,0,"{LEAVE}");
  assertThrows(DataAccessException.class,()->earlier(boss,self,boss.id(),0,0,"{STAFF_CHANGES}"));
  assertThrows(DataAccessException.class,()->earlier(boss,file,person,0,0,"{LEAVE}"),"one person for a decision on a day");
  assertThrows(DataAccessException.class,()->asRuntime(boss,"UPDATE medicuria_hr.director_stand_ins SET ends_on=ends_on+30,version=version+1 WHERE id=?",row));
  assertThrows(DataAccessException.class,()->asRuntime(boss,"DELETE FROM medicuria_hr.director_stand_ins WHERE id=?",row));
 }

 // ---- the database holds the same rules against the runtime role ----

 void asRuntime(Actor who,String sql,Object...args){
  db.scoped(who,()->{db.jdbc.queryForObject("SELECT set_config('medicuria.hr_removed','on',true)",String.class);db.jdbc.update(sql,args);return null;});
 }
 @Test void theDatabaseRefusesARemovalWithRecordedWorkAndOfTheOwnRecord(){
  UUID s=mistake(null),own=mistake(officer.id());
  admin.update("UPDATE medicuria_hr.staff SET status='SUSPENDED' WHERE id=?",s);
  String sql="UPDATE medicuria_hr.staff SET status='REMOVED',removed_at=clock_timestamp(),removed_by=?,removal_reason='Synthetic direct write',version=version+1 WHERE id=?";
  assertThrows(DataAccessException.class,()->asRuntime(officer,sql,officer.id(),s));
  assertThrows(DataAccessException.class,()->asRuntime(officer,sql,officer.id(),own));
  assertThrows(DataAccessException.class,()->asRuntime(officer,sql,manager.id(),mistake(null)),"removed_by is the signed-in person");
  assertEquals("SUSPENDED",status(s));
 }
 @Test void theDatabaseAsksForTheSecondPersonWhenTheSettingIsOn(){
  secondPerson();
  UUID s=mistake(null);
  assertThrows(DataAccessException.class,()->asRuntime(officer,"UPDATE medicuria_hr.staff SET status='REMOVED',removed_at=clock_timestamp(),removed_by=?,removal_reason='Synthetic direct write',version=version+1 WHERE id=?",officer.id(),s));
 }
 @Test void aRemovedRowDoesNotChangeAndIsNeverDeletedByTheRuntime(){
  UUID s=mistake(null);
  removal.remove(officer,k(),s,why(s));
  assertThrows(DataAccessException.class,()->asRuntime(officer,"UPDATE medicuria_hr.staff SET status='ACTIVE',removed_at=NULL,removed_by=NULL,removal_reason=NULL WHERE id=?",s));
  try{asRuntime(officer,"DELETE FROM medicuria_hr.staff WHERE id=?",s);}catch(DataAccessException expected){/* no right to delete */}
  assertEquals("REMOVED",status(s));
 }
}
