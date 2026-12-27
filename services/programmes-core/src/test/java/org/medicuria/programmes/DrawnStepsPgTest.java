package org.medicuria.programmes;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.time.Clock;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.medicuria.programmes.Db.Reply;
import org.medicuria.programmes.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Drawn sign-off steps and corrections (DrawnSteps, V100) on a disposable PostgreSQL 18.6 with the restricted runtime role and forced row level
 * security: the drawn steps only, version 0 before the first step, a second person who is neither the maker nor the source author (unless the
 * single-person setting is stamped on the row), idempotent replay, audit and outbox in the same transaction, the source record left unchanged, the
 * database refusing an undrawn transition, append-only corrections only on signed records, and facility isolation. Opt-in:
 * MEDICURIA_PROGRAMMES_PG_TEST=1. All records are SYNTHETIC.
 */
class DrawnStepsPgTest {
 static final String R="medicuria_programmes_runtime",PW="programmes-ci-only",T="medicuria_programmes.";
 JdbcTemplate admin;Db db;DrawnSteps drawn;Registers reg;FacilitySettings settings;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),author=UUID.randomUUID();
 Actor maker,checker,clerk,reader;

 @BeforeAll static void env(){assumeTrue("1".equals(System.getenv("MEDICURIA_PROGRAMMES_PG_TEST")),"set MEDICURIA_PROGRAMMES_PG_TEST=1 with disposable PostgreSQL 18");}
 @BeforeEach void setUp()throws Exception{
  String url=System.getenv("MEDICURIA_PROGRAMMES_TEST_JDBC_URL");
  var ads=new DriverManagerDataSource(url,System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_PASSWORD"));admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+R+"') THEN CREATE ROLE "+R+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+PW+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes_fence CASCADE");admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){for(Path f:files.sorted().toList())s.execute(Files.readString(f));}
  var rds=new DriverManagerDataSource(url,R,PW);
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),Clock.systemUTC(),R);
  drawn=new DrawnSteps(db);reg=new Registers(db);settings=new FacilitySettings(db);
  maker=new Actor(UUID.randomUUID(),cell,facility,Perm.ALL);checker=new Actor(UUID.randomUUID(),cell,facility,Perm.ALL);
  clerk=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.SURVEILLANCE_READ,Perm.SURVEILLANCE_COMMAND));
  reader=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.SURVEILLANCE_READ));
 }

 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> b(Reply r){return (Map<String,Object>)r.body();}
 static long v(Map<String,Object> m){return ((Number)m.get("version")).longValue();}
 interface Run{void run()throws Exception;}
 static String code(Run r){try{r.run();return "NO_ERROR";}catch(Violation e){return e.code();}catch(Exception e){throw new AssertionError(e);}}
 @SuppressWarnings("unchecked") static List<Map<String,Object>> items(Map<String,Object> page){return (List<Map<String,Object>>)page.get("items");}
 long count(String sql,Object... args){return admin.queryForObject(sql,Long.class,args);}
 /** A synthetic MAL-F-P03 test order link made by another person (the source author). */
 UUID testOrder(UUID inFacility){
  UUID id=UUID.randomUUID();
  admin.update("INSERT INTO "+T+"care_links(id,cell_id,facility_id,page_id,patient_ref,kind,target_module,target_ref,test_code,status,reason,created_by) "+
   "VALUES(?,?,?,'MAL-F-P03',?,'LAB_ORDER','M11',?,'RDT','ACTIVE','Synthetic order',?)",id,cell,inFacility,UUID.randomUUID(),"ORD-"+id,author);
  return id;
 }
 UUID plan(){
  UUID id=UUID.randomUUID();
  admin.update("INSERT INTO "+T+"care_links(id,cell_id,facility_id,page_id,patient_ref,kind,target_module,target_ref,status,reason,created_by) "+
   "VALUES(?,?,?,'MAL-F-P07',?,'PRESCRIPTION','M08',?,'ACTIVE','Synthetic plan',?)",id,cell,facility,UUID.randomUUID(),"RX-"+id,author);
  return id;
 }

 @Test void drawnStepsWithSecondPersonAuditOutboxAndHistory(){
  UUID id=testOrder(facility);
  var list=items(drawn.list(reader,"mtest",0,25));
  assertEquals(1,list.size());assertEquals("NEW",list.getFirst().get("drawnStatus"));assertEquals(0L,((Number)list.getFirst().get("drawnVersion")).longValue());
  assertEquals("invalid_field",code(()->drawn.step(maker,k(),"mtest",id,"a0",new DrawnSteps.DrawnStep(0L,null))),"Record result needs a reason");
  assertEquals("invalid_transition",code(()->drawn.step(checker,k(),"mtest",id,"a1",new DrawnSteps.DrawnStep(0L,null))),"Verify before Record is refused");
  UUID key=k();var q=new DrawnSteps.DrawnStep(0L,"RDT positive, read at 15 minutes");
  var rec=b(drawn.step(maker,key,"mtest",id,"a0",q));
  assertEquals("PENDING",rec.get("status"));assertEquals(1L,v(rec));
  assertEquals(String.valueOf(rec.get("id")),String.valueOf(b(drawn.step(maker,key,"mtest",id,"a0",q)).get("id")),"a retry after a lost reply is not a second step");
  assertEquals("stale_version",code(()->drawn.step(checker,k(),"mtest",id,"a1",new DrawnSteps.DrawnStep(0L,null))));
  assertEquals("second_person_required",code(()->drawn.step(maker,k(),"mtest",id,"a1",new DrawnSteps.DrawnStep(1L,null))),"the maker does not verify their own result");
  var authorActor=new Actor(author,cell,facility,Perm.ALL);
  assertEquals("second_person_required",code(()->drawn.step(authorActor,k(),"mtest",id,"a1",new DrawnSteps.DrawnStep(1L,null))),"nor does the author of the order");
  assertEquals("permission_denied",code(()->drawn.step(clerk,k(),"mtest",id,"a1",new DrawnSteps.DrawnStep(1L,null))));
  var ok=b(drawn.step(checker,k(),"mtest",id,"a1",new DrawnSteps.DrawnStep(1L,null)));
  assertEquals("DONE",ok.get("status"));assertEquals(checker.id().toString(),String.valueOf(ok.get("verifiedBy")));
  assertEquals(2L,count("SELECT count(*) FROM "+T+"audit_events WHERE aggregate_id=? AND aggregate_type='DRAWN_SIGNOFF'",id));
  assertEquals(2L,count("SELECT count(*) FROM "+T+"outbox WHERE aggregate_id=?",id));
  assertEquals(2L,count("SELECT count(*) FROM "+T+"programme_register_steps WHERE record_id=?",id));
  assertEquals(1L,count("SELECT version FROM "+T+"care_links WHERE id=?",id),"the source link is not changed");
  @SuppressWarnings("unchecked") var steps=(List<Map<String,Object>>)drawn.history(reader,"mtest",id).get("steps");
  assertEquals(List.of("a0","a1"),steps.stream().map(s->s.get("step")).toList());
  assertEquals("not_found",code(()->drawn.step(maker,k(),"mtest",id,"a9",new DrawnSteps.DrawnStep(2L,null))));
  assertEquals("not_found",code(()->drawn.step(maker,k(),"plan",id,"a0",new DrawnSteps.DrawnStep(0L,null))),"a link of another page is not this screen's record");
 }

 /** An approved notifiable disease of this hospital (synthetic). */
 void approved(String condition){
  var sur=new Surveillance(db,null,"");
  var c=b(sur.proposeCondition(maker,k(),new Surveillance.ConditionRequest(condition,"Synthetic disease","Maladie synthétique","DEF-1",List.of("SYN-suspected"),24,List.of("MAL"),"APP-SYN","Synthetic condition")));
  sur.decideCondition(checker,k(),UUID.fromString(String.valueOf(c.get("id"))),new Surveillance.Decision(v(c),true,"Synthetic approval"));
 }
 long cases(){return count("SELECT count(*) FROM "+T+"sur_cases WHERE facility_id=?",facility);}

 @Test void makeACaseOnTheSignalListOpensTheCaseOnce(){
  approved("SYN-COND");UUID patient=UUID.randomUUID();
  var line=b(reg.create(clerk,k(),"signals",new Registers.RegisterEntry(Map.of("source","MANUAL","signal","Synthetic cluster","patientRef",patient.toString(),"when","2026-01-10"))));
  UUID id=UUID.fromString(String.valueOf(line.get("id"))),key=k();
  assertEquals("invalid_field",code(()->reg.step(clerk,k(),"signals",id,"a0",new Registers.RegisterStep(1L,null))),"the disease is asked, never guessed");
  assertEquals("condition_not_approved",code(()->reg.step(clerk,k(),"signals",id,"a0",new Registers.RegisterStep(1L,null,null,null,null,null,"NOT-APPROVED"))));
  assertEquals("NEW",admin.queryForObject("SELECT status FROM "+T+"prog_reg_signals WHERE id=?",String.class,id),"a refused case leaves the line as it was");
  var q=new Registers.RegisterStep(1L,null,null,null,null,null,"SYN-COND");
  var done=b(reg.step(clerk,key,"signals",id,"a0",q));
  assertEquals("DONE",done.get("status"));assertEquals(1L,cases());
  assertEquals(String.valueOf(done.get("caseId")),String.valueOf(b(reg.step(clerk,key,"signals",id,"a0",q)).get("caseId")),"a retry after a lost reply is the same case");
  assertEquals("stale_version",code(()->reg.step(clerk,k(),"signals",id,"a0",q)),"a second press makes no second case");
  assertEquals(1L,cases());
  assertEquals(patient,admin.queryForObject("SELECT patient_ref FROM "+T+"sur_cases WHERE facility_id=?",UUID.class,facility));
  assertEquals("permission_denied",code(()->reg.step(reader,k(),"signals",id,"a0",q)));
 }

 @Test void reviewAndNotifyOnALaboratoryResultOpensTheCaseOnce(){
  approved("SYN-COND");UUID id=UUID.randomUUID(),patient=UUID.randomUUID(),key=k();
  admin.update("INSERT INTO "+T+"care_links(id,cell_id,facility_id,page_id,patient_ref,kind,target_module,target_ref,target_version,event_id,test_code,status,reason,created_by) "+
   "VALUES(?,?,?,'MAL-F-P04',?,'LAB_RESULT','M11',?,1,?,'RDT','ACTIVE','Synthetic result',?)",id,cell,facility,patient,"RES-"+id,UUID.randomUUID(),author);
  assertEquals("invalid_field",code(()->drawn.step(clerk,k(),"labreview",id,"a0",new DrawnSteps.DrawnStep(0L,null))));
  var q=new DrawnSteps.DrawnStep(0L,null,null,null,null,"SYN-COND");
  var done=b(drawn.step(clerk,key,"labreview",id,"a0",q));
  assertEquals("DONE",done.get("status"));assertNotNull(done.get("caseId"));assertEquals(1L,cases());
  drawn.step(clerk,key,"labreview",id,"a0",q);
  assertEquals("stale_version",code(()->drawn.step(clerk,k(),"labreview",id,"a0",q)));
  assertEquals(1L,cases());
 }

 @Test void theDatabaseRefusesUndrawnTransitionsAndAnotherFacilitySeesNothing(){
  UUID id=testOrder(facility);
  drawn.step(maker,k(),"mtest",id,"a0",new DrawnSteps.DrawnStep(0L,"Result read"));
  assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("UPDATE "+T+"programme_signoffs SET status='REJECTED',version=version+1 WHERE record_id=?",id)));
  assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("UPDATE "+T+"programme_signoffs SET status='DONE',verified_by=maker_by,version=version+1 WHERE record_id=?",id)),
   "the maker cannot be the verifier unless the row allows one person");
  assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("DELETE FROM "+T+"programme_signoffs WHERE record_id=?",id)));
  assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("INSERT INTO "+T+"programme_signoffs(id,cell_id,facility_id,screen,record_id,source_author,status,single_person_allowed,maker_by,last_step,last_by) VALUES(?,?,?,'plan',?,?,'REJECTED',false,?,'a0',?)",
   UUID.randomUUID(),cell,facility,UUID.randomUUID(),author,maker.id(),maker.id())),"plan has no Reject step");
  var other=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.ALL);
  assertEquals(0,items(drawn.list(other,"mtest",0,25)).size());
  assertEquals("not_found",code(()->drawn.step(other,k(),"mtest",id,"a1",new DrawnSteps.DrawnStep(1L,null))));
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
  loosen("register_single_person_verify",1L,"One laboratory officer on site");
  UUID id=testOrder(facility);
  assertEquals(Boolean.TRUE,b(drawn.step(maker,k(),"mtest",id,"a0",new DrawnSteps.DrawnStep(0L,"Result read"))).get("singlePersonAllowed"));
  assertEquals("DONE",b(drawn.step(maker,k(),"mtest",id,"a1",new DrawnSteps.DrawnStep(1L,null))).get("status"));
 }

 @Test void correctionsAreAppendOnlyAndOnlyOnSignedRecords(){
  UUID p=plan();
  assertEquals("invalid_transition",code(()->drawn.correct(clerk,k(),"plan",p,new DrawnSteps.Correction("Wrong dose band written"))),"an unsigned plan is not corrected");
  drawn.step(clerk,k(),"plan",p,"a0",new DrawnSteps.DrawnStep(0L,null));
  assertEquals("invalid_field",code(()->drawn.correct(clerk,k(),"plan",p,new DrawnSteps.Correction(" "))));
  UUID key=k();var c=new DrawnSteps.Correction("Wrong dose band written");
  var first=b(drawn.correct(clerk,key,"plan",p,c));
  assertEquals(String.valueOf(first.get("id")),String.valueOf(b(drawn.correct(clerk,key,"plan",p,c)).get("id")),"a retry is not a second correction");
  drawn.correct(clerk,k(),"plan",p,new DrawnSteps.Correction("Weight re-entered"));
  assertEquals(2L,count("SELECT count(*) FROM "+T+"programme_corrections WHERE record_id=?",p));
  assertThrows(DataAccessException.class,()->db.scoped(clerk,()->db.jdbc.update("UPDATE "+T+"programme_corrections SET reason='x' WHERE record_id=?",p)));
  assertThrows(DataAccessException.class,()->db.scoped(clerk,()->db.jdbc.update("DELETE FROM "+T+"programme_corrections WHERE record_id=?",p)));
  @SuppressWarnings("unchecked") var corr=(List<Map<String,Object>>)drawn.history(reader,"plan",p).get("corrections");
  assertEquals(2,corr.size());
  assertEquals("not_found",code(()->drawn.correct(clerk,k(),"plan",UUID.randomUUID(),c)));
  assertEquals("not_found",code(()->drawn.correct(clerk,k(),"severe",p,c)),"severe has no correction drawn");
  assertEquals("permission_denied",code(()->drawn.correct(reader,k(),"plan",p,c)));
  // A register record (V097) is corrected once its drawn step made it DONE.
  var f=b(reg.create(clerk,k(),"fever",new Registers.RegisterEntry(Map.of("patientRef",UUID.randomUUID().toString(),"temperature","38.4","feverDays",1,"risk","LOW"))));
  UUID fid=UUID.fromString(String.valueOf(f.get("id")));
  assertEquals("invalid_transition",code(()->drawn.correct(clerk,k(),"fever",fid,c)));
  reg.step(clerk,k(),"fever",fid,"a0",new Registers.RegisterStep(1L,null));
  assertEquals(201,drawn.correct(clerk,k(),"fever",fid,new DrawnSteps.Correction("Temperature was axillary")).status());
 }

 UUID malCase(String condition,boolean mal){
  admin.update("INSERT INTO "+T+"sur_conditions(id,cell_id,facility_id,code,revision,status,label_en,label_fr,definition_version,classifications,notify_within_hours,programmes,approval_ref,created_by,approved_by,reason) "+
   "VALUES(?,?,?,?,1,'ACTIVE',?,?,'DEF-SYN',ARRAY['confirmed'],24,?,'APP-SYN',?,?,'Synthetic condition')",UUID.randomUUID(),cell,facility,condition,condition,condition,mal?new String[]{"MAL"}:new String[]{},UUID.randomUUID(),UUID.randomUUID());
  UUID id=UUID.randomUUID();
  admin.update("INSERT INTO "+T+"sur_cases(id,cell_id,facility_id,condition_code,episode_ref,patient_ref,synthetic,state,classification,definition_version,first_observed_at,created_by) "+
   "VALUES(?,?,?,?,?,?,true,'confirmed','confirmed','DEF-SYN',clock_timestamp(),?)",id,cell,facility,condition,"EP-"+id,UUID.randomUUID(),author);
  return id;
 }

 @Test void surveillanceCasesFollowTheirDrawnStepsAndOnlyMalariaCasesAreClassifiedHere(){
  UUID mal=malCase("MAL",true),cholera=malCase("CHOLERA",false);
  assertEquals(List.of(mal.toString()),items(drawn.list(reader,"classify",0,25)).stream().map(r->String.valueOf(r.get("id"))).toList(),"classify lists MAL cases only");
  assertEquals(2,items(drawn.list(reader,"caselist",0,25)).size());
  assertEquals("OPEN",items(drawn.list(reader,"mcase",0,25)).getFirst().get("drawnStatus"));
  drawn.step(maker,k(),"classify",mal,"a0",new DrawnSteps.DrawnStep(0L,null));
  assertEquals("NEW",b(drawn.step(maker,k(),"classify",mal,"a2",new DrawnSteps.DrawnStep(1L,"Wrong case definition used"))).get("status"),"sent back");
  drawn.step(maker,k(),"classify",mal,"a0",new DrawnSteps.DrawnStep(2L,null));
  assertEquals("second_person_required",code(()->drawn.step(maker,k(),"classify",mal,"a1",new DrawnSteps.DrawnStep(3L,null))));
  assertEquals("OK",b(drawn.step(checker,k(),"classify",mal,"a1",new DrawnSteps.DrawnStep(3L,null))).get("status"));
  assertEquals("not_found",code(()->drawn.step(maker,k(),"classify",cholera,"a0",new DrawnSteps.DrawnStep(0L,null))));
  assertEquals("invalid_field",code(()->drawn.step(clerk,k(),"mcase",mal,"a0",new DrawnSteps.DrawnStep(0L,null))),"closing an episode needs a reason");
  assertEquals("CLOSED",b(drawn.step(clerk,k(),"mcase",mal,"a0",new DrawnSteps.DrawnStep(0L,"Treatment completed, cured"))).get("status"));
  assertEquals("confirmed",admin.queryForObject("SELECT state FROM "+T+"sur_cases WHERE id=?",String.class,mal),"the case itself is not changed");
  assertEquals(201,drawn.correct(clerk,k(),"caselist",cholera,new DrawnSteps.Correction("Residence area was misspelt")).status());
  assertEquals("CLOSED",b(drawn.step(clerk,k(),"caselist",cholera,"a1",new DrawnSteps.DrawnStep(0L,"Follow-up finished"))).get("status"));
  assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("UPDATE "+T+"programme_signoffs SET status='OK',version=version+1 WHERE screen='mcase' AND record_id=?",mal)));
 }

 @Test void uhcRenewalAndEligibilityConfirmationUseTheCoveragePermissions(){
  UUID app=UUID.randomUUID();
  admin.update("INSERT INTO "+T+"applications(id,cell_id,facility_id,kind,patient_ref,scheme_ref,subject,status,created_by) VALUES(?,?,?,'CONTRIBUTION',?,'CSU','Yearly contribution','SUBMITTED',?)",app,cell,facility,UUID.randomUUID(),author);
  UUID call=UUID.randomUUID();
  admin.update("INSERT INTO "+T+"uhc_adapter_calls(id,cell_id,facility_id,kind,source_ref,subject_ref,request_digest,outcome,result_code,actor_id,command_id) VALUES(?,?,?,'ELIGIBILITY','PAYER',?,?,'COVERED','answered',?,?)",
   call,cell,facility,UUID.randomUUID(),"c".repeat(64),author,UUID.randomUUID());
  assertEquals("permission_denied",code(()->drawn.step(clerk,k(),"renew",app,"a0",new DrawnSteps.DrawnStep(0L,"Paid at the cash desk"))),"a surveillance clerk does not record UHC renewals");
  var uhc=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.COVERAGE_READ,Perm.COVERAGE_COMMAND));
  assertEquals("invalid_field",code(()->drawn.step(uhc,k(),"renew",app,"a0",new DrawnSteps.DrawnStep(0L,null))));
  assertEquals("DONE",b(drawn.step(uhc,k(),"renew",app,"a0",new DrawnSteps.DrawnStep(0L,"Paid at the cash desk"))).get("status"));
  assertEquals("DONE",b(drawn.step(uhc,k(),"check",call,"a0",new DrawnSteps.DrawnStep(0L,null))).get("status"));
  assertEquals("invalid_transition",code(()->drawn.step(uhc,k(),"check",call,"a0",new DrawnSteps.DrawnStep(1L,null))));
  assertEquals(1,items(drawn.list(uhc,"check",0,25)).size());
  assertEquals("permission_denied",code(()->drawn.list(reader,"check",0,25)));
 }
}
