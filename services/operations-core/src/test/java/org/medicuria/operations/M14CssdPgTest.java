package org.medicuria.operations;

import java.time.Instant;
import java.time.LocalDate;
import java.time.temporal.ChronoUnit;
import java.util.*;
import javax.sql.DataSource;
import org.junit.jupiter.api.Assumptions;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.operations.domain.OperationWorkflow.Actor;
import org.medicuria.operations.domain.WorkflowViolation;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/**
 * Theatre sterilisation (V538) on real PostgreSQL with the restricted runtime role and FORCE RLS. Synthetic machines, sets and cases only.
 * Runs when MEDICURIA_OPS_PG_TEST=1, like M14SurgeryPgTest.
 */
final class M14CssdPgTest {
 /** Test fixture: the facility zone an installation would set in medicuria.ops.facility-zone (no zone is written in production Java). */
 static final String TEST_ZONE="Africa/Douala";
 private static final Set<String> TECH=Set.of("m14:read","m14:readiness","m14:configure");
 private final DataSource shared=new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_DB_USER"),System.getenv("MEDICURIA_OPS_TEST_DB_PASSWORD"));
 private JdbcTemplate admin(){return new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_OPS_TEST_ADMIN_JDBC_URL"),
  System.getenv("MEDICURIA_OPS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_OPS_TEST_ADMIN_PASSWORD")));}
 private static void ready(){Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_OPS_PG_TEST")));}
 private static Map<String,Object> cmd(Object...v){Map<String,Object> r=new LinkedHashMap<>();for(int i=0;i<v.length;i+=2)r.put((String)v[i],v[i+1]);r.put("commandId",UUID.randomUUID().toString());return r;}
 private static String code(Runnable r){return assertThrows(WorkflowViolation.class,r::run).getMessage();}

 private final class Env{
  final UUID cell=UUID.randomUUID(),fac=UUID.randomUUID(),p1=UUID.randomUUID(),p2=UUID.randomUUID();
  final JdbcTemplate jdbc=new JdbcTemplate(shared);final JsonMapper json=JsonMapper.builder().build();
  final OperationsStore store=new OperationsStore(jdbc,json,new DataSourceTransactionManager(shared),"medicuria_operations_runtime");
  final M14Service theatre=new M14Service(store,jdbc,json);
  final M14CssdService s=new M14CssdService(store,jdbc,theatre,TEST_ZONE);
  Actor a(UUID who,Set<String> perms){return new Actor(who,cell,fac,perms);}
  Actor A(){return a(p1,TECH);} Actor B(){return a(p2,TECH);}
  String machine(){
   String id=(String)s.addSteriliser(A(),cmd("name","Synthetic autoclave "+UUID.randomUUID(),"maintenanceDue",LocalDate.now().plusMonths(3).toString())).get("sterilizerId");
   s.dailyTest(A(),UUID.fromString(id),cmd("result","PASS"));
   return id;
  }
  /** A set taken from DIRTY to PACKED. */
  String packedSet(){
   String id=(String)s.createSet(A(),cmd("name","Synthetic tray","pieces",12)).get("setId");
   s.advanceSet(A(),UUID.fromString(id),cmd("to","CLEAN","expectedVersion",1,"method","MANUAL","cleanDry",true));
   s.advanceSet(A(),UUID.fromString(id),cmd("to","PACKED","expectedVersion",2,"countOk",true,"piecesCounted",12,"indicatorPlaced",true));
   return id;
  }
  String startedCycle(String machine,String...sets){
   return (String)s.startCycle(A(),cmd("sterilizerId",machine,"programmeCode","PREVAC_134","setIds",List.of(sets))).get("cycleId");
  }
  /** A proposed theatre case through the real booking path, with its procedure configured by two people. */
  UUID book(){
   var all=Set.of("m14:read","m14:configure","m14:configure_approve","m14:book");
   var b=cmd("kind","PROCEDURE","code","PXCSSD","labelEn","Test procedure","labelFr","Acte d'essai","requiresLaterality",false);
   if(count("m14_config_entries","code='PXCSSD' AND status='ACTIVE'")==0){
    theatre.proposeConfig(a(p1,all),b);theatre.decideConfig(a(p2,all),cmd("kind","PROCEDURE","code","PXCSSD","activate",true),true);
   }
   return UUID.fromString((String)theatre.submitBooking(a(p1,all),cmd("patientRef","ext-pt-cssd","procedureCode","PXCSSD","laterality","NOT_APPLICABLE","surgeonId",p2.toString(),"priority","ELECTIVE")).get("caseId"));
  }
  @SuppressWarnings("unchecked") Map<String,Object> set(String id){return (Map<String,Object>)s.setDetails(A(),UUID.fromString(id)).get("set");}
  long count(String table,String where){return admin().queryForObject("SELECT count(*) FROM medicuria_operations."+table+" WHERE cell_id='"+cell+"' AND "+where,Long.class);}
 }

 @Test void aSetGoesFromUseBackToSterileAndASecondPersonReleases(){
  ready();var e=new Env();String m=e.machine(),set=e.packedSet();
  String cycle=e.startedCycle(m,set);
  assertEquals("LOADED",e.set(set).get("state"));
  e.s.recordValues(e.A(),UUID.fromString(cycle),cmd("temperatureC",134.2,"pressureBar",2.1,"holdingMinutes",4,"indicator","PASS"));
  assertEquals("m14_cssd_second_person_required",code(()->e.s.decideCycle(e.A(),UUID.fromString(cycle),cmd("decision","RELEASE"))));
  e.s.decideCycle(e.B(),UUID.fromString(cycle),cmd("decision","RELEASE"));
  var after=e.set(set);
  assertEquals("STERILE",after.get("state"));
  assertEquals(LocalDate.now(java.time.ZoneId.of(System.getenv().getOrDefault("MEDICURIA_OPERATIONS_FACILITY_ZONE","Africa/Douala"))).plusDays(30).toString(),after.get("sterileUntil"),"shipped shelf life setting, hospital day");
  assertEquals(e.count("m14_audit_events","subject LIKE 'cycle:%'"),e.count("m14_outbox o","EXISTS(SELECT 1 FROM medicuria_operations.m14_audit_events a WHERE a.event_id=o.event_id AND a.subject LIKE 'cycle:%')"));
 }
 /** Setting cssd_release_needs_second_person = 0 (V1673): the person who started the cycle may release it, and the audit says so. */
 @Test void onePersonReleasesOnceTheHospitalSaysSo(){
  ready();var e=new Env();String m=e.machine(),set=e.packedSet();String cycle=e.startedCycle(m,set);
  e.s.recordValues(e.A(),UUID.fromString(cycle),cmd("temperatureC",134,"pressureBar",2,"holdingMinutes",4,"indicator","PASS"));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M14','cssd_release_needs_second_person','0'::jsonb,?)",e.A().cell(),e.A().facility(),e.B().actor());
  e.s.decideCycle(e.A(),UUID.fromString(cycle),cmd("decision","RELEASE"));
  assertEquals("STERILE",e.set(set).get("state"));
  assertEquals(1L,e.count("m14_audit_events","action='CSSD_CYCLE_DECIDED_WITHOUT_SECOND_PERSON' AND subject='cycle:"+cycle+"'"));
 }
 @Test void theDatabaseRefusesAReleaseByTheStarterWhateverTheService(){
  ready();var e=new Env();String m=e.machine(),set=e.packedSet();String cycle=e.startedCycle(m,set);
  e.s.recordValues(e.A(),UUID.fromString(cycle),cmd("temperatureC",134,"pressureBar",2,"holdingMinutes",4,"indicator","PASS"));
  var ex=assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m14_cssd_cycles SET state='RELEASED',decided_by=started_by,shelf_life_days=30,version=version+1 WHERE cycle_id=?",UUID.fromString(cycle)));
  assertTrue(String.valueOf(ex.getMessage()).contains("m14_cssd_second_person")||String.valueOf(ex.getMessage()).contains("m14_cssd_cycle_second_person"),ex.getMessage());
 }
 @Test void aFailedIndicatorCannotBeReleasedAndFailureSendsTheLoadBackToCleaning(){
  ready();var e=new Env();String m=e.machine(),set=e.packedSet();String cycle=e.startedCycle(m,set);
  e.s.recordValues(e.A(),UUID.fromString(cycle),cmd("temperatureC",120,"pressureBar",1.2,"holdingMinutes",2,"indicator","FAIL"));
  assertEquals("m14_cssd_indicator_failed",code(()->e.s.decideCycle(e.B(),UUID.fromString(cycle),cmd("decision","RELEASE"))));
  assertEquals("note_required",code(()->e.s.decideCycle(e.B(),UUID.fromString(cycle),cmd("decision","FAIL"))));
  e.s.decideCycle(e.B(),UUID.fromString(cycle),cmd("decision","FAIL","note","Indicator did not change colour"));
  assertEquals("DIRTY",e.set(set).get("state"));
 }
 @Test void aSteriliserWithoutTodaysTestOrOutOfServiceStartsNothing(){
  ready();var e=new Env();
  String m=(String)e.s.addSteriliser(e.A(),cmd("name","Synthetic autoclave untested","maintenanceDue",LocalDate.now().plusMonths(1).toString())).get("sterilizerId");
  String set=e.packedSet();
  assertEquals("m14_cssd_daily_test_missing",code(()->e.startedCycle(m,set)));
  e.s.dailyTest(e.A(),UUID.fromString(m),cmd("result","PASS"));
  e.s.changeService(e.A(),UUID.fromString(m),cmd("inService",false,"note","Door seal leaking"));
  assertEquals("m14_cssd_steriliser_out_of_service",code(()->e.startedCycle(m,set)));
  assertEquals("m14_cssd_programme_not_configured",code(()->e.s.startCycle(e.A(),cmd("sterilizerId",m,"programmeCode","NOT_A_PROGRAMME","setIds",List.of(set)))));
  assertEquals("PACKED",e.set(set).get("state"),"a refused start changes nothing");
 }
 /** Maintenance learns of a steriliser that is taken out of service; nobody is told when it comes back. */
 @Test void maintenanceIsToldOnceThatASteriliserIsOutOfService(){
  ready();var e=new Env();var told=new ArrayList<String>();var technician=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,ARRAY['m23:maintenance'],true,now()-interval '1 hour',now()+interval '1 day',now()+interval '1 day',?,'test')",e.cell,e.fac,technician,UUID.randomUUID());
  org.medicuria.operations.api.SystemMessages messages=(by,module,command,to,title,body,locale)->{told.add(to+"|"+title);return UUID.randomUUID();};
  var cssd=new M14CssdService(e.store,e.jdbc,new M14Service(e.store,e.jdbc,e.json,messages),TEST_ZONE);
  var machine=UUID.fromString(e.machine());
  cssd.changeService(e.A(),machine,cmd("inService",false,"note","Door seal leaking"));
  assertEquals(List.of(technician+"|Steriliser out of service / St\u00e9rilisateur hors service"),told);
  cssd.changeService(e.A(),machine,cmd("inService",true,"note","Seal replaced"));
  assertEquals(1,told.size());
 }
 @Test void aSterileSetIsReservedForOneCaseAndARecallNamesThatCase(){
  ready();var e=new Env();String m=e.machine(),set=e.packedSet();String cycle=e.startedCycle(m,set);
  e.s.recordValues(e.A(),UUID.fromString(cycle),cmd("temperatureC",134,"pressureBar",2,"holdingMinutes",4,"indicator","PASS"));
  e.s.decideCycle(e.B(),UUID.fromString(cycle),cmd("decision","RELEASE"));
  UUID caseA=e.book(),caseB=e.book();
  long v=((Number)e.set(set).get("version")).longValue();
  var body=cmd("setId",set,"expectedVersion",v);
  e.s.reserveSet(e.A(),caseA,body);
  assertEquals(1,e.count("m14_cssd_set_events","action='RESERVED'"));
  e.s.reserveSet(e.A(),caseA,body);
  assertEquals(1,e.count("m14_cssd_set_events","action='RESERVED'"),"a replay of the same command records nothing twice");
  assertEquals("m14_cssd_set_already_reserved",code(()->e.s.reserveSet(e.A(),caseB,cmd("setId",set,"expectedVersion",v+1))));
  assertEquals(1,e.s.caseSets(e.A(),caseA).size());
  @SuppressWarnings("unchecked") var affected=(List<Map<String,Object>>)e.s.recallCycle(e.B(),UUID.fromString(cycle),cmd("reason","Biological indicator positive this week")).get("affectedCases");
  assertEquals(List.of(caseA.toString()),affected.stream().map(x->x.get("caseId")).toList());
  assertEquals("QUARANTINE",e.set(set).get("state"));
  assertEquals(1,e.count("m14_outbox","event_type='m14.cssd_recall_case_affected'"));
 }
 /** V1991: nothing starts and nothing is released after a failed biological test; the sets since the last passing one are listed, the used ones with their operation. */
 @Test @SuppressWarnings("unchecked") void aFailedBiologicalTestStopsTheSteriliserAndListsTheSetsToCheckAgain(){
  ready();var e=new Env();var told=new ArrayList<String>();UUID lead=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.workforce_grants(cell_id,facility_id,actor_id,grant_revision,permissions,active,shift_from,shift_until,valid_until,approved_by,source_ref) "+
   "VALUES(?,?,?,1,ARRAY['m14:configure'],true,now()-interval '1 hour',now()+interval '1 day',now()+interval '1 day',?,'test')",e.cell,e.fac,lead,UUID.randomUUID());
  org.medicuria.operations.api.SystemMessages messages=(by,module,command,to,title,body,locale)->{if(lead.equals(to))told.add(body);return UUID.randomUUID();};
  var s=new M14CssdService(e.store,e.jdbc,new M14Service(e.store,e.jdbc,e.json,messages),TEST_ZONE);
  String m=e.machine(),before=e.packedSet(),used=e.packedSet(),shelf=e.packedSet(),waiting=e.packedSet(),next=e.packedSet();
  String old=released(e,m,before);
  s.biologicalTest(e.A(),cmd("sterilizerId",m,"result","PASS"));
  String load=released(e,m,used,shelf);
  UUID caseId=e.book();
  e.s.reserveSet(e.A(),caseId,cmd("setId",used,"expectedVersion",((Number)e.set(used).get("version")).longValue()));
  admin().execute("DO $$ BEGIN SET LOCAL session_replication_role=replica; UPDATE medicuria_operations.m14_cases SET state='IN_PROCEDURE',room_code='R1',scheduled_start=now()-interval '1 hour',scheduled_end=now()+interval '1 hour' WHERE case_id='"+caseId+"'; END $$");
  String open=e.startedCycle(m,waiting);
  e.s.recordValues(e.A(),UUID.fromString(open),cmd("temperatureC",134,"pressureBar",2,"holdingMinutes",4,"indicator","PASS"));
  assertEquals(List.of(),s.listSterilisers(e.A()).get("toCheckAgain"));

  assertEquals(2,s.biologicalTest(e.A(),cmd("sterilizerId",m,"result","FAIL")).get("setsToCheck"));
  assertEquals(1,told.size());
  assertTrue(told.getFirst().contains(String.valueOf(e.set(used).get("code")))&&!told.getFirst().contains(String.valueOf(e.set(shelf).get("code"))),told.getFirst());
  assertFalse(told.getFirst().contains("ext-pt-cssd"),"no patient in the message");
  var page=s.listSterilisers(e.A());
  assertEquals(true,page.get("failedBiologicalTestStops"));
  assertEquals("FAIL",((List<Map<String,Object>>)page.get("items")).getFirst().get("lastBiologicalTest"));
  var check=(List<Map<String,Object>>)page.get("toCheckAgain");
  assertEquals(Set.of(used,shelf),new HashSet<>(check.stream().map(x->x.get("setId")).toList()),"not the load before the last passing test, nor the one not released");
  for(var x:check){
   var operations=(List<Map<String,Object>>)x.get("operations");
   if(used.equals(x.get("setId"))){assertEquals(caseId.toString(),operations.getFirst().get("caseId"));assertEquals(true,operations.getFirst().get("used"));}
   else assertEquals(List.of(),operations);
  }
  assertEquals(true,e.set(shelf).get("checkAgain"));assertEquals(false,e.set(before).get("checkAgain"));

  assertEquals("m14_cssd_biological_test_failed",code(()->e.s.decideCycle(e.B(),UUID.fromString(open),cmd("decision","RELEASE"))));
  // PostgreSQL refuses the same, whatever the service asks: a release by the second person, and a new cycle.
  String cycles="medicuria_operations.m14_cssd_cycles";
  var release=assertThrows(Exception.class,()->admin().execute("DO $$ BEGIN PERFORM set_config('medicuria.m14_actor','"+e.p2+"',true); UPDATE "+cycles+" SET state='RELEASED',decided_by='"+e.p2+
   "',decided_at=now(),shelf_life_days=30,version=version+1 WHERE cycle_id='"+open+"'; END $$"));
  assertTrue(String.valueOf(release.getMessage()).contains("m14_cssd_cycle_biological_test"),release.getMessage());
  var start=assertThrows(Exception.class,()->admin().update("INSERT INTO "+cycles+"(cell_id,facility_id,cycle_id,code,sterilizer_id,programme_code,started_by,biological_stop) VALUES(?,?,?,'C-DIRECT',?,'PREVAC_134',?,false)",
   e.cell,e.fac,UUID.randomUUID(),UUID.fromString(m),e.p1));
  assertTrue(String.valueOf(start.getMessage()).contains("m14_cssd_cycle_biological_test"),start.getMessage());
  assertEquals("m14_cssd_biological_test_failed",code(()->e.startedCycle(m,next)));
  assertEquals("PACKED",e.set(next).get("state"));

  // A passing test frees the steriliser; the sets stay listed until their load is recalled.
  s.biologicalTest(e.A(),cmd("sterilizerId",m,"result","PASS"));
  e.s.decideCycle(e.B(),UUID.fromString(open),cmd("decision","RELEASE"));
  assertEquals("STERILE",e.set(waiting).get("state"));
  assertEquals(2,((List<?>)s.listSterilisers(e.A()).get("toCheckAgain")).stream().filter(x->load.equals(((Map<?,?>)x).get("cycleId"))).count());
  e.s.recallCycle(e.B(),UUID.fromString(load),cmd("reason","Biological test failed after this load"));
  assertTrue(((List<?>)s.listSterilisers(e.A()).get("toCheckAgain")).stream().noneMatch(x->load.equals(((Map<?,?>)x).get("cycleId"))));
  assertEquals("RELEASED",admin().queryForObject("SELECT state FROM "+cycles+" WHERE cycle_id=?",String.class,UUID.fromString(old)));
 }
 @Test void aFailedLoadCanAlwaysBeRefusedAndAHospitalMayChooseOnlyToBeWarned(){
  ready();var e=new Env();String m=e.machine(),set=e.packedSet(),next=e.packedSet();String cycle=e.startedCycle(m,set);
  e.s.recordValues(e.A(),UUID.fromString(cycle),cmd("temperatureC",134,"pressureBar",2,"holdingMinutes",4,"indicator","PASS"));
  e.s.biologicalTest(e.A(),cmd("sterilizerId",m,"result","FAIL"));
  e.s.decideCycle(e.B(),UUID.fromString(cycle),cmd("decision","FAIL","note","Biological test of the machine failed"));
  assertEquals("DIRTY",e.set(set).get("state"));
  admin().update("INSERT INTO medicuria_operations.facility_settings(cell_id,facility_id,module_id,setting_key,value,updated_by) VALUES(?,?,'M14','cssd_failed_biological_test_stops_steriliser','0'::jsonb,?)",e.cell,e.fac,e.p2);
  String warned=released(e,m,next);
  assertEquals(1L,e.count("m14_cssd_cycles","cycle_id='"+warned+"' AND biological_failed AND NOT biological_stop"),"the stamp says the test had failed and the hospital only warns");
 }
 /** V1991: such a set goes to no case while the setting is on; the theatre lead alone issues it in an emergency, with a reason that stays on the case. */
 @Test void aSetToCheckAgainIsNeitherReservedNorIssuedExceptInAnEmergencyWithAReason(){
  ready();var e=new Env();String m=e.machine(),set=e.packedSet(),shelf=e.packedSet();String load=released(e,m,set,shelf);UUID caseId=e.book();
  e.s.biologicalTest(e.A(),cmd("sterilizerId",m,"result","FAIL"));
  admin().execute("DO $$ BEGIN SET LOCAL session_replication_role=replica; UPDATE medicuria_operations.m14_cases SET state='BOOKED',room_code='R1',scheduled_start=now(),scheduled_end=now()+interval '1 hour' WHERE case_id='"+caseId+"'; END $$");
  long v=((Number)e.set(set).get("version")).longValue();String why="Bleeding patient, no other set is sterile";
  assertEquals("m14_cssd_set_to_check_again",code(()->e.s.reserveSet(e.A(),caseId,cmd("setId",set,"expectedVersion",v))));
  assertEquals("m14_cssd_set_to_check_again",code(()->e.s.advanceSet(e.A(),UUID.fromString(set),cmd("to","ISSUED","caseId",caseId.toString(),"expectedVersion",v))));
  var nurse=e.a(e.p2,Set.of("m14:read","m14:readiness"));
  assertThrows(WorkflowViolation.class,()->e.s.advanceSet(nurse,UUID.fromString(set),cmd("to","ISSUED","caseId",caseId.toString(),"expectedVersion",v,"emergencyReason",why)));
  assertThrows(WorkflowViolation.class,()->e.s.advanceSet(e.A(),UUID.fromString(set),cmd("to","ISSUED","caseId",caseId.toString(),"expectedVersion",v,"emergencyReason","short")));
  // PostgreSQL refuses the same without a reason in the name of the signed-in person.
  for(String change:List.of("reserved_case_id='"+caseId+"'","state='ISSUED'","state='ISSUED',emergency_reason='"+why+"',emergency_by='"+e.p1+"'")){
   var refused=assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m14_cssd_sets SET "+change+",version=version+1 WHERE set_id=?",UUID.fromString(set)));
   assertTrue(String.valueOf(refused.getMessage()).contains("m14_cssd_set_to_check_again"),refused.getMessage());
  }
  assertEquals("STERILE",e.set(set).get("state"));
  var lead=e.a(e.p2,Set.of("m14:read","m14:configure"));
  var body=cmd("to","ISSUED","caseId",caseId.toString(),"expectedVersion",v,"emergencyReason",why);
  e.s.advanceSet(lead,UUID.fromString(set),body);e.s.advanceSet(lead,UUID.fromString(set),body);
  var shown=e.s.caseSets(e.A(),caseId).getFirst();
  assertEquals(why,shown.get("emergencyReason"));assertEquals(e.p2.toString(),shown.get("emergencyBy"));assertEquals(true,shown.get("checkAgain"));
  assertEquals(1L,e.count("m14_audit_events","action='CSSD_SET_ISSUED_IN_EMERGENCY' AND subject='set:"+set+"'"));
  // Recalled, cleaned and sterilised again: an ordinary set, and the reason stays with the case it was for.
  e.s.biologicalTest(e.A(),cmd("sterilizerId",m,"result","PASS"));
  e.s.recallCycle(e.B(),UUID.fromString(load),cmd("reason","Biological test failed after this load"));
  e.s.advanceSet(e.A(),UUID.fromString(shelf),cmd("to","DIRTY","expectedVersion",((Number)e.set(shelf).get("version")).longValue()));
  e.s.advanceSet(e.A(),UUID.fromString(shelf),cmd("to","CLEAN","expectedVersion",((Number)e.set(shelf).get("version")).longValue(),"method","MANUAL","cleanDry",true));
  e.s.advanceSet(e.A(),UUID.fromString(shelf),cmd("to","PACKED","expectedVersion",((Number)e.set(shelf).get("version")).longValue(),"countOk",true,"piecesCounted",12,"indicatorPlaced",true));
  released(e,m,shelf);
  e.s.reserveSet(e.A(),caseId,cmd("setId",shelf,"expectedVersion",((Number)e.set(shelf).get("version")).longValue()));
  assertEquals(1L,e.count("m14_cssd_set_events","emergency_reason='"+why+"'"));
 }
 private String released(Env e,String machine,String...sets){
  String cycle=e.startedCycle(machine,sets);
  e.s.recordValues(e.A(),UUID.fromString(cycle),cmd("temperatureC",134,"pressureBar",2,"holdingMinutes",4,"indicator","PASS"));
  e.s.decideCycle(e.B(),UUID.fromString(cycle),cmd("decision","RELEASE"));
  return cycle;
 }
 @Test void otherFacilitiesSeeNothingAndReadersCannotRecord(){
  ready();var e=new Env();String set=e.packedSet();
  var other=new Actor(e.p1,e.cell,UUID.randomUUID(),TECH);
  assertEquals("not_found",code(()->e.s.setDetails(other,UUID.fromString(set))));
  assertEquals(0,((List<?>)e.s.listSets(other,null,null).get("items")).size());
  var reader=e.a(e.p2,Set.of("m14:read"));
  assertEquals(1,((List<?>)e.s.listSets(reader,null,null).get("items")).size());
  // The second page goes on after the first, so a set past the first page is never missing from a choice.
  String next=e.packedSet();
  assertEquals(1,((List<?>)e.s.listSets(reader,"PACKED",1,0).get("items")).size());
  assertEquals(next,((Map<?,?>)((List<?>)e.s.listSets(reader,"PACKED",1,1).get("items")).getFirst()).get("setId"));
  assertEquals("invalid_offset",code(()->e.s.listSets(reader,null,1,-1)));
  assertThrows(WorkflowViolation.class,()->e.s.createSet(reader,cmd("name","x","pieces",1)));
  assertThrows(WorkflowViolation.class,()->e.s.addSteriliser(e.a(e.p2,Set.of("m14:read","m14:readiness")),cmd("name","x","maintenanceDue",LocalDate.now().toString())));
  assertThrows(Exception.class,()->admin().update("DELETE FROM medicuria_operations.m14_cssd_set_events WHERE set_id=?",UUID.fromString(set)));
 }
 @Test @SuppressWarnings("unchecked") void caseIncidentsAreAppendOnlyAndOutboxedAndImplantsWaitForTheOperation(){
  ready();var e=new Env();UUID caseId=e.book();
  var records=new M14CaseRecordsService(e.store,e.jdbc,e.theatre);
  var nurse=e.a(e.p1,Set.of("m14:read","m14:intraop"));
  var body=cmd("kind","WRONG_COUNT","narrative","Swab count short by one; found in the bin and recounted");
  records.reportIncident(nurse,caseId,body);
  records.reportIncident(nurse,caseId,body);
  assertEquals(1,e.count("m14_case_incidents","true"),"a replay records nothing twice");
  assertEquals(1,e.count("m14_outbox","event_type='m14.case_incident_reported'"));
  assertEquals("m14_incident_kind_not_configured",code(()->records.reportIncident(nurse,caseId,cmd("kind","NOT_A_KIND","narrative","synthetic"))));
  assertEquals(1,((List<?>)records.caseIncidents(nurse,caseId).get("items")).size());
  assertEquals(1,((List<?>)records.incidentRegister(nurse,null).get("items")).size());
  assertEquals(0,((List<?>)records.incidentRegister(nurse,null,1).get("items")).size());
  assertEquals(1,((List<?>)records.incidentRegister(nurse,null,0).get("items")).size());
  assertThrows(WorkflowViolation.class,()->records.reportIncident(e.a(e.p2,Set.of("m14:read")),caseId,cmd("kind","OTHER","narrative","synthetic")));
  assertThrows(Exception.class,()->admin().update("UPDATE medicuria_operations.m14_case_incidents SET narrative='changed' WHERE case_id=?",caseId));
  assertEquals("m14_implant_wrong_case_state",code(()->records.recordImplant(nurse,caseId,cmd("description","Synthetic plate","lotOrSerial","LOT-1"))));
  var other=new Actor(e.p1,e.cell,UUID.randomUUID(),Set.of("m14:read","m14:intraop"));
  assertEquals("not_found",code(()->records.caseIncidents(other,caseId)));
 }
 /** V1830: the link is chosen by a person, shows what maintenance holds now, and changes nothing about the machine. */
 @Test @SuppressWarnings("unchecked") void aMaintenanceHoldShowsOnTheLinkedSteriliserAndRefusesNothing(){
  ready();var e=new Env();String m=e.machine(),second=e.machine();UUID machine=UUID.fromString(m),asset=UUID.randomUUID();
  admin().update("INSERT INTO medicuria_operations.items(id,cell_id,facility_id,module_id,record_type,status,version,created_by,last_actor,fields) VALUES(?,?,?,'M23','ASSET','ACTIVE',1,?,?,?::jsonb)",
   asset,e.cell,e.fac,e.p1,e.p1,"{\"title\":\"Synthetic autoclave record\"}");
  java.util.function.Function<String,Map<String,Object>> row=id->((List<Map<String,Object>>)e.s.listSterilisers(e.A()).get("items")).stream().filter(x->id.equals(x.get("sterilizerId"))).findFirst().orElseThrow();
  assertNull(row.apply(m).get("assetRef"));assertEquals(false,row.apply(m).get("heldByMaintenance"));
  assertEquals(asset.toString(),((List<Map<String,Object>>)e.s.equipmentRecords(e.A()).get("items")).getFirst().get("assetRef"));
  var link=cmd("assetRef",asset.toString());
  assertEquals(e.s.linkAsset(e.A(),machine,link).get("version"),((Number)e.s.linkAsset(e.A(),machine,link).get("version")).longValue(),"a replay changes nothing");
  assertEquals("asset_already_linked",code(()->e.s.linkAsset(e.A(),UUID.fromString(second),cmd("assetRef",asset.toString()))));
  assertEquals("invalid_asset_ref",code(()->e.s.linkAsset(e.A(),machine,cmd("assetRef",UUID.randomUUID().toString()))));
  assertThrows(WorkflowViolation.class,()->e.s.linkAsset(e.a(e.p2,Set.of("m14:read")),machine,cmd("assetRef",null)));
  assertThrows(WorkflowViolation.class,()->e.s.equipmentRecords(e.a(e.p2,Set.of("m14:read"))));
  // Two holds: one released leaves the machine held; both released ends it.
  var holds=List.of(UUID.randomUUID(),UUID.randomUUID());
  for(int i=0;i<2;i++)admin().update("INSERT INTO medicuria_operations.pm_safety_holds(hold_id,cell_id,facility_id,asset_ref,kind,reason_code,notice_ref,placed_by) VALUES(?,?,?,?,?,'SUSPECTED_FAULT',?,?)",
   holds.get(i),e.cell,e.fac,asset,i==0?"SAFETY_RECALL":"OUT_OF_SERVICE_HOLD","N-"+i,e.p1);
  assertEquals("SAFETY_RECALL",row.apply(m).get("heldKind"));
  assertEquals("IN_SERVICE",row.apply(m).get("state"),"the hold shows; the state of the machine is its own");
  assertEquals(false,row.apply(second).get("heldByMaintenance"));
  assertNotNull(e.startedCycle(m,e.packedSet()));
  for(int i=0;i<2;i++){
   admin().update("UPDATE medicuria_operations.pm_safety_holds SET released_by=?,released_at=clock_timestamp(),release_ref='R-1' WHERE hold_id=?",e.p2,holds.get(i));
   assertEquals(i==0,row.apply(m).get("heldByMaintenance"));
  }
  e.s.linkAsset(e.A(),machine,cmd("assetRef",null));
  assertNull(row.apply(m).get("assetRef"));
  var other=new Actor(e.p1,e.cell,UUID.randomUUID(),TECH);
  assertEquals(0,((List<?>)e.s.equipmentRecords(other).get("items")).size());
 }
 @SuppressWarnings("unused") private static Instant later(){return Instant.now().plus(1,ChronoUnit.DAYS);}
}
