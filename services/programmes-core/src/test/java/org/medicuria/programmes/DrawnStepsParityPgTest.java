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
import java.time.LocalDate;
import java.time.ZoneOffset;
import tools.jackson.databind.json.JsonMapper;

/**
 * Drawn steps added by V102 (parity 2026-12-19): reconciliation runs and reports to an outside body held in PENDING_OWNER_APPROVAL (DrawnSteps) on a disposable PostgreSQL 18.6 with the restricted runtime role and forced row level
 * security: the drawn steps only, version 0 before the first step, a second person who is neither the maker nor the source author (unless the
 * single-person setting is stamped on the row), idempotent replay, audit and outbox in the same transaction, the source record left unchanged, the
 * database refusing an undrawn transition, append-only corrections only on signed records, and facility isolation. Opt-in:
 * MEDICURIA_PROGRAMMES_PG_TEST=1. All records are SYNTHETIC.
 */
class DrawnStepsParityPgTest {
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

 UUID recon(){UUID id=UUID.randomUUID();
  admin.update("INSERT INTO "+T+"reconciliation_runs(id,cell_id,facility_id,dataset,period_start,period_end,automatic,status,local_count,local_watermark,created_by) "+
   "VALUES(?,?,?,'idsr.weekly',now()-interval '7 days',now(),false,'MISMATCH',3,'w1',?)",id,cell,facility,author);return id;}
 UUID roster(){UUID id=UUID.randomUUID();
  admin.update("INSERT INTO "+T+"sur_report_roster(id,cell_id,facility_id,report_code,org_unit,period_start,period_end,due_at,conditions,created_by,reason) "+
   "VALUES(?,?,?,'IDSR-W',?,current_date-7,current_date,now()+interval '1 day',ARRAY['MAL'],?,'Synthetic roster')",id,cell,facility,"OU-"+id.toString().substring(0,8),author);return id;}

 @Test void reconciliationExplainThenClose(){
  UUID id=recon();
  assertEquals("invalid_field",code(()->drawn.step(maker,k(),"recon",id,"a0",new DrawnSteps.DrawnStep(0L,null))),"Explain needs a reason");
  var r=b(drawn.step(maker,k(),"recon",id,"a0",new DrawnSteps.DrawnStep(0L,"Late district upload")));
  assertEquals("OPEN",r.get("status"));
  assertEquals("CLOSED",b(drawn.step(maker,k(),"recon",id,"a1",new DrawnSteps.DrawnStep(1L,null))).get("status"));
  assertEquals("MISMATCH",admin.queryForObject("SELECT status FROM "+T+"reconciliation_runs WHERE id=?",String.class,id),"source unchanged");
 }

 @Test void outsideReportSendIsHeldForTheOwnerAndTransmitsNothing(){
  UUID id=roster();
  assertEquals("PENDING",b(drawn.step(maker,k(),"idsr",id,"a0",new DrawnSteps.DrawnStep(0L,null))).get("status"));
  assertEquals("second_person_required",code(()->drawn.step(maker,k(),"idsr",id,"a1",new DrawnSteps.DrawnStep(1L,null))));
  UUID cmd=k();
  var held=b(drawn.step(checker,cmd,"idsr",id,"a1",new DrawnSteps.DrawnStep(1L,null)));
  assertEquals(DrawnSteps.HELD,held.get("status"));
  assertEquals(DrawnSteps.HELD,b(drawn.step(checker,cmd,"idsr",id,"a1",new DrawnSteps.DrawnStep(1L,null))).get("status"),"replay makes no duplicate");
  assertEquals(1L,count("SELECT count(*) FROM "+T+"programme_register_steps WHERE record_id=? AND step='a1'",id));
  assertEquals("invalid_transition",code(()->drawn.step(checker,k(),"idsr",id,"a2",new DrawnSteps.DrawnStep(2L,"receipt"))),"never SENT by this service");
  assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("UPDATE "+T+"programme_signoffs SET status='SENT',version=version+1 WHERE record_id=?",id)),"database refuses SENT that nobody wrote");
  // It is Sent only once a person writes who sent it, when and by which way.
  assertEquals("invalid_field",code(()->drawn.step(maker,k(),"idsr",id,"sent",new DrawnSteps.DrawnStep(2L,null))));
  assertEquals("invalid_field",code(()->drawn.step(maker,k(),"idsr",id,"sent",new DrawnSteps.DrawnStep(2L,null,"Records office",LocalDate.now(ZoneOffset.UTC).plusDays(3).toString(),"PAPER"))),"not in the future");
  assertEquals("invalid_field",code(()->drawn.step(maker,k(),"idsr",id,"sent",new DrawnSteps.DrawnStep(2L,null,"Records office",LocalDate.now(ZoneOffset.UTC).toString(),"PIGEON"))));
  var sent=b(drawn.step(maker,k(),"idsr",id,"sent",new DrawnSteps.DrawnStep(2L,null,"Records office",LocalDate.now(ZoneOffset.UTC).toString(),"PAPER")));
  assertEquals("SENT",sent.get("status"));assertEquals("Records office",sent.get("sentBy"));assertEquals("PAPER",sent.get("sentWay"));
  assertEquals("Records office",items(drawn.list(maker,"idsr",0,100)).getFirst().get("drawnSentBy"));
  var again=b(drawn.step(maker,k(),"idsr",id,"a3",new DrawnSteps.DrawnStep(3L,"The district asks for a correction")));
  assertEquals("NEW",again.get("status"));assertNull(again.get("sentWay"),"a report to correct is not sent any more");
  var other=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.ALL);
  assertEquals("not_found",code(()->drawn.step(other,k(),"idsr",id,"a0",new DrawnSteps.DrawnStep(0L,null))),"another facility does not see it");
 }

 UUID dueRoster(String due){UUID id=UUID.randomUUID();
  admin.update("INSERT INTO "+T+"sur_report_roster(id,cell_id,facility_id,report_code,org_unit,period_start,period_end,due_at,conditions,created_by,reason) "+
   "VALUES(?,?,?,'IDSR-W',?,current_date-14,current_date-7,now()+?::interval,ARRAY['MAL'],?,'Synthetic roster')",id,cell,facility,"OU-"+id.toString().substring(0,8),due,author);return id;}

 @Test void idsrMissingReportStartsInAlertOnlyWhenReallyMissing(){
  UUID late=dueRoster("-1 day"),onTime=dueRoster("1 day");
  var page=drawn.list(maker,"idsr",0,100);
  var lateRow=items(page).stream().filter(r->late.toString().equals(String.valueOf(r.get("id")))).findFirst().orElseThrow();
  assertEquals("ALERT",lateRow.get("drawnStatus"));
  var r=b(drawn.step(maker,k(),"idsr",late,"a4",new DrawnSteps.DrawnStep(0L,"Sent late, data now complete")));
  assertEquals("PENDING",r.get("status"));assertEquals("ALERT",r.get("startStatus"));
  assertEquals("invalid_transition",code(()->drawn.step(maker,k(),"idsr",onTime,"a4",new DrawnSteps.DrawnStep(0L,"not missing"))));
  assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("INSERT INTO "+T+"programme_signoffs(id,cell_id,facility_id,screen,record_id,source_author,status,start_status,single_person_allowed,maker_by,last_step,last_by) VALUES(?,?,?,'idsr',?,?,'PENDING','ALERT',false,?,'a4',?)",
   UUID.randomUUID(),cell,facility,onTime,author,maker.id(),maker.id())),"the database refuses an Alert start on a report that is not missing");
 }

 @Test void keyedRecordsAreAppendOnlyAndStartOnlyInDrawnStates(){
  UUID rec=UUID.randomUUID();
  db.scoped(maker,()->db.jdbc.update("INSERT INTO "+T+"programme_keyed_records(id,cell_id,facility_id,screen,record_key,snapshot,created_by) VALUES(?,?,?,'mover','2026-11','{\"period\":\"2026-11\"}'::jsonb,?)",rec,cell,facility,maker.id()));
  assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("UPDATE "+T+"programme_keyed_records SET record_key='x' WHERE id=?",rec)));
  assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("DELETE FROM "+T+"programme_keyed_records WHERE id=?",rec)));
  assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("INSERT INTO "+T+"programme_signoffs(id,cell_id,facility_id,screen,record_id,source_author,status,start_status,single_person_allowed,maker_by,last_step,last_by) VALUES(?,?,?,'mover',?,?,'CLOSED','ALERT',false,?,'a0',?)",
   UUID.randomUUID(),cell,facility,rec,maker.id(),maker.id(),maker.id())),"mover has no Alert start");
  db.scoped(maker,()->db.jdbc.update("INSERT INTO "+T+"programme_signoffs(id,cell_id,facility_id,screen,record_id,source_author,status,start_status,single_person_allowed,maker_by,last_step,last_by) VALUES(?,?,?,'mover',?,?,'CLOSED','OPEN',false,?,'a0',?)",
   UUID.randomUUID(),cell,facility,rec,maker.id(),maker.id(),maker.id()));
  var other=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.ALL);
  assertEquals(0L,(long)db.scoped(other,()->db.jdbc.queryForObject("SELECT count(*) FROM "+T+"programme_keyed_records",Long.class)),"another facility sees none");
 }

 @Test void policyResumeIsANewActiveRevisionBySomeoneElse(){
  var g=new Governance(db,null,null,"");
  String ds=Domain.DATASETS.keySet().stream().filter(d->Domain.DATASETS.get(d).outbound()).sorted().findFirst().orElseThrow();
  var p=b(g.createPolicy(maker,k(),new Governance.PolicyRequest(ds,"PUBLIC_HEALTH","STATUTORY","LAW-SYN-1","OHN","phi",List.copyOf(Domain.dataset(ds).fields()),"RET-SYN-1","APP-SYN-1",LocalDate.now(ZoneOffset.UTC).minusDays(2),null,"Synthetic policy")));
  UUID id=UUID.fromString(String.valueOf(p.get("id")));
  g.decidePolicy(checker,k(),id,new Governance.Decision(1L,true,"Synthetic approval"));
  g.stopPolicy(checker,k(),id,new Governance.Decision(2L,false,"Synthetic pause"));
  assertEquals("invalid_field",code(()->g.resumePolicy(checker,k(),id,new Governance.Revise(3L,null))),"Resume needs a reason");
  assertEquals("second_person_required",code(()->g.resumePolicy(maker,k(),id,new Governance.Revise(3L,"resume"))));
  UUID cmd=k();
  var r=b(g.resumePolicy(checker,cmd,id,new Governance.Revise(3L,"District asked to resume")));
  assertEquals("ACTIVE",r.get("status"));assertEquals(2,((Number)r.get("revision")).intValue());
  assertEquals(String.valueOf(r.get("id")),String.valueOf(b(g.resumePolicy(checker,cmd,id,new Governance.Revise(3L,"District asked to resume"))).get("id")),"replay makes no duplicate");
  assertEquals("RETIRED",admin.queryForObject("SELECT status FROM "+T+"sharing_policies WHERE id=?",String.class,id),"the retired revision stays retired");
  assertEquals("invalid_transition",code(()->g.resumePolicy(checker,k(),id,new Governance.Revise(3L,"again"))));
 }

 @Test void keyedMonthlyBreakdownClosesThePeriodOnceAndKeepsTheRowAsSeen(){
  admin.update("INSERT INTO "+T+"sur_conditions(id,cell_id,facility_id,code,revision,status,label_en,label_fr,definition_version,classifications,notify_within_hours,programmes,approval_ref,created_by,approved_by,reason) "+
   "VALUES(?,?,?,'MAL',1,'ACTIVE','MAL','MAL','DEF-SYN',ARRAY['confirmed'],24,ARRAY['MAL'],'APP-SYN',?,?,'Synthetic condition')",UUID.randomUUID(),cell,facility,UUID.randomUUID(),UUID.randomUUID());
  admin.update("INSERT INTO "+T+"sur_cases(id,cell_id,facility_id,condition_code,episode_ref,patient_ref,synthetic,state,classification,definition_version,first_observed_at,created_by) "+
   "VALUES(?,?,?,'MAL','EP-SYN',?,true,'confirmed','confirmed','DEF-SYN',clock_timestamp(),?)",UUID.randomUUID(),cell,facility,UUID.randomUUID(),author);
  var keyed=new KeyedSteps(db);keyed.overviews=new ProgrammeOverviews(db);
  @SuppressWarnings("unchecked") var row=((List<Map<String,Object>>)keyed.list(maker,"mover").get("items")).getFirst();
  String key=String.valueOf(row.get("drawnKey"));
  assertEquals("OPEN",row.get("drawnStatus"));assertEquals(0L,((Number)row.get("drawnVersion")).longValue());
  assertEquals("not_found",code(()->keyed.step(maker,k(),"mover","a0",new KeyedSteps.KeyedStep("1999-01",0L,null))),"only a row the page shows");
  UUID cmd=k();
  assertEquals("CLOSED",b(keyed.step(maker,cmd,"mover","a0",new KeyedSteps.KeyedStep(key,0L,null))).get("status"));
  assertEquals("CLOSED",b(keyed.step(maker,cmd,"mover","a0",new KeyedSteps.KeyedStep(key,0L,null))).get("status"),"replay");
  assertEquals(1L,count("SELECT count(*) FROM "+T+"programme_keyed_records WHERE screen='mover' AND record_key=?",key));
  assertEquals("stale_version",code(()->keyed.step(maker,k(),"mover","a0",new KeyedSteps.KeyedStep(key,0L,null))));
  @SuppressWarnings("unchecked") var again=((List<Map<String,Object>>)keyed.list(maker,"mover").get("items")).getFirst();
  assertEquals("CLOSED",again.get("drawnStatus"),"save and reload");
  assertEquals("permission_denied",code(()->keyed.step(reader,k(),"mover","a0",new KeyedSteps.KeyedStep(key,1L,null))));
  assertTrue(count("SELECT count(*) FROM "+T+"outbox o JOIN "+T+"audit_events e ON e.event_id=o.event_id WHERE e.aggregate_type='DRAWN_SIGNOFF' AND e.command_id=?",cmd)==1L,"audit and outbox in the same transaction");
 }

 @Test void mappingChangeOnlyFromAnActiveVersion(){
  var g=new Governance(db,null,null,"");
  String ds=Domain.DATASETS.keySet().stream().filter(d->Domain.DATASETS.get(d).outbound()).sorted().findFirst().orElseThrow();
  String field=Domain.dataset(ds).fields().stream().sorted().findFirst().orElseThrow();
  var mp=b(g.createMapping(maker,k(),new Governance.MappingRequest(ds,field,"LOCAL","NATIONAL",LocalDate.now(ZoneOffset.UTC),"APP-SYN-1",List.of(new Governance.Line("A","1")),"Synthetic mapping")));
  UUID id=UUID.fromString(String.valueOf(mp.get("id")));
  assertEquals("invalid_transition",code(()->g.reviseMapping(maker,k(),id,new Governance.Revise(1L,"change"))),"a draft is changed by editing its own revision, not by Change");
  assertEquals("invalid_field",code(()->g.reviseMapping(maker,k(),id,new Governance.Revise(1L,null))),"Change needs a reason");
 }

 /** A valid synthetic value for each drawn field of a form register. */
 static Object sample(Registers.Field f){
  return switch(f.kind()){case PATIENT,REF->UUID.randomUUID().toString();case TEXT->"Synthetic "+f.name();case INT->"3";case TENTHS->"37.5";
   case DATE->LocalDate.now(ZoneOffset.UTC).minusDays(1).toString();case ENUM->f.options().getFirst();};
 }

 @Test void everyFormRegisterSavesReloadsAndTakesOnlyItsDrawnSteps(){
  for(var d:RegistersForms.defs()){
   Map<String,Object> v=new LinkedHashMap<>();for(var f:d.fields())v.put(f.name(),sample(f));
   UUID cmd=k();
   var made=b(reg.create(maker,cmd,d.name(),new Registers.RegisterEntry(v)));
   assertEquals(d.start(),made.get("status"),d.name());
   assertEquals(String.valueOf(made.get("id")),String.valueOf(b(reg.create(maker,cmd,d.name(),new Registers.RegisterEntry(v))).get("id")),d.name()+": replay makes no duplicate");
   UUID id=UUID.fromString(String.valueOf(made.get("id")));
   assertEquals(1L,items(reg.list(maker,d.name(),null,0,100)).size(),d.name()+": reload");
   // The step that keeps the hospital's own order changes no state and needs that order: aMalariaLineKeepsTheHospitalsOwnOrder tests it.
   var first=d.steps().values().stream().filter(x->x.from().contains(d.start())&&!x.id().equals(Registers.ORDER_STEP)).findFirst().orElseThrow();
   if(first.second())assertEquals("second_person_required",code(()->reg.step(maker,k(),d.name(),id,first.id(),new Registers.RegisterStep(1L,"Synthetic reason"))),d.name());
   // "Make a case" on the signal list opens a case, so it names a disease the hospital approved.
   boolean makesCase="signals".equals(d.name());
   if(makesCase)admin.update("INSERT INTO "+T+"sur_conditions(id,cell_id,facility_id,code,revision,status,label_en,label_fr,definition_version,classifications,notify_within_hours,programmes,approval_ref,created_by,approved_by,reason) "+
    "VALUES(?,?,?,'SYN-PARITY',1,'ACTIVE','Synthetic','Synthétique','DEF-SYN',ARRAY['confirmed'],24,ARRAY['MAL'],'APP-SYN',?,?,'Synthetic condition')",UUID.randomUUID(),cell,facility,UUID.randomUUID(),UUID.randomUUID());
   var r=b(reg.step(checker,k(),d.name(),id,first.id(),new Registers.RegisterStep(1L,"Synthetic reason",null,null,null,null,makesCase?"SYN-PARITY":null)));
   assertEquals(first.to(),r.get("status"),d.name());
   var other=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Perm.ALL);
   assertEquals(0,items(reg.list(other,d.name(),null,0,100)).size(),d.name()+": another facility sees none");
  }
 }

 @Test void aTypedReportIsReadyUntilAPersonWritesHowItWasSent(){
  for(var name:List.of("mreport","notify","idsr","access","expend")){
   var d=Registers.def(name);Map<String,Object> v=new LinkedHashMap<>();for(var f:d.fields())v.put(f.name(),sample(f));
   UUID id=UUID.fromString(String.valueOf(b(reg.create(maker,k(),name,new Registers.RegisterEntry(v))).get("id")));
   reg.step(maker,k(),name,id,"a0",new Registers.RegisterStep(1L,null));
   assertEquals("READY",b(reg.step(checker,k(),name,id,"a1",new Registers.RegisterStep(2L,null))).get("status"),name);
   assertEquals("invalid_transition",code(()->reg.step(maker,k(),name,id,"a2",new Registers.RegisterStep(3L,"receipt"))),name);
   assertEquals("invalid_field",code(()->reg.step(maker,k(),name,id,"sent",new Registers.RegisterStep(3L,null))),name);
   assertThrows(DataAccessException.class,()->db.scoped(maker,()->db.jdbc.update("UPDATE "+T+d.table()+" SET status='SENT',version=version+1 WHERE id=?",id)),name);
   var sent=b(reg.step(maker,k(),name,id,"sent",new Registers.RegisterStep(3L,null,"Records office",LocalDate.now(ZoneOffset.UTC).toString(),"EMAIL",null)));
   assertEquals("SENT",sent.get("status"),name);assertEquals("EMAIL",sent.get("sentWay"),name);
   assertEquals("DONE",b(reg.step(maker,k(),name,id,"a2",new Registers.RegisterStep(4L,"Receipt 12"))).get("status"),name);
  }
 }

 @Test void aMalariaLineKeepsTheHospitalsOwnOrder(){
  UUID patient=k(),order=k();
  for(var name:List.of("mtest","plan","severe")){
   var d=Registers.def(name);Map<String,Object> v=new LinkedHashMap<>();for(var f:d.fields())if(!f.name().equals("ownerRef"))v.put(f.name(),sample(f));
   v.put("patientRef",patient.toString());
   var made=b(reg.create(maker,k(),name,new Registers.RegisterEntry(v)));
   assertNull(made.get("ownerRef"),name+": no order yet, and the line says so");
   UUID id=UUID.fromString(String.valueOf(made.get("id")));
   assertEquals("invalid_field",code(()->reg.step(maker,k(),name,id,"order",new Registers.RegisterStep(1L,null))),name);
   reg.owners=(a,kind,ref,p)->OwnerRecords.Answer.ABSENT;
   assertEquals("owner_record_not_found",code(()->reg.step(maker,k(),name,id,"order",new Registers.RegisterStep(1L,null,null,null,null,order.toString()))),name);
   reg.owners=(a,kind,ref,p)->OwnerRecords.Answer.FOUND;
   var kept=b(reg.step(maker,k(),name,id,"order",new Registers.RegisterStep(1L,null,null,null,null,order.toString())));
   assertEquals(order.toString(),String.valueOf(kept.get("ownerRef")),name);assertEquals(made.get("status"),kept.get("status"),name);
   assertEquals("owner_record_linked",code(()->reg.step(maker,k(),name,id,"order",new Registers.RegisterStep(2L,null,null,null,null,k().toString()))),name+": kept once");
   reg.owners=null;
  }
 }

 @Test void formRegisterRefusesAMissingRequiredFieldAndAnUndrawnOption(){
  var d=RegistersForms.defs().stream().filter(x->x.name().equals("mtest")).findFirst().orElseThrow();
  assertEquals("invalid_field",code(()->reg.create(maker,k(),"mtest",new Registers.RegisterEntry(Map.of("patientRef",UUID.randomUUID().toString())))));
  Map<String,Object> v=new LinkedHashMap<>();for(var f:d.fields())v.put(f.name(),sample(f));v.put("test","ANYTHING");
  assertEquals("invalid_field",code(()->reg.create(maker,k(),"mtest",new Registers.RegisterEntry(v))));
  v.put("test",d.fields().get(1).options().getFirst());reg.create(maker,k(),"mtest",new Registers.RegisterEntry(v));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE "+T+"prog_reg_mtest SET status='DONE',version=version+1"),"the database allows only drawn transitions (NEW>DONE is not drawn)");
 }

 @Test void claimCorrectionOpensARevisionThroughTheRegisterStep(){
  var d=RegistersForms.defs().stream().filter(x->x.name().equals("claims2")).findFirst().orElseThrow();
  Map<String,Object> v=new LinkedHashMap<>();for(var f:d.fields())v.put(f.name(),sample(f));
  UUID id=UUID.fromString(String.valueOf(b(reg.create(maker,k(),"claims2",new Registers.RegisterEntry(v))).get("id")));
  assertEquals("DONE",b(reg.step(maker,k(),"claims2",id,"a0",new Registers.RegisterStep(1L,null))).get("status"));
  assertEquals("invalid_field",code(()->reg.step(maker,k(),"claims2",id,"a1",new Registers.RegisterStep(2L,null))),"Correct needs a reason");
  assertEquals("NEW",b(reg.step(maker,k(),"claims2",id,"a1",new Registers.RegisterStep(2L,"Wrong service code"))).get("status"));
  assertEquals(3L,count("SELECT count(*) FROM "+T+"programme_register_steps WHERE record_id=?",id),"create, invoice, correction kept");
 }
}
