package org.medicuria.programmes;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Connection;
import java.sql.Statement;
import java.sql.Timestamp;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.*;
import org.medicuria.programmes.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * Hospital statistician, area programmes, on real PostgreSQL 18.6 with the restricted runtime role and forced RLS. Opt-in: MEDICURIA_PROGRAMMES_PG_TEST=1.
 * Rows are written by the schema owner so each figure has a known answer. Every condition, code, case and report here is SYNTHETIC and approves nothing.
 */
class ProgrammeStatisticsPgIntegrationTest {
 static final String R="medicuria_programmes_runtime",PW="programmes-ci-only",T="medicuria_programmes.";
 static final Instant NOW=Instant.parse("2026-11-30T10:00:00Z");
 Db db;ProgrammeStatistics statistics;JdbcTemplate admin;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),other=UUID.randomUUID(),maker=UUID.randomUUID(),checker=UUID.randomUUID();
 Actor statistician,surveillanceReader,elsewhere;
 final List<UUID> secrets=new ArrayList<>();

 @BeforeAll static void env(){assumeTrue("1".equals(System.getenv("MEDICURIA_PROGRAMMES_PG_TEST")),"set MEDICURIA_PROGRAMMES_PG_TEST=1 with disposable PostgreSQL 18");}
 @BeforeEach void setUp()throws Exception{
  String url=System.getenv("MEDICURIA_PROGRAMMES_TEST_JDBC_URL");
  var ads=new DriverManagerDataSource(url,System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_USER"),System.getenv("MEDICURIA_PROGRAMMES_TEST_ADMIN_PASSWORD"));admin=new JdbcTemplate(ads);
  admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+R+"') THEN CREATE ROLE "+R+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+PW+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes_fence CASCADE");admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement();var files=Files.list(Path.of("db","migration"))){for(Path f:files.sorted().toList())s.execute(Files.readString(f));}
  var rds=new DriverManagerDataSource(url,R,PW);
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),Clock.fixed(NOW,ZoneOffset.UTC),R);
  statistics=new ProgrammeStatistics(db);
  statistician=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.STATISTICS_READ));
  surveillanceReader=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.SURVEILLANCE_READ));
  elsewhere=new Actor(UUID.randomUUID(),cell,other,Set.of(Perm.STATISTICS_READ));
 }
 static Timestamp at(String instant){return Timestamp.from(Instant.parse(instant));}
 static String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation e){return e.code();}}
 static String refused(Runnable r){var e=assertThrows(StatisticsReport.Refused.class,r::run);return e.status+" "+e.code;}
 void condition(UUID fac,String code,String programmes){
  admin.update("INSERT INTO "+T+"sur_conditions(id,cell_id,facility_id,code,revision,status,label_en,label_fr,definition_version,classifications,notify_within_hours,programmes,approval_ref,created_by,approved_by,reason) "+
   "VALUES(?,?,?,?,1,'ACTIVE','Synthetic condition','Affection synthétique','DEF-SYN-1','{SYN-confirmed,SYN-suspected}'::text[],24,?::text[],'APP-SYN-1',?,?,'Synthetic definition')",
   UUID.randomUUID(),cell,fac,code,programmes,maker,checker);
 }
 UUID sickCase(UUID fac,String condition,String state,String classification,String observed,Integer notifiedRevision){
  UUID id=UUID.randomUUID(),patient=UUID.randomUUID();secrets.add(id);secrets.add(patient);
  admin.update("INSERT INTO "+T+"sur_cases(id,cell_id,facility_id,condition_code,episode_ref,patient_ref,synthetic,state,classification,definition_version,first_observed_at,notified_revision,created_by) "+
   "VALUES(?,?,?,?,?,?,true,?,?,'DEF-SYN-1',?,?,?)",id,cell,fac,condition,"EP-"+id,patient,state,classification,at(observed),notifiedRevision,maker);
  return id;
 }
 void link(UUID caseId,String kind,String module){
  boolean lab=kind.startsWith("LAB");
  admin.update("INSERT INTO "+T+"care_links(id,cell_id,facility_id,page_id,case_id,patient_ref,kind,target_module,target_ref,target_version,test_code,event_id,status,reason,created_by) "+
   "VALUES(?,?,?,'MAL-F-P03',?,?,?,?,?,1,?,?,'ACTIVE','Synthetic link',?)",UUID.randomUUID(),cell,facility,caseId,UUID.randomUUID(),kind,module,"REF-"+UUID.randomUUID(),lab?"SYN-TEST":null,UUID.randomUUID(),maker);
 }
 void report(String periodStart,String due,String decided,Boolean zero){
  UUID roster=UUID.randomUUID();
  admin.update("INSERT INTO "+T+"sur_report_roster(id,cell_id,facility_id,report_code,org_unit,period_start,period_end,due_at,conditions,created_by,reason) "+
   "VALUES(?,?,?,'SYN-WEEKLY','SYN-UNIT',?::date,?::date+7,?,'{SYN-MAL}'::text[],?,'Synthetic roster')",roster,cell,facility,periodStart,periodStart,at(due),maker);
  if(decided!=null)admin.update("INSERT INTO "+T+"sur_report_revisions(id,cell_id,facility_id,roster_id,revision,status,completeness,zero_attestation,cells,total,watermark,reason,created_by,approved_by,decided_at) "+
   "VALUES(?,?,?,?,1,'SUBMITTED','COMPLETE',?,'{}'::jsonb,0,'synthetic-watermark','Synthetic report',?,?,?)",UUID.randomUUID(),cell,facility,roster,zero,maker,checker,at(decided));
 }
 void intervention(UUID list,String kind,String delivery,String status){
  boolean antenatal=kind.equals("ANTENATAL");
  admin.update("INSERT INTO "+T+"interventions(id,cell_id,facility_id,programme,kind,patient_ref,obstetric_episode_ref,campaign_round,product_code,quantity,unit,delivery_status,not_delivered_reason,"+
   "delivered_at,policy_version,code_list_id,status,event_id,synthetic,reason,created_by,voided_by,void_reason) VALUES(?,?,?,'MAL',?,?,?,?,'SYN-PRODUCT','1','unit',?,?,?,'POL-SYN-1',?,?,?,true,'Synthetic delivery',?,?,?)",
   UUID.randomUUID(),cell,facility,kind,antenatal?UUID.randomUUID():null,antenatal?"OB-SYN-1":null,antenatal?null:"ROUND-SYN-1",delivery,delivery.equals("DELIVERED")?null:"SYN_REFUSED",
   at("2026-11-15T09:00:00Z"),list,status,UUID.randomUUID(),maker,status.equals("VOIDED")?checker:null,status.equals("VOIDED")?"Synthetic void":null);
 }
 Map<String,Object> read(Actor a){return statistics.area(a,"programmes","2026-11-01","2026-11-30","UTC");}
 @SuppressWarnings("unchecked") static List<Map<String,Object>> list(Map<String,Object> body,String key){return (List<Map<String,Object>>)body.get(key);}
 static Map<String,Object> row(Map<String,Object> body,String indicator,Map<String,String> breakdown){
  var found=list(body,"rows").stream().filter(r->indicator.equals(r.get("indicator"))&&breakdown.equals(r.get("breakdown"))).toList();
  assertEquals(1,found.size(),indicator+" "+breakdown);
  return found.getFirst();
 }
 static String value(Map<String,Object> body,String indicator,Map<String,String> breakdown){return (String)row(body,indicator,breakdown).get("value");}
 static long quality(Map<String,Object> body,String key){return ((Number)list(body,"quality").stream().filter(q->key.equals(q.get("key"))).findFirst().orElseThrow().get("count")).longValue();}
 static List<Object> notCaptured(Map<String,Object> body){return list(body,"notCaptured").stream().map(x->x.get("key")).toList();}

 @Test void withNoApprovedConditionEveryCountIsZeroAndTheAnswerSaysWhy(){
  var body=read(statistician);
  for(var indicator:list(body,"indicators"))assertNotNull(row(body,(String)indicator.get("key"),Map.of()),"every indicator has a facility total");
  assertEquals("0",value(body,"programmes.cases_observed",Map.of()));assertEquals("OBSERVED",row(body,"programmes.cases_observed",Map.of()).get("status"));
  var rate=row(body,"programmes.reports_submitted_rate",Map.of());
  assertEquals("UNDEFINED",rate.get("status"));assertNull(rate.get("value"));assertEquals("0",rate.get("numerator"));assertEquals("0",rate.get("denominator"));
  assertTrue(notCaptured(body).contains("programmes.condition_list"));
  assertTrue(notCaptured(body).containsAll(List.of("programmes.programme_tags","programmes.malaria_tests_resulted","programmes.malaria_tests_positive")),"an unapproved list is said, not shown as zero");
  var keys=list(body,"indicators").stream().map(x->x.get("key")).toList();
  for(String k:List.of("programmes.malaria_tests_resulted","programmes.malaria_tests_positive","programmes.malaria_test_positivity_rate"))assertFalse(keys.contains(k),k+" has no row until its list is approved");
  for(var x:list(body,"notCaptured"))if(((String)x.get("key")).startsWith("programmes.malaria_")||x.get("key").equals("programmes.programme_tags"))assertEquals("NEEDS_HOSPITAL_DEFINITION",x.get("reason"));
  assertEquals("0",value(body,"programmes.cases_notified_acknowledged",Map.of()));assertEquals("0",value(body,"programmes.programme_cases_confirmed",Map.of()));
  assertEquals("0",value(body,"programmes.programme_cases_by_classification",Map.of()));assertEquals("0",value(body,"programmes.outcomes_reviewed",Map.of()));
  assertEquals("0",value(body,"programmes.programme_outcomes_reviewed",Map.of()));
  assertEquals("NEEDS_HOSPITAL_DEFINITION",list(body,"notCaptured").getLast().get("reason"));
  assertEquals("2026-11-30T10:00:00Z",body.get("cutoff"));
 }
 @Test void casesNotificationsReportsLinksOutcomesAndInterventionsAreCounted(){
  condition(facility,"SYN-MAL","{MAL}");condition(facility,"SYN-OTHER","{}");condition(other,"SYN-MAL","{MAL}");
  UUID a=sickCase(facility,"SYN-MAL","confirmed","SYN-confirmed","2026-11-10T08:00:00Z",1);
  sickCase(facility,"SYN-MAL","suspected","SYN-suspected","2026-11-20T08:00:00Z",null);
  sickCase(facility,"SYN-OTHER","under_review",null,"2026-11-29T20:00:00Z",null);
  sickCase(facility,"SYN-MAL","confirmed","SYN-confirmed","2026-10-15T08:00:00Z",null);
  sickCase(other,"SYN-MAL","confirmed","SYN-confirmed","2026-11-11T08:00:00Z",null);
  admin.update("INSERT INTO "+T+"sur_case_revisions(cell_id,facility_id,case_id,revision,action,state,classification,reason,actor_id,recorded_at) "+
   "VALUES(?,?,?,1,'NOTIFIED','confirmed','SYN-confirmed','Synthetic notification',?,?)",cell,facility,a,maker,at("2026-11-10T12:00:00Z"));
  link(a,"LAB_RESULT","M11");link(a,"PRESCRIPTION","M08");link(a,"DISPENSE","M13");
  admin.update("INSERT INTO "+T+"episode_outcomes(id,cell_id,facility_id,case_id,revision,outcome,attribution,outcome_date,status,reason,created_by,reviewed_by) "+
   "VALUES(?,?,?,?,1,'DIED','UNKNOWN','2026-11-12'::date,'REVIEWED','Synthetic outcome',?,?)",UUID.randomUUID(),cell,facility,a,maker,checker);
  report("2026-11-02","2026-11-09T00:00:00Z","2026-11-08T09:00:00Z",true);
  report("2026-11-09","2026-11-16T00:00:00Z","2026-11-18T09:00:00Z",null);
  report("2026-11-16","2026-11-23T00:00:00Z",null,null);
  UUID products=UUID.randomUUID();
  admin.update("INSERT INTO "+T+"code_lists(id,cell_id,facility_id,programme,purpose,revision,status,codes,approval_ref,created_by,approved_by,reason) "+
   "VALUES(?,?,?,'MAL','PRODUCT',1,'ACTIVE','{SYN-PRODUCT}'::text[],'APP-SYN-2',?,?,'Synthetic list')",products,cell,facility,maker,checker);
  intervention(products,"CAMPAIGN","DELIVERED","RECORDED");intervention(products,"CAMPAIGN","DELIVERED","RECORDED");
  intervention(products,"ANTENATAL","NOT_DELIVERED","RECORDED");intervention(products,"CAMPAIGN","DELIVERED","VOIDED");

  var body=read(statistician);
  assertFalse(notCaptured(body).contains("programmes.condition_list"));
  assertEquals("3",value(body,"programmes.cases_observed",Map.of()));
  assertEquals("2",value(body,"programmes.cases_observed",Map.of("code","SYN-MAL")));
  assertEquals("1",value(body,"programmes.cases_observed",Map.of("code","SYN-OTHER")));
  assertEquals("1",value(body,"programmes.cases_observed",Map.of("status","confirmed")));
  assertEquals("1",value(body,"programmes.cases_observed",Map.of("status","under_review")));
  assertEquals("1",value(body,"programmes.cases_observed",Map.of("category","SYN-suspected")));
  assertEquals("1",value(body,"programmes.cases_observed",Map.of("category","unclassified")));
  assertEquals("1",value(body,"programmes.cases_notified",Map.of()));
  assertEquals("1",value(body,"programmes.cases_notified",Map.of("code","SYN-MAL")));
  assertEquals("2",value(body,"programmes.notification_overdue",Map.of()),"the suspected case and the October case; the case observed last night is still inside its delay");
  assertEquals("3",value(body,"programmes.reports_expected",Map.of()));
  assertEquals("3",value(body,"programmes.reports_expected",Map.of("code","SYN-WEEKLY")));
  assertEquals("2",value(body,"programmes.reports_submitted",Map.of()));
  assertEquals("1",value(body,"programmes.reports_submitted_on_time",Map.of()));
  assertEquals("1",value(body,"programmes.reports_zero_attested",Map.of()));
  var rate=row(body,"programmes.reports_submitted_rate",Map.of());
  assertEquals("66.7",rate.get("value"));assertEquals("2",rate.get("numerator"));assertEquals("3",rate.get("denominator"));assertEquals("OBSERVED",rate.get("status"));
  assertEquals("33.3",value(body,"programmes.reports_on_time_rate",Map.of()));
  assertEquals("2",value(body,"programmes.programme_cases",Map.of()));
  assertEquals("2",value(body,"programmes.programme_cases",Map.of("category","MAL")));
  assertEquals("1",value(body,"programmes.cases_with_linked_lab_result",Map.of("category","MAL")));
  assertEquals("1",value(body,"programmes.cases_with_linked_treatment",Map.of()),"a prescription and a dispense on one case count that case once");
  assertEquals("0",value(body,"programmes.cases_with_linked_admission",Map.of()));
  assertEquals("1",value(body,"programmes.outcomes_died",Map.of()));
  assertEquals("1",value(body,"programmes.outcomes_died",Map.of("category","MAL")));
  assertEquals("2",value(body,"programmes.interventions_delivered",Map.of()),"a voided delivery is not counted");
  assertEquals("2",value(body,"programmes.interventions_delivered",Map.of("category","CAMPAIGN")));
  assertEquals("1",value(body,"programmes.interventions_not_delivered",Map.of("category","ANTENATAL")));
  assertEquals("2",value(body,"programmes.interventions_delivered",Map.of("product","SYN-PRODUCT")));
  assertEquals("1",value(body,"programmes.interventions_not_delivered",Map.of("product","SYN-PRODUCT")));
  assertFalse(notCaptured(body).contains("programmes.programme_tags"),"a condition is tagged with a programme");
  assertEquals("1",value(body,"programmes.programme_cases_confirmed",Map.of()),"the suspected case is not confirmed");
  assertEquals("1",value(body,"programmes.programme_cases_confirmed",Map.of("category","MAL")));
  assertEquals("2",value(body,"programmes.programme_cases_by_classification",Map.of()));
  assertEquals("1",value(body,"programmes.programme_cases_by_classification",Map.of("category","MAL","code","SYN-confirmed")));
  assertEquals("1",value(body,"programmes.programme_cases_by_classification",Map.of("category","MAL","code","SYN-suspected")));
  assertEquals("1",value(body,"programmes.outcomes_reviewed",Map.of()));
  assertEquals("1",value(body,"programmes.outcomes_reviewed",Map.of("outcome","DIED")));
  assertEquals("1",value(body,"programmes.programme_outcomes_reviewed",Map.of()));
  assertEquals("1",value(body,"programmes.programme_outcomes_reviewed",Map.of("category","MAL")));
  assertEquals("1",value(body,"programmes.programme_outcomes_reviewed",Map.of("category","MAL","outcome","DIED")));
  assertEquals("0",value(body,"programmes.cases_notified_acknowledged",Map.of()),"the synthetic notification has no exchange message, so nothing acknowledged it");
  assertEquals(0L,quality(body,"programmes.cases_under_review_over_7_days"));
  assertEquals(1L,quality(body,"programmes.reports_overdue"));
  assertEquals(6L,quality(body,"programmes.synthetic_records_in_period"));

  String text=JsonMapper.builder().build().writeValueAsString(body);
  for(UUID secret:secrets)assertFalse(text.contains(secret.toString()),"no case or patient identifier in the aggregates");
  for(String word:List.of("EP-","REF-","Synthetic notification","OB-SYN-1",maker.toString(),checker.toString()))assertFalse(text.contains(word),word);

  var away=read(elsewhere);
  assertEquals("1",value(away,"programmes.cases_observed",Map.of()),"the other facility sees its own case only");
  assertEquals("0",value(away,"programmes.reports_expected",Map.of()));assertEquals("0",value(away,"programmes.interventions_delivered",Map.of()));
 }
 /** An exchange message as the outbox keeps it: only the fields the figures read matter here. */
 UUID message(String dataset,String state,String observed,String payload){
  UUID event=UUID.randomUUID();
  admin.update("INSERT INTO "+T+"outbox_messages(event_id,cell_id,facility_id,dataset,schema_version,source_system,source_record_ref,aggregate_type,aggregate_ref,aggregate_version,operation,"+
   "observed_at,recorded_at,correlation_id,synthetic,payload,payload_digest,state,created_by) VALUES(?,?,?,?,'1.0.0','SYN',?,'synthetic',?,1,'upsert',?,?,?,true,?::jsonb,repeat('a',64),?,?)",
   event,cell,facility,dataset,"SRC-"+event,"AGG-"+event,at(observed),at(observed),UUID.randomUUID(),payload,state,maker);
  return event;
 }
 void notified(UUID caseId,int revision,UUID event){
  admin.update("INSERT INTO "+T+"sur_case_revisions(cell_id,facility_id,case_id,revision,action,state,classification,reason,event_id,actor_id,recorded_at) "+
   "VALUES(?,?,?,?,'NOTIFIED','confirmed','SYN-confirmed','Synthetic notification',?,?,?)",cell,facility,caseId,revision,event,maker,at("2026-11-10T12:00:00Z"));
 }
 void labResult(String test,String interpretation,String observed,String status){
  UUID event=message("clinical.diagnostic.verified.v1","queued",observed,"{\"test_code\":\""+test+"\",\"interpretation\":\""+interpretation+"\"}");
  admin.update("INSERT INTO "+T+"care_links(id,cell_id,facility_id,page_id,patient_ref,kind,target_module,target_ref,target_version,test_code,event_id,status,reason,created_by,withdrawn_by,withdraw_reason) "+
   "VALUES(?,?,?,'MAL-F-P04',?,'LAB_RESULT','M11',?,1,?,?,?,'Verified result from M11',?,?,?)",UUID.randomUUID(),cell,facility,UUID.randomUUID(),"RES-"+UUID.randomUUID(),test,event,status,maker,
   status.equals("WITHDRAWN")?maker:null,status.equals("WITHDRAWN")?"Superseded by a newer result version":null);
 }
 void codeList(String purpose,String codes){
  admin.update("INSERT INTO "+T+"code_lists(id,cell_id,facility_id,programme,purpose,revision,status,codes,approval_ref,created_by,approved_by,reason) "+
   "VALUES(?,?,?,'MAL',?,1,'ACTIVE',?::text[],'APP-SYN-3',?,?,'Synthetic list')",UUID.randomUUID(),cell,facility,purpose,codes,maker,checker);
 }
 @Test void aNotificationIsAcknowledgedOnlyWhenTheExchangeAnswered(){
  condition(facility,"SYN-MAL","{MAL}");
  UUID answered=sickCase(facility,"SYN-MAL","confirmed","SYN-confirmed","2026-11-10T08:00:00Z",1);
  UUID waiting=sickCase(facility,"SYN-MAL","confirmed","SYN-confirmed","2026-11-10T08:00:00Z",1);
  UUID refused=sickCase(facility,"SYN-MAL","confirmed","SYN-confirmed","2026-11-10T08:00:00Z",1);
  notified(answered,1,message("surveillance.case.notified.v1","applied","2026-11-10T08:00:00Z","{}"));
  notified(answered,2,message("surveillance.case.notified.v1","received","2026-11-10T08:00:00Z","{}"));
  notified(waiting,1,message("surveillance.case.notified.v1","queued","2026-11-10T08:00:00Z","{}"));
  notified(refused,1,message("surveillance.case.notified.v1","rejected","2026-11-10T08:00:00Z","{}"));
  var body=read(statistician);
  assertEquals("3",value(body,"programmes.cases_notified",Map.of()));
  assertEquals("1",value(body,"programmes.cases_notified_acknowledged",Map.of()),"two acknowledged notifications of one case count once; queued and rejected are not acknowledged");
  assertEquals("1",value(body,"programmes.cases_notified_acknowledged",Map.of("code","SYN-MAL")));
  assertEquals("0",value(read(elsewhere),"programmes.cases_notified_acknowledged",Map.of()));
 }
 @Test void malariaTestsAreCountedByTestAndResultCodeAndPositivesOnlyFromTheApprovedList(){
  codeList("TEST","{SYN-RDT,SYN-MICRO}");
  var listed=read(statistician);
  assertEquals("0",value(listed,"programmes.malaria_tests_resulted",Map.of()),"the test list is approved and no result came: a real zero");
  assertTrue(notCaptured(listed).contains("programmes.malaria_tests_positive"));assertFalse(notCaptured(listed).contains("programmes.malaria_tests_resulted"));

  labResult("SYN-RDT","SYN-POS","2026-11-05T09:00:00Z","ACTIVE");labResult("SYN-RDT","SYN-NEG","2026-11-06T09:00:00Z","ACTIVE");
  labResult("SYN-RDT","SYN-NEG","2026-11-07T09:00:00Z","ACTIVE");labResult("SYN-MICRO","SYN-POS","2026-11-08T09:00:00Z","ACTIVE");
  labResult("SYN-RDT","SYN-NEG","2026-11-09T09:00:00Z","WITHDRAWN");labResult("SYN-RDT","SYN-POS","2026-10-20T09:00:00Z","ACTIVE");
  var body=read(statistician);
  assertEquals("4",value(body,"programmes.malaria_tests_resulted",Map.of()),"a superseded result and an October result are not counted");
  assertEquals("3",value(body,"programmes.malaria_tests_resulted",Map.of("code","SYN-RDT")));
  assertEquals("1",value(body,"programmes.malaria_tests_resulted",Map.of("code","SYN-MICRO")));
  assertEquals("2",value(body,"programmes.malaria_tests_resulted",Map.of("outcome","SYN-POS")));
  assertEquals("2",value(body,"programmes.malaria_tests_resulted",Map.of("outcome","SYN-NEG")));
  assertTrue(notCaptured(body).contains("programmes.malaria_tests_positive"),"nobody approved which result codes are positive: no positive count, not a zero");
  assertFalse(list(body,"indicators").stream().anyMatch(x->x.get("key").equals("programmes.malaria_tests_positive")||x.get("key").equals("programmes.malaria_test_positivity_rate")));
  assertEquals(4L,quality(body,"programmes.synthetic_records_in_period"));

  // The hospital approves which result codes are positive through the ordinary two-person code-list route (V014 allows the POSITIVE_RESULT type).
  var care=new Care(db,null,null,null);
  var proposer=new Actor(maker,cell,facility,Set.of(Perm.SURVEILLANCE_COMMAND));
  var approver=new Actor(checker,cell,facility,Set.of(Perm.SURVEILLANCE_APPROVE));
  @SuppressWarnings("unchecked") var draft=(Map<String,Object>)care.proposeCodeList(proposer,UUID.randomUUID(),
   new Care.CodeListRequest("MAL","POSITIVE_RESULT",List.of("SYN-POS"),"APP-SYN-4","Synthetic positive result list")).body();
  assertEquals("DRAFT",draft.get("status"));
  assertTrue(notCaptured(read(statistician)).contains("programmes.malaria_tests_positive"),"a draft list decides nothing");
  assertEquals("second_person_required",code(()->care.decideCodeList(new Actor(maker,cell,facility,Set.of(Perm.SURVEILLANCE_APPROVE)),UUID.randomUUID(),UUID.fromString(String.valueOf(draft.get("id"))),
   new Care.CodeListDecision(((Number)draft.get("version")).longValue(),true,"Synthetic approval"))));
  care.decideCodeList(approver,UUID.randomUUID(),UUID.fromString(String.valueOf(draft.get("id"))),
   new Care.CodeListDecision(((Number)draft.get("version")).longValue(),true,"Synthetic approval"));
  var decided=read(statistician);
  assertFalse(notCaptured(decided).contains("programmes.malaria_tests_positive"));
  assertEquals("2",value(decided,"programmes.malaria_tests_positive",Map.of()));
  assertEquals("1",value(decided,"programmes.malaria_tests_positive",Map.of("code","SYN-RDT")));
  assertEquals("1",value(decided,"programmes.malaria_tests_positive",Map.of("code","SYN-MICRO")));
  var rate=row(decided,"programmes.malaria_test_positivity_rate",Map.of());
  assertEquals("50.0",rate.get("value"));assertEquals("2",rate.get("numerator"));assertEquals("4",rate.get("denominator"));assertEquals("OBSERVED",rate.get("status"));
  assertEquals("33.3",value(decided,"programmes.malaria_test_positivity_rate",Map.of("code","SYN-RDT")));
  assertEquals("100.0",value(decided,"programmes.malaria_test_positivity_rate",Map.of("code","SYN-MICRO")));
  assertTrue(notCaptured(read(elsewhere)).contains("programmes.malaria_tests_resulted"),"the other facility has approved no list and sees none of these results");
 }
 @Test void theReadNeedsItsOwnPermissionAndOpensNothingElse(){
  assertEquals("permission_denied",code(()->read(surveillanceReader)),"reading cases does not open the aggregates");
  assertEquals("permission_denied",code(()->statistics.areas(surveillanceReader)));
  assertEquals("permission_denied",code(()->new Surveillance(db,null).cases(statistician,null,null,null,0,25)),"the aggregate permission opens no case");
  assertEquals(Map.of("areas",List.of("programmes")),statistics.areas(statistician));
  assertEquals("404 unknown_area",refused(()->statistics.area(statistician,"inpatient","2026-11-01","2026-11-30","UTC")));
  assertEquals("400 invalid_period",refused(()->statistics.area(statistician,"programmes","2026-11-30","2026-11-01","UTC")));
  assertEquals("400 invalid_zone",refused(()->statistics.area(statistician,"programmes","2026-11-01","2026-11-30","Nowhere/Land")));
 }
}
