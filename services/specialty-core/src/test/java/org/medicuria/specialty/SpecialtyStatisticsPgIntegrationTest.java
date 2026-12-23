package org.medicuria.specialty;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.specialty.SpecialtyApplication.*;
import static org.medicuria.specialty.SpecialtyStore.*;

/**
 * Hospital statistician, area specialty: aggregates over the real episode lifecycle on disposable PostgreSQL as the restricted runtime role
 * with forced row-level security. Synthetic data only; the packages, pathway and reasons configured here approve nothing.
 */
class SpecialtyStatisticsPgIntegrationTest{
 static final UUID CELL=UUID.fromString("17400000-0000-4000-8000-000000000001");
 static final UUID FAC=UUID.fromString("17400000-0000-4000-8000-000000000002");
 static final UUID FAC_OTHER=UUID.fromString("17400000-0000-4000-8000-000000000003");
 static final UUID PATIENT=UUID.fromString("17400000-0000-4000-8000-000000000004");
 static final UUID MAKER=UUID.fromString("17400000-0000-4000-8000-000000000010");
 static final UUID CHECKER=UUID.fromString("17400000-0000-4000-8000-000000000011");
 static final UUID CLIN=UUID.fromString("17400000-0000-4000-8000-000000000012");
 static final UUID NURSE=UUID.fromString("17400000-0000-4000-8000-000000000013");
 static final UUID STATISTICIAN=UUID.fromString("17400000-0000-4000-8000-000000000014");
 JdbcTemplate admin,runtimeJdbc;SpecialtyStore store;SpecialtyStatistics statistics;
 static UUID key(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static UUID id(Reply r){return UUID.fromString((String)((Map<String,Object>)r.body()).get("id"));}
 static Actor actor(UUID id,String...p){return new Actor(id,CELL,FAC,Set.of(p));}
 DriverManagerDataSource ds(String u,String p){return new DriverManagerDataSource(System.getenv("MEDICURIA_M17_TEST_JDBC_URL"),u,p);}
 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_M17_PG_TEST")));
  var adminDb=ds(System.getenv("MEDICURIA_M17_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M17_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(adminDb);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_specialty_runtime') "+
   "THEN CREATE ROLE medicuria_specialty_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm17-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_specialty CASCADE");
  try(Connection c=adminDb.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){
   for(Path f:files.filter(p->p.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(f));
  }
  var rt=ds("medicuria_specialty_runtime","m17-ci-only");
  var jdbc=new JdbcTemplate(rt);
  store=new SpecialtyStore(jdbc,JsonMapper.builder().build(),new DataSourceTransactionManager(rt),(actor,patient)->true,"medicuria_specialty_runtime");
  statistics=new SpecialtyStatistics(store,jdbc,Clock.systemUTC());
  runtimeJdbc=jdbc;
 }
 UUID configure(String pkg){
  var mk=actor(MAKER,"m17:configure");var ck=actor(CHECKER,"m17:approve_config");
  UUID act=id(store.proposeActivation(mk,key(),new ActivationRequest(pkg,"PROTOCOL-REF-SYNTHETIC")));
  store.actOnActivation(ck,key(),act,"approve",new Action(1));
  UUID path=id(store.proposePathway(mk,key(),new PathwayRequest(pkg,"SYNTH_PATH",1,"Synthetic pathway","Parcours synthétique","PROTOCOL-REF-SYNTHETIC")));
  store.actOnPathway(ck,key(),path,"approve",new Action(1));
  return path;
 }
 UUID enrol(UUID path,String pkg,LocalDate start){
  return id(store.enrol(actor(NURSE,"m17:enrol"),key(),new EnrolRequest(PATIENT,pkg,path,null,CLIN,"synthetic team note",start)));
 }
 /** REGISTERED to TREATMENT_FOLLOWUP: the episode is then at version 3. */
 void treat(UUID episode){
  var clin=actor(CLIN,"m17:assess","m17:advance");
  store.assess(clin,key(),episode,new AssessRequest("INITIAL_ASSESSMENT",Map.of("freeText","synthetic clinician note"),null));
  store.startTreatment(clin,key(),episode,new Action(2));
 }
 Map<String,Object> read(Actor a){
  LocalDate today=LocalDate.now(ZoneOffset.UTC);
  return statistics.area(a,"specialty",today.minusDays(7).toString(),today.plusDays(1).toString(),"UTC");
 }
 @SuppressWarnings("unchecked") static List<Map<String,Object>> list(Map<String,Object> body,String key){return (List<Map<String,Object>>)body.get(key);}
 static Map<String,Object> row(Map<String,Object> body,String indicator,Map<String,String> breakdown){
  var found=list(body,"rows").stream().filter(r->indicator.equals(r.get("indicator"))&&breakdown.equals(r.get("breakdown"))).toList();
  assertEquals(1,found.size(),indicator+" "+breakdown);
  return found.get(0);
 }
 static String value(Map<String,Object> body,String indicator,Map<String,String> breakdown){
  var found=row(body,indicator,breakdown);
  assertEquals("OBSERVED",found.get("status"));
  return (String)found.get("value");
 }
 static long quality(Map<String,Object> body,String key){return ((Number)list(body,"quality").stream().filter(q->key.equals(q.get("key"))).findFirst().orElseThrow().get("count")).longValue();}

 @Test void anEmptyFacilityReportsRealZerosForEveryIndicator(){
  var body=read(actor(STATISTICIAN,SpecialtyStatistics.PERMISSION));
  for(var indicator:list(body,"indicators"))if(!"PERCENT".equals(indicator.get("unit")))assertEquals("0",value(body,(String)indicator.get("key"),Map.of()));
  var attendance=row(body,"specialty.followup_attendance_rate",Map.of());
  assertEquals("UNDEFINED",attendance.get("status"),"no resolved follow-up: the rate is undefined, not zero");
  assertNull(attendance.get("value"));assertEquals("0",attendance.get("numerator"));assertEquals("0",attendance.get("denominator"));
  assertEquals(14,list(body,"rows").size(),"no breakdown row without an observed value");
  assertEquals("NEEDS_HOSPITAL_DEFINITION",list(body,"notCaptured").get(2).get("reason"),"which purpose codes are antenatal contacts is the hospital's to define");
  assertEquals(List.of("specialty.delivery_mode","specialty.birth_outcomes","specialty.antenatal_contact_number"),list(body,"notCaptured").stream().map(x->x.get("key")).toList());
 }
 @Test void episodesAndFollowUpsAreCountedByPackageStateAndClosureReason(){
  UUID obgyn=configure("OBGYN"),paediatrics=configure("PEDIATRICS_NEONATOLOGY");
  for(String code:List.of("COMPLETED_PATHWAY","ENTERED_IN_ERROR"))store.addClosureReason(actor(MAKER,"m17:configure"),key(),new ReasonRequest(code,"Reason","Motif"));
  LocalDate today=LocalDate.now(ZoneOffset.UTC);
  var clin=actor(CLIN,"m17:followup","m17:close","m17:cancel");
  UUID closed=enrol(obgyn,"OBGYN",today.minusDays(3));treat(closed);
  UUID done=id(store.scheduleFollowup(clin,key(),closed,new FollowupRequest(today.minusDays(2),"REVIEW")));
  store.resolveFollowup(clin,key(),done,new ResolveRequest("COMPLETED"));
  store.close(clin,key(),closed,new CloseRequest(3,"COMPLETED_PATHWAY",UUID.randomUUID(),Map.of("note","synthetic outcome note")));
  enrol(obgyn,"OBGYN",today.minusDays(3));
  UUID treated=enrol(paediatrics,"PEDIATRICS_NEONATOLOGY",today.minusDays(3));treat(treated);
  UUID pending=id(store.scheduleFollowup(clin,key(),treated,new FollowupRequest(today.minusDays(2),"REVIEW")));
  UUID cancelled=enrol(paediatrics,"PEDIATRICS_NEONATOLOGY",today.minusDays(3));
  store.cancel(clin,key(),cancelled,new CancelRequest(1,"ENTERED_IN_ERROR"));

  var body=read(actor(STATISTICIAN,SpecialtyStatistics.PERMISSION));
  assertEquals("4",value(body,"specialty.episodes_started",Map.of()));
  assertEquals("2",value(body,"specialty.episodes_started",Map.of("service","OBGYN")));
  assertEquals("2",value(body,"specialty.episodes_started",Map.of("service","PEDIATRICS_NEONATOLOGY")));
  for(String status:List.of("CLOSED","REGISTERED","TREATMENT_FOLLOWUP","CANCELLED"))assertEquals("1",value(body,"specialty.episodes_started",Map.of("status",status)),status);
  assertEquals("1",value(body,"specialty.episodes_closed",Map.of()));
  assertEquals("1",value(body,"specialty.episodes_closed",Map.of("service","OBGYN")));
  assertEquals("1",value(body,"specialty.episodes_closed",Map.of("category","COMPLETED_PATHWAY")));
  assertEquals("1",value(body,"specialty.episodes_cancelled",Map.of()));
  assertEquals("1",value(body,"specialty.episodes_cancelled",Map.of("category","ENTERED_IN_ERROR")));
  assertEquals("2",value(body,"specialty.episodes_open",Map.of()));
  assertEquals("1",value(body,"specialty.episodes_open",Map.of("status","REGISTERED")));
  assertEquals("1",value(body,"specialty.episodes_open",Map.of("service","OBGYN")));
  assertEquals("2",value(body,"specialty.followups_scheduled",Map.of()));
  assertEquals("1",value(body,"specialty.followups_scheduled",Map.of("service","PEDIATRICS_NEONATOLOGY")));
  assertEquals("1",value(body,"specialty.followups_completed",Map.of()));
  assertEquals("0",value(body,"specialty.followups_missed",Map.of()));
  assertEquals("1",value(body,"specialty.people_enrolled",Map.of()),"four episodes of one patient; the cancelled one is not an enrolment and the person counts once");
  assertEquals("1",value(body,"specialty.people_enrolled",Map.of("service","OBGYN")));
  assertEquals("1",value(body,"specialty.people_enrolled",Map.of("service","PEDIATRICS_NEONATOLOGY")),"once in each specialty: the specialty rows do not add up to the total");
  assertEquals("2",value(body,"specialty.episodes_assessed",Map.of()),"the closed episode keeps its assessment time");
  assertEquals("1",value(body,"specialty.episodes_assessed",Map.of("service","OBGYN")));
  assertEquals("2",value(body,"specialty.treatment_started",Map.of()));
  assertEquals("1",value(body,"specialty.treatment_started",Map.of("service","PEDIATRICS_NEONATOLOGY")));
  assertEquals("2",value(body,"specialty.assessments_recorded",Map.of()));
  assertEquals("2",value(body,"specialty.assessments_recorded",Map.of("category","INITIAL_ASSESSMENT")));
  assertEquals("1",value(body,"specialty.assessments_recorded",Map.of("service","OBGYN")));
  assertEquals("1",value(body,"specialty.episodes_closed_with_transfer",Map.of()));
  assertEquals("1",value(body,"specialty.episodes_closed_with_transfer",Map.of("service","OBGYN")));
  var attendance=row(body,"specialty.followup_attendance_rate",Map.of());
  assertEquals("100.0",attendance.get("value"));assertEquals("1",attendance.get("numerator"));assertEquals("1",attendance.get("denominator"));
  assertEquals("100.0",value(body,"specialty.followup_attendance_rate",Map.of("service","OBGYN")));
  store.resolveFollowup(clin,key(),pending,new ResolveRequest("MISSED"));
  var after=read(actor(STATISTICIAN,SpecialtyStatistics.PERMISSION));
  assertEquals("50.0",value(after,"specialty.followup_attendance_rate",Map.of()),"one completed, one missed");
  assertEquals("0.0",value(after,"specialty.followup_attendance_rate",Map.of("service","PEDIATRICS_NEONATOLOGY")));
  assertEquals("1",value(after,"specialty.followups_missed",Map.of()));
  assertEquals(1L,quality(body,"specialty.followups_past_due_unresolved"));
  assertEquals(0L,quality(body,"specialty.registered_over_30_days_not_assessed"));

  String text=JsonMapper.builder().build().writeValueAsString(body);
  for(UUID secret:List.of(closed,treated,cancelled,PATIENT,CLIN,NURSE,obgyn))assertFalse(text.contains(secret.toString()),"no identifier in the aggregates");
  for(String word:List.of("synthetic team note","synthetic clinician note","synthetic outcome note"))assertFalse(text.contains(word),"no free text in the aggregates");
 }
 @Test void completedFollowUpsAreRankedWithinTheirEpisodeAndPurpose(){
  UUID obgyn=configure("OBGYN");
  LocalDate today=LocalDate.now(ZoneOffset.UTC);
  var clin=actor(CLIN,"m17:followup");
  UUID episode=enrol(obgyn,"OBGYN",today.minusDays(3));treat(episode);
  for(int i=0;i<3;i++){
   UUID contact=id(store.scheduleFollowup(clin,key(),episode,new FollowupRequest(today.minusDays(2),"SYNTH_CONTACT")));
   store.resolveFollowup(clin,key(),contact,new ResolveRequest("COMPLETED"));
  }
  UUID review=id(store.scheduleFollowup(clin,key(),episode,new FollowupRequest(today.minusDays(2),"REVIEW")));
  store.resolveFollowup(clin,key(),review,new ResolveRequest("COMPLETED"));
  UUID missed=id(store.scheduleFollowup(clin,key(),episode,new FollowupRequest(today.minusDays(1),"SYNTH_CONTACT")));
  store.resolveFollowup(clin,key(),missed,new ResolveRequest("MISSED"));
  id(store.scheduleFollowup(clin,key(),episode,new FollowupRequest(today.plusDays(7),"SYNTH_CONTACT")));

  var body=read(actor(STATISTICIAN,SpecialtyStatistics.PERMISSION));
  assertEquals("4",value(body,"specialty.followups_completed_by_rank",Map.of()),"a missed or still scheduled follow-up has no rank");
  assertEquals("4",value(body,"specialty.followups_completed_by_rank",Map.of("service","OBGYN")));
  assertEquals("3",value(body,"specialty.followups_completed_by_rank",Map.of("code","SYNTH_CONTACT")));
  assertEquals("1",value(body,"specialty.followups_completed_by_rank",Map.of("code","REVIEW")));
  for(String rank:List.of("1","2","3"))assertEquals("1",value(body,"specialty.followups_completed_by_rank",Map.of("code","SYNTH_CONTACT","rank",rank)),rank);
  assertEquals("1",value(body,"specialty.followups_completed_by_rank",Map.of("code","REVIEW","rank","1")),"each purpose is ranked on its own");
  assertTrue(list(body,"rows").stream().noneMatch(r->Map.of("code","SYNTH_CONTACT","rank","4").equals(r.get("breakdown"))));
  assertEquals("0",value(read(new Actor(STATISTICIAN,CELL,FAC_OTHER,Set.of(SpecialtyStatistics.PERMISSION))),"specialty.followups_completed_by_rank",Map.of()));
 }
 @Test void theReadNeedsItsOwnPermissionAndSeesOnlyTheCallersFacility(){
  UUID path=configure("OBGYN");enrol(path,"OBGYN",LocalDate.now(ZoneOffset.UTC));
  var statistician=actor(STATISTICIAN,SpecialtyStatistics.PERMISSION);
  assertEquals("permission_denied",assertThrows(Problem.class,()->read(actor(STATISTICIAN,"m17:read"))).code,"m17:read does not open the aggregates");
  assertEquals("permission_denied",assertThrows(Problem.class,()->statistics.areas(actor(STATISTICIAN,"m17:read"))).code);
  assertEquals("permission_denied",assertThrows(Problem.class,()->store.worklist(statistician,25,null,null,null)).code,"the aggregate permission opens no episode");
  assertEquals(Map.of("areas",List.of("specialty")),statistics.areas(statistician));
  assertEquals("1",value(read(statistician),"specialty.episodes_started",Map.of()));
  var elsewhere=read(new Actor(STATISTICIAN,CELL,FAC_OTHER,Set.of(SpecialtyStatistics.PERMISSION)));
  assertEquals("0",value(elsewhere,"specialty.episodes_started",Map.of()));assertEquals("0",value(elsewhere,"specialty.episodes_open",Map.of()));
 }

 // ------------------------------------------------------------------ the hospital's antenatal contact purposes (V107)
 static SpecialtyStatisticsSettings.Change change(Object value,long version){
  return new SpecialtyStatisticsSettings.Change(value,version,"Synthetic board decision",UUID.randomUUID());
 }
 static String problem(Runnable r){return assertThrows(Problem.class,r::run).code;}
 @Test void antenatalContactsAreNumberedOnceTheHospitalListsWhichPurposesTheyAre(){
  UUID obgyn=configure("OBGYN");
  LocalDate today=LocalDate.now(ZoneOffset.UTC);
  var clin=actor(CLIN,"m17:followup");
  UUID episode=enrol(obgyn,"OBGYN",today.minusDays(3));treat(episode);
  for(String purpose:List.of("SYNTH_CONTACT","SYNTH_VISIT","REVIEW","SYNTH_CONTACT")){
   UUID f=id(store.scheduleFollowup(clin,key(),episode,new FollowupRequest(today.minusDays(2),purpose)));
   store.resolveFollowup(clin,key(),f,new ResolveRequest("COMPLETED"));
  }
  UUID missed=id(store.scheduleFollowup(clin,key(),episode,new FollowupRequest(today.minusDays(1),"SYNTH_CONTACT")));
  store.resolveFollowup(clin,key(),missed,new ResolveRequest("MISSED"));
  var statistician=actor(STATISTICIAN,SpecialtyStatistics.PERMISSION);
  var before=read(statistician);
  assertTrue(list(before,"notCaptured").stream().anyMatch(g->"specialty.antenatal_contact_number".equals(g.get("key"))&&"NEEDS_HOSPITAL_DEFINITION".equals(g.get("reason"))));
  assertTrue(list(before,"indicators").stream().noneMatch(i->"specialty.antenatal_contacts_by_number".equals(i.get("key"))));

  var s=new SpecialtyStatisticsSettings(store,runtimeJdbc,JsonMapper.builder().build());
  var configurer=actor(MAKER,SpecialtyStatisticsSettings.EDIT);
  assertEquals(0L,s.view(statistician,SpecialtyStatisticsSettings.ANTENATAL_PURPOSES).get("version"));
  assertEquals(Boolean.FALSE,s.view(statistician,SpecialtyStatisticsSettings.ANTENATAL_PURPOSES).get("canEdit"));
  assertEquals("permission_denied",problem(()->s.view(actor(CLIN,"m17:read"),SpecialtyStatisticsSettings.ANTENATAL_PURPOSES)));
  assertEquals("permission_denied",problem(()->s.change(statistician,SpecialtyStatisticsSettings.ANTENATAL_PURPOSES,change(List.of("SYNTH_CONTACT"),0))));
  assertEquals("permission_denied",problem(()->s.change(actor(CHECKER,"m17:approve_config"),SpecialtyStatisticsSettings.ANTENATAL_PURPOSES,change(List.of("SYNTH_CONTACT"),0))));
  assertEquals("invalid_setting_value",problem(()->s.change(configurer,SpecialtyStatisticsSettings.ANTENATAL_PURPOSES,change(List.of("not a code"),0))));
  assertEquals("stale_version",problem(()->s.change(configurer,SpecialtyStatisticsSettings.ANTENATAL_PURPOSES,change(List.of("SYNTH_CONTACT"),2))));
  assertEquals(1L,s.change(configurer,SpecialtyStatisticsSettings.ANTENATAL_PURPOSES,change(List.of("SYNTH_CONTACT"),0)).get("version"));
  assertEquals(2L,s.change(configurer,SpecialtyStatisticsSettings.ANTENATAL_PURPOSES,change(List.of("SYNTH_CONTACT","SYNTH_VISIT"),1)).get("version"));
  assertEquals(2L,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.audit_events WHERE action='STATISTICS_SETTING_CHANGED' AND actor_id=? AND cell_id=?",Long.class,MAKER,CELL),"each change has its audit row");

  var after=read(statistician);
  assertTrue(list(after,"notCaptured").stream().noneMatch(g->"specialty.antenatal_contact_number".equals(g.get("key"))));
  assertEquals("3",value(after,"specialty.antenatal_contacts_by_number",Map.of()),"REVIEW is not listed and the missed contact is not a contact");
  assertEquals("3",value(after,"specialty.antenatal_contacts_by_number",Map.of("service","OBGYN")));
  for(String rank:List.of("1","2","3"))assertEquals("1",value(after,"specialty.antenatal_contacts_by_number",Map.of("rank",rank)),"listed purposes are numbered together: "+rank);
  assertTrue(list(after,"rows").stream().noneMatch(r->"specialty.antenatal_contacts_by_number".equals(r.get("indicator"))&&Map.of("rank","4").equals(r.get("breakdown"))));
  assertEquals("4",value(after,"specialty.followups_completed_by_rank",Map.of()),"the rank figure is unchanged");

  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.statistics_settings SET reason='changed later' WHERE cell_id=?",CELL));
  assertThrows(org.springframework.dao.DataAccessException.class,()->admin.update("DELETE FROM medicuria_specialty.statistics_settings WHERE cell_id=?",CELL));
  assertEquals(Boolean.FALSE,runtimeJdbc.queryForObject("SELECT has_table_privilege('medicuria_specialty.statistics_settings','UPDATE') OR has_table_privilege('medicuria_specialty.statistics_settings','DELETE')",Boolean.class));
  var elsewhere=read(new Actor(STATISTICIAN,CELL,FAC_OTHER,Set.of(SpecialtyStatistics.PERMISSION)));
  assertTrue(list(elsewhere,"notCaptured").stream().anyMatch(g->"specialty.antenatal_contact_number".equals(g.get("key"))),"another facility keeps its own (unset) list");
 }
}
