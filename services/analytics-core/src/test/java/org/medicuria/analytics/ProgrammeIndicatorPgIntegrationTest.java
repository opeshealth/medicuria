package org.medicuria.analytics;

import static org.junit.jupiter.api.Assertions.*;
import static org.junit.jupiter.api.Assumptions.assumeTrue;

import java.math.BigDecimal;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.*;
import java.sql.Date;
import java.time.*;
import java.util.*;
import org.junit.jupiter.api.*;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.jdbc.datasource.DataSourceTransactionManager;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.medicuria.analytics.Db.Reply;
import org.medicuria.analytics.ProgrammeIndicatorService.ComputeRequest;
import org.medicuria.analytics.domain.Domain.*;
import tools.jackson.databind.json.JsonMapper;

/**
 * The M28 programme indicator projection on real PostgreSQL 18.6: programmes-core migrations (with the column grants of V010) and analytics-core
 * migrations in one database, the restricted M28 runtime role and forced RLS on both sides. Programme records are seeded by the owner (admin) as
 * programmes-core would hold them. Opt-in: MEDICURIA_ANALYTICS_PG_TEST=1. Every record here is SYNTHETIC; no value is a hospital statistic.
 */
class ProgrammeIndicatorPgIntegrationTest {
 static final String RT="medicuria_analytics_runtime",RT_PW="m28-ci-only",PR="medicuria_programmes_runtime",P="medicuria_programmes.";
 static class FixedClock extends Clock{Instant now=Instant.parse("2026-11-30T10:00:00Z");public ZoneId getZone(){return ZoneOffset.UTC;}public Clock withZone(ZoneId z){return this;}public Instant instant(){return now;}}
 JdbcTemplate admin;Db db;ProgrammeIndicatorService svc;
 final UUID cell=UUID.randomUUID(),facility=UUID.randomUUID(),approver=UUID.randomUUID(),author=UUID.randomUUID();
 Actor computer,clinical,ops,finance,nobody,otherFacility;
 static final LocalDate START=LocalDate.parse("2026-11-01"),END=LocalDate.parse("2026-11-30");

 @BeforeAll static void env(){assumeTrue("1".equals(System.getenv("MEDICURIA_ANALYTICS_PG_TEST")),"set MEDICURIA_ANALYTICS_PG_TEST=1 with disposable PostgreSQL");}
 @BeforeEach void setUp()throws Exception{
  String url=System.getenv("MEDICURIA_ANALYTICS_TEST_JDBC_URL");
  var ads=new DriverManagerDataSource(System.getenv().getOrDefault("MEDICURIA_ANALYTICS_TEST_ADMIN_JDBC_URL",url),System.getenv("MEDICURIA_ANALYTICS_TEST_ADMIN_USER"),System.getenv("MEDICURIA_ANALYTICS_TEST_ADMIN_PASSWORD"));
  admin=new JdbcTemplate(ads);
  for(String[] r:new String[][]{{RT,RT_PW},{PR,"programmes-ci-only"}})
   admin.execute("DO $$ BEGIN IF NOT EXISTS(SELECT 1 FROM pg_roles WHERE rolname='"+r[0]+"') THEN CREATE ROLE "+r[0]+" LOGIN NOINHERIT NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS PASSWORD '"+r[1]+"'; END IF; END $$");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes_fence CASCADE");admin.execute("DROP SCHEMA IF EXISTS medicuria_programmes CASCADE");
  admin.execute("DROP SCHEMA IF EXISTS medicuria_analytics CASCADE");
  try(Connection c=ads.getConnection();Statement s=c.createStatement()){
   for(Path dir:List.of(Path.of("..","programmes-core","db","migration"),Path.of("db","migration")))
    try(var files=Files.list(dir)){for(Path f:files.filter(x->x.toString().endsWith(".sql")).sorted().toList())s.execute(Files.readString(f));}
  }
  var rds=new DriverManagerDataSource(url,RT,RT_PW);
  db=new Db(new JdbcTemplate(rds),JsonMapper.builder().build(),new DataSourceTransactionManager(rds),new FixedClock(),RT,FacilityZones.from(Map.of(),"MEDICURIA_ANALYTICS_","UTC",new FixedClock()));
  svc=new ProgrammeIndicatorService(db,new MetricService(db));
  computer=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.COMPUTE,Perm.READ_CLINICAL,Perm.READ_OPERATIONS,Perm.READ_FINANCIAL));
  clinical=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.READ_CLINICAL));
  ops=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.READ_OPERATIONS,Perm.COMPUTE));
  finance=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.READ_FINANCIAL));
  nobody=new Actor(UUID.randomUUID(),cell,facility,Set.of(Perm.COMPUTE));
  otherFacility=new Actor(UUID.randomUUID(),cell,UUID.randomUUID(),Set.of(Perm.COMPUTE,Perm.READ_CLINICAL,Perm.READ_OPERATIONS,Perm.READ_FINANCIAL));
 }
 static UUID k(){return UUID.randomUUID();}
 @SuppressWarnings("unchecked") static Map<String,Object> b(Reply r){return (Map<String,Object>)r.body();}
 @SuppressWarnings("unchecked") static List<Map<String,Object>> values(Map<String,Object> m){return (List<Map<String,Object>>)m.get("values");}
 static String code(Runnable r){try{r.run();return "NO_ERROR";}catch(Violation e){return e.code();}}
 long count(String sql,Object...a){return admin.queryForObject(sql,Long.class,a);}

 /** A definition row as programmes-core stores it after a second person activated it. */
 UUID definition(String page,String key,String unit,String num,String numFilter,String den,int minCell,String status,String hashOverride){
  Map<String,Object> d=new HashMap<>();
  d.put("pageId",page);d.put("indicatorKey",key);d.put("nameEn","Synthetic "+key);d.put("nameFr","Synthetique "+key);d.put("unit",unit);
  d.put("numeratorBasis",num);d.put("numeratorFilter",numFilter);d.put("denominatorBasis",den);d.put("minCell",minCell);
  UUID id=UUID.randomUUID();
  admin.update("INSERT INTO "+P+"indicator_definitions(id,cell_id,facility_id,page_id,indicator_key,revision,name_en,name_fr,unit,numerator_basis,numerator_filter,denominator_basis,"+
   "min_cell,definition_hash,approval_ref,reason,status,created_by,approved_by) VALUES(?,?,?,?,?,1,?,?,?,?,?,?,?,?,'G2-SYN-1','Synthetic',?,?,?)",
   id,cell,facility,page,key,d.get("nameEn"),d.get("nameFr"),unit,num,numFilter,den,minCell,hashOverride!=null?hashOverride:ProgrammeIndicatorService.definitionHash(d),status,author,
   "DRAFT".equals(status)?null:approver);
  return id;
 }
 void condition(String code,String... programmes){
  admin.update("INSERT INTO "+P+"sur_conditions(id,cell_id,facility_id,code,revision,status,label_en,label_fr,definition_version,classifications,notify_within_hours,programmes,approval_ref,created_by,approved_by,reason) "+
   "VALUES(?,?,?,?,1,'ACTIVE','Synthetic','Synthetique','DEF-SYN-1',ARRAY['confirmed'],24,?,'APP-SYN-1',?,?,'Synthetic')",UUID.randomUUID(),cell,facility,code,programmes,author,approver);
 }
 void kase(String condition,String state,String observed,boolean notified){
  admin.update("INSERT INTO "+P+"sur_cases(id,cell_id,facility_id,condition_code,episode_ref,patient_ref,synthetic,state,classification,definition_version,first_observed_at,notified_revision,created_by) "+
   "VALUES(?,?,?,?,?,?,true,?,?,'DEF-SYN-1',?::timestamptz,?,?)",UUID.randomUUID(),cell,facility,condition,"EP-"+UUID.randomUUID(),UUID.randomUUID(),state,
   "retracted".equals(state)||"under_review".equals(state)?null:"confirmed",observed,notified?1:null,author);
 }
 UUID feed(String asOf,String currency,String unmapped,Object[]... lines){
  UUID list=UUID.randomUUID(),id=UUID.randomUUID();
  admin.update("INSERT INTO "+P+"code_lists(id,cell_id,facility_id,programme,purpose,revision,status,codes,approval_ref,created_by,approved_by,reason) VALUES(?,?,?,'FIN','SHA_CROSSWALK',?,'RETIRED',ARRAY['6100|HC.1.1'],'G4-SYN-1',?,?,'Synthetic')",
   list,cell,facility,(int)(Math.random()*100000)+1,author,approver);
  long unm=unmapped==null?0:1;
  admin.update("INSERT INTO "+P+"expenditure_feeds(id,cell_id,facility_id,as_of,currency,source_read,code_list_id,mapped_minor,unmapped_minor,unmapped_accounts,line_count,created_by,reason) "+
   "VALUES(?,?,?,?::timestamptz,?,'M19 GET /ledger/trial-balance',?,0,?,?,?,?,'Synthetic')",id,cell,facility,asOf,currency,list,unm,unmapped==null?new String[0]:new String[]{unmapped},lines.length,author);
  for(Object[] l:lines)admin.update("INSERT INTO "+P+"expenditure_lines(id,cell_id,facility_id,feed_id,account_code,sha_function,debit_minor,credit_minor,net_minor) VALUES(?,?,?,?,?,?,?,0,?)",
   UUID.randomUUID(),cell,facility,id,l[0],l[1],((Number)l[2]).longValue(),((Number)l[2]).longValue());
  return id;
 }
 Map<String,Object> compute(Actor a,UUID def){return b(svc.compute(a,k(),def,new ComputeRequest(START,END)));}

 @Test void theSameDefinitionHashesTheSameInBothServices(){
  Map<String,Object> d=new HashMap<>(Map.of("pageId","MAL-F-P01","indicatorKey","mal.confirmed_share","nameEn","Confirmed share","nameFr","Part confirmee","unit","PERCENT",
   "numeratorBasis","CASES_CONFIRMED","numeratorFilter","SYN-COND","denominatorBasis","CASES_RECORDED","minCell",5));
  assertEquals(GOLDEN,ProgrammeIndicatorService.definitionHash(d),"programmes-core IndicatorsPgIntegrationTest holds the same value");
 }
 static final String GOLDEN="19f44438f32afa9a142a73223056a07c78055c00c5f2eb27f00190ccfb7a1729";

 @Test void withoutAnApprovedDefinitionThereIsNoNumber(){
  assertEquals("NO_APPROVED_DEFINITION",svc.read(clinical,"MAL-F-P01",null,null).get("state"));
  UUID draft=definition("MAL-F-P01","mal.cases","COUNT","CASES_RECORDED",null,null,5,"DRAFT",null);
  assertEquals("definition_not_approved",code(()->compute(computer,draft)));
  assertEquals("NO_APPROVED_DEFINITION",svc.read(clinical,"MAL-F-P01",null,null).get("state"),"a draft is never listed");
  UUID tampered=definition("MAL-F-P01","mal.other","COUNT","CASES_RECORDED",null,null,5,"ACTIVE","0".repeat(64));
  assertEquals("definition_integrity_failed",code(()->compute(computer,tampered)));
  assertEquals("not_found",code(()->compute(computer,UUID.randomUUID())));
  assertEquals(0L,count("SELECT count(*) FROM medicuria_analytics.programme_indicator_values"));
 }
 @Test void malariaCasesAreCountedFromApprovedConditionsAndSmallCountsAreSuppressed(){
  condition("SYN-MAL","MAL");condition("SYN-OTHER","SUR");
  for(int i=0;i<6;i++)kase("SYN-MAL",i<4?"confirmed":"suspected","2026-11-0"+(i+1)+"T08:00:00Z",i<2);
  kase("SYN-MAL","retracted","2026-11-10T08:00:00Z",false);kase("SYN-MAL","confirmed","2026-10-31T08:00:00Z",false);kase("SYN-OTHER","confirmed","2026-11-10T08:00:00Z",false);
  UUID all=definition("MAL-F-P01","mal.cases","COUNT","CASES_RECORDED",null,null,5,"ACTIVE",null);
  var v=values(compute(computer,all)).getFirst();
  assertEquals("OK",v.get("state"));assertEquals(0,new BigDecimal("6").compareTo((BigDecimal)v.get("value")),"retracted, earlier and non-malaria cases are not counted");
  UUID notified=definition("MAL-F-P01","mal.notified","COUNT","CASES_NOTIFIED",null,null,5,"ACTIVE",null);
  var s=values(compute(computer,notified)).getFirst();
  assertEquals("SUPPRESSED",s.get("state"));assertNull(s.get("value"));assertNull(s.get("numerator"));
  UUID share=definition("MAL-F-P01","mal.confirmed_share","PERCENT","CASES_CONFIRMED","SYN-MAL","CASES_RECORDED",5,"ACTIVE",null);
  var p=values(compute(computer,share)).getFirst();
  assertEquals("OK",p.get("state"));assertEquals(0,new BigDecimal("66.666667").compareTo((BigDecimal)p.get("value")));
  var read=svc.read(clinical,"MAL-F-P01",START,END);
  assertEquals(3,((List<?>)read.get("items")).size());
  assertEquals("permission_denied",code(()->svc.read(finance,"MAL-F-P01",null,null)),"clinical counts need the clinical read");
  assertEquals("permission_denied",code(()->compute(nobody,all)),"computing needs the domain read as well");
  assertEquals(3L,count("SELECT count(*) FROM medicuria_analytics.audit_events a JOIN medicuria_analytics.outbox o USING(event_id) WHERE a.aggregate_type='PROGRAMME_INDICATOR'"));
  assertThrows(DataAccessException.class,()->admin.update("UPDATE medicuria_analytics.programme_indicator_values SET value=1"));
  assertThrows(DataAccessException.class,()->admin.update("DELETE FROM medicuria_analytics.programme_indicator_values"));
 }
 @Test void withoutAnApprovedMalariaConditionTheCountIsUnknownNotZero(){
  UUID all=definition("MAL-F-P01","mal.cases","COUNT","CASES_RECORDED",null,null,5,"ACTIVE",null);
  var v=values(compute(computer,all)).getFirst();
  assertEquals("NO_DATA",v.get("state"));assertNull(v.get("value"));assertEquals(List.of("no_approved_condition"),v.get("gaps"));
 }
 @Test void aRetiredDefinitionDisappearsFromThePageWithItsValues(){
  condition("SYN-MAL","MAL");for(int i=0;i<5;i++)kase("SYN-MAL","confirmed","2026-11-0"+(i+1)+"T08:00:00Z",false);
  UUID d=definition("MAL-F-P01","mal.cases","COUNT","CASES_RECORDED",null,null,5,"ACTIVE",null);compute(computer,d);
  assertEquals("COMPUTED",((List<Map<String,Object>>)svc.read(clinical,"MAL-F-P01",null,null).get("items")).getFirst().get("state"));
  admin.update("UPDATE "+P+"indicator_definitions SET status='RETIRED',version=version+1 WHERE id=?",d);
  assertEquals("NO_APPROVED_DEFINITION",svc.read(clinical,"MAL-F-P01",null,null).get("state"));
  assertEquals("definition_not_approved",code(()->compute(computer,d)));
 }
 @Test void coverageRequestsAreCountedByKind(){
  for(String kind:List.of("ENROLMENT","ENROLMENT","ENROLMENT","ENROLMENT","ENROLMENT","SUBSIDY"))
   admin.update("INSERT INTO "+P+"applications(id,cell_id,facility_id,kind,patient_ref,scheme_ref,subject,status,created_by,created_at) VALUES(?,?,?,?,?,'SCHEME-SYN','Synthetic','SUBMITTED',?,'2026-11-05T08:00:00Z')",
    UUID.randomUUID(),cell,facility,kind,UUID.randomUUID(),author);
  UUID d=definition("UHC-F-P12","uhc.enrolments","COUNT","APPLICATIONS","ENROLMENT",null,5,"ACTIVE",null);
  var v=values(compute(ops,d)).getFirst();
  assertEquals("OK",v.get("state"));assertEquals(0,BigDecimal.valueOf(5).compareTo((BigDecimal)v.get("value")));
  assertEquals("permission_denied",code(()->svc.read(clinical,"UHC-F-P12",null,null)));
  assertEquals(1,((List<?>)svc.read(ops,"UHC-F-P12",null,null).get("items")).size());
  assertEquals("NO_APPROVED_DEFINITION",svc.read(otherFacility,"UHC-F-P12",null,null).get("state"),"forced RLS: another facility sees no definition");
  assertEquals("not_found",code(()->compute(otherFacility,d)));
 }
 @Test void expenditureIsTheMovementBetweenTwoM19Feeds(){
  UUID total=definition("FIN-F-P13","fin.spend","AMOUNT","EXPENDITURE",null,null,1,"ACTIVE",null);
  UUID primary=definition("FIN-F-P13","fin.spend_hc11","AMOUNT","EXPENDITURE","HC.1.1",null,1,"ACTIVE",null);
  feed("2026-10-31T23:00:00Z","XAF",null,new Object[]{"6100","HC.1.1",10_000});
  var none=values(compute(computer,total)).getFirst();
  assertEquals("NO_DATA",none.get("state"));assertEquals(List.of("no_feed_in_period"),none.get("gaps"));
  feed("2026-11-30T20:00:00Z","XAF","6200",new Object[]{"6100","HC.1.1",25_000},new Object[]{"6200",null,4_000});
  var t=values(compute(computer,total)).getFirst();
  assertEquals("OK",t.get("state"));assertEquals("XAF",t.get("currency"));assertEquals(0,BigDecimal.valueOf(19_000).compareTo((BigDecimal)t.get("value")));
  var f=values(compute(computer,primary)).getFirst();
  assertEquals("INCOMPLETE",f.get("state"),"an unmapped account may belong to the function");assertEquals(List.of("unmapped_accounts"),f.get("gaps"));
  assertEquals(0,BigDecimal.valueOf(15_000).compareTo((BigDecimal)f.get("value")));
  var read=svc.read(finance,"FIN-F-P13",START,END);
  assertEquals(2,((List<?>)read.get("items")).size());
  // A newer computation is read instead of the older one; the older one stays as history.
  compute(computer,total);
  assertEquals(1,values(((List<Map<String,Object>>)svc.read(finance,"FIN-F-P13",START,END).get("items")).stream().filter(x->"fin.spend".equals(x.get("indicatorKey"))).findFirst().orElseThrow()).size());
  assertEquals(3L,count("SELECT count(*) FROM medicuria_analytics.programme_indicator_values WHERE definition_id=?",total));
 }
 @Test void expenditureWithoutAnOpeningFeedIsUnknown(){
  UUID total=definition("FIN-F-P13","fin.spend","AMOUNT","EXPENDITURE",null,null,1,"ACTIVE",null);
  feed("2026-11-15T10:00:00Z","XAF",null,new Object[]{"6100","HC.1.1",10_000});
  var v=values(compute(computer,total)).getFirst();
  assertEquals("NO_DATA",v.get("state"));assertEquals(List.of("opening_feed_missing"),v.get("gaps"));
 }
 @Test void withoutTheProgrammeGrantM28FailsClosed(){
  UUID d=definition("UHC-F-P12","uhc.lines","COUNT","CLAIM_LINES",null,null,5,"ACTIVE",null);
  admin.execute("REVOKE SELECT ON medicuria_programmes.remittance_lines FROM "+RT);
  assertEquals("programme_source_unavailable",code(()->compute(ops,d)));
  admin.execute("REVOKE ALL ON SCHEMA medicuria_programmes FROM "+RT);
  assertEquals("programme_source_unavailable",code(()->svc.read(ops,"UHC-F-P12",null,null)));
 }
 @Test void theProjectionCannotReadPatientReferences(){
  var rt=new JdbcTemplate(new DriverManagerDataSource(System.getenv("MEDICURIA_ANALYTICS_TEST_JDBC_URL"),RT,RT_PW));
  assertThrows(DataAccessException.class,()->rt.queryForList("SELECT patient_ref FROM medicuria_programmes.sur_cases"));
  assertThrows(DataAccessException.class,()->rt.queryForList("SELECT patient_ref FROM medicuria_programmes.applications"));
  assertThrows(DataAccessException.class,()->rt.update("DELETE FROM medicuria_programmes.indicator_definitions"));
 }
}
