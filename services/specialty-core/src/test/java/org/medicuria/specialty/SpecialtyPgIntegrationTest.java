package org.medicuria.specialty;
import java.nio.file.*;
import java.sql.*;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import tools.jackson.databind.json.JsonMapper;
import static org.junit.jupiter.api.Assertions.*;
import static org.medicuria.specialty.SpecialtyApplication.*;
import static org.medicuria.specialty.SpecialtyStore.*;

class SpecialtyPgIntegrationTest{
 static final UUID CELL=UUID.fromString("17000000-0000-4000-8000-000000000001");
 static final UUID FAC=UUID.fromString("17000000-0000-4000-8000-000000000002");
 static final UUID PATIENT=UUID.fromString("17000000-0000-4000-8000-000000000004");
 static final UUID MAKER=UUID.fromString("17000000-0000-4000-8000-000000000010");
 static final UUID CHECKER=UUID.fromString("17000000-0000-4000-8000-000000000011");
 static final UUID CLIN=UUID.fromString("17000000-0000-4000-8000-000000000012");
 static final UUID NURSE=UUID.fromString("17000000-0000-4000-8000-000000000013");
 JdbcTemplate admin;SpecialtyStore store;boolean verified=true;
 static UUID key(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> body(Reply r){return (Map<String,Object>)r.body();}
 static UUID id(Reply r){return UUID.fromString((String)body(r).get("id"));}
 static Actor actor(UUID id,String...p){return new Actor(id,CELL,FAC,Set.of(p));}
 static String err(Runnable r){return assertThrows(Problem.class,r::run).code;}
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
  store=new SpecialtyStore(new JdbcTemplate(rt),JsonMapper.builder().build(),new DataSourceTransactionManager(rt),
   (actor,patient)->verified,"medicuria_specialty_runtime");
 }
 /** Configures an approved package + pathway through the real maker-checker flow; returns the pathway id. */
 UUID configure(String pkg){
  var mk=actor(MAKER,"m17:configure");var ck=actor(CHECKER,"m17:approve_config");
  UUID act=id(store.proposeActivation(mk,key(),new ActivationRequest(pkg,"PROTOCOL-REF-SYNTHETIC")));
  store.actOnActivation(ck,key(),act,"approve",new Action(1));
  UUID path=id(store.proposePathway(mk,key(),new PathwayRequest(pkg,"SYNTH_PATH",1,"Synthetic pathway","Parcours synthétique","PROTOCOL-REF-SYNTHETIC")));
  store.actOnPathway(ck,key(),path,"approve",new Action(1));
  return path;
 }
 UUID enrol(UUID path,String pkg){
  return id(store.enrol(actor(NURSE,"m17:enrol"),key(),new EnrolRequest(PATIENT,pkg,path,null,CLIN,"team",LocalDate.now())));
 }
 void reason(String code){store.addClosureReason(actor(MAKER,"m17:configure"),key(),new ReasonRequest(code,"Reason","Motif"));}

 @Test void shipsEmptyAndEnrolmentFailsClosedUntilConfiguredAndIdentityVerified(){
  var cfg=store.configuration(actor(CLIN,"m17:read"));
  assertTrue(((List<?>)cfg.get("packages")).isEmpty());assertTrue(((List<?>)cfg.get("pathways")).isEmpty());
  assertTrue(((List<?>)cfg.get("closureReasons")).isEmpty());
  var enrol=actor(NURSE,"m17:enrol");
  assertEquals("package_not_activated",err(()->store.enrol(enrol,key(),new EnrolRequest(PATIENT,"CARDIOLOGY",key(),null,CLIN,null,LocalDate.now()))));
  UUID path=configure("CARDIOLOGY");
  assertEquals("invalid_package",err(()->store.enrol(enrol,key(),new EnrolRequest(PATIENT,"ASTROLOGY",path,null,CLIN,null,LocalDate.now()))));
  assertEquals("package_not_activated",err(()->store.enrol(enrol,key(),new EnrolRequest(PATIENT,"ONCOLOGY",path,null,CLIN,null,LocalDate.now()))));
  verified=false;
  assertEquals("patient_identity_unverified",err(()->store.enrol(enrol,key(),new EnrolRequest(PATIENT,"CARDIOLOGY",path,null,CLIN,null,LocalDate.now()))));
  assertEquals("pathway_not_approved",err(()->{verified=true;store.enrol(enrol,key(),new EnrolRequest(PATIENT,"CARDIOLOGY",key(),null,CLIN,null,LocalDate.now()));}));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.episodes",Integer.class));
 }

 @Test void configurationNeedsAnIndependentApprover(){
  var mk=actor(MAKER,"m17:configure","m17:approve_config");
  UUID act=id(store.proposeActivation(mk,key(),new ActivationRequest("DENTISTRY","PROTOCOL-REF-SYNTHETIC")));
  assertEquals("independent_approver_required",err(()->store.actOnActivation(mk,key(),act,"approve",new Action(1))));
  assertEquals("permission_denied",err(()->store.actOnActivation(actor(CHECKER,"m17:read"),key(),act,"approve",new Action(1))));
  assertEquals("duplicate_configuration",err(()->store.proposeActivation(mk,key(),new ActivationRequest("DENTISTRY","OTHER-REF"))));
  UUID path=id(store.proposePathway(mk,key(),new PathwayRequest("DENTISTRY","PATH_ONE",1,"a b c","a b c","REF-123")));
  assertEquals("independent_approver_required",err(()->store.actOnPathway(mk,key(),path,"approve",new Action(1))));
  assertEquals("stale_version",err(()->store.actOnPathway(actor(CHECKER,"m17:approve_config"),key(),path,"approve",new Action(5))));
  store.actOnPathway(actor(CHECKER,"m17:approve_config"),key(),path,"approve",new Action(1));
  assertEquals("invalid_transition",err(()->store.actOnPathway(actor(CHECKER,"m17:approve_config"),key(),path,"approve",new Action(2))));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.pathways SET status='APPROVED',approved_by=proposed_by,version=version+1 WHERE id=?",path));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_specialty.pathways WHERE id=?",path));
 }

 @Test void fullLifecycleWithIndependentRulesAuditOutboxAndImmutability(){
  UUID path=configure("OBGYN");
  reason("COMPLETED_PATHWAY");
  UUID ep=enrol(path,"OBGYN");
  var clin=actor(CLIN,"m17:assess","m17:advance","m17:followup","m17:link","m17:close","m17:cancel","m17:read");
  assertEquals("invalid_transition",err(()->store.startTreatment(clin,key(),ep,new Action(1))),"cannot skip assessment");
  assertEquals("invalid_transition",err(()->store.close(clin,key(),ep,new CloseRequest(1,"COMPLETED_PATHWAY",null,Map.of("note","x")))));
  assertEquals("invalid_transition",err(()->store.scheduleFollowup(clin,key(),ep,new FollowupRequest(LocalDate.now(),"REVIEW"))),"follow-up only after treatment starts");
  var assessed=store.assess(clin,key(),ep,new AssessRequest("INITIAL_ASSESSMENT",Map.of("freeText","clinician authored"),null));
  assertEquals("ASSESSED",body(assessed).get("episodeStatus"));
  UUID first=id(assessed);
  var again=store.assess(clin,key(),ep,new AssessRequest("INITIAL_ASSESSMENT",Map.of("freeText","correction"),first));
  assertEquals("ASSESSED",body(again).get("episodeStatus"));
  assertEquals("stale_version",err(()->store.startTreatment(clin,key(),ep,new Action(1))));
  assertEquals("TREATMENT_FOLLOWUP",body(store.startTreatment(clin,key(),ep,new Action(2))).get("status"));
  store.linkOrder(clin,key(),ep,new LinkRequest("ORDER","M09",key()));
  assertEquals("invalid_link",err(()->store.linkOrder(clin,key(),ep,new LinkRequest("ORDER","M17",key()))),"M17 owns no orders");
  UUID fu=id(store.scheduleFollowup(clin,key(),ep,new FollowupRequest(LocalDate.now(),"REVIEW")));
  var due=store.worklist(clin,10,null,null,true);
  assertEquals(1,due.size());assertEquals(1L,((Number)due.get(0).get("followups_due")).longValue());
  assertEquals("open_followups",err(()->store.close(clin,key(),ep,new CloseRequest(3,"COMPLETED_PATHWAY",null,Map.of("note","x")))));
  store.resolveFollowup(clin,key(),fu,new ResolveRequest("COMPLETED"));
  assertEquals("invalid_transition",err(()->store.resolveFollowup(clin,key(),fu,new ResolveRequest("MISSED"))));
  assertEquals("closure_reason_not_configured",err(()->store.close(clin,key(),ep,new CloseRequest(3,"UNCONFIGURED_REASON",null,Map.of("note","x")))));
  assertEquals("invalid_transfer",err(()->store.close(clin,key(),ep,new CloseRequest(3,"COMPLETED_PATHWAY",FAC,Map.of("note","x")))));
  assertEquals("CLOSED",body(store.close(clin,key(),ep,new CloseRequest(3,"COMPLETED_PATHWAY",UUID.randomUUID(),Map.of("note","x")))).get("status"));
  assertEquals("invalid_transition",err(()->store.assess(clin,key(),ep,new AssessRequest("LATE_NOTE",Map.of("a","b"),null))));
  var detail=store.detail(clin,ep);
  assertEquals("CLOSED",detail.get("status"));assertEquals(2,((List<?>)detail.get("assessments")).size());
  assertEquals(1,((List<?>)detail.get("orderLinks")).size());
  assertEquals(4,store.transitions(clin,ep,25).size());
  int events=admin.queryForObject("SELECT count(*) FROM medicuria_specialty.audit_events WHERE aggregate_id=? OR aggregate_id IN(SELECT id FROM medicuria_specialty.assessments WHERE episode_id=?)",Integer.class,ep,ep);
  assertTrue(events>=6);
  assertEquals(admin.queryForObject("SELECT count(*) FROM medicuria_specialty.audit_events",Integer.class),
   admin.queryForObject("SELECT count(*) FROM medicuria_specialty.outbox",Integer.class),"every audit row has its outbox row");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.assessments SET kind_code='OTHER' WHERE episode_id=?",ep));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_specialty.transition_events WHERE episode_id=?",ep));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.episodes SET status='ASSESSED',version=version+1 WHERE id=?",ep),"CLOSED is terminal");
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_specialty.episodes SET patient_ref=?  WHERE id=?",key(),ep));
 }

 @Test void cancelOnlyBeforeAssessmentAndNeedsConfiguredReason(){
  UUID path=configure("PEDIATRICS_NEONATOLOGY");
  UUID ep=enrol(path,"PEDIATRICS_NEONATOLOGY");
  var clin=actor(CLIN,"m17:cancel","m17:assess");
  assertEquals("closure_reason_not_configured",err(()->store.cancel(clin,key(),ep,new CancelRequest(1,"ENROLMENT_ERROR"))));
  reason("ENROLMENT_ERROR");
  assertEquals("CANCELLED",body(store.cancel(clin,key(),ep,new CancelRequest(1,"ENROLMENT_ERROR"))).get("status"));
  UUID ep2=enrol(path,"PEDIATRICS_NEONATOLOGY");
  store.assess(clin,key(),ep2,new AssessRequest("INITIAL_ASSESSMENT",Map.of("a","b"),null));
  assertEquals("invalid_transition",err(()->store.cancel(clin,key(),ep2,new CancelRequest(2,"ENROLMENT_ERROR"))));
 }

 @Test void idempotencyScopeIsolationAndPermissions(){
  UUID path=configure("REHABILITATION");
  var nurse=actor(NURSE,"m17:enrol");UUID k=key();
  var req=new EnrolRequest(PATIENT,"REHABILITATION",path,null,CLIN,"t",LocalDate.now());
  assertEquals(id(store.enrol(nurse,k,req)),id(store.enrol(nurse,k,req)),"replay returns the stored response");
  assertEquals(1,admin.queryForObject("SELECT count(*) FROM medicuria_specialty.episodes",Integer.class));
  assertEquals("idempotency_collision",err(()->store.enrol(nurse,k,new EnrolRequest(PATIENT,"REHABILITATION",path,null,CLIN,"changed",LocalDate.now()))));
  assertEquals("idempotency_key_required",err(()->store.enrol(nurse,null,req)));
  assertEquals("permission_denied",err(()->store.enrol(actor(NURSE,"m17:read"),key(),req)));
  assertEquals("permission_denied",err(()->store.worklist(actor(NURSE,"m17:enrol"),10,null,null,null)));
  var foreign=new Actor(CLIN,CELL,UUID.randomUUID(),Set.of("m17:read"));
  assertTrue(store.worklist(foreign,10,null,null,null).isEmpty(),"other facility sees nothing");
  var otherCell=new Actor(CLIN,UUID.randomUUID(),FAC,Set.of("m17:read"));
  assertTrue(store.worklist(otherCell,10,null,null,null).isEmpty(),"other cell sees nothing");
  UUID ep=UUID.fromString((String)store.worklist(actor(CLIN,"m17:read"),10,null,null,null).get(0).get("id").toString());
  assertEquals("not_found",err(()->store.detail(foreign,ep)));
  assertEquals(0,new JdbcTemplate(ds("medicuria_specialty_runtime","m17-ci-only")).queryForObject("SELECT count(*) FROM medicuria_specialty.episodes",Integer.class),"no scope set => RLS hides everything");
  assertEquals("invalid_limit",err(()->store.worklist(actor(CLIN,"m17:read"),0,null,null,null)));
  assertEquals("invalid_status",err(()->store.worklist(actor(CLIN,"m17:read"),10,"NOPE",null,null)));
 }

 @Test void everyTableForcesRlsAndRuntimeRoleIsRestricted(){
  assertEquals(11,admin.queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_specialty' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity",Integer.class));
  assertEquals(0,admin.queryForObject("SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='medicuria_specialty' AND c.relkind='r' AND NOT (c.relrowsecurity AND c.relforcerowsecurity)",Integer.class));
  assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_specialty_runtime','medicuria_specialty.assessments','UPDATE')",Boolean.class));
  assertFalse(admin.queryForObject("SELECT has_table_privilege('medicuria_specialty_runtime','medicuria_specialty.episodes','DELETE')",Boolean.class));
  assertThrows(IllegalStateException.class,()->new SpecialtyStore(new JdbcTemplate(ds(System.getenv("MEDICURIA_M17_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M17_TEST_ADMIN_PASSWORD"))),JsonMapper.builder().build(),
   new DataSourceTransactionManager(ds("x","y")),(a,p)->true,"postgres"));
  var superStore=new SpecialtyStore(new JdbcTemplate(ds(System.getenv("MEDICURIA_M17_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M17_TEST_ADMIN_PASSWORD"))),JsonMapper.builder().build(),
   new DataSourceTransactionManager(ds(System.getenv("MEDICURIA_M17_TEST_ADMIN_USER"),System.getenv("MEDICURIA_M17_TEST_ADMIN_PASSWORD"))),(a,p)->true,"medicuria_specialty_runtime");
  assertEquals("db_role_denied",err(()->superStore.worklist(actor(CLIN,"m17:read"),10,null,null,null)),"a superuser connection is refused");
 }
}
