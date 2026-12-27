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
 @Test void otherFacilitiesSeeNothingAndReadersCannotRecord(){
  ready();var e=new Env();String set=e.packedSet();
  var other=new Actor(e.p1,e.cell,UUID.randomUUID(),TECH);
  assertEquals("not_found",code(()->e.s.setDetails(other,UUID.fromString(set))));
  assertEquals(0,((List<?>)e.s.listSets(other,null,null).get("items")).size());
  var reader=e.a(e.p2,Set.of("m14:read"));
  assertEquals(1,((List<?>)e.s.listSets(reader,null,null).get("items")).size());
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
 @SuppressWarnings("unused") private static Instant later(){return Instant.now().plus(1,ChronoUnit.DAYS);}
}
