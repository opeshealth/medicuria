package org.medicuria.auditcore;

import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.time.temporal.ChronoUnit;
import java.util.*;
import org.junit.jupiter.api.*;
import org.medicuria.auditcore.ActivityStore.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;

/** The activity log on real PostgreSQL with the restricted runtime role. Synthetic references only. */
class ActivityPgIntegrationTest{
 private static final UUID CELL=UUID.fromString("34000000-0000-4000-8000-000000000001"),FAC=UUID.fromString("34000000-0000-4000-8000-000000000002"),
  SOURCE=UUID.fromString("34000000-0000-4000-8000-000000000003"),RELAY=UUID.fromString("34000000-0000-4000-8000-000000000004"),
  LAB_HEAD=UUID.fromString("34000000-0000-4000-8000-000000000011"),LAB_STAFF=UUID.fromString("34000000-0000-4000-8000-000000000012"),
  MOVED=UUID.fromString("34000000-0000-4000-8000-000000000013"),UNKNOWN=UUID.fromString("34000000-0000-4000-8000-000000000014"),
  PATIENT=UUID.fromString("34000000-0000-4000-8000-000000000015"),DIRECTOR=UUID.fromString("34000000-0000-4000-8000-000000000016");
 private static final Instant BASE=Instant.parse("2026-12-01T08:00:00.123456Z");
 private static final Query ANY=new Query(null,null,null,null,null,null,null,null);
 private JdbcTemplate admin,runtime;private AuditStore store;private ActivityStore activity;private final UUID stream=UUID.randomUUID();private long sequence;
 private DriverManagerDataSource ds(String user,String password){return new DriverManagerDataSource(System.getenv("MEDICURIA_AUDIT_TEST_JDBC_URL"),user,password);}
 private static Rules.Actor actor(UUID id,String right){return new Rules.Actor(id,CELL,FAC,Set.of(right));}
 private final Rules.Actor relay=actor(RELAY,"m34:ingest"),director=actor(DIRECTOR,ActivityStore.ALL),head=actor(LAB_HEAD,ActivityStore.DEPARTMENT);
 @SuppressWarnings("unchecked")private static List<Map<String,Object>> items(Map<String,Object> page){return (List<Map<String,Object>>)page.get("items");}
 private static String code(org.junit.jupiter.api.function.Executable e){return assertThrows(Rules.Problem.class,e).code();}

 @BeforeEach void setup()throws Exception{
  Assumptions.assumeTrue("1".equals(System.getenv("MEDICURIA_AUDIT_PG_TEST")));
  var root=ds(System.getenv("MEDICURIA_AUDIT_TEST_ADMIN_USER"),System.getenv("MEDICURIA_AUDIT_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(root);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='medicuria_audit_runtime') THEN CREATE ROLE medicuria_audit_runtime LOGIN NOINHERIT NOSUPERUSER NOBYPASSRLS "+
   "NOCREATEROLE NOCREATEDB NOREPLICATION PASSWORD 'm34-ci-only';END IF;END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_audit CASCADE");
  try(Connection c=root.getConnection();Statement s=c.createStatement()){
   for(String v:List.of("V001__m34_audit_provenance_evidence","V002__m34_attested_envelope_and_chain_guards","V003__m34_evidence_admission_integrity","V004__m34_legal_hold_placement",
     "V008__m34_local_sealing","V009__m34_activity_log","V010__m34_activity_settings","V011__m34_settings_changes_index","V012__m34_who_reviews_exports_holds_and_retention"))s.execute(Files.readString(Path.of("db","migration",v+".sql")));
  }
  var ds=ds("medicuria_audit_runtime","m34-ci-only");runtime=new JdbcTemplate(ds);
  store=new AuditStore(runtime,JsonMapper.builder().build(),new DataSourceTransactionManager(ds),Clock.systemUTC(),"medicuria_audit_runtime");
  activity=new ActivityStore(store,runtime,24);
  activity.sources(relay,UUID.randomUUID(),new SourceReport(List.of(new SourceState(SOURCE,"m11.lab-command",BASE,3,false,"M34_UNREACHABLE",BASE))));
  activity.departments(relay,UUID.randomUUID(),departments());
 }
 /** MOVED worked in the laboratory until minute 10 and in the ward from then on. */
 private static Departments departments(){
  Instant move=BASE.plus(10,ChronoUnit.MINUTES);
  return new Departments(List.of(new StaffDepartment(LAB_HEAD,"LAB",null,null),new StaffDepartment(LAB_STAFF,"LAB",null,null),
   new StaffDepartment(MOVED,"LAB",null,move),new StaffDepartment(MOVED,"WARD",move,null)),List.of(new Head(LAB_HEAD,"LAB")));
 }
 private void event(UUID by,int minute,String action,String outcome){
  store.ingest(relay,UUID.randomUUID(),new Rules.Ingest(stream,SOURCE,UUID.randomUUID(),by,PATIENT,++sequence,action,outcome,"a".repeat(64),UUID.randomUUID(),BASE.plus(minute,ChronoUnit.MINUTES)));
 }
 private void someRecords(){
  event(LAB_STAFF,1,"RESULT_ENTERED","SUCCESS");event(MOVED,5,"SAMPLE_TAKEN","SUCCESS");event(MOVED,15,"VITALS_RECORDED","SUCCESS");event(UNKNOWN,20,"SIGNIN_DENIED","DENIED");
 }
 private static List<Object> actions(List<Map<String,Object>> rows){return rows.stream().filter(r->!"m34.audit".equals(r.get("source"))).map(r->r.get("action")).toList();}

 @Test void theWholeLogIsNewestFirstWithTheDepartmentAtTheTimeOfTheRecord(){
  someRecords();
  var rows=items(activity.activity(director,ANY,null,100)).stream().filter(r->"m11.lab-command".equals(r.get("source"))).toList();
  assertEquals(List.of("SIGNIN_DENIED","VITALS_RECORDED","SAMPLE_TAKEN","RESULT_ENTERED"),actions(rows));
  assertNull(rows.get(0).get("departmentCode"));
  assertEquals(List.of("WARD","LAB","LAB"),rows.subList(1,4).stream().map(r->r.get("departmentCode")).toList());
  assertEquals(Set.of("eventId","occurredAt","actorRef","departmentCode","action","outcome","subjectRef","source","sourceEventId"),rows.get(0).keySet());
 }
 @Test void aHeadSeesOnlyTheirOwnDepartmentAtTheTimeOfTheRecord(){
  someRecords();
  var page=activity.activity(head,ANY,null,100);
  assertEquals(List.of("LAB"),page.get("departments"));
  assertEquals(List.of("SAMPLE_TAKEN","RESULT_ENTERED"),actions(items(page)));
  assertEquals("permission_denied",code(()->activity.activity(head,new Query(null,null,null,null,"WARD",null,null,null),null,25)));
  assertEquals(List.of(),actions(items(activity.activity(head,new Query(null,null,UNKNOWN,null,null,null,null,null),null,25))),"a filter never widens the view");
  assertEquals(List.of("SAMPLE_TAKEN","RESULT_ENTERED"),actions(items(activity.export(head,ANY))));
  // Somebody with the right but no department on record sees nothing.
  var none=activity.activity(actor(LAB_STAFF,ActivityStore.DEPARTMENT),ANY,null,25);
  assertEquals(List.of(),none.get("departments"));assertEquals(List.of(),none.get("items"));
 }
 @Test void anOldCopyOfTheDepartmentsClosesTheViewOfAHead(){
  someRecords();
  admin.execute("ALTER TABLE medicuria_audit.department_snapshots DISABLE TRIGGER department_snapshots_guard");
  admin.update("UPDATE medicuria_audit.department_snapshots SET confirmed_at=clock_timestamp()-interval '25 hours'");
  admin.execute("ALTER TABLE medicuria_audit.department_snapshots ENABLE TRIGGER department_snapshots_guard");
  var page=activity.activity(head,ANY,null,25);
  assertEquals(false,page.get("departmentsCurrent"));assertEquals(List.of(),page.get("items"));
  assertEquals(Map.of("changed",false),activity.departments(relay,UUID.randomUUID(),departments()));
  assertEquals(List.of("SAMPLE_TAKEN","RESULT_ENTERED"),actions(items(activity.activity(head,ANY,null,25))));
 }
 @Test void theHoursAreChangedOnTheSettingsPageWithAReasonAndCountAtOnce(){
  someRecords();
  admin.execute("ALTER TABLE medicuria_audit.department_snapshots DISABLE TRIGGER department_snapshots_guard");
  admin.update("UPDATE medicuria_audit.department_snapshots SET confirmed_at=clock_timestamp()-interval '25 hours'");
  admin.execute("ALTER TABLE medicuria_audit.department_snapshots ENABLE TRIGGER department_snapshots_guard");
  assertEquals(Map.of("departmentMaxAgeHours",24,"version",0),activity.settings(director),"the number of the installation");
  var change=new ActivityStore.SettingsChange(48,0,"The link is repaired tomorrow");
  assertEquals("permission_denied",code(()->activity.changeSettings(head,UUID.randomUUID(),change)));
  assertEquals("reason_required",code(()->activity.changeSettings(director,UUID.randomUUID(),new ActivityStore.SettingsChange(48,0," "))));
  for(int bad:new int[]{0,721})assertEquals("invalid_department_max_age_hours",code(()->activity.changeSettings(director,UUID.randomUUID(),new ActivityStore.SettingsChange(bad,0,"A good reason"))));
  assertEquals(List.of(),activity.activity(head,ANY,null,25).get("items"));
  UUID key=UUID.randomUUID();
  activity.changeSettings(director,key,change);activity.changeSettings(director,key,change);
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_audit.activity_settings",Integer.class),"a retry writes nothing");
  assertEquals("stale_version",code(()->activity.changeSettings(director,UUID.randomUUID(),change)));
  assertEquals(true,activity.activity(head,ANY,null,25).get("departmentsCurrent"),"in force at once");
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_audit.audit_actions WHERE action='SETTINGS_CHANGED' AND actor_id=?",Integer.class,DIRECTOR));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_audit.activity_settings SET department_max_age_hours=1"));
 }
 @Test void pagesNeitherRepeatNorSkipAndFiltersApply(){
  someRecords();
  // Filtering on the source keeps the readings of the log themselves out of the pages.
  Query q=new Query(BASE,BASE.plus(1,ChronoUnit.HOURS),null,PATIENT,null,null,null,"m11.lab-command");
  List<Object> seen=new ArrayList<>();String cursor=null;int pages=0;
  do{var page=activity.activity(director,q,cursor,1);items(page).forEach(r->seen.add(r.get("action")));cursor=(String)page.get("nextCursor");pages++;}while(cursor!=null&&pages<10);
  assertEquals(List.of("SIGNIN_DENIED","VITALS_RECORDED","SAMPLE_TAKEN","RESULT_ENTERED"),seen);assertEquals(4,pages);
  assertEquals(List.of("SIGNIN_DENIED"),actions(items(activity.activity(director,new Query(null,null,null,null,null,null,"DENIED",null),null,25))));
  assertEquals(List.of("VITALS_RECORDED"),actions(items(activity.activity(director,new Query(null,null,MOVED,null,"WARD",null,null,null),null,25))));
  assertEquals("invalid_cursor",code(()->activity.activity(director,ANY,"not-a-cursor",25)));
  assertEquals("invalid_limit",code(()->activity.activity(director,ANY,null,101)));
 }
 @Test void theSettingsFilterKeepsChangesOfSettingsAndModulesOnly(){
  UUID hr=UUID.randomUUID(),signin=UUID.randomUUID(),hrStream=UUID.randomUUID(),signinStream=UUID.randomUUID();
  activity.sources(relay,UUID.randomUUID(),new SourceReport(List.of(new SourceState(hr,"m24.hr",BASE,0,false,null,BASE),new SourceState(signin,"m33.signin",BASE,0,false,null,BASE))));
  event(LAB_STAFF,1,"LAB_SETTINGS_CHANGE","SUCCESS");event(LAB_STAFF,2,"LAB_SETTINGS_READ","SUCCESS");event(LAB_STAFF,3,"RESULT_ENTERED","SUCCESS");event(LAB_STAFF,4,"CHANGE","SUCCESS");
  int n=0;
  for(Object[] x:new Object[][]{{hr,hrStream,1L,"CHANGE"},{hr,hrStream,2L,"APPROVE"},{signin,signinStream,1L,"MODULE_SWITCHED"},{signin,signinStream,2L,"SIGNIN_GRANTED"}})
   store.ingest(relay,UUID.randomUUID(),new Rules.Ingest((UUID)x[1],(UUID)x[0],UUID.randomUUID(),LAB_STAFF,null,(Long)x[2],(String)x[3],"SUCCESS","a".repeat(64),UUID.randomUUID(),BASE.plus(10+n++,ChronoUnit.MINUTES)));
  Query q=new Query(null,null,null,null,null,null,null,null,true);
  assertEquals(List.of("MODULE_SWITCHED","CHANGE","LAB_SETTINGS_CHANGE"),items(activity.activity(director,q,null,25)).stream().map(r->r.get("action")).toList());
  assertEquals(3,items(activity.export(director,q)).size());
  assertEquals(List.of(),items(activity.activity(director,new Query(null,null,MOVED,null,null,null,null,null,true),null,25)));
  // A source where every record is a change of settings: also the ones whose code says so by itself, and each only once. The pages follow each other.
  UUID messages=UUID.randomUUID(),stream=UUID.randomUUID();
  activity.sources(relay,UUID.randomUUID(),new SourceReport(List.of(new SourceState(messages,"m37.settings",BASE,0,false,null,BASE))));
  n=0;for(String action:List.of("APPROVE","SMS_SETTINGS_CHANGE"))
   store.ingest(relay,UUID.randomUUID(),new Rules.Ingest(stream,messages,UUID.randomUUID(),LAB_STAFF,null,(long)++n,action,"SUCCESS","a".repeat(64),UUID.randomUUID(),BASE.plus(30+n,ChronoUnit.MINUTES)));
  var all=List.of("SMS_SETTINGS_CHANGE","APPROVE","MODULE_SWITCHED","CHANGE","LAB_SETTINGS_CHANGE");
  assertEquals(all,items(activity.activity(director,q,null,25)).stream().map(x->x.get("action")).toList());
  List<Object> paged=new ArrayList<>();String cursor=null;
  do{var page=activity.activity(director,q,cursor,2);items(page).forEach(x->paged.add(x.get("action")));cursor=(String)page.get("nextCursor");}while(cursor!=null);
  assertEquals(all,paged);
 }
 /** The database uses the index of V011 only while its conditions are, word for word, those of the search. */
 @Test void theIndexOfSettingsChangesHasTheWordsOfTheSearch()throws Exception{
  String sql=Files.readString(Path.of("db","migration","V011__m34_settings_changes_index.sql"));
  for(String words:List.of(ActivityStore.SETTING_ACTION,ActivityStore.ONLY_READ,ActivityStore.SETTING_CODE))assertTrue(sql.contains("'"+words+"'"),words);
 }
 @Test void everyReadingAndExportIsRecordedAndShownInTheLog(){
  activity.activity(director,ANY,null,25);activity.export(director,ANY);activity.health(director);
  assertEquals(List.of("HEALTH_READ","EXPORT","READ"),admin.queryForList("SELECT action FROM medicuria_audit.audit_actions WHERE aggregate_type='activity' AND actor_id=? ORDER BY created_at DESC",String.class,DIRECTOR));
  var own=items(activity.activity(director,new Query(null,null,DIRECTOR,null,null,null,null,"m34.audit"),null,25));
  assertEquals(List.of("ACTIVITY_HEALTH_READ","ACTIVITY_EXPORT","ACTIVITY_READ"),own.stream().map(r->r.get("action")).toList());
 }
 @Test void theWrongRightOrFacilityGetsNothing(){
  someRecords();
  assertEquals("permission_denied",code(()->activity.activity(actor(DIRECTOR,"m34:search"),ANY,null,25)));
  assertEquals("permission_denied",code(()->activity.export(actor(DIRECTOR,"m34:search"),ANY)));
  assertEquals("permission_denied",code(()->activity.health(head)));
  assertEquals("permission_denied",code(()->activity.departments(director,UUID.randomUUID(),departments())));
  var elsewhere=new Rules.Actor(DIRECTOR,CELL,UUID.randomUUID(),Set.of(ActivityStore.ALL));
  assertEquals(List.of(),items(activity.activity(elsewhere,ANY,null,25)));
  assertEquals(List.of(),activity.health(elsewhere));
 }
 @Test void namesMayBeAskedOnlyForThePeopleOfTheLinesTheReaderSees(){
  someRecords();
  UUID stranger=UUID.randomUUID(),concerned=UUID.randomUUID(),accounts=UUID.randomUUID();
  activity.sources(relay,UUID.randomUUID(),new SourceReport(List.of(new SourceState(accounts,"m33.identity",BASE,0,false,null,BASE))));
  store.ingest(relay,UUID.randomUUID(),new Rules.Ingest(UUID.randomUUID(),accounts,UUID.randomUUID(),UNKNOWN,concerned,1,"STAFF_ACCOUNT_CREATED","SUCCESS","a".repeat(64),UUID.randomUUID(),BASE));
  var asked=new PeopleAsked(List.of(LAB_STAFF,MOVED,UNKNOWN,stranger,PATIENT,concerned));
  var all=activity.people(director,asked);
  assertEquals(FAC.toString(),all.get("facilityId"));
  assertEquals(Set.of(LAB_STAFF.toString(),MOVED.toString(),UNKNOWN.toString(),concerned.toString()),Set.copyOf((List<?>)all.get("refs")),"never a patient, never somebody without a line");
  assertEquals(Set.of(LAB_STAFF.toString(),MOVED.toString()),Set.copyOf((List<?>)activity.people(head,asked).get("refs")),"a head: the lines of their department only");
  assertEquals(List.of(),activity.people(actor(LAB_STAFF,ActivityStore.DEPARTMENT),asked).get("refs"),"the right without a department");
  assertEquals("permission_denied",code(()->activity.people(actor(DIRECTOR,"m34:read"),asked)));
  assertEquals(List.of(),activity.people(new Rules.Actor(DIRECTOR,CELL,UUID.randomUUID(),Set.of(ActivityStore.ALL)),asked).get("refs"),"another facility");
  assertEquals("invalid_people",code(()->activity.people(director,new PeopleAsked(List.of()))));
  assertEquals("invalid_people",code(()->activity.people(director,new PeopleAsked(Collections.nCopies(201,MOVED)))));
 }
 @Test void healthNamesTheSourceItsBacklogAndItsLastError(){
  var row=activity.health(director).getFirst();
  assertEquals("m11.lab-command",row.get("source"));assertEquals(3L,row.get("waiting"));assertEquals("M34_UNREACHABLE",row.get("lastError"));assertEquals(BASE.toString(),row.get("lastEventAt"));
 }
 @Test void copiesOfTheDepartmentsAreFinalAndOverlapsAreRefused(){
  assertEquals("invalid_departments",code(()->activity.departments(relay,UUID.randomUUID(),new Departments(List.of(new StaffDepartment(MOVED,"LAB",null,null),new StaffDepartment(MOVED,"WARD",BASE,null)),List.of()))));
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_audit.department_snapshots",Integer.class));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_audit.staff_departments SET department_code='X'"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_audit.department_snapshots"));
  assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_audit_runtime','medicuria_audit.evidence_events','UPDATE,DELETE')",Boolean.class));
 }
}
