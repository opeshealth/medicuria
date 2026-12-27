package org.medicuria.programmes;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Clock;
import java.time.LocalDate;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.medicuria.programmes.Db.Reply;
import org.medicuria.programmes.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * The drawn programme registers (V097) on a disposable PostgreSQL 18.6 with the restricted runtime role and forced row level security: create, the
 * drawn steps only, a second person for second-person steps (and the single-person setting stamped on the row), stale versions, idempotent replay,
 * audit and outbox in the same transaction, facility isolation, the database refusing an undrawn transition, the tariff-based estimate and consumption,
 * and the computed access report. Opt-in: MEDICURIA_PROGRAMMES_PG_TEST=1. All records are SYNTHETIC.
 */
class RegistersPgTest {
 static final String R="medicuria_programmes_runtime",PW="programmes-ci-only",T="medicuria_programmes.";
 JdbcTemplate admin;Db db;Registers reg;FacilitySettings settings;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID();
 Actor maker,checker,reader,clerk;

 @BeforeAll static void env(){assumeTrue("1".equals(System.getenv("MEDICURIA_PROGRAMMES_PG_TEST")),"set MEDICURIA_PROGRAMMES_PG_TEST=1 with disposable PostgreSQL 18");}
 @BeforeEach void setUp()throws Exception{
  String url=System.getenv("MEDICURIA_PROGRAMMES_TEST_JDBC_URL");
  var ads=new DriverManagerDataSource(url,System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_PASSWORD"));admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+R+"') THEN CREATE ROLE "+R+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+PW+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes_fence CASCADE");admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){for(Path f:files.sorted().toList())s.execute(Files.readString(f));}
  var rds=new DriverManagerDataSource(url,R,PW);
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),Clock.systemUTC(),R);
  reg=new Registers(db);settings=new FacilitySettings(db);
  maker=new Actor(UUID.randomUUID(),cell,facility,Perm.ALL);checker=new Actor(UUID.randomUUID(),cell,facility,Perm.ALL);
  reader=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.SURVEILLANCE_READ,Perm.COVERAGE_READ));
  clerk=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.SURVEILLANCE_READ,Perm.SURVEILLANCE_COMMAND));
 }

 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> b(Reply r){return (Map<String,Object>)r.body();}
 static UUID id(Map<String,Object> m){return UUID.fromString(String.valueOf(m.get("id")));}
 static long v(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 interface Run{void run()throws Exception;}
 static String code(Run r){try{r.run();return "NO_ERROR";}catch(Violation e){return e.code();}catch(Exception e){throw new AssertionError(e);}}
 @SuppressWarnings("unchecked") static List<Map<String,Object>> items(Map<String,Object> page){return (List<Map<String,Object>>)page.get("items");}
 long count(String sql,Object... args){return admin.queryForObject(sql,Long.class,args);}
 Map<String,Object> community(Actor a){return b(reg.create(a,k(),"community",new Registers.RegisterEntry(Map.of("area","Bonaberi","event","Three children with fever and rash","peopleAffected",3))));}

 @Test void createListAndStepsFollowTheDrawingWithAuditAndOutbox(){
  var c=community(maker);
  assertEquals("NEW",c.get("status"));assertEquals(1L,v(c));assertEquals(Boolean.FALSE,c.get("singlePersonAllowed"));
  assertEquals(1,items(reg.list(reader,"community",null,0,25)).size());
  var sent=b(reg.step(maker,k(),"community",id(c),"a0",new Registers.RegisterStep(1L,null)));
  assertEquals("PENDING",sent.get("status"));
  assertEquals("invalid_transition",code(()->reg.step(maker,k(),"community",id(c),"a0",new Registers.RegisterStep(2L,null))),"a step from another state is refused");
  assertEquals("stale_version",code(()->reg.step(checker,k(),"community",id(c),"a1",new Registers.RegisterStep(1L,null))));
  assertEquals("second_person_required",code(()->reg.step(maker,k(),"community",id(c),"a1",new Registers.RegisterStep(2L,null))),"the author does not verify their own event");
  assertEquals("permission_denied",code(()->reg.step(clerk,k(),"community",id(c),"a1",new Registers.RegisterStep(2L,null))),"verification needs the approve permission");
  var ok=b(reg.step(checker,k(),"community",id(c),"a1",new Registers.RegisterStep(2L,null)));
  assertEquals("OK",ok.get("status"));assertEquals(checker.id().toString(),String.valueOf(ok.get("verifiedBy")));
  assertEquals(3L,count("SELECT count(*) FROM "+T+"audit_events WHERE aggregate_id=?",id(c)),"create and two steps are audited");
  assertEquals(3L,count("SELECT count(*) FROM "+T+"outbox WHERE aggregate_id=?",id(c)),"each audit has its outbox event");
  assertEquals(3L,count("SELECT count(*) FROM "+T+"programme_register_steps WHERE record_id=?",id(c)));
  @SuppressWarnings("unchecked") var steps=(List<Map<String,Object>>)reg.history(reader,"community",id(c)).get("steps");
  assertEquals(List.of("create","a0","a1"),steps.stream().map(s->s.get("step")).toList());
 }

 @Test void reasonsAreRequiredWhereDrawnAndRepeatsAreNotDuplicated(){
  UUID key=k();var q=new Registers.RegisterEntry(Map.of("caseRef","SUR-2026-001","contactName","Synthetic Contact","relationship","Sibling","lastExposure","2026-12-10","followUntil","2026-12-31"));
  var first=b(reg.create(maker,key,"contacts",q));var again=b(reg.create(maker,key,"contacts",q));
  assertEquals(id(first),id(again),"a retry after a lost reply returns the same record");
  assertEquals(1L,count("SELECT count(*) FROM "+T+"sur_contacts"));
  assertEquals("invalid_field",code(()->reg.step(maker,k(),"contacts",id(first),"a1",new Registers.RegisterStep(1L,null))));
  var follow=b(reg.step(maker,k(),"contacts",id(first),"a0",new Registers.RegisterStep(1L,"Visited, no symptoms")));
  assertEquals("OPEN",follow.get("status"));assertEquals(2L,v(follow));
  var ill=b(reg.step(maker,k(),"contacts",id(first),"a1",new Registers.RegisterStep(2L,"Fever on day 6")));
  assertEquals("ALERT",ill.get("status"));
  assertEquals("CLOSED",b(reg.step(maker,k(),"contacts",id(first),"a2",new Registers.RegisterStep(3L,"Referred and followed to the end"))).get("status"));
  assertEquals("invalid_field",code(()->reg.create(maker,k(),"contacts",new Registers.RegisterEntry(Map.of("caseRef","X","contactName","Y","relationship","Z","lastExposure","2026-12-10","followUntil","2026-12-01")))));
 }

 @Test void fieldsAreChecked(){
  UUID p=UUID.randomUUID();
  var f=b(reg.create(maker,k(),"fever",new Registers.RegisterEntry(Map.of("patientRef",p.toString(),"temperature","38.6","feverDays",2,"risk","HIGH"))));
  assertEquals(386,((Number)f.get("temperatureTenths")).intValue());
  assertEquals("invalid_field",code(()->reg.create(maker,k(),"fever",new Registers.RegisterEntry(Map.of("patientRef",p.toString(),"temperature","38.65","feverDays",2,"risk","HIGH")))));
  assertEquals("invalid_field",code(()->reg.create(maker,k(),"fever",new Registers.RegisterEntry(Map.of("patientRef","not-a-patient","temperature","38","feverDays",2,"risk","HIGH")))));
  assertEquals("invalid_field",code(()->reg.create(maker,k(),"checkin",new Registers.RegisterEntry(Map.of("patientRef",p.toString(),"problem","No card","decision","FREE")))));
  assertEquals("not_found",code(()->reg.list(reader,"unknown",null,0,25)));
  assertEquals("permission_denied",code(()->reg.create(reader,k(),"events",new Registers.RegisterEntry(Map.of("area","A","visitDate","2026-12-18","findings","None")))));
 }

 @Test void theDatabaseRefusesAnUndrawnTransitionAndAnotherFacilitySeesNothing(){
  var c=community(maker);
  assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("UPDATE "+T+"sur_community_events SET status='OK',version=version+1 WHERE id=?",id(c))));
  assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("UPDATE "+T+"sur_community_events SET status='PENDING',verified_by=created_by,version=version+1 WHERE id=?",id(c))),
   "the author cannot be the verifier unless the row allows one person");
  assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("DELETE FROM "+T+"sur_community_events WHERE id=?",id(c))));
  var other=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.ALL);
  assertEquals(0,items(reg.list(other,"community",null,0,25)).size());
  assertEquals("not_found",code(()->reg.step(other,k(),"community",id(c),"a0",new Registers.RegisterStep(1L,null))));
 }

 /** One person asks, another agrees: the only way to let one person do both steps (V110). */
 void loosen(String key,long value,String reason){
  settings.change(maker,k(),key,new FacilitySettings.Change(value,0L,reason));
  @SuppressWarnings("unchecked") var wish=((List<Map<String,Object>>)settings.proposals(checker).get("items")).stream().filter(w->key.equals(w.get("key"))).findFirst().orElseThrow();
  UUID id=UUID.fromString(String.valueOf(wish.get("proposalId")));
  assertEquals("second_person_required",code(()->settings.decide(maker,k(),id,new FacilitySettings.ProposalDecision(true,null,null))));
  settings.decide(checker,k(),id,new FacilitySettings.ProposalDecision(true,null,null));
 }
 @Test void singlePersonSettingIsStampedOnTheRow(){
  loosen("register_single_person_verify",1L,"One surveillance officer on site");
  var c=community(maker);
  assertEquals(Boolean.TRUE,c.get("singlePersonAllowed"));
  reg.step(maker,k(),"community",id(c),"a0",new Registers.RegisterStep(1L,null));
  assertEquals("OK",b(reg.step(maker,k(),"community",id(c),"a1",new Registers.RegisterStep(2L,null))).get("status"));
 }

 void tariff(String service,long amount,boolean covered){
  admin.update("INSERT INTO "+T+"uhc_tariffs(id,cell_id,facility_id,source_ref,package_code,service_code,revision,label_en,label_fr,currency,amount_minor,covered,effective_from,publication_ref,status,created_by,approved_by,reason) "+
   "VALUES(?,?,?,'CSU-SYN','PKG',?,1,?,?,'XAF',?,?,?,'PUB-SYN','ACTIVE',?,?,'Synthetic tariff')",UUID.randomUUID(),cell,facility,service,service,service,amount,covered,java.sql.Date.valueOf(LocalDate.now().minusDays(1)),UUID.randomUUID(),UUID.randomUUID());
 }

 @Test void estimateSplitsTheApprovedTariffByTheSchemeShareSetting(){
  tariff("SVC-CONSULT",5000,true);tariff("SVC-XRAY",10000,false);
  UUID p=UUID.randomUUID();
  var e=b(reg.create(maker,k(),"estimate",new Registers.RegisterEntry(Map.of("patientRef",p.toString(),"services","SVC-CONSULT\nSVC-XRAY","explained",true))));
  assertEquals(15000L,((Number)e.get("totalMinor")).longValue());
  assertEquals(4000L,((Number)e.get("schemeMinor")).longValue(),"80% of the covered line by default");
  assertEquals(11000L,((Number)e.get("patientMinor")).longValue());
  assertEquals("tariff_missing",code(()->reg.create(maker,k(),"estimate",new Registers.RegisterEntry(Map.of("patientRef",p.toString(),"services","SVC-NONE","explained",true)))));
  assertEquals("REJECTED",b(reg.step(maker,k(),"estimate",id(e),"a1",new Registers.RegisterStep(1L,"Patient prefers to wait"))).get("status"));
  var u=b(reg.create(maker,k(),"consume",new Registers.RegisterEntry(Map.of("patientRef",p.toString(),"serviceCode","SVC-CONSULT"))));
  assertEquals(5000L,((Number)u.get("amountMinor")).longValue());
  reg.step(maker,k(),"consume",id(u),"a0",new Registers.RegisterStep(1L,null));
  assertEquals("second_person_required",code(()->reg.step(maker,k(),"consume",id(u),"a1",new Registers.RegisterStep(2L,"Charged twice"))));
  assertEquals("REJECTED",b(reg.step(checker,k(),"consume",id(u),"a1",new Registers.RegisterStep(2L,"Charged twice"))).get("status"));
 }

 @Test void accessReportCountsStoredAnswersPerMonth(){
  UUID p=UUID.randomUUID();
  admin.update("INSERT INTO "+T+"uhc_adapter_calls(id,cell_id,facility_id,kind,source_ref,subject_ref,request_digest,outcome,result_code,actor_id,command_id) VALUES(?,?,?,'ELIGIBILITY','PAYER',?,?,'COVERED','answered',?,?)",
   UUID.randomUUID(),cell,facility,p,"a".repeat(64),UUID.randomUUID(),UUID.randomUUID());
  admin.update("INSERT INTO "+T+"uhc_adapter_calls(id,cell_id,facility_id,kind,source_ref,subject_ref,request_digest,outcome,result_code,actor_id,command_id) VALUES(?,?,?,'ELIGIBILITY','PAYER',?,?,'NOT_COVERED','answered',?,?)",
   UUID.randomUUID(),cell,facility,UUID.randomUUID(),"b".repeat(64),UUID.randomUUID(),UUID.randomUUID());
  @SuppressWarnings("unchecked") var rows=(List<Map<String,Object>>)reg.accessReport(reader,3,"Africa/Douala").get("items");
  assertEquals(3,rows.size());
  assertEquals(1L,((Number)rows.getFirst().get("served")).longValue());assertEquals(1L,((Number)rows.getFirst().get("refused")).longValue());
  assertEquals("invalid_field",code(()->reg.accessReport(reader,3,"Mars/Base")));
  assertEquals("permission_denied",code(()->reg.accessReport(clerk,3,null)));
 }
 /** HIV and tuberculosis follow-up (FollowUps, V107): its own right, one running follow-up per programme, the missed list, entries only added, an end that stays. */
 @Test void longFollowUpListsTheMissedVisitsAndKeepsItsOwnRight(){
  var f=new FollowUps(db,"Africa/Douala");UUID p=UUID.randomUUID();
  LocalDate today=LocalDate.now(java.time.ZoneId.of("Africa/Douala"));UUID key=k();
  var q=new FollowUps.Enrol(p,"HIV",today.minusDays(40),today.minusDays(10),null,null);
  assertEquals("permission_denied",code(()->f.enrol(clerk,k(),q)),"a surveillance clerk neither records");
  assertEquals("permission_denied",code(()->f.list(reader,null,null,null,0,25)),"nor reads this list");
  var e=b(f.enrol(maker,key,q));
  assertEquals(id(e),id(b(f.enrol(maker,key,q))),"a retry gives the same follow-up");
  assertEquals("duplicate_record",code(()->f.enrol(maker,k(),q)));
  assertEquals(1,items(f.list(maker,"HIV","MISSED",null,0,25)).size());
  assertEquals("invalid_field",code(()->f.entry(maker,k(),id(e),new FollowUps.Entry(1L,"CONTACT",today,today.plusDays(3),null))),"a contact says what was done");
  var seen=b(f.entry(maker,k(),id(e),new FollowUps.Entry(1L,"SEEN",today,today.plusDays(30),null)));
  assertEquals(today.toString(),seen.get("lastSeenOn"));
  assertEquals(0,items(f.list(maker,null,"MISSED",null,0,25)).size());
  assertEquals("stale_version",code(()->f.entry(maker,k(),id(e),new FollowUps.Entry(1L,"SEEN",today,today.plusDays(30),null))));
  assertEquals("invalid_field",code(()->f.end(maker,k(),id(e),new FollowUps.End(2L,"NOT_INFECTED","Wrong outcome here"))));
  assertEquals("ENDED",b(f.end(maker,k(),id(e),new FollowUps.End(2L,"TRANSFERRED","Moved to another town"))).get("status"));
  assertEquals("invalid_transition",code(()->f.entry(maker,k(),id(e),new FollowUps.Entry(3L,"SEEN",today,today.plusDays(30),null))));
  assertEquals(3L,count("SELECT count(*) FROM "+T+"outbox WHERE aggregate_id=?",id(e)));
  assertEquals(0L,count("SELECT count(*) FROM "+T+"outbox WHERE aggregate_id=? AND payload::text LIKE '%HIV%'",id(e)),"the programme never leaves the table");
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM "+T+"followup_entries"));
  Actor other=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.ALL);
  assertEquals("not_found",code(()->f.detail(other,id(e))),"another facility sees nothing");
 }
}
